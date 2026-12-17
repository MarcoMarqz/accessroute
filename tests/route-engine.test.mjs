import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildGraph,solveRoute,MinHeap} from '../assets/route-engine.mjs';
import {findCampusPlaces} from '../assets/data-store.mjs';
const campus={bounds:[-1,-1,1,1],short_name:'Test'};
const path=(points,kind='footway',extra={})=>({points,kind,...extra});
const a=[0,0],b=[.001,0],c=[.001,.001],d=[0,.001];
test('heap pops the cheapest entry across insertions',()=>{const q=new MinHeap();[9,2,8,1,5,0,4,3,7,6].forEach(n=>q.push(n,n));assert.deepEqual(Array.from({length:10},()=>q.pop().node),[0,1,2,3,4,5,6,7,8,9]);assert.equal(q.pop(),null);});
test('route follows connected paths, avoiding mapped stairs when requested',()=>{
 const scene={paths:[path([a,b,c]),path([a,c],'steps')]};
 const noSteps=solveRoute(buildGraph(scene,campus,'wheelchair'),a,c),walking=solveRoute(buildGraph(scene,campus,'foot-walking'),a,c,'foot-walking');
 assert.ok(noSteps.distance_m>walking.distance_m);assert.ok(noSteps.geometry.some(p=>p[0]===b[0]&&p[1]===b[1]));assert.equal(noSteps.is_preview,true);
});
test('endpoints snap onto segments without walking to the wrong endpoint first',()=>{
 const route=solveRoute(buildGraph({paths:[path([a,b])]},campus),[.0002,.00001],[.0007,.00001]);assert.equal(route.geometry.length,2);assert.ok(Math.abs(route.distance_m-55.6)<1);assert.ok(route.snapped_start_m<3);
});
test('disconnected paths do not produce an invented straight line',()=>{const graph=buildGraph({paths:[path([a,b]),path([d,c])]},campus);assert.throws(()=>solveRoute(graph,a,d),/not connected/);});
test('restricted paths and outside-campus destinations are rejected',()=>{
 const graph=buildGraph({paths:[path([a,b],'footway',{access:'private'}),path([d,c])]},campus);assert.equal(graph.segments.length,1);assert.throws(()=>solveRoute(graph,[2,2],d),/inside/);assert.throws(()=>solveRoute(graph,[.01,.01],d),/closer/);
});
test('same-place requests explain that two places are needed',()=>{assert.throws(()=>solveRoute(buildGraph({paths:[path([a,b])]},campus),a,a),/different/);});
const campuses=JSON.parse(await readFile(new URL('../data/campuses.json',import.meta.url)));
for(const item of campuses)test(`${item.short_name} has a usable bundled path graph and building search`,async()=>{
 const scene=JSON.parse(await readFile(new URL(`../data/scenes/${item.id}.json`,import.meta.url))),graph=buildGraph(scene,item);assert.ok(graph.segments.length>50);
 const segment=graph.segments.find(s=>s.length>8),route=solveRoute(graph,graph.coordinates[segment.from],graph.coordinates[segment.to]);assert.ok(route.distance_m>0);assert.ok(route.geometry.every(p=>p.every(Number.isFinite)));
 const named=scene.buildings.find(b=>b.name&&findCampusPlaces(scene,item,b.name).length);assert.ok(named);assert.ok(findCampusPlaces(scene,item,named.name).length>0);
});
test('IU named campus route connects Luddy to Wells Library',async()=>{
 const item=campuses[0],scene=JSON.parse(await readFile(new URL('../data/scenes/iu-bloomington.json',import.meta.url))),start=findCampusPlaces(scene,item,'Luddy')[0],end=findCampusPlaces(scene,item,'Wells')[0];assert.ok(start&&end);
 const route=solveRoute(buildGraph(scene,item),[start.lon,start.lat],[end.lon,end.lat]);assert.ok(route.distance_m>100);assert.ok(route.geometry.length>5);
});
