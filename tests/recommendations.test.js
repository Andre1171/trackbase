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
  renderAppSettings,
  editIcon,
  pickerTriggerContent,
  foodPickerItems,
  exercisePickerItems,
  filterPickerItems,
  bodyWeightIcon,
  addBodyWeightRecord,
  setHasLoggedPerformance,
  replaceWorkoutExercise,
  renderFullscreenExercise,
  renderExerciseLibrary,
  exerciseIcon,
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

const replacementState=baseState([
  completedWorkout('old-history','2026-10-20T10:00:00Z',60,10),
  {id:'new-history',status:'completed',date:'2026-10-25',completedAt:'2026-10-25T10:00:00Z',exercises:[{exerciseId:'barbell-bench',equipment:'barbell',sets:[{kg:90,reps:5,completed:true,setType:'working'}]}]}
]);
replacementState.exercises=[
  {id:'bench',name:'Dumbbell Bench Press',category:'Chest',equipment:'other'},
  {id:'barbell-bench',name:'Barbell Bench Press',category:'Chest',equipment:'barbell'}
];
api.setState(replacementState);
const replacementTemplate={id:'push-template',name:'Push',exercises:[{id:'bench-config',exerciseId:'bench',name:'Dumbbell Bench Press',sets:3,repMin:6,repMax:10,equipment:'other'}]};
const unchangedTemplate=JSON.stringify(replacementTemplate),untouchedWorkout=api.buildTemplateWorkout(replacementTemplate),untouchedEntry=untouchedWorkout.exercises[0],untouchedEntryId=untouchedEntry.id;
let replacement=api.replaceWorkoutExercise(untouchedWorkout,untouchedEntry.id,replacementState.exercises[1]);
assert.equal(replacement.mode,'in-place','exercise with no set data is replaced in place');
assert.equal(untouchedWorkout.exercises.length,1);
assert.equal(replacement.entry.id,untouchedEntryId,'workout position identity stays stable');
assert.equal(replacement.entry.exerciseId,'barbell-bench');
assert.equal(replacement.entry.plannedSets,3,'planned set count is preserved');
assert.equal(replacement.entry.repMin,6);
assert.equal(replacement.entry.repMax,10,'template rep range is preserved');
assert.ok(replacement.entry.sets.every(set=>set.kg===''&&set.reps===''),'suggested weights are never autofilled');
assert.equal(JSON.stringify(replacementTemplate),unchangedTemplate,'saved template is not changed');
let replacementRecommendation=api.weightRecommendation(replacement.entry);
assert.equal(replacementRecommendation.sessions[0].sets[0].kg,90,'recommendation switches to replacement exercise history');
assert.ok(replacementRecommendation.sessions.every(session=>session.sets.every(set=>set.kg!==60)),'old exercise history is not reused');

const partialWorkout=api.buildTemplateWorkout(replacementTemplate),partialEntry=partialWorkout.exercises[0],performedSetId=partialEntry.sets[0].id;
Object.assign(partialEntry.sets[0],{kg:60,reps:10,completed:true});
replacement=api.replaceWorkoutExercise(partialWorkout,partialEntry.id,replacementState.exercises[1]);
assert.equal(replacement.mode,'split','started exercise is safely split');
assert.equal(partialWorkout.exercises.length,2);
assert.equal(partialWorkout.exercises[0].exerciseId,'bench','performed set stays with original exercise');
assert.equal(partialWorkout.exercises[0].sets[0].id,performedSetId,'performed set record is preserved');
assert.equal(partialWorkout.exercises[0].replacementFragment,true);
assert.equal(partialWorkout.exercises[1].exerciseId,'barbell-bench');
assert.equal(partialWorkout.exercises[1].plannedSets,2,'only remaining planned work moves');
assert.equal(partialWorkout.exercises[1].sets.length,2);
assert.equal(partialWorkout.exercises[1].repMin,6);
assert.equal(partialWorkout.exercises[1].repMax,10);
assert.match(api.renderFullscreenExercise(partialWorkout.exercises[0]),/Performed before replacement/);
assert.doesNotMatch(api.renderFullscreenExercise(partialWorkout.exercises[0]),/Replace exercise/,'performed fragment cannot be silently replaced again');
assert.match(api.renderFullscreenExercise(partialWorkout.exercises[1]),/Replace exercise/);
partialWorkout.exercises[1].sets.forEach((set,index)=>Object.assign(set,{kg:80+index*2.5,reps:8,completed:true}));
partialWorkout.status='completed';partialWorkout.date='2026-11-03';partialWorkout.completedAt='2026-11-03T20:00:00Z';
replacementState.workouts.push(partialWorkout);api.setState(replacementState);
assert.equal(api.strengthProgression('bench').at(-1).kg,60,'finished history attributes original performed set correctly');
assert.equal(api.strengthProgression('barbell-bench').at(-1).kg,82.5,'finished history attributes replacement sets correctly');

const fullyLoggedWorkout=api.buildTemplateWorkout(replacementTemplate);
fullyLoggedWorkout.exercises[0].sets.forEach(set=>Object.assign(set,{kg:50,reps:8,completed:true}));
const fullyLoggedBefore=JSON.stringify(fullyLoggedWorkout);
assert.equal(api.replaceWorkoutExercise(fullyLoggedWorkout,fullyLoggedWorkout.exercises[0].id,replacementState.exercises[1]),null,'replacement is blocked when no untouched planned work remains');
assert.equal(JSON.stringify(fullyLoggedWorkout),fullyLoggedBefore,'blocked replacement changes nothing');

const compactLibraryState=api.initialState();
compactLibraryState.exercises=[
  {id:'compact-history',name:'Bench Press',category:'Chest',equipment:'barbell'},
  {id:'compact-empty',name:'Extremely Long Unilateral Cable Exercise Name For A Narrow Samsung Display',category:'Back',equipment:'other'}
];
compactLibraryState.workouts=[{id:'compact-workout',status:'completed',date:'2026-11-01',completedAt:'2026-11-01T18:00:00Z',exercises:[{exerciseId:'compact-history',sets:[{kg:60,reps:10,completed:true,setType:'working'}]}]}];
api.setState(compactLibraryState);
const compactLibraryMarkup=api.renderExerciseLibrary();
assert.equal((compactLibraryMarkup.match(/compact-exercise-card/g)||[]).length,2,'exercise library renders compact cards');
assert.match(compactLibraryMarkup,/<details>/,'statistics use expandable details');
assert.match(compactLibraryMarkup,/Heaviest recorded weight[\s\S]*60 kg/);
assert.match(compactLibraryMarkup,/Best estimated 1RM[\s\S]*80 kg/);
assert.match(compactLibraryMarkup,/Chest · e1RM 80 kg/,'collapsed subtitle can show best e1RM');
assert.match(compactLibraryMarkup,/Extremely Long Unilateral Cable Exercise Name For A Narrow Samsung Display/,'long exercise names remain intact');
assert.match(compactLibraryMarkup,/data-exercise-detail="compact-history"/,'exercise progression navigation remains available');
assert.doesNotMatch(compactLibraryMarkup,/Tap the exercise name to view its strength progression/,'redundant instruction is removed');
assert.match(api.exerciseIcon(),/<svg[^>]*exercise-card-icon/,'compact cards use an inline exercise icon');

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
assert.match(overviewMarkup,/data-action="log-bodyweight"/,'overview includes bodyweight quick action');
assert.match(overviewMarkup,/Log bodyweight/);
assert.match(overviewMarkup,/Track your weight progress/);
assert.match(api.bodyWeightIcon(),/<svg[^>]*quick-action-svg/,'bodyweight action uses an inline scale icon');

const simplifiedOverviewState=api.initialState();
simplifiedOverviewState.foodLogs=[{id:'hidden-food-log',name:'Overview-hidden meal',date:new Date().toISOString().slice(0,10),calPer100:100,proteinPer100:10,grams:100,quick:true,createdAt:new Date().toISOString()}];
simplifiedOverviewState.workouts=[{id:'hidden-workout',name:'Overview-hidden workout',status:'completed',date:new Date().toISOString().slice(0,10),completedAt:new Date().toISOString(),exercises:[]}];
api.setState(simplifiedOverviewState);
const simplifiedOverview=api.renderHome();
assert.doesNotMatch(simplifiedOverview,/Overview-hidden meal|Overview-hidden workout/,'overview does not render nutrition or workout log details');
assert.doesNotMatch(simplifiedOverview,/Training snapshot|Last completed workout/,'overview training snapshot is removed');
assert.equal((simplifiedOverview.match(/class="action-card"/g)||[]).length,5,'overview renders five compact quick actions');
const preservedLogs=JSON.stringify(simplifiedOverviewState.foodLogs),preservedWorkouts=JSON.stringify(simplifiedOverviewState.workouts);
api.addBodyWeightRecord(81.4,'2026-11-03');
assert.equal(simplifiedOverviewState.bodyWeights.length,1,'quick action uses the existing bodyweight collection');
assert.equal(simplifiedOverviewState.bodyWeights[0].kg,81.4);
assert.equal(JSON.stringify(simplifiedOverviewState.foodLogs),preservedLogs,'logging bodyweight does not change nutrition entries');
assert.equal(JSON.stringify(simplifiedOverviewState.workouts),preservedWorkouts,'logging bodyweight does not change workouts');
assert.throws(()=>api.addBodyWeightRecord(0,'2026-11-03'),/between 20 and 500/,'invalid bodyweight is rejected');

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
assert.match(adaptiveSettingsMarkup,/>Personal</,'personal page has its renamed heading');
assert.match(adaptiveSettingsMarkup,/Adaptive Calorie Goal/,'personal page renders adaptive calorie card');
assert.match(adaptiveSettingsMarkup,/Use Suggested Calorie Goal[^<]*<\/button>|data-action="use-suggested-calories" disabled/,'insufficient-data apply control is disabled');
assert.match(adaptiveSettingsMarkup,/data-action="open-app-settings"/,'personal page links to App Settings');
assert.doesNotMatch(adaptiveSettingsMarkup,/Download backup|Delete all local app data/,'technical controls are not rendered on Personal');
const appSettingsMarkup=api.renderAppSettings();
assert.match(appSettingsMarkup,/>App Settings</,'separate App Settings page has its heading');
assert.match(appSettingsMarkup,/Back to Personal/,'App Settings has a clear back action');
assert.match(appSettingsMarkup,/Download backup/,'backup export remains available');
assert.match(appSettingsMarkup,/Restore selected backup/,'backup import remains available');
assert.match(appSettingsMarkup,/Request persistent storage/,'persistent storage remains available');
assert.match(appSettingsMarkup,/Delete all local app data/,'destructive data control remains available');

assert.match(api.editIcon(),/<svg[^>]*class="edit-svg"/,'edit controls use the shared inline SVG icon');
assert.doesNotMatch(api.editIcon(),/✎/,'legacy angled pencil glyph is removed');
const pickerState=api.initialState();
pickerState.foods=[
  {id:'portion',name:'Very Long Protein Shake Name That Must Wrap Cleanly On A Narrow Phone',calPer100:58,proteinPer100:8,trackingMode:'portion',unit:'ml',portionName:'Shake',portionSize:500},
  {id:'weight',name:'Greek yogurt',calPer100:70,proteinPer100:10,trackingMode:'weight',unit:'g'}
];
pickerState.exercises=[{id:'row',name:'Seated Cable Row With An Intentionally Long Exercise Name',category:'Back',equipment:'other'}];
api.setState(pickerState);
const foodOptions=api.foodPickerItems();
assert.equal(foodOptions.length,2,'saved foods become picker rows');
assert.match(foodOptions.find(item=>item.id==='portion').secondary,/Per 100 ml: 58 kcal · 8 g protein · Shake: 500 ml/,'food row separates complete nutrition and portion information');
assert.equal(api.filterPickerItems(foodOptions,'shake').length,1,'food picker search matches names and details');
assert.equal(api.filterPickerItems(foodOptions,'not present').length,0,'picker search supports an empty result list');
const exerciseOptions=api.exercisePickerItems(pickerState.exercises);
assert.match(exerciseOptions[0].secondary,/Back · Dumbbell \/ machine \/ other/,'exercise rows include muscle group and equipment');
assert.match(api.pickerTriggerContent(foodOptions[0]),/picker-trigger-copy/,'selected item renders in the custom trigger');

console.log('recommendations.test.js: all assertions passed');
