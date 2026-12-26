/* trackbase v1 — dependency-free, local-first nutrition + workout tracker. */
'use strict';
const DB_NAME = 'trackbase-device-data';
const LEGACY_DB_NAME = 'repfuel-device-data';
const DB_VERSION = 1;
const STORE = 'snapshot';
const DEFAULT_SETTINGS = { calorieGoal: 2300, proteinGoal: 150, barbellIncrement: 2.5, otherIncrement: 1, multiSetFactor: 0.95, weeklyWeightChangeTarget: 0 };
const EXERCISE_CATEGORIES = ['Forearms','Biceps','Triceps','Shoulders','Chest','Sixpack (Abs)','Back','Legs'];
const EQUIPMENT_TYPES = [{value:'barbell',label:'Barbell'},{value:'other',label:'Dumbbell / machine / other'}];
const GOGGINS_QUOTES = [
  {quote:'There is a lot of power in “Fuck you.” Stay hard!',source:'https://x.com/davidgoggins/status/1783212512521117975',reference:'Official @davidgoggins post, April 24, 2024'},
  {quote:'I know that some of you may not understand this concept but dream big and then figure it the fuck out!',source:'https://x.com/davidgoggins/status/1775215272770801735',reference:'Official @davidgoggins post, April 2, 2024'},
  {quote:'Stay locked in! One second of dropped focus can cost you your dream! Stay hard!',source:'https://x.com/davidgoggins/status/1802805844788248712',reference:'Official @davidgoggins post, June 17, 2024'},
  {quote:'Stop procrastinating! Stop overthinking the process!',source:'https://x.com/davidgoggins/status/1802061229185470943',reference:'Official @davidgoggins post, June 15, 2024'},
  {quote:'Either you are getting better or you are getting worse, you are not staying the same!',source:'https://x.com/davidgoggins/status/1779935400280088579',reference:'Official @davidgoggins post, April 15, 2024'},
  {quote:'No one is talking shit or trying to put anyone down.',source:'https://x.com/davidgoggins/status/1777884806883246460',reference:'Official @davidgoggins post, April 10, 2024'},
  {quote:'we damn sure don’t give enough to ourselves! Stop.Wasting.Time. Stay hard!',source:'https://x.com/davidgoggins/status/1839346552315564472',reference:'Official @davidgoggins post, September 26, 2024'},
  {quote:'The hard truth is that most of us know exactly what we have to do',source:'https://x.com/davidgoggins/status/1736536143590719743',reference:'Official @davidgoggins post, December 17, 2023'},
  {quote:'What the weak and unprepared people don’t understand is that when a savage is down and wounded, that is when they are the most dangerous.',source:'https://x.com/davidgoggins/status/1718754102069666155',reference:'Official @davidgoggins post, October 29, 2023'},
  {quote:'It is how we handle those days when life isn’t what we planned or hoped that is the great separator! Stay hard!',source:'https://x.com/davidgoggins/status/1709322330944815267',reference:'Official @davidgoggins post, October 3, 2023'},
  {quote:'While it is great to have an opinion and stand for something, you best be sure your shit is tight before you verbalize it.',source:'https://x.com/davidgoggins/status/1706414560918614340',reference:'Official @davidgoggins post, September 25, 2023'},
  {quote:'The only excuse you have for not getting it in is because you and you alone chose to not get it in.',source:'https://x.com/davidgoggins/status/1689469516118626304',reference:'Official @davidgoggins post, August 10, 2023'}
];
const initialState = () => ({schemaVersion:1, foods:[], foodLogs:[], exercises:[], workouts:[], templates:[], bodyWeights:[], nutritionTrackingDays:[], settings:{...DEFAULT_SETTINGS}});
let state = initialState();
let db;
let saveQueue = Promise.resolve();
let toastTimer;
let workoutSaveTimer;
let submitDialog = null;
let templateDraft = null;
let pickerState = null;
const ui = {
  tab:history.state?.trackbaseArchive?'template-archive':'home', archiveSearch:'', archiveSort:'archived',
  date:today(), library:'foods', exerciseCategory:'all', workoutCategory:'all', workoutExpanded:false,
  workoutScroll:0, exerciseDetail:null, exerciseRange:'3m', bodyWeightRange:'3m'
};
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const dialogContent = document.querySelector('#dialog-content');
const workoutView = document.querySelector('#workout-view');
const minimizedWorkout = document.querySelector('#minimized-workout');
const exerciseDetailView = document.querySelector('#exercise-detail-view');
const pickerSheet = document.querySelector('#picker-sheet');
const moneyNumber = new Intl.NumberFormat('en', {maximumFractionDigits:2});

function today(d=new Date()) { const y=d.getFullYear(); return `${y}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function displayDate(s) { return new Date(s+'T12:00:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'}); }
function esc(s) { return String(s??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function num(v) {return Number.isFinite(Number(v)) ? Number(v) : 0;}
function f(v) {return moneyNumber.format(Math.round((num(v)+Number.EPSILON)*100)/100);}
function uid(){return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;}
function toast(msg,undoTemplateId){
  const el=document.querySelector('#toast');
  el.textContent=msg;
  if(undoTemplateId){
    const undo=document.createElement('button');
    undo.type='button';
    undo.dataset.action='restore-template';
    undo.dataset.id=undoTemplateId;
    undo.textContent='Undo';
    el.append(undo);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>{
    el.classList.remove('show');
    el.querySelector('button')?.remove();
  },undoTemplateId?7000:3000);
}
function openDatabase(name){return new Promise((resolve,reject)=>{const req=indexedDB.open(name,DB_VERSION);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
function storeOpen(){return openDatabase(DB_NAME);}
function storeRead(database=db){return new Promise((resolve,reject)=>{const tx=database.transaction(STORE,'readonly');const req=tx.objectStore(STORE).get('data');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function readLegacyState(){const legacyDb=await new Promise((resolve,reject)=>{let missing=false;const req=indexedDB.open(LEGACY_DB_NAME);req.onupgradeneeded=()=>{missing=true;req.transaction.abort();};req.onsuccess=()=>resolve(req.result);req.onerror=()=>missing?resolve(null):reject(req.error);});if(!legacyDb)return null;try{if(!legacyDb.objectStoreNames.contains(STORE))return null;return await storeRead(legacyDb);}finally{legacyDb.close();}}
function storeWrite(value){return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(value,'data');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
function persist(){const copy=structuredClone(state);saveQueue=saveQueue.catch(()=>{}).then(()=>storeWrite(copy)).catch(err=>{console.error(err);toast('Save failed — export a backup');});return saveQueue;}
function safeState(data){if(!data || data.schemaVersion!==1 || !['foods','foodLogs','exercises','workouts'].every(k=>Array.isArray(data[k]))) throw new Error('This is not a trackbase v1 backup.');const templates=data.templates===undefined?[]:data.templates,bodyWeights=data.bodyWeights===undefined?[]:data.bodyWeights,nutritionTrackingDays=data.nutritionTrackingDays===undefined?[]:data.nutritionTrackingDays;if(!Array.isArray(templates))throw new Error('Backup templates are invalid.');if(!Array.isArray(bodyWeights))throw new Error('Backup body weight records are invalid.');if(!Array.isArray(nutritionTrackingDays))throw new Error('Backup nutrition tracking days are invalid.');if(data.foods.length+data.foodLogs.length+data.exercises.length+data.workouts.length+templates.length+bodyWeights.length+nutritionTrackingDays.length>50000)throw new Error('Backup is too large.');return {schemaVersion:1,foods:data.foods,foodLogs:data.foodLogs,exercises:data.exercises,workouts:data.workouts,templates,bodyWeights,nutritionTrackingDays,settings:{...DEFAULT_SETTINGS,...(data.settings && typeof data.settings==='object'?data.settings:{})}};}
function foodMode(food){return food?.trackingMode==='portion'?'portion':'weight';}
function foodUnit(food){return food?.unit==='ml'?'ml':'g';}
function logAmount(log){if(log.quick)return num(log.grams);if(Number.isFinite(Number(log.amount)))return Number(log.amount);if(Number.isFinite(Number(log.portionCount))&&Number.isFinite(Number(log.portionSize)))return Number(log.portionCount)*Number(log.portionSize);return num(log.grams);}
function logNutrition(log){const amount=logAmount(log);return {cal:num(log.calPer100)*amount/100,protein:num(log.proteinPer100)*amount/100};}
function portionWord(name,count){const word=String(name||'portion').trim()||'portion';if(num(count)===1)return word;if(/[^aeiou]y$/i.test(word))return `${word.slice(0,-1)}ies`;if(/(s|x|z|ch|sh)$/i.test(word))return `${word}es`;return `${word}s`;}
function logQuantity(log){if(Number.isFinite(Number(log.portionCount))&&Number.isFinite(Number(log.portionSize)))return `${f(log.portionCount)} ${portionWord(log.portionName,log.portionCount)} (${f(log.portionSize)} ${foodUnit(log)} each)`;return `${f(logAmount(log))} ${foodUnit(log)}`;}
function dayLogs(){return state.foodLogs.filter(x=>x.date===ui.date).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));}
function dailyTotals(){return dayLogs().reduce((a,l)=>{const totals=logNutrition(l);return {cal:a.cal+totals.cal,protein:a.protein+totals.protein};},{cal:0,protein:0});}
function doneWorkouts(){return state.workouts.filter(w=>w.status==='completed').sort((a,b)=>(b.completedAt||b.date||'').localeCompare(a.completedAt||a.date||''));}
function activeWorkout(){return state.workouts.find(w=>w.status==='active');}
function historicalSetCompleted(set){return set.completed!==false;}
function completedExerciseSets(entry){return entry.sets.filter(set=>historicalSetCompleted(set));}
function exerciseSetsInHistory(exerciseId){return doneWorkouts().flatMap(w=>w.exercises.filter(e=>e.exerciseId===exerciseId).flatMap(e=>completedExerciseSets(e).filter(s=>num(s.reps)>0).map(s=>({...s,date:w.date}))));}
function estimatedOneRepMax(weight,reps){const kg=Number(weight),count=Number(reps);if(!Number.isFinite(kg)||kg<=0||kg>2000||!Number.isInteger(count)||count<1||count>12)return null;return count===1?kg:kg*(1+count/30);}
function exercisePR(exerciseId){const sets=exerciseSetsInHistory(exerciseId);const heaviest=Math.max(0,...sets.map(s=>num(s.kg)));const estimates=sets.map(s=>estimatedOneRepMax(s.kg,s.reps)).filter(Number.isFinite),estimated=Math.max(0,...estimates);return {heaviest,estimated,has:sets.length>0};}
function previousExerciseEntry(exerciseId){for(const workout of doneWorkouts()){const entry=workout.exercises.find(exercise=>exercise.exerciseId===exerciseId&&completedExerciseSets(exercise).length);if(entry)return {entry,workout};}return null;}
function exerciseCategory(exercise){return EXERCISE_CATEGORIES.includes(exercise?.category)?exercise.category:'Uncategorized';}
function exerciseEquipment(exercise){return exercise?.equipment==='barbell'?'barbell':'other';}
function equipmentLabel(exercise){return exerciseEquipment(exercise)==='barbell'?'Barbell':'Dumbbell / machine / other';}
function eligibleRecommendationSet(set){return Boolean(set&&typeof set==='object'&&historicalSetCompleted(set)&&set.setType!=='warmup'&&estimatedOneRepMax(set.kg,set.reps)!==null);}
function recommendationSessions(exerciseId,equipment){const sessions=[];for(const workout of doneWorkouts()){if(!Array.isArray(workout.exercises))continue;const entries=workout.exercises.filter(entry=>entry&&entry.exerciseId===exerciseId);let best=null,sets=[];for(const entry of entries){if(entry.equipment&&exerciseEquipment(entry)!==equipment)continue;if(!Array.isArray(entry.sets))continue;for(const set of entry.sets){if(!eligibleRecommendationSet(set))continue;const estimate=estimatedOneRepMax(set.kg,set.reps);sets.push({kg:Number(set.kg),reps:Number(set.reps),estimate});if(best===null||estimate>best)best=estimate;}}if(best!==null)sessions.push({date:workout.date,completedAt:workout.completedAt,estimate:best,sets});if(sessions.length===5)break;}return sessions;}
function weightRecommendation(entry){const repMin=Number(entry?.repMin),repMax=Number(entry?.repMax),plannedSets=Number(entry?.plannedSets||entry?.sets?.length),equipment=exerciseEquipment(entry);if(!Number.isInteger(repMin)||!Number.isInteger(repMax)||repMin<1||repMax<repMin)return {available:false,message:'No weight recommendation — this workout has no valid target rep range.',sessions:[]};const sessions=recommendationSessions(entry.exerciseId,equipment);if(!sessions.length)return {available:false,message:'No weight recommendation yet — complete your first workout.',sessions:[]};const estimates=sessions.map(session=>session.estimate),largest=Math.max(...estimates),smallest=Math.min(...estimates);if(sessions.length>1&&largest>smallest*2)return {available:false,message:'Weight history is too inconsistent for a reliable recommendation.',sessions};const weights=[5,4,3,2,1].slice(0,sessions.length),weightTotal=weights.reduce((sum,value)=>sum+value,0);let estimated=estimates.reduce((sum,value,index)=>sum+value*weights[index],0)/weightTotal;if(sessions.length>1){const olderWeightTotal=weights.slice(1).reduce((sum,value)=>sum+value,0),olderAverage=estimates.slice(1).reduce((sum,value,index)=>sum+value*weights[index+1],0)/olderWeightTotal;if(estimates[0]<olderAverage*.85)estimated=Math.min(estimated,estimates[0]);}const targetReps=(repMin+repMax)/2,factor=plannedSets>1?Math.min(1,Math.max(.5,num(state.settings.multiSetFactor)||.95)):1,increment=equipment==='barbell'?num(state.settings.barbellIncrement):num(state.settings.otherIncrement);if(!(increment>0))return {available:false,message:'Set a valid rounding increment in Settings.',sessions};const raw=estimated/(1+targetReps/30)*factor,suggested=Math.max(0,Math.floor((raw+1e-9)/increment)*increment);if(!(suggested>0))return {available:false,message:'No safe positive recommendation could be calculated.',sessions};return {available:true,estimated,suggested:Math.round(suggested*100)/100,targetReps,factor,increment,sessions,message:'Based on a recency-weighted estimate from up to five completed workouts.'};}
const CHART_RANGES=[['1m','1 month'],['3m','3 months'],['6m','6 months'],['1y','1 year'],['all','All time']];
function sessionTimestamp(workout){const completed=Date.parse(workout?.completedAt);if(Number.isFinite(completed))return completed;const dated=Date.parse(`${workout?.date||''}T12:00:00`);return Number.isFinite(dated)?dated:0;}
function chartDate(timestamp,withTime=false){return new Date(timestamp).toLocaleString(undefined,withTime?{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}:{year:'numeric',month:'short',day:'numeric'});}
function strengthProgression(exerciseId){const points=[];for(const workout of state.workouts){if(workout?.status!=='completed'||!Array.isArray(workout.exercises))continue;let best=null;for(const entry of workout.exercises){if(!entry||entry.exerciseId!==exerciseId||!Array.isArray(entry.sets))continue;for(const set of entry.sets){if(!eligibleRecommendationSet(set))continue;const estimate=estimatedOneRepMax(set.kg,set.reps);if(!best||estimate>best.estimate)best={estimate,kg:Number(set.kg),reps:Number(set.reps)};}}if(best){const timestamp=sessionTimestamp(workout);points.push({...best,id:workout.id,timestamp,date:workout.date,workoutName:workout.templateName||workout.name||'Workout'});}}return points.sort((a,b)=>a.timestamp-b.timestamp||String(a.id).localeCompare(String(b.id)));}
function rangeStart(range,reference=Date.now()){const days={m1:30,'1m':30,'3m':92,'6m':183,'1y':365}[range];return days?reference-days*86400000:-Infinity;}
function filterChartRange(points,range,reference=Date.now()){const start=rangeStart(range,reference);return points.filter(point=>point.timestamp>=start&&point.timestamp<=reference+86400000);}
function chartRangeButtons(kind,selected){return `<div class="chart-ranges" aria-label="Chart time range">${CHART_RANGES.map(([value,label])=>`<button type="button" class="${selected===value?'active':''}" data-chart-range="${value}" data-chart-kind="${kind}">${label}</button>`).join('')}</div>`;}
function lineChart(points,kind,valueLabel,emptyMessage){if(!points.length)return `<div class="chart-empty">${esc(emptyMessage)}</div>`;const width=720,height=300,left=54,right=18,top=22,bottom=48,plotWidth=width-left-right,plotHeight=height-top-bottom,values=points.map(point=>point.value),rawMin=Math.min(...values),rawMax=Math.max(...values),padding=Math.max(1,(rawMax-rawMin)*.12,rawMax*.025),min=rawMin-padding,max=rawMax+padding,timeMin=Math.min(...points.map(point=>point.timestamp)),timeMax=Math.max(...points.map(point=>point.timestamp));const x=(point,index)=>timeMax===timeMin?left+(points.length===1?plotWidth/2:plotWidth*index/Math.max(1,points.length-1)):left+(point.timestamp-timeMin)/(timeMax-timeMin)*plotWidth,y=value=>top+(max-value)/(max-min)*plotHeight,coordinates=points.map((point,index)=>({x:x(point,index),y:y(point.value)})),path=coordinates.map((point,index)=>`${index?'L':'M'} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`).join(' ');return `<div class="chart-wrap"><svg class="line-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(valueLabel)} progression chart"><line class="chart-axis" x1="${left}" y1="${top}" x2="${left}" y2="${height-bottom}"></line><line class="chart-axis" x1="${left}" y1="${height-bottom}" x2="${width-right}" y2="${height-bottom}"></line><line class="chart-grid" x1="${left}" y1="${top}" x2="${width-right}" y2="${top}"></line><line class="chart-grid" x1="${left}" y1="${top+plotHeight/2}" x2="${width-right}" y2="${top+plotHeight/2}"></line><text class="chart-label" x="8" y="${top+5}">${f(max)}</text><text class="chart-label" x="8" y="${height-bottom+4}">${f(min)}</text><text class="chart-label" x="${left}" y="${height-13}">${esc(chartDate(timeMin))}</text><text class="chart-label chart-label-end" x="${width-right}" y="${height-13}">${esc(chartDate(timeMax))}</text>${points.length>1?`<path class="chart-line" d="${path}"></path>`:''}${coordinates.map((point,index)=>`<circle class="chart-point" tabindex="0" role="button" aria-label="View ${esc(valueLabel)} point ${index+1}" data-chart-point="${kind}" data-chart-index="${index}" cx="${point.x}" cy="${point.y}" r="7"></circle>`).join('')}</svg><div class="chart-tooltip" data-chart-tooltip="${kind}" role="status" hidden></div></div>`;}
function bodyWeightPoints(){return state.bodyWeights.filter(entry=>entry&&Number.isFinite(Number(entry.kg))&&Number(entry.kg)>0&&/^\d{4}-\d{2}-\d{2}$/.test(entry.date)).map(entry=>({id:entry.id,date:entry.date,timestamp:Date.parse(`${entry.date}T12:00:00`),value:Number(entry.kg),kg:Number(entry.kg)})).sort((a,b)=>a.timestamp-b.timestamp||String(a.id).localeCompare(String(b.id)));}
function bodyWeightStats(points){if(!points.length)return null;const values=points.map(point=>point.value);return {latest:points[points.length-1].value,change:points.length>1?points[points.length-1].value-points[0].value:null,lowest:Math.min(...values),highest:Math.max(...values)};}
function median(values){if(!values.length)return null;const sorted=values.slice().sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;}
function nutritionTrackingDay(date){return state.nutritionTrackingDays.find(day=>day?.date===date);}
function dailyNutritionByDate(){const totals=new Map();for(const log of state.foodLogs){if(!log||!/^\d{4}-\d{2}-\d{2}$/.test(log.date))continue;const nutrition=logNutrition(log),current=totals.get(log.date)||{date:log.date,calories:0,entries:0};current.calories+=nutrition.cal;current.entries+=1;totals.set(log.date,current);}return totals;}
function robustWeightTrend(points=bodyWeightPoints(),windowDays=28){if(!points.length)return {available:false,points:[],spanDays:0,reason:'Log your weight at least 4 times over 14 days.'};const dated=points.map(point=>({...point,dayTimestamp:Date.parse(`${point.date}T00:00:00Z`)})).filter(point=>Number.isFinite(point.dayTimestamp)).sort((a,b)=>a.dayTimestamp-b.dayTimestamp),latest=dated[dated.length-1]?.dayTimestamp,cutoff=latest-(windowDays-1)*86400000,recent=dated.filter(point=>point.dayTimestamp>=cutoff&&point.dayTimestamp<=latest),byDate=new Map();for(const point of recent){const bucket=byDate.get(point.date)||[];bucket.push(point.kg);byDate.set(point.date,bucket);}const grouped=Array.from(byDate,([date,values])=>({date,timestamp:Date.parse(`${date}T00:00:00Z`),kg:values.reduce((sum,value)=>sum+value,0)/values.length})).sort((a,b)=>a.timestamp-b.timestamp),spanDays=grouped.length>1?(grouped[grouped.length-1].timestamp-grouped[0].timestamp)/86400000:0;if(grouped.length<4||spanDays<14)return {available:false,points:grouped,spanDays,reason:'Log your weight at least 4 times over 14 days.'};const slopes=[];for(let i=0;i<grouped.length;i++)for(let j=i+1;j<grouped.length;j++){const days=(grouped[j].timestamp-grouped[i].timestamp)/86400000;if(days>0)slopes.push((grouped[j].kg-grouped[i].kg)/days);}const weekly=median(slopes)*7;if(!Number.isFinite(weekly)||Math.abs(weekly)>2)return {available:false,points:grouped,spanDays,reason:'Your recent weight trend is too unusual for a reliable calorie estimate.'};return {available:true,points:grouped,spanDays,weekly,startDate:grouped[0].date,endDate:grouped[grouped.length-1].date};}
function adaptiveCalorieAnalysis(sourceState=state){const previous=state;if(sourceState!==state)state=sourceState;try{const target=Number(state.settings.weeklyWeightChangeTarget),weight=robustWeightTrend(),totals=dailyNutritionByDate(),confirmedDates=new Set(state.nutritionTrackingDays.filter(day=>day?.fullyTracked===true).map(day=>day.date)),allPositive=Array.from(totals.values()).filter(day=>Number.isFinite(day.calories)&&day.calories>0),result={available:false,target:Number.isFinite(target)?target:0,weight,weighIns:weight.points.length,calorieDays:0,candidateCalorieDays:allPositive.length,reasons:[],warnings:[]};if(!weight.available){result.reasons.push(weight.reason);return result;}const overlapping=allPositive.filter(day=>day.date>=weight.startDate&&day.date<=weight.endDate),eligible=overlapping.filter(day=>confirmedDates.has(day.date));result.calorieDays=eligible.length;result.analysisStart=weight.startDate;result.analysisEnd=weight.endDate;result.actual=weight.weekly;result.difference=result.target-result.actual;result.candidateCalorieDays=overlapping.length;if(overlapping.length>eligible.length)result.warnings.push(`${overlapping.length-eligible.length} positive-calorie day${overlapping.length-eligible.length===1?' was':'s were'} excluded because ${overlapping.length-eligible.length===1?'it was':'they were'} not marked fully tracked.`);if(eligible.length<10){const allConfirmedPositive=allPositive.filter(day=>confirmedDates.has(day.date));result.reasons.push(allConfirmedPositive.length>=10?'Your weight and calorie records do not overlap enough yet.':'Track more complete nutrition days to unlock your calorie recommendation.');return result;}const average=eligible.reduce((sum,day)=>sum+day.calories,0)/eligible.length,maintenance=average-result.actual*7700/7,suggested=Math.round((average+result.difference*7700/7)/10)*10,adjustment=suggested-average;Object.assign(result,{average,maintenance,suggested,adjustment});if(!Number.isFinite(maintenance)||maintenance<800||maintenance>8000||!Number.isFinite(suggested)||suggested<800||suggested>8000||Math.abs(adjustment)>1500){result.reasons.push('The calculated calorie change is too extreme to recommend safely. Keep tracking and review your records.');return result;}result.available=true;result.confidence=eligible.length>=21&&weight.points.length>=8&&weight.spanDays>=21?'High':eligible.length>=14&&weight.points.length>=6?'Moderate':'Developing';return result;}finally{state=previous;}}
function applySuggestedCalorieGoal(analysis=adaptiveCalorieAnalysis()){if(!analysis.available)return false;state.settings.calorieGoal=analysis.suggested;return true;}
function signed(value,digits=2){const number=Number(value);return `${number>0?'+':''}${Number.isFinite(number)?number.toFixed(digits):'—'}`;}
function categoryOptions(selected='all',includeAll=true){return `${includeAll?`<option value="all" ${selected==='all'?'selected':''}>All muscle groups</option>`:''}${EXERCISE_CATEGORIES.map(category=>`<option value="${esc(category)}" ${selected===category?'selected':''}>${esc(category)}</option>`).join('')}`;}
function pct(value,goal){return Math.max(0,Math.min(100,goal>0?value/goal*100:0));}
function sectionTop(kicker,title,sub){return `<div class="eyebrow">${esc(kicker)}</div><h1 class="title">${esc(title)}</h1><p class="subtitle">${esc(sub)}</p>`;}
function button(action,label,cls=''){return `<button type="button" class="btn ${cls}" data-action="${action}">${label}</button>`;}
function editIcon(){return '<svg class="edit-svg" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>';}
function bodyWeightIcon(){return '<svg class="quick-action-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"></rect><path d="M8 10a4 4 0 0 1 8 0"></path><path d="m12 7 1 3"></path></svg>';}
function exerciseIcon(){return '<svg class="exercise-card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11"></path><path d="M3.5 9v6"></path><path d="M17.5 6.5v11"></path><path d="M20.5 9v6"></path><path d="M6.5 12h11"></path></svg>';}
function empty(icon,title,subtitle,action,label){return `<div class="empty"><div class="empty-icon">${icon}</div><div class="headline">${esc(title)}</div><p>${esc(subtitle)}</p>${action?button(action,label,'primary'):''}</div>`;}
function dailyGogginsQuote(date=new Date()){const day=Math.floor(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000),index=((day%GOGGINS_QUOTES.length)+GOGGINS_QUOTES.length)%GOGGINS_QUOTES.length;return GOGGINS_QUOTES[index];}
function gogginsCard(){const item=dailyGogginsQuote();return `<aside class="goggins-card"><div class="goggins-heading">DAILY GOGGINS</div><blockquote>“${esc(item.quote)}”</blockquote><div class="goggins-footer"><cite>— David Goggins</cite><a href="${esc(item.source)}" target="_blank" rel="noopener noreferrer" title="${esc(item.reference)}" aria-label="Open original quote source">Source ↗</a></div></aside>`;}
function stats(){const d=dailyTotals();return `<div class="stat-grid"><div class="card stat-card highlight"><div class="stat-icon">◉ &nbsp; CALORIES</div><div><span class="stat-value">${f(d.cal)}</span> <span class="stat-unit">kcal</span></div><div class="stat-label">of ${f(state.settings.calorieGoal)} kcal goal</div><div class="progress"><span style="width:${pct(d.cal,num(state.settings.calorieGoal))}%"></span></div></div><div class="card stat-card"><div class="stat-icon">✦ &nbsp; PROTEIN</div><div><span class="stat-value">${f(d.protein)}</span> <span class="stat-unit">g</span></div><div class="stat-label">of ${f(state.settings.proteinGoal)} g goal</div><div class="progress blue"><span style="width:${pct(d.protein,num(state.settings.proteinGoal))}%"></span></div></div></div>`;}
function dateBar(){return `<div class="date-switcher"><div><span>Tracking day</span><div class="strong">${esc(displayDate(ui.date))}</div></div><input type="date" id="tracking-date" aria-label="Tracking date" value="${esc(ui.date)}"></div>`;}
function nutritionDayControl(){const complete=nutritionTrackingDay(ui.date)?.fullyTracked===true;return `<label class="nutrition-day-status"><input type="checkbox" id="day-fully-tracked" ${complete?'checked':''}><span><strong>Day fully tracked</strong><small>Confirm only when all food and drinks for this day are logged. Empty and zero-calorie days are always excluded.</small></span></label>`;}
function logList(max=0){const entries=max?dayLogs().slice(0,max):dayLogs();if(!entries.length)return empty('◉','Nothing logged yet','Your daily nutrition log starts here.','quick-food','Log a food');return `<div class="card">${entries.map(l=>{const totals=logNutrition(l);const portion=Number.isFinite(Number(l.portionCount))&&Number.isFinite(Number(l.portionSize));return `<div class="list-item nutrition-entry"><div class="item-badge">◉</div><div class="item-main"><h3>${esc(l.name)}</h3><p>${esc(logQuantity(l))}${l.quick?' · Quick entry':portion?'':' · My foods'}</p></div><div class="item-side"><strong>${f(totals.cal)} kcal</strong><small>${f(totals.protein)} g protein</small></div><div class="item-actions">${l.quick?`<button type="button" class="icon-btn" aria-label="Edit quick entry" data-edit-quick="${esc(l.id)}">${editIcon()}</button>`:portion?`<button type="button" class="icon-btn" aria-label="Edit portion quantity" data-edit-portion="${esc(l.id)}">${editIcon()}</button>`:''}<button type="button" class="icon-btn" aria-label="Delete entry" data-action="delete-log" data-id="${esc(l.id)}">×</button></div></div>`;}).join('')}</div>`;}
function renderHome(){return sectionTop('PERSONAL FITNESS','Fuel your progress.','Your meals, your workouts, your numbers. Just for you.')+gogginsCard()+dateBar()+stats()+`<div class="section-title"><h2 class="section-heading">Quick actions</h2></div><div class="action-grid overview-actions"><button type="button" class="action-card" data-action="log-food"><span class="symbol">＋</span><strong>Log a saved food</strong><small>Choose from your library</small></button><button type="button" class="action-card" data-action="quick-food"><span class="symbol">↗</span><strong>Quick calories</strong><small>Skip saving to library</small></button><button type="button" class="action-card" data-action="navigate-training"><span class="symbol">⌁</span><strong>Log a workout</strong><small>Sets, reps and weights</small></button><button type="button" class="action-card" data-action="new-exercise"><span class="symbol">▦</span><strong>New exercise</strong><small>Grow your exercise library</small></button><button type="button" class="action-card" data-action="log-bodyweight"><span class="symbol">${bodyWeightIcon()}</span><strong>Log bodyweight</strong><small>Track your weight progress</small></button></div>`;}
function renderFood(){return sectionTop('NUTRITION','Food log','Track calories and protein by weight or portion. Nothing is added to your library unless you save it.')+dateBar()+nutritionDayControl()+stats()+`<div class="button-row">${button('log-food','＋ From my foods','primary')}${button('quick-food','↗ Quick entry','')}</div><div class="section-title"><h2 class="section-heading">Entries · ${esc(displayDate(ui.date))}</h2><span class="tiny muted">${dayLogs().length} entries</span></div>${logList()}<div class="section-title"><h2 class="section-heading">My food database</h2><button type="button" data-tab="library" data-open-library="foods" class="btn small ghost">Manage →</button></div><div class="card"><p class="subtitle">${state.foods.length} saved foods. A quick entry never appears in your food database.</p></div>`;}
// Optional exercise targets are independent of actual RIR logged on individual sets.
function validRir(value){return Number.isSafeInteger(value)&&value>=0;}
function rirTarget({rirMin,rirMax=rirMin}){
  return validRir(rirMin)&&validRir(rirMax)&&rirMin<=rirMax?{rirMin,rirMax}:null;
}
function rirLabel(entry){
  const target=rirTarget(entry);
  if(!target)return '';
  return target.rirMin===target.rirMax?`RIR ${target.rirMin}`:`RIR ${target.rirMin}–${target.rirMax}`;
}
function requiresRir(entry,set){return set.setType!=='warmup'&&Boolean(rirTarget(entry));}
function historyCard(w){const volume=w.exercises.reduce((a,e)=>a+completedExerciseSets(e).reduce((b,s)=>b+num(s.kg)*num(s.reps),0),0),completedCount=w.exercises.reduce((count,e)=>count+completedExerciseSets(e).length,0);return `<div class="card history-card"><details><summary><div class="value-pair"><div><strong>${esc(w.name||displayDate(w.date))}</strong><div class="tiny muted" style="margin-top:5px">${esc(displayDate(w.date))} · ${w.exercises.length} exercises · ${completedCount} completed sets · ${f(volume)} kg volume</div></div><span class="muted">⌄</span></div></summary><div class="history-detail">${w.exercises.map(e=>`<div style="margin-bottom:10px"><button type="button" class="exercise-link tiny" data-exercise-detail="${esc(e.exerciseId)}">${esc(e.name)}</button>${rirTarget(e)?` <span class="tiny muted">· Target ${rirLabel(e)}</span>`:''}<p>${e.sets.map(s=>`${historicalSetCompleted(s)?'✓':'○'} ${f(s.kg)} kg × ${f(s.reps)}${validRir(s.rir)?` (RIR ${s.rir})`:''}`).join(' · ')}</p></div>`).join('')}<button type="button" data-action="delete-workout" data-id="${esc(w.id)}" class="btn danger small">Delete workout</button></div></details></div>`;}
function archiveIcon(){
  return '<svg class="utility-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9m-9 4h4"/></svg>';
}
// Pre-archive snapshots have no flag. Leave those records untouched until archived.
function isArchived(template){return template.archived===true;}
function renderTemplateCard(template,lastUsed){
  const archived=isArchived(template);
  const exercises=Array.isArray(template.exercises)?template.exercises:[];
  const summary=exercises.length?exercises.map(entry=>`<div>
    <button type="button" class="exercise-link" data-exercise-detail="${esc(entry.exerciseId)}">${esc(entry.name)}</button>
    <span>${num(entry.sets)} × ${num(entry.repMin)}–${num(entry.repMax)} reps${rirTarget(entry)?` · ${rirLabel(entry)}`:''}</span>
  </div>`).join(''):'No exercises configured';
  const plan=`<div class="template-summary template-exercise-links">${summary}</div>`;
  const action=(name,label,style='ghost')=>`<button type="button" class="btn small ${style}" data-action="${name}-template" data-id="${esc(template.id)}">${label}</button>`;
  let info=`${exercises.length} exercise${exercises.length===1?'':'s'}`;
  if(archived){
    const sets=exercises.reduce((total,entry)=>total+num(entry.sets),0);
    info+=` · ${sets} planned set${sets===1?'':'s'}<br>${lastUsed?`Last used ${esc(chartDate(lastUsed))}`:'No recorded use'}`;
  }
  const actions=`<div class="template-actions">
    ${action('edit','Edit')}${action('duplicate','Duplicate')}
    ${archived?'':action('archive','Archive template')}${action('delete','Delete','danger')}
  </div>`;
  return `<article class="card template-card">
    <div class="template-card-head">
      <div><h3>${esc(template.name)}</h3><p>${info}</p></div>
      ${archived?action('restore','Restore','primary'):action('start','Start Workout','primary')}
    </div>
    ${archived
      ?`<details class="template-menu"><summary>View exercises</summary>${plan}</details>${actions}`
      :`${plan}<details class="template-menu"><summary>Template actions</summary>${actions}</details>`}
  </article>`;
}
function renderArchiveResults(){
  const query=ui.archiveSearch.trim().toLocaleLowerCase();
  const lastUsed=new Map();
  for(const workout of state.workouts){
    if(workout.status!=='completed'||!workout.templateId)continue;
    lastUsed.set(workout.templateId,Math.max(lastUsed.get(workout.templateId)||0,sessionTimestamp(workout)));
  }
  const matches=state.templates.filter(t=>isArchived(t)&&t.name.toLocaleLowerCase().includes(query));
  matches.sort((a,b)=>{
    let order=0;
    if(ui.archiveSort==='used')order=(lastUsed.get(b.id)||0)-(lastUsed.get(a.id)||0);
    if(ui.archiveSort==='archived')order=(Date.parse(b.archivedAt)||0)-(Date.parse(a.archivedAt)||0);
    return order||a.name.localeCompare(b.name,undefined,{sensitivity:'base',numeric:true});
  });
  if(!matches.length)return empty(archiveIcon(),'No matching templates','Try a different name or clear your search.',null,null);
  return `<div class="template-grid">${matches.map(t=>renderTemplateCard(t,lastUsed.get(t.id))).join('')}</div>`;
}
function renderTemplateArchive(){
  const count=state.templates.filter(isArchived).length;
  const header=`<header class="detail-header">
    <button type="button" class="detail-back" data-action="back-training" aria-label="Back to Training">‹</button>
    <div><h1>Template archive</h1><span>${count} archived template${count===1?'':'s'}</span></div>
  </header>`;
  if(!count)return header+empty(archiveIcon(),'No archived templates','In Training, open Template actions and choose Archive template. You can restore it here anytime.','back-training','Back to Training');
  return header+`<div class="archive-filters">
    <input type="search" id="archive-search" aria-label="Search by template name" placeholder="Search templates" value="${esc(ui.archiveSearch)}">
    <select id="archive-sort" aria-label="Sort templates by">
      <option value="archived">Archive date</option>
      <option value="used" ${ui.archiveSort==='used'?'selected':''}>Last used</option>
      <option value="name" ${ui.archiveSort==='name'?'selected':''}>Name A–Z</option>
    </select>
  </div><div id="archive-results">${renderArchiveResults()}</div>`;
}
function renderTraining(){
  const active=activeWorkout();
  const done=doneWorkouts();
  const templates=state.templates.filter(t=>!isArchived(t)).sort((a,b)=>a.name.localeCompare(b.name));
  let html=sectionTop('STRENGTH','Workout','Build reusable routines, train full-screen, and keep every completed session.');
  if(active){
    html+=`<div class="section-title"><h2 class="section-heading">Workout in progress</h2><span class="pill">LIVE SESSION</span></div><div class="card highlight"><div class="value-pair"><div><div class="strong">${esc(active.name||'Workout')}</div><div class="tiny muted" style="margin-top:5px">${active.exercises.length} exercises · autosaved</div></div>${button('resume-workout','Resume ↑','small primary')}</div>${active.exercises.length?`<div class="active-exercise-links">${active.exercises.map(entry=>`<button type="button" class="exercise-link" data-exercise-detail="${esc(entry.exerciseId)}">${esc(entry.name)}</button>`).join('')}</div>`:''}</div>`;
  }
  html+=`<div class="section-title"><h2 class="section-heading">Quick Start</h2></div><div class="card quick-start-card"><p class="subtitle">Start without a template and add exercises as you train.</p>${button('start-workout','Start Empty Workout','primary')}</div>`;
  html+=`<div class="section-title"><h2 class="section-heading">My Templates</h2>${button('create-template','＋ Create Template','small primary')}</div>`;
  html+=templates.length?`<div class="template-grid">${templates.map(t=>renderTemplateCard(t)).join('')}</div>`:
    state.templates.length?empty('▦','No active templates','Restore a template from the archive or create a new one.',null,null):
    empty('▦','No workout templates','Create your first reusable workout. No examples are added automatically.','create-template','Create template');
  html+=`<button type="button" class="archive-link" data-action="open-template-archive">
    ${archiveIcon()} Template archive <span class="pill">${state.templates.length-templates.length}</span><span class="utility-chevron" aria-hidden="true">›</span>
  </button>`;
  html+=`<div class="section-title"><h2 class="section-heading">Workout history</h2><span class="tiny muted">${done.length} sessions</span></div>`;
  html+=done.length?`<div class="stack">${done.map(historyCard).join('')}</div>`:empty('⌁','No completed workouts','Your workout history will show up here after your first session.',null,null);
  return html;
}
function renderExerciseDetail(){if(!ui.exerciseDetail){exerciseDetailView.hidden=true;document.body.classList.remove('detail-open');return;}const exercise=state.exercises.find(item=>item.id===ui.exerciseDetail);if(!exercise){closeExerciseDetails();return;}const all=strengthProgression(exercise.id),filtered=filterChartRange(all,ui.exerciseRange).map(point=>({...point,value:point.estimate})),latest=all[all.length-1],record=all.length?Math.max(...all.map(point=>point.estimate)):null;exerciseDetailView.innerHTML=`<header class="detail-header"><button type="button" class="detail-back" data-action="close-exercise-detail" aria-label="Back">‹</button><div><strong>${esc(exercise.name)}</strong><span>${esc(exerciseCategory(exercise))}</span></div><span></span></header><div class="detail-scroll"><div class="eyebrow">EXERCISE PROGRESSION</div><h1 class="title">${esc(exercise.name)}</h1><div class="detail-stat-grid"><div class="detail-stat"><span>Current estimated 1RM</span><strong>${latest?`${f(latest.estimate)} kg`:'—'}</strong></div><div class="detail-stat"><span>All-time estimated 1RM PR</span><strong>${record?`${f(record)} kg`:'—'}</strong></div><div class="detail-stat"><span>Last performed</span><strong>${latest?esc(chartDate(latest.timestamp,true)):'—'}</strong></div><div class="detail-stat"><span>Completed sessions</span><strong>${all.length}</strong></div></div><section class="card chart-card"><div class="chart-heading"><div><h2>Strength progression</h2><p>Best eligible estimated 1RM from each completed session.</p></div></div>${chartRangeButtons('exercise',ui.exerciseRange)}${lineChart(filtered,'exercise','estimated 1RM',all.length?'No strength data in this time range.':'No strength progression data yet. Complete a workout to see your progress.')}</section></div>`;exerciseDetailView.hidden=false;document.body.classList.add('detail-open');}
function openExerciseDetails(id){if(!state.exercises.some(exercise=>exercise.id===id))return;captureWorkoutScroll();ui.exerciseDetail=id;renderExerciseDetail();}
function closeExerciseDetails(){ui.exerciseDetail=null;exerciseDetailView.hidden=true;exerciseDetailView.innerHTML='';document.body.classList.remove('detail-open');}
function renderBodyWeightSection(){const all=bodyWeightPoints(),filtered=filterChartRange(all,ui.bodyWeightRange),stats=bodyWeightStats(filtered),history=all.slice().reverse();return `<div class="section-title"><h2 class="section-heading">Body Weight</h2><span class="tiny muted">${all.length} measurements</span></div><div class="card stack body-weight-section"><form id="body-weight-form" class="form-grid"><div class="field"><label for="body-weight-kg">Weight (kg)</label><input id="body-weight-kg" name="bodyWeightKg" type="number" min="20" max="500" step="0.1" inputmode="decimal" required></div><div class="field"><label for="body-weight-date">Measurement date</label><input id="body-weight-date" name="bodyWeightDate" type="date" value="${today()}" required></div><div class="field wide"><button type="submit" class="btn primary">Save measurement</button></div></form><div class="body-stat-grid">${stats?`<div><span>Current weight</span><strong>${f(stats.latest)} kg</strong></div><div><span>Change</span><strong>${stats.change===null?'Need 2 measurements':`${stats.change>0?'+':''}${f(stats.change)} kg`}</strong></div><div><span>Lowest</span><strong>${f(stats.lowest)} kg</strong></div><div><span>Highest</span><strong>${f(stats.highest)} kg</strong></div>`:`<div class="wide-stat"><span>Current weight</span><strong>No measurements in this period</strong></div>`}</div>${chartRangeButtons('body',ui.bodyWeightRange)}${lineChart(filtered,'body','body weight','No body weight measurements in this time range.')}<div class="body-weight-history"><h3>Weight history</h3>${history.length?history.map(entry=>`<div class="body-weight-row"><div><strong>${f(entry.kg)} kg</strong><span>${esc(displayDate(entry.date))}</span></div><div><button type="button" class="icon-btn" data-action="edit-body-weight" data-id="${esc(entry.id)}" aria-label="Edit ${f(entry.kg)} kg measurement">${editIcon()}</button><button type="button" class="icon-btn" data-action="delete-body-weight" data-id="${esc(entry.id)}" aria-label="Delete ${f(entry.kg)} kg measurement">×</button></div></div>`).join(''):'<p class="subtitle">Record your first measurement to begin the chart.</p>'}</div></div>`;}
function renderAdaptiveCalorieSection(){const analysis=adaptiveCalorieAnalysis(),trend=analysis.weight.available?`${signed(analysis.actual)} kg/week`:'Not enough weight data yet',period=analysis.analysisStart?`${displayDate(analysis.analysisStart)} – ${displayDate(analysis.analysisEnd)}`:'Waiting for a reliable 14-day weight span',average=Number.isFinite(analysis.average)?`${Math.round(analysis.average)} kcal/day`:'Not enough complete nutrition days',maintenance=Number.isFinite(analysis.maintenance)?`${Math.round(analysis.maintenance/10)*10} kcal/day`:'—',suggested=analysis.available?`${analysis.suggested} kcal/day`:'Not available yet',hint=analysis.available?(analysis.suggested>=num(state.settings.calorieGoal)?'Current goal → suggestion':'Suggestion is below your current goal'):(analysis.reasons[0]||'More data is needed.');return `<div class="section-title"><h2 class="section-heading">Adaptive Calorie Goal</h2><span class="pill">${esc(analysis.available?analysis.confidence:'Collecting data')}</span></div><section class="card stack adaptive-calorie-card"><form id="adaptive-calorie-form" class="adaptive-target-form"><div class="field"><label for="weekly-weight-target">Target weight change (kg/week)</label><input id="weekly-weight-target" name="weeklyWeightTarget" type="number" min="-1" max="1" step="0.05" inputmode="decimal" value="${esc(Number(analysis.target).toFixed(2))}" required><div class="help">Use a positive value to gain, 0 to maintain, or a negative value to lose.</div></div><button type="submit" class="btn">Save target</button></form><div class="adaptive-featured"><span>Suggested daily calorie goal</span><strong>${esc(suggested)}</strong><small>${esc(hint)}</small></div><div class="adaptive-metrics"><div><span>Target trend</span><strong>${signed(analysis.target)} kg/week</strong></div><div><span>Actual robust trend</span><strong>${esc(trend)}</strong></div><div><span>Target difference</span><strong>${analysis.weight.available?`${signed(analysis.difference)} kg/week`:'—'}</strong></div><div><span>Average tracked intake</span><strong>${esc(average)}</strong></div><div><span>Estimated maintenance</span><strong>${esc(maintenance)}</strong></div><div><span>Data quality</span><strong>${esc(analysis.available?analysis.confidence:'Insufficient')}</strong></div></div><div class="adaptive-data-quality"><div><span>Weigh-ins analyzed</span><strong>${analysis.weighIns}</strong></div><div><span>Complete calorie days used</span><strong>${analysis.calorieDays}</strong></div><div><span>Positive-calorie candidates</span><strong>${analysis.candidateCalorieDays}</strong></div><div><span>Analysis period</span><strong>${esc(period)}</strong></div></div>${analysis.reasons.length?`<div class="adaptive-messages error">${analysis.reasons.map(reason=>`<p>${esc(reason)}</p>`).join('')}</div>`:''}${analysis.warnings.length?`<div class="adaptive-messages warning">${analysis.warnings.map(warning=>`<p>${esc(warning)}</p>`).join('')}</div>`:''}<button type="button" class="btn primary adaptive-apply" data-action="use-suggested-calories" ${analysis.available?'':'disabled'}>Use Suggested Calorie Goal</button><p class="adaptive-explanation">Trackbase uses the median of pairwise weight slopes from approximately the latest 28 days, then compares that trend with explicitly confirmed complete nutrition days. Maintenance = average intake − (actual kg/week × 7,700 ÷ 7). The suggestion adjusts maintenance for your target and rounds to the nearest 10 kcal. This is a rough trend estimate, not a medical measurement; water, glycogen, sodium and incomplete logging can affect it.</p></section>`;}
function gearIcon(){return `<svg class="utility-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 9 19.37a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.63 15 1.7 1.7 0 0 0 3.08 14H3v-4h.08A1.7 1.7 0 0 0 4.63 9a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.63a1.7 1.7 0 0 0 1-1.55V3h4v.08A1.7 1.7 0 0 0 15 4.63a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.37 9a1.7 1.7 0 0 0 1.55 1H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z"></path></svg>`;}
function renderAppSettingsLink(){return `<div class="section-title"><h2 class="section-heading">Trackbase app</h2></div><button type="button" class="app-settings-link" data-action="open-app-settings"><span class="utility-icon">${gearIcon()}</span><span class="utility-copy"><strong>App Settings</strong><small>Backups, storage, privacy, and local app data</small></span><span class="utility-chevron" aria-hidden="true">›</span></button>`;}
function renderSettingsWithBodyWeight(){return renderSettings()+renderAdaptiveCalorieSection()+renderBodyWeightSection()+renderAppSettingsLink();}
function renderRecommendation(entry){
  const rec=weightRecommendation(entry);
  if(!rec.available){
    const history=rec.sessions.length?`<details><summary>Why no recommendation?</summary><p>Recent eligible session estimates: ${rec.sessions.map(session=>`${esc(displayDate(session.date))}: ${f(session.estimate)} kg e1RM`).join(' · ')}</p></details>`:'';
    return `<div class="workout-recommendation"><div class="recommendation-label">Suggested weight</div><strong>${esc(rec.message)}</strong>${history}</div>`;
  }
  const recent=rec.sessions.map(session=>`<div><strong>${esc(displayDate(session.date))}</strong>: ${session.sets.map(set=>`${f(set.kg)} kg × ${set.reps} = ${f(set.estimate)} kg e1RM`).join(' · ')}<br>Session estimate: ${f(session.estimate)} kg</div>`).join('');
  const factor=Number(entry.plannedSets)>1?`${f(rec.factor*100)}% multi-set factor`:'single-set factor 100%';
  return `<div class="workout-recommendation"><div class="recommendation-label">Suggested weight</div><div class="recommendation-weight">${f(rec.suggested)} kg</div><p>Estimated 1RM: ${f(rec.estimated)} kg · Based on recent workouts.</p><details><summary>How this was calculated</summary><div class="recommendation-detail">${recent}<div>Target: ${entry.repMin}–${entry.repMax} reps (midpoint ${f(rec.targetReps)}) · ${factor} · rounded down to ${f(rec.increment)} kg.</div></div></details></div>`;
}
function renderWorkoutSet(entry,set,index,prior,withRir){
  const complete=set.completed===true;
  const ids=`data-ex-id="${esc(entry.id)}" data-set-id="${esc(set.id)}"`;
  const rirInput=requiresRir(entry,set)?`<input type="number" aria-label="Set ${index+1} actual RIR" min="0" step="1" inputmode="numeric" required data-field="set-rir" ${ids} value="${validRir(set.rir)?set.rir:''}">`:'';
  return `<div class="workout-set-grid workout-set-row ${complete?'completed':''}">
    <span class="set-index">${index+1}</span>
    <span class="previous-set${prior?'':' no-previous'}">${prior?`${f(prior.kg)} × ${f(prior.reps)}`:'—'}</span>
    <input type="number" aria-label="Set ${index+1} weight in kilograms" min="0" max="2000" step="0.25" inputmode="decimal" data-field="set-kg" ${ids} value="${esc(set.kg)}">
    <input type="number" aria-label="Set ${index+1} repetitions" min="1" max="1000" step="1" inputmode="numeric" data-field="set-reps" ${ids} value="${esc(set.reps)}">
    ${withRir?rirInput||'<span></span>':''}
    <button type="button" class="set-complete" aria-label="${complete?'Mark set incomplete':'Mark set completed'}" aria-pressed="${complete}" data-action="toggle-set" ${ids}>✓</button>
    <button type="button" class="set-remove" aria-label="Remove set ${index+1}" data-action="remove-set" ${ids}>×</button>
    ${rirInput?'<span class="rir-error" role="alert" hidden>Enter RIR as a whole number of 0 or more.</span>':''}
  </div>`;
}
function renderFullscreenExercise(entry){
  const definition=state.exercises.find(exercise=>exercise.id===entry.exerciseId),previous=previousExerciseEntry(entry.exerciseId);
  const previousSets=previous?completedExerciseSets(previous.entry):[],fragment=entry.replacementFragment===true;
  const target=rirLabel(entry);
  const actions=`<div class="workout-exercise-actions">${fragment?'':`<button type="button" class="workout-replace-exercise" data-action="replace-workout-exercise" data-id="${esc(entry.id)}">Replace exercise</button>`}<button type="button" class="icon-btn" aria-label="Remove ${esc(entry.name)}" data-action="remove-workout-exercise" data-id="${esc(entry.id)}">×</button></div>`;
  return `<article class="workout-exercise ${fragment?'replacement-fragment':''} ${target?'with-rir':''}">
    <div class="workout-exercise-head"><div>
      <button type="button" class="workout-exercise-name exercise-link" data-exercise-detail="${esc(entry.exerciseId)}">${esc(entry.name)}</button>
      <div class="workout-exercise-meta">${definition?esc(exerciseCategory(definition)):'Archived exercise'} · ${esc(equipmentLabel(entry))}</div>
      ${fragment?`<div class="replacement-fragment-label">Performed before replacement · kept with ${esc(entry.name)}</div>`:''}
      ${Number.isInteger(Number(entry.repMin))&&Number.isInteger(Number(entry.repMax))?`<div class="workout-target">Target: ${entry.plannedSets||entry.sets.length} × ${entry.repMin}–${entry.repMax} reps${target?` · <span>${target}</span>`:''}</div>`:''}
    </div>${actions}</div>
    ${fragment?'':renderRecommendation(entry)}
    <div class="workout-set-grid workout-set-head"><span>Set</span><span class="previous-heading">Previous</span><span>kg</span><span>Reps</span>${target?'<span>RIR</span>':''}<span>Done</span><span></span></div>
    ${entry.sets.map((set,index)=>renderWorkoutSet(entry,set,index,previousSets[index],Boolean(target))).join('')}
    ${fragment?'':`<button type="button" class="workout-add-set" data-action="add-set" data-id="${esc(entry.id)}">＋ Add set</button>`}
  </article>`;
}
function renderFullWorkout(workout){return `<header class="workout-view-header"><button type="button" class="workout-header-button" data-action="minimize-workout" aria-label="Minimize workout">⌄</button><div class="workout-header-name">${esc(workout.name||'Workout')}</div><button type="button" class="workout-finish" data-action="finish-workout">Finish</button></header><div class="workout-scroll"><section class="workout-title-block"><div class="eyebrow">ACTIVE WORKOUT</div><h1>${esc(workout.name||'Workout')}</h1><p>Changes autosave on this device.</p></section>${workout.exercises.length?workout.exercises.map(renderFullscreenExercise).join(''):empty('⌁','No exercises yet','Add an exercise from your categorized library.','pick-workout-exercise','Add exercise')}<div class="workout-footer-actions">${button('pick-workout-exercise','＋ Add exercise','primary')}${button('discard-workout','Discard workout','danger')}</div></div>`;}
function captureWorkoutScroll(){const scroll=workoutView.querySelector('.workout-scroll');if(scroll)ui.workoutScroll=scroll.scrollTop;}
function markWorkoutHistory(){if(!history.state?.trackbaseWorkout)history.pushState({...history.state,trackbaseWorkout:true},'');}
function clearWorkoutHistoryMarker(){if(history.state?.trackbaseWorkout){const next={...history.state};delete next.trackbaseWorkout;history.replaceState(next,'');}}
function markAppSettingsHistory(){if(!history.state?.trackbaseAppSettings)history.pushState({...history.state,trackbaseAppSettings:true},'');}
function clearAppSettingsHistoryMarker(){if(history.state?.trackbaseAppSettings){const next={...history.state};delete next.trackbaseAppSettings;history.replaceState(next,'');}}
function renderWorkoutChrome(){const workout=activeWorkout(),shell=document.querySelector('.app-shell');if(!workout){workoutView.hidden=true;minimizedWorkout.hidden=true;document.body.classList.remove('workout-open');shell.classList.remove('has-minimized-workout');shell.inert=false;shell.removeAttribute('aria-hidden');return;}workout.name=String(workout.name||'Workout');if(ui.workoutExpanded){workoutView.innerHTML=renderFullWorkout(workout);workoutView.hidden=false;minimizedWorkout.hidden=true;document.body.classList.add('workout-open');shell.classList.remove('has-minimized-workout');shell.inert=true;shell.setAttribute('aria-hidden','true');requestAnimationFrame(()=>{const scroll=workoutView.querySelector('.workout-scroll');if(scroll)scroll.scrollTop=ui.workoutScroll;});}else{workoutView.hidden=true;minimizedWorkout.innerHTML=`<span class="minimized-name">${esc(workout.name)}</span><span class="minimized-resume">Tap to resume</span><span class="minimized-arrow" aria-hidden="true">⌃</span>`;minimizedWorkout.hidden=false;document.body.classList.remove('workout-open');shell.classList.add('has-minimized-workout');shell.inert=false;shell.removeAttribute('aria-hidden');}}
function normalizeActiveWorkout(){const workout=activeWorkout();if(!workout)return false;let changed=false;if(!String(workout.name||'').trim()){workout.name='Workout';changed=true;}if(!Number.isFinite(Date.parse(workout.startedAt))){workout.startedAt=new Date().toISOString();changed=true;}for(const entry of workout.exercises){for(const set of entry.sets){if(typeof set.completed!=='boolean'){set.completed=false;changed=true;}}}return changed;}
function renderFoodLibrary(){return state.foods.length?`<div class="card">${state.foods.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(x=>`<div class="list-item"><div class="item-badge">◉</div><div class="item-main"><h3>${esc(x.name)}</h3><p>${esc(foodSummary(x))}</p></div><button type="button" class="icon-btn" aria-label="Edit food" data-action="edit-food" data-id="${esc(x.id)}">${editIcon()}</button><button type="button" class="icon-btn" aria-label="Delete food" data-action="delete-food" data-id="${esc(x.id)}">×</button></div>`).join('')}</div>`:empty('◉','Your foods, your database','Add a food once to log any quantity in the future.','new-food','Add first food');}
function renderExerciseLibrary(){const visible=state.exercises.filter(ex=>ui.exerciseCategory==='all'||ex.category===ui.exerciseCategory).slice().sort((a,b)=>a.name.localeCompare(b.name));const filter=`<div class="category-filter"><label for="exercise-category-filter">Muscle group</label><select id="exercise-category-filter">${categoryOptions(ui.exerciseCategory)}</select></div>`;if(!state.exercises.length)return filter+empty('⌁','No exercises saved','Add movements and classify each by its primary muscle group.','new-exercise','Add first exercise');if(!visible.length)return filter+empty('⌁','No exercises in this category','Choose another muscle group or add an exercise.',null,null);return filter+`<div class="compact-exercise-list">${visible.map(exercise=>{const pr=exercisePR(exercise.id),summary=pr.estimated?`${exerciseCategory(exercise)} · e1RM ${f(pr.estimated)} kg`:exerciseCategory(exercise);return `<article class="card compact-exercise-card"><details><summary><span class="compact-exercise-badge">${exerciseIcon()}</span><span class="compact-exercise-main"><button type="button" class="exercise-link" data-exercise-detail="${esc(exercise.id)}">${esc(exercise.name)}</button><small>${esc(summary)}</small></span><span class="compact-exercise-actions"><button type="button" class="icon-btn" aria-label="Edit ${esc(exercise.name)}" data-action="edit-exercise" data-id="${esc(exercise.id)}">${editIcon()}</button><button type="button" class="icon-btn" aria-label="Delete ${esc(exercise.name)}" data-action="delete-exercise" data-id="${esc(exercise.id)}">×</button></span><span class="compact-exercise-chevron" aria-hidden="true">⌄</span></summary><div class="compact-exercise-stats"><div><span>Heaviest recorded weight</span><strong>${pr.has?`${f(pr.heaviest)} kg`:'—'}</strong></div><div><span>Best estimated 1RM</span><strong>${pr.estimated?`${f(pr.estimated)} kg`:'—'}</strong></div></div></details></article>`;}).join('')}</div>`;}
function renderLibrary(){const foods=ui.library==='foods';return sectionTop('YOUR DATABASE','My library','Only the foods and exercises you enter will appear here.')+`<div class="segmented"><button type="button" class="${foods?'active':''}" data-library="foods">Foods (${state.foods.length})</button><button type="button" class="${!foods?'active':''}" data-library="exercises">Exercises (${state.exercises.length})</button></div><div class="section-title"><h2 class="section-heading">${foods?'Saved foods':'Saved exercises'}</h2>${button(foods?'new-food':'new-exercise',foods?'＋ New food':'＋ New exercise','small primary')}</div>`+(foods?renderFoodLibrary():renderExerciseLibrary());}
function renderSettings(){return sectionTop('YOUR FITNESS','Personal','Manage your goals, bodyweight progress, and personal training preferences.')+`<form id="settings-form" class="stack"><div class="section-title"><h2 class="section-heading">Daily nutrition goals</h2></div><div class="card"><div class="form-grid"><div class="field"><label for="goal-cal">Calories (kcal)</label><input id="goal-cal" name="goalCal" type="number" step="1" min="1" max="20000" value="${esc(state.settings.calorieGoal)}" required></div><div class="field"><label for="goal-protein">Protein (g)</label><input id="goal-protein" name="goalProtein" type="number" step="1" min="1" max="1000" value="${esc(state.settings.proteinGoal)}" required></div></div></div><div class="section-title"><h2 class="section-heading">Weight recommendations</h2></div><div class="card stack"><div class="form-grid"><div class="field"><label for="barbell-increment">Barbell increment (kg)</label><input id="barbell-increment" name="barbellIncrement" type="number" step="0.25" min="0.25" max="100" value="${esc(state.settings.barbellIncrement)}" required></div><div class="field"><label for="other-increment">Dumbbell / machine increment (kg)</label><input id="other-increment" name="otherIncrement" type="number" step="0.25" min="0.25" max="100" value="${esc(state.settings.otherIncrement)}" required></div><div class="field wide"><label for="multi-set-factor">Multiple-set factor</label><input id="multi-set-factor" name="multiSetFactor" type="number" step="0.01" min="0.50" max="1" value="${esc(state.settings.multiSetFactor)}" required><div class="help">Default 0.95. Applied before rounding when a template plans more than one working set.</div></div></div><button type="submit" class="btn primary">Save personal settings</button></div></form>`;}
function renderAppSettings(){return sectionTop('APP & DATA','App Settings','Manage local backups, browser storage, privacy, and app data.')+`<button type="button" class="app-settings-back" data-action="back-personal" aria-label="Back to Personal"><span aria-hidden="true">‹</span> Back to Personal</button><div class="section-title"><h2 class="section-heading">Backup & restore</h2></div><div class="card stack"><div class="strong">Export a backup</div><p class="subtitle">Download all foods, logs, exercises, templates, workouts, body weights, nutrition completeness, and settings as one JSON file.</p>${button('export','↓ Download backup','primary')}<div class="divider"></div><div class="strong">Import a backup</div><p class="subtitle">Restore an earlier trackbase backup. Importing replaces the data currently on this device.</p><input type="file" id="import-file" accept="application/json,.json" aria-label="Select trackbase backup JSON">${button('import','↑ Restore selected backup','')}</div><div class="section-title"><h2 class="section-heading">Storage & privacy</h2></div><div class="card stack"><div class="strong">Storage information</div><p class="subtitle">Your entries are stored only in this browser's IndexedDB database. No account, analytics, server upload, or pre-loaded food database.</p>${button('keep-storage','Request persistent storage','small ghost')}</div><div class="note">Important: clearing browser/app data, changing website address, or uninstalling the app can remove your records. Export backups regularly. Using the site on a second device does not sync it automatically.</div><div class="section-title danger-title"><h2 class="section-heading">Danger zone</h2></div><div class="card app-danger-zone"><div><strong>Delete all local app data</strong><p class="subtitle">Permanently remove this device's Trackbase data. This remains protected by two confirmations.</p></div>${button('reset','Delete all local app data','danger')}</div>`;}
function render(){if(ui.workoutExpanded)captureWorkoutScroll();let html;switch(ui.tab){case 'food':html=renderFood();break;case 'training':html=renderTraining();break;case 'template-archive':html=renderTemplateArchive();break;case 'library':html=renderLibrary();break;case 'personal':case 'settings':html=renderSettingsWithBodyWeight();break;case 'app-settings':html=renderAppSettings();break;default:html=renderHome();}document.body.classList.toggle('archive-open',ui.tab==='template-archive');main.innerHTML=html;document.querySelectorAll('[data-tab]').forEach(b=>{if(b.classList.contains('nav-item')){const selected=b.dataset.tab===ui.tab;b.classList.toggle('selected',selected);b.setAttribute('aria-current',selected?'page':'false');}});renderWorkoutChrome();if(ui.exerciseDetail)renderExerciseDetail();}
function showDialog(title,formHtml,onSubmit,submitLabel='Save'){closeSelectionPicker();submitDialog=onSubmit;dialogContent.innerHTML=`<div class="dialog-head"><h2 class="dialog-title">${esc(title)}</h2><button type="button" class="dialog-close" aria-label="Close" data-action="close-dialog">×</button></div><form id="entry-form">${formHtml}<p id="dialog-error" class="tiny" style="color:var(--danger);margin:0" role="alert"></p><div class="button-row"><button class="btn ghost" type="button" data-action="close-dialog">Cancel</button><button class="btn primary" type="submit">${esc(submitLabel)}</button></div></form>`;dialog.showModal();}
function input(label,name,value='',opts=''){return `<div class="field"><label for="m-${name}">${esc(label)}</label><input id="m-${name}" name="${esc(name)}" value="${esc(value)}" ${opts} required></div>`;}
function foodSummary(food){const unit=foodUnit(food);const base=`Per 100 ${unit}: ${f(food.calPer100)} kcal · ${f(food.proteinPer100)} g protein`;return foodMode(food)==='portion'?`${base} · ${food.portionName||'Portion'}: ${f(food.portionSize)} ${unit}`:`${base} · By weight`;}
function pickerTriggerContent(item,placeholder='Choose an item'){return `<span class="picker-trigger-copy"><strong>${esc(item?.name||placeholder)}</strong>${item?.secondary?`<small>${esc(item.secondary)}</small>`:''}</span><span class="picker-trigger-arrow" aria-hidden="true">⌄</span>`;}
function foodPickerItems(){return state.foods.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(food=>({id:food.id,name:food.name,secondary:foodSummary(food)}));}
function exercisePickerItems(exercises){return exercises.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(exercise=>({id:exercise.id,name:exercise.name,secondary:`${exerciseCategory(exercise)} · ${equipmentLabel(exercise)}`}));}
function filterPickerItems(items,query=''){const normalized=String(query).trim().toLocaleLowerCase();return items.filter(item=>!normalized||`${item.name} ${item.secondary}`.toLocaleLowerCase().includes(normalized));}
function renderPickerOptions(){if(!pickerState)return;const query=pickerSheet.querySelector('#picker-search')?.value||'',visible=filterPickerItems(pickerState.items,query),list=pickerSheet.querySelector('#picker-list'),meta=pickerSheet.querySelector('#picker-results-meta');if(meta)meta.textContent=`${visible.length} result${visible.length===1?'':'s'}`;if(list)list.innerHTML=visible.length?visible.map(item=>`<button type="button" class="picker-option" role="option" aria-selected="${item.id===pickerState.selectedId}" data-picker-id="${esc(item.id)}"><span class="picker-option-copy"><strong>${esc(item.name)}</strong><small>${esc(item.secondary)}</small></span><span class="picker-check" aria-hidden="true">${item.id===pickerState.selectedId?'✓':''}</span></button>`).join(''):`<div class="picker-empty">No matching items. Try another search.</div>`;}
function openSelectionPicker({title,items,selectedId,onSelect,trigger}){if(!items.length){toast('No items are available');return;}pickerState={title,items,selectedId,onSelect,returnFocus:trigger||document.activeElement};pickerSheet.innerHTML=`<div class="picker-panel"><div class="picker-handle" aria-hidden="true"></div><div class="picker-head"><h2 id="picker-title">${esc(title)}</h2><button type="button" class="picker-close" data-picker-close aria-label="Close selection list">×</button></div><div class="picker-search-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg><input id="picker-search" class="picker-search" type="search" autocomplete="off" placeholder="Search" aria-label="Search ${esc(title.toLocaleLowerCase())}"></div><div id="picker-results-meta" class="picker-results-meta" aria-live="polite"></div><div id="picker-list" class="picker-list" role="listbox" aria-label="${esc(title)}"></div></div>`;dialog.inert=true;document.body.classList.add('picker-open');pickerSheet.showModal();renderPickerOptions();requestAnimationFrame(()=>pickerSheet.querySelector('#picker-search')?.focus());}
function closeSelectionPicker(){if(!pickerState)return;const returnFocus=pickerState.returnFocus;pickerState=null;if(pickerSheet.open)pickerSheet.close();pickerSheet.innerHTML='';dialog.inert=false;document.body.classList.remove('picker-open');if(returnFocus?.isConnected)requestAnimationFrame(()=>returnFocus.focus());}
function choosePickerItem(id){if(!pickerState)return;const item=pickerState.items.find(option=>option.id===id);if(!item)return;const choose=pickerState.onSelect;closeSelectionPicker();choose(item);}
function syncFoodEditor(){const mode=dialog.querySelector('#m-tracking'),unit=dialog.querySelector('#m-unit'),portionFields=dialog.querySelector('#portion-fields'),portionName=dialog.querySelector('#m-portionName'),portionSize=dialog.querySelector('#m-portionSize');if(!mode||!unit||!portionFields)return;const portion=mode.value==='portion';portionFields.hidden=!portion;portionName.required=portion;portionSize.required=portion;dialog.querySelector('#m-cal-label').textContent=`Calories per 100 ${unit.value}`;dialog.querySelector('#m-protein-label').textContent=`Protein per 100 ${unit.value}`;dialog.querySelector('#m-portion-size-label').textContent=`Portion size (${unit.value})`;}
function editFood(id=null){const item=state.foods.find(x=>x.id===id),mode=foodMode(item),unit=foodUnit(item);showDialog(item?'Edit food':'Add food to database',`<div class="form-grid"><div class="field wide"><label for="m-name">Food name</label><input id="m-name" name="name" maxlength="100" placeholder="e.g. Greek yogurt" value="${esc(item?.name||'')}" required></div><div class="field"><label for="m-tracking">Tracking method</label><select id="m-tracking" name="trackingMode"><option value="weight" ${mode==='weight'?'selected':''}>By weight</option><option value="portion" ${mode==='portion'?'selected':''}>By portion</option></select></div><div class="field"><label for="m-unit">Measurement</label><select id="m-unit" name="unit"><option value="g" ${unit==='g'?'selected':''}>Grams (g)</option><option value="ml" ${unit==='ml'?'selected':''}>Milliliters (ml)</option></select></div><div class="field"><label id="m-cal-label" for="m-cal">Calories per 100 ${unit}</label><input id="m-cal" name="cal" value="${esc(item?.calPer100??'')}" type="number" min="0" max="9999" step="0.01" inputmode="decimal" required></div><div class="field"><label id="m-protein-label" for="m-protein">Protein per 100 ${unit}</label><input id="m-protein" name="protein" value="${esc(item?.proteinPer100??'')}" type="number" min="0" max="100" step="0.01" inputmode="decimal" required></div><div id="portion-fields" class="form-grid field wide" ${mode==='portion'?'':'hidden'}><div class="field"><label for="m-portionName">Portion name</label><input id="m-portionName" name="portionName" maxlength="40" placeholder="e.g. shake, bar, scoop" value="${esc(item?.portionName??'')}"></div><div class="field"><label id="m-portion-size-label" for="m-portionSize">Portion size (${unit})</label><input id="m-portionSize" name="portionSize" value="${esc(item?.portionSize??'')}" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></div></div></div><p class="help">Nutrition is calculated per 100 units of the selected measurement. Grams and milliliters are never converted into each other.</p>`,async fd=>{const name=String(fd.get('name')).trim(),trackingMode=fd.get('trackingMode')==='portion'?'portion':'weight',selectedUnit=fd.get('unit')==='ml'?'ml':'g',portionName=String(fd.get('portionName')).trim(),portionSize=Number(fd.get('portionSize'));if(!name)throw new Error('Please enter a food name.');if(trackingMode==='portion'&&!portionName)throw new Error('Please enter a portion name.');if(trackingMode==='portion'&&(!Number.isFinite(portionSize)||portionSize<=0))throw new Error('Please enter a valid portion size.');const values={name,calPer100:Number(fd.get('cal')),proteinPer100:Number(fd.get('protein')),trackingMode,unit:selectedUnit,portionName:trackingMode==='portion'?portionName:null,portionSize:trackingMode==='portion'?portionSize:null};if(item)Object.assign(item,values);else state.foods.push({id:uid(),...values});await persist();});syncFoodEditor();}
function quickFood(id=null){const item=id?state.foodLogs.find(x=>x.id===id&&x.quick):null;if(id&&!item){toast('Quick entry not found');return;}const entryDate=item?.date??ui.date;showDialog(item?'Edit quick entry':'Quick food entry',`<p class="help">Records only for ${esc(displayDate(entryDate))}; it will not be added to your food database.</p><div class="form-grid"><div class="field wide"><label for="m-name">Food name (optional)</label><input id="m-name" name="name" maxlength="100" placeholder="e.g. Restaurant lunch" value="${esc(item?.name??'')}"></div>${input('Calories per 100 g','cal',item?.calPer100??'','type="number" min="0" max="9999" step="0.01" inputmode="decimal"')}${input('Protein per 100 g','protein',item?.proteinPer100??'','type="number" min="0" max="100" step="0.01" inputmode="decimal"')}${input('How many grams eaten?','grams',item?.grams??'','type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"')}</div>`,async fd=>{const values={name:String(fd.get('name')).trim()||'Quick entry',calPer100:Number(fd.get('cal')),proteinPer100:Number(fd.get('protein')),grams:Number(fd.get('grams')),quick:true};if(item)Object.assign(item,values);else state.foodLogs.push({id:uid(),...values,date:ui.date,createdAt:new Date().toISOString()});await persist();},item?'Save changes':'Save');}
function updateFoodLogPreview(){const select=dialog.querySelector('#m-food'),quantity=dialog.querySelector('#m-quantity'),preview=dialog.querySelector('#food-log-preview');if(!select||!quantity||!preview)return;const food=state.foods.find(x=>x.id===select.value),count=Number(quantity.value);if(!food||!Number.isFinite(count)||count<=0){preview.textContent='Enter a quantity to see calories and protein.';return;}const portion=foodMode(food)==='portion',amount=portion?num(food.portionSize)*count:count,cal=num(food.calPer100)*amount/100,protein=num(food.proteinPer100)*amount/100,quantityText=portion?`${f(count)} ${portionWord(food.portionName,count)} (${f(food.portionSize)} ${foodUnit(food)} each)`:`${f(count)} ${foodUnit(food)}`;preview.textContent=`${quantityText} · ${f(cal)} kcal · ${f(protein)} g protein`;}
function syncFoodLogForm(reset=false){const select=dialog.querySelector('#m-food'),trigger=dialog.querySelector('#m-food-picker'),quantity=dialog.querySelector('#m-quantity'),label=dialog.querySelector('#m-quantity-label'),help=dialog.querySelector('#food-quantity-help');if(!select||!trigger||!quantity||!label||!help)return;const food=state.foods.find(x=>x.id===select.value);if(!food)return;trigger.innerHTML=pickerTriggerContent({name:food.name,secondary:foodSummary(food)});const portion=foodMode(food)==='portion';if(reset||quantity.dataset.foodId!==food.id)quantity.value=portion?'1':'';quantity.dataset.foodId=food.id;label.textContent=portion?'Number of portions':foodUnit(food)==='ml'?'Milliliters consumed':'Grams eaten';quantity.placeholder=portion?'e.g. 1.5':foodUnit(food)==='ml'?'e.g. 500':'e.g. 180';help.textContent=portion?`One ${food.portionName||'portion'} is ${f(food.portionSize)} ${foodUnit(food)}.`:`Enter the amount consumed in ${foodUnit(food)}.`;updateFoodLogPreview();}
function logFood(){if(!state.foods.length){toast('Add a food to your library first');ui.tab='library';ui.library='foods';render();editFood();return;}const foods=foodPickerItems(),first=foods[0];showDialog('Log a saved food',`<p class="help">Log what you consumed on ${esc(displayDate(ui.date))}.</p><div class="form-grid"><div class="field wide"><label for="m-food-picker">Choose a food</label><input type="hidden" name="food" id="m-food" value="${esc(first.id)}"><button type="button" id="m-food-picker" class="picker-trigger" data-action="pick-food" aria-haspopup="dialog">${pickerTriggerContent(first)}</button></div><div class="field wide"><label id="m-quantity-label" for="m-quantity">Quantity</label><input id="m-quantity" type="number" name="quantity" min="0.01" max="100000" step="0.01" inputmode="decimal" required><div id="food-quantity-help" class="help"></div></div></div><div id="food-log-preview" class="tip" aria-live="polite">Enter a quantity to see calories and protein.</div>`,async fd=>{const food=state.foods.find(x=>x.id===fd.get('food')),quantity=Number(fd.get('quantity'));if(!food)throw new Error('Select a saved food.');if(!Number.isFinite(quantity)||quantity<=0)throw new Error('Enter a valid quantity.');const portion=foodMode(food)==='portion',unit=foodUnit(food),amount=portion?num(food.portionSize)*quantity:quantity,quantityData=portion?{amount,portionCount:quantity,portionName:food.portionName,portionSize:num(food.portionSize),unit}:unit==='ml'?{amount,unit}:{grams:quantity,unit};state.foodLogs.push({id:uid(),name:food.name,foodId:food.id,calPer100:food.calPer100,proteinPer100:food.proteinPer100,...quantityData,quick:false,date:ui.date,createdAt:new Date().toISOString()});await persist();});syncFoodLogForm(true);}
function updatePortionEditPreview(){const input=dialog.querySelector('#m-portion-count'),preview=dialog.querySelector('#portion-edit-preview'),id=input?.dataset.logId,entry=state.foodLogs.find(x=>x.id===id),count=Number(input?.value);if(!entry||!preview||!Number.isFinite(count)||count<=0){if(preview)preview.textContent='Enter a quantity to see calories and protein.';return;}const amount=num(entry.portionSize)*count;preview.textContent=`${f(count)} ${portionWord(entry.portionName,count)} (${f(entry.portionSize)} ${foodUnit(entry)} each) · ${f(num(entry.calPer100)*amount/100)} kcal · ${f(num(entry.proteinPer100)*amount/100)} g protein`;}
function editPortionLog(id){const entry=state.foodLogs.find(x=>x.id===id&&!x.quick&&Number.isFinite(Number(x.portionCount))&&Number.isFinite(Number(x.portionSize)));if(!entry){toast('Portion entry not found');return;}showDialog('Edit food entry',`<p class="help"><strong>${esc(entry.name)}</strong> · ${esc(displayDate(entry.date))}<br>One ${esc(entry.portionName||'portion')} is ${f(entry.portionSize)} ${foodUnit(entry)}.</p><div class="field"><label for="m-portion-count">Number of portions</label><input id="m-portion-count" data-log-id="${esc(entry.id)}" name="portionCount" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal" value="${esc(entry.portionCount)}" required></div><div id="portion-edit-preview" class="tip" aria-live="polite"></div>`,async fd=>{const count=Number(fd.get('portionCount'));if(!Number.isFinite(count)||count<=0)throw new Error('Enter a valid number of portions.');entry.portionCount=count;entry.amount=num(entry.portionSize)*count;await persist();},'Save changes');updatePortionEditPreview();}
function addBodyWeightRecord(kg,date){const value=Number(kg),measurementDate=String(date);if(!Number.isFinite(value)||value<20||value>500)throw new Error('Enter a body weight between 20 and 500 kg.');if(!/^\d{4}-\d{2}-\d{2}$/.test(measurementDate))throw new Error('Choose a valid measurement date.');const record={id:uid(),kg:value,date:measurementDate,createdAt:new Date().toISOString()};state.bodyWeights.push(record);return record;}
function logBodyWeight(){showDialog('Log bodyweight',`<p class="help">This measurement updates your bodyweight chart and adaptive calorie analysis.</p><div class="form-grid"><div class="field"><label for="m-bodyweight-quick">Weight (kg)</label><input id="m-bodyweight-quick" name="kg" type="number" min="20" max="500" step="0.1" inputmode="decimal" placeholder="e.g. 80.5" required autofocus></div><div class="field"><label for="m-bodyweight-date">Measurement date</label><input id="m-bodyweight-date" name="date" type="date" value="${today()}" required></div></div>`,async fd=>{addBodyWeightRecord(fd.get('kg'),fd.get('date'));await persist();},'Save weight');}
function editBodyWeight(id){const entry=state.bodyWeights.find(item=>item.id===id);if(!entry)return;showDialog('Edit body weight',`<div class="form-grid"><div class="field"><label for="m-body-weight">Weight (kg)</label><input id="m-body-weight" name="kg" type="number" min="20" max="500" step="0.1" inputmode="decimal" value="${esc(entry.kg)}" required></div><div class="field"><label for="m-body-date">Measurement date</label><input id="m-body-date" name="date" type="date" value="${esc(entry.date)}" required></div></div>`,async fd=>{const kg=Number(fd.get('kg')),date=String(fd.get('date'));if(!Number.isFinite(kg)||kg<20||kg>500)throw new Error('Enter a body weight between 20 and 500 kg.');if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Choose a valid date.');Object.assign(entry,{kg,date,updatedAt:new Date().toISOString()});await persist();},'Save changes');}
function showChartPoint(kind,index){let point,content;if(kind==='exercise'){const all=strengthProgression(ui.exerciseDetail),points=filterChartRange(all,ui.exerciseRange);point=points[index];if(point)content=`${chartDate(point.timestamp,true)} · ${f(point.estimate)} kg estimated 1RM · ${f(point.kg)} kg × ${point.reps} reps · ${point.workoutName}`;}else{const points=filterChartRange(bodyWeightPoints(),ui.bodyWeightRange);point=points[index];if(point)content=`${chartDate(point.timestamp)} · ${f(point.kg)} kg`;}const tooltip=document.querySelector(`[data-chart-tooltip="${kind}"]`);if(tooltip&&content){tooltip.textContent=content;tooltip.hidden=false;document.querySelectorAll(`[data-chart-point="${kind}"]`).forEach((circle,circleIndex)=>circle.classList.toggle('selected',circleIndex===Number(index)));}}
function readTemplateDraftInputs(){
  if(!templateDraft)return;
  dialog.querySelectorAll('[data-template-field]').forEach(input=>{
    const entry=templateDraft.exercises.find(item=>item.id===input.dataset.configId);
    if(!entry)return;
    const field=input.dataset.templateField;
    if((field==='rirMin'||field==='rirMax')&&input.value==='')delete entry[field];
    else entry[field]=Number(input.value);
  });
}
function renderTemplateRir(entry,index){
  const field=(key,label,value,placeholder)=>`<div class="field">
    <label for="${key}-${index}">${label}</label>
    <input id="${key}-${index}" type="number" inputmode="numeric" min="0" step="1"
      data-template-field="${key}" data-config-id="${esc(entry.id)}" placeholder="${placeholder}"
      aria-describedby="rir-help-${index}" value="${esc(value)}">
  </div>`;
  return `<div class="template-rir">
    ${field('rirMin','Target RIR',entry.rirMin,'Optional')}
    ${field('rirMax','Max RIR',entry.rirMax===entry.rirMin?'':entry.rirMax,'For a range')}
    <div class="help" id="rir-help-${index}">Reps in reserve for all working sets. Leave max blank for a fixed target. 0 means failure.</div>
  </div>`;
}
function templateExerciseSnapshot(entry){
  if(!Number.isInteger(entry.sets)||entry.sets<1)throw new Error(`${entry.name}: working sets must be positive.`);
  if(!Number.isInteger(entry.repMin)||entry.repMin<1||!Number.isInteger(entry.repMax)||entry.repMax<entry.repMin)throw new Error(`${entry.name}: enter a valid rep range.`);
  if(entry.rirMin===undefined&&entry.rirMax===undefined)return {...entry};
  const target=rirTarget(entry);
  if(target)return {...entry,...target};
  if(entry.rirMax<entry.rirMin)throw new Error(`${entry.name}: max RIR must be at least the target RIR.`);
  throw new Error(`${entry.name}: enter a whole number of 0 or more for target RIR.`);
}
function renderTemplateDraft(){const list=dialog.querySelector('#template-exercise-list');if(!list||!templateDraft)return;if(!templateDraft.exercises.length){list.innerHTML=empty('▦','No exercises added','Search your exercise library and add at least one movement.',null,null);return;}list.innerHTML=templateDraft.exercises.map((entry,index)=>`<article class="template-exercise-editor"><div class="template-editor-head"><div><strong>${index+1}. ${esc(entry.name)}</strong><div class="tiny muted">${esc(exerciseCategory(entry))}</div></div><div class="template-order-actions"><button type="button" class="icon-btn" data-action="move-template-exercise" data-id="${esc(entry.id)}" data-direction="-1" aria-label="Move ${esc(entry.name)} up" ${index===0?'disabled':''}>↑</button><button type="button" class="icon-btn" data-action="move-template-exercise" data-id="${esc(entry.id)}" data-direction="1" aria-label="Move ${esc(entry.name)} down" ${index===templateDraft.exercises.length-1?'disabled':''}>↓</button><button type="button" class="icon-btn" data-action="remove-template-exercise" data-id="${esc(entry.id)}" aria-label="Remove ${esc(entry.name)}">×</button></div></div><div class="template-config-grid"><div class="field"><label>Working sets</label><input type="number" min="1" max="20" step="1" value="${esc(entry.sets)}" data-template-field="sets" data-config-id="${esc(entry.id)}" required></div><div class="field"><label>Minimum reps</label><input type="number" min="1" max="100" step="1" value="${esc(entry.repMin)}" data-template-field="repMin" data-config-id="${esc(entry.id)}" required></div><div class="field"><label>Maximum reps</label><input type="number" min="1" max="100" step="1" value="${esc(entry.repMax)}" data-template-field="repMax" data-config-id="${esc(entry.id)}" required></div></div>${renderTemplateRir(entry,index)}</article>`).join('');}
function templatePickerAvailable(){const category=dialog.querySelector('#m-template-category');if(!category||!templateDraft)return [];return state.exercises.filter(exercise=>!templateDraft.exercises.some(entry=>entry.exerciseId===exercise.id)&&(category.value==='all'||exercise.category===category.value)).sort((a,b)=>a.name.localeCompare(b.name));}
function syncTemplateExercisePicker(){const select=dialog.querySelector('#m-template-exercise'),trigger=dialog.querySelector('#m-template-exercise-picker'),help=dialog.querySelector('#template-exercise-help'),add=dialog.querySelector('[data-action="add-template-exercise"]');if(!select||!trigger||!templateDraft)return;const available=templatePickerAvailable(),selected=available.find(exercise=>exercise.id===select.value)||available[0];select.value=selected?.id||'';trigger.disabled=!selected;trigger.innerHTML=pickerTriggerContent(selected?{name:selected.name,secondary:`${exerciseCategory(selected)} · ${equipmentLabel(selected)}`} :null,'No exercises available');if(add)add.disabled=!selected;if(help)help.textContent=available.length?`${available.length} exercise${available.length===1?'':'s'} available. Tap to search and choose.`:'No available exercises in this muscle group.';}
function openTemplateEditor(id=null){const existing=state.templates.find(template=>template.id===id);templateDraft={editingId:existing?.id||null,exercises:(existing?.exercises||[]).map(entry=>({...structuredClone(entry),id:entry.id||uid()}))};showDialog(existing?'Edit template':'Create template',`<div class="field"><label for="m-template-name">Template name</label><input id="m-template-name" name="templateName" maxlength="80" value="${esc(existing?.name||'')}" placeholder="e.g. Push Day" required></div><div class="template-picker"><div class="form-grid"><div class="field wide"><label for="m-template-category">Muscle group</label><select id="m-template-category">${categoryOptions()}</select></div><div class="field wide"><label for="m-template-exercise-picker">Exercise</label><input type="hidden" id="m-template-exercise"><button type="button" id="m-template-exercise-picker" class="picker-trigger" data-action="pick-template-exercise" aria-haspopup="dialog"></button><div id="template-exercise-help" class="help"></div></div></div><button type="button" class="btn primary" data-action="add-template-exercise">＋ Add exercise</button></div><div id="template-exercise-list" class="template-editor-list"></div>`,async fd=>{readTemplateDraftInputs();const name=String(fd.get('templateName')).trim();if(!name)throw new Error('Enter a template name.');if(!templateDraft.exercises.length)throw new Error('Add at least one exercise.');const now=new Date().toISOString(),snapshot=templateDraft.exercises.map(templateExerciseSnapshot);if(existing)Object.assign(existing,{name,exercises:snapshot,updatedAt:now});else state.templates.push({id:uid(),archived:false,archivedAt:null,name,exercises:snapshot,createdAt:now,updatedAt:now});templateDraft=null;await persist();},'Save template');renderTemplateDraft();syncTemplateExercisePicker();}
function addExerciseToTemplate(){if(!templateDraft)return;readTemplateDraftInputs();const select=dialog.querySelector('#m-template-exercise'),exercise=state.exercises.find(item=>item.id===select?.value);if(!exercise||templateDraft.exercises.some(entry=>entry.exerciseId===exercise.id))return;templateDraft.exercises.push({id:uid(),exerciseId:exercise.id,name:exercise.name,category:exercise.category,equipment:exerciseEquipment(exercise),sets:3,repMin:8,repMax:12});renderTemplateDraft();syncTemplateExercisePicker();}
function moveTemplateExercise(id,direction){if(!templateDraft)return;readTemplateDraftInputs();const index=templateDraft.exercises.findIndex(entry=>entry.id===id),target=index+Number(direction);if(index<0||target<0||target>=templateDraft.exercises.length)return;[templateDraft.exercises[index],templateDraft.exercises[target]]=[templateDraft.exercises[target],templateDraft.exercises[index]];renderTemplateDraft();}
function removeTemplateExercise(id){if(!templateDraft)return;readTemplateDraftInputs();templateDraft.exercises=templateDraft.exercises.filter(entry=>entry.id!==id);renderTemplateDraft();syncTemplateExercisePicker();}
async function resolveActiveWorkoutConflict(nextName){const current=activeWorkout();if(!current)return true;if(confirm(`${current.name||'A workout'} is already active. Resume it instead?`)){ui.workoutExpanded=true;markWorkoutHistory();render();return false;}if(!confirm(`Discard ${current.name||'the active workout'} and start ${nextName}?`))return false;state.workouts=state.workouts.filter(workout=>workout.id!==current.id);ui.workoutExpanded=false;ui.workoutScroll=0;clearWorkoutHistoryMarker();await persist();return true;}
function buildTemplateWorkout(template){const snapshot=template.exercises.map(config=>({...structuredClone(config)})),exercises=snapshot.map(config=>{const definition=state.exercises.find(exercise=>exercise.id===config.exerciseId);return {id:uid(),exerciseId:config.exerciseId,name:config.name,equipment:exerciseEquipment(definition||config),plannedSets:config.sets,repMin:config.repMin,repMax:config.repMax,...rirTarget(config),sets:Array.from({length:config.sets},()=>({id:uid(),kg:'',reps:'',completed:false,setType:'working'}))};});return {id:uid(),name:template.name,templateId:template.id,templateName:template.name,templateSnapshot:snapshot,status:'active',date:today(),startedAt:new Date().toISOString(),exercises};}
async function startTemplateWorkout(id){const template=state.templates.find(item=>item.id===id);if(!template||isArchived(template))return;if(!await resolveActiveWorkoutConflict(template.name))return;state.workouts.push(buildTemplateWorkout(template));ui.workoutExpanded=true;ui.workoutScroll=0;markWorkoutHistory();await persist();render();}
async function startWorkoutDialog(){if(!await resolveActiveWorkoutConflict('an empty workout'))return;showDialog('Start empty workout',`<div class="field"><label for="m-workout-name">Workout name</label><input id="m-workout-name" name="workoutName" maxlength="80" value="Workout" placeholder="e.g. Push Day" required></div><p class="help">Add exercises and working sets after the workout opens.</p>`,async fd=>{const name=String(fd.get('workoutName')).trim();if(!name)throw new Error('Enter a workout name.');state.workouts.push({id:uid(),name,templateId:null,status:'active',date:today(),startedAt:new Date().toISOString(),exercises:[]});ui.workoutExpanded=true;ui.workoutScroll=0;markWorkoutHistory();await persist();},'Start workout');}
function editExercise(id=null){const ex=state.exercises.find(x=>x.id===id),hasCategory=EXERCISE_CATEGORIES.includes(ex?.category),equipment=exerciseEquipment(ex);showDialog(ex?'Edit exercise':'Add exercise',`<div class="form-grid"><div class="field wide"><label for="m-name">Exercise name</label><input id="m-name" name="name" maxlength="100" placeholder="e.g. Bench press" value="${esc(ex?.name||'')}" required></div><div class="field"><label for="m-category">Primary muscle group</label><select id="m-category" name="category" required><option value="" ${hasCategory?'':'selected'} disabled>Select muscle group</option>${categoryOptions(ex?.category,false)}</select></div><div class="field"><label for="m-equipment">Rounding category</label><select id="m-equipment" name="equipment">${EQUIPMENT_TYPES.map(option=>`<option value="${option.value}" ${equipment===option.value?'selected':''}>${option.label}</option>`).join('')}</select></div></div><p class="help">Equipment controls recommendation rounding only. Sets and target reps belong to workout templates.</p>`,async fd=>{const name=String(fd.get('name')).trim(),category=String(fd.get('category')),selectedEquipment=fd.get('equipment')==='barbell'?'barbell':'other';if(!name)throw new Error('Enter an exercise name.');if(!EXERCISE_CATEGORIES.includes(category))throw new Error('Select a muscle group.');if(ex)Object.assign(ex,{name,category,equipment:selectedEquipment});else state.exercises.push({id:uid(),name,category,equipment:selectedEquipment});await persist();});}
function workoutPickerAvailable(){const active=activeWorkout(),filter=dialog.querySelector('#m-workout-category');if(!active||!filter)return [];return state.exercises.filter(exercise=>!active.exercises.some(entry=>entry.exerciseId===exercise.id)&&(filter.value==='all'||exercise.category===filter.value)).sort((a,b)=>a.name.localeCompare(b.name));}
function syncWorkoutExercisePicker(){const active=activeWorkout(),filter=dialog.querySelector('#m-workout-category'),select=dialog.querySelector('#m-exercise'),trigger=dialog.querySelector('#m-exercise-picker'),help=dialog.querySelector('#workout-exercise-help'),submit=dialog.querySelector('button[type=submit]');if(!active||!filter||!select||!trigger)return;ui.workoutCategory=filter.value;const remaining=workoutPickerAvailable(),selected=remaining.find(exercise=>exercise.id===select.value)||remaining[0];select.value=selected?.id||'';trigger.disabled=!selected;trigger.innerHTML=pickerTriggerContent(selected?{name:selected.name,secondary:`${exerciseCategory(selected)} · ${equipmentLabel(selected)}`} :null,'No exercises available');if(submit)submit.disabled=!selected;if(help)help.textContent=remaining.length?`${remaining.length} exercise${remaining.length===1?'':'s'} available. Tap to search and choose.`:'No available exercises in this muscle group.';}
function addWorkoutExercise(){const active=activeWorkout();if(!active)return;const remaining=state.exercises.filter(x=>!active.exercises.some(e=>e.exerciseId===x.id));if(!remaining.length){toast('Create another exercise in your library first');return;}showDialog('Add exercise to workout',`<div class="form-grid"><div class="field wide"><label for="m-workout-category">Muscle group</label><select id="m-workout-category">${categoryOptions(ui.workoutCategory)}</select></div><div class="field wide"><label for="m-exercise-picker">Choose exercise</label><input type="hidden" name="exercise" id="m-exercise"><button type="button" id="m-exercise-picker" class="picker-trigger" data-action="pick-workout-exercise-option" aria-haspopup="dialog"></button><div id="workout-exercise-help" class="help"></div></div></div>`,async fd=>{const ex=state.exercises.find(x=>x.id===fd.get('exercise'));if(!ex||active.exercises.some(e=>e.exerciseId===ex.id))throw new Error('Exercise not found.');active.exercises.push({id:uid(),exerciseId:ex.id,name:ex.name,equipment:exerciseEquipment(ex),sets:[{id:uid(),kg:'',reps:'',completed:false,setType:'working'}]});await persist();});syncWorkoutExercisePicker();}
function setHasLoggedPerformance(set){return set?.completed===true||validRir(set?.rir)||set?.kg!==''&&set?.kg!==null&&set?.kg!==undefined||set?.reps!==''&&set?.reps!==null&&set?.reps!==undefined;}
function replacementPickerAvailable(){const workout=activeWorkout(),entryId=dialog.querySelector('#m-replace-entry-id')?.value,category=dialog.querySelector('#m-replacement-category')?.value||'all';if(!workout||!entryId)return [];const current=workout.exercises.find(entry=>entry.id===entryId),usedIds=new Set(workout.exercises.filter(entry=>entry.id!==entryId).map(entry=>entry.exerciseId));return state.exercises.filter(exercise=>exercise.id!==current?.exerciseId&&!usedIds.has(exercise.id)&&(category==='all'||exercise.category===category)).sort((a,b)=>a.name.localeCompare(b.name));}
function syncReplacementExercisePicker(){const input=dialog.querySelector('#m-replacement-exercise'),trigger=dialog.querySelector('#m-replacement-exercise-picker'),help=dialog.querySelector('#replacement-exercise-help'),submit=dialog.querySelector('button[type=submit]');if(!input||!trigger)return;const available=replacementPickerAvailable(),selected=available.find(exercise=>exercise.id===input.value)||available[0];input.value=selected?.id||'';trigger.disabled=!selected;trigger.innerHTML=pickerTriggerContent(selected?{name:selected.name,secondary:`${exerciseCategory(selected)} · ${equipmentLabel(selected)}`} :null,'No replacement exercises available');if(submit)submit.disabled=!selected;if(help)help.textContent=available.length?`${available.length} exercise${available.length===1?'':'s'} available. Search by name after opening the list.`:'No unused exercises are available in this muscle group.';}
function replaceWorkoutExercise(workout,entryId,replacement){const index=workout?.exercises?.findIndex(entry=>entry.id===entryId);if(!Number.isInteger(index)||index<0||!replacement)return null;const original=workout.exercises[index],logged=original.sets.filter(setHasLoggedPerformance),remaining=original.sets.filter(set=>!setHasLoggedPerformance(set));if(logged.length&&!remaining.length)return null;const replacementValues={exerciseId:replacement.id,name:replacement.name,category:replacement.category,equipment:exerciseEquipment(replacement),replacedExerciseId:original.exerciseId,replacedExerciseName:original.name};if(!logged.length){Object.assign(original,replacementValues);return {mode:'in-place',entry:original,original:null};}original.sets=logged;original.plannedSets=logged.length;original.replacementFragment=true;original.replacedByExerciseId=replacement.id;original.replacedByExerciseName=replacement.name;const next={id:uid(),...replacementValues,plannedSets:remaining.length,repMin:original.repMin,repMax:original.repMax,...rirTarget(original),sets:remaining.map(set=>({id:uid(),kg:'',reps:'',completed:false,setType:set.setType||'working'}))};workout.exercises.splice(index+1,0,next);return {mode:'split',entry:next,original};}
function openExerciseReplacement(entryId){const workout=activeWorkout(),entry=workout?.exercises.find(item=>item.id===entryId);if(!entry||entry.replacementFragment)return;const logged=entry.sets.filter(setHasLoggedPerformance),remaining=entry.sets.length-logged.length;if(logged.length&&!remaining){toast('All planned sets contain data; there is no remaining work to replace');return;}if(logged.length&&!confirm(`${logged.length} set${logged.length===1?' has':'s have'} data for ${entry.name}. Keep ${logged.length===1?'that set':'those sets'} with the original exercise and replace only the ${remaining} untouched set${remaining===1?'':'s'}?`))return;showDialog('Replace exercise',`<div class="replacement-warning"><strong>${esc(entry.name)}</strong><span>${logged.length?`${logged.length} set${logged.length===1?' remains':'s remain'} attached to the original exercise. Only ${remaining} untouched set${remaining===1?' will':'s will'} move to the replacement.`:'No set data has been entered. The exercise will be replaced in this position.'}</span></div><input type="hidden" id="m-replace-entry-id" value="${esc(entry.id)}"><div class="form-grid"><div class="field wide"><label for="m-replacement-category">Muscle group</label><select id="m-replacement-category">${categoryOptions()}</select></div><div class="field wide"><label for="m-replacement-exercise-picker">Replacement exercise</label><input type="hidden" name="replacementExercise" id="m-replacement-exercise"><button type="button" id="m-replacement-exercise-picker" class="picker-trigger" data-action="pick-replacement-exercise" aria-haspopup="dialog"></button><div id="replacement-exercise-help" class="help"></div></div></div><p class="help">This changes only the active session. The saved template remains unchanged.</p>`,async fd=>{const active=activeWorkout(),replacement=state.exercises.find(exercise=>exercise.id===fd.get('replacementExercise'));if(!active||!replacement||!replaceWorkoutExercise(active,entry.id,replacement))throw new Error('This exercise can no longer be replaced safely.');await persist();},'Replace exercise');syncReplacementExercisePicker();}
function setChange(el){if(el.dataset.field==='set-rir'){setInputLive(el);return;}const active=activeWorkout();if(!active)return;const entry=active.exercises.find(e=>e.id===el.dataset.exId);const set=entry?.sets.find(s=>s.id===el.dataset.setId);if(!set)return;const v=Number(el.value);if(!Number.isFinite(v)||v<0||(el.dataset.field==='set-reps'&&(!Number.isInteger(v)||v<1))){toast('Enter a valid number');el.value=el.dataset.field==='set-kg'?set.kg:set.reps;return;}if(el.dataset.field==='set-kg')set.kg=v;else set.reps=v;persist();}
function showRirError(input,show){
  input.setAttribute('aria-invalid',String(show));
  input.closest('.workout-set-row').querySelector('.rir-error').hidden=!show;
}
function setInputLive(el){
  const active=activeWorkout(),entry=active?.exercises.find(e=>e.id===el.dataset.exId),set=entry?.sets.find(s=>s.id===el.dataset.setId);
  if(!set)return;
  const raw=el.value,value=raw===''?'':Number(raw),isRir=el.dataset.field==='set-rir';
  if(isRir){
    // Invalid edits must never leave a previous, valid RIR available for completion.
    const next=validRir(value)?value:undefined;
    showRirError(el,next===undefined);
    if(set.rir===next)return;
    if(next===undefined)delete set.rir;
    else set.rir=next;
  }else{
    const valid=raw===''||Number.isFinite(value)&&value>=0&&(el.dataset.field!=='set-reps'||Number.isInteger(value)&&value>=1);
    if(!valid)return;
    if(el.dataset.field==='set-kg')set.kg=value;
    else set.reps=value;
  }
  if(set.completed===true){
    set.completed=false;
    const row=el.closest('.workout-set-row'),toggle=row?.querySelector('.set-complete');
    row?.classList.remove('completed');
    if(toggle){toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-label','Mark set completed');}
  }
  clearTimeout(workoutSaveTimer);
  if(isRir){workoutSaveTimer=null;persist();return;}
  workoutSaveTimer=setTimeout(()=>{workoutSaveTimer=null;persist();},250);
}
async function addWorkoutSet(exerciseEntryId){const workout=activeWorkout(),entry=workout?.exercises.find(x=>x.id===exerciseEntryId);if(!entry)return;entry.sets.push({id:uid(),kg:'',reps:'',completed:false,setType:'working'});await persist();render();}
async function toggleWorkoutSet(exerciseEntryId,setId,button){
  const workout=activeWorkout(),entry=workout?.exercises.find(x=>x.id===exerciseEntryId),set=entry?.sets.find(x=>x.id===setId);
  if(!set)return;
  if(set.completed===true)set.completed=false;
  else{
    if(requiresRir(entry,set)&&!validRir(set.rir)){
      const input=button?.closest('.workout-set-row').querySelector('[data-field=set-rir]');
      if(input){showRirError(input,true);input.focus();}
      else toast('Enter a whole number of 0 or more for RIR');
      return;
    }
    const kg=Number(set.kg),reps=Number(set.reps);
    if(!Number.isFinite(kg)||kg<0||!Number.isInteger(reps)||reps<1){toast('Enter a valid weight and repetition count first');return;}
    set.completed=true;
  }
  await persist();
  render();
}
function navigate(tab){if(ui.tab==='app-settings'&&tab!=='app-settings')clearAppSettingsHistoryMarker();ui.tab=tab;render();window.scrollTo({top:0,behavior:'instant'});}
async function handleAction(action,el){
  const id=el.dataset.id;
  switch(action){
    case 'close-dialog': closeSelectionPicker();dialog.close(); return;
    case 'close-exercise-detail': closeExerciseDetails(); return;
    case 'navigate-training': navigate('training'); return;
    case 'open-template-archive':
      ui.archiveSearch='';
      ui.archiveSort='archived';
      history.pushState({...history.state,trackbaseArchive:true},'');
      navigate('template-archive');
      main.querySelector('.detail-back').focus({preventScroll:true});
      return;
    case 'back-training':
      if(history.state?.trackbaseArchive)history.back();
      else navigate('training');
      return;
    case 'open-app-settings': ui.tab='app-settings';markAppSettingsHistory();render();window.scrollTo({top:0,behavior:'instant'});return;
    case 'back-personal': if(history.state?.trackbaseAppSettings)history.back();else navigate('personal');return;
    case 'new-food': editFood(); return;
    case 'edit-food': editFood(id); return;
    case 'new-exercise': editExercise(); return;
    case 'edit-exercise': editExercise(id); return;
    case 'log-bodyweight': logBodyWeight(); return;
    case 'create-template': openTemplateEditor(); return;
    case 'edit-template': openTemplateEditor(id); return;
    case 'add-template-exercise': addExerciseToTemplate(); return;
    case 'move-template-exercise': moveTemplateExercise(id,el.dataset.direction); return;
    case 'remove-template-exercise': removeTemplateExercise(id); return;
    case 'start-template': await startTemplateWorkout(id); return;
    case 'archive-template':
    case 'restore-template': {
      const template=state.templates.find(item=>item.id===id);
      const archive=action==='archive-template';
      if(!template||isArchived(template)===archive)return;
      template.archived=archive;
      template.archivedAt=archive?new Date().toISOString():null;
      render();
      if(archive)toast('Template archived',id);
      else toast('Template restored to Training');
      await persist();
      return;
    }
    case 'duplicate-template': {
      const template=state.templates.find(item=>item.id===id);
      if(template){
        const now=new Date().toISOString();
        const exercises=template.exercises.map(entry=>({...structuredClone(entry),id:uid()}));
        state.templates.push({id:uid(),archived:false,archivedAt:null,name:`${template.name} Copy`,exercises,createdAt:now,updatedAt:now});
        render();
        toast(isArchived(template)?'Active copy added to Training':'Template duplicated');
        await persist();
      }
      return;
    }
    case 'delete-template': {
      const template=state.templates.find(item=>item.id===id);
      if(template&&confirm(`Permanently delete “${template.name}”? Completed and active workouts will stay.`)){
        state.templates=state.templates.filter(item=>item.id!==id);
        render();
        toast('Template deleted');
        await persist();
      }
      return;
    }
    case 'quick-food': quickFood(); return;
    case 'log-food': logFood(); return;
    case 'pick-food': {
      const input=dialog.querySelector('#m-food');
      openSelectionPicker({title:'Choose a food',items:foodPickerItems(),selectedId:input?.value,onSelect:item=>{if(!input)return;input.value=item.id;syncFoodLogForm(true);},trigger:el});
      return;
    }
    case 'pick-template-exercise': {
      const input=dialog.querySelector('#m-template-exercise');
      openSelectionPicker({title:'Choose an exercise',items:exercisePickerItems(templatePickerAvailable()),selectedId:input?.value,onSelect:item=>{if(!input)return;input.value=item.id;syncTemplateExercisePicker();},trigger:el});
      return;
    }
    case 'pick-workout-exercise-option': {
      const input=dialog.querySelector('#m-exercise');
      openSelectionPicker({title:'Choose an exercise',items:exercisePickerItems(workoutPickerAvailable()),selectedId:input?.value,onSelect:item=>{if(!input)return;input.value=item.id;syncWorkoutExercisePicker();},trigger:el});
      return;
    }
    case 'pick-replacement-exercise': {
      const input=dialog.querySelector('#m-replacement-exercise');
      openSelectionPicker({title:'Choose a replacement',items:exercisePickerItems(replacementPickerAvailable()),selectedId:input?.value,onSelect:item=>{if(!input)return;input.value=item.id;syncReplacementExercisePicker();},trigger:el});
      return;
    }
    case 'delete-log':
      if(confirm('Delete this nutrition entry?')){state.foodLogs=state.foodLogs.filter(x=>x.id!==id);await persist();render();}
      return;
    case 'delete-food':
      if(confirm('Delete this saved food? Existing daily logs will stay.')){state.foods=state.foods.filter(x=>x.id!==id);await persist();render();}
      return;
    case 'delete-exercise':
      if(confirm('Delete this exercise from your library? Existing workouts will stay.')){state.exercises=state.exercises.filter(x=>x.id!==id);await persist();render();}
      return;
    case 'edit-body-weight': editBodyWeight(id); return;
    case 'delete-body-weight':
      if(confirm('Delete this body weight measurement?')){state.bodyWeights=state.bodyWeights.filter(entry=>entry.id!==id);await persist();render();}
      return;
    case 'use-suggested-calories': {
      const analysis=adaptiveCalorieAnalysis();
      if(!analysis.available){toast('More reliable data is needed first');return;}
      if(!confirm(`Use ${analysis.suggested} kcal as your daily calorie goal? Historical nutrition logs will not change.`))return;
      applySuggestedCalorieGoal(analysis);
      await persist();
      render();
      toast('Calorie goal updated');
      return;
    }
    case 'start-workout': await startWorkoutDialog(); return;
    case 'minimize-workout':
      captureWorkoutScroll();
      ui.workoutExpanded=false;
      if(history.state?.trackbaseWorkout)history.back();
      render();
      return;
    case 'resume-workout':
      if(activeWorkout()){ui.workoutExpanded=true;markWorkoutHistory();render();}
      return;
    case 'pick-workout-exercise': addWorkoutExercise(); return;
    case 'replace-workout-exercise': openExerciseReplacement(id); return;
    case 'add-set': await addWorkoutSet(id); return;
    case 'toggle-set': await toggleWorkoutSet(el.dataset.exId,el.dataset.setId,el); return;
    case 'remove-set': {
      const workout=activeWorkout(),entry=workout?.exercises.find(x=>x.id===el.dataset.exId);
      if(entry){entry.sets=entry.sets.filter(set=>set.id!==el.dataset.setId);await persist();render();}
      return;
    }
    case 'remove-workout-exercise': {
      const workout=activeWorkout();
      if(workout&&confirm('Remove this exercise from the current workout?')){workout.exercises=workout.exercises.filter(x=>x.id!==id);await persist();render();}
      return;
    }
    case 'finish-workout': {
      const workout=activeWorkout();
      if(!workout)return;
      const completed=workout.exercises.flatMap(entry=>entry.sets.filter(set=>set.completed===true));
      if(!completed.length){toast('Complete at least one set before finishing');return;}
      if(workout.exercises.some(entry=>entry.sets.some(set=>set.completed===true&&requiresRir(entry,set)&&!validRir(set.rir)))){
        toast('Enter a valid RIR for all completed working sets with a target');
        return;
      }
      if(completed.some(set=>!Number.isFinite(Number(set.kg))||Number(set.kg)<0||!Number.isInteger(Number(set.reps))||Number(set.reps)<1)){toast('Fix invalid completed sets before finishing');return;}
      if(!confirm(`Finish ${workout.name||'this workout'}? Unchecked sets will remain incomplete.`))return;
      workout.status='completed';
      workout.completedAt=new Date().toISOString();
      workout.date=today();
      ui.workoutExpanded=false;
      ui.workoutScroll=0;
      ui.tab='training';
      clearWorkoutHistoryMarker();
      await persist();
      render();
      toast('Workout saved!');
      return;
    }
    case 'discard-workout': {
      const workout=activeWorkout();
      if(workout&&confirm('Discard this unfinished workout?')){state.workouts=state.workouts.filter(x=>x.id!==workout.id);ui.workoutExpanded=false;ui.workoutScroll=0;ui.tab='training';clearWorkoutHistoryMarker();await persist();render();}
      return;
    }
    case 'delete-workout':
      if(confirm('Permanently delete this completed workout?')){state.workouts=state.workouts.filter(x=>x.id!==id);await persist();render();}
      return;
    case 'export': {
      await saveQueue;
      const blob=new Blob([JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;
      link.download=`trackbase-backup-${today()}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),5000);
      toast('Backup downloaded');
      return;
    }
    case 'import': {
      const file=document.querySelector('#import-file')?.files?.[0];
      if(!file){toast('Choose a backup file first');return;}
      if(file.size>5_000_000){toast('Backup exceeds 5 MB');return;}
      try{
        const restored=safeState(JSON.parse(await file.text()));
        if(!confirm('Restore this backup? All current app data will be replaced.'))return;
        state=restored;
        await persist();
        render();
        toast('Backup restored');
      }catch(error){alert(`Cannot restore backup: ${error.message}`);}
      return;
    }
    case 'keep-storage': {
      if(!navigator.storage?.persist){toast('Persistent storage not supported here');return;}
      const granted=await navigator.storage.persist();
      toast(granted?'Persistent storage approved':'Storage request not approved; keep backups');
      return;
    }
    case 'reset':
      if(confirm('Delete all foods, workouts, and logs from this device? This cannot be undone without a backup.')&&confirm('Final confirmation: delete ALL your trackbase data?')){state=initialState();await persist();render();toast('Local data deleted');}
      return;
  }
}

pickerSheet.addEventListener('click',ev=>{const option=ev.target.closest('[data-picker-id]');if(option){choosePickerItem(option.dataset.pickerId);return;}if(ev.target.closest('[data-picker-close]')||ev.target===pickerSheet)closeSelectionPicker();});
pickerSheet.addEventListener('cancel',ev=>{ev.preventDefault();closeSelectionPicker();});
pickerSheet.addEventListener('input',ev=>{if(ev.target.id==='picker-search')renderPickerOptions();});
pickerSheet.addEventListener('keydown',ev=>{if(!pickerState)return;if(ev.key==='Escape'){ev.preventDefault();closeSelectionPicker();return;}const options=Array.from(pickerSheet.querySelectorAll('[data-picker-id]')),active=document.activeElement,index=options.indexOf(active);if(ev.key==='ArrowDown'||ev.key==='ArrowUp'||ev.key==='Home'||ev.key==='End'){ev.preventDefault();if(!options.length)return;const next=ev.key==='Home'?0:ev.key==='End'?options.length-1:ev.key==='ArrowDown'?Math.min(options.length-1,index+1):Math.max(0,index<0?options.length-1:index-1);options[next].focus();return;}if(ev.key==='Tab'){const focusable=Array.from(pickerSheet.querySelectorAll('button:not([disabled]),input:not([disabled])'));if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(ev.shiftKey&&document.activeElement===first){ev.preventDefault();last.focus();}else if(!ev.shiftKey&&document.activeElement===last){ev.preventDefault();first.focus();}}});
document.addEventListener('click',async ev=>{const exercise=ev.target.closest('[data-exercise-detail]');if(exercise){ev.preventDefault();openExerciseDetails(exercise.dataset.exerciseDetail);return;}const chartRange=ev.target.closest('[data-chart-range]');if(chartRange){if(chartRange.dataset.chartKind==='exercise'){ui.exerciseRange=chartRange.dataset.chartRange;renderExerciseDetail();}else{ui.bodyWeightRange=chartRange.dataset.chartRange;render();}return;}const chartPoint=ev.target.closest('[data-chart-point]');if(chartPoint){showChartPoint(chartPoint.dataset.chartPoint,Number(chartPoint.dataset.chartIndex));return;}const editQuick=ev.target.closest('[data-edit-quick]');if(editQuick){quickFood(editQuick.dataset.editQuick);return;}const editPortion=ev.target.closest('[data-edit-portion]');if(editPortion){editPortionLog(editPortion.dataset.editPortion);return;}const tab=ev.target.closest('[data-tab]');if(tab){if(tab.dataset.openLibrary)ui.library=tab.dataset.openLibrary;navigate(tab.dataset.tab);return;}const lib=ev.target.closest('[data-library]');if(lib){ui.library=lib.dataset.library;render();return;}const action=ev.target.closest('[data-action]');if(action){if(action.closest('summary'))ev.preventDefault();try{await handleAction(action.dataset.action,action);}catch(error){console.error(error);toast('Something went wrong. Try again.');}}});
document.addEventListener('change',async ev=>{if(ev.target.id==='tracking-date'&&/^\d{4}-\d{2}-\d{2}$/.test(ev.target.value)){ui.date=ev.target.value;render();}else if(ev.target.id==='day-fully-tracked'){state.nutritionTrackingDays=state.nutritionTrackingDays.filter(day=>day?.date!==ui.date);if(ev.target.checked)state.nutritionTrackingDays.push({date:ui.date,fullyTracked:true,updatedAt:new Date().toISOString()});await persist();render();toast(ev.target.checked?'Day marked fully tracked':'Complete-day confirmation removed');}else if(ev.target.id==='exercise-category-filter'){ui.exerciseCategory=EXERCISE_CATEGORIES.includes(ev.target.value)?ev.target.value:'all';render();}else if(ev.target.id==='m-workout-category'){syncWorkoutExercisePicker();}else if(ev.target.id==='m-template-category'){syncTemplateExercisePicker();}else if(ev.target.id==='m-replacement-category'){syncReplacementExercisePicker();}else if(ev.target.id==='m-tracking'||ev.target.id==='m-unit'){syncFoodEditor();}else if(ev.target.dataset.field){setChange(ev.target);}});
document.addEventListener('input',ev=>{if(ev.target.dataset.field)setInputLive(ev.target);else if(ev.target.dataset.templateField)readTemplateDraftInputs();else if(ev.target.id==='m-quantity')updateFoodLogPreview();else if(ev.target.id==='m-portion-count')updatePortionEditPreview();});
document.addEventListener('pointerover',ev=>{const point=ev.target.closest?.('[data-chart-point]');if(point)showChartPoint(point.dataset.chartPoint,Number(point.dataset.chartIndex));});
document.addEventListener('focusin',ev=>{const point=ev.target.closest?.('[data-chart-point]');if(point)showChartPoint(point.dataset.chartPoint,Number(point.dataset.chartIndex));});
document.addEventListener('keydown',ev=>{const point=ev.target.closest?.('[data-chart-point]');if(point&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();showChartPoint(point.dataset.chartPoint,Number(point.dataset.chartIndex));}});
main.addEventListener('input',ev=>{
  if(ev.target.id!=='archive-search')return;
  ui.archiveSearch=ev.target.value;
  main.querySelector('#archive-results').innerHTML=renderArchiveResults();
});
main.addEventListener('change',ev=>{
  if(ev.target.id!=='archive-sort')return;
  ui.archiveSort=ev.target.value;
  main.querySelector('#archive-results').innerHTML=renderArchiveResults();
});
window.addEventListener('popstate',()=>{
  if(ui.workoutExpanded){captureWorkoutScroll();ui.workoutExpanded=false;render();return;}
  if(ui.tab==='template-archive'){
    if(ui.exerciseDetail)closeExerciseDetails();
    ui.tab='training';
    render();
    main.querySelector('.archive-link').focus({preventScroll:true});
    return;
  }
  if(ui.tab==='training'&&history.state?.trackbaseArchive){navigate('template-archive');return;}
  if(ui.tab==='app-settings'){ui.tab='personal';render();window.scrollTo({top:0,behavior:'instant'});}
});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&workoutSaveTimer){clearTimeout(workoutSaveTimer);workoutSaveTimer=null;persist();}});
document.addEventListener('submit',async ev=>{if(ev.target.id==='settings-form'){ev.preventDefault();const fd=new FormData(ev.target),calorieGoal=Number(fd.get('goalCal')),proteinGoal=Number(fd.get('goalProtein')),barbellIncrement=Number(fd.get('barbellIncrement')),otherIncrement=Number(fd.get('otherIncrement')),multiSetFactor=Number(fd.get('multiSetFactor'));if(!(calorieGoal>0&&proteinGoal>0&&barbellIncrement>0&&otherIncrement>0&&multiSetFactor>=.5&&multiSetFactor<=1)){toast('Check the settings values');return;}Object.assign(state.settings,{calorieGoal,proteinGoal,barbellIncrement,otherIncrement,multiSetFactor});await persist();render();toast('Settings saved');}});
document.addEventListener('submit',async ev=>{if(ev.target.id==='adaptive-calorie-form'){ev.preventDefault();const target=Number(new FormData(ev.target).get('weeklyWeightTarget'));if(!Number.isFinite(target)||target< -1||target>1){toast('Enter a target between -1.00 and +1.00 kg/week');return;}state.settings.weeklyWeightChangeTarget=Math.round(target*20)/20;await persist();render();toast('Weekly weight target saved');}});
document.addEventListener('submit',async ev=>{if(ev.target.id==='body-weight-form'){ev.preventDefault();const fd=new FormData(ev.target);try{addBodyWeightRecord(fd.get('bodyWeightKg'),fd.get('bodyWeightDate'));await persist();render();toast('Body weight saved');}catch(error){toast(error.message);}}});
dialog.addEventListener('submit',async ev=>{ev.preventDefault();if(ev.target.id!=='entry-form'||!submitDialog)return;const submit=dialog.querySelector('button[type=submit]');submit.disabled=true;try{await submitDialog(new FormData(ev.target));dialog.close();render();toast('Saved');}catch(e){dialog.querySelector('#dialog-error').textContent=e.message||'Could not save';}finally{submit.disabled=false;}});
dialog.addEventListener('close',closeSelectionPicker);
(async()=>{try{clearAppSettingsHistoryMarker();db=await storeOpen();let saved=await storeRead();if(!saved){const legacy=await readLegacyState();if(legacy){saved=safeState(legacy);await storeWrite(saved);}}if(saved)state=safeState(saved);if(normalizeActiveWorkout())await persist();render();if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(err=>console.warn('Service worker:',err));}catch(e){console.error(e);main.innerHTML=`<div class="card"><h1>Cannot open local database</h1><p class="subtitle">Try opening the app in Chrome or Samsung Internet with normal browsing mode. Avoid private/incognito mode.</p><p class="tiny muted">${esc(e.message)}</p></div>`;}})();
