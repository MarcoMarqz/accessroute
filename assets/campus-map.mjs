// Both renderers use the same bundled campus features and route geometry.
const COLORS={ground:'#edf1e7',grass:'#d1e6be',water:'#a5d3e5',building:'#deded2',outline:'#c6ccbd',route:'#3884df'};
const feature=(geometry,properties={})=>({type:'Feature',geometry,properties});
const collection=features=>({type:'FeatureCollection',features});
const centroid=b=>{const r=b.ring.slice(0,-1);return r.reduce((p,q)=>[p[0]+q[0]/r.length,p[1]+q[1]/r.length],[0,0]);};
function pointElement(type){const el=document.createElement('span');el.className=`campus-pin ${type}`;el.textContent=type==='position'?'':type==='start'?'A':'B';return el;}
export class CampusMap{
  constructor(id,onPick){
    this.id=id;this.onPick=onPick;this.markers={};this.route=[];this.labels=[];
    // WebGL may be disabled by the browser. The local vector renderer stays usable.
    let supported=false;
    try{const canvas=document.createElement('canvas');const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');supported=!!gl;gl?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}
    if(supported&&window.maplibregl){
      try{
        this.kind='vector';this.map=new maplibregl.Map({container:id,style:new URL('./map-style.json',import.meta.url).href,center:[-86.515,39.17],zoom:16,maxZoom:20,minZoom:13,attributionControl:true});
        this.map.addControl(new maplibregl.NavigationControl({showCompass:false}),'bottom-right');
        this.map.on('load',()=>{clearTimeout(this.styleTimer);this.ready=true;if(this.campus)this.setCampus(this.campus,this.scene);});
        this.map.on('click',e=>{const hits=this.ready?this.map.queryRenderedFeatures(e.point,{layers:['campus-buildings']}):[];this.onPick(e.lngLat.lat,e.lngLat.lng,hits[0]?.properties?.name||'');});
        this.styleTimer=setTimeout(()=>{if(!this.ready)this.fallback();},9000);
        this.map.on('error',()=>{if(!this.ready)this.fallback();});
        return;
      }catch{this.map?.remove();}
    }
    this.initLocal();
  }
  initLocal(){
    this.kind='local';this.ready=true;this.markers={};
    this.map=L.map(this.id,{zoomControl:false,zoomSnap:.25,minZoom:13,maxZoom:20,preferCanvas:true});
    L.control.zoom({position:'bottomright'}).addTo(this.map);
    this.map.attributionControl.setPrefix(false);this.map.attributionControl.addAttribution('© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors');
    this.renderer=L.canvas({padding:.4});
    this.base=L.layerGroup().addTo(this.map);this.labelLayer=L.layerGroup().addTo(this.map);
    this.map.on('click',e=>this.onPick(e.latlng.lat,e.latlng.lng,''));
    this.map.on('moveend zoomend',()=>this.updateLabels());
  }
  fallback(){
    if(this.kind==='local')return;
    clearTimeout(this.styleTimer);const points=Object.fromEntries(Object.entries(this.markers).map(([k,v])=>[k,v.coordinate]));
    this.map.remove();document.getElementById(this.id).replaceChildren();this.initLocal();
    if(this.campus)this.setCampus(this.campus,this.scene);
    for(const [type,coordinate]of Object.entries(points))this.setMarker(type,coordinate);
    if(this.route.length)this.setRoute(this.route);
  }
  setCampus(campus,scene){
    this.campus=campus;this.scene=scene;this.closePopup();
    if(!this.ready)return;
    const [w,s,e,n]=campus.bounds;
    if(this.kind==='local'){
      this.base.clearLayers();this.labelLayer.clearLayers();
      const polygon=(rings,options)=>L.polygon(rings.map(r=>r.map(([lon,lat])=>[lat,lon])),{renderer:this.renderer,...options}).addTo(this.base);
      for(const area of scene.areas)polygon([area.ring],{stroke:false,fillOpacity:1,fillColor:area.kind==='water'?COLORS.water:COLORS.grass,interactive:false});
      for(const path of scene.paths){
        const road=['residential','service','living_street'].includes(path.kind),points=path.points.map(([lon,lat])=>[lat,lon]);
        if(road)L.polyline(points,{renderer:this.renderer,color:'#d4d9cc',weight:9,interactive:false}).addTo(this.base);
        L.polyline(points,{renderer:this.renderer,color:road?'#fffef9':'#fafbf4',weight:road?7:path.kind==='steps'?2:3,opacity:1,dashArray:path.kind==='steps'?'2 3':null,interactive:false}).addTo(this.base);
      }
      for(const b of scene.buildings){
        const layer=polygon([b.ring,...(b.holes||[])],{color:COLORS.outline,weight:.8,fillColor:COLORS.building,fillOpacity:1,bubblingMouseEvents:false,interactive:!!b.name});
        if(b.name){const text=document.createElement('span');text.textContent=b.name;layer.bindTooltip(text,{direction:'top',className:'campus-building-label',sticky:true});layer.on('click',e=>{L.DomEvent.stopPropagation(e);this.onPick(e.latlng.lat,e.latlng.lng,b.name);});}
      }
      const stride=Math.max(1,Math.ceil(scene.trees.length/500));
      scene.trees.filter((_,i)=>i%stride===0).forEach(t=>L.circleMarker([t.point[1],t.point[0]],{renderer:this.renderer,radius:2.5,stroke:false,fillColor:'#93b883',fillOpacity:.65,interactive:false}).addTo(this.base));
      this.map.setMaxBounds(null);this.map.invalidateSize();this.centerCampus();this.map.setMaxBounds(L.latLngBounds([[s,w],[n,e]]).pad(.7));
    }else{
      const buildings=collection(scene.buildings.map(b=>feature({type:'Polygon',coordinates:[b.ring,...(b.holes||[])]},{name:b.name||''})));
      const labels=collection(scene.buildings.filter(b=>b.name).map(b=>feature({type:'Point',coordinates:centroid(b)},{name:b.name})));
      if(this.map.getSource('campus-buildings')){
        this.map.getSource('campus-buildings').setData(buildings);this.map.getSource('campus-labels').setData(labels);
      }else{
        this.map.addSource('campus-buildings',{type:'geojson',data:buildings});
        this.map.addLayer({id:'campus-buildings',type:'fill',source:'campus-buildings',paint:{'fill-color':COLORS.building,'fill-outline-color':COLORS.outline}});
        this.map.addSource('campus-labels',{type:'geojson',data:labels});
        this.map.addLayer({id:'campus-labels',type:'symbol',source:'campus-labels',minzoom:16,layout:{'text-field':['get','name'],'text-font':['Noto Sans Regular'],'text-size':12,'text-max-width':13,'text-padding':18},paint:{'text-color':'#52675a','text-halo-color':'#fafbf4','text-halo-width':1.7}});
      }
      this.map.setMaxBounds([[w-(e-w)*.7,s-(n-s)*.7],[e+(e-w)*.7,n+(n-s)*.7]]);this.centerCampus();
      if(this.route.length)this.setRoute(this.route);
    }
  }
  updateLabels(){
    if(this.kind!=='local'||!this.scene)return;this.labelLayer.clearLayers();
    if(this.map.getZoom()<15.5)return;
    const occupied=[],bounds=this.map.getBounds(),size=this.map.getSize();
    const items=this.scene.buildings.filter(b=>b.name).sort((a,b)=>Number(/library|luddy|union|hall|center/i.test(b.name))-Number(/library|luddy|union|hall|center/i.test(a.name)));
    for(const b of items){const [lon,lat]=centroid(b);if(!bounds.contains([lat,lon]))continue;const p=this.map.latLngToContainerPoint([lat,lon]);
      if(p.x<40||p.x>size.x-50||p.y<35||p.y>size.y-35)continue;
      
      const width=Math.min(154,b.name.length*6.2+12),height=b.name.length>23?37:23;
      const box={x:p.x-width/2,y:p.y-height/2,w:width,h:height};
      if(occupied.some(o=>box.x<o.x+o.w+14&&box.x+box.w+14>o.x&&box.y<o.y+o.h+14&&box.y+box.h+14>o.y))continue;
      const el=document.createElement('span');el.className='campus-map-label';el.textContent=b.name;
      L.marker([lat,lon],{interactive:false,keyboard:false,icon:L.divIcon({className:'campus-label-anchor',html:el,iconSize:[width,height],iconAnchor:[width/2,height/2]})}).addTo(this.labelLayer);occupied.push(box);if(occupied.length>=18)break;
    }
  }
  setMarker(type,coordinate){
    this.removeMarker(type);const el=pointElement(type);let marker;
    if(this.kind==='local')marker=L.marker([coordinate.lat,coordinate.lon],{interactive:false,keyboard:false,icon:L.divIcon({className:'campus-pin-anchor',html:el,iconSize:[type==='position'?14:28,type==='position'?14:28],iconAnchor:[type==='position'?7:14,type==='position'?7:14]})}).addTo(this.map);
    else marker=new maplibregl.Marker({element:el}).setLngLat([coordinate.lon,coordinate.lat]).addTo(this.map);
    this.markers[type]={marker,coordinate};
  }
  removeMarker(type){this.markers[type]?.marker.remove();delete this.markers[type];}
  setPosition(sample){this.setMarker('position',{lat:sample.lat,lon:sample.lon});}
  setRoute(geometry){
    this.route=geometry;if(!this.ready)return;
    if(this.kind==='local'){
      this.routeLayer?.remove();this.routeLayer=L.featureGroup([L.polyline(geometry.map(p=>[p[1],p[0]]),{color:'#fff',weight:10,opacity:.95}),L.polyline(geometry.map(p=>[p[1],p[0]]),{color:COLORS.route,weight:6,opacity:1})]).addTo(this.map);
    }else{
      const data=feature({type:'LineString',coordinates:geometry});
      if(this.map.getSource('campus-route'))this.map.getSource('campus-route').setData(data);
      else{this.map.addSource('campus-route',{type:'geojson',data});for(const [id,color,width]of [['case','#ffffff',10],['line',COLORS.route,6]])this.map.addLayer({id:`route-${id}`,type:'line',source:'campus-route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':color,'line-width':width}});}
    }
  }
  clearRoute(){this.route=[];this.routeLayer?.remove();this.routeLayer=null;this.removeMarker('position');if(this.kind==='vector'&&this.ready&&this.map.getSource('campus-route'))this.map.getSource('campus-route').setData(collection([]));}
  fitBounds(bounds,maxZoom=17){
    const wide=window.innerWidth>740;
    if(this.kind==='local')this.map.fitBounds([[bounds[0][1],bounds[0][0]],[bounds[1][1],bounds[1][0]]],{paddingTopLeft:wide?[40,85]:[30,105],paddingBottomRight:wide?[100,100]:[40,75],maxZoom});
    else this.map.fitBounds(bounds,{padding:wide?{left:40,right:100,top:85,bottom:100}:{left:30,right:40,top:105,bottom:75},maxZoom,duration:0});
  }
  fitRoute(){if(!this.route.length)return;const xs=this.route.map(p=>p[0]),ys=this.route.map(p=>p[1]);this.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],18);}
  centerCampus(){const [lat,lon]=this.campus.center;if(this.kind==='local'){this.map.setView([lat,lon],16);}else this.map.jumpTo({center:[lon,lat],zoom:16,padding:window.innerWidth>740?{left:0,right:0,top:0,bottom:0}:{left:0,right:0,top:0,bottom:0}});}
  viewCampus(){if(!this.campus||!this.ready)return;const [w,s,e,n]=this.campus.bounds;this.fitBounds([[w,s],[e,n]],16);}
  centerPlace(lat,lon){if(this.kind==='local'){this.map.setView([lat,lon],17);}else this.map.easeTo({center:[lon,lat],zoom:17,offset:window.innerWidth>740?[0,0]:[0,0],duration:350});}
  setPicking(active){this.map.getContainer().style.cursor=active?'crosshair':'';}
  closePopup(){if(this.kind==='local')this.map?.closePopup();else this.popup?.remove();}
  showPlace(coordinate,onChoose){
    this.closePopup();const content=document.createElement('div'),title=document.createElement('strong'),hint=document.createElement('p'),actions=document.createElement('div');title.textContent=coordinate.label;hint.textContent='Use this place for your campus route.';actions.className='place-actions';
    for(const [type,label]of [['start','Start here'],['end','Go here']]){const button=document.createElement('button');button.type='button';button.className=`btn ${type==='end'?'primary':'secondary'}`;button.textContent=label;button.onclick=()=>{onChoose(type,coordinate);this.closePopup();};actions.append(button);}
    content.append(title,hint,actions);
    if(this.kind==='local')L.popup().setLatLng([coordinate.lat,coordinate.lon]).setContent(content).openOn(this.map);
    else this.popup=new maplibregl.Popup().setLngLat([coordinate.lon,coordinate.lat]).setDOMContent(content).addTo(this.map);
  }
  resize(){this.kind==='local'?this.map.invalidateSize():this.map.resize();}
}
