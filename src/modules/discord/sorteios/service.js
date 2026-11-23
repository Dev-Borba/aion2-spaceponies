import {randomInt} from 'node:crypto';

export const emoji='🎉';

export async function enqueue(db,guild,channel,actor,prize,minutes){
  if(typeof prize!=='string'||!prize.trim()||prize.trim().length>200||
     !Number.isInteger(minutes)||minutes<1||minutes>43200){
    throw Object.assign(Error('Informe um prêmio de até 200 caracteres e uma duração entre 1 e 43200 minutos.'),{statusCode:400});
  }
  const result=await db.query(
    'INSERT INTO mabel_sorteios(guild_id,channel_id,actor,prize,minutes) VALUES($1,$2,$3,$4,$5) RETURNING id',
    [guild,channel,actor,prize.trim(),minutes]
  );
  return result.rows[0].id;
}

export async function participants(fetchPage){
  const ids=new Set();
  let after;
  for(;;){
    const page=await fetchPage(after);
    for(const user of page) if(!user.bot) ids.add(user.id);
    if(page.length<100) break;
    const next=page.reduce((max,u)=>BigInt(u.id)>BigInt(max)?u.id:max,'0');
    if(after && BigInt(next)<=BigInt(after)) throw Error('Paginação de reações inválida.');
    after=next;
  }
  return [...ids];
}

export function choose(ids){
  return ids.length ? ids[randomInt(ids.length)] : null;
}

