'use strict';
// Serve Trackbase on 127.0.0.1:8765 and run with a Chrome debugging port.
// All imports and writes run in a new disposable browser context.
const assert = require('node:assert/strict');
const {setTimeout: delay} = require('node:timers/promises');
const port = process.argv[2] || '9223';
const url = 'http://127.0.0.1:8765/';

async function main(){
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
    const legacy={
      schemaVersion:1,foods:[{id:'food',name:'Oats',calPer100:300,proteinPer100:10}],foodLogs:[],
      bodyWeights:[{id:'bw',date:'2025-05-01',kg:76}],settings:{calorieGoal:2210},
      exercises:['Bench','Curl','Deadlift','Press'].map(name=>({id:name,name,category:'Chest',equipment:'barbell'})),
      templates:[{id:'old',name:'Old',exercises:[{id:'old1',exerciseId:'Bench',name:'Bench',sets:3,repMin:6,repMax:8}]}],
      workouts:[{id:'past',name:'Past',date:'2025-05-01',status:'completed',exercises:[
        {exerciseId:'Bench',name:'Bench',equipment:'barbell',sets:[{kg:50,reps:10}]}
      ]}]
    };
    await evaluate(`settingsPage();restore(${JSON.stringify(legacy)})`);
    await evaluate(`click('[data-tab=training]')`);
    assert.doesNotMatch(await evaluate("q('.history-detail').textContent+q('.template-summary').textContent"),/RIR/);
    await evaluate(`click('[data-action=create-template]');fill('#m-template-name','Zero');
      click('[data-action=add-template-exercise]');fill('#rirMin-0',0);q('#entry-form').requestSubmit()`);
    await waitFor("!q('#dialog').open");
    assert.match(await evaluate("all('.template-summary')[1].textContent"),/RIR 0/);
    await evaluate("all('[data-action=edit-template]')[1].click()");
    assert.equal(await evaluate("q('#rirMin-0').value"),'0');
    await evaluate("fill('#rirMin-0','');q('#entry-form').requestSubmit()");
    await waitFor("!q('#dialog').open");
    assert.doesNotMatch(await evaluate("all('.template-summary')[1].textContent"),/RIR/);
    await evaluate(`click('[data-action=create-template]');fill('#m-template-name','Mixed');
      click('[data-action=add-template-exercise]');fill('#rirMin-0',2);
      click('[data-action=add-template-exercise]');fill('#rirMin-1',3);fill('#rirMax-1',2);
      click('[data-action=add-template-exercise]');q('#entry-form').requestSubmit()`);
    await waitFor("q('#dialog-error').textContent.includes('max RIR')");
    assert.equal(await evaluate("q('#dialog').scrollWidth<=q('#dialog').clientWidth"),true);
    for(const invalid of [-1,1.5]){
      assert.equal(await evaluate(`fill('#rirMin-1',${invalid});q('#entry-form').checkValidity()`),false);
    }
    await evaluate("fill('#rirMin-1',1);q('#entry-form').requestSubmit()");
    await waitFor("!q('#dialog').open");
    assert.deepEqual(await evaluate('state.templates.at(-1).exercises.map(e=>[e.rirMin,e.rirMax])'),[[2,2],[1,2],[null,null]]);
    assert.deepEqual(await evaluate('state.exercises'),legacy.exercises);
    await evaluate("click('[data-action=start-template]')");
    await waitFor("!!q('.workout-set-row')");
    assert.deepEqual(await evaluate("all('.workout-target').map(el=>el.innerText)"),[
      'Target: 3 × 8–12 reps · RIR 2','Target: 3 × 8–12 reps · RIR 1–2','Target: 3 × 8–12 reps'
    ]);
    assert.deepEqual(await evaluate("all('.workout-exercise').map(e=>all('[data-field=set-rir]',e).map(i=>i.value))"),[['','',''],['','',''],[]]);
    for(const width of [320,360,384,412,480,600]){
      await resize(width);
      const metrics=await evaluate(`({
        overflow:q('.workout-scroll').scrollWidth-q('.workout-scroll').clientWidth,
        smallest:Math.min(...all('.with-rir .workout-set-row input').map(i=>i.offsetWidth)),
        height:q('[data-field=set-rir]').offsetHeight,
        aligned:all('input',row(0)).every(i=>i.offsetTop===q('.set-complete',row(0)).offsetTop)
      })`);
      assert.equal(metrics.overflow,0,'no horizontal scrolling at '+width);
      assert.ok(metrics.smallest>=54&&metrics.height>=44&&metrics.aligned,JSON.stringify({width,...metrics}));
    }
    await resize(360);
    await evaluate('log(0,0)');
    assert.equal(await evaluate("q('.rir-error').hidden"),false);
    assert.equal(await evaluate("document.activeElement.dataset.field"),'set-rir');
    for(const invalid of [-1,0.5,'']){
      await evaluate(`log(0,0,${JSON.stringify(invalid)})`);
      assert.equal(await evaluate("q('.set-complete').ariaPressed"),'false');
    }
    await evaluate('log(0,0,0);saveQueue');
    assert.equal(await evaluate("q('.set-complete').ariaPressed"),'true');
    await evaluate("fill('[data-field=set-rir]','');click('.set-complete');saveQueue");
    assert.equal(await evaluate("q('.set-complete').ariaPressed"),'false','clearing removes previously valid zero');
    await evaluate('log(0,0,0);saveQueue');
    await evaluate('log(1,0,4);saveQueue');
    await evaluate('log(2,0);saveQueue');
    assert.equal(await evaluate("all('.workout-set-row.completed').length"),3);
    await evaluate(`click('[data-action=replace-workout-exercise]');q('#entry-form').requestSubmit()`);
    await waitFor("!!q('.replacement-fragment')");
    assert.deepEqual(await evaluate('activeWorkout().exercises.slice(0,2).map(e=>[e.name,e.plannedSets,e.repMin,e.repMax,e.rirMin,e.rirMax,e.sets.map(s=>s.rir)])'),
      [['Bench',1,8,12,2,2,[0]],['Press',2,8,12,2,2,[null,null]]]);
    await evaluate(`fill('[data-field=set-rir]',3,row(1));click('[data-action=minimize-workout]')`);
    await waitFor('!history.state?.trackbaseWorkout');
    const activeBackup=await evaluate('settingsPage();exportData()');
    assert.equal(activeBackup.workouts[1].exercises[1].sets[0].rir,3);
    await evaluate(`restore(${JSON.stringify(legacy)})`);
    await evaluate(`restore(${JSON.stringify(activeBackup)})`);
    assert.deepEqual(await evaluate('activeWorkout()'),activeBackup.workouts[1]);
    await evaluate(`click('[data-tab=food]');click('#minimized-workout')`);
    assert.equal(await evaluate("q('[data-field=set-rir]',row(1)).value"),'3');
    await evaluate('saveQueue');
    await send('Target.closeTarget',{targetId});
    await open();
    await waitFor("!q('#minimized-workout').hidden");
    await evaluate("click('#minimized-workout')");
    assert.deepEqual(await evaluate("all('[data-field=set-rir]').map(i=>i.value)"),['0','3','','4','','']);
    await waitFor('!!navigator.serviceWorker.controller');
    await page('Network.enable');
    await page('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await page('Page.reload');
    await waitFor('document.querySelector("#minimized-workout")?.hidden===false');
    await helpers();
    await evaluate("click('#minimized-workout')");
    assert.equal(await evaluate("q('[data-field=set-rir]',row(1)).value"),'3');
    await evaluate("log(1,0,3);saveQueue");
    await evaluate("click('[data-action=finish-workout]');saveQueue");
    await waitFor("!!q('.history-card')");
    const history=await evaluate("q('.history-detail').textContent");
    assert.match(history,/Bench.*Target RIR 2.*60 kg × 10 \(RIR 0\)/);
    assert.match(history,/Press.*60 kg × 10 \(RIR 3\)/);
    assert.match(history,/Curl.*Target RIR 1–2.*60 kg × 10 \(RIR 4\)/);
    assert.doesNotMatch(history.split('Deadlift')[1],/RIR/);
    const backup=await evaluate('settingsPage();exportData()');
    assert.deepEqual(backup.workouts[0],legacy.workouts[0]);
    assert.deepEqual(backup.templates[0],legacy.templates[0]);
    assert.deepEqual(backup.bodyWeights,legacy.bodyWeights);
    assert.deepEqual(backup.foods,legacy.foods);
    assert.equal(backup.settings.calorieGoal,2210);
    assert.equal(backup.workouts[1].templateSnapshot[1].rirMax,2);
    assert.equal(backup.workouts[1].exercises[0].sets[0].rir,0);
    await evaluate(`restore(${JSON.stringify(legacy)})`);
    await evaluate(`restore(${JSON.stringify(backup)})`);
    assert.deepEqual(await evaluate('(async()=> (await storeRead()).workouts)()'),backup.workouts);
    assert.deepEqual(await evaluate('state.templates'),backup.templates);
    const recommendation=await evaluate("weightRecommendation(state.workouts[1].exercises[2])");
    assert.equal(recommendation.estimated,80,'60 kg × 10 estimates 80 kg even with RIR 4');
    assert.equal(recommendation.suggested,55,'the existing multi-set weight suggestion is unchanged');
    // Replacing an untouched exercise keeps zero as the target, never as an actual.
    await evaluate(`click('[data-tab=training]');all('[data-action=edit-template]')[2].click();
      fill('#rirMin-0',0);q('#entry-form').requestSubmit()`);
    await waitFor("!q('#dialog').open");
    await evaluate("all('[data-action=start-template]')[2].click()");
    await waitFor("!q('#workout-view').hidden");
    await evaluate(`click('[data-action=replace-workout-exercise]');q('#entry-form').requestSubmit()`);
    await waitFor("!q('#dialog').open");
    assert.match(await evaluate("q('.workout-target').innerText"),/3 × 8–12 reps · RIR 0/);
    assert.equal(await evaluate("q('[data-field=set-rir]').value"),'');
    await evaluate("click('[data-action=add-set]');saveQueue");
    assert.equal(await evaluate("all('[data-field=set-rir]').length"),4);
    assert.equal(await evaluate('state.workouts[1].exercises[0].rirMin'),2,'template edits leave history intact');
    console.log('rir-browser.test.js: all assertions passed');
  }finally{
    if(browserContextId)await send('Target.disposeBrowserContext',{browserContextId});
    socket.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
