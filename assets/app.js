import {createPreview} from './preview.js';
import {loadCampusScene} from './scene-data.mjs';
import {loadCampuses,findCampusPlaces,insideCampus} from './data-store.mjs';
import {computeRoute} from './route-client.mjs';
import {CampusMap} from './campus-map.mjs';
const $=id=>document.getElementById(id);
const state={campuses:[],campus:null,scene:null,start:null,end:null,route:null,version:0,loading:false,picking:null};
let map,toastTimer,sceneEpoch=0;const timers={};
const preview=createPreview(sample=>map?.setPosition(sample),showToast);
function showToast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),5500);}
async function init(){
  $('campus-load-status').textContent='Loading campuses…';$('retry-campuses').hidden=true;
  try{state.campuses=await loadCampuses();renderCampuses();}catch{$('campus-load-status').textContent='Campus data could not load. Check your connection and try again.';$('retry-campuses').hidden=false;}
}
let selectedCampus;
function step(current) {
  for (const id of ['change-campus','plan-step','review-step']) {
    if (id === current) $(id).setAttribute('aria-current','step');
    else $(id).removeAttribute('aria-current');
  }
  $('plan-step').disabled = !state.campus;
}
function displayCampus(campus) {
  selectedCampus = campus;
  $('campus-choice').textContent = campus.short_name;
  $('campus-photo').src = new URL(campus.id.split('-')[0] + '.jpg', document.baseURI);
  $('campus-title').textContent = campus.short_name;
  $('campus-city').textContent = campus.location.replace(', Indiana', ', IN');
  $('selected-card').hidden = false;
  $('continue').textContent = 'Continue with ' + campus.short_name;
  $('continue').hidden = false;
}
function renderCampuses() {
  if (!selectedCampus && state.campuses.length) displayCampus(state.campuses[0]);
  const query = $('campus-search').value.trim().toLowerCase();
  const matches = state.campuses.filter(campus =>
    [campus.short_name, campus.name, campus.location, campus.initials].join(' ').toLowerCase().includes(query)
  );
  $('campus-load-status').textContent = '';
  $('no-match').hidden = matches.length > 0;
  const list = $('campus-list');
  list.replaceChildren();
  for (const campus of matches) {
    const option = document.createElement('button');
    option.type = 'button';
    option.textContent = campus.short_name;
    option.setAttribute('aria-pressed', String(campus === selectedCampus));
    option.onclick = () => {
      displayCampus(campus);
      $('campus-menu').open = false;
      $('campus-choice').focus();
    };
    list.append(option);
  }
}
$('campus-menu').ontoggle = () => {
  if ($('campus-menu').open) {
    $('campus-search').value = '';
    renderCampuses();
    $('campus-search').focus();
  }
};
$('campus-menu').onkeydown = event => {
  if (event.key === 'Escape') {
    $('campus-menu').open = false;
    $('campus-choice').focus();
  } else if (event.target === $('campus-search') && ['ArrowDown','Enter'].includes(event.key)) {
    event.preventDefault();
    const first = $('campus-list').firstElementChild;
    if (event.key === 'Enter') first?.click(); else first?.focus();
  }
};
document.addEventListener('click', event => {
  if (!$('campus-menu').contains(event.target)) $('campus-menu').open = false;
});
$('continue').onclick = () => selectCampus(selectedCampus);
const mode = () => document.querySelector('input[name="mode"]:checked').value;
function editRoute() {
  clearResult();
  $('route-form').hidden = false;
  step('plan-step');
  updateReady();
  $('planner-title').focus();
}
$('edit').onclick = editRoute;
$('plan-step').onclick = editRoute;
$('sample').onclick = () => {
  if (!state.scene) return;
  const named = query => findCampusPlaces(state.scene,state.campus,query)[0];
  const start = named('Luddy Hall'), end = named('Herman B Wells Library');
  if(start && end) { selectPoint('start',start); selectPoint('end',end); map?.centerPlace(start.lat,start.lon); $('btn-route').focus(); }
};
async function selectCampus(campus){
  resetRoute();state.campus=campus;state.scene=null;step('plan-step');$('route-form').hidden=false;$('sample').hidden=campus.id!=='iu-bloomington';$('sample').disabled=true;const epoch=++sceneEpoch;
  $('campus-screen').hidden=true;$('workspace').hidden=false;$('change-campus').hidden=false;$('campus-name').textContent=campus.short_name;$('map-campus-label').textContent=`${campus.short_name} · campus map`;$('map-error').hidden=true;
  $('origin-input').placeholder=`Search ${campus.campus} campus`;$('map-hint').textContent='Loading your campus map…';
  try{
    const scene=await loadCampusScene(campus.id);if(epoch!==sceneEpoch)return;state.scene=scene;
    if(!map)map=new CampusMap('map',chooseMapPoint);map.setCampus(campus,scene);$('sample').disabled=false;$('planner-title').focus();updateReady();
  }catch{if(epoch!==sceneEpoch)return;$('map-error').textContent='This campus map could not load. Choose Change campus and try again.';$('map-error').hidden=false;}
}
function clearResult(){clearTimeout(toastTimer);$('toast').classList.remove('show');state.version++;state.route=null;state.loading=false;preview.reset();map?.clearRoute();$('summary-section').hidden=true;$('steps-section').hidden=true;$('route-error').hidden=true;}
function resetRoute(){clearResult();for(const type of ['start','end']){clearTimeout(timers[type]);state[type]=null;map?.removeMarker(type);}state.picking=null;map?.setPicking(false);map?.closePopup();$('origin-input').value='';$('dest-input').value='';$('origin-results').hidden=true;$('dest-results').hidden=true;updateReady();}
function updateReady(){
  $('swap-locations').disabled=!(state.start||state.end);$('btn-route').disabled=state.loading||!(state.scene&&state.start&&state.end);$('btn-route').textContent=state.loading?'Finding route…':'Review route';
  $('route-help').textContent=state.start&&state.end?'Your campus route is ready to find.':'Choose a starting point and destination.';
  $('map-hint').textContent=!state.scene?'Loading your campus map…':state.picking?`Tap the map to choose your ${state.picking==='start'?'starting point':'destination'}.`:state.route?'Explore your route in 3D before you go.':!state.start?'Tap a building or search for a campus place.':!state.end?'Choose where you want to go.':'Ready when you are. Select Review route.';
}
function selectPoint(type,coordinate){editRoute();clearTimeout(timers[type]);state[type]=coordinate;state.picking=null;map?.setPicking(false);$(type==='start'?'origin-input':'dest-input').value=coordinate.label;$(type==='start'?'origin-results':'dest-results').hidden=true;map?.setMarker(type,coordinate);updateReady();}
function chooseMapPoint(lat,lon,name=''){
  if(!state.scene)return;if(!insideCampus(state.campus,lat,lon)){showToast('Choose a place inside your campus area.');return;}
  const coordinate={lat,lon,label:name||'Selected campus location'};
  if(state.picking)selectPoint(state.picking,coordinate);else map.showPlace(coordinate,selectPoint);
}
function searchPlace(type){
  if(!state.scene){showToast('Wait for your campus map to load.');return;}
  const input=$(type==='start'?'origin-input':'dest-input'),list=$(type==='start'?'origin-results':'dest-results'),query=input.value.trim();
  list.replaceChildren();if(query.length<2){list.hidden=true;return;}
  const results=findCampusPlaces(state.scene,state.campus,query);
  if(!results.length){const note=document.createElement('p');note.textContent='No matching building. Try another name or pick a point on the map.';list.append(note);}
  for(const result of results){const button=document.createElement('button'),name=document.createElement('strong'),context=document.createElement('span');button.type='button';name.textContent=result.label;context.textContent=state.campus.short_name;button.append(name,context);button.onclick=()=>{selectPoint(type,result);map?.centerPlace(result.lat,result.lon);$(type==='start'?'dest-input':'btn-route').focus();};list.append(button);}
  list.hidden=false;
}
for(const [type,inputId,listId,pickId]of [['start','origin-input','origin-results','pick-start'],['end','dest-input','dest-results','pick-end']]){
  $(`search-${type}`).onclick=()=>searchPlace(type);
  $(inputId).addEventListener('input',()=>{clearTimeout(timers[type]);state[type]=null;map?.removeMarker(type);clearResult();$(listId).hidden=true;updateReady();timers[type]=setTimeout(()=>searchPlace(type),150);});
  $(inputId).addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();clearTimeout(timers[type]);searchPlace(type);}if(event.key==='Escape')$(listId).hidden=true;if(event.key==='ArrowDown'&&!$(listId).hidden){event.preventDefault();$(listId).querySelector('button')?.focus();}});
  $(pickId).onclick=()=>{if(!state.scene)return;state.picking=type;map?.setPicking(true);map?.closePopup();updateReady();$('map-wrap').scrollIntoView({block:'nearest',behavior:'smooth'});};
}
$('btn-geo-start').onclick=()=>{
  if(!navigator.geolocation){showToast('Location is unavailable. Search or pick a starting point.');return;}
  const campusId=state.campus?.id,version=state.version;
  navigator.geolocation.getCurrentPosition(position=>{if(campusId!==state.campus?.id||version!==state.version)return;const {latitude:lat,longitude:lon}=position.coords;if(!insideCampus(state.campus,lat,lon)){showToast('You’re outside this campus area. Choose a campus starting point.');return;}selectPoint('start',{lat,lon,label:'My location'});map?.centerPlace(lat,lon);},()=>showToast('Location could not be accessed. Search or pick your starting point.'),{timeout:10000,maximumAge:30000});
};
document.querySelectorAll('input[name=mode]').forEach(input=>input.onchange=editRoute);
$('route-form').addEventListener('submit',async event=>{
  event.preventDefault();if(state.loading||!state.start||!state.end||!state.scene)return;
  clearResult();const version=state.version;state.loading=true;updateReady();
  try{const route=await computeRoute(state.campus,state.scene,state.start,state.end,mode());if(version!==state.version)return;state.route=route;map?.setRoute(route.geometry);map?.fitRoute();renderSummary(route);renderSteps(route.steps);showToast('Your campus path preview is ready.');}
  catch(error){if(version===state.version){$('route-error').textContent=error.message;$('route-error').hidden=false;}}
  finally{if(version===state.version){state.loading=false;updateReady();}}
});
const formatDistance=m=>m>=1000?`${(m/1000).toFixed(2)} km`:`${Math.round(m)} m`;
function renderSummary(route){$('route-form').hidden=true;step('review-step');$('endpoints').textContent=state.start.label+' → '+state.end.label;$('distance-stat').textContent=(route.distance_m/1609.344).toFixed(1)+' mi';$('time-stat').textContent=`${Math.max(1,Math.round(route.duration_s/60))} min`;$('route-mode').textContent='Path preview';$('elevation-stat').textContent=mode()==='wheelchair'?'Mapped stairs excluded · slopes unknown':'Walking pace estimate · slopes unknown';$('route-warnings').replaceChildren();const note=document.createElement('p');note.className='warning';note.textContent='Accessibility and current conditions are unverified. Routes end at the nearest mapped path, not a verified entrance.';$('route-warnings').append(note);$('summary-section').hidden=false;}
function renderSteps(steps){$('steps-list').replaceChildren();for(const step of steps){const li=document.createElement('li'),distance=document.createElement('span');li.textContent=step.instruction;distance.className='step-distance';distance.textContent=formatDistance(step.distance_m);li.append(distance);$('steps-list').append(li);}$('steps-section').hidden=!steps.length;}
$('change-campus').onclick=()=>{sceneEpoch++;resetRoute();state.campus=null;state.scene=null;step('change-campus');$('workspace').hidden=true;$('campus-screen').hidden=false;$('welcome-title').focus();};
$('open-preview').onclick=()=>{if(state.route)preview.open(state.route,state.campus);};
$('fit-campus').onclick=()=>map?.viewCampus();$('map-location').onclick=()=>$('btn-geo-start').click();
$('swap-locations').onclick=()=>{const {start,end}=state;resetRoute();if(end)selectPoint('start',end);if(start)selectPoint('end',start);};
window.addEventListener('resize',()=>map?.resize());$('campus-search').oninput=renderCampuses;$('retry-campuses').onclick=init;
init();
