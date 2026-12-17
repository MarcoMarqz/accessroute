import {readJSON} from './data-store.mjs';
import {projectPoint} from './route-math.mjs';
const cache = new Map();
export function loadCampusScene(campusId) {
  if (!cache.has(campusId)) cache.set(campusId,readJSON(new URL(`../data/scenes/${encodeURIComponent(campusId)}.json`,import.meta.url)).catch(error=>{cache.delete(campusId);throw error;}));
  return cache.get(campusId);
}
export function localPoint(coordinate,origin,y=0) {
  const point=projectPoint({lon:coordinate[0],lat:coordinate[1],elevation:0},origin,0);
  return {x:point.x,y,z:point.z};
}
export function segmentDistance(point,a,b) {
  const dx=b.x-a.x,dz=b.z-a.z,length=dx*dx+dz*dz;
  const t=length?Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.z-a.z)*dz)/length)):0;
  return Math.hypot(point.x-a.x-t*dx,point.z-a.z-t*dz);
}
export function nearRoute(points,route,radius=180) {
  for(const point of points) for(let i=1;i<route.length;i++) if(segmentDistance(point,route[i-1],route[i])<radius)return true;
  return false;
}
export function buildingPalette(id) {
  let hash=0;for(const character of id)hash=(hash*31+character.charCodeAt(0))>>>0;
  return [
    {wall:'#d1b39b',roof:'#9e9787',shadow:'#b1947f'},
    {wall:'#ddd0bb',roof:'#aca68f',shadow:'#b9aa95'},
    {wall:'#c89f87',roof:'#99918a',shadow:'#aa826c'},
    {wall:'#d9d2c3',roof:'#a6aaa3',shadow:'#b5afa2'},
  ][hash%4];
}
export function makeWorld(data,geometry) {
  const origin=geometry[0],route=geometry.map(p=>localPoint(p,origin,.24));
  const buildings=(data?.buildings||[]).map(b=>({...b,ring:b.ring.slice(0,-1).map(p=>localPoint(p,origin)),holes:(b.holes||[]).map(r=>r.slice(0,-1).map(p=>localPoint(p,origin))),palette:buildingPalette(b.id)})).filter(b=>b.ring.length>=3&&nearRoute(b.ring,route,160));
  const paths=(data?.paths||[]).map(p=>({...p,points:p.points.map(point=>localPoint(point,origin,.04))})).filter(p=>nearRoute(p.points,route,180));
  const areas=(data?.areas||[]).map(a=>({...a,ring:a.ring.slice(0,-1).map(p=>localPoint(p,origin,.01))})).filter(a=>nearRoute(a.ring,route,220));
  const trees=(data?.trees||[]).map(t=>({...t,point:localPoint(t.point,origin)})).filter(t=>nearRoute([t.point],route,150)).slice(0,600);
  const xs=route.map(p=>p.x),zs=route.map(p=>p.z);
  return {origin,route,buildings,paths,areas,trees,bounds:{west:Math.min(...xs)-280,east:Math.max(...xs)+280,south:Math.min(...zs)-280,north:Math.max(...zs)+280},hasScenery:buildings.length>0};
}
export function ribbon(a,b,width,y=.05) {
  const dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz);
  if(length<.01)return null;
  const nx=-dz/length*width/2,nz=dx/length*width/2;
  return [{x:a.x+nx,y,z:a.z+nz},{x:b.x+nx,y,z:b.z+nz},{x:b.x-nx,y,z:b.z-nz},{x:a.x-nx,y,z:a.z-nz}];
}
