import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';

const url=process.env.SUPABASE_URL||'';
const key=process.env.SUPABASE_PUBLISHABLE_KEY||'';
if((url||key)&&(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)||!/^sb_publishable_[\w-]+$/.test(key))){
 throw Error('Set a Supabase project URL and a publishable key. Never use a service-role or secret key.');
}
if(process.env.GITHUB_ACTIONS==='true'&&(!url||!key)){
 throw Error('Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the repository before publishing.');
}
const output='pages-build';
await mkdir(output,{recursive:true});
const csp="default-src 'none'; script-src 'self'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src "+(url||"'none'")+"; base-uri 'none'; form-action 'none'";
const html=(await readFile('src/index.html','utf8')).replace('<head>','<head><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="'+csp+'">');
await Promise.all([
 writeFile(output+'/index.html',html.replace('<script src="/app.js" defer></script>',
  '<script src="./pages-config.js" defer></script><script src="./pages-api.js" defer></script><script src="./app.js" defer></script>')),
 writeFile(output+'/pages-config.js','window.daybookConfig='+JSON.stringify({url,key})+';\n'),
 copyFile('src/app.js',output+'/app.js'),
 copyFile('src/pages-api.js',output+'/pages-api.js'),
 writeFile(output+'/.nojekyll','')
]);
