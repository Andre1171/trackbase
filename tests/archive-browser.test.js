'use strict';
// Serve on 127.0.0.1:8765, then run node tests/archive-browser.test.js <Chrome debugging port>.
const assert = require('node:assert/strict');
const withBrowser = require('./with-browser');

withBrowser(async ({evaluate,waitFor,resize,page,reopen,helpers})=>{
  const plan=[
    {id:'b',exerciseId:'bench',name:'Bench',equipment:'barbell',sets:3,repMin:6,repMax:8,rirMin:0,rirMax:2},
    {id:'c',exerciseId:'curl',name:'Curl',equipment:'other',sets:2,repMin:10,repMax:12,rirMin:1,rirMax:1}
  ];
  const session=(id,templateId,date,kg)=>({
    id,templateId,date,status:'completed',name:'Before rename',
    exercises:[{exerciseId:'bench',name:'Bench',equipment:'barbell',sets:[{kg,reps:8,completed:true}]}]
  });
  const legacy={
    schemaVersion:1,foods:[],foodLogs:[],bodyWeights:[{id:'weight',date:'2025-01-02',kg:80}],
    exercises:plan.map(({exerciseId:id,name,equipment})=>({id,name,equipment,category:'Chest'})),
    templates:['Zeta','Alpha','Beta'].map(name=>({id:name,name,exercises:plan})),
    workouts:[session('latest','Zeta','2025-07-10',75),session('prior','Zeta','2025-05-04',70),
      session('older','Alpha','2025-06-15',72)]
  };
  const names=()=>evaluate("all('.template-card h3').map(node=>node.textContent)");
  const progress=()=>evaluate(`({
    sets:exerciseSetsInHistory('bench'),record:exercisePR('bench'),chart:strengthProgression('bench'),
    weights:weightRecommendation({exerciseId:'bench',equipment:'barbell',repMin:6,repMax:8,plannedSets:3})
  })`);
  const archive=async id=>{
    await evaluate(`click('summary',q('[data-action=archive-template][data-id=${id}]').closest('details'))`);
    assert.ok(await evaluate(`q('[data-action=archive-template][data-id=${id}]').offsetHeight>0`));
    await evaluate(`click('[data-action=archive-template][data-id=${id}]');saveQueue`);
  };
  const openArchive=()=>evaluate("click('[data-action=open-template-archive]')");
  const back=async()=>{
    await evaluate("click('[data-action=back-training]')");
    await waitFor("!!q('.archive-link')");
  };
  const fits=async()=>{
    for(const width of [320,360,390,600,601,820]){
      await resize(width);
      assert.ok(await evaluate(`document.documentElement.scrollWidth<=innerWidth&&
        all('.template-card,.archive-filters>*').every(el=>el.scrollWidth<=el.clientWidth)`),'fits '+width+' px');
    }
    await resize(360);
  };

  // Start with an actual v1 snapshot, without archive fields or optional collections.
  await evaluate(`storeWrite(${JSON.stringify(legacy)})`);
  await reopen();
  assert.deepEqual(await evaluate('storeRead()'),legacy,'reading old data does not rewrite it');
  await evaluate("click('[data-tab=training]')");
  assert.deepEqual(await names(),['Alpha','Beta','Zeta']);
  assert.equal(await evaluate("q('.archive-link .pill').textContent"),'0');
  await openArchive();
  assert.match(await evaluate("q('#main').innerText"),/No archived templates/);
  await back();
  const baseline=await progress();
  assert.equal(baseline.record.heaviest,75);
  assert.ok(baseline.weights.suggested>0);

  await evaluate("click('[data-action=start-template][data-id=Zeta]')");
  await waitFor("!q('#workout-view').hidden");
  await evaluate("log(0,0,1);saveQueue");
  await evaluate("click('[data-action=minimize-workout]')");
  await waitFor('!history.state?.trackbaseWorkout');
  const workouts=await evaluate('state.workouts');
  await archive('Zeta');
  assert.deepEqual(await names(),['Alpha','Beta']);
  assert.equal(await evaluate("q('.archive-link .pill').textContent"),'1');
  assert.equal(await evaluate("q('#toast button').innerText"),'Undo');
  assert.ok(await evaluate(`(()=>{const b=q('#toast button'),r=b.getBoundingClientRect();
    return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b})()`),'undo can receive a tap');
  await evaluate("click('#toast button');saveQueue");
  assert.deepEqual(await names(),['Alpha','Beta','Zeta']);
  assert.match(await evaluate("q('#toast').innerText"),/restored/);
  await archive('Zeta');
  await archive('Alpha');
  await archive('Beta');
  assert.deepEqual(await names(),[]);
  assert.equal(await evaluate("q('.archive-link .pill').textContent"),'3');
  const archived=await evaluate('state.templates');
  for(const [i,t] of archived.entries()){
    assert.ok(t.archived&&Number.isFinite(Date.parse(t.archivedAt)));
    assert.deepEqual(t,{...legacy.templates[i],archived:true,archivedAt:t.archivedAt});
  }
  assert.deepEqual(await progress(),baseline);
  await reopen();
  await evaluate("click('[data-tab=training]')");
  assert.deepEqual(await names(),[]);
  assert.deepEqual(await evaluate('state.templates'),archived);
  assert.deepEqual(await evaluate('state.workouts'),workouts);
  await openArchive();
  assert.deepEqual(await names(),['Beta','Alpha','Zeta']);
  assert.equal(await evaluate("q('[data-action=start-template]')"),null);
  await fits();
  await evaluate("fill('#archive-sort','used')");
  assert.deepEqual(await names(),['Zeta','Alpha','Beta']);
  assert.match(await evaluate("q('.template-card p').innerText"),/2 exercises · 5 planned sets/);
  assert.ok(await evaluate("q('.template-card p').innerText.includes(chartDate(sessionTimestamp(state.workouts[0])))"));
  await evaluate("fill('#archive-sort','name')");
  assert.deepEqual(await names(),['Alpha','Beta','Zeta']);
  await evaluate("fill('#archive-sort','archived')");
  assert.deepEqual(await names(),['Beta','Alpha','Zeta']);
  await evaluate("fill('#archive-search','missing')");
  assert.match(await evaluate("q('#archive-results').innerText"),/No matching templates/);
  await evaluate("fill('#archive-search',' ZET ');click('.template-menu summary')");
  assert.deepEqual(await names(),['Zeta']);
  assert.match(await evaluate("q('.template-summary').innerText"),/RIR 0–2/);
  await evaluate("click('.template-summary .exercise-link')");
  assert.equal(await evaluate("q('#exercise-detail-view').hidden"),false);
  await evaluate("click('[data-action=close-exercise-detail]')");
  assert.deepEqual(await names(),['Zeta']);
  await evaluate(`click('[data-action=edit-template]');fill('#m-template-name','Zeta revised');
    fill('[data-template-field=sets]',4);q('#entry-form').requestSubmit()`);
  await waitFor("!q('#dialog').open");
  const edited=await evaluate('state.templates[0]');
  assert.deepEqual(edited,{...archived[0],name:'Zeta revised',exercises:[{...plan[0],sets:4},plan[1]],updatedAt:edited.updatedAt});
  assert.deepEqual(await names(),['Zeta revised']);
  await evaluate("click('[data-action=duplicate-template]');saveQueue");
  const copy=await evaluate('state.templates.at(-1)');
  assert.equal(copy.name,'Zeta revised Copy');
  assert.equal(copy.archived,false);
  assert.equal(copy.archivedAt,null);
  assert.notEqual(copy.id,edited.id);
  for(const [i,e] of copy.exercises.entries()){
    assert.notEqual(e.id,edited.exercises[i].id);
    assert.deepEqual(e,{...edited.exercises[i],id:e.id});
  }
  await evaluate('history.back()');
  await waitFor("!!q('.archive-link')");
  assert.deepEqual(await names(),[copy.name]);
  await fits();

  const backup=await evaluate('settingsPage();exportData()');
  assert.deepEqual(backup.templates,[edited,archived[1],archived[2],copy]);
  assert.deepEqual(backup.workouts,workouts);
  assert.deepEqual(backup.bodyWeights,legacy.bodyWeights);
  await evaluate(`restore(${JSON.stringify(legacy)})`);
  await evaluate("click('[data-tab=training]')");
  assert.deepEqual(await names(),['Alpha','Beta','Zeta']);
  await evaluate(`settingsPage();restore(${JSON.stringify(backup)})`);
  assert.deepEqual((await evaluate('storeRead()')).templates,backup.templates);

  await evaluate("click('[data-tab=training]')");
  await openArchive();
  await waitFor('!!navigator.serviceWorker.controller');
  assert.ok(await evaluate("caches.match('./app.js').then(response=>response.ok)"));
  await page('Network.enable');
  await page('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await evaluate('window.beforeOfflineReload=true');
  await page('Page.reload');
  await waitFor('!window.beforeOfflineReload && document.querySelector("#archive-results") && !navigator.onLine');
  await helpers();
  assert.deepEqual(await names(),['Beta','Alpha','Zeta revised']);
  await evaluate(`window.confirm=msg=>{window.question=msg;return false};
    click('[data-action=delete-template][data-id=Alpha]')`);
  assert.match(await evaluate('question'),/Permanently delete.*Alpha/);
  assert.equal((await names()).length,3);
  await evaluate("window.confirm=()=>true;click('[data-action=delete-template][data-id=Alpha]');saveQueue");
  assert.deepEqual(await names(),['Beta','Zeta revised']);
  await evaluate("click('[data-action=restore-template][data-id=Zeta]');saveQueue");
  assert.deepEqual(await names(),['Beta']);
  await back();
  assert.deepEqual(await names(),['Zeta revised',copy.name]);
  const saved=await evaluate('storeRead()');
  assert.deepEqual(saved.templates,[{...edited,archived:false,archivedAt:null},archived[2],copy]);
  assert.deepEqual(saved.workouts,workouts);
  assert.deepEqual(await progress(),baseline);
  await evaluate("click('#minimized-workout')");
  assert.equal(await evaluate("q('[data-field=set-rir]').value"),'1');
  assert.equal(await evaluate("q('[data-action=toggle-set]').ariaPressed"),'true');
  console.log('archive-browser.test.js: all assertions passed');
}).catch(error=>{console.error(error);process.exitCode=1;});
