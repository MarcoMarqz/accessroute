import {cp,mkdir,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),destination=path.join(root,'dist');
await rm(destination,{recursive:true,force:true});await mkdir(destination,{recursive:true});
for(const name of ['index.html','assets','data'])await cp(path.join(root,name),path.join(destination,name),{recursive:true});
for (const photo of ['iu.jpg','purdue.jpg','butler.jpg']) await cp(path.join(root,photo),path.join(destination,photo));
await writeFile(path.join(destination,'.nojekyll'),'');
console.log('Built static app in dist/ (legacy IBM server excluded).');
