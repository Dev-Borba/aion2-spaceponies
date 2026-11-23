import test from 'node:test';
import assert from 'node:assert/strict';
import {validarRequisitos,motivoBloqueio} from '../src/modules/discord/sorteios/requisitos.js';
const cargos=[{id:'recruta'},{id:'poneis'},{id:'suspenso'}];
test('aceita qualquer obrigatório, com prioridade para bloqueio',()=>{
  const r=validarRequisitos({obrigatorios:['recruta','poneis'],bloqueados:['suspenso']},cargos);
  assert.equal(motivoBloqueio(r,['poneis']), '');
  assert.match(motivoBloqueio(r,[]),/obrigatório/);
  assert.match(motivoBloqueio(r,['recruta','suspenso']),/bloqueado/);
});
test('conta e ingresso usam dias completos, inclusive no limite exato',()=>{
  const dia=86400000, agora=100*dia;
  const r=validarRequisitos({diasConta:30,diasServidor:7});
  assert.equal(motivoBloqueio(r,[],70*dia,93*dia,agora),'');
  assert.match(motivoBloqueio(r,[],70*dia+1,93*dia,agora),/conta/);
  assert.match(motivoBloqueio(r,[],70*dia,93*dia+1,agora),/servidor/);
  assert.match(motivoBloqueio(r,[],70*dia,NaN,agora),/servidor/);
  assert.equal(motivoBloqueio(null,[]),'');
});
test('rejeita cargo externo, conflito e dias inválidos',()=>{
  assert.throws(()=>validarRequisitos({obrigatorios:['externo']},cargos));
  assert.throws(()=>validarRequisitos({obrigatorios:['poneis'],bloqueados:['poneis']},cargos));
  assert.throws(()=>validarRequisitos({diasConta:-1}));
  assert.throws(()=>validarRequisitos({diasServidor:1.5}));
});
