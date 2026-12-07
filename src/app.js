'use strict';
const request = window.daybookRequest || window.fetch.bind(window);
const $ = id => document.getElementById(id);
const escapeHTML = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths = {
 logo:'<path d="M4 18V6m0 12h16M8 14l4-4 3 2 5-6"/>', home:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>', list:'<path d="M4 6h16M4 12h16M4 18h16"/>', job:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12a23 23 0 0 0 18 0"/>', spend:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/>', file:'<path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6"/>', star:'<path d="M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10z"/>', plus:'<path d="M12 5v14M5 12h14"/>', up:'<path d="m5 15 5-5 4 4 5-8m-5 0h5v5"/>', down:'<path d="m5 8 5 5 4-4 5 8m-5 0h5v-5"/>', bank:'<path d="m3 8 9-5 9 5M3 9h18M5 11v7m7-7v7m7-7v7M3 21h18"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[name]+'</svg>';
const pages = [['Home','home'],['Transactions','list'],['Jobs & income','job'],['Business spending','spend'],['Statements','file'],['Organizer','star'],['Subscriptions','spend']];
const blank = () => ({jobs:[], entries:[], files:[], subscriptions:[]});
const today = () => {const d=new Date(); return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,10);};
const iso = (y,m,d=1) => [y,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-');
const money = cents => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
const prettyDate = d => new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
const categories = ['Salary','Freelance','Software','Marketing','Travel','Meals','Office','Utilities','Groceries','Other','Uncategorized'];
const id = () => crypto.randomUUID();
const total = rows => rows.reduce((sum,r)=>sum+r.cents,0);
const sample = blank();
sample.jobs = [{id:'studio',name:'Northline Studio'},{id:'freelance',name:'Freelance design'},{id:'market',name:'Weekend shifts'}];
const dateNow = new Date();
for(let i=0;i<=dateNow.getMonth();i++){
 const m=i+1, y=dateNow.getFullYear();
 const rows=[['Northline Studio payroll',420000,'income','Salary','studio'],['Client design invoice',102500+(i%4)*18000,'income','Freelance','freelance'],['Weekend shift pay',37000+(i%3)*9000,'income','Salary','market'],['Office rent',85000,'business','Office'],['Adobe Creative Cloud',6499,'business','Software'],['Google Ads',21200+(i%3)*8400,'business','Marketing'],['Household expenses',150300+i*4100,'personal','Other'],['Coffee with client',3200,'business','Uncategorized']];
 rows.forEach(([name,cents,type,category,job],j)=>{const date=iso(y,m,j*3+1);if(date<=today())sample.entries.push({id:'s'+i+'-'+j,name,cents,type,category,job,date});});
}
sample.subscriptions = [{id:'sample-adobe',name:'Adobe Creative Cloud',date:iso(dateNow.getFullYear(),dateNow.getMonth()+1,21),cents:6499,cycle:'monthly',type:'business'},{id:'sample-stream',name:'Streaming plan',date:iso(dateNow.getFullYear(),dateNow.getMonth()+2>12?1:dateNow.getMonth()+2,5),cents:1599,cycle:'monthly',type:'personal'}];
let wheelCategory = '';
const demoOnly = new URLSearchParams(location.search).get('demo')==='1';
let emailSignIn = false;
let signInMethod = 'code';
let data = sample, user = null, demo = true, page = 0, period = 'ytd', search = '', version = 0, busy = false;
const dialog = $('dialog');
const button = (label,action,style='',glyph='') => '<button type="button" class="btn '+style+'" data-action="'+action+'">'+(glyph?icon(glyph):'')+label+'</button>';
function flash(message){
 for(const notice of [$('notice'),$('site-notice')]){
  notice.textContent=message;
  notice.hidden=!message;
 }
}
function renderRoute(){
 const dashboard=demoOnly||location.hash==='#dashboard';
 $('landing').hidden=dashboard;
 $('workspace').hidden=!dashboard;
 document.title=demoOnly?'Demo | Daybook':dashboard?'Dashboard | Daybook':'Daybook | Personal and Business Finance';
}
window.addEventListener('hashchange',renderRoute);
function heading(title,copy,extra=''){return '<div class="intro"><div><h1>'+title+'</h1><p>'+copy+'</p></div>'+extra+'</div>';}
function scope(){
 const now=today();
 return data.entries.filter(r=>period==='all'||(r.date<=now&&r.date.startsWith(now.slice(0,period==='month'?7:4))));
}
function titleFor(r){return data.jobs.find(j=>j.id===r.job)?.name || ({income:'Income',personal:'Personal',business:'Business'})[r.type];}
function table(rows,editable=false){
 if(!rows.length)return '<p class="empty">No transactions here yet.</p>';
 return '<div class="table"><table><thead><tr><th>Description</th><th>Date</th><th>Category</th><th class="amount">Amount</th>'+(editable?'<th>Actions</th>':'')+'</tr></thead><tbody>'+rows.map(r=>'<tr><td><strong>'+escapeHTML(r.name)+'</strong><br><small class="muted">'+escapeHTML(titleFor(r))+'</small></td><td>'+prettyDate(r.date)+'</td><td><span class="tag">'+escapeHTML(r.category)+'</span></td><td class="amount '+(r.type==='income'?'positive':'')+'">'+(r.type==='income'?'+':'−')+money(r.cents)+'</td>'+(editable?'<td><button class="link" data-action="edit" data-id="'+escapeHTML(r.id)+'">Edit</button> <button class="link" data-action="delete" data-id="'+escapeHTML(r.id)+'">Delete</button></td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
const recent = rows => [...rows].sort((a,b)=>b.date.localeCompare(a.date));
function stat(label, value, sub, glyph){return '<article class="card stat"><div class="stat-label">'+label+'<span class="stat-icon">'+icon(glyph)+'</span></div><strong>'+money(value)+'</strong><small>'+sub+'</small></article>';}
function chart(rows){
 const last=new Date(), months=Array.from({length:6},(_,i)=>new Date(last.getFullYear(),last.getMonth()-5+i,1));
 const points=months.map(m=>{const prefix=iso(m.getFullYear(),m.getMonth()+1).slice(0,7);const group=rows.filter(r=>r.date.startsWith(prefix));return [total(group.filter(r=>r.type==='income')),total(group.filter(r=>r.type!=='income'))];});
 const ceiling=Math.max(100000,Math.ceil(Math.max(...points.flat())/100000)*100000);
 const ticks=[1,.75,.5,.25,0].map(r=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:1}).format(ceiling*r/100));
 return '<div class="chart"><div class="ticks">'+ticks.map(t=>'<span>'+t+'</span>').join('')+'</div><div class="bars">'+points.map(([inc,exp],i)=>'<div class="bar-pair" title="'+months[i].toLocaleDateString('en-US',{month:'long'})+' · Income '+money(inc)+' · Spending '+money(exp)+'"><div class="bar" style="--h:'+100*inc/ceiling+'%"></div><div class="bar exp" style="--h:'+100*exp/ceiling+'%"></div></div>').join('')+'</div></div><div class="months">'+months.map(d=>'<span>'+d.toLocaleDateString('en-US',{month:'short'})+'</span>').join('')+'</div><div class="legend"><span><i></i>Income</span><span><i></i>Spending</span></div>';
}
function jobs(rows){
 return data.jobs.length?data.jobs.map(j=>'<div class="row"><span class="glyph">'+icon('job')+'</span><div class="grow"><strong>'+escapeHTML(j.name)+'</strong><small>'+rows.filter(r=>r.job===j.id).length+' payments</small></div><strong>'+money(total(rows.filter(r=>r.type==='income'&&r.job===j.id)))+'</strong></div>').join(''):'<p class="empty">Add a job, side gig, or client to track its income.</p>';
}
function periodSelect(){return '<select id="period" aria-label="Reporting period"><option value="ytd">Year to date</option><option value="month">This month</option><option value="all">All time</option></select>';}
const wheelColors = ['#dbff76','#b6a0ff','#76e2cf','#ffb19f','#f6df89','#89baff'];
function spendingGroups(expenses){
 const amounts=new Map();
 for(const {category,cents} of expenses)amounts.set(category,(amounts.get(category)||0)+cents);
 const categories=[...amounts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const remainder=categories.splice(5);
 const groups=categories.map(([name,cents])=>({name,cents,names:[name]}));
 if(remainder.length)groups.push({name:'More categories',cents:remainder.reduce((sum,[,value])=>sum+value,0),names:remainder.map(([name])=>name)});
 return groups;
}
function spendingWheel(expenses){
 const groups=spendingGroups(expenses), spending=total(expenses);
 const picked=groups.findIndex(group=>group.names[0]===wheelCategory);
 let cursor=0;
 const circles=groups.map((group,i)=>{
  const share=100*group.cents/spending, gap=groups.length===1?0:Math.min(1.4,share/3);
  const style='stroke:'+wheelColors[i]+';stroke-dasharray:'+(share-gap)+' '+(100-share+gap)+';stroke-dashoffset:'+(-cursor-gap/2);
  cursor+=share;
  return '<circle class="wheel-segment '+(picked<0||picked===i?'lit':'')+'" cx="100" cy="100" r="80" pathLength="100" style="'+style+'" data-wheel="'+i+'"><title>'+escapeHTML(group.name)+' · '+money(group.cents)+'</title></circle>';
 }).join('');
 const active=groups[picked];
 const controls=groups.map((group,i)=>'<button type="button" class="wheel-key" data-wheel="'+i+'" aria-pressed="'+(picked===i)+'"><i style="--swatch:'+wheelColors[i]+'"></i><span>'+escapeHTML(group.name)+'</span><b>'+new Intl.NumberFormat('en-US',{style:'percent',maximumFractionDigits:1}).format(group.cents/spending)+'</b></button>').join('');
 return '<section class="wheel-panel" aria-labelledby="wheel-heading"><div class="wheel-header"><div><h2 id="wheel-heading">Spending wheel</h2><p>Select a category to see its total.</p></div>'+(active?'<button type="button" class="wheel-reset" data-wheel="-1">Show all</button>':'')+'</div>'+
 '<div class="wheel-content"><div class="wheel-art"><svg viewBox="0 0 200 200" aria-hidden="true"><circle class="wheel-track" cx="100" cy="100" r="80"/>'+circles+'</svg><div class="wheel-center" aria-live="polite"><span>'+escapeHTML(active?.name||'Total spending')+'</span><strong>'+money(active?.cents??spending)+'</strong></div></div>'+
 '<div class="wheel-keys" aria-label="Spending categories">'+(controls||'<p>No spending in this period.</p>')+'</div></div></section>';
}
function overview(){
 const rows=scope(), expenses=rows.filter(r=>r.type!=='income'), income=total(rows.filter(r=>r.type==='income')), spending=total(expenses), business=total(expenses.filter(r=>r.type==='business')), prefix=period==='ytd'?'YTD ':'';
 return '<div class="home-view"><div class="home-header">'+heading('Your money at a glance','Income, spending, and what’s coming up.',periodSelect())+'</div>'+
 '<div class="home-hero"><section class="hero-balance"><div class="hero-emblem">'+icon('logo')+'</div><div class="balance-copy"><h2>'+prefix+'Net cash flow</h2><strong>'+money(income-spending)+'</strong><p>Income minus spending</p></div><div class="hero-metrics"><div><span>'+prefix+'Income</span><strong>'+money(income)+'</strong></div><div><span>'+prefix+'Spending</span><strong>'+money(spending)+'</strong></div><div><span>'+prefix+'Business spending</span><strong>'+money(business)+'</strong></div></div></section>'+spendingWheel(expenses)+'</div>'+
 '<div class="home-shortcuts" aria-label="Quick actions">'+button('Add income','add-income','','up')+button('Log business expense','add-business','','spend')+button('Import CSV','import','','file')+button('Track a subscription','subscription','','plus')+'</div>'+
 '<div class="split"><section class="card"><div class="card-head"><div><h2>Cash flow</h2><p>Income and spending over the last six months</p></div></div>'+chart(data.entries.filter(r=>r.date<=today()))+'</section><section class="card"><div class="card-head"><div><h2>Income by job</h2><p>Payments in the selected period</p></div><button class="link" data-action="nav" data-id="2">View jobs</button></div>'+jobs(rows)+'</section></div>'+
 '<div class="split"><section class="card"><div class="card-head"><h2>Recent transactions</h2><button class="link" data-action="nav" data-id="1">View all</button></div>'+table(recent(rows).slice(0,5))+'</section><section class="card org"><div class="card-head"><div><h2>Organizer</h2><p>'+data.entries.filter(r=>r.category==='Uncategorized').length+' transactions need a category</p></div><span class="glyph">'+icon('star')+'</span></div><p>Review suggested categories and check for possible duplicates.</p>'+button('Open organizer','nav5')+'</section></div></div>';
}
function propose(r){
 if(r.type==='income')return /invoice|freelanc/i.test(r.name)?'Freelance':'Salary';
 const rules=[[/adobe|figma|github|software|notion|openai|zoom/i,'Software'],[/google ads|meta ads|advertis/i,'Marketing'],[/uber|lyft|airline|hotel|parking|fuel/i,'Travel'],[/coffee|cafe|restaurant|doordash|pizza/i,'Meals'],[/office|staples|rent/i,'Office'],[/internet|electric|utility/i,'Utilities'],[/grocery|grocer|market/i,'Groceries']];
 return rules.find(([pattern])=>pattern.test(r.name))?.[1]??'Other';
}
function duplicateKey(r){return [r.date,r.type,r.cents,r.name.trim().toLowerCase()].join('|');}
function organizer(){
 const grouped=Map.groupBy(data.entries,duplicateKey), duplicates=[...grouped.values()].filter(group=>group.length>1);
 const pending=data.entries.filter(r=>r.category==='Uncategorized');
 return heading('Organizer','Review category suggestions and possible duplicates.')+'<div class="split"><section class="card org"><div class="card-head"><div><h2>Suggested categories</h2><p>Suggestions use transaction descriptions and entry types.</p></div>'+icon('star')+'</div>'+(pending.length?pending.map(r=>'<div class="row"><div class="grow"><strong>'+escapeHTML(r.name)+'</strong><small>'+prettyDate(r.date)+' · '+escapeHTML(propose(r))+'</small></div><button class="btn" data-action="accept" data-id="'+escapeHTML(r.id)+'">Apply</button></div>').join(''):'<p class="empty">You’re all caught up.</p>')+'</section><section class="card"><h2>Possible duplicates</h2><p class="muted">Entries that share a date, amount, description, and type.</p>'+(duplicates.length?duplicates.map(rows=>table(rows,true)).join(''):'<p class="empty">No possible duplicates found.</p>')+'</section></div>';
}
function subscriptions(){
 const rows=recent(data.subscriptions||[]).reverse();
 const monthly=rows.reduce((sum,r)=>sum+(r.cycle==='monthly'?r.cents:r.cents/12),0);
 const business=rows.filter(r=>r.type==='business').reduce((sum,r)=>sum+(r.cycle==='monthly'?r.cents:r.cents/12),0);
 return heading('Subscriptions','Track recurring costs and upcoming renewals.')+
 '<div class="stats">'+stat('Est. monthly cost',monthly,rows.length+' active subscriptions','spend')+stat('Est. annual cost',monthly*12,'Based on billing frequency','down')+stat('Monthly business cost',business,'Business subscriptions only','job')+'</div>'+
 '<section class="card"><div class="card-head"><div><h2>Renewal schedule</h2><p>Track renewals here and log actual payments in Transactions.</p></div>'+button('Add subscription','subscription','primary','plus')+'</div>'+
 (rows.length?rows.map(r=>'<div class="row"><span class="glyph">'+icon('spend')+'</span><div class="grow"><strong>'+escapeHTML(r.name)+'</strong><small>'+prettyDate(r.date)+' · '+(r.type==='business'?'Business':'Personal')+(r.date<today()?' · Review renewal date':'')+'</small></div><div><strong>'+money(r.cents)+'</strong><small>'+escapeHTML(r.cycle)+'</small></div><button class="link" data-action="subscription" data-id="'+escapeHTML(r.id)+'">Edit</button><button class="link" data-action="delete-subscription" data-id="'+escapeHTML(r.id)+'">Remove</button></div>').join(''):'<p class="empty">No subscriptions yet.</p>')+'</section>';
}
function subscription(r){
 openForm(r?'Edit subscription':'Add subscription','<label>Subscription name<input name="name" required maxlength="160" value="'+escapeHTML(r?.name)+'"></label><label>Next renewal<input name="date" type="date" required value="'+(r?.date||today())+'"></label><label>Charge (USD)<input name="amount" type="number" step="0.01" min="0.01" max="999999999" required value="'+(r?r.cents/100:'')+'"></label><label>Billing cycle<select name="cycle">'+options([['monthly','Monthly'],['annual','Annual']],r?.cycle||'monthly')+'</select></label><label>Type<select name="type">'+options(typeOptions.slice(1),r?.type||'personal')+'</select></label>',async fields=>{
 const name=fields.get('name').trim();
 if(!name)throw Error('Enter a subscription name.');
 const record={id:r?.id||id(),name,date:fields.get('date'),cents:Math.round(Number(fields.get('amount'))*100),cycle:fields.get('cycle'),type:fields.get('type')};
 const rows=data.subscriptions||[];
 await save({...data,subscriptions:r?rows.map(item=>item.id===r.id?record:item):[...rows,record]});
 flash('Subscription saved.');
 });
}
function statements(){
 return heading('Statements','Keep a copy of your statements and import transactions from CSV.')+
 '<div class="split"><section class="card"><div class="card-head"><div><h2>Statement library</h2><p>PDF and CSV files up to 10 MB.</p></div>'+button('Upload file','upload','primary','plus')+'</div>'+(!data.files.length?'<p class="empty">No statement files saved.</p>':data.files.map(f=>'<div class="row"><span class="glyph">'+icon('file')+'</span><div class="grow"><strong>'+escapeHTML(f.name)+'</strong><small>'+prettyDate(f.date)+' · '+Math.ceil(f.size/1024)+' KB</small></div><button class="link" data-action="download-file" data-id="'+escapeHTML(f.id)+'">Download</button><button class="link" data-action="delete-file" data-id="'+escapeHTML(f.id)+'">Delete</button></div>').join(''))+'</section>'+
 '<section class="card org"><div class="card-head"><h2>Import transactions</h2>'+icon('file')+'</div><p>Upload a CSV with Date, Description, and Amount columns. Review the entries before they’re added to your ledger.</p>'+button('Import CSV','import')+'</section></div>';
}
function ledger(business){
 const rows=recent(business?scope().filter(r=>r.type==='business'):data.entries).filter(r=>[r.name,r.category,titleFor(r)].some(v=>v.toLowerCase().includes(search.toLowerCase())));
 return heading(business?'Business spending':'Transactions',business?'Track business expenses and review spending by category.':'Search and manage the entries in your ledger.',business?periodSelect():'')+
 (business?'<div class="stats">'+stat(period==='ytd'?'YTD business spending':'Business spending',total(scope().filter(r=>r.type==='business')),'Business expenses in this period','spend')+'</div>':'')+
 '<section class="card"><div class="toolbar"><input id="search" aria-label="Search transactions" placeholder="Search transactions" value="'+escapeHTML(search)+'">'+button('Export CSV','export')+'</div><div id="ledger-table">'+table(rows,true)+'</div></section>';
}
function render(){
 $('mark').innerHTML=icon('logo');
 $('site-mark').innerHTML=icon('logo');
 document.querySelectorAll('[data-feature-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.featureIcon);});
 const demoLink='<a class="btn" href="?demo=1">Explore the demo</a>';
 $('site-actions').innerHTML=user?'<a class="btn primary" href="#dashboard">Open dashboard</a>':emailSignIn?button('Sign in','auth')+button('Create account',signInMethod==='password'?'signup':'auth','primary'):demoLink;
 $('site-cta').innerHTML=user?'<a class="btn primary" href="#dashboard">Open dashboard</a>':emailSignIn?button('Create account',signInMethod==='password'?'signup':'auth','primary')+demoLink:'<a class="btn primary" href="?demo=1">Explore the demo</a>';
 renderRoute();
 $('nav').innerHTML=pages.map(([label,glyph],i)=>'<button class="nav '+(page===i?'active':'')+'" data-action="nav" data-id="'+i+'" '+(page===i?'aria-current="page"':'')+'>'+icon(glyph)+label+'</button>').join('');
 const account=user?'<span>'+escapeHTML(user.email||'Signed in')+'</span>':'<span>Sample workspace</span><p class="muted">Changes last until refresh.</p>';
 $('account').innerHTML=account;
 $('crumb').textContent=pages[page][0]+(demo?' / Sample data':'');
 $('actions').innerHTML=(emailSignIn?button(user?'Sign out':'Sign in','auth'):'')+button('Import statement','import','','file')+button('Add transaction','add','primary','plus');
 $('view').innerHTML=[overview,()=>ledger(false),()=>heading('Jobs & income','Track pay from multiple jobs, side gigs, and clients.',periodSelect())+'<section class="card"><div class="card-head"><h2>Income sources</h2>'+button('Add job','job','primary','plus')+'</div>'+jobs(scope())+'</section>',()=>ledger(true),statements,organizer,subscriptions][page]();
 if($('period'))$('period').value=period;
}
async function save(next){
 if(busy)throw Error('A save is already in progress.');
 if(demo){data=next;render();return;}
 busy=true;
 try{
  const response=await request('/api/ledger',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({version,data:next})});
  if(response.status===409){await load();throw Error('The ledger changed in another tab. Review the update and try again.');}
  if(!response.ok)throw Error('Could not save your changes.');
  ({version}=await response.json());data=next;render();
 }finally{busy=false;}
}
function openForm(title,html,onSubmit,label='Save'){
 dialog.innerHTML='<form><h2>'+title+'</h2>'+html+'<p class="err" role="alert"></p><div class="form-actions">'+button('Cancel','close')+'<button class="btn primary" type="submit">'+label+'</button></div></form>';
 const form=dialog.querySelector('form');
 form.onsubmit=async event=>{
  event.preventDefault();
  const submit=form.querySelector('[type=submit]'); submit.disabled=true;
  try{const done=await onSubmit(new FormData(form),form);if(done!==false)dialog.close();}
  catch(error){form.querySelector('.err').textContent=error.message;}
  finally{submit.disabled=false;}
 };
 if(!dialog.open)dialog.showModal();
}
const options=(list,current)=>list.map(([value,label])=>'<option value="'+escapeHTML(value)+'" '+(value===current?'selected':'')+'>'+escapeHTML(label)+'</option>').join('');
const typeOptions=[['income','Income'],['personal','Personal spending'],['business','Business spending']];
const jobOptions=()=>[['','Select a job if applicable'],...data.jobs.map(j=>[j.id,j.name])];
function transaction(r,initialType){
 const type=r?.type||initialType||(page===3?'business':page===2?'income':'personal');
 openForm(r?'Edit transaction':'Add transaction','<label>Description<input name="name" required maxlength="160" value="'+escapeHTML(r?.name)+'"></label><label>Date<input name="date" type="date" required value="'+(r?.date||today())+'"></label><label>Amount (USD)<input name="amount" type="number" step="0.01" min="0.01" max="999999999" required value="'+(r?r.cents/100:'')+'"></label><label>Type<select name="type">'+options(typeOptions,type)+'</select></label><label data-job>Job<select name="job">'+options(jobOptions(),r?.job)+'</select></label><label>Category<select name="category">'+options([...new Set([...categories,...(r?.category?[r.category]:[])])].map(c=>[c,c]),r?.category||'Uncategorized')+'</select></label>',async fields=>{
 const entry={id:r?.id||id(),name:fields.get('name').trim(),date:fields.get('date'),cents:Math.round(Number(fields.get('amount'))*100),type:fields.get('type'),category:fields.get('category'),job:fields.get('type')==='income'?fields.get('job')||'':''};
 if(!entry.name)throw Error('Enter a description.');
 await save({...data,entries:r?data.entries.map(item=>item.id===r.id?entry:item):[...data.entries,entry]});
 flash(r?'Transaction updated.':'Transaction added.');
 });
 const form=dialog.querySelector('form');
 const toggle=()=>{form.querySelector('[data-job]').style.display=form.elements.type.value==='income'?'grid':'none';};
 form.elements.type.onchange=toggle;toggle();
}
function parseCSV(text){
 const lines=[];let row=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(!quoted&&c===','){row.push(cell);cell='';}
  else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v.trim()))lines.push(row);row=[];cell='';}
  else cell+=c;
 }
 if(quoted)throw Error('Close the quoted fields in your CSV.');
 row.push(cell);if(row.some(v=>v.trim()))lines.push(row);
 return lines;
}
function parseDate(value){
 const raw=value.trim();let normalized=raw;
 const us=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
 if(us)normalized=iso(+us[3],+us[1],+us[2]);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(normalized))return '';
 const date=new Date(normalized+'T00:00:00Z');
 return Number.isFinite(+date)&&date.toISOString().slice(0,10)===normalized?normalized:'';
}
function importCSV(){
 openForm('Import a statement','<p class="muted">Choose a CSV with Date, Description, and Amount columns. Dates can be YYYY-MM-DD or MM/DD/YYYY.</p><label>CSV file<input name="file" type="file" accept=".csv,text/csv" required></label><label>Spending type<select name="expense">'+options(typeOptions.slice(1),'personal')+'</select></label><label>Income job<select name="job">'+options(jobOptions(),'')+'</select></label><label>Your CSV shows spending as<select name="sign"><option value="negative">Negative amounts</option><option value="positive">Positive amounts</option></select></label>',async fields=>{
  const file=fields.get('file');if(file.size>2000000)throw Error('Choose a CSV under 2 MB.');
  const [header,...lines]=parseCSV(await file.text());
  if(!header)throw Error('The CSV is empty.');
  const names=header.map(c=>c.replace(/^\uFEFF/,'').trim().toLowerCase().replaceAll('_',' '));
  const indexes=[['date','transaction date','posting date','posted date'],['description','name','merchant','payee','memo'],['amount','transaction amount','signed amount usd','total']].map(aliases=>names.findIndex(c=>aliases.includes(c)));
  if(indexes.includes(-1))throw Error('The CSV needs Date, Description, and Amount columns.');
  if(lines.length>1000)throw Error('Import up to 1,000 rows at once.');
  const typeIndex=names.indexOf('transaction type'),categoryIndex=names.indexOf('category');
  let invalid=0, duplicates=0, nonSpending=0;const rows=[];const keys=new Set(data.entries.map(duplicateKey));
  for(const cols of lines){
   const rowType=(cols[typeIndex]||'').trim().toLowerCase();
   if(['transfer','card payment'].includes(rowType)){nonSpending++;continue;}
   const [rawDate,name,amount]=indexes.map(i=>(cols[i]||'').trim());
   const date=parseDate(rawDate), cleaned=amount.replace(/[$,\s]/g,'').replace(/^\((.*)\)$/,'-$1');
   const value=/^[+-]?(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(cleaned)?Number(cleaned):0;
   if(!date||!name||!value||Math.abs(value)>999999999){invalid++;continue;}
   const isExpense=rowType==='expense'||(rowType!=='inflow'&&(fields.get('sign')==='positive'?value>0:value<0));
   const record={id:id(),name:name.slice(0,160),date,cents:Math.round(Math.abs(value)*100),type:isExpense?fields.get('expense'):'income',job:isExpense?'':fields.get('job'),category:(cols[categoryIndex]||'').trim().slice(0,60)||'Uncategorized'};
   const key=duplicateKey(record);if(keys.has(key)){duplicates++;continue;}keys.add(key);rows.push(record);
  }
  if(!rows.length)throw Error('No new transactions found. '+invalid+' invalid and '+duplicates+' duplicate rows. '+nonSpending+' transfers and card payments skipped.');
  openForm('Review CSV import','<p>'+rows.length+' ready to import · '+invalid+' invalid · '+duplicates+' duplicates skipped · '+nonSpending+' transfers and card payments skipped</p><div class="preview">'+table(rows.slice(0,20))+'</div>'+(rows.length>20?'<small>Showing the first 20 rows.</small>':''),async ()=>{
   await save({...data,entries:[...data.entries,...rows]});
   flash(rows.length+' transactions imported.');
  },'Import transactions');
  return false;
 },'Preview import');
}
function exportCSV(rows){
 const safe=v=>'"'+String(v??'').replace(/^[\s\u0000-\u001f]*[=+\-@]/,m=>"'"+m).replaceAll('"','""')+'"';
 const lines=['Date,Description,Amount,Type,Category,Job',...rows.map(r=>[safe(r.date),safe(r.name),((r.type==='income'?1:-1)*r.cents/100).toFixed(2),safe(r.type),safe(r.category),safe(titleFor(r))].join(','))];
 const url=URL.createObjectURL(new Blob([lines.join('\r\n')],{type:'text/csv'}));
 const a=document.createElement('a');a.href=url;a.download='daybook-transactions.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function load(){
 const response=await request('/api/ledger');
 if(response.status===401)return;
 if(!response.ok)throw Error('Your ledger could not be loaded. Refresh to try again.');
 const result=await response.json();
 ({data,user,version}=result);demo=false;render();
}
async function authRequest(action,body={}){
 const response=await request('/api/auth/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(response.status===429)throw Error('Too many attempts. Wait a minute and try again.');
 if(!response.ok){
  const error=await response.json().catch(()=>({}));
  if(error.code==='email_not_confirmed')throw Error('Confirm your email address before signing in.');
  if(error.code==='email_address_not_authorized')throw Error('New accounts are limited while Daybook’s email delivery is being set up.');
  if(action==='login'&&response.status<500)throw Error('Check your email address and password.');
  if(action==='signup'&&error.code==='weak_password')throw Error('Choose a stronger password.');
  throw Error(action==='verify'&&response.status===400?'That code is invalid or expired.':'Email sign-in is temporarily unavailable.');
 }
 return response.json();
}
function signIn(){
 openForm('Sign in to Daybook','<p class="muted">We’ll email you a one-time code.</p><label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254"></label>',async fields=>{
  const email=fields.get('email').trim();
  await authRequest('start',{email});
  openForm('Enter your sign-in code','<p class="muted">Check '+escapeHTML(email)+' for a one-time code.</p><label>Code<input name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6,10}" required></label>',async code=>{
   await authRequest('verify',{email,code:code.get('code')});
   await load();
   if(!user)throw Error('Your session could not be started.');
   location.hash='dashboard';
   flash('Signed in.');
  },'Sign in');
  return false;
 },'Send code');
}
function passwordForm(signup=false){
 const title=signup?'Create your Daybook account':'Sign in to Daybook';
 const autocomplete=signup?'new-password':'current-password';
 const alternate=signup?button('Use an existing account','password-login'):button('Create account','signup');
 openForm(title,'<label>Email address<input name="email" type="email" autocomplete="email" required maxlength="254"></label><label>Password<input name="password" type="password" autocomplete="'+autocomplete+'" required maxlength="128" '+(signup?'minlength="12"':'')+'></label>'+(signup?'<p class="muted">Use at least 12 characters. New accounts may need to confirm their email.</p>':'')+alternate,async fields=>{
  const result=await authRequest(signup?'signup':'login',{email:fields.get('email').trim(),password:fields.get('password')});
  if(!result.signedIn){flash('Check your email for a confirmation link, then sign in.');return;}
  await load();
  if(!user)throw Error('Your session could not be started.');
   location.hash='dashboard';
  flash('Signed in.');
 },signup?'Create account':'Sign in');
}
async function act(action,key){
 switch(action){
  case 'nav':case 'nav5':page=action==='nav5'?5:Number(key);search='';render();break;
  case 'auth':
   if(user){await authRequest('logout');user=null;demo=true;data=sample;version=0;wheelCategory='';render();flash('Signed out.');}
   else if(signInMethod==='password')passwordForm();
   else signIn();
   break;
  case 'signup':passwordForm(true);break;
  case 'password-login':passwordForm();break;
  case 'close':dialog.close();break;
  case 'add':transaction();break;
  case 'add-income':transaction(null,'income');break;
  case 'add-business':transaction(null,'business');break;
  case 'edit':transaction(data.entries.find(r=>r.id===key));break;
  case 'delete':openForm('Delete transaction?','<p>This removes the transaction from your ledger.</p>',async()=>{await save({...data,entries:data.entries.filter(r=>r.id!==key)});flash('Transaction deleted.');},'Delete');break;
  case 'job':openForm('Add an income source','<label>Job or client name<input name="name" required maxlength="90" placeholder="Example: Weekend shifts"></label>',async fields=>{const name=fields.get('name').trim();if(!name)throw Error('Enter a job or client name.');await save({...data,jobs:[...data.jobs,{id:id(),name}]});flash('Income source added.');});break;
  case 'import':importCSV();break;
  case 'subscription':subscription(data.subscriptions?.find(r=>r.id===key));break;
  case 'delete-subscription':
   openForm('Remove subscription?','<p>This removes the renewal from your tracker.</p>',async()=>{
    await save({...data,subscriptions:data.subscriptions.filter(r=>r.id!==key)});
    flash('Subscription removed.');
   },'Remove');break;
  case 'export':exportCSV((page===3?scope().filter(r=>r.type==='business'):data.entries).filter(r=>[r.name,r.category,titleFor(r)].some(v=>v.toLowerCase().includes(search.toLowerCase()))));break;
  case 'accept':await save({...data,entries:data.entries.map(r=>r.id===key?{...r,category:propose(r)}:r)});flash('Category applied.');break;
  case 'upload':
   if(demo){flash('File storage is unavailable in this sample workspace. Try the CSV import to preview transactions.');break;}
   openForm('Upload statement','<label>PDF or CSV file<input type="file" name="file" accept=".pdf,.csv" required></label>',async fields=>{
    const file=fields.get('file');if(file.size>10485760)throw Error('Choose a file under 10 MB.');
    const body=new FormData();body.append('file',file);
    const response=await request('/api/files',{method:'POST',body});
    if(!response.ok)throw Error('Could not upload this statement.');
    await load();flash('Statement uploaded.');
   },'Upload');break;
  case 'download-file': {
   const response=await request('/api/files/'+encodeURIComponent(key));
   if(!response.ok)throw Error('Could not download the statement.');
   const url=URL.createObjectURL(await response.blob());
   const link=document.createElement('a');
   link.href=url;
   link.download=data.files.find(file=>file.id===key)?.name||'statement';
   link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
   break;
  }
  case 'delete-file':openForm('Delete statement?','<p>This removes the saved file. Any imported transactions remain in the ledger.</p>',async()=>{
   const response=await request('/api/files/'+encodeURIComponent(key),{method:'DELETE'});
   if(!response.ok)throw Error('Could not delete the statement.');
   await load();flash('Statement deleted.');
  },'Delete');break;
 }
}
document.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(!b)return;act(b.dataset.action,b.dataset.id).catch(error=>flash(error.message));});
document.addEventListener('click',event=>{
 const control=event.target.closest('[data-wheel]');
 if(!control)return;
 const panels=$('view').querySelector('.wheel-panel');
 const keys=[...panels.querySelectorAll('.wheel-key')];
 const index=Number(control.dataset.wheel);
 const expenses=scope().filter(row=>row.type!=='income');
 const name=spendingGroups(expenses)[index]?.names[0]||'';
 wheelCategory=wheelCategory===name?'':name;
 const next=document.createElement('template');next.innerHTML=spendingWheel(expenses);
 panels.replaceWith(next.content);
 if(control===document.activeElement||keys.includes(control)||index===-1){
  $('view').querySelector('.wheel-key[data-wheel="'+Math.max(index,0)+'"]')?.focus({preventScroll:true});
 }
});
document.addEventListener('change',e=>{if(e.target.id==='period'){period=e.target.value;wheelCategory='';render();$('period')?.focus();}});
document.addEventListener('input',e=>{if(e.target.id==='search'){search=e.target.value;const rows=recent(page===3?scope().filter(r=>r.type==='business'):data.entries).filter(r=>[r.name,r.category,titleFor(r)].some(v=>v.toLowerCase().includes(search.toLowerCase())));$('ledger-table').innerHTML=table(rows,true);}});
render();
if(!demoOnly){
 load().catch(error=>flash(error.message));
 request('/api/auth/status').then(response=>response.ok?response.json():null).then(status=>{if(status?.enabled){emailSignIn=true;signInMethod=status.method||'code';render();}}).catch(()=>{});
}
