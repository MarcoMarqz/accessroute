import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,stat} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
test('entry point uses project-relative local scripts and styles',async()=>{
 const html=await readFile(new URL('index.html',root),'utf8');for(const [,ref]of html.matchAll(/(?:src|href)="([^"#]+)"/g)){if(ref.startsWith('https:'))continue;assert.ok(ref.startsWith('./'),ref);if(ref!=='./')assert.ok((await stat(new URL(ref,root))).isFile());}assert.ok(html.includes('family=Lexend'));assert.ok(!html.includes('btn-profile'));
});
test('public modules avoid server endpoints and root-relative paths',async()=>{
 for(const name of await readdir(new URL('assets/',root))){if(!/\.(m?js)$/.test(name))continue;const code=await readFile(new URL(`assets/${name}`,root),'utf8');assert.ok(!/['"`]\/(?:api|static|health)\b/.test(code),name);}
 const scene=await readFile(new URL('assets/scene-data.mjs',root),'utf8');assert.ok(scene.includes('import.meta.url'));
});
test('Pages workflow deploys only the static build',async()=>{const text=await readFile(new URL('.github/workflows/pages.yml',root),'utf8');assert.ok(text.includes('path: dist'));assert.ok(text.includes('workflow_dispatch:'));const build=await readFile(new URL('scripts/build.mjs',root),'utf8');assert.ok(build.includes("['index.html','assets','data']"));});
