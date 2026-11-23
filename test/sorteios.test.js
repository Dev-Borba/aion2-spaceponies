import test from 'node:test';
import assert from 'node:assert/strict';
import {participants,choose,enqueue} from '../src/modules/discord/sorteios/service.js';

test('sorteio lê mais de 100 reações, exclui bots e não duplica participantes',async()=>{
 const ids=await participants(async after=>{
  if(after){assert.equal(after,'100');return [{id:'100'},{id:'101'}];}
  return Array.from({length:100},(_,i)=>({id:String(i+1),bot:i===0}));
 });
 assert.equal(ids.length,100);assert(!ids.includes('1'));assert(ids.includes('101'));
 assert.equal(choose([]),null);assert.equal(choose(['101']),'101');
});
test('sorteio rejeita prêmio vazio e duração inválida antes de gravar',async()=>{
 for(const [prize,minutes] of [[' ',1],['Nitro',0],['Nitro',43201]])
  await assert.rejects(enqueue(null,'g','c','a',prize,minutes),{statusCode:400});
});

