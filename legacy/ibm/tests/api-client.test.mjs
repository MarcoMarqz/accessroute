import test from 'node:test';
import assert from 'node:assert/strict';
import {requestJson,ConnectionError} from '../static/api-client.mjs';

test('unreachable preview produces an actionable connection error instead of Failed to fetch', async () => {
  await assert.rejects(requestJson('/api/campuses',{},async()=>{throw new TypeError('Failed to fetch');}),error=>error instanceof ConnectionError && error.message.includes('Reconnect'));
});
test('timed-out requests can recover without leaving the request pending', async () => {
  const fetcher=(_,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))));
  await assert.rejects(requestJson('/health',{timeoutMs:5},fetcher),error=>error instanceof ConnectionError && error.message.includes('timed out'));
});
test('provider errors preserve the useful API explanation and never retry POST', async () => {
  let calls=0;
  await assert.rejects(requestJson('/api/route/directions',{method:'POST'},async()=>{calls++;return new Response(JSON.stringify({detail:'Add your ORS_API_KEY to .env.'}),{status:502});}),/ORS_API_KEY/);
  assert.equal(calls,1);
});
test('unexpected HTML is a response error, not a disconnected network', async () => {
  await assert.rejects(requestJson('/health',{},async()=>new Response('<html>Preview starting</html>',{status:200})),error=>!(error instanceof ConnectionError)&&error.message.includes('unexpected response'));
});
test('a new request can succeed after a network interruption', async () => {
  let online=false;
  const fetcher=async()=>{if(!online)throw new TypeError('Failed to fetch');return new Response(JSON.stringify({status:'ok'}));};
  await assert.rejects(requestJson('/health',{},fetcher),ConnectionError);
  online=true;
  assert.deepEqual(await requestJson('/health',{},fetcher),{status:'ok'});
});
