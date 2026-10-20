import test from 'node:test';
import assert from 'node:assert/strict';
import {DateTime} from 'luxon';
import {tick} from '../src/services/alerts.js';
const now=DateTime.fromISO('2026-10-12T23:55:00Z');
function fixture(fail=false){
 const keys=new Set(),states=[];let sends=0;
 const event={id:'1',name:'TESTE',weekdays:[1],local_time:'21:00',timezone:'America/Sao_Paulo',region:'SA',enabled:true,source:'teste',evidence:'teste',verified_by:'1',verified_at:'2026-10-12T00:00:00Z',valid_until:'2026-10-20T00:00:00Z'};
 const db={query:async(sql,v)=>{
  if(sql.startsWith('SELECT * FROM guild_config'))return {rows:[{enabled:true,channel_id:'c',role_id:null,lead_minutes:5}]};
  if(sql.startsWith('SELECT * FROM events'))return {rows:[event]};
  if(sql.startsWith('INSERT INTO deliveries')){const k=JSON.stringify(v);if(keys.has(k))return {rowCount:0};keys.add(k);return {rowCount:1};}
  states.push(v[3]);return {rowCount:1};
 }};
 const client={channels:{fetch:async()=>({guildId:'g',isTextBased:()=>true,send:async payload=>{sends++;assert.deepEqual(payload.allowedMentions.parse,[]);if(fail)throw new Error('network');return {id:'m'};}})}};
 return {db,client,states,sends:()=>sends};
}
test('reserva evita duplicação em ticks concorrentes e reinício',async()=>{const f=fixture();await Promise.all([tick(f.db,f.client,'g',now),tick(f.db,f.client,'g',now)]);await tick(f.db,f.client,'g',now);assert.equal(f.sends(),1);});
test('falha de rede não repete envio ambíguo',async()=>{const f=fixture(true);await tick(f.db,f.client,'g',now);await tick(f.db,f.client,'g',now);assert.equal(f.sends(),1);assert.deepEqual(f.states,['failed']);});
