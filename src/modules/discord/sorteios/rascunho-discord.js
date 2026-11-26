import {editarPublicado} from './editar-publicado.js';
import {validarRequisitos} from './requisitos.js';
import {validarBotao, emojiDoComponente} from './botao.js';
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
    ...(!encerrado ? [{name:'🏆 Vagas no sorteio',value:'{ganhadores}'}] : []),
    encerrado ? {name:'👥 Participantes',value:'{participantes}'}
              : {name:'⏳ Apuração prevista',value:'{encerra_em}'}
  ],
  footer:'Mabel · Sorteio #{numero}'
});

const botaoInicial=()=>({label:'Participar do sorteio',emoji:'🎉',style:1});
const instrucaoReacao='Reaja com 🎉 para participar. Para sair, retire a reação.';
const instrucaoBotao='Clique no botão abaixo para participar. Você pode retirar sua inscrição na confirmação privada.';

function selecao(id,label,opcoes,atual){
  return {type:18,label,component:{
    type:3,custom_id:id,min_values:1,max_values:1,required:true,
    options:opcoes.map(([value,label])=>({value,label,default:value===atual}))
  }};
}

function formularioParticipacao(r,grupo){
  if(grupo==='dados'){
    const m=modal(r,'dados');
    m.components.push(selecao('modo_entrada','Participação',[
      ['reacao','🎉 Reação'],['botao','🔘 Botão']
    ],r.modo));
    m.components.push({
      type:18,label:'Canal de publicação',
      description:'Onde a Mabel vai anunciar o sorteio.',
      component:{type:8,custom_id:'canal_publicacao',channel_types:[0,5],
        min_values:1,max_values:1,required:true,
        default_values:[{id:r.destino||r.canal,type:'channel'}]}
    });
    return m;
  }
  const b=r.botao;
  return {
    title:'Configurar botão',custom_id:cid(r,'salvar-botao-'+r.etapa),
    components:[
      {type:18,label:'Texto do botão',component:{type:4,style:1,
        custom_id:'etiqueta',max_length:80,required:true,value:b.label}},
      {type:18,label:'Emoji (opcional)',
        description:'Use um emoji comum ou o formato <:nome:id> do servidor.',
        component:{type:4,style:1,custom_id:'icone',max_length:64,required:false,
          ...(b.emoji?{value:b.emoji}:{})}},
      selecao('estilo','Cor do botão',[
        ['1','Primário · azul'],['2','Secundário · cinza'],
        ['3','Sucesso · verde'],['4','Perigo · vermelho']
      ],String(b.style))
    ]
  };
}

function modalCargosSorteio(r){
  function lista(id,label,description){
    const atuais=r.requisitos?.[id]??[];
    return {type:18,label,description,component:{
      type:6,custom_id:id,min_values:0,max_values:10,required:false,
      placeholder:'Selecione os cargos ou deixe vazio',
      ...(atuais.length?{default_values:atuais.map(id=>({id,type:'role'}))}:{})
    }};
  }
  return {
    title:'Requisitos de participação',custom_id:cid(r,'requisitos-salvar'),
    components:[
      lista('obrigatorios','Cargos obrigatórios','Basta ter um dos cargos selecionados.'),
      lista('bloqueados','Cargos bloqueados','Quem tiver qualquer um destes cargos fica de fora.')
    ]
  };
}

function aberturaComCargos(r){
  const req=r.requisitos??{};
  const linhas=[];
  if(req.obrigatorios?.length)
    linhas.push('Tenha pelo menos um destes cargos: '+req.obrigatorios.map(id=>'<@&'+id+'>').join(', '));
  if(req.bloqueados?.length)
    linhas.push('Não pode ter: '+req.bloqueados.map(id=>'<@&'+id+'>').join(', '));
  if(!linhas.length) return r.aberto;
  return {...r.aberto,fields:[...r.aberto.fields,{
    name:'Requisitos de participação',value:linhas.join('\\n'),inline:false
  }]};
}

function tela(r){
  const fim=Math.floor(Date.now()/1000)+r.minutos*60;
  const exemplo={prize:r.premio||'Seu prêmio',id:'1',entrants:0,modelos:{config:{quantidade:r.quantidade}}};
  const {embeds}=mensagem(r.etapa==='aberto'?aberturaComCargos(r):r.encerrado,exemplo,fim);
  return {
    content:`**Rascunho privado · ${r.etapa==='aberto'?'Inscrições abertas':'Resultado'}**`+
      `\nPublicar em: <#${r.destino||r.canal}> · Duração: ${r.minutos} min · Participação: ${r.modo==='botao'?'🔘 Botão':'🎉 Reação'}`+
      (r.premio?'':'\nComece em **Dados** para informar o prêmio.'),
    embeds, allowedMentions:{parse:[]},
    components:[
      linha(btn(r,'dados','Dados'),btn(r,'texto','Editar embed',1),
            btn(r,'imagens','Autor e imagens'),btn(r,'etapa',r.etapa==='aberto'?'Ver resultado':'Ver abertura')),
      ...(r.modo==='botao' && r.etapa==='aberto' ? [
        linha({...btn(r,'amostra',r.botao.label,r.botao.style,true),
          ...(r.botao.emoji?{emoji:emojiDoComponente(r.botao.emoji)}:{})})
      ] : []),
      linha(btn(r,'lista-ativos','Ver sorteios'),btn(r,'requisitos','Requisitos'),...(r.modo==='botao'?[btn(r,'botao','Configurar botão')]:[]),btn(r,'publicar','Publicar',3,!r.premio),btn(r,'cancelar','Cancelar',4))
    ]
  };
}

const grupos={
  dados:[['premio','Prêmio',200],['minutos','Duração em minutos (1 a 43200)',5],['quantidade','Quantidade de ganhadores (1 a 20)',2]],
  texto:[['title','Título',256],['description','Descrição',4000,2],
         ['color','Cor HEX · 🟩 Padrão Mabel: #006400',7],['footer','Rodapé',2048]],
  imagens:[['author','Autor',256],['thumbnail','Link da miniatura',2048],['image','Link da imagem principal',2048],
           ['authorIcon','Link do ícone do autor',2048],['footerIcon','Link do ícone do rodapé',2048]]
};

const paletaSorteio = [
  ['Verde Mabel · padrão', '🟩', '#006400'],
  ['Azul',                 '🟦', '#3498DB'],
  ['Roxo',                 '🟪', '#9B59B6'],
  ['Vermelho',             '🟥', '#E74C3C'],
  ['Laranja',              '🟧', '#E67E22'],
  ['Dourado',              '🟨', '#F1C40F'],
  ['Rosa',                 '🩷', '#FF69B4'],
  ['Turquesa',             '🩵', '#1ABC9C'],
  ['Branco',               '⬜', '#FFFFFF'],
  ['Cinza',                '🩶', '#95A5A6']
];

async function mostrarListaSorteios(i,db,r,tipo,antes){
  await i.deferUpdate();

  try{
    const encerrados=tipo==='encerrados';
    const membro=await i.guild.members.fetch(i.user.id);
    const canais=i.guild.channels.cache.filter(ch=>
      [0,5].includes(ch.type) &&
      ch.permissionsFor(membro)?.has([
        PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory
      ])
    ).map(ch=>ch.id);

    // Busca um item extra para saber se deve mostrar "Mais antigos".
    const {rows}=await db.query(`
      SELECT id,prize,channel_id,msg,ends,winner,entrants, actor,
             (ends>now() AND jsonb_typeof(modelos->'aberto')='object') AS editavel,
             modelos->'vencedores' AS vencedores
        FROM mabel_sorteios
       WHERE guild_id=$1
         AND channel_id::text=ANY($2::text[])
         AND state=$3
         AND ($4::bigint IS NULL OR id<$4::bigint)
       ORDER BY id DESC LIMIT 4
    `,[r.guild,canais,encerrados?'encerrado':'aberto',antes]);

    const itens=rows.slice(0,3);
    const campos=[], links=[], editar=[];
    for(const item of itens){
      const premio=String(item.prize).replace(/\s+/g,' ').trim();
      const detalhes=['Canal: <#'+item.channel_id+'>'];
      if(encerrados){
        const ids=Array.isArray(item.vencedores)&&item.vencedores.length
          ? item.vencedores : item.winner?[item.winner]:[];
        detalhes.push(ids.length
          ? '🏆 '+ids.map(id=>'<@'+id+'>').join(', ')
          : 'Sem vencedor');
        detalhes.push('Participantes elegíveis: '+String(item.entrants??0));
      }else{
        const fim=Math.floor(new Date(item.ends).getTime()/1000);
        detalhes.push('⏳ '+(fim*1000<=Date.now()
          ? 'Inscrições encerradas · aguardando apuração'
          : 'Termina <t:'+fim+':R>'));
      }
      campos.push({name:'#'+item.id+' · '+premio,value:detalhes.join('\n')});
      if(!encerrados && item.editavel && String(item.actor)===i.user.id)
        editar.push(btn(r,'editar-'+item.id,'Editar #'+item.id));
      if(item.msg) links.push({
        type:2,style:5,label:'Abrir sorteio #'+item.id,
        url:'https://discord.com/channels/'+r.guild+'/'+item.channel_id+'/'+item.msg
      });
    }

    const navegacao=[
      btn(r,'lista-ativos','Ativos',encerrados?2:1),
      btn(r,'lista-encerrados','Encerrados',encerrados?1:2)
    ];
    if(rows.length>3) navegacao.push(
      btn(r,'lista-'+tipo+'-'+itens[itens.length-1].id,'Mais antigos')
    );
    navegacao.push(btn(r,'voltar','Voltar ao rascunho'));

    await i.editReply({
      content:null,allowedMentions:{parse:[]},
      embeds:[{
        color:0x006400,title:encerrados?'🏆 Sorteios encerrados':'🎁 Sorteios ativos',
        description:itens.length?'Do mais recente para o mais antigo.':
          'Nenhum sorteio nesta lista nos canais que você pode consultar.',
        fields:campos
      }],
      components:[...(links.length?[linha(...links)]:[]),...(editar.length?[linha(...editar)]:[]),linha(...navegacao)]
    });
  }catch(e){
    console.error('Mabel · consulta de sorteios:',e.code??e.name);
    await i.followUp({flags:privado,content:'Não consegui consultar os sorteios agora. Seu rascunho foi mantido.'});
  }
}

function telaEditarEmbed(r){
  const base=tela(r);
  const atual=r[r.etapa].color.toUpperCase();
  const options=paletaSorteio.map(([nome,emoji,hex])=>({
    label:nome, value:hex, emoji:{name:emoji}, description:hex,
    default:hex===atual
  }));
  options.push({
    label:'+ Personalizar HEX', value:'manual',
    description:'Abrir a caixa para digitar sua cor.'
  });
  return {
    ...base,
    content:'**Editar embed · '+(r.etapa==='aberto'?'Inscrições abertas':'Resultado')+
      '**\\nCor atual: `'+atual+'` · Padrão Mabel: `#006400`',
    components:[
      linha({type:3,custom_id:cid(r,'paleta-'+r.etapa),
        placeholder:'Escolha uma cor ou + Personalizar HEX',
        min_values:1,max_values:1,options}),
      linha(btn(r,'editartexto','Título, descrição e rodapé',1),
            btn(r,'voltar','Voltar ao sorteio'))
    ]
  };
}

function modal(r,grupo){
  const src=grupo==='dados'?r:r[r.etapa];
  return {
    custom_id:cid(r,`salvar-${grupo}-${r.etapa}`),
    title:{dados:'Dados do sorteio',texto:'Editar embed',imagens:'Autor e imagens'}[grupo],
    components:grupos[grupo].flatMap(([k,label,max,style=1])=>{
      if(k==='color') return [];
      return [{type:18,label,component:{
        type:4,custom_id:k,style,max_length:max,required:grupo==='dados',
        ...(src[k]?{value:String(src[k])}:{})
      }}];
    })
  };
}

export async function abrirRascunho(i){
  const r={id:randomUUID(),dono:i.user.id,guild:i.guildId,canal:i.channelId,
    modo:'reacao',botao:botaoInicial(),etapa:'aberto',premio:'',minutos:60,quantidade:1,aberto:padrao(false),encerrado:padrao(true)};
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

  const edicao=/^(editar|gravar)-([1-9]\d{0,18})$/.exec(acao);
  if(edicao && ((edicao[1]==='editar' && i.isButton()) || (edicao[1]==='gravar' && i.isModalSubmit())))
    return editarPublicado(i,db,edicao[2],edicao[1]==='gravar',cid(r,''));

  if(i.isButton()){
    const lista=/^lista-(ativos|encerrados)(?:-([1-9]\d{0,18}))?$/.exec(acao);
    if(lista) return mostrarListaSorteios(i,db,r,lista[1],lista[2]??null);
  }
  if(i.isButton() && acao==='texto') return i.update(telaEditarEmbed(r));
  if(i.isButton() && acao==='voltar') return i.update(tela(r));
  if(i.isButton() && acao==='editartexto') return i.showModal(modal(r,'texto'));

  if(i.isStringSelectMenu() && acao==='paleta-'+r.etapa){
    const [valor]=i.values;
    if(valor==='manual'){
      return i.showModal({
        title:'Personalizar HEX',
        custom_id:cid(r,'salvar-corlivre-'+r.etapa),
        components:[{type:18,label:'HEX personalizado',
          description:'Digite a cor com 6 dígitos. Padrão Mabel: #006400.',
          component:{type:4,custom_id:'valor_hex',style:1,required:true,
            min_length:6,max_length:7,placeholder:'Ex.: #5865F2',
            ...(!paletaSorteio.some(([, ,hex])=>hex===r[r.etapa].color.toUpperCase())
              ? {value:r[r.etapa].color} : {})}
        }]
      });
    }
    const cor=paletaSorteio.find(([, ,hex])=>hex===valor);
    if(!cor) return aviso('Escolha uma cor da lista.');
    const novo={...r,[r.etapa]:{...r[r.etapa],color:cor[2]}};
    await i.update(telaEditarEmbed(novo));
    Object.assign(r,novo);
    return;
  }

  if(i.isButton() && acao==='requisitos')
    return i.showModal(modalCargosSorteio(r));

  if(i.isModalSubmit() && acao==='requisitos-salvar'){
    const ids=k=>Array.from(i.fields.getSelectedRoles(k)?.keys()??[]);
    const obrigatorios=ids('obrigatorios'), bloqueados=ids('bloqueados');
    if([...obrigatorios,...bloqueados].includes(i.guildId))
      return aviso('Para liberar todos, deixe a seleção vazia em vez de escolher @everyone.');
    let requisitos,pagina;
    try{
      requisitos=validarRequisitos(
        {...r.requisitos,obrigatorios,bloqueados},
        Array.from(i.guild.roles.cache.values())
      );
      pagina=tela({...r,requisitos});
    }catch(e){return aviso(e.message);}
    await i.update(pagina);
    r.requisitos=requisitos;
    return;
  }

  if(i.isModalSubmit()){
    const [,grupo,etapa]=acao.split('-');
    if(grupo==='corlivre'){
      if(!['aberto','encerrado'].includes(etapa)) return aviso('Etapa inválida.');
      const hex=i.fields.getTextInputValue('valor_hex').trim();
      if(!/^#?[0-9a-f]{6}$/i.test(hex))
        return aviso('HEX inválido. Escolha + Personalizar HEX e digite algo como #5865F2.');
      const novo={...r,etapa,[etapa]:{...r[etapa],color:'#'+hex.replace(/^#/,'').toUpperCase()}};
      await i.update(telaEditarEmbed(novo));
      Object.assign(r,novo);
      return;
    }
    if(grupo==='botao'){
      if(r.modo!=='botao') return aviso('Escolha Botão em Dados primeiro.');
      let b;
      try{
        b=validarBotao({
          label:i.fields.getTextInputValue('etiqueta'),
          emoji:i.fields.getTextInputValue('icone'),
          style:Number(i.fields.getStringSelectValues('estilo')[0])
        });
      }catch(e){return aviso(e.message);}
      const novo={...r,botao:b};
      await i.update(tela(novo));
      r.botao=b;
      return;
    }
    if(!Object.hasOwn(grupos,grupo)||!['aberto','encerrado'].includes(etapa))
      return aviso('Formulário inválido.');
    const v=Object.fromEntries(grupos[grupo]
      .filter(([k])=>k!=='color')
      .map(([k])=>[k,i.fields.getTextInputValue(k).trim()]));
    const novo={...r};
    if(grupo==='dados'){
      if(!v.premio||!/^\d+$/.test(v.minutos)||+v.minutos<1||+v.minutos>43200)
        return aviso('Informe o prêmio e uma duração inteira entre 1 e 43200 minutos.');
      if(!/^(?:[1-9]|1[0-9]|20)$/.test(v.quantidade))
        return aviso('Informe uma quantidade inteira de 1 a 20 ganhadores.');
      const [modo]=i.fields.getStringSelectValues('modo_entrada');
      if(!['reacao','botao'].includes(modo)) return aviso('Escolha uma forma de participação.');
      const destino=i.fields.getSelectedChannels('canal_publicacao')?.first();
      if(!destino || ![0,5].includes(destino.type))
        return aviso('Escolha um canal de texto ou de anúncios.');
      novo.destino=destino.id;
      novo.modo=modo;
      if(modo!==r.modo && [instrucaoReacao,instrucaoBotao].includes(r.aberto.description)){
        novo.aberto={...r.aberto,description:modo==='botao'?instrucaoBotao:instrucaoReacao};
      }
      novo.premio=v.premio; novo.minutos=Number(v.minutos);
      novo.quantidade=Number(v.quantidade);
    }else{
      novo[etapa]={...r[etapa],...v}; novo.etapa=etapa;
    }
    let pagina;
    try{pagina=grupo==='texto'?telaEditarEmbed(novo):tela(novo);}catch(e){return aviso(e.message);}
    Object.assign(r,novo);
    return i.update(pagina);
  }

  if(acao==='dados'||acao==='botao'){
    if(acao==='botao'&&r.modo!=='botao') return aviso('Escolha Botão em Dados primeiro.');
    return i.showModal(formularioParticipacao(r,acao));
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
    const destinoId=r.destino||r.canal;
    const destino=await i.guild.channels.fetch(destinoId,{force:true})
      .catch(()=>null);
    const recusar=async texto=>{
      r.publicando=false;
      return i.followUp({content:texto,flags:privado});
    };
    if(!destino || destino.guildId!==r.guild || ![0,5].includes(destino.type))
      return recusar('O canal escolhido está indisponível. Abra Dados e escolha outro.');
    const P=PermissionFlagsBits;
    const autor=await i.guild.members.fetch(i.user.id);
    if(!destino.permissionsFor(autor)?.has([P.ViewChannel,P.SendMessages]))
      return recusar('Você precisa poder ver e enviar mensagens no canal escolhido.');
    const me=i.guild.members.me||await i.guild.members.fetchMe();
    const necessarias=[P.ViewChannel,P.SendMessages,P.EmbedLinks,P.ReadMessageHistory];
    if(r.modo==='reacao') necessarias.push(P.AddReactions);
    if(!destino.permissionsFor(me)?.has(necessarias))
      return recusar('Faltam permissões da Mabel em <#'+destinoId+'>. Confira as permissões ou escolha outro canal em Dados.');
    const numero=await salvarNaFila(db,enqueue,r.guild,destinoId,r.dono,r.premio,r.minutos,
      {aberto:aberturaComCargos(r),encerrado:r.encerrado,config:{quantidade:r.quantidade,requisitos:r.requisitos??{},...(r.modo==='botao'?{botao:validarBotao(r.botao)}:{})}});
    rascunhos.delete(id);
    return await i.editReply({content:`🎉 Sorteio #${numero} na fila de publicação em <#${destinoId}>.`,
      embeds:[],components:[]});
  } catch(e){
    r.publicando=false;
    if(!rascunhos.has(id)) throw e;
    if(i.deferred) return i.followUp({flags:privado,
      content:e.statusCode===400?e.message:'Não consegui confirmar a publicação. Confira a lista de sorteios antes de tentar novamente.'});
    throw e;
  }
}
