import test from 'node:test';
import assert from 'node:assert/strict';
import {definitions} from '../src/commands/definitions.js';
import {handle} from '../src/commands/handler.js';
test('comandos serializam com permissões administrativas',()=>{const cs=definitions.map(d=>d.toJSON());assert.equal(cs.length,5);for(const c of cs.filter(c=>['painel','evento','alertas'].includes(c.name)))assert.ok(c.default_member_permissions);});
test('nega alteração sem Gerenciar Servidor',async()=>{let reply;await handle({isChatInputCommand:()=>true,isButton:()=>false,guildId:'g',commandName:'evento',memberPermissions:{has:()=>false},reply:r=>reply=r},{},'g');assert.match(reply.content,/Gerenciar Servidor/);});
test('nega outro servidor',async()=>{let reply;await handle({isChatInputCommand:()=>true,isButton:()=>false,guildId:'other',reply:r=>reply=r},{},'g');assert.match(reply.content,/restrito/);});
