'use strict';
// Serve Trackbase on 127.0.0.1:8765 and run with a Chrome debugging port.
// All imports and writes run in a new disposable browser context.
const {setTimeout: delay} = require('node:timers/promises');
const port = process.argv[2] || '9223';
const url = 'http://127.0.0.1:8765/';

module.exports=async function withBrowser(test){
  const browser=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const socket=new WebSocket(browser.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const pending=new Map();
  let sequence=0,sessionId,targetId,browserContextId;
  socket.onmessage=event=>{
    const {id,error,result}=JSON.parse(event.data);
    if(!pending.has(id))return;
    const {resolve,reject}=pending.get(id);
    pending.delete(id);
    if(error)reject(new Error(error.message));
    else resolve(result);
  };
  function send(method,params={},session){
    const id=++sequence;
    socket.send(JSON.stringify({id,method,params,sessionId:session}));
    return new Promise((resolve,reject)=>pending.set(id,{resolve,reject}));
  }
  const page=(method,params)=>send(method,params,sessionId);
  async function evaluate(expression){
    const {result,exceptionDetails}=await page('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(exceptionDetails)throw new Error(exceptionDetails.exception?.description||exceptionDetails.text);
    return result.value;
  }
  async function waitFor(expression){
    for(let i=0;i<100;i++){
      if(await evaluate(expression))return;
      await delay(50);
    }
    throw new Error('Timed out waiting for '+expression);
  }
  const resize=width=>page('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:2,mobile:true});
  async function open(){
    ({targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId}));
    ({sessionId}=await send('Target.attachToTarget',{targetId,flatten:true}));
    await resize(360);
    await page('Page.navigate',{url});
    await waitFor('!!document.querySelector("#main .title")');
    await helpers();
  }
  async function helpers(){
    await evaluate(`window.confirm=()=>true;
      window.q=(selector,parent=document)=>parent.querySelector(selector);
      window.all=(selector,parent=document)=>[...parent.querySelectorAll(selector)];
      window.click=(selector,parent)=>q(selector,parent).click();
      window.fill=(selector,value,parent)=>{
        const el=q(selector,parent);
        el.value=value;
        el.dispatchEvent(new Event('input',{bubbles:true}));
        el.dispatchEvent(new Event('change',{bubbles:true}));
      };
      window.row=(exercise,set=0)=>all('.workout-set-row',all('.workout-exercise')[exercise])[set];
      window.log=(exercise,set,rir)=>{
        const r=row(exercise,set);
        fill('[data-field=set-kg]',60,r);
        fill('[data-field=set-reps]',10,r);
        if(rir!==undefined)fill('[data-field=set-rir]',rir,r);
        click('.set-complete',r);
      };
      window.settingsPage=()=>{click('[data-tab=personal]');click('[data-action=open-app-settings]')};
      window.restore=async data=>{
        const transfer=new DataTransfer();
        transfer.items.add(new File([JSON.stringify(data)],'backup.json',{type:'application/json'}));
        q('#import-file').files=transfer.files;
        await handleAction('import',q('[data-action=import]'));
      };
      window.exportData=async()=>{
        let blob;
        const original=HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click=function(){blob=fetch(this.href).then(r=>r.json())};
        try{await handleAction('export',q('[data-action=export]'));return await blob;}
        finally{HTMLAnchorElement.prototype.click=original;}
      };true`);
  }

  try{
    ({browserContextId}=await send('Target.createBrowserContext',{disposeOnDetach:true}));
    await open();
    const reopen=async()=>{
      await send('Target.closeTarget',{targetId});
      await open();
    };
    await test({evaluate,waitFor,resize,page,reopen,helpers});
  }finally{
    if(browserContextId)await send('Target.disposeBrowserContext',{browserContextId});
    socket.close();
  }
};
