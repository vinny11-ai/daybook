import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const portFlag=process.argv.indexOf('--port');
const port=Number(portFlag<0?process.env.PORT||3000:process.argv[portFlag+1]);
createServer(async (req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/api/ledger'){res.writeHead(401);return res.end();}
 if(path==='/signin-with-chatgpt'||path==='/signout-with-chatgpt'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<title>Daybook preview</title><p>This mockup uses sample data. Sign-in is available on the published Site.</p><a href="/">Return to Daybook</a>');
 }
 const asset=path==='/'?['index.html','text/html']:path==='/app.js'?['app.js','text/javascript']:null;
 if(!asset){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8'});
 res.end(await readFile(new URL('./src/'+asset[0],import.meta.url)));
}).listen(port,'0.0.0.0',()=>console.log('Daybook mockup on '+port));
