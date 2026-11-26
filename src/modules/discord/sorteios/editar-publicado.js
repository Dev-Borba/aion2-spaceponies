import {randomUUID} from 'node:crypto';
import {mensagem} from './editor.js';

// O autor é a conta Discord registrada na criação, nunca o texto "autor" da embed.
const filtro = "id=$1 AND guild_id=$2 AND actor=$3 AND state='aberto' AND ends>clock_timestamp() AND jsonb_typeof(modelos->'aberto')='object'";
const negado='Somente quem criou um sorteio ainda aberto pode editar esta mensagem.';
const campos=[['title','Título',256],['description','Descrição',4000,2],
  ['color','Cor HEX',7],['image','URL da imagem principal',2048],['footer','Rodapé',2048]];

export async function editarPublicado(i,db,id,salvar,prefixo){
  const args=[id,i.guildId,i.user.id];
  const responder=content=>salvar?i.editReply({content}):i.reply({content,flags:64});
  if(salvar)await i.deferReply({flags:64});
  const {rows:[r]}=await db.query('SELECT id, prize, modelos, ends FROM mabel_sorteios WHERE '+filtro,args);
  if(!r)return responder(negado);
  const atual=r.modelos.aberto;
  // Descrições acima do limite do formulário permanecem intactas.
  const disponiveis=campos.filter(([k,,max])=>(atual[k]?.length??0)<=max);
  if(!salvar)return i.showModal({
    title:'Editar sorteio #'+id,custom_id:prefixo+'gravar-'+id,
    components:disponiveis.map(([k,label,max,style=1])=>({type:18,label,
      component:{type:4,custom_id:k,style,max_length:max,required:k==='color',
        ...(atual[k]?{value:atual[k]}:{})}}))
  });
  const novo={...atual};
  for(const [k] of disponiveis){
    if(i.fields.fields.has(k))novo[k]=i.fields.getTextInputValue(k).trim();
  }
  try{mensagem(novo,r,Math.floor(new Date(r.ends).getTime()/1000));}
  catch(e){if(e.statusCode===400)return responder(e.message);throw e;}
  // Só a embed de abertura muda. Inscrições feitas durante a edição são preservadas.
  const q=await db.query(`UPDATE mabel_sorteios SET modelos=
    jsonb_set(modelos,'{aberto}',$4::jsonb) || jsonb_build_object('edicaoPendente',$5::text)
    WHERE `+filtro+" AND modelos->'aberto'=$6::jsonb",
    [...args,JSON.stringify(novo),randomUUID(),JSON.stringify(atual)]);
  return responder(q.rowCount?'Edição salva. A Mabel vai atualizar a mensagem original.':
    'O sorteio encerrou ou mudou durante a edição. Abra a lista novamente.');
}
