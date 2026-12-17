let worker,serial=0;
const pending=new Map(),initialized=new Map();
function request(message){
  if(!worker){
    worker=new Worker(new URL('./route-worker.mjs',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{const entry=pending.get(data.id);if(!entry)return;clearTimeout(entry.timer);pending.delete(data.id);data.error?entry.reject(new Error(data.error)):entry.resolve(data.result);};
    worker.onerror=()=>{for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(new Error('Route planning could not start. Reload the page and try again.'));}pending.clear();initialized.clear();worker?.terminate();worker=null;};
  }
  return new Promise((resolve,reject)=>{const id=++serial;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Route planning took too long. Try another pair of campus places.'));},15000);pending.set(id,{resolve,reject,timer});worker.postMessage({id,...message});});
}
export async function computeRoute(campus,scene,start,end,profile){
  if(!initialized.has(campus.id))initialized.set(campus.id,request({type:'init',campus,scene}).catch(error=>{initialized.delete(campus.id);throw error;}));
  await initialized.get(campus.id);
  return request({type:'route',campusId:campus.id,start:[start.lon,start.lat],end:[end.lon,end.lat],profile});
}
