'use strict';
(() => {
 const {url,key}=window.daybookConfig;
 const configured=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)&&/^sb_publishable_[\w-]+$/.test(key);
 const storageKey='daybook.session.'+url;
 const fragment=new URLSearchParams(window.location.hash.slice(1));
 if(fragment.has('access_token')||fragment.has('error_code')){
  window.history.replaceState(null,'',window.location.pathname+window.location.search);
 }

 const bucket='daybook-statements';
 const json=(value,status=200)=>Response.json(value,{status});
 let session;
 try{session=JSON.parse(sessionStorage.getItem(storageKey));}catch{session=null;}
 function store(value){
  session=value;
  if(value)sessionStorage.setItem(storageKey,JSON.stringify(value));
  else sessionStorage.removeItem(storageKey);
 }
 const send=(path,{method='GET',body,token,headers={}}={})=>fetch(url+path,{
  method,cache:'no-store',
  headers:{apikey:key,...(token?{Authorization:'Bearer '+token}:{}),...(body&&typeof body==='string'?{'Content-Type':'application/json'}:{}),...headers},
  body
 });
 let refresh;
 async function getSession(){
  if(!session?.access_token)return null;
  if(session.expires_at>Date.now()/1000+30)return session;
  if(!refresh){
   refresh=(async()=>{
    const result=await send('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});
    if(result.ok)store(await result.json());
    else if(result.status<500)store(null);
    else throw Error('Email sign-in is temporarily unavailable.');
    return session;
   })().finally(()=>{refresh=null;});
  }
  return refresh;
 }
 async function auth(path,body){
  if(path==='status')return json({enabled:configured,method:'password'});
  if(!configured)return json({},503);
  if(path==='login'||path==='signup'){
   const signup=path==='signup';
   const redirect=encodeURIComponent(new URL('./',window.location.href).href);
   const route=signup?'/auth/v1/signup?redirect_to='+redirect:'/auth/v1/token?grant_type=password';
   const response=await send(route,{method:'POST',body:JSON.stringify({email:body.email,password:body.password})});
   if(!response.ok){
    const error=await response.json().catch(()=>({}));
    return json({code:error.error_code},response.status);
   }
   const result=await response.json();
   if(result.access_token&&result.user?.id){
    store(result);
    return json({signedIn:true});
   }
   return signup?json({signedIn:false}):json({},502);
  }
  if(path==='logout'){
   const active=await getSession();
   if(active)await send('/auth/v1/logout?scope=local',{method:'POST',token:active.access_token}).catch(()=>{});
   store(null);
   return json({ok:true});
  }
  return json({},404);
 }
 const objectKey=(uid,name)=>encodeURIComponent(uid)+'/'+encodeURIComponent(name);
 const fileName=name=>name.slice(37);
 async function files(call,uid){
  const result=await call('/storage/v1/object/list/'+bucket,{method:'POST',body:JSON.stringify({prefix:uid,limit:100,sortBy:{column:'created_at',order:'desc'}})});
  if(!result.ok)throw Error('Could not load private statements.');
  return (await result.json()).filter(item=>item.id).map(item=>({
   id:item.name,name:fileName(item.name),size:item.metadata?.size||0,date:item.created_at.slice(0,10)
  }));
 }
 window.daybookRequest=async (path,{method='GET',body}={})=>{
  if(path.startsWith('/api/auth/'))return auth(path.slice(10),body?JSON.parse(body):{});
  const active=await getSession();
  if(!active?.user?.id)return json({},401);
  const uid=active.user.id;
  const call=(route,options)=>send(route,{...options,token:active.access_token});
  const ledger='/rest/v1/daybook_ledgers';
  const owned=ledger+'?owner_id=eq.'+encodeURIComponent(uid);
  if(path==='/api/ledger'&&method==='GET'){
   const result=await call(owned+'&select=version,data');
   if(!result.ok)return result;
   const [saved]=await result.json();
   return json({user:{email:active.user.email},version:saved?.version??0,data:{
    jobs:[],entries:[],subscriptions:[],...saved?.data,files:await files(call,uid)
   }});
  }
  if(path==='/api/ledger'&&method==='PUT'){
   const {version,data:{jobs,entries,subscriptions}}=JSON.parse(body);
   const data={jobs,entries,subscriptions};
   const first=version===0;
   const result=await call(first?ledger:owned+'&version=eq.'+version,{
    method:first?'POST':'PATCH',headers:{Prefer:'return=representation'},
    body:JSON.stringify({...(first?{owner_id:uid}:{}),version:version+1,data})
   });
   if(!result.ok)return result;
   const [saved]=await result.json();
   return saved?json({version:saved.version}):json({},409);
  }
  if(path==='/api/files'&&method==='POST'){
   const file=body.get('file');
   const extension=file?.name.match(/\.(pdf|csv)$/i)?.[1].toLowerCase();
   if(!extension||file.size<1||file.size>10485760||(await files(call,uid)).length>=100)return json({},400);
   const filename=file.name.slice(0,-4).replace(/[^\w .()-]/g,'_').slice(0,150)+'.'+extension;
   const name=crypto.randomUUID()+'-'+filename;
   return call('/storage/v1/object/'+bucket+'/'+objectKey(uid,name),{
    method:'POST',body:file,headers:{'Content-Type':extension==='pdf'?'application/pdf':'text/csv','Cache-Control':'no-store'}
   });
  }
  if(path.startsWith('/api/files/')){
   const name=decodeURIComponent(path.slice(11));
   if(!/^[a-f0-9-]{36}-[\w .()-]+\.(pdf|csv)$/i.test(name))return json({},400);
   if(method==='DELETE')return call('/storage/v1/object/'+bucket,{
    method:'DELETE',body:JSON.stringify({prefixes:[uid+'/'+name]})
   });
   return call('/storage/v1/object/authenticated/'+bucket+'/'+objectKey(uid,name));
  }
  return json({},404);
 };
})();
