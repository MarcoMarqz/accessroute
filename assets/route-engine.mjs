import {distanceBetween} from './route-math.mjs';
import {insideCampus} from './data-store.mjs';
const FACTORS={footway:1,path:1.1,pedestrian:1,living_street:1.2,residential:1.7,service:1.6,cycleway:1.3,steps:1.2};
const keyFor=p=>p.map(n=>Number(n.toFixed(7))).join(',');
export class MinHeap{
  constructor(){this.items=[];}
  push(node,cost){
    const entry={node,cost};let i=this.items.length;this.items.push(entry);
    while(i){const parent=(i-1)>>1;if(this.items[parent].cost<=cost)break;this.items[i]=this.items[parent];i=parent;}this.items[i]=entry;
  }
  pop(){
    if(!this.items.length)return null;
    const first=this.items[0],last=this.items.pop();
    if(this.items.length){let i=0;while(true){let next=i*2+1;if(next>=this.items.length)break;if(next+1<this.items.length&&this.items[next+1].cost<this.items[next].cost)next++;if(this.items[next].cost>=last.cost)break;this.items[i]=this.items[next];i=next;}this.items[i]=last;}
    return first;
  }
}
export function buildGraph(scene,campus,profile='wheelchair'){
  const keys=new Map(),coordinates=[],edges=[],segments=[];
  const nodeFor=raw=>{const key=keyFor(raw);if(!keys.has(key)){keys.set(key,coordinates.length);coordinates.push(key.split(',').map(Number));edges.push([]);}return keys.get(key);};
  for(const path of scene.paths){
    if(!(path.kind in FACTORS)||(profile==='wheelchair'&&path.kind==='steps'))continue;
    if(['no','private'].includes(path.access)||path.foot==='no'||(profile==='wheelchair'&&path.wheelchair==='no'))continue;
    for(let i=1;i<path.points.length;i++){
      const a=path.points[i-1],b=path.points[i];
      if(!insideCampus(campus,a[1],a[0])||!insideCampus(campus,b[1],b[0]))continue;
      const from=nodeFor(a),to=nodeFor(b);if(from===to)continue;
      const length=distanceBetween(coordinates[from],coordinates[to]),factor=FACTORS[path.kind];
      edges[from].push({node:to,cost:length*factor});edges[to].push({node:from,cost:length*factor});
      segments.push({from,to,length,factor});
    }
  }
  return {coordinates,edges,segments,campus};
}
export function snapToGraph(graph,point){
  let best=null;const scale=Math.cos(point[1]*Math.PI/180);
  for(const segment of graph.segments){
    const a=graph.coordinates[segment.from],b=graph.coordinates[segment.to];
    const dx=(b[0]-a[0])*scale,dy=b[1]-a[1],denominator=dx*dx+dy*dy;if(!denominator)continue;
    const t=Math.max(0,Math.min(1,((point[0]-a[0])*scale*dx+(point[1]-a[1])*dy)/denominator));
    const coordinate=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],distance=distanceBetween(point,coordinate);
    if(!best||distance<best.distance)best={...segment,t,coordinate,distance};
  }
  if(!best||best.distance>100)throw new Error('Choose a place closer to a mapped campus path.');
  return best;
}
export function solveRoute(graph,start,end,profile='wheelchair'){
  for(const p of [start,end])if(!insideCampus(graph.campus,p[1],p[0]))throw new Error('Choose locations inside your selected campus area.');
  const first=snapToGraph(graph,start),last=snapToGraph(graph,end);
  const source=graph.coordinates.length,target=source+1;
  const extra=new Map([[source,[]],[target,[]]]),point=node=>node===source?first.coordinate:node===target?last.coordinate:graph.coordinates[node];
  const connect=(a,b,cost)=>{if(!extra.has(a))extra.set(a,[]);if(!extra.has(b))extra.set(b,[]);extra.get(a).push({node:b,cost});extra.get(b).push({node:a,cost});};
  for(const [node,snapped] of [[source,first],[target,last]]){connect(node,snapped.from,snapped.t*snapped.length*snapped.factor);connect(node,snapped.to,(1-snapped.t)*snapped.length*snapped.factor);}
  if((first.from===last.from&&first.to===last.to)||(first.from===last.to&&first.to===last.from))connect(source,target,distanceBetween(first.coordinate,last.coordinate)*first.factor);
  const costs=new Map([[source,0]]),previous=new Map(),closed=new Set(),queue=new MinHeap();queue.push(source,0);
  let reached=false;
  while(queue.items.length){
    const {node}=queue.pop();if(closed.has(node))continue;closed.add(node);
    if(node===target){reached=true;break;}
    for(const edge of [...(graph.edges[node]||[]),...(extra.get(node)||[])]){
      const cost=costs.get(node)+edge.cost;
      if(cost<(costs.get(edge.node)??Infinity)){costs.set(edge.node,cost);previous.set(edge.node,node);queue.push(edge.node,cost+distanceBetween(point(edge.node),last.coordinate));}
    }
  }
  if(!reached)throw new Error('These campus paths are not connected. Try a different starting point or destination.');
  const chain=[target];while(chain.at(-1)!==source)chain.push(previous.get(chain.at(-1)));
  const geometry=[];
  for(const node of chain.reverse()){const coordinate=point(node);if(!geometry.length||distanceBetween(geometry.at(-1),coordinate)>.02)geometry.push([...coordinate]);}
  if(geometry.length<2)throw new Error('Choose two different places along the campus paths.');
  const distance=geometry.slice(1).reduce((sum,p,i)=>sum+distanceBetween(geometry[i],p),0);
  return {profile,geometry,distance_m:distance,duration_s:distance/1.2,elevation_gain_m:0,elevation_loss_m:0,
    is_preview:true,routing_source:'bundled-campus-map',snapped_start_m:Math.round(first.distance),snapped_end_m:Math.round(last.distance),
    warnings:['Map-based preview. Accessibility and current conditions are unverified.'],
    steps:[{instruction:'Follow the highlighted campus path.',name:'Campus path preview',distance_m:distance,way_points:[0,geometry.length-1]},
      {instruction:'Arrive at the nearest mapped path to your destination.',name:'',distance_m:0,way_points:[geometry.length-1,geometry.length-1]}]};
}
