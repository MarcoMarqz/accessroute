import {createPreview} from './preview.js';
import {requestJson, ConnectionError} from './api-client.mjs';
import {loadCampusScene} from './scene-data.mjs';

const $ = id => document.getElementById(id);
const state = {campuses: [], campus: null, start: null, end: null, profile: null, route: null, version: 0, loading: false, picking: null};
let map, campusLayer, routeLayer, startMarker, endMarker, positionMarker, toastTimer, campusBuildings;
const searches = {start: 0, end: 0};
const preview = createPreview(sample => {
  if (!map) return;
  if (!positionMarker) positionMarker = L.marker([sample.lat, sample.lon], {icon: pointIcon('position'), interactive: false}).addTo(map);
  else positionMarker.setLatLng([sample.lat, sample.lon]);
}, showToast);

function showToast(message) {
  $('toast').textContent = message; $('toast').classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 5500);
}
let disconnected = false;
async function api(url, options = {}) {
  try {
    const data = await requestJson(url,options);
    if (disconnected) { disconnected = false; $('connection-banner').hidden = true; }
    return data;
  } catch (error) {
    if (error instanceof ConnectionError) {
      disconnected = true; $('connection-message').textContent = error.message; $('connection-banner').hidden = false;
    }
    throw error;
  }
}
async function reconnect() {
  if ($('reconnect').disabled) return;
  $('reconnect').disabled = true; $('reconnect').textContent = 'Connecting…';
  try {
    await api('/health',{timeoutMs:8000});
    if (!state.campuses.length) await loadCampuses();
    else showToast('Connected. You can try your request again.');
  } catch { $('connection-message').textContent = 'The preview server is unavailable. Restart the preview or reopen the app, then reconnect.'; }
  finally { $('reconnect').disabled = false; $('reconnect').textContent = 'Reconnect'; }
}
$('reconnect').addEventListener('click',reconnect);
window.addEventListener('online', () => { if (disconnected) reconnect(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && disconnected) reconnect(); });
const post = (url, body) => api(url, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});

async function loadCampuses() {
  $('campus-load-status').textContent = 'Loading campuses…'; $('retry-campuses').hidden = true;
  try { state.campuses = await api('/api/campuses',{timeoutMs:10000}); renderCampuses(); }
  catch { $('campus-load-status').textContent = 'Campuses could not load. Check the server connection and try again.'; $('retry-campuses').hidden = false; }
}
function renderCampuses() {
  const query = $('campus-search').value.toLowerCase().trim();
  const campuses = state.campuses.filter(c => `${c.name} ${c.campus} ${c.location} ${c.short_name}`.toLowerCase().includes(query));
  $('campus-list').replaceChildren();
  $('campus-load-status').textContent = campuses.length ? `${campuses.length} ${campuses.length === 1 ? 'campus' : 'campuses'} available` : 'No matching campus. Try a college name or city.';
  for (const campus of campuses) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'campus-item';
    const emblem = document.createElement('span'); emblem.className = 'campus-emblem'; emblem.style.backgroundColor = campus.color; emblem.textContent = campus.initials; emblem.setAttribute('aria-hidden', 'true');
    const title = document.createElement('strong'); title.textContent = campus.name;
    const city = document.createElement('span'); city.className = 'campus-city'; city.textContent = campus.location;
    const text = document.createElement('span'); text.append(title, city);
    const select = document.createElement('span'); select.className = 'campus-select-label'; select.textContent = 'Select';
    button.append(emblem, text, select); button.addEventListener('click', () => selectCampus(campus));
    $('campus-list').append(button);
  }
}
function insideCampus(lat, lon) {
  if (!state.campus) return false;
  const [w,s,e,n] = state.campus.bounds;
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= s && lat <= n && lon >= w && lon <= e;
}
function pointIcon(type) {
  if (type === 'position') return L.divIcon({className:'',html:'<div class="map-point position"></div>',iconSize:[14,14],iconAnchor:[7,7]});
  const color = type === 'start' ? '#237c60' : '#346fc3';
  const letter = type === 'start' ? 'A' : 'B';
  return L.divIcon({className:'',html:`<span class="map-pin"><svg viewBox="0 0 32 40" aria-hidden="true"><path d="M16 1C7.8 1 1 7.6 1 16c0 10 15 23 15 23s15-13 15-23C31 7.6 24.2 1 16 1Z" fill="${color}" stroke="white" stroke-width="2"/><text class="pin-letter" x="16" y="21">${letter}</text></svg></span>`,iconSize:[32,40],iconAnchor:[16,40],popupAnchor:[0,-38]});
}
function fitMap(bounds, route = false) {
  if (!map) return;
  const floatingPanel = window.innerWidth > 740;
  map.fitBounds(bounds,{
    paddingTopLeft:floatingPanel ? [400,route ? 70 : 100] : [30,110],
    paddingBottomRight:floatingPanel ? [90,90] : [45,60],
    maxZoom:route ? 18 : 16,
  });
}
function centerPlace(lat,lon,zoom = 17) {
  if (!map) return;
  map.setView([lat,lon],zoom);
  if(window.innerWidth > 740) map.panBy([-180,0],{animate:false});
}
function initMap() {
  if (map) return;
  if (!window.L) { $('map-error').hidden = false; $('map-error').textContent = 'The map library could not load. Check your internet connection and reload. Location search is still available.'; return; }
  map = L.map('map', {zoomControl:false,zoomSnap:.25,attributionControl:true});
  L.control.zoom({position:'bottomright'}).addTo(map);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19,className:'campus-basemap', attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  map.on('click', event => chooseMapPoint(event.latlng.lat,event.latlng.lng));
}
function chooseMapPoint(lat,lon,knownName = '') {
    if (!state.campus) return;
    if (!insideCampus(lat,lon)) { showToast('Choose a place inside your campus area.'); return; }
    const coord = {lat,lon,label:knownName || 'Selected campus location'};
    const campusId = state.campus.id;
    let title, popup;
    if (state.picking) {
      selectPoint(state.picking,coord); state.picking = null; map.getContainer().style.cursor = ''; updateReady();
    } else {
      const content = document.createElement('div');
      title = document.createElement('strong'); title.textContent = coord.label;
      const hint = document.createElement('p'); hint.textContent = 'Use this place for your campus route.';
      const actions = document.createElement('div'); actions.className = 'place-actions';
      for (const [type,label] of [['start','Start here'],['end','Go here']]) {
        const button = document.createElement('button');button.type = 'button';button.className = `btn ${type === 'end' ? 'primary' : 'secondary'}`;button.textContent = label;
        button.addEventListener('click', () => { selectPoint(type,coord); map.closePopup(popup); });
        actions.append(button);
      }
      content.append(title,hint,actions);
      popup = L.popup({closeButton:true,autoPan:true}).setLatLng([lat,lon]).setContent(content).openOn(map);
    }
    // A named address is optional; keep the exact chosen coordinate even if
    // reverse lookup is unavailable or the user has already selected the point.
    if (knownName) return;
    api(`/api/geocode/reverse?${new URLSearchParams({campus_id:campusId,lat,lon})}`).then(result => {
      if (state.campus?.id !== campusId) return;
      coord.label = shortLabel(result.display_name) || coord.label;
      if (title) title.textContent = coord.label;
      for (const type of ['start','end']) if (state[type] === coord) {
        $(type === 'start' ? 'origin-input' : 'dest-input').value = coord.label; placeMarker(type,coord);
      }
    }).catch(() => {});

}
function addCampusBuildings(campus) {
  if (campusBuildings) { campusBuildings.remove(); campusBuildings = null; }
  loadCampusScene(campus.id).then(data => {
    if (!map || state.campus?.id !== campus.id) return;
    const layers=[];
    for(const building of data.buildings.filter(b=>b.name)) {
      const rings=[building.ring,...(building.holes||[])].map(r=>r.map(([lon,lat])=>[lat,lon]));
      const layer=L.polygon(rings,{color:'#b2987c',weight:.8,opacity:.55,fillColor:'#e6c8a8',fillOpacity:.28,bubblingMouseEvents:false});
      const tooltip=document.createElement('span');tooltip.textContent=building.name;
      layer.bindTooltip(tooltip,{direction:'top',className:'campus-building-label',sticky:true});
      layer.on('mouseover',()=>layer.setStyle({fillColor:'#f2c07f',fillOpacity:.52,weight:1.5}));
      layer.on('mouseout',()=>layer.setStyle({fillColor:'#e6c8a8',fillOpacity:.28,weight:.8}));
      layer.on('click',event=>{L.DomEvent.stopPropagation(event);chooseMapPoint(event.latlng.lat,event.latlng.lng,building.name);});
      layers.push(layer);
    }
    campusBuildings=L.featureGroup(layers).addTo(map);
    for(const layer of layers) layer.getElement()?.setAttribute('aria-hidden','true');
    if(routeLayer)routeLayer.bringToFront();
  }).catch(()=>{});
}

function campusBounds() {
  const [w,s,e,n] = state.campus.bounds; return [[s,w],[n,e]];
}
function selectCampus(campus) {
  resetRoute(); state.campus = campus;
  $('campus-screen').hidden = true; $('workspace').hidden = false; $('change-campus').hidden = false;
  $('campus-name').textContent = campus.short_name; $('map-campus-label').textContent = `${campus.short_name} · campus area`;
  $('origin-input').placeholder = `Search ${campus.campus} campus`;
  initMap();
  if (map) {
    if (campusLayer) campusLayer.remove();
    campusLayer = L.rectangle(campusBounds(),{color:'#708f86',weight:1,opacity:.3,fillOpacity:0,interactive:false}).addTo(map);
    map.setMaxBounds(null); map.invalidateSize(); centerPlace(campus.center[0],campus.center[1],16);
    map.setMaxBounds(L.latLngBounds(campusBounds()).pad(1));
    addCampusBuildings(campus);
  }
  $('planner-title').focus(); updateReady();
}
function removeLayer(layer) { if (layer && map) map.removeLayer(layer); }
function clearResult() {
  state.version++; state.route = null; state.loading = false; preview.reset();
  clearTimeout(toastTimer); $('toast').classList.remove('show');
  removeLayer(routeLayer); routeLayer = null; removeLayer(positionMarker); positionMarker = null;
  $('summary-section').hidden = true; $('steps-section').hidden = true; $('route-error').hidden = true;
}
function resetRoute() {
  clearResult(); searches.start++; searches.end++; state.start = null; state.end = null; state.picking = null; state.loading = false;
  removeLayer(startMarker); startMarker = null; removeLayer(endMarker); endMarker = null;
  $('origin-input').value = ''; $('dest-input').value = ''; $('origin-results').hidden = true; $('dest-results').hidden = true;
  $('search-start').disabled = false; $('search-end').disabled = false;
  if (map) { map.getContainer().style.cursor = ''; map.closePopup(); }
  updateReady();
}
function updateReady() {
  $('swap-locations').disabled = !(state.start || state.end);
  $('btn-route').disabled = state.loading || !(state.campus && state.start && state.end);
  $('btn-route').textContent = state.loading ? 'Finding route…' : 'Find route';
  $('route-help').textContent = state.start && state.end ? 'Your campus route is ready to find.' : 'Choose a starting point and destination.';
  $('map-hint').textContent = state.picking ? `Click inside the campus area to choose your ${state.picking === 'start' ? 'starting point' : 'destination'}.` : !state.start ? 'Tap a campus building or search for a place.' : !state.end ? 'Choose where you want to go.' : state.route ? 'Your route is ready. Explore it in 3D or follow the directions.' : 'Ready when you are. Select Find route.';
}
function shortLabel(name) { return name.split(',')[0].trim(); }
function placeMarker(type, coord) {
  if (!map) return;
  const label = document.createElement('span'); label.textContent = `${type === 'start' ? 'Start' : 'Destination'}: ${coord.label}`;
  const marker = L.marker([coord.lat,coord.lon], {icon:pointIcon(type)}).addTo(map).bindPopup(label);
  if (type === 'start') { removeLayer(startMarker); startMarker = marker; } else { removeLayer(endMarker); endMarker = marker; }
}
function selectPoint(type, coord) {
  clearResult(); state[type] = coord; searches[type]++;
  $(type === 'start' ? 'origin-input' : 'dest-input').value = coord.label;
  $(type === 'start' ? 'origin-results' : 'dest-results').hidden = true;
  $(type === 'start' ? 'search-start' : 'search-end').disabled = false;
  placeMarker(type,coord); updateReady();
}
function resultsMessage(list, message) {
  list.replaceChildren(); const p = document.createElement('p'); p.textContent = message; p.setAttribute('role','status'); list.append(p); list.hidden = false;
}
async function searchPlace(type) {
  if (!state.campus) return;
  const input = $(type === 'start' ? 'origin-input' : 'dest-input');
  const list = $(type === 'start' ? 'origin-results' : 'dest-results');
  const button = $(type === 'start' ? 'search-start' : 'search-end');
  const query = input.value.trim();
  if (query.length < 2) { showToast('Enter at least two characters to search.'); input.focus(); return; }
  const requestId = ++searches[type], campusId = state.campus.id;
  button.disabled = true; resultsMessage(list,'Searching campus…');
  try {
    const results = await api(`/api/geocode/search?${new URLSearchParams({campus_id:campusId,q:query})}`);
    if (requestId !== searches[type] || state.campus?.id !== campusId) return;
    list.replaceChildren();
    if (!results.length) { resultsMessage(list,'No locations found in this campus area. Try a building name or pick a point on the map.'); return; }
    for (const result of results) {
      const option = document.createElement('button'); option.type = 'button';
      const name = document.createElement('strong'); name.textContent = result.display_name.split(',')[0];
      const context = document.createElement('span'); context.textContent = result.display_name.split(',').slice(1,3).join(',').trim();
      option.append(name,context);
      option.addEventListener('click', () => {
        selectPoint(type,{lat:result.lat,lon:result.lon,label:shortLabel(result.display_name)});
        centerPlace(result.lat,result.lon);
        (type === 'start' ? $('dest-input') : $('btn-route')).focus();
      });
      list.append(option);
    }
    list.hidden = false;
  } catch (error) {
    if (requestId === searches[type]) resultsMessage(list,error.message);
  } finally { if (requestId === searches[type]) button.disabled = false; }
}
for (const [type,inputId,listId,buttonId,pickId] of [
  ['start','origin-input','origin-results','search-start','pick-start'],
  ['end','dest-input','dest-results','search-end','pick-end'],
]) {
  $(buttonId).addEventListener('click', () => searchPlace(type));
  $(inputId).addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); searchPlace(type); }
    if (event.key === 'Escape') $(listId).hidden = true;
    if (event.key === 'ArrowDown') { const first = $(listId).querySelector('button'); if (!$(listId).hidden && first) { event.preventDefault(); first.focus(); } }
  });
  $(inputId).addEventListener('input', () => {
    searches[type]++; $(buttonId).disabled = false; $(listId).hidden = true;
    state[type] = null; clearResult();
    if (type === 'start') { removeLayer(startMarker); startMarker = null; } else { removeLayer(endMarker); endMarker = null; }
    updateReady();
  });
  $(pickId).addEventListener('click', () => {
    if (!map) { showToast('Reload the page to load the map, or use location search.'); return; }
    state.picking = type; map.getContainer().style.cursor = 'crosshair'; updateReady();
    $('map-wrap').scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  });
}
$('btn-geo-start').addEventListener('click', () => {
  if (!navigator.geolocation) { showToast('Location is unavailable in this browser. Search or pick your starting point.'); return; }
  const campusId = state.campus?.id, requestId = ++searches.start;
  navigator.geolocation.getCurrentPosition(position => {
    if (requestId !== searches.start || state.campus?.id !== campusId) return;
    const {latitude:lat,longitude:lon} = position.coords;
    if (!insideCampus(lat,lon)) { showToast('You’re outside this campus area. Search for a campus starting point instead.'); return; }
    selectPoint('start',{lat,lon,label:'My location'}); centerPlace(lat,lon);
  }, () => showToast('Location could not be accessed. Search or pick your starting point on the map.'), {timeout:10000,maximumAge:30000});
});
$('profile-select').addEventListener('change', () => { clearResult(); updateReady(); });
$('route-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (state.loading || !state.start || !state.end || !state.campus) return;
  clearResult(); const version = state.version;
  const payload = {campus_id:state.campus.id,start_lat:state.start.lat,start_lon:state.start.lon,end_lat:state.end.lat,end_lon:state.end.lon,profile:$('profile-select').value};
  state.loading = true; updateReady();
  try {
    const route = await post('/api/route/directions',payload);
    if (version !== state.version) return;
    state.route = route;
    if (map) {
      removeLayer(routeLayer);
      routeLayer = L.featureGroup([
        L.polyline(route.geometry.map(p => [p[1],p[0]]),{color:'#ffffff',weight:10,opacity:.95}),
        L.polyline(route.geometry.map(p => [p[1],p[0]]),{color:'#3478dd',weight:6,opacity:1}),
      ]).addTo(map);
      fitMap(routeLayer.getBounds(),true);
    }
    renderSummary(route); renderSteps(route.steps || []); updateReady();
    if (state.profile) fetchSummary(route,version);
    showToast(route.is_preview ? 'Your map-based preview is ready.' : 'Your route is ready.');
  } catch (error) {
    if (version !== state.version) return;
    $('route-error').textContent = error.message; $('route-error').hidden = false;
  } finally {
    if (version === state.version) { state.loading = false; updateReady(); }
  }
});
function formatDistance(metres) { return metres >= 1000 ? `${(metres/1000).toFixed(2)} km` : `${Math.round(metres)} m`; }
function renderSummary(route) {
  $('distance-stat').textContent = formatDistance(route.distance_m);
  $('time-stat').textContent = `${Math.max(1,Math.round(route.duration_s/60))} min`;
  $('route-mode').textContent = route.is_preview ? 'Map-based preview' : route.profile === 'wheelchair' ? 'Wheelchair route' : 'Walking route';
  $('elevation-stat').textContent = route.is_preview ? 'Elevation unavailable in preview mode' : `Elevation: ${Math.round(route.elevation_gain_m || 0)} m up · ${Math.round(route.elevation_loss_m || 0)} m down`;
  $('route-warnings').replaceChildren();
  for (const warning of (route.warnings || []).filter(w => !w.toLowerCase().startsWith('extra info requested'))) { const p = document.createElement('p'); p.className = 'warning'; p.textContent = warning.includes('roadaccessrestrictions') ? 'Some access restriction details are unavailable. Check entrances and signs along your route.' : warning; $('route-warnings').append(p); }
  $('summary-section').hidden = false; $('ai-summary').hidden = true;
}
function renderSteps(steps) {
  $('steps-list').replaceChildren();
  for (const step of steps) {
    const li = document.createElement('li'); li.textContent = step.instruction;
    const distance = document.createElement('span'); distance.className = 'step-distance'; distance.textContent = `${step.name ? `${step.name} · ` : ''}${formatDistance(step.distance_m || 0)}`;
    li.append(distance); $('steps-list').append(li);
  }
  $('steps-section').hidden = !steps.length;
}
let profileRequest = 0;
$('btn-profile').addEventListener('click', async () => {
  const description = $('mobility-desc').value.trim();
  if (!description) { showToast('Describe your mobility needs first.'); $('mobility-desc').focus(); return; }
  const requestId = ++profileRequest; $('btn-profile').disabled = true; $('btn-profile').textContent = 'Saving preferences…';
  try {
    const result = await post('/api/ai/profile',{description});
    if (requestId !== profileRequest) return;
    state.profile = result.profile; renderProfile(result.profile);
    if (result.profile.needs_wheelchair_route || result.profile.avoids_stairs) { $('profile-select').value = 'wheelchair'; clearResult(); updateReady(); }
    else if (state.route) fetchSummary(state.route,state.version);
    showToast('Your AI preferences have been saved.');
  } catch (error) { if (requestId === profileRequest) showToast(error.message); }
  finally { if (requestId === profileRequest) { $('btn-profile').disabled = false; $('btn-profile').textContent = 'Save AI preferences'; } }
});
function renderProfile(profile) {
  const title = document.createElement('strong'); title.textContent = profile.profile_name || 'Your preferences';
  const list = document.createElement('ul');
  for (const [key,label] of Object.entries({needs_wheelchair_route:'Wheelchair routing',avoids_stairs:'Avoid stairs',avoids_steep_inclines:'Gentle slopes preferred',needs_tactile_paving:'Tactile paving preferred',needs_rest_stops:'Rest stops preferred',uses_crutches_or_walker:'Crutches or walker',has_visual_impairment:'Visual accessibility needs',has_hearing_impairment:'Hearing accessibility needs'})) {
    if (profile[key]) { const li = document.createElement('li'); li.textContent = label; list.append(li); }
  }
  $('profile-display').replaceChildren(title,list);
  if (profile.extra_notes) { const p = document.createElement('p'); p.textContent = profile.extra_notes; $('profile-display').append(p); }
  $('profile-display').hidden = false;
}
async function fetchSummary(route,version) {
  const profile = state.profile;
  $('ai-summary').hidden = false; $('ai-summary').textContent = 'IBM Granite is preparing your route insight…';
  try {
    const {geometry,...route_summary} = route;
    const result = await post('/api/ai/summary',{profile,route_summary:{...route_summary,step_count:route.steps.length}});
    if (version === state.version && profile === state.profile) $('ai-summary').textContent = result.summary;
  } catch {
    if (version === state.version && profile === state.profile) $('ai-summary').textContent = 'AI route insights are unavailable. Your map and directions are ready.';
  }
}
$('change-campus').addEventListener('click', () => {
  resetRoute(); state.campus = null;
  $('workspace').hidden = true; $('campus-screen').hidden = false; $('change-campus').hidden = true;
  $('welcome-title').focus();
});
$('open-preview').addEventListener('click', () => { if (state.route) preview.open(state.route,state.campus); });
$('fit-campus').addEventListener('click', () => { if (map && state.campus) fitMap(campusBounds()); });
$('map-location').addEventListener('click', () => $('btn-geo-start').click());
$('swap-locations').addEventListener('click', () => {
  const start = state.start, end = state.end;
  resetRoute();
  if (end) selectPoint('start',end);
  if (start) selectPoint('end',start);
  if (map && state.start && state.end) fitMap(L.latLngBounds([[state.start.lat,state.start.lon],[state.end.lat,state.end.lon]]),true);
});
window.addEventListener('resize', () => { if(map && state.campus) map.invalidateSize(); });
$('campus-search').addEventListener('input',renderCampuses);
$('retry-campuses').addEventListener('click',loadCampuses);
loadCampuses();
