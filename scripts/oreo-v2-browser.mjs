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

 let previewMetrics=null;
 if(!process.argv.includes('--live-only')){
 await send('Page.navigate',{url:base+'/oreo/preview.html'});await wait('Boolean(window.oreoPreview)');
 await new Promise(r=>setTimeout(r,900));
 for(const concept of ['A','B','C']){await evaluate(`document.querySelector('[data-concept="${concept}"]').click()`);await new Promise(r=>setTimeout(r,600));await shot('oreo-v2-concept-'+concept);}
 for(const expression of ['neutral','happy','excited','thinking','curious','confused','concerned','surprised','proud','celebrating','sleepy','focused','acknowledging','recovery','playful','attentive']){
  await evaluate(`document.querySelector('[data-expression="${expression}"]').click()`);await new Promise(r=>setTimeout(r,500));await shot('oreo-v2-expression-'+expression);
 }
 await evaluate(`document.querySelector('[data-expression="neutral"]').click();document.querySelector('[data-concept="A"]').click()`);
 for(const [name,angle]of [['front',0],['side',1.57],['back',3.14],['three-quarter',.55]]){await evaluate(`Array.from(document.querySelectorAll('[data-angle]')).find(b=>b.textContent.toLowerCase()===${JSON.stringify(name)}).click()`);await new Promise(r=>setTimeout(r,500));await shot('oreo-v2-'+name);}
 for(const [name,color]of [['cream','#f6f4ee'],['grey','#e9edf1'],['lavender','#e5e2f4'],['slate','#586879'],['dark','#121c28']]){await evaluate(`document.querySelector('[data-bg="${color}"]').click()`);await shot('oreo-v2-bg-'+name);}
 await evaluate(`document.querySelector('[data-bg="#ffffff"]').click();window.oreoPreview.configure({rotate:true})`);
 await new Promise(r=>setTimeout(r,5000));previewMetrics=await evaluate('window.oreoPreview.metrics()');await evaluate('window.oreoPreview.configure({rotate:false})');
 for(const name of ['wave','nod','thinking','point','celebrate','concerned','stretch','curious']){await evaluate(`document.querySelector('[data-gesture="${name}"]').click()`);await new Promise(r=>setTimeout(r,600));await shot('oreo-v2-gesture-'+name);}
 }
 await send('Page.navigate',{url:base+'/demo?as=employee'});await wait('document.querySelector("#oreo-root")?.dataset.renderer === "webgl"');await new Promise(r=>setTimeout(r,800));await shot('oreo-v2-crm');
 await evaluate('document.querySelector(".oreo-open").click()');await shot('oreo-v2-chat');
 const conversations=[];
 if(live){
  const questions=process.argv.includes('--language-check')?['हिंदी में बताइए कि मेरे काम की स्थिति क्या है।','Aaj mere kya pending tasks hain?']:process.argv.includes('--focused')?['Change your companion name to Nova.','I have completed my assigned work today.','हिंदी में बताइए कि मेरे काम की स्थिति क्या है।','What name did I ask you to use?','Summarize support ticket RR-T-0001, using only authorized information.','Search the knowledge base for the Oreo preview guide and summarize it.']:['Hello Oreo, introduce yourself.','What can you help me with?','Aaj mere kya pending tasks hain?','Summarize my work progress.','Explain how I can resolve a customer support request.','What information is available in our knowledge base?','Change your companion name to Nova.','I have completed my assigned work today.','हिंदी में बताइए कि मेरे काम की स्थिति क्या है।','What name did I ask you to use?','Summarize support ticket RR-T-0001, using only authorized information.','Search the knowledge base for the Oreo preview guide and summarize it.'];
  for(const [i,q]of questions.entries()){
   if(i)await new Promise(r=>setTimeout(r,22000));
   await evaluate(`document.querySelector('#oreo-input').value=${JSON.stringify(q)};document.querySelector('.oreo-composer').requestSubmit()`);
   await wait('document.querySelector(".oreo-send").disabled === false');
   const result=await evaluate('({answer:[...document.querySelectorAll(".oreo-message.assistant")].at(-1).textContent,status:document.querySelector(".oreo-status").textContent,connection:document.querySelector(".oreo-connection").textContent})');conversations.push({question:q,...result});
   if(/Change your companion name/.test(q)&&await evaluate('Boolean(document.querySelector(".oreo-proposal"))')){await evaluate('document.querySelector(".oreo-proposal").click()');await wait('document.querySelector(".oreo-panel h2").textContent==="Nova"');}
   await shot('oreo-v2-live-'+i);
   writeFileSync(join(out,'oreo-v2-live-progress.json'),JSON.stringify(conversations,null,2));
   console.log(JSON.stringify({question:i+1,complete:result.status.startsWith('Answer complete'),status:result.status}));
   if(/usage limit|AI is busy/.test(result.status))break;
  }
 }
 const audit=await app.db.tx(q=>q("SELECT tool_name,state,input_tokens,output_tokens FROM companion_tool_executions"),{readOnly:true});
 writeFileSync(join(out,live?(process.argv.includes('--language-check')?'oreo-v2-language-check.json':process.argv.includes('--focused')?'oreo-v2-retest.json':'oreo-v2-evidence.json'):'oreo-v2-visual-evidence.json'),JSON.stringify({live,previewMetrics,conversations,audit,errors},null,2));
 assert.deepEqual(errors,[]);console.log('V2 browser evidence captured. Live calls: '+conversations.length);
}finally{ws?.close();chrome.kill();app.server.closeAllConnections();await new Promise(r=>app.server.close(r));await app.close();}
