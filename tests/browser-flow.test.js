'use strict';
const assert = require('node:assert/strict');

const port = process.argv[2] || '9223';
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = targets.find(target => target.type === 'page' && target.url.startsWith('http://127.0.0.1:8765'));
  assert.ok(page, 'Trackbase page target found');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen=resolve; socket.onerror=reject; });
  let nextId=0;
  const pending=new Map();
  socket.onmessage=event=>{
    const message=JSON.parse(event.data);
    if(!message.id)return;
    const request=pending.get(message.id);
    if(!request)return;
    pending.delete(message.id);
    if(message.error)request.reject(new Error(message.error.message));
    else request.resolve(message.result.result);
  };
  function evaluate(expression) {
    const id=++nextId;
    socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
    return new Promise((resolve,reject)=>pending.set(id,{resolve,reject}));
  }
  async function value(expression) {
    const result=await evaluate(expression);
    if(result.exceptionDetails)throw new Error(result.exceptionDetails.text);
    return result.value;
  }

  await delay(500);
  const overview=await value('document.querySelector("#main").innerText');
  assert.match(overview,/PERSONAL FITNESS/);
  assert.match(overview,/DAILY GOGGINS/);
  assert.ok(overview.indexOf('DAILY GOGGINS')<overview.indexOf('Tracking day'),'daily quote appears above Tracking day');
  assert.match(await value('document.querySelector(".goggins-footer a").href'),/^https:\/\/x\.com\/davidgoggins\/status\/\d+$/);

  await value('document.querySelector("[data-action=new-exercise]").click()');
  await value(`(()=>{const form=document.querySelector('#entry-form');form.querySelector('[name=name]').value='Browser Bench';form.querySelector('[name=category]').value='Chest';form.querySelector('[name=equipment]').value='barbell';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(300);
  await value('document.querySelector("[data-tab=training]").click()');
  await value('document.querySelector("[data-action=create-template]").click()');
  await value(`(()=>{document.querySelector('#m-template-name').value='Browser Push';document.querySelector('[data-action=add-template-exercise]').click();return document.querySelectorAll('.template-exercise-editor').length})()`);
  assert.equal(await value('document.querySelectorAll(".template-exercise-editor").length'),1);
  await value('document.querySelector("#entry-form").dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))');
  await delay(350);
  assert.match(await value('document.querySelector("#main").innerText'),/Browser Push/);

  await value('document.querySelector("[data-action=start-template]").click()');
  await delay(350);
  assert.equal(await value('document.querySelector("#workout-view").hidden'),false);
  assert.equal(await value('document.querySelectorAll("[data-field=set-kg]").length'),3);
  assert.equal(await value('document.querySelector("[data-field=set-kg]").value'),'');
  assert.doesNotMatch(await value('document.querySelector("#workout-view").innerText'),/\d+:\d{2}/);

  await value(`(()=>{const kg=document.querySelector('[data-field=set-kg]');const reps=document.querySelector('[data-field=set-reps]');kg.value='60';kg.dispatchEvent(new Event('input',{bubbles:true}));reps.value='10';reps.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('[data-action=toggle-set]').click();return true})()`);
  await delay(350);
  await value('document.querySelector("#workout-view [data-exercise-detail]").click()');
  assert.equal(await value('document.querySelector("#exercise-detail-view").hidden'),false);
  assert.equal(await value('document.querySelector("#workout-view").hidden'),false,'active workout remains open behind exercise details');
  await value('document.querySelector("[data-action=close-exercise-detail]").click()');
  assert.equal(await value('document.querySelector("[data-field=set-kg]").value'),'60','opening details does not lose active set data');
  await value('document.querySelector("[data-action=minimize-workout]").click()');
  await delay(250);
  assert.equal(await value('document.querySelector("#minimized-workout").hidden'),false);
  assert.match(await value('document.querySelector("#minimized-workout").innerText'),/Tap to resume/);
  await value('document.querySelector("[data-tab=food]").click()');
  assert.equal(await value('document.querySelector("#minimized-workout").hidden'),false);

  await value('location.reload()');
  await delay(800);
  assert.equal(await value('document.querySelector("#minimized-workout").hidden'),false);
  await value('document.querySelector("#minimized-workout").click()');
  await delay(250);
  assert.equal(await value('document.querySelector("[data-field=set-kg]").value'),'60');
  assert.equal(await value('document.querySelector("[data-action=toggle-set]").getAttribute("aria-pressed")'),'true');

  await value('window.confirm=()=>true;document.querySelector("[data-action=finish-workout]").click()');
  await delay(400);
  assert.equal(await value('document.querySelector("#workout-view").hidden'),true);
  assert.equal(await value('document.querySelector("#minimized-workout").hidden'),true);
  assert.match(await value('document.querySelector("#main").innerText'),/Browser Push/);

  await value('document.querySelector("[data-exercise-detail]").click()');
  await delay(150);
  assert.match(await value('document.querySelector("#exercise-detail-view").innerText'),/Chest/);
  assert.equal(await value('document.querySelectorAll("[data-chart-point=exercise]").length'),1);
  await value('document.querySelector("[data-chart-point=exercise]").dispatchEvent(new MouseEvent("click",{bubbles:true}))');
  assert.match(await value('document.querySelector("[data-chart-tooltip=exercise]").innerText'),/60 kg × 10 reps/);
  await value('document.querySelector("[data-action=close-exercise-detail]").click()');

  await value('document.querySelector("[data-tab=personal]").click()');
  await value(`(()=>{const form=document.querySelector('#body-weight-form');form.querySelector('[name=bodyWeightKg]').value='80';const d=new Date();d.setDate(d.getDate()-10);form.querySelector('[name=bodyWeightDate]').value=d.toISOString().slice(0,10);form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(250);
  await value(`(()=>{const form=document.querySelector('#body-weight-form');form.querySelector('[name=bodyWeightKg]').value='78.5';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(300);
  assert.equal(await value('document.querySelectorAll("[data-chart-point=body]").length'),2);
  assert.match(await value('document.querySelector(".body-stat-grid").innerText'),/-1\.5 kg/);
  await value('document.querySelector("[data-chart-point=body]").dispatchEvent(new MouseEvent("click",{bubbles:true}))');
  assert.match(await value('document.querySelector("[data-chart-tooltip=body]").innerText'),/kg/);
  await value('document.querySelector("[data-action=edit-body-weight]").click()');
  await value(`(()=>{const form=document.querySelector('#entry-form');form.querySelector('[name=kg]').value='79';form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return true})()`);
  await delay(250);
  assert.match(await value('document.querySelector(".body-weight-history").innerText'),/79 kg/);
  await value('window.confirm=()=>true;document.querySelector("[data-action=delete-body-weight]").click()');
  await delay(250);
  assert.equal(await value('document.querySelectorAll(".body-weight-row").length'),1);

  socket.close();
  console.log('browser-flow.test.js: all assertions passed');
}

main().catch(error=>{console.error(error);process.exitCode=1;});
