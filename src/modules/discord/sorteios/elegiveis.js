import {motivoBloqueio} from './requisitos.js';

export async function filtrarElegiveis(ids, regras, fim, buscarMembro){
  if(!Number.isFinite(fim)) throw Error('Prazo do sorteio inválido.');
  const elegiveis=[];
  for(const id of new Set(ids)){
    let membro;
    try{
      membro=await buscarMembro(id);
    }catch(erro){
      if(Number(erro?.code)===10007) continue;
      throw erro;
    }
    const entrada=membro.joinedTimestamp;
    if(membro.user.bot || (Number.isFinite(entrada) && entrada>fim)) continue;
    const motivo=motivoBloqueio(
      regras, membro.roles.cache.keys(), membro.user.createdTimestamp, entrada, fim
    );
    if(!motivo) elegiveis.push(id);
  }
  return elegiveis;
}
