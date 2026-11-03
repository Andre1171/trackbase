'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const appPath = path.join(__dirname, '..', 'app.js');
let source = fs.readFileSync(appPath, 'utf8');
source = source.slice(0, source.lastIndexOf('(async()=>'));
source += `\nglobalThis.testApi={
  estimatedOneRepMax,
  weightRecommendation,
  safeState,
  initialState,
  buildTemplateWorkout,
  strengthProgression,
  filterChartRange,
  bodyWeightPoints,
  bodyWeightStats,
  dailyGogginsQuote,
  GOGGINS_QUOTES,
  gogginsCard,
  renderHome,
  renderFood,
  renderSettingsWithBodyWeight,
  robustWeightTrend,
  adaptiveCalorieAnalysis,
  applySuggestedCalorieGoal,
  setState(value){state=value;}
};`;

const element = () => ({
  classList:{add(){},remove(){},toggle(){}},
  addEventListener(){}, querySelector(){return null;}, querySelectorAll(){return [];},
  setAttribute(){}, removeAttribute(){}, style:{}, dataset:{}, inert:false, hidden:true
});
const sandbox = {
  console, Intl, Date, Math, Number, String, Array, Object, JSON, Promise,
  structuredClone, crypto:globalThis.crypto,
  document:{querySelector(){return element();},querySelectorAll(){return [];},addEventListener(){},body:element()},
  window:{addEventListener(){},scrollTo(){}},
  navigator:{}, location:{protocol:'file:'},
  history:{state:{},pushState(){},replaceState(){},back(){}},
  confirm(){return true;}, alert(){}, setTimeout(){return 1;}, clearTimeout(){}, requestAnimationFrame(fn){fn();}
};
vm.createContext(sandbox);
vm.runInContext(source, sandbox, {filename:'app.js'});
const api = sandbox.testApi;

function completedWorkout(id, completedAt, estimateWeight, reps=10, overrides={}) {
  return {
    id, status:'completed', date:completedAt.slice(0,10), completedAt,
    exercises:[{exerciseId:'bench',equipment:'barbell',sets:[{kg:estimateWeight,reps,completed:true,setType:'working',...overrides}]}]
  };
}
function baseState(workouts=[]) {
  const state=api.initialState();
  state.workouts=workouts;
  return state;
}

assert.equal(api.estimatedOneRepMax(60, 10), 80, 'Epley estimate');
assert.equal(api.estimatedOneRepMax(100, 1), 100, 'true single');
assert.equal(api.estimatedOneRepMax(60, 13), null, 'reps above 12 excluded');
assert.equal(api.estimatedOneRepMax(0, 10), null, 'zero load excluded');
assert.equal(api.estimatedOneRepMax(2001, 1), null, 'implausible imported load excluded');

api.setState(baseState());
assert.match(api.weightRecommendation({exerciseId:'bench',repMin:8,repMax:12,plannedSets:3,equipment:'barbell'}).message, /complete your first workout/i);

api.setState(baseState([completedWorkout('w1','2026-10-30T10:00:00Z',60)]));
let rec=api.weightRecommendation({exerciseId:'bench',repMin:8,repMax:12,plannedSets:1,equipment:'barbell'});
assert.equal(rec.estimated,80);
assert.equal(rec.suggested,60,'inverse Epley with one set');
rec=api.weightRecommendation({exerciseId:'bench',repMin:8,repMax:12,plannedSets:3,equipment:'barbell'});
assert.equal(rec.suggested,55,'0.95 factor then conservative 2.5 kg rounding');

const weighted=[
  completedWorkout('w5','2026-10-30T10:00:00Z',75,10), // 100
  completedWorkout('w4','2026-10-29T10:00:00Z',67.5,10), // 90
  completedWorkout('w3','2026-10-28T10:00:00Z',60,10), // 80
  completedWorkout('w2','2026-10-27T10:00:00Z',52.5,10), // 70
  completedWorkout('w1','2026-10-26T10:00:00Z',45,10) // 60
];
api.setState(baseState(weighted));
rec=api.weightRecommendation({exerciseId:'bench',repMin:8,repMax:12,plannedSets:1,equipment:'barbell'});
assert.ok(Math.abs(rec.estimated-(1300/15))<1e-9,'5/4/3/2/1 recency weighting');
assert.equal(rec.suggested,65,'downward increment rounding');

const mixed=completedWorkout('mixed','2026-10-30T10:00:00Z',60);
mixed.exercises[0].sets.push(
  {kg:100,reps:5,completed:true,setType:'warmup'},
  {kg:90,reps:5,completed:false,setType:'working'},
  {kg:0,reps:10,completed:true,setType:'working'},
  {kg:60,reps:13,completed:true,setType:'working'}
);
api.setState(baseState([mixed]));
rec=api.weightRecommendation({exerciseId:'bench',repMin:8,repMax:12,plannedSets:1,equipment:'barbell'});
assert.equal(rec.estimated,80,'invalid, warm-up, and incomplete sets excluded');
const lowerRange=api.weightRecommendation({exerciseId:'bench',repMin:6,repMax:10,plannedSets:1,equipment:'barbell'});
assert.equal(lowerRange.suggested,62.5,'different target ranges produce different weights');

api.setState(baseState([
  completedWorkout('new','2026-10-30T10:00:00Z',37.5,10), // 50
  completedWorkout('old','2026-10-20T10:00:00Z',60,10) // 80
]));
rec=api.weightRecommendation({exerciseId:'bench',repMin:8,repMax:12,plannedSets:1,equipment:'barbell'});
assert.equal(rec.estimated,50,'substantial latest decline caps older weighted estimate');

const legacy={schemaVersion:1,foods:[],foodLogs:[],exercises:[{id:'e'}],workouts:[],settings:{calorieGoal:2000,proteinGoal:120}};
const migrated=api.safeState(legacy);
assert.deepEqual(Array.from(migrated.templates),[],'old backups gain an empty template collection');
assert.equal(migrated.settings.barbellIncrement,2.5,'old backups gain recommendation defaults');
assert.equal(migrated.exercises.length,1,'existing records preserved');
assert.deepEqual(Array.from(migrated.bodyWeights),[],'old backups gain an empty body weight collection');
assert.deepEqual(Array.from(migrated.nutritionTrackingDays),[],'old backups gain empty nutrition completeness metadata');
assert.equal(migrated.settings.weeklyWeightChangeTarget,0,'old backups gain a neutral weekly target');

const templateState=baseState();
templateState.exercises=[{id:'bench',name:'Bench Press',equipment:'barbell'}];
api.setState(templateState);
const active=api.buildTemplateWorkout({id:'push',name:'Push Day',exercises:[{id:'config',exerciseId:'bench',name:'Bench Press',sets:3,repMin:6,repMax:10,equipment:'barbell'}]});
assert.equal(active.templateId,'push');
assert.equal(active.exercises[0].sets.length,3,'planned sets loaded');
assert.equal(active.exercises[0].repMin,6,'target range snapshotted');
assert.equal(active.exercises[0].sets[0].kg,'','recommendation never autofills weight');
assert.notEqual(active.templateSnapshot,active.exercises,'template configuration stored as a separate session snapshot');

const chartState=baseState([
  {id:'later',status:'completed',date:'2026-10-20',completedAt:'2026-10-20T18:00:00Z',name:'Evening Push',exercises:[{exerciseId:'bench',sets:[{kg:60,reps:10,completed:true,setType:'working'},{kg:70,reps:5,completed:true,setType:'working'}]}]},
  {id:'earlier',status:'completed',date:'2026-10-20',completedAt:'2026-10-20T08:00:00Z',templateName:'Morning Push',exercises:[{exerciseId:'bench',sets:[{kg:50,reps:10,completed:true,setType:'working'},{kg:100,reps:5,completed:false,setType:'working'},{kg:90,reps:5,completed:true,setType:'warmup'}]}]},
  {id:'invalid',status:'completed',date:'2026-10-19',completedAt:'2026-10-19T08:00:00Z',name:'Invalid',exercises:[{exerciseId:'bench',sets:[{kg:60,reps:13,completed:true,setType:'working'}]}]}
]);
api.setState(chartState);
const progression=api.strengthProgression('bench');
assert.equal(progression.length,2,'one strength point per eligible session');
assert.ok(progression[0].timestamp<progression[1].timestamp,'same-day sessions retain timestamp order');
assert.equal(progression[0].estimate,50*(1+10/30),'actual best session e1RM used');
assert.equal(progression[1].kg,70,'highest eligible set details retained');
assert.equal(progression[0].workoutName,'Morning Push','template/workout name retained for tooltip');
assert.equal(api.filterChartRange(progression,'1m',Date.parse('2026-10-30T12:00:00Z')).length,2,'chart range filter includes recent sessions');
assert.equal(api.filterChartRange(progression,'1m',Date.parse('2027-10-30T12:00:00Z')).length,0,'chart range filter excludes old sessions');

chartState.bodyWeights=[
  {id:'a',date:'2026-10-01',kg:80},
  {id:'b',date:'2026-10-15',kg:78.5},
  {id:'bad',date:'not-a-date',kg:999}
];
api.setState(chartState);
const weights=api.bodyWeightPoints();
const weightStats=api.bodyWeightStats(weights);
assert.equal(weights.length,2,'invalid body weight measurements excluded from chart');
assert.equal(weightStats.latest,78.5);
assert.equal(weightStats.change,-1.5);
assert.equal(weightStats.lowest,78.5);
assert.equal(weightStats.highest,80);

const quoteDay=new Date(2026,10,3,8,0,0);
assert.equal(api.dailyGogginsQuote(quoteDay),api.dailyGogginsQuote(new Date(2026,10,3,23,59,59)),'quote is stable for the local calendar day');
assert.notEqual(api.dailyGogginsQuote(quoteDay),api.dailyGogginsQuote(new Date(2026,10,4,8,0,0)),'quote rotates on the next local calendar day');
assert.match(api.dailyGogginsQuote(quoteDay).source,/^https:\/\/x\.com\/davidgoggins\/status\/\d+$/,'quote records an original source URL');
assert.equal(new Set(Array.from(api.GOGGINS_QUOTES,entry=>entry.source)).size,api.GOGGINS_QUOTES.length,'every quote has its own recorded source');
assert.ok(api.GOGGINS_QUOTES.some(entry=>entry.quote.includes('fuck')),'uncensored authentic profanity retained');
assert.ok(api.GOGGINS_QUOTES.some(entry=>entry.quote.includes('shit')),'uncensored authentic profanity retained');
assert.ok(api.GOGGINS_QUOTES.some(entry=>entry.quote.includes('damn')),'uncensored authentic profanity retained');
assert.ok(api.gogginsCard().includes('DAILY GOGGINS'),'overview card renders its heading');
api.setState(api.initialState());
const overviewMarkup=api.renderHome();
assert.ok(overviewMarkup.indexOf('DAILY GOGGINS')<overviewMarkup.indexOf('Tracking day'),'daily quote card is directly before Tracking day content');

function dateFrom(base,days){const date=new Date(`${base}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);}
function adaptiveState({actual=.2,target=.3,calories=3000,weightCount=5,completeDays=12,partialDays=0,outlier=false}={}){
  const value=api.initialState(),base='2026-10-01';
  value.settings.weeklyWeightChangeTarget=target;
  for(let index=0;index<weightCount;index++){
    const days=index*7,normal=80+actual*days/7,kg=outlier&&index===2?normal+5:normal;
    value.bodyWeights.push({id:`weight-${index}`,date:dateFrom(base,days),kg});
  }
  for(let index=0;index<completeDays+partialDays;index++){
    const date=dateFrom(base,index+8),dailyCalories=index<completeDays?calories:500;
    value.foodLogs.push({id:`log-${index}`,date,name:'Test intake',calPer100:100,proteinPer100:0,grams:dailyCalories,quick:true,createdAt:`${date}T20:00:00Z`});
    if(index<completeDays)value.nutritionTrackingDays.push({date,fullyTracked:true});
  }
  return value;
}

let adaptive=adaptiveState();
let analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.ok(analysis.available,'sufficient overlapping data unlocks a recommendation');
assert.ok(Math.abs(analysis.actual-.2)<1e-6,'robust trend reports kg per week');
assert.equal(Math.round(analysis.average),3000,'confirmed complete days determine average intake');
assert.equal(Math.round(analysis.maintenance),2780,'maintenance subtracts observed surplus');
assert.equal(analysis.suggested,3110,'faster target gain raises intake and rounds to 10 kcal');

adaptive=adaptiveState({target:.1});
analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.equal(analysis.suggested,2890,'slower target gain lowers suggested intake');

adaptive=adaptiveState({target:0});
analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.equal(analysis.suggested,2780,'maintenance target resolves to estimated maintenance calories');

adaptive=adaptiveState({actual:-.2,target:-.4,calories:2200});
analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.equal(analysis.suggested,1980,'weight-loss target uses the signed trend difference');

adaptive=adaptiveState({partialDays:2});
adaptive.foodLogs.push({id:'zero',date:'2026-10-15',name:'Zero',calPer100:0,proteinPer100:0,grams:100,quick:true,createdAt:'2026-10-15T22:00:00Z'});
adaptive.nutritionTrackingDays.push({date:'2026-10-15',fullyTracked:true});
analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.equal(Math.round(analysis.average),3000,'zero-calorie and unconfirmed partial days do not lower the average');
assert.equal(analysis.calorieDays,12,'only positive explicitly complete days enter the denominator');
assert.match(analysis.warnings.join(' '),/excluded because/i,'partial positive days produce a data-quality warning');

analysis=api.adaptiveCalorieAnalysis(adaptiveState({weightCount:3}));
assert.equal(analysis.available,false,'too few weigh-ins disable recommendation');
assert.match(analysis.reasons.join(' '),/at least 4 times over 14 days/i);

analysis=api.adaptiveCalorieAnalysis(adaptiveState({completeDays:9}));
assert.equal(analysis.available,false,'too few complete nutrition days disable recommendation');
assert.match(analysis.reasons.join(' '),/more complete nutrition days/i);

adaptive=adaptiveState();
adaptive.foodLogs.forEach((log,index)=>{log.date=dateFrom('2026-09-01',index);});
adaptive.nutritionTrackingDays.forEach((day,index)=>{day.date=dateFrom('2026-09-01',index);});
analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.equal(analysis.available,false,'non-overlapping nutrition and weight periods disable recommendation');
assert.match(analysis.reasons.join(' '),/do not overlap enough/i);

adaptive=adaptiveState({actual:.2,weightCount:5,outlier:true});
analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.ok(Math.abs(analysis.actual-.2)<1e-6,'Theil–Sen trend resists a large individual weight fluctuation');

adaptive=adaptiveState();
const historicalLogs=JSON.stringify(adaptive.foodLogs),historicalWeights=JSON.stringify(adaptive.bodyWeights);
api.setState(adaptive);
analysis=api.adaptiveCalorieAnalysis(adaptive);
assert.equal(api.applySuggestedCalorieGoal(analysis),true,'available suggestion can be explicitly applied');
assert.equal(adaptive.settings.calorieGoal,3110,'applying changes only the current calorie goal');
assert.equal(JSON.stringify(adaptive.foodLogs),historicalLogs,'applying does not modify historical nutrition records');
assert.equal(JSON.stringify(adaptive.bodyWeights),historicalWeights,'applying does not modify bodyweight records');

api.setState(api.initialState());
assert.match(api.renderFood(),/Day fully tracked/,'nutrition page renders explicit completeness control');
const adaptiveSettingsMarkup=api.renderSettingsWithBodyWeight();
assert.match(adaptiveSettingsMarkup,/Adaptive Calorie Goal/,'settings renders adaptive calorie card');
assert.match(adaptiveSettingsMarkup,/Use Suggested Calorie Goal[^<]*<\/button>|data-action="use-suggested-calories" disabled/,'insufficient-data apply control is disabled');

console.log('recommendations.test.js: all assertions passed');
