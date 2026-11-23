import {randomUUID} from 'node:crypto';
import {PermissionFlagsBits, MessageFlags} from 'discord.js';
import {mensagem, salvarNaFila} from './editor.js';
import {enqueue} from './service.js';

const rascunhos = new Map();
const privado = MessageFlags.Ephemeral;
const linha = (...components) => ({type:1, components});
const cid = (r, acao) => `sgedit:${r.id}:${acao}`;
const btn = (r, acao, label, style=2, disabled=false) =>
  ({type:2, custom_id:cid(r,acao), label, style, disabled});
const padrao = encerrado => ({
  color:'#006400', author:'Mabel · Sorteios da comunidade',
  title:encerrado?'🏆 Sorteio encerrado':'🎁 Sorteio da Mabel',
  description:encerrado?'Resultado: {vencedor}':'Reaja com 🎉 para participar. Para sair, retire a reação.',
  fields:[
    {name:'🎁 Prêmio',value:'{premio}'},
    encerrado ? {name:'👥 Participantes',value:'{participantes}'}
              : {name:'⏳ Apuração prevista',value:'{encerra_em}'}
  ],
  footer:'Mabel · Sorteio #{numero}'
});

function tela(r){
  const fim=Math.floor(Date.now()/1000)+r.minutos*60;
  const exemplo={prize:r.premio||'Seu prêmio',id:'1',entrants:0};
  const {embeds}=mensagem(r[r.etapa],exemplo,fim);
  return {
    content:`**Rascunho privado · ${r.etapa==='aberto'?'Inscrições abertas':'Resultado'}**`+
      `\nCanal: <#${r.canal}> · Duração: ${r.minutos} min · Participação: 🎉`+
      (r.premio?'':'\nComece em **Dados** para informar o prêmio.'),
    embeds, allowedMentions:{parse:[]},
    components:[
      linha(btn(r,'dados','Dados'),btn(r,'texto','Editar embed',1),
            btn(r,'imagens','Imagens'),btn(r,'etapa',r.etapa==='aberto'?'Ver resultado':'Ver abertura')),
      linha(btn(r,'publicar','Publicar',3,!r.premio),btn(r,'cancelar','Cancelar',4))
    ]
  };
}

const grupos={
  dados:[['premio','Prêmio',200],['minutos','Duração em minutos (1 a 43200)',5]],
  texto:[['title','Título',256],['description','Descrição',4000,2],
         ['color','Cor hexadecimal (ex.: #006400)',7],['author','Autor',256],['footer','Rodapé',2048]],
  imagens:[['thumbnail','Link da miniatura',2048],['image','Link da imagem principal',2048],
           ['authorIcon','Link do ícone do autor',2048],['footerIcon','Link do ícone do rodapé',2048]]
};

function modal(r,grupo){
  const src=grupo==='dados'?r:r[r.etapa];
  return {
    custom_id:cid(r,`salvar-${grupo}-${r.etapa}`),
    title:{dados:'Dados do sorteio',texto:'Editar embed',imagens:'Imagens da embed'}[grupo],
    components:grupos[grupo].map(([k,label,max,style=1])=>linha({
      type:4,custom_id:k,label,style,max_length:max,
      required:grupo==='dados'||k==='color',
      ...(src[k]?{value:String(src[k])}:{})
    }))
  };
}

export async function abrirRascunho(i){
  const r={id:randomUUID(),dono:i.user.id,guild:i.guildId,canal:i.channelId,
    etapa:'aberto',premio:'',minutos:60,aberto:padrao(false),encerrado:padrao(true)};
  rascunhos.set(r.id,r);
  const timer=setTimeout(()=>rascunhos.delete(r.id),15*60_000);
  timer.unref();
  await i.reply({...tela(r),flags:privado});
}

export async function interagirRascunho(i,db){
  const [,id,acao]=i.customId.split(':');
  const r=rascunhos.get(id);
  const aviso=content=>i.reply({content,flags:privado});
  if(!r) return aviso('Este editor foi fechado ou expirou. Abra outro com /sorteio.');
  if(i.user.id!==r.dono || i.guildId!==r.guild || i.channelId!==r.canal ||
     !i.memberPermissions?.has(PermissionFlagsBits.ManageGuild))
    return aviso('Este editor pertence ao administrador que abriu o sorteio.');
  if(r.publicando) return aviso('A Mabel já está publicando este sorteio.');

  if(i.isModalSubmit()){
    const [,grupo,etapa]=acao.split('-');
    if(!Object.hasOwn(grupos,grupo)||!['aberto','encerrado'].includes(etapa))
      return aviso('Formulário inválido.');
    const v=Object.fromEntries(grupos[grupo].map(([k])=>[k,i.fields.getTextInputValue(k).trim()]));
    const novo={...r};
    if(grupo==='dados'){
      if(!v.premio||!/^\d+$/.test(v.minutos)||+v.minutos<1||+v.minutos>43200)
        return aviso('Informe o prêmio e uma duração inteira entre 1 e 43200 minutos.');
      novo.premio=v.premio; novo.minutos=Number(v.minutos);
    }else{
      novo[etapa]={...r[etapa],...v}; novo.etapa=etapa;
    }
    let pagina;
    try{pagina=tela(novo);}catch(e){return aviso(e.message);}
    Object.assign(r,novo);
    return i.update(pagina);
  }

  if(Object.hasOwn(grupos,acao)) return i.showModal(modal(r,acao));
  if(acao==='etapa'){
    r.etapa=r.etapa==='aberto'?'encerrado':'aberto';
    return i.update(tela(r));
  }
  if(acao==='cancelar'){
    rascunhos.delete(id);
    return i.update({content:'Rascunho cancelado.',embeds:[],components:[]});
  }
  if(acao!=='publicar'||!r.premio) return aviso('Informe o prêmio em Dados primeiro.');

  r.publicando=true;
  try {
    await i.deferUpdate();
    const numero=await salvarNaFila(db,enqueue,r.guild,r.canal,r.dono,r.premio,r.minutos,
      {aberto:r.aberto,encerrado:r.encerrado});
    rascunhos.delete(id);
    return await i.editReply({content:`🎉 Sorteio #${numero} na fila de publicação em <#${r.canal}>.`,
      embeds:[],components:[]});
  } catch(e){
    r.publicando=false;
    if(!rascunhos.has(id)) throw e;
    if(i.deferred) return i.followUp({flags:privado,
      content:e.statusCode===400?e.message:'Não consegui confirmar a publicação. Confira a lista de sorteios antes de tentar novamente.'});
    throw e;
  }
}
