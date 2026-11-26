import test from 'node:test';
import assert from 'node:assert/strict';
import {editarPublicado} from '../src/modules/discord/sorteios/editar-publicado.js';
import {processSorteios} from '../src/modules/discord/sorteios/bot.js';
const aberto={title:'Original',description:'Boa sorte',color:'#006400',fields:[]};
const registro={id:'12',actor:'ana',guild_id:'g',prize:'VIP',state:'aberto',recebendo:true,ends:new Date(Date.now()+60000),channel_id:'canal',msg:'123',modelos:{aberto,inscritos:{leo:true},config:{botao:{}}}};
function mock(user){
  const resposta=[],sql=[];
  const i={user:{id:user},guildId:'g',fields:{fields:new Map([['title',1]]),getTextInputValue:()=>'Novo'},
    deferReply:async()=>{},editReply:x=>resposta.push(x),reply:x=>resposta.push(x),showModal:x=>resposta.push(x)};
  const db={query:async(q,args)=>{
    sql.push(q);
    assert.match(q,/actor=\$3/);assert.match(q,/guild_id=\$2/);assert.match(q,/ends>clock_timestamp\(\)/);
    assert.deepEqual(args.slice(0,3),['12','g',user]);
    if(q.startsWith('SELECT'))return {rows:user==='ana'?[registro]:[]};
    assert.equal(JSON.parse(args[3]).title,'Novo');return {rowCount:1};
  }};
  return {i,db,resposta,sql};
}
test('outro usuário não abre nem salva uma edição pelo ID',async()=>{
  for(const salvar of [false,true]){
    const m=mock('outro');await editarPublicado(m.i,m.db,'12',salvar,'sgedit:x:');
    assert.equal(m.sql.length,1);assert.match(m.resposta[0].content,/Somente quem criou/);
  }
});
test('criadora abre o modelo preenchido e salva a embed de abertura',async()=>{
  const m=mock('ana');await editarPublicado(m.i,m.db,'12',false,'sgedit:x:');
  assert.equal(m.resposta[0].components[0].component.value,'Original');
  await editarPublicado(m.i,m.db,'12',true,'sgedit:x:');
  assert.match(m.sql.at(-1),/jsonb_set\(modelos,'\{aberto\}'/);
  assert.match(m.resposta.at(-1).content,/Edição salva/);
});
test('worker edita a mesma mensagem, sem substituir os componentes ou as reações',async()=>{
  const chamadas=[];
  const r={...registro,modelos:{...registro.modelos,edicaoPendente:'revisao'}};
  const c={query:async(q)=>({rows:q.includes('pg_try')?[{ok:true}]:q.includes('SELECT *,')?[r]:[]}),release(){}};
  const client={on(){},channels:{fetch:async()=>({guildId:'g',type:0})},rest:{patch:async(path,{body})=>chamadas.push({path,body})}};
  await processSorteios({connect:async()=>c},client);
  assert.equal(chamadas.length,1);assert.equal(chamadas[0].path,'/channels/canal/messages/123');
  assert.equal(chamadas[0].body.embeds[0].title,'Original');assert.ok(!('components' in chamadas[0].body));
});
