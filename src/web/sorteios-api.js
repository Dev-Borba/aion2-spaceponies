import {validarRequisitos} from '../modules/discord/sorteios/requisitos.js';
import {createDashboardTicketApi as criarValidadorDeEmoji} from './dashboard-ticket-api.js';
import {validarBotao} from '../modules/discord/sorteios/botao.js';
import {salvarNaFila} from '../modules/discord/sorteios/editor.js';
import {fail,sendJson,getGuildId,verifyWrite,readJson} from './dashboard-announcement-api.js';
import {requireGuildAccess} from './guild-access.js';
import {createDiscordBotApi} from './discord-bot-api.js';
import {enqueue} from '../modules/discord/sorteios/service.js';

export function sorteiosApi({auth,config,db}){
  const api=createDiscordBotApi(config);
  const validadorEmoji=criarValidadorDeEmoji({auth,config,db});
  return async(req,res,url)=>{
    if(url.pathname!='/api/dashboard/sorteios')return false;
    try{
      if(!['GET','POST'].includes(req.method))fail('Método inválido.',405);
      const session=auth.getSession(req);
      if(!session?.user?.id)fail('Entre pelo Discord.',401);
      const guild=getGuildId(url);
      if(req.method==='POST')verifyWrite(req,session,config);
      await requireGuildAccess(session,guild,api);
      const {channels}=await api.listChannels(guild);
      if(req.method==='POST'){
        const b=await readJson(req);
        if(b.botao!=null){
          b.botao=validarBotao(b.botao);
          if(b.botao.emoji.startsWith('<')){
            await validadorEmoji.validateCustomEmojis(guild,{options:[{emoji:b.botao.emoji}]});
          }
        }
        if(!channels.some(x=>x.id===b.channel))fail('Escolha um canal deste servidor.');
        let minutos=b.minutes, modelos=b.modelos;
        if(b.termino!==undefined || b.ganhadores!==undefined){
          const fim=typeof b.termino==='string'?Date.parse(b.termino):NaN;
          const restante=fim-Date.now(), quantidade=b.ganhadores;
          if(!Number.isFinite(fim)||restante<=0||restante>30*86400000)
            fail('Escolha uma data futura, dentro dos próximos 30 dias.');
          if(!Number.isInteger(quantidade)||quantidade<1||quantidade>20)
            fail('Escolha entre 1 e 20 ganhadores.');
          if(!modelos?.aberto||!modelos?.encerrado)fail('Confira os modelos de abertura e resultado.');
          minutos=Math.max(1,Math.ceil(restante/60000));
          const precisaCargos=b.requisitos?.obrigatorios?.length||b.requisitos?.bloqueados?.length;
          const cargos=precisaCargos?(await api.listRoles(guild)).filter(c=>c.id!==guild):[];
          const requisitos=validarRequisitos(b.requisitos,cargos);
          if(!b.botao&&(requisitos.obrigatorios.length||requisitos.bloqueados.length||
              requisitos.diasConta||requisitos.diasServidor))fail('Requisitos exigem participação por botão.');
          modelos={aberto:modelos.aberto,encerrado:modelos.encerrado,
            config:{requisitos,fim:Math.floor(fim/1000),quantidade,...(b.botao==null?{}:{botao:validarBotao(b.botao)})}};
        }else if(modelos){
          modelos={aberto:modelos.aberto,encerrado:modelos.encerrado};
        }
        const id=await salvarNaFila(db,enqueue,guild,b.channel,session.user.id,b.prize,minutos,modelos);
        sendJson(req,res,201,{id});
      }else{
        const {rows}=await db.query(
          `SELECT id,prize,state,msg,channel_id,ends,winner,modelos->'vencedores' AS vencedores,entrants,error FROM mabel_sorteios WHERE guild_id=$1 ORDER BY id DESC LIMIT 50`,[guild]);
        sendJson(req,res,200,{rows,channels,csrf:session.csrfToken});
      }
    }catch(e){
      const code=[400,401,403,405,408,413,415,502,503].includes(e.statusCode)?e.statusCode:500;
      sendJson(req,res,code,{error:code===500?'Não foi possível consultar os sorteios.':e.message});
    }
    return true;
  };
}

