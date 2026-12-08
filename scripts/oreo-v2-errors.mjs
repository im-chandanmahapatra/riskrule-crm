import { makeServer } from '../server.mjs';
import { existsSync,mkdtempSync,mkdirSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const out='output/playwright';mkdirSync(out,{recursive:true});
const chromePath=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if(!chromePath)throw Error('Chromium unavailable.');
const testEnv={OREO_ENABLED:'1',GROQ_API_KEY:'invalid-credential-test',OREO_AI_ENABLED:'1'};
const app=await makeServer({location:':memory:',demo:true,env:testEnv});
await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
const debugPort=9600+Math.floor(Math.random()*300);const profile=mkdtempSync(join(tmpdir(),'oreo-chrome-'));
const chrome=spawn(chromePath,['--headless=new','--no-first-run','--no-default-browser-check','--enable-unsafe-swiftshader',`--remote-debugging-port=${debugPort}`,`--user-data-dir=${profile}`,'about:blank'],{stdio:'ignore',windowsHide:true});
let ws;const errors=[];
try{
 let target;for(let i=0;i<60;i++){try{target=(await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json()).find(t=>t.type==='page');if(target)break;}catch{}await new Promise(r=>setTimeout(r,200));}
 if(!target)throw Error('Browser startup unavailable.');ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let seq=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result?.value;};
 const wait=async expression=>{for(let i=0;i<100;i++){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,100));}console.error('UI state:',await evaluate('({status:document.querySelector(".oreo-status")?.textContent,messages:document.querySelector(".oreo-messages")?.textContent})'));throw Error('Wait timed out: '+expression);};
 const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});writeFileSync(join(out,name+'.png'),Buffer.from(r.data,'base64'));};
 await send('Page.enable');await send('Runtime.enable');await send('Performance.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});

 await send('Network.enable');await send('Page.navigate',{url:base+'/demo?as=employee'});await wait('Boolean(document.querySelector(".oreo-open"))');await evaluate('document.querySelector(".oreo-open").click()');
 await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await evaluate('document.querySelector("#oreo-input").value="My pending tasks";document.querySelector(".oreo-composer").requestSubmit()');await wait('document.querySelector(".oreo-send").disabled === false');
 assert.match(await evaluate('document.querySelector(".oreo-status").textContent'),/Connection interrupted/);await shot('oreo-v2-network-failure');
 await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await evaluate('document.querySelector(".oreo-retry").click()');await wait('document.querySelector(".oreo-send").disabled === false');
 assert.match(await evaluate('document.querySelector(".oreo-status").textContent'),/authentication failed/);await shot('oreo-v2-invalid-key');
 testEnv.GROQ_API_KEY=undefined;
 await evaluate('document.querySelector(".oreo-retry").click()');await wait('document.querySelector(".oreo-status").textContent.includes("No AI request")');await shot('oreo-v2-network-recovered-local');
 const state=await evaluate('fetch("/api/state").then(r=>r.json())');const task=state.tasks.find(t=>t.assigneeId===state.me.id&&t.status!=="Done");
 assert.ok(task);
 const complete=await evaluate(`import('/core/api.mjs').then(m=>m.command('taskStatus',{id:${JSON.stringify(task.id)},version:${task.version},status:'Done'}))`);
 assert.equal(complete.taskCompleted,true);await wait('document.querySelector(".oreo-bubble").textContent.includes("Task marked complete")');await shot('oreo-v2-verified-task-completion');
 writeFileSync(join(out,'oreo-v2-error-evidence.json'),JSON.stringify({browserOffline:true,actualProvider401:true,networkRecovery:'local fallback; not a live AI success',verifiedTaskCompletion:true,errors},null,2));assert.deepEqual(errors,[]);console.log('Offline, real invalid-key, local recovery and verified task event checks passed.');
}finally{ws?.close();chrome.kill();app.server.closeAllConnections();await new Promise(r=>app.server.close(r));await app.close();}
