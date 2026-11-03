'use strict';
const assert = require('node:assert/strict');

const port = process.argv[2] || '9225';
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));

async function main(){
  const targets=await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page=targets.find(target=>target.type==='page'&&target.url.startsWith('http://127.0.0.1:8765'));
  assert.ok(page,'Trackbase page target found');
  const socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let nextId=0;
  const pending=new Map();
  socket.onmessage=event=>{const message=JSON.parse(event.data);if(!message.id)return;const request=pending.get(message.id);if(!request)return;pending.delete(message.id);if(message.error)request.reject(new Error(message.error.message));else request.resolve(message.result);};
  function command(method,params={}){const id=++nextId;socket.send(JSON.stringify({id,method,params}));return new Promise((resolve,reject)=>pending.set(id,{resolve,reject}));}
  async function value(expression){const result=await command('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);return result.result.value;}

  await command('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:3,mobile:true});
  await delay(500);
  await value(`(async()=>{const database=await new Promise((resolve,reject)=>{const request=indexedDB.open('trackbase-device-data',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});const saved=await new Promise((resolve,reject)=>{const request=database.transaction('snapshot','readonly').objectStore('snapshot').get('data');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});const data=saved||{schemaVersion:1,foods:[],foodLogs:[],exercises:[],workouts:[],templates:[],bodyWeights:[],nutritionTrackingDays:[],settings:{calorieGoal:2300,proteinGoal:150}};data.foods=Array.from({length:28},(_,index)=>index===0?{id:'long-food',name:'Extra Long Protein Shake Name For A Narrow Samsung Screen',calPer100:58,proteinPer100:8,trackingMode:'portion',unit:'ml',portionName:'Shake',portionSize:500}:{id:'food-'+index,name:'Saved food '+String(index).padStart(2,'0'),calPer100:100+index,proteinPer100:index,trackingMode:'weight',unit:'g'});data.exercises=Array.from({length:24},(_,index)=>index===0?{id:'long-exercise',name:'Seated Cable Row With A Very Long Exercise Name',category:'Back',equipment:'other'}:{id:'exercise-'+index,name:'Back exercise '+String(index).padStart(2,'0'),category:'Back',equipment:index%2?'barbell':'other'});await new Promise((resolve,reject)=>{const transaction=database.transaction('snapshot','readwrite');transaction.objectStore('snapshot').put(data,'data');transaction.oncomplete=resolve;transaction.onerror=()=>reject(transaction.error)});database.close();return true})()`);
  await value(`(async()=>{const database=await new Promise((resolve,reject)=>{const request=indexedDB.open('trackbase-device-data',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});const data=await new Promise((resolve,reject)=>{const request=database.transaction('snapshot','readonly').objectStore('snapshot').get('data');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});data.foodLogs=[];data.workouts=[];data.bodyWeights=[];data.nutritionTrackingDays=[];data.templates=[{id:'replacement-template',name:'Template Replacement',exercises:[{id:'replacement-config',exerciseId:'long-exercise',name:'Seated Cable Row With A Very Long Exercise Name',category:'Back',equipment:'other',sets:3,repMin:6,repMax:10}]}];await new Promise((resolve,reject)=>{const transaction=database.transaction('snapshot','readwrite');transaction.objectStore('snapshot').put(data,'data');transaction.oncomplete=resolve;transaction.onerror=()=>reject(transaction.error)});database.close();return true})()`);
  await value('location.reload()');
  await delay(800);

  const overviewText=await value('document.querySelector("#main").innerText');
  assert.match(overviewText,/Log bodyweight/);
  assert.doesNotMatch(overviewText,/Training snapshot|Last completed workout/,'overview omits detailed workout history');
  assert.equal(await value('document.querySelectorAll(".overview-actions .action-card").length'),5,'overview shows five quick actions');
  assert.equal(await value(`(()=>{const cards=Array.from(document.querySelectorAll('.overview-actions .action-card'));const last=cards.at(-1).getBoundingClientRect();const first=cards[0].getBoundingClientRect();return Math.abs(last.width-first.width)<1&&last.left>first.left})()`),true,'fifth mobile card stays the same size and is centered');
  await value('document.querySelector("[data-action=log-bodyweight]").click()');
  assert.equal(await value('document.querySelector("#m-bodyweight-date").value'),await value(`(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')})()`),'quick action defaults to the local date');
  await value(`(()=>{const form=document.querySelector('#entry-form');form.querySelector('[name=kg]').value='82.3';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(250);
  await value('document.querySelector("[data-tab=personal]").click()');
  assert.match(await value('document.querySelector(".body-weight-history").innerText'),/82.3 kg/,'quick action saves into existing bodyweight history');
  assert.match(await value('document.querySelector(".adaptive-data-quality").innerText'),/Weigh-ins analyzed\s+1/,'adaptive analysis sees the new record');
  assert.equal(await value('document.querySelector(".title").innerText'),'Personal','renamed bottom tab opens Personal');
  assert.equal(await value('document.querySelectorAll(".tabbar .nav-item").length'),5,'bottom navigation remains at five tabs');
  assert.equal(await value('document.querySelector(".tabbar").innerText.includes("App Settings")'),false,'App Settings is not a sixth tab');
  await value('document.querySelector("[data-action=open-app-settings]").click()');
  assert.equal(await value('document.querySelector(".title").innerText'),'App Settings','utility screen opens separately');
  assert.equal(await value('document.querySelector("#import-file")!==null'),true,'backup import remains available');
  assert.equal(await value('document.querySelector("[data-action=export]")!==null'),true,'backup export remains available');
  await value(`(()=>{window.__backupDownload='';HTMLAnchorElement.prototype.click=function(){window.__backupDownload=this.download};URL.createObjectURL=()=> 'blob:trackbase-test';URL.revokeObjectURL=()=>{};document.querySelector('[data-action=export]').click();return true})()`);
  await delay(100);
  assert.match(await value('window.__backupDownload'),/^trackbase-backup-\d{4}-\d{2}-\d{2}\.json$/,'backup export still creates a JSON download');
  await value(`(async()=>{const database=await new Promise((resolve,reject)=>{const request=indexedDB.open('trackbase-device-data',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});const data=await new Promise((resolve,reject)=>{const request=database.transaction('snapshot','readonly').objectStore('snapshot').get('data');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});database.close();data.settings.calorieGoal=2468;const transfer=new DataTransfer();transfer.items.add(new File([JSON.stringify(data)],'trackbase-test-backup.json',{type:'application/json'}));document.querySelector('#import-file').files=transfer.files;window.confirm=()=>true;document.querySelector('[data-action=import]').click();return true})()`);
  await delay(250);
  await value('history.back()');
  await delay(150);
  assert.equal(await value('document.querySelector(".title").innerText'),'Personal','browser back returns from App Settings to Personal');
  assert.equal(await value('document.querySelector("#goal-cal").value'),'2468','restored personal settings persist after navigation');
  assert.match(await value('document.querySelector(".body-weight-history").innerText'),/82.3 kg/,'backup restore preserves bodyweight data');
  await value('document.querySelector("[data-action=open-app-settings]").click()');
  await value('document.querySelector("[data-action=back-personal]").click()');
  await delay(150);
  assert.equal(await value('document.querySelector(".title").innerText'),'Personal','in-app Back to Personal action works');
  await value('document.querySelector("[data-tab=home]").click()');

  await value('document.querySelector("[data-tab=library]").click()');
  assert.equal(await value('document.querySelectorAll(".edit-svg").length>0'),true,'library edit actions use SVG icons');
  assert.equal(await value('document.querySelector("#main").innerText.includes("✎")'),false,'legacy pencil glyph is absent');
  await value('document.querySelector("[data-library=exercises]").click()');
  assert.equal(await value('document.querySelectorAll(".compact-exercise-card").length'),24,'exercise library uses compact cards');
  assert.equal(await value(`Math.max(...Array.from(document.querySelectorAll('.compact-exercise-card')).map(card=>card.getBoundingClientRect().height))<115`),true,'collapsed cards stay compact with long names');
  assert.equal(await value('document.querySelector("#main").innerText.includes("Tap the exercise name to view its strength progression")'),false,'redundant progression instruction is absent');
  await value('document.querySelector(".compact-exercise-card summary").click()');
  assert.equal(await value('document.querySelector(".compact-exercise-card details").open'),true,'statistics expand');
  assert.match(await value('document.querySelector(".compact-exercise-stats").innerText'),/Heaviest recorded weight[\s\S]*Best estimated 1RM/);
  await value('document.querySelector(".compact-exercise-card [data-exercise-detail]").click()');
  assert.equal(await value('document.querySelector("#exercise-detail-view").hidden'),false,'exercise name still opens progression');
  await value('document.querySelector("[data-action=close-exercise-detail]").click();document.querySelector("[data-library=foods]").click()');

  await value('document.querySelector("[data-tab=food]").click();document.querySelector("[data-action=log-food]").click()');
  await value('document.querySelector("[data-action=pick-food]").click()');
  assert.equal(await value('document.querySelector("#picker-sheet").open'),true,'food picker opens');
  assert.equal(await value(`(()=>{const rect=document.querySelector('.picker-panel').getBoundingClientRect();return rect.top>=0&&rect.bottom<=800})()`),true,'sheet fits the mobile viewport');
  assert.equal(await value(`(()=>{const list=document.querySelector('#picker-list');return getComputedStyle(list).overflowY==='auto'&&list.scrollHeight>list.clientHeight})()`),true,'long option list scrolls inside the sheet');
  assert.equal(await value('document.querySelectorAll(".picker-option[aria-selected=true]").length'),1,'current food is highlighted');
  await value(`(()=>{const search=document.querySelector('#picker-search');search.value='protein shake';search.dispatchEvent(new Event('input',{bubbles:true}));search.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));return document.activeElement.classList.contains('picker-option')})()`);
  assert.equal(await value('document.activeElement.classList.contains("picker-option")'),true,'Arrow Down moves focus into results');
  assert.equal(await value('document.querySelectorAll(".picker-option").length'),1,'food search filters long names');
  assert.match(await value('document.querySelector(".picker-option small").innerText'),/Per 100 ml: 58 kcal · 8 g protein · Shake: 500 ml/);
  await value('document.querySelector(".picker-option").click()');
  assert.equal(await value('document.querySelector("#m-food").value'),'long-food');
  assert.match(await value('document.querySelector("#m-quantity-label").innerText'),/Number of portions/);
  await value('document.querySelector("[data-action=close-dialog]").click()');

  await value('document.querySelector("[data-tab=training]").click();document.querySelector("[data-action=start-workout]").click()');
  await value(`(()=>{const form=document.querySelector('#entry-form');form.querySelector('[name=workoutName]').value='Picker Test';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(250);
  await value('document.querySelector("[data-action=pick-workout-exercise]").click()');
  await value(`(()=>{const category=document.querySelector('#m-workout-category');category.value='Legs';category.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  assert.equal(await value('document.querySelector("#m-exercise-picker").disabled'),true,'empty category disables selection');
  assert.match(await value('document.querySelector("#workout-exercise-help").innerText'),/No available exercises/);
  await value(`(()=>{const category=document.querySelector('#m-workout-category');category.value='all';category.dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('#m-exercise-picker').click();return true})()`);
  assert.equal(await value('document.querySelectorAll("#picker-list .picker-option").length'),24,'workout exercise picker shows rows');
  assert.match(await value('document.querySelector("#picker-list .picker-option small").innerText'),/Back/);
  await value(`(()=>{const search=document.querySelector('#picker-search');search.value='very long';search.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.picker-option').click();document.querySelector('#entry-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(250);
  assert.match(await value('document.querySelector("#workout-view").innerText'),/Seated Cable Row With A Very Long Exercise Name/);

  await value('document.querySelector("[data-action=minimize-workout]").click()');
  await delay(150);
  await value('document.querySelector("[data-tab=training]").click();document.querySelector("[data-action=create-template]").click()');
  assert.equal(await value('document.querySelector("#m-template-exercise-picker")!==null'),true,'template editor uses the custom picker trigger');
  await value('document.querySelector("#m-template-exercise-picker").click()');
  await value(`(()=>{const search=document.querySelector('#picker-search');search.value='very long';search.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.picker-option').click();document.querySelector('[data-action=add-template-exercise]').click();return true})()`);
  assert.equal(await value('document.querySelectorAll(".template-exercise-editor").length'),1,'template selection retains add behavior');
  await value('document.querySelector("#m-template-exercise-picker").click();document.querySelector("#picker-search").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}))');
  assert.equal(await value('document.querySelector("#picker-sheet").open'),false,'Escape closes the picker');
  await value('document.querySelector("[data-action=close-dialog]").click();document.querySelector("#minimized-workout").click()');
  await delay(150);
  await value('window.confirm=()=>true;document.querySelector("[data-action=discard-workout]").click()');
  await delay(150);

  await value('document.querySelector("[data-action=start-template][data-id=replacement-template]").click()');
  await delay(200);
  assert.match(await value('document.querySelector("#workout-view").innerText'),/Target: 3 × 6–10 reps/,'template configuration loads before replacement');
  await value('document.querySelector("[data-action=replace-workout-exercise]").click();document.querySelector("#m-replacement-exercise-picker").click()');
  await value(`(()=>{const search=document.querySelector('#picker-search');search.value='Back exercise 01';search.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.picker-option').click();document.querySelector('#entry-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(250);
  assert.match(await value('document.querySelector("#workout-view").innerText'),/Back exercise 01/,'untouched template exercise is replaced');
  assert.equal(await value('document.querySelectorAll(".workout-exercise").length'),1,'untouched replacement stays in the same position');
  assert.equal(await value('document.querySelectorAll("[data-field=set-kg]").length'),3,'planned sets are preserved');
  assert.match(await value('document.querySelector(".workout-target").innerText'),/3 × 6–10/,'rep range is preserved');
  await value('document.querySelector("[data-action=minimize-workout]").click();document.querySelector("#minimized-workout").click()');
  assert.match(await value('document.querySelector("#workout-view").innerText'),/Back exercise 01/,'replacement survives minimize and resume');
  await value('document.querySelector("[data-action=minimize-workout]").click();location.reload()');
  await delay(800);
  assert.equal(await value('document.querySelector("#minimized-workout").hidden'),false,'replacement workout restores after reload');
  await value('document.querySelector("#minimized-workout").click()');
  assert.match(await value('document.querySelector("#workout-view").innerText'),/Back exercise 01/);

  await value(`(()=>{const row=document.querySelector('.workout-set-row');const kg=row.querySelector('[data-field=set-kg]');const reps=row.querySelector('[data-field=set-reps]');kg.value='70';kg.dispatchEvent(new Event('input',{bubbles:true}));reps.value='8';reps.dispatchEvent(new Event('input',{bubbles:true}));row.querySelector('[data-action=toggle-set]').click();return true})()`);
  await delay(200);
  await value('window.confirm=()=>true;document.querySelector("[data-action=replace-workout-exercise]").click();document.querySelector("#m-replacement-exercise-picker").click()');
  await value(`(()=>{const search=document.querySelector('#picker-search');search.value='Back exercise 02';search.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.picker-option').click();document.querySelector('#entry-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(250);
  assert.equal(await value('document.querySelectorAll(".workout-exercise").length'),2,'partial replacement keeps an original fragment');
  assert.match(await value('document.querySelector(".replacement-fragment").innerText'),/Back exercise 01[\s\S]*Performed before replacement/);
  assert.equal(await value('document.querySelector(".replacement-fragment [data-field=set-kg]").value'),'70','completed set remains with original exercise');
  assert.equal(await value('document.querySelectorAll(".workout-exercise:not(.replacement-fragment) [data-field=set-kg]").length'),2,'replacement receives only untouched sets');
  await value('document.querySelector("[data-action=minimize-workout]").click();location.reload()');
  await delay(800);
  await value('document.querySelector("#minimized-workout").click()');
  assert.equal(await value('document.querySelectorAll(".workout-exercise").length'),2,'split replacement survives reload');
  await value(`(()=>{document.querySelectorAll('.workout-exercise:not(.replacement-fragment) .workout-set-row').forEach((row,index)=>{const kg=row.querySelector('[data-field=set-kg]');const reps=row.querySelector('[data-field=set-reps]');kg.value=String(80+index*2.5);kg.dispatchEvent(new Event('input',{bubbles:true}));reps.value='8';reps.dispatchEvent(new Event('input',{bubbles:true}));row.querySelector('[data-action=toggle-set]').click()});return true})()`);
  await delay(250);
  await value('window.confirm=()=>true;document.querySelector("[data-action=finish-workout]").click()');
  await delay(300);
  const replacementHistory=await value(`(async()=>{const database=await new Promise((resolve,reject)=>{const request=indexedDB.open('trackbase-device-data',1);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});const data=await new Promise((resolve,reject)=>{const request=database.transaction('snapshot','readonly').objectStore('snapshot').get('data');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)});const workout=data.workouts.find(item=>item.name==='Template Replacement'&&item.status==='completed'),template=data.templates.find(item=>item.id==='replacement-template');database.close();return {templateExercise:template.exercises[0].exerciseId,entries:workout.exercises.map(entry=>({exerciseId:entry.exerciseId,sets:entry.sets.map(set=>({kg:set.kg,reps:set.reps,completed:set.completed}))}))}})()`);
  assert.equal(replacementHistory.templateExercise,'long-exercise','saved template remains unchanged');
  assert.deepEqual(replacementHistory.entries.map(entry=>entry.exerciseId),['exercise-1','exercise-2'],'completed history keeps exercise-specific identities');
  assert.equal(replacementHistory.entries[0].sets[0].kg,70);
  assert.deepEqual(replacementHistory.entries[1].sets.map(set=>set.kg),[80,82.5]);
  await value('document.querySelector("[data-tab=library]").click();document.querySelector("[data-library=exercises]").click()');
  await value(`(()=>{const card=Array.from(document.querySelectorAll('.compact-exercise-card')).find(item=>item.innerText.includes('Back exercise 02'));card.querySelector('summary').click();return true})()`);
  assert.match(await value(`Array.from(document.querySelectorAll('.compact-exercise-card')).find(item=>item.innerText.includes('Back exercise 02')).innerText`),/Heaviest recorded weight[\s\S]*82.5 kg[\s\S]*Best estimated 1RM/,'expanded compact card shows completed-workout statistics');

  socket.close();
  console.log('picker-browser.test.js: all assertions passed');
}

main().catch(error=>{console.error(error);process.exitCode=1;});
