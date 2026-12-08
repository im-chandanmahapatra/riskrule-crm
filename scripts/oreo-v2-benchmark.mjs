import { makeServer } from '../server.mjs';
import { existsSync,mkdtempSync,mkdirSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const out='output/playwright';mkdirSync(out,{recursive:true});
const chromePath=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if(!chromePath)throw Error('Chromium unavailable.');
const live=process.argv.includes('--live');
const app=await makeServer({location:':memory:',demo:true,env:{OREO_ENABLED:'1',OREO_DEV_PREVIEW:'1',GROQ_API_KEY:live?process.env.GROQ_API_KEY:undefined,OREO_AI_ENABLED:live?'1':'0'}});
if(live)await app.db.tx(q=>q("INSERT INTO kb_articles(id,slug,title,category,summary,body,updated_at,publication_status,audience) VALUES('oreo-preview-fixture','oreo-preview-fixture','Oreo preview guide (test fixture)','General Support','Development preview test fixture','This is an isolated test fixture, not company policy. The development Character Studio at /oreo/preview.html lets you select expressions, camera views, lighting and backgrounds. It is disabled in production.',?,'approved','all_staff')",new Date().toISOString()));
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
 const wait=async expression=>{for(let i=0;i<450;i++){if(await evaluate(expression))return;await new Promise(r=>setTimeout(r,100));}console.error('UI state:',await evaluate('({status:document.querySelector(".oreo-status")?.textContent,messages:document.querySelector(".oreo-messages")?.textContent})'));throw Error('Wait timed out: '+expression);};
 const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});writeFileSync(join(out,name+'.png'),Buffer.from(r.data,'base64'));};
 await send('Page.enable');await send('Runtime.enable');await send('Performance.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});


 const samples=[];
 for(const size of ['studio','compact']){
  await send('Page.navigate',{url:base+'/oreo/preview.html'+(size==='compact'?'?compact=1':'')});await wait('Boolean(window.oreoPreview)');
  await evaluate('window.oreoPreview.configure({rotate:true,quality:"high"})');await new Promise(r=>setTimeout(r,2000));
  for(const quality of ['high','low']){
   await evaluate(`window.oreoPreview.configure({quality:'${quality}'});window.oreoPreview.resetMetrics()`);
   await new Promise(r=>setTimeout(r,5000));samples.push({size,quality,...await evaluate('window.oreoPreview.metrics()')});
  }
 }
 const driver=await evaluate('(()=>{const g=document.querySelector("canvas").getContext("webgl2");const e=g.getExtension("WEBGL_debug_renderer_info");return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):"unavailable";})()');
 writeFileSync(join(out,'oreo-v2-benchmark.json'),JSON.stringify({method:'Two-second warmup; five uninterrupted seconds per quality, no screenshots during sample; desktop headless browser',driver,samples,errors},null,2));assert.deepEqual(errors,[]);console.log(JSON.stringify({driver,samples}));
}finally{ws?.close();chrome.kill();app.server.closeAllConnections();await new Promise(r=>app.server.close(r));await app.close();}
