import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
const get = path => readFile(path,'utf8');
const [page,app,worker]=await Promise.all(['src/index.html','src/app.js','src/worker.js'].map(get));
await Promise.all(['dist/server','dist/.openai'].map(path=>mkdir(path,{recursive:true})));
await writeFile('dist/server/index.js','const PAGE='+JSON.stringify(page)+';\nconst APP='+JSON.stringify(app)+';\n'+worker);
await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
