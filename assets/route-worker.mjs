import {buildGraph,solveRoute} from './route-engine.mjs';
const campuses=new Map(),graphs=new Map();
self.onmessage=({data})=>{
  const {id,type}=data;
  try{
    if(type==='init'){campuses.set(data.campus.id,{campus:data.campus,scene:data.scene});self.postMessage({id,result:true});return;}
    if(type==='route'){
      const key=`${data.campusId}:${data.profile}`;
      if(!graphs.has(key)){const entry=campuses.get(data.campusId);if(!entry)throw new Error('Campus data is still loading. Try again.');graphs.set(key,buildGraph(entry.scene,entry.campus,data.profile));}
      self.postMessage({id,result:solveRoute(graphs.get(key),data.start,data.end,data.profile)});
    }
  }catch(error){self.postMessage({id,error:error.message});}
};
