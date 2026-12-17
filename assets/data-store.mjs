const cached = new Map();
export function readJSON(url) {
  const key=String(url);
  if(!cached.has(key)) cached.set(key,fetch(url).then(async response=>{
    if(!response.ok)throw new Error('Campus data could not load. Check your connection and try again.');
    return response.json();
  }).catch(error=>{cached.delete(key);throw error;}));
  return cached.get(key);
}
export const loadCampuses=()=>readJSON(new URL('../data/campuses.json',import.meta.url));
export function insideCampus(campus,lat,lon){
  const [w,s,e,n]=campus.bounds;
  return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=s&&lat<=n&&lon>=w&&lon<=e;
}
export function findCampusPlaces(scene,campus,query){
  const words=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  if(!words.length)return [];
  return scene.buildings.filter(b=>b.name&&words.every(word=>b.name.toLocaleLowerCase().includes(word))).map(b=>{
    const ring=b.ring.slice(0,-1);
    return {lat:ring.reduce((v,p)=>v+p[1]/ring.length,0),lon:ring.reduce((v,p)=>v+p[0]/ring.length,0),label:b.name,id:b.id,context:campus.short_name};
  }).filter(p=>insideCampus(campus,p.lat,p.lon)).sort((a,b)=>a.label.length-b.label.length||a.label.localeCompare(b.label)).slice(0,7);
}
