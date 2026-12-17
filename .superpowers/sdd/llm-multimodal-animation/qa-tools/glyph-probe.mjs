import { spawn } from 'node:child_process';
import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const EDGE='C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const fileUrl=pathToFileURL(path.join(process.cwd(),'standalone','llm-process-animation.html')).href;
const port=9381; const udd=path.join(os.tmpdir(),'edge-qa-glyph-'+Date.now()); fs.mkdirSync(udd,{recursive:true});
const child=spawn(EDGE,['--headless=new', '--disable-features=AutofillAiWalletPrivatePasses,AutofillAmbientAutofill','--disable-gpu','--no-first-run','--remote-debugging-port='+port,'--user-data-dir='+udd,'about:blank'],{stdio:'ignore'});
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
async function target(){for(let i=0;i<60;i++){try{const l=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();const p=l.find(t=>t.type==='page');if(p)return p;}catch{}await sleep(200);}throw new Error('no target');}
const t=await target(); const ws=new WebSocket(t.webSocketDebuggerUrl); let seq=0; const pend=new Map();
ws.addEventListener('message',e=>{const m=JSON.parse(e.data); if(m.id&&pend.has(m.id)){const p=pend.get(m.id);pend.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}});
await new Promise((r,j)=>{ws.addEventListener('open',r);ws.addEventListener('error',j);});
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pend.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
const ev=async(x)=>{const r=await send('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true}); if(r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value;};
await send('Page.enable'); await send('Runtime.enable'); await send('Page.navigate',{url:fileUrl+'?reduced=0&scene=decode&t=11.25&paused=1'}); await sleep(600);
const info=await ev(`(() => {
  const FONT='"Cascadia Mono", "JetBrains Mono", "IBM Plex Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, "Noto Sans Mono CJK SC", "Microsoft YaHei", monospace';
  const c=document.createElement('canvas'); c.width=200; c.height=60; const ctx=c.getContext('2d');
  function draw(s){ ctx.clearRect(0,0,200,60); ctx.font='600 18px '+FONT; ctx.textBaseline='alphabetic'; ctx.fillStyle='#46d6e4'; ctx.fillText(s,4,40); return c.toDataURL(); }
  const o=draw('O01'), z=draw('001');
  ctx.font='600 18px '+FONT; const wO=ctx.measureText('O').width, w0=ctx.measureText('0').width;
  return { samePixels: o===z, wO: wO, w0: w0, fonts: { cascadia: document.fonts.check('18px "Cascadia Mono"'), consolas: document.fonts.check('18px Consolas'), jetbrains: document.fonts.check('18px "JetBrains Mono"'), plex: document.fonts.check('18px "IBM Plex Mono"') } };
})()`);
console.log(JSON.stringify(info,null,2));
ws.close(); child.kill();
