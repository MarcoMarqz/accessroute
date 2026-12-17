import test from 'node:test';
import assert from 'node:assert/strict';
import {makeWorld,ribbon} from '../static/scene-data.mjs';
import {buildSurfaces,paintWorld} from '../static/campus-world.mjs';
const geometry=[[-86.52,39.17],[-86.519,39.17]];
const data={buildings:[{id:'near',name:'Campus hall',ring:[[-86.52,39.17],[-86.52,39.1701],[-86.5199,39.1701],[-86.5199,39.17],[-86.52,39.17]],holes:[],height_m:12,height_estimated:true},{id:'far',ring:[[-86,40],[-86,40.1],[-85.9,40.1],[-86,40]],holes:[],height_m:10}],paths:[],trees:[],areas:[]};
test('world uses mapped footprints, filters distant buildings and retains estimated height',()=>{
 const world=makeWorld(data,geometry);
 assert.equal(world.buildings.length,1);assert.equal(world.buildings[0].id,'near');assert.equal(world.buildings[0].height_m,12);
 assert.equal(world.buildings[0].ring[0].x,0);assert.equal(world.hasScenery,true);
});
test('path ribbon has real width and does not create invalid geometry for duplicate points',()=>{
 const ring=ribbon({x:0,z:0},{x:10,z:0},4);
 assert.equal(Math.abs(ring[0].z-ring[3].z),4);assert.equal(ribbon({x:0,z:0},{x:0,z:0},4),null);
});
test('camera clipping keeps campus and walk-through drawing finite',()=>{
 const world=makeWorld(data,geometry),surfaces=buildSurfaces(world),coordinates=[];
 const context={createLinearGradient:()=>({addColorStop(){}}),fillRect(...v){coordinates.push(...v);},beginPath(){},moveTo(...v){coordinates.push(...v);},lineTo(...v){coordinates.push(...v);},closePath(){},fill(){},stroke(){},arc(...v){coordinates.push(...v);},measureText:()=>({width:60}),fillText(){}};
 for(const eye of [{x:0,y:3,z:1},{x:-20,y:28,z:10}])paintWorld(context,{world,surfaces,eye,target:{x:10,y:1,z:0},position:{x:0,y:0,z:0},width:780,height:400});
 assert.ok(coordinates.length>50);assert.ok(coordinates.every(Number.isFinite));
});
