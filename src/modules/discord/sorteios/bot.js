import {abrirRascunho} from './rascunho-discord.js';
import {filtrarElegiveis} from './elegiveis.js';
import {componentes,ouvirBotoes,inscritosNoFechamento} from './botao.js';
import {randomInt as indiceSorteado} from 'node:crypto';
import {mensagem} from './editor.js';
import {SlashCommandBuilder,PermissionFlagsBits as P,MessageFlags,Routes,ChannelType} from 'discord.js';
import {emoji,enqueue,participants,choose} from './service.js';

export const sorteioCommand=new SlashCommandBuilder()
  .setName('sorteio')
  .setDescription('Abre o editor privado de sorteios da Mabel')
  .setDefaultMemberPermissions(P.ManageGuild);

function sorteioEmbed(r, etapa, fim) {
  const aberto = etapa === 'aberto';
  const encerrado = etapa === 'encerrado';
  const embed = {
    author: { name: 'Mabel · Sorteios da comunidade' },
    title: encerrado ? '🏆 Sorteio encerrado' : '🎁 Sorteio da Mabel',
    color: 0x006400,
    fields: [{ name: '🎁 Prêmio', value: String(r.prize), inline: false }],
    footer: { text: 'Mabel • Sorteio #' + r.id }
  };

  if (aberto) {
    embed.description = 'Reaja a esta mensagem com 🎉 para participar. Para sair, retire a reação.';
    embed.fields.push({
      name: '⏳ Apuração prevista',
      value: '<t:' + fim + ':F>\n<t:' + fim + ':R>',
      inline: false
    });
    embed.footer.text += ' • Vale a reação presente na apuração';
  } else if (encerrado) {
    embed.description = r.winner ? 'O sorteio terminou. Parabéns!' : 'O sorteio terminou sem participantes.';
    embed.fields.push(
      { name: '🏆 Vencedor', value: r.winner ? '<@' + r.winner + '>' : 'Sem vencedor', inline: true },
      { name: '👥 Participantes', value: String(r.entrants ?? 0), inline: true }
    );
  } else {
    embed.description = 'Preparando as inscrições…';
  }
  return embed;
}

const textChannels=[ChannelType.GuildText,ChannelType.GuildAnnouncement];

export async function handleSorteio(i,db){
  if(!i.inGuild()||!i.memberPermissions?.has(P.ManageGuild)||!textChannels.includes(i.channel?.type)){
    return i.reply({content:'Use em um canal de texto com a permissão Gerenciar servidor.',flags:MessageFlags.Ephemeral});
  }
  return abrirRascunho(i);
}

export async function processSorteios(db,client){
  ouvirBotoes(client,db);
  const c=await db.connect();
  let locked=false,discard=false;
  try{
    locked=(await c.query('SELECT pg_try_advisory_lock(137099071) AS ok')).rows[0].ok;
    if(!locked)return;
    const {rows}=await c.query(
      `SELECT *, (ends>now()) AS recebendo FROM mabel_sorteios
       WHERE state IN ('fila','reagir','aberto','resultado') AND retry<=now()
         AND (state!='aberto' OR ends<=now() OR modelos ? 'edicaoPendente' OR
              (modelos->'config'->>'botao' IS NOT NULL AND NOT (modelos ? 'contadorPublicado')))
       ORDER BY (state='aberto' AND ends>now()),retry,id LIMIT 12`
    );
    for(const r of rows){
      try{
        const ch=await client.channels.fetch(r.channel_id);
        if(!ch||ch.guildId!==r.guild_id||!textChannels.includes(ch.type))
          throw Object.assign(Error('Canal indisponível'),{code:10003});

        const rest=client.rest;
        const channel='/channels/'+r.channel_id;
        const reaction=()=>channel+'/messages/'+r.msg+'/reactions/'+encodeURIComponent(emoji);
        const update=body=>rest.patch(Routes.channelMessage(r.channel_id,r.msg),
          {body});

        if(r.state==='fila'){
          const m=await rest.post(Routes.channelMessages(r.channel_id),{body:{
            embeds:[sorteioEmbed(r,'preparando')],
            nonce:'sg'+r.id,enforce_nonce:true,allowed_mentions:{parse:[]}
          }});
          await c.query("UPDATE mabel_sorteios SET msg=$2,state='reagir' WHERE id=$1",[r.id,m.id]);
          r.msg=m.id;r.state='reagir';
        }

        if(r.state==='reagir'){
          if(r.modelos?.config?.fim && r.modelos.config.fim<=Math.floor(Date.now()/1000)){
            await c.query("UPDATE mabel_sorteios SET state='resultado',winner=NULL,entrants=0,ends=to_timestamp($2) WHERE id=$1",[r.id,r.modelos.config.fim]);
            continue;
          }
          if(!r.modelos?.config?.botao)await rest.put(reaction()+'/@me');
          const end=r.modelos?.config?.fim??(Math.floor(Date.now()/1000)+60*r.minutes);
          await update(r.modelos
            ? {...mensagem(r.modelos.aberto,r,end),components:componentes(r)}
            : {content:null,embeds:[sorteioEmbed(r,'aberto',end)],allowed_mentions:{parse:[]}});
          await c.query("UPDATE mabel_sorteios SET state='aberto',ends=to_timestamp($2),error=NULL WHERE id=$1",[r.id,end]);
          continue;
        }

        if(r.state==='aberto' && r.recebendo && r.modelos?.edicaoPendente){
          await update(mensagem(r.modelos.aberto,r,Math.floor(new Date(r.ends).getTime()/1000)));
          await c.query("UPDATE mabel_sorteios SET modelos=modelos - 'edicaoPendente', error=NULL WHERE id=$1 AND modelos->>'edicaoPendente'=$2",
            [r.id,r.modelos.edicaoPendente]);
          continue;
        }

        // The same locked worker edits and closes the public message. Coalesce
        // concurrent clicks and acknowledge only the snapshot sent to Discord.
        if(r.state==='aberto' && r.modelos?.config?.botao && r.recebendo){
          const ids=r.modelos.inscritos??{};
          await update({components:componentes(r)});
          await c.query(
            `UPDATE mabel_sorteios SET modelos=modelos || '{"contadorPublicado":true}'::jsonb
             WHERE id=$1 AND state='aberto' AND COALESCE(modelos->'inscritos','{}'::jsonb)=$2::jsonb`,
            [r.id,JSON.stringify(ids)]);
          continue;
        }

        if(r.state==='aberto'){
          const ids=r.modelos?.config?.botao?await inscritosNoFechamento(c,r):await participants(after=>rest.get(reaction(),{
            query:new URLSearchParams(after?{limit:'100',after}:{limit:'100'})
          }));
          const candidatos=await filtrarElegiveis(
            ids, r.modelos?.config?.requisitos, new Date(r.ends).getTime(),
            id=>ch.guild.members.fetch({user:id,force:true,cache:false})
          );
          r.entrants=candidatos.length;
          const limite=Math.min(candidatos.length,r.modelos?.config?.quantidade??1);
          const vencedores=[];
          while(vencedores.length<limite){
            const k=indiceSorteado(candidatos.length);
            vencedores.push(candidatos[k]);
            candidatos[k]=candidatos[candidatos.length-1];candidatos.pop();
          }
          r.winner=vencedores[0]??null;
          if(r.modelos)r.modelos={...r.modelos,vencedores};
          // Grava antes de anunciar: se a edição falhar, o vencedor permanece o mesmo.
          await c.query("UPDATE mabel_sorteios SET state='resultado',winner=$2,entrants=$3,modelos=$4::jsonb WHERE id=$1",
            [r.id,r.winner,r.entrants,r.modelos?JSON.stringify(r.modelos):null]);
        }

        await update(r.modelos
          ? {...mensagem(r.modelos.encerrado,r,Math.floor(new Date(r.ends).getTime()/1000)),components:[]}
          : {content:null,embeds:[sorteioEmbed(r,'encerrado')],allowed_mentions:{parse:[]}});
        await c.query("UPDATE mabel_sorteios SET state='encerrado',error=NULL WHERE id=$1",[r.id]);
      }catch(e){
        const missing=[10003,10008].includes(e.code);
        const reason=missing?'Canal ou mensagem removido.':
          'Não foi possível acessar a mensagem. Confira as permissões da Mabel; nova tentativa em um minuto.';
        await c.query("UPDATE mabel_sorteios SET state=CASE WHEN $2 THEN 'indisponível' ELSE state END,retry=now()+interval '1 minute',error=$3 WHERE id=$1",
          [r.id,missing,reason]);
        console.error('Sorteio #'+r.id+':',e.code??e.name);
      }
    }
  }finally{
    try{if(locked)await c.query('SELECT pg_advisory_unlock(137099071)');}
    catch(e){discard=true;throw e;}
    finally{c.release(discard);}
  }
}

