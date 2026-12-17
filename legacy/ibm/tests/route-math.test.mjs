import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoute,sampleRoute,projectPoint,stepAtPosition} from '../static/route-math.mjs';
const close = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-6, `${actual} != ${expected}`);

test('slider follows distance, not vertex count, on uneven route segments', () => {
  const route=prepareRoute([[0,0],[.001,0],[.01,0]]);
  close(sampleRoute(route,.5).lon,.005);
  close(sampleRoute(route,.25).lon,.0025);
});
test('scrub forward and backward and include the exact destination', () => {
  const route=prepareRoute([[0,0,100],[.001,0,110],[.01,0,120]]);
  close(sampleRoute(route,.8).lon,.008);
  close(sampleRoute(route,.1).lon,.001);
  close(sampleRoute(route,1).lon,.01);
  close(sampleRoute(route,0).lon,0);
  close(sampleRoute(route,1).elevation,120);
});
test('slider clamps out-of-range input and handles duplicate points', () => {
  const route=prepareRoute([[0,0],[0,0],[.01,0],[.01,0]]);
  close(sampleRoute(route,-1).lon,0);
  close(sampleRoute(route,2).lon,.01);
  assert.ok(Number.isFinite(sampleRoute(route,1).elevation));
});
test('zero-distance and malformed geometry do not generate broken cameras', () => {
  for(const geometry of [[],[[0,0]],[[0,0],[0,0]],[[0,0],[NaN,0]]]) assert.throws(()=>prepareRoute(geometry));
});
test('projection preserves measured elevation and north/south orientation', () => {
  const p=projectPoint({lon:0,lat:.001,elevation:105},[0,0],100);
  close(p.y,5.25); assert.ok(p.z<0); close(p.x,0);
});
test('step instructions track original waypoints and final arrival', () => {
  const steps=[{instruction:'Start',way_points:[0,2]},{instruction:'Turn',way_points:[2,3]},{instruction:'Arrive',way_points:[3,3]}];
  assert.equal(stepAtPosition(steps,{index:1,progress:.2}).instruction,'Start');
  assert.equal(stepAtPosition(steps,{index:2,progress:.8}).instruction,'Turn');
  assert.equal(stepAtPosition(steps,{index:2,progress:1}).instruction,'Arrive');
});
