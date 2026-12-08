import test from 'node:test';
import assert from 'node:assert/strict';
import { makeServer } from '../server.mjs';
import { executeTool, searchKnowledge } from '../lib/oreo/tools.mjs';
import { validatePreferences, getPreferences } from '../lib/oreo/preferences.mjs';
import { AnimationMachine } from '../public/oreo/animation-machine.mjs';
import { converse, readGroqStream } from '../lib/oreo/groq.mjs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Oreo preferences reject privilege fields and unsupported memory',()=>{
 assert.throws(()=>validatePreferences({role:'Owner'}));assert.throws(()=>validatePreferences({memory:true}));
 assert.throws(()=>validatePreferences({name:'x'.repeat(41)}));assert.throws(()=>validatePreferences({timezone:'bad/time'}));
 assert.throws(()=>validatePreferences({bodyMaterial:'gold_plated'}));
 assert.throws(()=>validatePreferences({eyeColour:'neon_red'}));
 assert.throws(()=>validatePreferences({accentIntensity:5}));
 assert.throws(()=>validatePreferences({scale:2.5}));
 assert.equal(validatePreferences({name:'Milo',focus:true,bodyMaterial:'pearl_titanium',eyeColour:'mint_green',personality:'playful',intensity:'expressive'}).bodyMaterial,'pearl_titanium');
});
test('animation priority, cooldown, unknown commands and expiry',()=>{
 let time=0;const m=new AnimationMachine(()=>time);
 assert.equal(m.request('arbitrary_code'),false);assert.equal(m.request('wave'),true);assert.equal(m.request('blink'),false);
 assert.equal(m.request('__proto__'),false);assert.equal(m.request('constructor'),false);
 assert.equal(m.request('focus'),true);assert.equal(m.request('celebrate'),false);
 m.request('calm',{force:true});time=4;assert.equal(m.tick(),'calm');assert.equal(m.request('wave'),false);time=31;assert.equal(m.request('wave'),true);
});
test('no credentials means explicit unavailable, never a fabricated AI answer',async()=>{
 let network=false;await assert.rejects(converse({env:{},messages:[],tools:[],execute:()=>{},fetchImpl:()=>{network=true;}}),/not configured/);assert.equal(network,false);
});

test('provider failures are sanitized; rate limits retry only within the bounded policy',async()=>{
 const env={GROQ_API_KEY:'invalid-test-credential'};
 let count=0;
 await assert.rejects(converse({env,messages:[],tools:[],fetchImpl:async()=>{count++;return new Response('',{status:429,headers:{'retry-after':'0'}});}}),/busy/);
 assert.equal(count,3);
 count=0;await assert.rejects(converse({env,messages:[],tools:[],fetchImpl:async()=>{count++;return new Response('',{status:429,headers:{'retry-after':'138'}});}}),/3 minute/);assert.equal(count,1);
 await assert.rejects(converse({env,messages:[],tools:[],fetchImpl:async()=>new Response('provider-internal-details',{status:401})}),/authentication failed/);
 await assert.rejects(converse({env,messages:[],tools:[],fetchImpl:async()=>{throw new TypeError('network disconnected');}}),/network disconnected/);
 const controller=new AbortController();controller.abort();let called=false;
 await assert.rejects(converse({env,messages:[],tools:[],signal:controller.signal,fetchImpl:async()=>{called=true;}}),/Cancelled/);assert.equal(called,false);
});
test('Oreo API isolates roles/preferences/history, denies injection and persists across requests',async t=>{
 const app=await makeServer({location:':memory:',demo:true,env:{}});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 t.after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));await app.close();});
 const cookie=async role=>(await fetch(base+'/demo?as='+role,{redirect:'manual'})).headers.get('set-cookie').split(';')[0];
 const employee=await cookie('employee'),owner=await cookie('owner'),hr=await cookie('hr');
 const req=(path,c,method='GET',body)=>fetch(base+'/api/oreo/'+path,{method,headers:{cookie:c||'',origin:base,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 assert.equal((await req('preferences')).status,401);
 const p=await(await req('preferences',employee)).json();assert.equal(p.preferences.name,'Oreo');
 assert.equal((await req('preferences',employee,'PATCH',{version:0,preferences:{name:'Nova',focus:true}})).status,200);
 assert.equal((await req('preferences',employee,'PATCH',{version:0,preferences:{name:'Stale'}})).status,409);
 assert.equal((await(await req('preferences',owner)).json()).preferences.name,'Oreo');
 assert.equal((await(await req('preferences',hr)).json()).preferences.name,'Oreo');
 assert.equal((await(await req('preferences',employee)).json()).preferences.name,'Nova');
 assert.equal((await req('preferences',employee,'PATCH',{version:1,preferences:{role:'Owner'}})).status,400);
 const state=await(await fetch(base+'/api/state',{headers:{cookie:employee}})).json();const me=state.me;
 await app.db.tx(async q=>{
  await assert.rejects(executeTool(q,me,'get_business_summary',{}),/unavailable/);
  await assert.rejects(executeTool(q,me,'get_hr_summary',{}),/unavailable/);
  await assert.rejects(executeTool(q,me,'get_my_tasks',{userId:'other'}),/Invalid/);
  await assert.rejects(executeTool(q,me,'execute_sql',{}),/unavailable/);
  const ticket=await executeTool(q,me,'get_ticket',{id:'RR-T-0001'});assert.equal(ticket.result.code,'RR-T-0001');assert.equal(ticket.result.customerEmail,undefined);
  await assert.rejects(executeTool(q,me,'get_ticket',{id:'RR-T-999999999'}),/unavailable/);
  const proposal=await executeTool(q,me,'suggest_companion_name',{name:'Nova'});assert.deepEqual(proposal.result,{name:'Nova',requiresClick:true});
  await q("INSERT INTO kb_articles(id,slug,title,category,summary,body,updated_at,publication_status,audience) VALUES('private-oreo','private-oreo','SECRET policy','General Support','secret','secret payroll',?,'approved','owner')",new Date().toISOString());
  assert.equal((await searchKnowledge(q,me,'secret')).length,0);
 });
 const answer=await req('messages',employee,'POST',{text:'My pending tasks',requestId:'test-request-123'});assert.equal(answer.status,200);const stream=await answer.text();assert.match(stream,/"engine":"local"/);assert.match(stream,/event: done/);assert.doesNotMatch(stream,/payroll/);
 assert.equal((await(await req('history',owner)).json()).messages.length,0);
 const saved=(await(await req('history',employee)).json()).messages;
 assert.deepEqual(saved.map(m=>m.role),['user','assistant']);
 assert.equal((await req('messages',employee,'POST',{text:'retry',requestId:'test-request-123'})).status,409);
 assert.equal((await req('history',employee,'DELETE')).status,200);assert.equal((await(await req('history',employee)).json()).messages.length,0);
 assert.equal((await fetch(base+'/oreo/preview.html')).status,404);
 assert.equal((await fetch(base+'/oreo/%70review.html')).status,404);
});

test('provider stream validates completion, fragmented tool arguments and usage without live inference',async()=>{
 const packets=[{choices:[{delta:{tool_calls:[{index:0,id:'call-1',function:{name:'get_ticket',arguments:'{"id":'}}]}}]},
 {choices:[{delta:{tool_calls:[{index:0,function:{arguments:'"ticket-1"}'}}]},finish_reason:'tool_calls'}]},
 {usage:{prompt_tokens:23,completion_tokens:9}},{usage:{prompt_tokens:23,completion_tokens:9}}];
 const source=packets.map(p=>'data: '+JSON.stringify(p)+'\n\n').join('')+'data: [DONE]\n\n';
 const bytes=new TextEncoder().encode(source);
 const response={body:new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close();}})};
 const result=await readGroqStream(response);
 assert.deepEqual(JSON.parse(result.toolCalls[0].function.arguments),{id:'ticket-1'});
 assert.equal(result.inputTokens,23);assert.equal(result.outputTokens,9);
 await assert.rejects(readGroqStream(new Response('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n')),/incomplete/);
 await assert.rejects(readGroqStream(new Response('data: {"choices":[{"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')),/usage/);
});

test('preferences survive a real SQLite close and restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'oreo-persistence-'));
 const location=join(dir,'crm.sqlite');
 let app=await makeServer({location:':memory:',demo:true,env:{}});
 const start=async()=>{await new Promise(r=>app.server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+app.server.address().port;};
 const stop=async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));await app.close();};
 try{
  let base=await start();
  const cookie=(await fetch(base+'/demo?as=employee',{redirect:'manual'})).headers.get('set-cookie').split(';')[0];
  const state=await(await fetch(base+'/api/state',{headers:{cookie}})).json();
  const saved=await fetch(base+'/api/oreo/preferences',{method:'PATCH',headers:{cookie,origin:base,'Content-Type':'application/json'},body:JSON.stringify({version:0,preferences:{name:'Persistent Oreo',focus:true}})});
  assert.equal(saved.status,200);await app.db.backup(location);await stop();
  app=await makeServer({location,env:{}});base=await start();
  const data=await app.db.tx(q=>getPreferences(q,state.me.id),{readOnly:true});
  assert.equal(data.preferences.name,'Persistent Oreo');assert.equal(data.preferences.focus,true);assert.equal(data.version,1);
 }finally{await stop();}
});
