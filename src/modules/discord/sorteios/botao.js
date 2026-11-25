import {motivoBloqueio} from './requisitos.js';
const emojiServidor=/^<(a?):([A-Za-z0-9_]{2,32}):(\d{17,20})>$/;

export function emojiDoComponente(valor){
  if(!valor)return undefined;
  const m=emojiServidor.exec(valor);
  return m?{id:m[3],name:m[2],animated:m[1]==='a'}:{name:valor};
}

export function validarBotao(b){
  const erro=()=>{throw Object.assign(Error('Confira a etiqueta, o emoji e o estilo do botão.'),{statusCode:400});};
  if(!b||typeof b.label!=='string'||typeof b.emoji!=='string')erro();
  const label=b.label.trim(),emoji=b.emoji.trim(),style=b.style;
  if(!label||label.length>80||!Number.isInteger(style)||style<1||style>4)erro();
  if(emoji&&!emojiServidor.test(emoji)&&(emoji.length>32||!/^\p{RGI_Emoji}$/v.test(emoji)))erro();
  return {label,emoji,style};
}

export function componentes(r){
  const b=r.modelos?.config?.botao;
  if(!b)return [];
  return [{type:1,components:[{
    type:2,style:b.style,label:b.label,custom_id:'mabel:sg:entrar:'+r.id,
    ...(b.emoji?{emoji:emojiDoComponente(b.emoji)}:{})
  },{type:2,style:2,disabled:true,custom_id:'mabel:sg:total:'+r.id,
    label:'Participantes: '+Object.keys(r.modelos.inscritos??{}).length}]}];
}

const clientes=new WeakSet();
export function ouvirBotoes(client,db){
  if(clientes.has(client))return;
  clientes.add(client);
  client.on('interactionCreate',async i=>{
    if(!i.isButton()||!i.inGuild()||i.user.bot)return;
    const m=/^mabel:sg:(entrar|sair):([1-9]\d{0,18})(?::(\d{17,20}))?$/.exec(i.customId);
    if(!m)return;
    const [,acao,id,msgOriginal]=m;
    const sair=acao==='sair';
    const msg=sair?msgOriginal:i.message.id;
    if(!msg)return;
    try{
      await i.deferReply({flags:64});
      // Grava no próprio sorteio; cliques repetidos têm o mesmo efeito.
      // O WHERE confere servidor, canal, mensagem, estado e horário no banco.
      if(!sair){
        const q=await db.query(
          `SELECT modelos->'config'->'requisitos' AS regras,
                  (modelos->'inscritos') ? $5::text AS inscrito
           FROM mabel_sorteios WHERE id=$1 AND guild_id=$2 AND channel_id=$3 AND msg=$4
             AND state='aberto' AND ends>clock_timestamp()`,
          [id,i.guildId,i.channelId,msg,i.user.id]);
        if(!q.rowCount){await i.editReply('As inscrições não estão abertas.');return;}
        const {regras,inscrito}=q.rows[0];
        if(regras&&!inscrito){
          const membro=i.member;
          const cargos=Array.isArray(membro?.roles)?membro.roles:
            [...(membro?.roles?.cache?.keys()??[])];
          const entrada=membro?.joinedTimestamp??Date.parse(membro?.joined_at??'');
          const motivo=motivoBloqueio(regras,cargos,i.user.createdTimestamp,entrada);
          if(motivo){await i.editReply(motivo);return;}
        }
      }
      const expr=sair
        ? "(COALESCE(modelos->'inscritos','{}'::jsonb) - $5::text)"
        : "(COALESCE(modelos->'inscritos','{}'::jsonb) || jsonb_build_object($5::text,true))";
      const res=await db.query(
        `UPDATE mabel_sorteios
         SET modelos=jsonb_set(modelos - 'contadorPublicado','{inscritos}',${expr},true)
         WHERE id=$1 AND guild_id=$2 AND channel_id=$3 AND msg=$4
           AND state='aberto' AND ends>clock_timestamp()
           AND modelos->'config'->'botao' IS NOT NULL
         RETURNING id`,[id,i.guildId,i.channelId,msg,i.user.id]);
      if(!res.rowCount){
        await i.editReply('As inscrições não estão abertas para esta mensagem.');return;
      }
      if(sair){await i.editReply('Sua inscrição foi retirada.');return;}
      await i.editReply({content:'🎉 Sua inscrição está confirmada! Você tem uma participação.',
        components:[{type:1,components:[{type:2,style:2,label:'Retirar minha inscrição',
          custom_id:'mabel:sg:sair:'+id+':'+msg}]}]});
    }catch(e){
      console.error('Sorteios · botão:',e.code??e.name);
      if(i.deferred)await i.editReply('Não consegui confirmar a alteração. Tente novamente.').catch(()=>{});
    }
  });
}

// Obtém a lista definitiva após o prazo. O UPDATE aguarda inscrições
// concorrentes já em andamento antes de devolver a versão final da linha.
export async function inscritosNoFechamento(c,r){
  const q=await c.query(
    "UPDATE mabel_sorteios SET retry=retry WHERE id=$1 AND state='aberto' AND ends<=clock_timestamp() RETURNING modelos",
    [r.id]);
  if(!q.rowCount)throw Error('Sorteio ainda não disponível para apuração.');
  r.modelos=q.rows[0].modelos;
  return Object.keys(r.modelos.inscritos??{});
}