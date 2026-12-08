import { makeServer } from '../server.mjs';
import { existsSync,mkdtempSync,mkdirSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const out='output/playwright';mkdirSync(out,{recursive:true});
const chromePath=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if(!chromePath)throw Error('Chromium unavailable.');
const app=await makeServer({location:':memory:',demo:true,env:{OREO_ENABLED:process.argv.includes('--disabled')?'0':'1',OREO_DEV_PREVIEW:'1'}});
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
 await send('Page.navigate',{url:base+'/demo?as=employee'});await wait('Boolean(document.querySelector("main"))');
 if(process.argv.includes('--disabled')){await new Promise(r=>setTimeout(r,1000));await shot('oreo-disabled-baseline');writeFileSync(join(out,'baseline-metrics.json'),JSON.stringify(await send('Performance.getMetrics'),null,2));console.log('Disabled baseline captured.');}
 else{
 await wait('document.querySelector("#oreo-root")?.dataset.renderer === "webgl"');
 await new Promise(r=>setTimeout(r,1000));await shot('oreo-desktop');
 const before=await evaluate('document.querySelector("#oreo-root").oreoMetrics()');
 await evaluate('window.oreoCanvas=document.querySelector("#oreo-root canvas")');
 for(let i=0;i<100;i++){await evaluate('location.hash='+JSON.stringify(i%2?'Dashboard':'My Work'));await new Promise(r=>setTimeout(r,40));}
 assert.equal(await evaluate('window.oreoCanvas===document.querySelector("#oreo-root canvas")'),true);
 await evaluate('document.querySelector(".oreo-open").click()');await evaluate('document.querySelector(".oreo-conversation .oreo-quick button").click()');await wait('document.querySelector(".oreo-status").textContent.includes("No AI request")');await shot('oreo-conversation');
 await evaluate('document.querySelector(".oreo-settings-toggle").click(); document.querySelector(".oreo-settings [name=name]").value="Nova";document.querySelector(".oreo-save").click()');await wait('document.querySelector(".oreo-panel h2").textContent==="Nova"');await shot('oreo-settings');
 // Capture a real animation sequence, with explicit preview action.
 await evaluate('Array.from(document.querySelectorAll(".oreo-settings button")).find(b=>b.textContent==="wave").click();document.querySelector(".oreo-close").click()');
 for(let i=0;i<4;i++){await new Promise(r=>setTimeout(r,250));await shot('oreo-wave-'+i);}
 const grip=await evaluate('(()=>{const r=document.querySelector(".oreo-grip").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
 await send('Input.dispatchMouseEvent',{type:'mousePressed',...grip,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:grip.x-220,y:grip.y-70,button:'left',buttons:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:grip.x-220,y:grip.y-70,button:'left',clickCount:1});
 assert.ok(await evaluate('parseFloat(document.querySelector("#oreo-root").style.left)>0'));
 await shot('oreo-repositioned');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await evaluate('document.querySelector(".oreo-open").click()');await shot('oreo-mobile');
 const metrics=await send('Performance.getMetrics');const after=await evaluate('document.querySelector("#oreo-root").oreoMetrics()');
 await evaluate('document.querySelector("#oreo-root canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()');await wait('!document.querySelector("#oreo-root canvas")');assert.equal(await evaluate('!document.querySelector(".oreo-fallback").hidden'),true);
 await send('Page.navigate',{url:base+'/demo?as=hr'});await wait('document.querySelector(".oreo-panel h2")?.textContent==="Oreo"');
 await send('Page.navigate',{url:base+'/demo?as=owner'});await wait('document.querySelector(".oreo-panel h2")?.textContent==="Oreo"');
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:base+'/demo?as=employee'});await wait('document.querySelector(".oreo-panel h2")?.textContent==="Nova"');
 assert.equal(await evaluate('document.querySelectorAll("#oreo-root canvas").length'),0);await shot('oreo-reduced-motion');
 await evaluate('document.querySelector("#modal").showModal()');assert.equal(await evaluate('getComputedStyle(document.querySelector("#oreo-root")).display'), 'none');await evaluate('document.querySelector("#modal").close()');
 await evaluate('window.dispatchEvent(new CustomEvent("crm:identity",{detail:null}))');await wait('!document.querySelector("#oreo-root")');
 writeFileSync(join(out,'oreo-metrics.json'),JSON.stringify({before,after,metrics,errors,routeSwitches:100,canvasRetained:true,drag:true,personalization:true,contextLossFallback:true,rolePreferenceIsolation:true,reducedMotion:true,modalCollision:true,identityTeardown:true,renderer:'headless Chromium; hardware performance not established'},null,2));
 assert.deepEqual(errors,[]);console.log('Oreo browser checks passed. Screenshots and metrics: '+out);
 }
}catch(error){console.error('Browser exceptions:',errors);if(ws?.readyState===1){ws.send(JSON.stringify({id:99999,method:'Runtime.evaluate',params:{expression:'console.error("OREO DEBUG",document.querySelector(".oreo-status")?.textContent)',returnByValue:true}}));}throw error;}finally{ws?.close();chrome.kill();app.server.closeAllConnections();await new Promise(r=>app.server.close(r));await app.close();}
