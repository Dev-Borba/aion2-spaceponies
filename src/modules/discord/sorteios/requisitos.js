const DIA=86400000;
function invalido(texto){throw Object.assign(Error(texto),{statusCode:400});}
export function validarRequisitos(r={},cargos=[]){
  if(!r||typeof r!=='object'||Array.isArray(r))invalido('Requisitos inválidos.');
  const permitidos=new Set(cargos.map(c=>c.id));
  function lista(v=[]){
    if(!Array.isArray(v)||v.length>250||v.some(id=>!permitidos.has(id)))
      invalido('Um cargo não pertence mais ao servidor. Reabra o editor.');
    return [...new Set(v)];
  }
  function dias(n=0){
    if(!Number.isInteger(n)||n<0||n>3650)invalido('Informe de 0 a 3650 dias inteiros.');
    return n;
  }
  const obrigatorios=lista(r.obrigatorios),bloqueados=lista(r.bloqueados);
  if(obrigatorios.some(id=>bloqueados.includes(id)))
    invalido('O mesmo cargo não pode ser obrigatório e bloqueado.');
  return {obrigatorios,bloqueados,diasConta:dias(r.diasConta),diasServidor:dias(r.diasServidor)};
}
export function motivoBloqueio(r,cargos,criacao,entrada,agora=Date.now()){
  if(!r)return '';
  const tem=new Set(cargos);
  if(r.bloqueados?.some(id=>tem.has(id)))return 'Você tem um cargo bloqueado neste sorteio.';
  if(r.obrigatorios?.length&&!r.obrigatorios.some(id=>tem.has(id)))
    return 'Você precisa ter pelo menos um dos cargos obrigatórios deste sorteio.';
  if(r.diasConta&&(!Number.isFinite(criacao)||agora-criacao<r.diasConta*DIA))
    return 'Sua conta precisa ter pelo menos '+r.diasConta+' dia(s) completos.';
  if(r.diasServidor&&(!Number.isFinite(entrada)||agora-entrada<r.diasServidor*DIA))
    return 'Você precisa estar no servidor há pelo menos '+r.diasServidor+' dia(s) completos.';
  return '';
}
