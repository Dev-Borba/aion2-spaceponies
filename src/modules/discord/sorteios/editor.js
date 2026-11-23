const limites={content:2000,author:256,title:256,description:4096,footer:2048};
const links=['url','authorUrl','authorIcon','thumbnail','image','footerIcon'];
function erro(m){throw Object.assign(new Error(m),{statusCode:400});}
export function mensagem(o,r,fim){
  if(!o||typeof o!=='object')erro('Modelo de embed inválido.');
  const vars={premio:String(r.prize),emoji:'🎉',numero:String(r.id),
    encerra_em:'<t:'+fim+':F>',ganhadores:String(r.modelos?.config?.quantidade??1),
    vencedor:r.modelos?.vencedores?.length
      ? r.modelos.vencedores.map(id=>'<@'+id+'>').join(', ')
      : r.winner?'<@'+r.winner+'>':'Sem vencedor',
    participantes:String(r.entrants??0)};
  function texto(v,max){
    if(v==null)return '';
    if(typeof v!=='string')erro('Texto inválido.');
    const s=v.trim().replace(/\{(\w+)\}/g,(m,k)=>Object.hasOwn(vars,k)?vars[k]:m);
    if(s.length>max)erro('Texto muito longo após substituir as variáveis (limite: '+max+').');
    return s;
  }
  const t={};for(const [k,max] of Object.entries(limites))t[k]=texto(o[k],max);
  for(const k of links){
    if(!o[k])continue;
    let u;try{u=new URL(o[k]);}catch{erro('URL inválida: '+k);}
    if(typeof o[k]!=='string'||o[k].length>2048||!['https:','http:'].includes(u.protocol)||u.username||u.password)
      erro('Use um link HTTP ou HTTPS válido em '+k+'.');
  }
  if(!/^#[0-9a-f]{6}$/i.test(o.color))erro('Cor de embed inválida.');
  if((o.authorIcon||o.authorUrl)&&!t.author)erro('Preencha o nome do autor para usar seu link ou ícone.');
  if(o.footerIcon&&!t.footer)erro('Preencha o rodapé para usar seu ícone.');
  if(o.url&&!t.title)erro('Preencha o título para usar seu link.');
  const e={color:parseInt(o.color.slice(1),16)};
  if(t.author)e.author={name:t.author,url:o.authorUrl||undefined,icon_url:o.authorIcon||undefined};
  if(t.title)e.title=t.title;
  if(o.url)e.url=o.url;
  if(t.description)e.description=t.description;
  if(o.thumbnail)e.thumbnail={url:o.thumbnail};
  if(o.image)e.image={url:o.image};
  if(t.footer)e.footer={text:t.footer,icon_url:o.footerIcon||undefined};
  if(o.timestamp===true)e.timestamp=new Date(fim*1000).toISOString();
  if(!Array.isArray(o.fields)||o.fields.length>25)erro('Use até 25 campos por embed.');
  e.fields=o.fields.map(f=>{
    const name=texto(f?.name,256),value=texto(f?.value,1024);
    if(!name||!value)erro('Cada campo precisa de nome e valor. Preencha ou remova o campo vazio.');
    return {name,value,inline:f.inline===true};
  });
  if(!t.author&&!t.title&&!t.description&&!o.thumbnail&&!o.image&&!t.footer&&!e.fields.length)
    erro('Adicione ao menos um texto, campo ou imagem à embed.');
  const total=[t.author,t.title,t.description,t.footer,...e.fields.flatMap(f=>[f.name,f.value])]
    .reduce((n,s)=>n+s.length,0);
  if(total>6000)erro('A embed ultrapassa 6000 caracteres após substituir as variáveis.');
  return {content:t.content||null,embeds:[e],allowed_mentions:{parse:[]}};
}

export async function salvarNaFila(db,enqueue,guild,channel,user,prize,minutes,modelos){
  if(modelos==null)return enqueue(db,guild,channel,user,prize,minutes);
  for(const etapa of ['aberto','encerrado']){
    const exemplo={prize,id:'9999999999999999999',winner:'99999999999999999999',entrants:999999999};
    const n=modelos.config?.quantidade??1;
    mensagem(modelos[etapa],{...exemplo,modelos:{config:modelos.config,
      vencedores:Array.from({length:n},()=>exemplo.winner)}},1999999999);
    mensagem(modelos[etapa],{...exemplo,winner:null,entrants:0},1999999999);
  }
  const c=await db.connect();
  try{
    await c.query('BEGIN');
    const id=await enqueue(c,guild,channel,user,prize,minutes);
    await c.query('UPDATE mabel_sorteios SET modelos=$2::jsonb WHERE id=$1',[id,JSON.stringify(modelos)]);
    await c.query('COMMIT');return id;
  }catch(e){await c.query('ROLLBACK');throw e;}
  finally{c.release();}
}