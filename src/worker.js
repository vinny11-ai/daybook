const privateHeaders = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (data,status=200) => Response.json(data,{status,headers:privateHeaders});
const rejected = status => json({error:status},status);
const idPattern = /^[a-zA-Z0-9_-]{1,64}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const validDate = v => typeof v==='string' && datePattern.test(v) && Number.isFinite(Date.parse(v)) && new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const string = (v,length) => typeof v==='string' && v.length<=length && !!v.trim();
const validAmount = v => Number.isSafeInteger(v) && v>0 && v<=99999999900;
const types = ['income','personal','business'];
const unique = records => new Set(records.map(r=>r.id)).size===records.length;
const emptyLedger = () => ({jobs:[],entries:[],subscriptions:[]});
function validate(data){
 if(!data || !Array.isArray(data.jobs) || !Array.isArray(data.entries) || !Array.isArray(data.subscriptions))return false;
 if(data.jobs.length>250||data.entries.length>20000||data.subscriptions.length>1000)return false;
 if(!data.jobs.every(j=>j&&typeof j.id==='string'&&idPattern.test(j.id)&&string(j.name,90)))return false;
 const jobs=new Set(data.jobs.map(j=>j.id));
 if(!data.entries.every(r=>r&&typeof r.id==='string'&&idPattern.test(r.id)&&string(r.name,160)&&validDate(r.date)&&validAmount(r.cents)&&types.includes(r.type)&&string(r.category,60)&&(r.job===''||(r.type==='income'&&jobs.has(r.job)))))return false;
 if(!data.subscriptions.every(r=>r&&typeof r.id==='string'&&idPattern.test(r.id)&&string(r.name,160)&&validDate(r.date)&&validAmount(r.cents)&&['monthly','annual'].includes(r.cycle)&&types.slice(1).includes(r.type)))return false;
 return unique(data.jobs)&&unique(data.entries)&&unique(data.subscriptions);
}
async function accountPrefix(userId){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(userId));
 return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('')+'/';
}
async function listFiles(bucket,prefix){
 const {objects}=await bucket.list({prefix,include:['customMetadata'],limit:100});
 return objects.map(o=>({id:o.key.slice(prefix.length),name:o.customMetadata.name,size:o.size,date:o.uploaded.toISOString().slice(0,10)})).sort((a,b)=>b.date.localeCompare(a.date));
}
const sessionCookie='__Host-daybook';
const cookieFlags='; Path=/; HttpOnly; Secure; SameSite=Lax';
const authConfigured = env => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL||'')&&!!env.SUPABASE_PUBLISHABLE_KEY;
function supabase(env,path,options={}){
 return fetch(env.SUPABASE_URL+'/auth/v1/'+path,{...options,headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...options.headers}});
}
async function getUser(request,env){
 if(!authConfigured(env))return null;
 const token=request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-daybook=([A-Za-z0-9._-]+)(?:;|$)/)?.[1];
 if(!token)return null;
 const result=await supabase(env,'user',{headers:{Authorization:'Bearer '+token}});
 if(!result.ok){
  if(result.status>=500)throw Error('Identity provider unavailable');
  return null;
 }
 const {id,email}=await result.json();
 return typeof id==='string'&&id?{id,email}:null;
}
function sessionResponse(cookie){
 return Response.json({ok:true},{headers:{...privateHeaders,'Set-Cookie':cookie}});
}
async function authApi(request,env,url){
 if(url.pathname==='/api/auth/status'&&request.method==='GET')return json({enabled:authConfigured(env)});
 if(request.method!=='POST')return rejected(405);
 if(request.headers.get('Origin')!==url.origin)return rejected(403);
 if(url.pathname==='/api/auth/logout')return sessionResponse(sessionCookie+'='+cookieFlags+'; Max-Age=0');
 if(!authConfigured(env))return rejected(503);
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return rejected(415);
 const text=await request.text();
 if(text.length>1024)return rejected(413);
 let payload;
 try{payload=JSON.parse(text);}catch{return rejected(400);}
 const email=typeof payload?.email==='string'?payload.email.trim().toLowerCase():'';
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return rejected(400);
 if(url.pathname==='/api/auth/start'){
  const result=await supabase(env,'otp',{method:'POST',body:JSON.stringify({email,create_user:true})});
  return result.ok?json({ok:true}):rejected(result.status===429?429:502);
 }
 if(url.pathname==='/api/auth/verify'){
  const token=payload?.code;
  if(typeof token!=='string'||!/^\d{6,10}$/.test(token))return rejected(400);
  const result=await supabase(env,'verify',{method:'POST',body:JSON.stringify({email,token,type:'email'})});
  if(!result.ok)return rejected(result.status===429?429:result.status>=500?502:400);
  const {access_token,expires_in}=await result.json();
  if(!/^[A-Za-z0-9._-]+$/.test(access_token||'')||!Number.isInteger(expires_in)||expires_in<=0)return rejected(502);
  return sessionResponse(sessionCookie+'='+access_token+cookieFlags+'; Max-Age='+Math.min(expires_in,3600));
 }
 return rejected(404);
}
async function financeApi(request, env, url){
 const user=await getUser(request,env);
 if(!user)return rejected(401);
 if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return rejected(403);
 const bucket=env.BUCKET;
 if(!bucket)return rejected(503);
 const prefix=await accountPrefix(user.id), ledger=prefix+'ledger.json', filePrefix=prefix+'files/';
 if(url.pathname==='/api/ledger'){
  if(request.method==='GET'){
   const [object,files]=await Promise.all([bucket.get(ledger),listFiles(bucket,filePrefix)]);
   const data=object?await object.json():emptyLedger();
   return json({user:{email:user.email||''},version:object?.etag??0,data:{...emptyLedger(),...data,files}});
  }
  if(request.method==='PUT'){
   if(!request.headers.get('Content-Type')?.startsWith('application/json'))return rejected(415);
   if(Number(request.headers.get('Content-Length'))>6000000)return rejected(413);
   const body=await request.text();
   if(body.length>6000000)return rejected(413);
   let update;try{update=JSON.parse(body);}catch{return rejected(400);}
   const {version,data}=update??{};
   if(!validate(data)||(version!==0&&(typeof version!=='string'||!/^[a-f0-9]{32}$/.test(version))))return rejected(400);
   const record={jobs:data.jobs,entries:data.entries,subscriptions:data.subscriptions};
   const saved=await bucket.put(ledger,JSON.stringify(record),{onlyIf:version===0?{etagDoesNotMatch:'*'}:{etagMatches:version}});
   return saved?json({version:saved.etag}):rejected(409);
  }
  return rejected(405);
 }
 if(url.pathname==='/api/files'&&request.method==='POST'){
  if(Number(request.headers.get('Content-Length'))>10500000)return rejected(413);
  const form=await request.formData();
  const file=form.get('file');
  if(!(file instanceof File)||file.size<1||file.size>10485760||!string(file.name,220)||!/\.(csv|pdf)$/i.test(file.name))return rejected(400);
  if((await listFiles(bucket,filePrefix)).length>=100)return rejected(409);
  const key=crypto.randomUUID();
  await bucket.put(filePrefix+key,file.stream(),{customMetadata:{name:file.name}});
  return json({id:key},201);
 }
 const match=url.pathname.match(/^\/api\/files\/([a-zA-Z0-9_-]{1,64})$/);
 if(match){
  const key=filePrefix+match[1];
  if(request.method==='DELETE'){await bucket.delete(key);return json({deleted:true});}
  if(request.method==='GET'){
   const object=await bucket.get(key);
   if(!object)return rejected(404);
   return new Response(object.body,{headers:{...privateHeaders,'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(object.customMetadata.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}});
  }
  return rejected(405);
 }
 return rejected(404);
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname.startsWith('/api/')){
  try{return await (url.pathname.startsWith('/api/auth/')?authApi(request,env,url):financeApi(request,env,url));}catch(error){console.error(error.name);return rejected(500);}
 }
 const asset=url.pathname==='/'?['text/html; charset=utf-8',PAGE]:url.pathname==='/app.js'?['text/javascript; charset=utf-8',APP]:null;
 if(!asset||!['GET','HEAD'].includes(request.method))return new Response('Page missing',{status:404,headers:privateHeaders});
 return new Response(request.method==='HEAD'?null:asset[1],{headers:{...privateHeaders,'Content-Type':asset[0],'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; object-src 'none'; base-uri 'none'; form-action 'self'"}});
}};
