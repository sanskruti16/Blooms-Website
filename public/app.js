'use strict';
const backend=window.BloomBackend;
const fetch=(...args)=>backend.fetch(...args);
const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const dates=new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
const fmt=(d,options)=>d.toLocaleDateString('en-IN',options);
const DAY=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MONTH=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const CATEGORIES=['Morning','Wellness','Fitness','Learning','Personal','Other'];
const WORKOUT_TYPES=['Strength','Cardio','Mobility','Yoga','Walking','Sport','Other'];
function localDate(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function parse(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)}
let now=new Date(),today=localDate(now);
const addDays=(d,n)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n);
const monthStart=d=>new Date(d.getFullYear(),d.getMonth(),1);
const monthEnd=d=>new Date(d.getFullYear(),d.getMonth()+1,0);
const shiftMonth=(d,n)=>new Date(d.getFullYear(),d.getMonth()+n,1);
const uid=()=>globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2,10);
const listDays=(start,count)=>Array.from({length:count},(_,i)=>addDays(start,i));
function initial(name='My account'){
 const data=[['Wake up on time','Morning'],['Drink water','Wellness'],['Read a few pages','Learning'],['Move my body','Fitness'],['Meditate','Wellness'],['Journal','Personal']];
 return {version:1,profile:{name:String(name).slice(0,80)||'My account',focus:'',weekStart:1,avatar:''},habits:data.map(([name,category],i)=>({id:'starter-'+i,name,category,start:today,days:[0,1,2,3,4,5,6]})),checks:{},goals:[],workouts:[],vision:[],wellness:{settings:{waterGoal:8,sleepGoal:8},days:{}}};
}
let state=initial(),rev=0,loaded=false,dirty=false,saving=false,saveTimer=null,loadFailed=false,conflict=false;
let page='overview',trackerMode=window.matchMedia?.('(max-width: 700px)').matches?'day':'week',trackerCursor=parse(today),workoutCursor=parse(today),analyticsMode='month',analyticsCursor=parse(today),goalsCursor=parse(today),selectedWorkoutDate='',workoutFilter='all';
let trackerJump=false;
try{const savedView=localStorage.getItem('bloom.tracker.view.v5');if(['day','week','month'].includes(savedView))trackerMode=savedView}catch{}
let modalAction=null,toastTimer=null,sceneMode='auto',scenePaused=false,lastRingPct=0;
let blockedAccount=false,authError='',members=[],membersLoading=false,membersError='';
let account={name:'',email:''},authRequired=false,sessionReady=false;
let sidebarWidth=240,sidebarCollapsed=false,resizeInProgress=false,reducedMotion=false,pageMotionTimer=null,feedbackTimer=null;
function setSidebarPreferences(){
 try{const stored=JSON.parse(localStorage.getItem('bloom.sidebar.v1')||'{}');if(Number.isFinite(stored.width))sidebarWidth=Math.max(210,Math.min(330,stored.width));sidebarCollapsed=stored.collapsed===true}catch{}
 try{reducedMotion=localStorage.getItem('bloom.motion.v1')==='reduce'}catch{}
 document.body?.classList.toggle('motion-reduced',reducedMotion);applySidebar();
}
function saveSidebar(){try{localStorage.setItem('bloom.sidebar.v1',JSON.stringify({width:sidebarWidth,collapsed:sidebarCollapsed}))}catch{}}
function applySidebar(){
 document.documentElement?.style?.setProperty('--sidebar-width',sidebarWidth+'px');
 document.body?.classList.toggle('sidebar-collapsed',sidebarCollapsed);
 const toggle=$('#sidebar-toggle'),label=sidebarCollapsed?'Expand sidebar':'Collapse sidebar';
 toggle.setAttribute('aria-expanded',String(!sidebarCollapsed));toggle.setAttribute('aria-label',label);toggle.title=label;toggle.innerHTML='<span aria-hidden="true">'+(sidebarCollapsed?'›':'‹')+'</span>';
 $('#sidebar-resizer').setAttribute('aria-valuenow',String(sidebarWidth));
}
function initSidebar(){
 setSidebarPreferences();
 const resizer=$('#sidebar-resizer');
 resizer.addEventListener('pointerdown',e=>{if(sidebarCollapsed||window.innerWidth<=850)return;resizeInProgress=true;document.body.classList.add('sidebar-resizing');resizer.setPointerCapture(e.pointerId);e.preventDefault()});
 resizer.addEventListener('pointermove',e=>{if(!resizeInProgress)return;sidebarWidth=Math.round(Math.max(210,Math.min(330,e.clientX)));applySidebar()});
 const finish=()=>{if(!resizeInProgress)return;resizeInProgress=false;document.body.classList.remove('sidebar-resizing');saveSidebar()};
 resizer.addEventListener('pointerup',finish);resizer.addEventListener('pointercancel',finish);resizer.addEventListener('lostpointercapture',finish);
 resizer.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();sidebarWidth=e.key==='Home'?210:e.key==='End'?330:Math.max(210,Math.min(330,sidebarWidth+(e.key==='ArrowLeft'?-10:10)));applySidebar();saveSidebar()});
}
function avatarHTML(){return state.profile.avatar&&visionImage(state.profile.avatar)?'<img src="'+visionImage(state.profile.avatar)+'" alt="" decoding="async">':esc(initials())}
function closeAccountMenu(){const pop=$('#account-popover');pop.hidden=true;$('#account-trigger').setAttribute('aria-expanded','false')}
function toggleAccountMenu(){
 const p=$('#account-popover');if(!p.hidden){closeAccountMenu();return}
 if(authRequired&&!sessionReady){return}
 p.innerHTML='<div class="account-menu-heading"><span class="avatar">'+avatarHTML()+'</span><div><strong>'+esc(state.profile.name)+'</strong><small>'+esc(account.email||'Your personal account')+'</small></div></div><div class="account-menu-divider"></div><button class="account-menu-item" data-page="profile"><span class="nav-icon nav-profile" aria-hidden="true"></span> Profile & settings</button><button class="account-menu-item" data-action="signout"><span class="signout-icon" aria-hidden="true">⇥</span> Sign out</button>';
 p.hidden=false;$('#account-trigger').setAttribute('aria-expanded','true');
}
function signedOutPage(){
 const unconfigured=backend.configured===false;
 const title=unconfigured?'Bloom is awaiting setup':blockedAccount?'Access is restricted':authError?'Couldn’t connect':'Welcome to Bloom';
 const copy=unconfigured?'Your owner needs to connect Firebase before this independent workspace can be used.':blockedAccount?'Your Google account ('+esc(account.email)+') cannot access Bloom. Contact the owner if you believe this is an error.':authError?esc(authError):'Sign in with your Google account to access your private tracker.';
 const controls=unconfigured?'':blockedAccount?button('Check access again','reload','primary')+button('Switch Google account','google-signout','secondary'):authError?button('Try again','reload','primary')+button('Sign out','google-signout','secondary'):'<button class="btn primary auth-login google-login" data-action="google-signin"><span class="google-g" aria-hidden="true">G</span> Continue with Google</button>';
 return '<section class="auth-screen"><div class="auth-card"><div class="auth-art"><div class="auth-orbit"></div><div class="auth-plant"><i></i><i></i><i></i><i></i><b></b></div><div class="auth-art-text"><span class="auth-brand"><span class="brand-mark"><i></i><i></i><i></i></span> bloom.</span><h2>Small steps.<br>Beautiful growth.</h2><p>Your habits, visions and progress in one personal space.</p></div></div><div class="auth-content"><div class="auth-private">Private personal workspace</div><h1>'+title+'</h1><p>'+copy+'</p><div class="auth-controls">'+controls+'</div><div class="auth-foot">Any verified Google account can join. Personal records are connected to your own account.</div></div></div></section>';
}
function privacyInfo(){
 const copy=backend.prototype?
  '<h3>Local preview</h3><p>No real Google account, Firebase service or cloud database is used in this demo. Starter habits and your edits are stored in this browser. Browser storage is not a backup.</p><h3>Control your data</h3><p>Use My profile to export your tracker or reset the demo to its starter habits. JSON backup does not contain image files. Clearing browser storage removes local records.</p>':
  '<h3>What Bloom stores</h3><p>When you sign in with Google, Bloom uses your account identifier, email and display name. Your tracker, workout entries, goals, wellness entries, journal and uploaded photos are stored in Firebase for your account.</p><h3>Who can see your data</h3><p>Tracker access is restricted to your authenticated account by Firestore rules. The Bloom owner can manage member access and email addresses. Authorized Firebase project administrators can access stored data for service administration; this service is not end-to-end encrypted.</p><h3>Your choices</h3><p>You can edit or remove individual entries and export a JSON backup or check-in CSV in My profile. JSON backup excludes image files. Full account and cloud-data deletion is handled by the site owner; contact the support email shown in the Google sign-in consent screen. Signing out does not delete your records.</p><h3>Service providers and storage</h3><p>Bloom uses Google Firebase Authentication and Cloud Firestore to provide the service. Essential browser storage remembers display preferences. Bloom does not include ad tracking or a public leaderboard. Journal and wellbeing tools are for personal reflection, not healthcare.</p>';
 openModal('Privacy & data','Know where your records are stored and how to manage them.','<div class="privacy-copy">'+copy+'</div>',()=>true,'Done');
}
function signoutModal(){
 closeAccountMenu();
 const pending=dirty||saving;
 const body='<div class="signout-account"><span class="avatar">'+avatarHTML()+'</span><div><strong>'+esc(state.profile.name)+'</strong><small>'+esc(account.email||'Your Google account')+'</small></div></div><p class="signout-copy">'+(pending?'Some changes have not finished syncing. Save them or export a backup before signing out.':'Your saved habits, workouts and visions will be waiting for you when you sign back in.')+'</p><div class="signout-actions">'+(pending?button('Retry saving','signout-sync','primary')+button('Export backup','export','secondary')+button('Sign out without saving','google-signout','secondary'):button('Sign out','google-signout','primary'))+'</div>';
 openModal('Sign out?','You can return to your workspace at any time.',body,()=>true,'Done','signout');
}
async function refreshMembers(){
 if(!account.owner)return;
 membersLoading=true;membersError='';if(page==='admin')render();
 try{members=await backend.listMembers()}catch(err){membersError=err.message||'Unable to load members.'}
 finally{membersLoading=false;if(page==='admin')render()}
}
function adminPage(){
 if(!account.owner)return pageHeader('Access denied','Only the owner can manage member access.');
 const active=members.filter(m=>m.approved).length,revoked=members.length-active;
 const rows=members.map(m=>'<div class="member-row"><div class="member-avatar">'+esc(m.email[0].toUpperCase())+'</div><div class="member-info"><strong>'+esc(m.email)+'</strong><small>'+ (m.approved?'Can sign in to a private tracker':'Access revoked') +'</small></div><span class="member-status '+(m.approved?'approved':'revoked')+'">'+(m.approved?'Approved':'Revoked')+'</span>'+button(m.approved?'Revoke':'Restore',m.approved?'member-revoke':'member-restore','secondary','data-email="'+esc(m.email)+'"')+'</div>').join('');
 return pageHeader('Manage access','Decide who can use Bloom. Personal trackers stay private.',button('Refresh','member-refresh','secondary'))+'<section class="admin-intro"><div><span class="admin-eyebrow">OWNER WORKSPACE</span><h2>Your community, your choice.</h2><p>People can join with their verified Google account. You can revoke or restore access at any time.</p></div><div class="admin-badge">✓ Owner only</div></section><div class="kpi-grid admin-kpis">'+kpi('Active accounts',active,'Can sign in','✓','sage')+kpi('Revoked users',revoked,'Access blocked','–','peach')+kpi('Owner',1,'Full access management','◎','lavender')+'</div><div class="admin-layout"><section class="card panel admin-invite"><div class="panel-heading"><div><h2>Restore a Google account</h2><p>Enter their exact Google sign-in email.</p></div></div><form id="member-form"><label class="field"><span>Email address</span><input type="email" name="email" maxlength="254" placeholder="name@gmail.com" required></label><button class="btn primary" type="submit">Grant access</button></form><p class="muted">Share your Bloom link with anyone. Accounts enroll automatically when they sign in. This action grants or restores access to an exact email.</p></section><section class="card panel"><div class="panel-heading"><div><h2>Registered accounts</h2><p>Manage active and revoked email addresses.</p></div></div><div class="member-row"><div class="member-avatar owner-avatar">✦</div><div class="member-info"><strong>'+esc(account.email)+'</strong><small>Your verified Google account</small></div><span class="member-status approved">Owner</span></div>'+(membersLoading?'<p class="muted admin-empty">Loading members…</p>':membersError?'<p class="notice">'+esc(membersError)+'</p>':rows||'<div class="admin-empty"><strong>No members yet</strong><p>New accounts appear here when they join.</p></div>')+'</section></div><section class="card panel admin-privacy"><h2>Personal data stays private</h2><p>You can control access, but this dashboard does not show other people’s habits, workouts, visions or profile photos.</p></section>';
}
function importModal(){
 openModal('Import a Bloom backup','Transfer your existing habits, workouts, goals and vision details from a JSON backup.','<label class="field"><span>Bloom backup file</span><input type="file" name="backup" accept=".json,application/json" required><small>Only use your own backup. Images are not included in JSON and must be added again.</small></label><p class="notice">Import replaces your current tracker. Export your current records first if you want to keep them.</p>',async form=>{
 const file=form.get('backup');if(!file?.size||file.size>3000000){showToast('Select a valid JSON backup under 3 MB.');return false}
 try{const result=backend.importBackup(await file.text());if(!confirm('Replace your current tracker with this backup?'))return false;state=result.state;changed(result.hadPhotos?'Backup imported. Re-add your profile and vision photos.':'Backup imported.');return true}catch(e){showToast(e.message);return false}
 },'Import backup');
}
function profilePhotoModal(){
 const current=state.profile.avatar||'';
 openModal('Profile photo','Upload a photo for your own workspace.',
 '<div class="profile-photo-preview" id="vision-upload-preview">'+(current?'<img src="'+visionImage(current)+'" alt="Current profile photo">':'<span>'+esc(initials())+'</span>')+'</div><div class="vision-upload-tools"><label class="btn secondary file-label">Choose photo<input type="file" id="vision-photo" name="photo" accept="image/jpeg,image/png,image/webp" aria-label="Choose profile photo"></label><button type="button" class="btn subtle" id="vision-remove-photo" data-action="profile-remove-photo" '+(!current?'hidden':'')+'>Remove photo</button><input type="hidden" id="vision-remove-value" name="removeImage" value="0"></div><p class="muted" id="vision-file-name">JPG, PNG or WebP · up to 5 MB (optimized for storage)</p>',
 async form=>{
  let avatar=form.get('removeImage')==='1'?'':current;const file=form.get('photo');
  if(file&&file.size>0){
   try{const res=await fetch('/api/vision-images',{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});const info=await res.json();if(!res.ok)throw Error(info.error||'Photo upload failed');avatar=info.id}catch(err){$('#vision-file-name').textContent=err.message;showToast(err.message);return false}
  }
  state.profile.avatar=avatar;changed('Profile photo updated');return true;
 },'Save photo','profile-photo');
}

const activeHabits=()=>state.habits.filter(h=>!h.archived);
function key(h,d){return h.id+'|'+(typeof d==='string'?d:localDate(d))}
function checked(h,d){return state.checks[key(h,d)]===true}
function scheduled(h,d){const s=localDate(d);return h.days.includes(d.getDay())&&(!h.archived||s<h.archived)}
function eligible(h,d){return scheduled(h,d)&&localDate(d)>=h.start&&localDate(d)<=today}
function getHabits(ds){const first=localDate(ds[0]);return state.habits.filter(h=>!h.archived||h.archived>first)}
function stats(ds,hs=state.habits){let done=0,planned=0;for(const d of ds)for(const h of hs){if(eligible(h,d)){planned++;if(checked(h,d))done++}}return {done,planned,pct:planned?Math.round(done/planned*100):0}}
function weekStart(d){return addDays(d,-((d.getDay()-state.profile.weekStart+7)%7))}
const weekDays=d=>listDays(weekStart(d),7);
const monthDays=d=>listDays(monthStart(d),monthEnd(d).getDate());
function streak(){
 let n=0, cursor=parse(today); const todayStats=stats([cursor]); if(!todayStats.planned||!todayStats.done)cursor=addDays(cursor,-1);
 for(let i=0;i<3650;i++,cursor=addDays(cursor,-1)){const s=stats([cursor]);if(!s.planned){if(localDate(cursor)<(state.habits.map(h=>h.start).sort()[0]||today))break;continue}if(!s.done)break;n++}
 return n;
}
function monthsLabel(d){return fmt(d,{month:'long',year:'numeric'})}
function weekLabel(ds){const a=ds[0],b=ds[6];return a.getMonth()===b.getMonth()?a.getDate()+'–'+b.getDate()+' '+MONTH[b.getMonth()]+' '+b.getFullYear():a.getDate()+' '+MONTH[a.getMonth()]+' – '+b.getDate()+' '+MONTH[b.getMonth()]+' '+b.getFullYear()}
function initials(){return state.profile.name.trim().split(/\s+/).slice(0,2).map(t=>t[0]?.toUpperCase()).join('')||'ME'}
function firstName(){const n=state.profile.name.trim();return n==='Guest'||n==='My account'?'there':n.split(/\s+/)[0]||'there'}
function showToast(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200)}
function status(label,warn=false){const el=$('#sync-status');el.innerHTML='<span></span> '+esc(label);el.classList.toggle('warn',warn)}
function saveState(){dirty=true;status('Saving…');clearTimeout(saveTimer);saveTimer=setTimeout(flush,160)}
async function flush(){
 if(saving||!dirty||loadFailed||conflict||authRequired){if(loadFailed)status('Not synced',true);return}
 saving=true;dirty=false;
 try{
  const res=await fetch('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:rev,state})});
  if(res.status===401||res.status===403||res.redirected){authRequired=true;dirty=true;status('Sign in required',true);render();return}
  if(res.status===409){conflict=true;dirty=true;status('Sync conflict',true);showToast('Another device updated your tracker. Export your changes before refreshing.');render();return}
  if(!res.ok)throw Error('Could not save');
  const data=await res.json();rev=data.revision;status(dirty?'Saving…':data.localStorage===false?'Demo in this tab only':'All changes saved',data.localStorage===false);
 }catch(e){dirty=true;status('Not synced',true);showToast('Unable to sync right now. Your changes remain in this tab.');render()}
 finally{saving=false;if(dirty&&!conflict&&!loadFailed&&$('#sync-status').textContent.includes('Saving'))flush()}
}
async function init(){
 try{
  const res=await fetch('/api/state',{cache:'no-store'});
  if(res.status===401||res.status===403||res.redirected){const info=await res.json();account=info.account||{name:'',email:''};blockedAccount=res.status===403;authRequired=true;status(blockedAccount?'Access restricted':'Sign in required',true);loaded=true;render();return}
  if(!res.ok)throw Error('Could not load');
  const info=await res.json();account=info.account||{name:'My account',email:''};sessionReady=true;if(page==='admin'&&!account.owner)page='overview';if(info.state){state=info.state;visions();rev=info.revision}else{state=initial(account.name);rev=0;saveState()}
  status(info.state?'All changes saved':'Saving…');
 }catch(e){loadFailed=true;authRequired=true;authError='Unable to load your saved workspace. Check your connection and try again.';status('Not synced',true)}
 loaded=true;render();animatePage();if(page==='admin'&&account.owner)refreshMembers();
}
function animatePage(){const c=$('#content');clearTimeout(pageMotionTimer);c.classList.remove('page-enter');void c.offsetWidth;c.classList.add('page-enter');pageMotionTimer=setTimeout(()=>c.classList.remove('page-enter'),550)}
function changed(message){saveState();render();const c=$('#content');clearTimeout(feedbackTimer);c.classList.remove('data-feedback');void c.offsetWidth;c.classList.add('data-feedback');feedbackTimer=setTimeout(()=>c.classList.remove('data-feedback'),480);if(message)showToast(message)}
window.addEventListener('beforeunload',e=>{if(dirty||saving){e.preventDefault();e.returnValue=''}});
window.addEventListener('online',()=>{if(!loadFailed&&!conflict&&dirty)flush()});
function nav(to){
 if(!['overview','habits','rituals','journal','workouts','analytics','vision','profile','admin'].includes(to)||(to==='admin'&&!account.owner))return;
 page=to;location.hash=to;closeAccountMenu();if(to!=='vision')visionFocus=false;
 const wasDrawer=$('#sidebar').classList.contains('open');closeDrawer(false);
 render();animatePage();if(wasDrawer)$('#content').focus?.({preventScroll:true});if(to==='admin')refreshMembers();window.scrollTo({top:0,behavior:reducedMotion||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
}
function setProfileUI(){
 $('#side-name').textContent=state.profile.name;$('#top-name').textContent=state.profile.name;$('#side-avatar').innerHTML=avatarHTML();$('#top-avatar').innerHTML=avatarHTML();
 $('#top-date').textContent=fmt(now,{weekday:'short',day:'numeric',month:'short'});
 const title={overview:'Overview',habits:'Habit tracker',rituals:'Routine studio',journal:'Daily journal',workouts:'Workouts',analytics:'Analytics',vision:'Vision board',profile:'My profile',admin:'Manage access'}[page];
 $('#crumb').textContent=title;$('#owner-nav').hidden=!account.owner;
 document.querySelectorAll('.nav-item[data-page],.mobile-tab[data-page]').forEach(el=>{el.classList.toggle('active',el.dataset.page===page);if(el.dataset.page===page)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current')})
}
function pageHeader(title,sub,actions='',includeDate=false){return '<div class="page-header"><div>'+(includeDate?'<div class="date-label"><span>●</span>'+esc(dates.format(now))+'</div>':'')+'<h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div>'+(actions?'<div class="button-group">'+actions+'</div>':'')+'</div>'}
function button(label,action,cls='primary',extra=''){return '<button type="button" class="btn '+cls+'" data-action="'+action+'" '+extra+'>'+label+'</button>'}
function icon(label,action,title,extra=''){return '<button type="button" class="icon-btn" title="'+esc(title)+'" aria-label="'+esc(title)+'" data-action="'+action+'" '+extra+'>'+label+'</button>'}
function kpi(label,value,desc,symbol,tint){return '<div class="kpi card"><div class="kpi-top"><span>'+label+'</span><span class="kpi-icon tint-'+tint+'">'+symbol+'</span></div><div class="kpi-value">'+value+'</div><div class="kpi-desc">'+desc+'</div></div>'}
function checkButton(h,d){
 const date=localDate(d),future=date>today,allowed=eligible(h,d),done=checked(h,d);
 const label=h.name+' — '+fmt(d,{weekday:'long',day:'numeric',month:'short'});
 return '<button type="button" class="check '+(done?'checked ':'')+(!allowed?'disabled':'')+'" role="checkbox" aria-checked="'+done+'" aria-label="'+esc(label)+'" title="'+esc(!allowed?(future?'Future date':date<h.start?'Before habit start':'Not scheduled'):label+(done?' (completed)':' (not completed)'))+'" data-action="check" data-id="'+esc(h.id)+'" data-date="'+date+'" '+(!allowed?'disabled':'')+'>✓</button>';
}
// A single habit tracker for checking today, reviewing a week, or exploring an entire month.
function tracker(){
 const dayMode=trackerMode==='day',ds=dayMode?[trackerCursor]:trackerMode==='week'?weekDays(trackerCursor):monthDays(trackerCursor);
 const hs=dayMode?getHabits(ds).filter(h=>scheduled(h,ds[0])&&h.start<=localDate(ds[0])):getHabits(ds),all=stats(ds,hs);
 const label=dayMode?fmt(trackerCursor,{weekday:'short',day:'numeric',month:'short',year:'numeric'}):trackerMode==='week'?weekLabel(ds):monthsLabel(trackerCursor);
 const period=trackerMode+'|'+localDate(ds[0]);
 const isToday=dayMode&&localDate(ds[0])===today;
 const headers=ds.map(d=>'<th scope="col" class="'+(localDate(d)===today?'today-col':'')+'" data-day="'+localDate(d)+'">'+(dayMode?'Completed':DAY[d.getDay()]+'<span class="day-number">'+d.getDate()+'</span>')+(localDate(d)===today&&!dayMode?'<span class="today-indicator">Today</span>':'')+'</th>').join('');
 const rows=hs.map(h=>{
  const stat=stats(ds,[h]);
  return '<tr><th scope="row" class="habit-row-title"><div class="habit-info"><span class="category-dot cat-'+esc(h.category)+'"></span><div class="habit-text"><strong>'+esc(h.name)+'</strong><small>'+esc(h.category)+' · '+(h.days.length===7?'Daily':h.days.length+' days/week')+(h.archived?' · Archived':'')+'</small></div><button type="button" class="habit-edit" data-action="edit-habit" data-id="'+esc(h.id)+'" title="Edit '+esc(h.name)+'" aria-label="Edit '+esc(h.name)+'">⋯</button></div></th>'+ds.map(d=>'<td class="'+(localDate(d)===today?'today-col':'')+'">'+checkButton(h,d)+'</td>').join('')+(dayMode?'':'<td><div class="progress-cell">'+stat.done+'/'+stat.planned+'<div class="mini-progress"><i style="width:'+stat.pct+'%"></i></div></div></td>')+'</tr>';
 }).join('');
 const table='<div class="table-wrap '+(dayMode?'day-table':trackerMode==='month'?'month-table':'week-table')+'" data-period="'+period+'" tabindex="0" role="region" aria-label="'+(dayMode?'Daily habits':'Scrollable habit calendar')+'"><table class="habit-table"><thead><tr><th scope="col">Your habits</th>'+headers+(dayMode?'':'<th scope="col" class="end-col">Progress</th>')+'</tr></thead><tbody>'+(rows||'<tr><td colspan="'+(ds.length+(dayMode?1:2))+'" class="habit-empty-cell">'+(dayMode?'No habits scheduled for this day.':'No habits during this period.')+' <button class="well-link" data-action="add-habit">Add a habit</button></td></tr>')+'</tbody></table></div>';
 return '<section class="card tracker essential-tracker" id="habit-tracker" aria-labelledby="tracker-heading"><div class="section-header"><div><h2 id="tracker-heading">Habit tracker</h2><p class="muted">Check off your habits and see your progress.</p></div>'+button('+ Add habit','add-habit','primary')+'</div><div class="tracker-controls"><div class="segmented tracker-mode" role="group" aria-label="Tracker view">'+[['day','Daily'],['week','Weekly'],['month','Monthly']].map(([m,l])=>'<button type="button" data-action="tracker-'+m+'" class="'+(trackerMode===m?'selected':'')+'" aria-pressed="'+(trackerMode===m)+'">'+l+'</button>').join('')+'</div><div class="date-nav tracker-date-nav">'+icon('‹','tracker-prev','Previous '+trackerMode)+'<strong>'+esc(label)+'</strong>'+icon('›','tracker-next','Next '+trackerMode)+button('Today','tracker-today','subtle')+'</div></div><div class="tracker-summary"><span><strong>'+all.done+' of '+all.planned+'</strong> '+(dayMode?'habits':'check-ins')+' completed'+(isToday?' today':'')+'</span><div class="tracker-meter" role="progressbar" aria-label="Completion for selected period" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+all.pct+'"><i style="width:'+all.pct+'%"></i></div><strong class="tracker-pct">'+(all.planned?all.pct+'%':'—')+'</strong></div>'+(dayMode?'':'<p class="tracker-scroll-hint"><span aria-hidden="true">↔</span> Swipe or scroll to see more dates.</p>')+table+'<div class="tracker-foot"><div class="legend"><span><i class="complete"></i> Completed</span><span><i></i> To do</span><span><i class="skipped"></i> Not scheduled / future</span></div><button class="well-link" data-action="open-routines">Browse habit ideas ↗</button></div></section>';
}
function selectTrackerMode(mode){
 if(!['day','week','month'].includes(mode))return;
 trackerMode=mode;trackerJump=true;
 try{localStorage.setItem('bloom.tracker.view.v5',mode)}catch{}
 render();document.querySelector('[data-action="tracker-'+mode+'"]')?.focus({preventScroll:true});
}
function alignTrackerToday(wrap){
 if(!wrap||wrap.classList.contains('day-table'))return;
 const cell=wrap.querySelector?.('thead .today-col'),first=wrap.querySelector?.('thead th');
 if(cell&&first&&wrap.scrollWidth>wrap.clientWidth){wrap.scrollLeft=Math.max(0,cell.offsetLeft-first.offsetWidth)}
 else wrap.scrollLeft=0;
}
function barChart(ds,mode){
 const points=mode==='year'?ds.map(d=>({label:MONTH[d.getMonth()],stat:stats(monthDays(d)),title:monthsLabel(d),future:localDate(d)>today,highlight:d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear()})):ds.map((d,i)=>({label:mode==='week'?DAY[d.getDay()]:(ds.length>16&&i%3!==0&&i!==ds.length-1?'':String(d.getDate())),stat:stats([d]),title:fmt(d,{day:'numeric',month:'short'}),future:localDate(d)>today,highlight:localDate(d)===today}));
 return '<div class="chart" role="img" aria-label="Habit completion: '+esc(points.filter(p=>!p.future&&p.stat.planned).map(p=>p.title+', '+p.stat.pct+' percent').join('; ')||'No data yet')+'"><div class="axis"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div><div class="bars-region"><div class="chart-grid"><i></i><i></i><i></i><i></i><i></i></div>'+points.map(p=>'<div class="bar-group" title="'+esc(p.title+': '+(p.future?'Future':p.stat.done+'/'+p.stat.planned+' completed'))+'"><div class="bar-track"><div class="bar-fill '+(p.future?'future':p.highlight?'highlight':'')+'" style="height:'+(p.stat.pct||0)+'%"></div></div><span class="bar-label">'+p.label+'</span></div>').join('')+'</div></div>';
}
function goalsPanel(){
 const month=localDate(monthStart(goalsCursor)).slice(0,7),goals=state.goals.filter(g=>g.month===month),done=goals.filter(g=>g.done).length;
 return '<section class="card panel"><div class="panel-heading"><div><h2>Monthly goals</h2><p>'+esc(monthsLabel(goalsCursor))+'</p></div><span class="goal-header-count">'+done+' of '+goals.length+' done</span></div><div class="date-nav" style="margin-bottom:12px">'+icon('‹','goal-prev','Previous goal month')+'<strong>'+esc(monthsLabel(goalsCursor))+'</strong>'+icon('›','goal-next','Next goal month')+'</div><div class="goals">'+(goals.length?goals.map(g=>'<div class="goal '+(g.done?'done':'')+'"><button class="check '+(g.done?'checked':'')+'" role="checkbox" aria-checked="'+g.done+'" aria-label="'+esc(g.title)+'" data-action="goal-check" data-id="'+esc(g.id)+'">✓</button><span class="goal-title">'+esc(g.title)+'</span><button class="habit-edit" data-action="edit-goal" data-id="'+esc(g.id)+'" aria-label="Edit goal">⋯</button></div>').join(''):'<div class="empty"><strong>Make this month count</strong>Add a goal you want to work towards.</div>')+'</div><form class="add-inline" id="goal-form"><input aria-label="New monthly goal" name="goal" required maxlength="160" placeholder="Add a monthly goal…"><button class="btn primary" type="submit" aria-label="Add goal">+</button></form></section>';
}
const SCENES={
 morning:{name:'Morning',greeting:'Good morning',headline:'Make today a good day.',message:'Take a small step toward the person you want to become.'},
 afternoon:{name:'Afternoon',greeting:'Good afternoon',headline:'Keep your momentum.',message:'Give yourself credit for what you have done and take the next small step.'},
 evening:{name:'Evening',greeting:'Good evening',headline:'Wind down with intention.',message:'Reflect on the small wins of today and check in with yourself.'},
 night:{name:'Night',greeting:'Good evening',headline:'Rest is part of progress.',message:'Celebrate what you accomplished today. Tomorrow is a fresh start.'}
};
function phaseAt(d){const h=d.getHours();return h>=5&&h<12?'morning':h>=12&&h<17?'afternoon':h>=17&&h<20?'evening':'night'}
function currentScene(){return sceneMode==='auto'?phaseAt(now):sceneMode}
function sceneArt(){
 const phase=currentScene();
 const stars=[[12,20],[21,11],[35,22],[49,12],[60,30],[73,13],[88,25],[93,11],[8,39],[46,36],[82,42],[30,38]];
 const trees=[{x:5,h:58,s:1.12},{x:12,h:45,s:.82},{x:24,h:30,s:.7},{x:77,h:43,s:.85},{x:85,h:58,s:1.15},{x:95,h:31,s:.72}];
 return '<div class="day-art" data-phase="'+phase+'" aria-hidden="true"><div class="sky-glow"></div>'+stars.map(([x,y],i)=>'<i class="scene-star" style="--x:'+x+'%;--y:'+y+'%;--delay:'+i*.24+'s"></i>').join('')+'<div class="celestial"><div class="sun-orb"></div><div class="moon-orb"></div></div><div class="cloud cloud-a"><i></i><i></i></div><div class="cloud cloud-b"><i></i><i></i></div><div class="cloud cloud-c"><i></i><i></i></div><span class="bird bird-a"></span><span class="bird bird-b"></span><span class="bird bird-c"></span><div class="mountain mountain-a"></div><div class="mountain mountain-b"></div><div class="mountain mountain-c"></div><div class="hill hill-back"></div><div class="hill hill-middle"></div><div class="lake"></div><div class="hill hill-front"></div><div class="pathway"></div><div class="cottage"><div class="cottage-roof"></div><div class="chimney"></div><div class="wall"><div class="window-pane"></div><div class="cottage-door"></div><div class="window-pane second"></div></div><div class="chimney-smoke"><i></i><i></i><i></i></div></div>'+trees.map((t,i)=>'<div class="scene-tree tree-'+i+'" style="--left:'+t.x+'%;--height:'+t.h+'px;--scale:'+t.s+';--delay:'+i*.45+'s"><i></i><b></b></div>').join('')+'<div class="meadow"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="hero-garden">'+activeHabits().filter(h=>eligible(h,parse(today))).slice(0,8).map((h,i)=>flowerArt(h,i,checked(h,today),true)).join('')+'</div><div class="scene-caption"><span class="scene-caption-dot"></span><span>'+SCENES[phase].name+' landscape</span></div></div>';
}
function heroPanel(t){
 const phase=currentScene(),scene=SCENES[phase],complete=t.planned>0&&t.done===t.planned;
 const pinned=visions().find(v=>v.pinned&&!v.achieved);
 return '<section class="hero visual-hero '+(scenePaused?'scene-paused':'')+'" data-phase="'+phase+'"><div class="hero-content"><div class="hero-top"><span class="hero-overline"><span class="hero-day-icon" aria-hidden="true">'+(phase==='night'?'☾':phase==='evening'?'◒':'☀')+'</span>'+esc(scene.name)+(sceneMode==='auto'?'':' preview')+'</span><div class="scene-controls"><label class="scene-select"><span class="sr-only">Illustration time of day</span><select id="scene-select" aria-label="Illustration time of day">'+[['auto','Auto scene'],['morning','Morning'],['afternoon','Afternoon'],['evening','Evening'],['night','Night']].map(([value,label])=>'<option value="'+value+'" '+(sceneMode===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label><button type="button" class="scene-motion" data-action="scene-motion" aria-pressed="'+scenePaused+'" aria-label="'+(scenePaused?'Resume illustration motion':'Pause illustration motion')+'" title="'+(scenePaused?'Resume illustration motion':'Pause illustration motion')+'">'+(scenePaused?'▶':'Ⅱ')+'</button></div></div><h2 id="hero-headline">'+esc(complete?'You showed up for yourself today!':scene.headline)+'</h2><p id="hero-message">'+esc(state.profile.focus||scene.message)+'</p><div class="hero-bottom"><div class="hero-status"><div class="ring" style="--pct:'+t.pct+'%;--from:'+lastRingPct+'%" role="img" aria-label="'+t.pct+' percent of today’s habits completed"><div class="ring-core">'+t.pct+'%</div></div><div><strong>'+t.done+' / '+t.planned+'</strong><small>habits completed today</small></div></div>'+button('Go to tracker','today-list','secondary hero-btn')+'</div>'+(pinned?'<button class="hero-vision" data-page="vision" title="Open vision board"><span>✦</span><span><small>Your pinned vision</small><strong>'+esc(pinned.title)+'</strong></span><span>↗</span></button>':'')+'</div>'+sceneArt()+'</section>';
}
function setScene(next){
 if(!['auto',...Object.keys(SCENES)].includes(next))return;
 sceneMode=next;
 const oldHero=document.querySelector('.visual-hero');
 if(!oldHero)return;
 const t=stats([parse(today)]);lastRingPct=t.pct;
 oldHero.outerHTML=heroPanel(t);document.querySelector('.visual-hero')?.classList.add('scene-enter');
}
function celebrateCheck(action,id,date){
 const next=[...document.querySelectorAll('[data-action="'+action+'"]')].find(b=>b.dataset.id===id&&(!date||b.dataset.date===date));
 if(next){next.classList.add('check-celebrate');next.focus({preventScroll:true})}
}
const VISION_CATS=['Career','Health & wellbeing','Personal growth','Relationships','Travel','Finances','Home','Other'];
const VISION_COLORS=['lavender','peach','sage','sky','rose','gold'];
const VISION_SYMBOLS={'Career':'↗','Health & wellbeing':'✳','Personal growth':'✿','Relationships':'♡','Travel':'✈','Finances':'◎','Home':'⌂','Other':'☼'};
let visionFilter='all',visionCategory='All categories',visionObjectURL='',modalBusy=false,visionFocus=false;
const visions=()=>Array.isArray(state.vision)?state.vision:(state.vision=[]);
const getVision=id=>visions().find(v=>v.id===id);
function visionImage(id){return backend.photoURL(id)}
function visionDate(value){return value?fmt(parse(value),{day:'numeric',month:'short',year:'numeric'}):''}
function visionMedia(v,small=false){
 return '<div class="vision-media vision-'+esc(v.color)+' '+(v.image&&visionImage(v.image)?'has-image':'')+'">'+(v.image&&visionImage(v.image)?'<img src="'+visionImage(v.image)+'" alt="" loading="'+(small?'eager':'lazy')+'" decoding="async">':'<div class="vision-art" aria-hidden="true"><span class="vision-orb"></span><span class="vision-arc"></span><span class="vision-planet"></span><span class="vision-symbol">'+(VISION_SYMBOLS[v.category]||'✿')+'</span></div>')+'</div>';
}
function visionStrip(){
 const pinned=visions().filter(v=>v.pinned).sort((a,b)=>Number(a.achieved)-Number(b.achieved));
 const tiles=pinned.map(v=>'<button class="vision-mini" data-action="vision-detail" data-id="'+esc(v.id)+'" aria-label="View '+esc(v.title)+'">'+visionMedia(v,true)+'<span class="vision-mini-info"><span class="vision-mini-cat">'+esc(v.category)+(v.achieved?' · Achieved':'')+'</span><strong>'+esc(v.title)+'</strong>'+(v.note?'<span class="vision-mini-note">'+esc(v.note)+'</span>':'')+(v.target?'<span class="vision-mini-date">◷ '+esc(visionDate(v.target))+'</span>':'')+'</span></button>').join('');
 const controls='<div class="button-group">'+button('+ Add vision','add-vision','secondary')+'<button class="btn subtle" data-page="vision">View board</button>'+(pinned.length?button('Focus view','vision-focus-dashboard','subtle'):'')+'</div>';
 const empty='<button class="vision-empty-mini" '+(visions().length?'data-page="vision"':'data-action="add-vision"')+'><span class="vision-stack" aria-hidden="true"><i></i><i></i><i>✿</i></span><span><strong>'+(visions().length?'Pin the visions you want to see':'Your future starts with a vision')+'</strong><small>'+(visions().length?'Choose a card from your board to keep it here every day.':'Create a collage of photos, intentions and goals that matter to you.')+'</small></span><span class="vision-plus">+</span></button>';
 return '<section class="card vision-strip"><div class="section-header"><div><div class="vision-label"><span aria-hidden="true">✿</span> <h2>My vision board</h2></div><p class="muted">'+(pinned.length?pinned.length+' pinned '+(pinned.length===1?'vision':'visions')+' to keep in sight':'Keep what you’re working toward in sight.')+'</p></div>'+controls+'</div>'+(pinned.length?'<div class="vision-mini-grid count-'+Math.min(pinned.length,3)+'">'+tiles+'</div>':empty)+'</section>';
}
function visionCard(v){
 return '<article class="vision-card card '+(v.achieved?'vision-achieved':'')+'"><div class="vision-card-media-wrap"><button class="vision-card-visual" data-action="vision-detail" data-id="'+esc(v.id)+'" aria-label="View '+esc(v.title)+'">'+visionMedia(v)+(v.achieved?'<span class="vision-achieved-chip">✓ Achieved</span>':'')+'</button><button class="vision-pin '+(v.pinned?'pinned':'')+'" data-action="vision-pin" data-id="'+esc(v.id)+'" aria-pressed="'+v.pinned+'" title="'+(v.pinned?'Unpin from dashboard':'Pin to dashboard')+'" aria-label="'+(v.pinned?'Unpin ':'Pin ')+esc(v.title)+'">'+(v.pinned?'★':'☆')+'</button></div><div class="vision-card-content"><div class="vision-card-meta"><span class="vision-category">'+esc(v.category)+'</span>'+(v.target?'<span class="vision-target">◷ '+esc(visionDate(v.target))+'</span>':'')+'</div><h3>'+esc(v.title)+'</h3>'+(v.note?'<p>'+esc(v.note)+'</p>':'')+'<div class="vision-card-foot"><button class="btn '+(v.achieved?'secondary':'subtle')+'" data-action="vision-achieve" data-id="'+esc(v.id)+'">'+(v.achieved?'Mark in progress':'Mark achieved')+'</button><button class="icon-btn vision-edit" data-action="edit-vision" data-id="'+esc(v.id)+'" aria-label="Edit '+esc(v.title)+'" title="Edit vision">⋯</button></div></div></article>';
}
function focusVisionPage(){
 const all=[...visions()].sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Number(a.achieved)-Number(b.achieved));
 return pageHeader('My vision board','A quiet moment to reconnect with your goals.',button('Exit focus view','vision-focus','secondary'))+'<section class="vision-focus-surface"><div class="vision-focus-grid">'+(all.length?all.map(v=>'<button class="vision-focus-card '+(v.image&&visionImage(v.image)?'vision-focus-photo':'vision-focus-text')+'" data-action="vision-detail" data-id="'+esc(v.id)+'" aria-label="View '+esc(v.title)+'">'+visionMedia(v)+'<div class="vision-focus-copy"><span>'+esc(v.category)+(v.achieved?' · Achieved':'')+'</span><h2>'+esc(v.title)+'</h2>'+(v.note?'<p>'+esc(v.note)+'</p>':'')+'</div></button>').join(''):'<div class="empty">Add a vision to build your collage.</div>')+'</div></section>';
}
function visionPage(){
 if(visionFocus)return focusVisionPage();
 const all=visions(),pinned=all.filter(v=>v.pinned).length,achieved=all.filter(v=>v.achieved).length;
 const filtered=all.filter(v=>(visionFilter==='all'||visionFilter==='pinned'&&v.pinned||visionFilter==='achieved'&&v.achieved||visionFilter==='progress'&&!v.achieved)&&(visionCategory==='All categories'||v.category===visionCategory)).sort((a,b)=>Number(b.pinned)-Number(a.pinned)||Number(a.achieved)-Number(b.achieved)||b.created.localeCompare(a.created));
 const hero='<div class="vision-board-banner"><div><h2>Make space for your dreams.</h2><p>Collect images, goals and reminders of the life you’re creating. Pin your most meaningful visions to your daily dashboard.</p></div><div class="vision-banner-collage" aria-hidden="true"><i></i><i></i><i>✿</i></div></div>';
 const filters='<div class="vision-toolbar"><div class="segmented vision-filters">'+[['all','All visions'],['pinned','Pinned'],['progress','In progress'],['achieved','Achieved']].map(([v,l])=>'<button data-action="vision-filter" data-filter="'+v+'" class="'+(visionFilter===v?'selected':'')+'">'+l+'</button>').join('')+'</div><label class="vision-category-filter"><span class="sr-only">Filter by category</span><select id="vision-category-filter" aria-label="Filter by category">'+opts(['All categories',...VISION_CATS],visionCategory)+'</select></label></div>';
 const empty='<div class="vision-empty-board"><div class="vision-empty-symbol" aria-hidden="true">✿</div><h2>What do you want to make real?</h2><p>Add your first vision or start with one of these areas of life.</p><div class="vision-suggestions">'+[['Career','lavender'],['Health & wellbeing','sage'],['Personal growth','peach'],['Travel','sky']].map(([cat,c])=>'<button class="vision-suggestion vision-'+c+'" data-action="add-vision" data-category="'+esc(cat)+'"><span aria-hidden="true">'+VISION_SYMBOLS[cat]+'</span><strong>'+esc(cat)+'</strong><span class="suggestion-add">+</span></button>').join('')+'</div>'+button('+ Create my first vision','add-vision')+'</div>';
 return pageHeader('Vision board','A place for the future you want to build.',(all.length?button('Focus view','vision-focus','secondary'):'')+button('+ Add vision','add-vision'))+hero+'<div class="vision-summary"><span><strong>'+all.length+'</strong> '+(all.length===1?'vision':'visions')+'</span><span><strong>'+pinned+'</strong> pinned to dashboard</span><span><strong>'+achieved+'</strong> achieved</span></div>'+filters+(all.length?(filtered.length?'<div class="vision-grid">'+filtered.map(visionCard).join('')+'<button class="vision-add-card" data-action="add-vision"><span>+</span><strong>Add a vision</strong></button></div>':'<div class="card empty vision-filter-empty"><strong>No matching visions</strong>Try another filter or add a new vision.</div>'):empty)
}
function visionDetail(v){
 openModal(v.title,v.category,visionMedia(v)+'<div class="vision-detail-meta">'+(v.achieved?'<span class="status-chip done">✓ Achieved</span>':'<span class="status-chip">In progress</span>')+(v.pinned?'<span class="vision-category">★ Pinned to dashboard</span>':'')+(v.target?'<span class="vision-target">◷ '+esc(visionDate(v.target))+'</span>':'')+'</div>'+(v.note?'<p class="vision-detail-note">'+esc(v.note)+'</p>':'')+'<div class="vision-detail-actions">'+button('Edit vision','edit-vision','secondary','data-id="'+esc(v.id)+'"')+button(v.pinned?'Unpin':'Pin to dashboard','vision-detail-pin','secondary','data-id="'+esc(v.id)+'"')+(v.image&&visionImage(v.image)?'<a class="btn secondary" href="'+visionImage(v.image)+'" download="vision-photo">Download photo</a>':'')+'</div>',()=>true,'Done','vision-detail');
}
function revokeVisionPreview(){if(visionObjectURL){URL.revokeObjectURL(visionObjectURL);visionObjectURL=''}}
function visionModal(v,category){
 if(!v&&visions().length>=100){showToast('Your board can hold up to 100 visions.');return}
 const item=v||{title:'',note:'',category:VISION_CATS.includes(category)?category:'Personal growth',color:'lavender',target:'',pinned:true,achieved:false,image:'',created:today};
 openModal(v?'Edit vision':'Add a vision',v?'Update the vision or refresh its photo.':'Add an image, a goal, or an intention to your personal board.',
 '<div class="vision-upload"><div class="vision-upload-preview" id="vision-upload-preview">'+(item.image?'<img src="'+visionImage(item.image)+'" alt="Current vision photo">':'<span aria-hidden="true">▧</span><strong>Add a photo</strong><small>JPG, PNG or WebP · up to 5 MB (optimized for storage)</small>')+'</div><div class="vision-upload-tools"><label class="btn secondary file-label">Choose photo<input type="file" id="vision-photo" name="photo" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" aria-label="Choose vision photo"></label><button type="button" class="btn subtle" id="vision-remove-photo" data-action="vision-remove-photo" '+(!item.image?'hidden':'')+'>Remove photo</button><input type="hidden" id="vision-remove-value" name="removeImage" value="0"></div><small id="vision-file-name" class="muted">Optional — your photo will be saved privately.</small></div>'+
 '<label class="field"><span>Vision title</span><input name="title" required maxlength="100" value="'+esc(item.title)+'" placeholder="e.g. Design my dream workspace"></label><label class="field"><span>Intention or affirmation (optional)</span><textarea name="note" maxlength="500" placeholder="Why does this matter to you?">'+esc(item.note)+'</textarea></label><div class="fields-grid"><label class="field"><span>Category</span><select name="category" aria-label="Category">'+opts(VISION_CATS,item.category)+'</select></label><label class="field"><span>Target date (optional)</span><input type="date" name="target" value="'+esc(item.target)+'"></label></div><div class="field"><span>Card color</span><div class="vision-color-options">'+VISION_COLORS.map(c=>'<label class="vision-swatch vision-'+c+'"><input type="radio" name="color" value="'+c+'" '+(item.color===c?'checked':'')+' aria-label="'+c+'"><span></span></label>').join('')+'</div><small>Used when you don’t upload an image.</small></div><label class="vision-pin-field"><input type="checkbox" name="pinned" '+(item.pinned?'checked':'')+'><span><strong>Pin to my dashboard</strong><small>Keep this vision visible every day.</small></span></label>'+(v?'<button type="button" class="danger-link vision-delete" data-action="delete-vision" data-id="'+esc(v.id)+'">Delete vision</button>':''),
 async form=>{
   const title=String(form.get('title')).trim();if(!title){showToast('Give your vision a title.');return false}
   let image=form.get('removeImage')==='1'?'':item.image;const file=form.get('photo');
   if(file&&file.size>0){
    if(file.size>5242880){$('#vision-file-name').textContent='Choose a photo under 5 MB.';showToast('Choose a photo under 5 MB.');return false}
    try{const response=await fetch('/api/vision-images',{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});const result=await response.json();if(!response.ok)throw Error(result.error||'Could not upload photo');image=result.id}catch(e){$('#vision-file-name').textContent=e.message||'Could not upload your photo.';showToast(e.message||'Could not upload your photo.');return false}
   }
   const data={title,note:String(form.get('note')).trim(),category:form.get('category'),color:form.get('color')||'lavender',target:String(form.get('target')||''),pinned:form.has('pinned'),image,achieved:item.achieved,created:item.created};
   if(v)Object.assign(v,data);else visions().push({id:uid(),...data});
   if(page==='vision'){visionFilter='all';visionCategory='All categories'}
   changed(v?'Vision updated':'Vision added to your board');return true;
 },v?'Save changes':'Add vision','vision-edit');
}
function updateVisionPhoto(fileInput){
 const file=fileInput.files?.[0];if(!file)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5242880){fileInput.value='';showToast('Choose a JPG, PNG or WebP photo under 5 MB.');return}
 revokeVisionPreview();visionObjectURL=URL.createObjectURL(file);$('#vision-upload-preview').innerHTML='<img src="'+esc(visionObjectURL)+'" alt="Selected photo preview">';$('#vision-remove-value').value='0';$('#vision-remove-photo').hidden=false;$('#vision-file-name').textContent=file.name;
}

// Bloom Garden: additive wellness state, preserving all existing trackers.
const MOOD_OPTIONS=[['low','😢','Low'],['tired','😴','Tired'],['okay','😐','Okay'],['good','🙂','Good'],['great','😄','Great']];
const FLOWER_COLORS=['#f0bd72','#c2a7ee','#f4a7a1','#9bd9d5','#e1b9d7','#c5d087','#9fc7f1','#f5cf86'];
let journalDate=today,themeMode='light';
function wellness(){return state.wellness||(state.wellness={settings:{waterGoal:8,sleepGoal:8},days:{}})}
function settings(){return state.wellness?.settings||{waterGoal:8,sleepGoal:8}}
function dayRecord(date=today,write=false){
 const d=state.wellness?.days?.[date];if(d)return d;
 const fresh={water:0,sleep:null,mood:null,gratitude:['','',''],note:'',focusMinutes:0,focusSessions:0};
 if(write)wellness().days[date]=fresh;
 return fresh;
}
function applyColorTheme(){
 document.documentElement?.setAttribute?.('data-theme',themeMode);
 const b=$('#theme-toggle');if(b){b.textContent=themeMode==='dark'?'☀':'☾';b.setAttribute('aria-label',themeMode==='dark'?'Switch to light mode':'Switch to dark mode');b.title=themeMode==='dark'?'Light mode':'Dark mode'}
}
function initTheme(){try{themeMode=localStorage.getItem('bloom.theme.v3')==='dark'?'dark':'light'}catch{}applyColorTheme()}
function flowerArt(h,i,done,hero=false){
 const color=FLOWER_COLORS[i%FLOWER_COLORS.length];
 return '<span class="bloom-plant '+(done?'flower-open':'flower-bud')+(hero?' scene-flower':'')+'" style="--petal:'+color+';--plant-delay:'+(-i*.4)+'s;--flower-x:'+(8+i*12)+'%;--plant-size:'+(hero?(i%2===0?.74:.91):1)+'" aria-hidden="true"><span class="plant-stem"></span><span class="plant-leaf leaf-left"></span><span class="plant-leaf leaf-right"></span><span class="plant-head">'+Array.from({length:5},(_,p)=>'<i style="--p:'+p+'"></i>').join('')+'<b></b></span><span class="plant-seed"></span><span class="plant-sparkle">✦</span></span>';
}
function wellnessHeader(title,caption,extra=''){return '<div class="well-card-head"><div><h2>'+title+'</h2><p>'+caption+'</p></div>'+extra+'</div>'}
function waterCard(date=today){
 const a=dayRecord(date),goal=settings().waterGoal,level=Math.min(100,a.water/goal*100);
 return '<section class="card wellness-card water-card" data-card="water">'+wellnessHeader('Hydration',a.water+' of '+goal+' glasses logged','<button class="well-icon" data-action="wellness-goals" title="Edit wellness goals" aria-label="Edit hydration goal">⚙</button>')+'<div class="water-art" aria-hidden="true"><div class="glass-shadow"></div><div class="water-stream"></div><div class="glass"><div class="water-fill" style="--level:'+level+'%;--prev:'+Math.max(0,(a.water-1)/goal*100)+'%"><i class="water-wave"></i><i class="water-wave wave-back"></i><b class="water-bubble b1"></b><b class="water-bubble b2"></b><b class="water-bubble b3"></b></div><div class="glass-reflection"></div></div><div class="glass-rim"></div><div class="glass-base"></div><span class="water-spark">✧</span><span class="water-spark second">✧</span></div><div class="water-counter"><strong>'+a.water+'</strong><span> / '+goal+' glasses</span></div><div class="water-dots" aria-hidden="true">'+Array.from({length:Math.min(goal,24)},(_,i)=>'<i class="'+(i<a.water?'filled':'')+'"></i>').join('')+'</div><div class="water-buttons"><button data-action="water-minus" class="well-icon" aria-label="Remove one glass" title="Remove one glass" '+(!a.water?'disabled':'')+'>−</button><button data-action="water-plus" class="well-primary" '+(a.water>=99?'disabled':'')+'>+ Pour a glass</button></div><p class="well-note">'+(a.water>=goal?'Your personal goal is logged.':'Your personal daily goal')+'</p></section>';
}
function sleepPosition(n){const angle=Math.PI*Math.max(0,Math.min(16,n))/16;return [50-45*Math.cos(angle),91-79*Math.sin(angle)]}
function sleepCard(date=today){
 const a=dayRecord(date),goal=settings().sleepGoal,preview=a.sleep??goal,[x,y]=sleepPosition(preview),days=listDays(addDays(parse(date),-6),7);
 return '<section class="card wellness-card sleep-card" data-card="sleep">'+wellnessHeader('Sleep','Your last night · '+goal+'h personal goal','<button class="well-icon" data-action="wellness-goals" aria-label="Edit sleep goal" title="Edit sleep goal">⚙</button>')+'<div class="sleep-arc" role="presentation" aria-hidden="true" style="--mx:'+x+'%;--my:'+y+'%;--arc-progress:'+preview/16*100+'%"><div class="sleep-stars"><i></i><i></i><i></i><i></i><i></i></div><div class="arc-track"></div><div class="sleep-moon"></div><div class="sleep-readout"><strong id="sleep-hours">'+(a.sleep===null?'—':a.sleep+'<small> h</small>')+'</strong><span id="sleep-label">'+(a.sleep===null?'Log your sleep':'Hours recorded')+'</span></div><span class="arc-edge start">0h</span><span class="arc-edge end">16h</span></div><label class="sleep-slider"><span class="sr-only">Hours slept, from zero to sixteen</span><input id="sleep-range" type="range" min="0" max="16" step=".5" value="'+preview+'" aria-label="Hours slept"></label><div class="sleep-controls"><span>Drag the moon or use the slider</span><button data-action="sleep-record" class="well-link">'+(a.sleep===null?'Log '+preview+'h':'Save hours')+'</button>'+(a.sleep!==null?'<button data-action="sleep-clear" class="well-link" aria-label="Clear sleep entry">Clear</button>':'')+'</div><div class="sleep-week">'+days.map(d=>{const n=dayRecord(localDate(d)).sleep;return '<div title="'+esc(fmt(d,{weekday:'short',day:'numeric',month:'short'}))+': '+(n===null?'No entry':n+' hours')+'"><span class="sleep-bar"><i style="height:'+(n===null?0:Math.max(5,n/16*100))+'%"></i></span><small>'+DAY[d.getDay()].slice(0,1)+'</small></div>'}).join('')+'</div></section>';
}
function groupHabit(category){return ['Wellness','Fitness'].includes(category)?'Body':category==='Learning'?'Mind':'Life'}
function balanceCard(){
 const ds=weekDays(now),groups=[['Body','#eca69b'],['Mind','#b9a9e8'],['Life','#a4d0b8']].map(([label,color])=>({label,color,...stats(ds,state.habits.filter(h=>groupHabit(h.category)===label))})),overall=stats(ds);
 return '<section class="card wellness-card balance-card">'+wellnessHeader('Life balance','Habit completion by area · this week','<button class="well-link" data-page="analytics">Analytics ↗</button>')+'<div class="balance-content"><div class="balance-rings" role="img" aria-label="'+esc(groups.map(x=>x.label+': '+(x.planned?x.pct+' percent':'No scheduled habits')).join(', '))+'">'+groups.map((g,i)=>'<i class="balance-ring ring-'+i+'" style="--ring-color:'+g.color+';--ring-pct:'+g.pct+'%"></i>').join('')+'<div class="balance-center"><strong>'+(overall.planned?overall.pct+'%':'—')+'</strong><small>overall</small></div></div><div class="balance-legend">'+groups.map(g=>'<div><span class="balance-dot" style="background:'+g.color+'"></span><span>'+g.label+'</span><strong>'+(g.planned?g.pct+'%':'—')+'</strong><small>'+g.done+'/'+g.planned+'</small></div>').join('')+'</div></div><p class="well-note">A reflection of your check-ins, not a health score.</p></section>';
}
function moodSelector(date=today){
 const mood=dayRecord(date).mood;
 return '<div class="mood-options" role="group" aria-label="How do you feel?">'+MOOD_OPTIONS.map(([key,emoji,label])=>'<button type="button" class="mood-option '+(mood===key?'selected':'')+'" data-action="mood-select" data-mood="'+key+'" data-date="'+date+'" aria-pressed="'+(mood===key)+'"><span>'+emoji+'</span><small>'+label+'</small></button>').join('')+'</div>';
}
function moodCard(){
 const mood=dayRecord().mood;
 return '<section class="card wellness-card mood-card">'+wellnessHeader('How are you, really?',mood?'Your check-in is saved for today.':'Take a moment to notice how you feel.','<button class="well-link" data-page="journal">Journal ↗</button>')+moodSelector()+'<div class="mood-reflect"><span>✎</span><div><strong>Make a little space</strong><p>Three good things, a thought, or anything on your mind.</p></div><button class="well-icon" data-page="journal" aria-label="Open your journal">↗</button></div></section>';
}
function journalPage(){
 const d=dayRecord(journalDate),days=listDays(addDays(parse(today),-6),7);
 return pageHeader('Daily journal','A quiet place to check in, remember and reflect.','<button class="btn secondary" data-action="journal-today">Today</button>')+
 '<section class="journal-banner"><div><span class="journal-eyebrow">YOUR LITTLE MOMENT</span><h2>Come as you are.</h2><p>There is no right or wrong way to feel.</p></div><span class="journal-illustration" aria-hidden="true">☾<i>✦</i><b>✧</b></span></section>'+
 '<div class="journal-date-row card"><div><h2>'+esc(fmt(parse(journalDate),{weekday:'long',day:'numeric',month:'long',year:'numeric'}))+'</h2><p>'+ (journalDate===today?'Today’s entry':'Past reflection')+'</p></div><div class="journal-nav"><button class="well-icon" data-action="journal-prev" aria-label="Previous day">‹</button><input type="date" id="journal-date" aria-label="Select journal date" max="'+today+'" value="'+journalDate+'"><button class="well-icon" data-action="journal-next" aria-label="Next day" '+(journalDate>=today?'disabled':'')+'>›</button></div></div>'+
 '<div class="journal-layout"><div class="journal-main"><section class="card wellness-card">'+wellnessHeader('How do you feel?','Choose the mood that feels closest.')+moodSelector(journalDate)+'</section>'+
 '<section class="card wellness-card reflection-card"><form id="reflection-form"><div class="well-card-head"><div><h2>Three good things</h2><p>Notice small moments worth remembering.</p></div><span class="journal-saved">Private entry</span></div><div class="gratitude-fields">'+['Something you appreciated','A little win','Something you noticed'].map((ph,i)=>'<label><span>'+['01','02','03'][i]+'</span><input aria-label="'+ph+'" data-journal-field="gratitude" data-index="'+i+'" maxlength="240" placeholder="'+ph+'…" value="'+esc(d.gratitude[i])+'"></label>').join('')+'</div><label class="journal-notes"><span>On your mind</span><small>Write freely. This is just for you.</small><textarea data-journal-field="note" maxlength="2000" rows="5" placeholder="What’s been on your mind today?">'+esc(d.note)+'</textarea></label><div class="reflection-actions"><span>Changes save automatically.</span><button type="submit" class="btn primary">Save reflection</button></div></form></section></div>'+
 '<div class="journal-aside"><section class="card wellness-card">'+wellnessHeader('Your week','Select a day to revisit your thoughts.')+'<div class="journal-week">'+days.map(day=>{const date=localDate(day),entry=dayRecord(date),m=MOOD_OPTIONS.find(x=>x[0]===entry.mood);return '<button class="journal-week-day '+(date===journalDate?'selected':'')+'" data-action="journal-select" data-date="'+date+'" aria-pressed="'+(date===journalDate)+'"><span><strong>'+DAY[day.getDay()]+'</strong><small>'+day.getDate()+'</small></span><span class="week-mood">'+(m?m[1]:'·')+'</span><small>'+(entry.note||entry.gratitude.some(Boolean)?'Reflection':m?'Mood logged':'No entry')+'</small></button>'}).join('')+'</div></section><section class="card wellness-card journal-snapshot">'+wellnessHeader('Wellness summary','Your wellness records for this date.')+'<div><span>Hydration</span><strong>'+d.water+' glasses</strong></div><div><span>Sleep</span><strong>'+(d.sleep===null?'Not logged':d.sleep+' h')+'</strong></div><button class="btn secondary" data-page="overview">Go to overview</button></section></div></div>';
}
function goalsWellnessModal(){
 const s=settings();
 openModal('Wellness goals','Choose your own daily targets. These are personal tracking preferences, not recommendations.','<label class="field"><span>Glasses of water per day</span><input type="number" name="waterGoal" min="1" max="24" step="1" required value="'+s.waterGoal+'"></label><label class="field"><span>Hours of sleep</span><input type="number" name="sleepGoal" min="1" max="16" step=".5" required value="'+s.sleepGoal+'"></label>',fd=>{const w=Number(fd.get('waterGoal')),s=Number(fd.get('sleepGoal'));if(!Number.isInteger(w)||w<1||w>24||!Number.isFinite(s)||s<1||s>16)return false;wellness().settings={waterGoal:w,sleepGoal:s};changed('Your wellness goals are saved.');return true;});
}
function setSleepPreview(n){const arc=$('.sleep-arc'),range=$('#sleep-range');if(!arc||!range)return;const [x,y]=sleepPosition(n);range.value=n;arc.style.setProperty('--mx',x+'%');arc.style.setProperty('--my',y+'%');$('#sleep-hours').innerHTML=n+'<small> h</small>';$('#sleep-label').textContent='Hours selected';}
function recordSleep(n){if(!Number.isFinite(n)||n<0||n>16)return;dayRecord(today,true).sleep=n;changed('Sleep logged.');}
function setJournalDate(date){if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parse(date).getTime())||date>today||date<'1900-01-01')return;journalDate=date;render()}

const ROUTINE_PACKS=[
 {id:'creative',title:'Creative practice',tag:'Make & explore',tone:'lavender',symbol:'✳',desc:'Make more room for ideas, even on busy days.',habits:[['Sketch an idea','Personal'],['Explore a new inspiration','Learning'],['Reflect on what I made','Personal']]},
 {id:'reset',title:'Everyday reset',tag:'Slow down',tone:'peach',symbol:'◒',desc:'A few simple moments to feel more present.',habits:[['Tidy one small space','Personal'],['Take a mindful break','Wellness'],['Write one good thing','Personal']]},
 {id:'study',title:'Learning mode',tag:'Learn & grow',tone:'lime',symbol:'↗',desc:'Build a regular practice around something you want to learn.',habits:[['Review what I learned','Learning'],['Read a few pages','Learning'],['Practice one skill','Learning']]},
 {id:'movement',title:'Move your way',tag:'Body & energy',tone:'blue',symbol:'⌁',desc:'Create space for movement you genuinely enjoy.',habits:[['Take a movement break','Fitness'],['Stretch gently','Wellness'],['Plan a movement session','Fitness']]}
];
let landingPreview=false;
if(backend.prototype&&backend.landingFirst){try{landingPreview=!location.hash&&!sessionStorage.getItem('bloom.studio.explored')}catch{landingPreview=!location.hash}}

function weekStory(){
 const ds=listDays(addDays(parse(today),-6),7),total=stats(ds),active=ds.filter(d=>stats([d]).done>0).length,logged=ds.filter(d=>dayRecord(localDate(d)).mood!==null).length;
 const wins=state.habits.map(h=>({h,...stats(ds,[h])})).filter(x=>x.done>0).sort((a,b)=>b.done-a.done);
 return {ds,total,active,logged,best:wins[0]||null,label:fmt(ds[0],{day:'numeric',month:'short'})+' – '+fmt(ds[6],{day:'numeric',month:'short'})};
}
function storyPanel(){
 const s=weekStory();
 return '<section class="card story-panel"><div class="story-left"><span class="story-date">'+esc(s.label)+'</span><h2>Little wins, big energy.</h2><p>'+(s.active?'You checked in on '+s.active+' of the last 7 days.' : 'Your story starts with the first small step.')+(s.best?' Your most-practiced habit was <strong>'+esc(s.best.h.name)+'</strong>.':'')+'</p><button class="btn story-btn" data-action="make-postcard">Make a progress postcard ↗</button></div><div class="story-metrics"><div><span>Habit check-ins</span><strong>'+s.total.done+'</strong><small>Completed in the last 7 days</small></div><div><span>Completion</span><strong>'+s.total.pct+'<small>%</small></strong><small>Scheduled habits completed</small></div><div class="story-week">'+s.ds.map(d=>{const st=stats([d]);return '<div title="'+esc(fmt(d,{weekday:'short',month:'short',day:'numeric'}))+': '+st.done+' completed"><i class="'+(st.done?'active':'')+'"><b style="height:'+st.pct+'%"></b></i><small>'+DAY[d.getDay()].slice(0,1)+'</small></div>'}).join('')+'</div></div></section>';
}
function postcardModal(){
 const s=weekStory();
 openModal('Your progress postcard','Choose the numbers you feel comfortable sharing. Your name, habit titles, mood, journal, email and photos will never be included.','<div class="postcard-preview"><span>bloom<span>.</span></span><div class="postcard-preview-orb">✳</div><h3>Small wins.<br>Real growth.</h3><p>'+esc(s.label)+'</p><div><span>Style preview · Your selected metrics appear in the downloaded image</span></div></div><div class="postcard-fields"><label class="studio-choice"><input type="checkbox" checked name="metrics" value="active"><span><strong>Days with a check-in</strong><small>'+s.active+' of 7 days</small></span></label><label class="studio-choice"><input type="checkbox" checked name="metrics" value="checks"><span><strong>Completed habit check-ins</strong><small>'+s.total.done+'</small></span></label><label class="studio-choice"><input type="checkbox" name="metrics" value="completion"><span><strong>Completion rate</strong><small>'+s.total.pct+'%</small></span></label></div><p class="muted">Downloads an image to your device. Nothing is shared automatically.</p>',async fd=>{
 const fields=fd.getAll('metrics');if(!fields.length){showToast('Select at least one item for your postcard.');return false}
 await makePostcard(s,fields);return true
 },'Download PNG');
}
async function makePostcard(s,fields){
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image generation is not supported here.');
 const g=ctx.createLinearGradient(0,0,1080,1350);g.addColorStop(0,'#f8e7d8');g.addColorStop(.48,'#eee3ff');g.addColorStop(1,'#f5eacb');ctx.fillStyle=g;ctx.fillRect(0,0,1080,1350);
 ctx.fillStyle='#2b1d44';ctx.font='bold 58px Arial';ctx.fillText('bloom.',82,135);
 ctx.font='25px Arial';ctx.fillText('LIFE, AT YOUR PACE',86,180);
 ctx.lineWidth=2;ctx.strokeStyle='#7d61aa80';for(let i=0;i<3;i++){ctx.beginPath();ctx.ellipse(770,335,100+i*43,52+i*32,-.7,0,Math.PI*2);ctx.stroke()}
 const orb=ctx.createRadialGradient(744,295,10,770,335,133);orb.addColorStop(0,'#fff8c7');orb.addColorStop(.43,'#eadc99');orb.addColorStop(1,'#ab86de');ctx.fillStyle=orb;ctx.beginPath();ctx.arc(770,335,110,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#2b1d44';ctx.font='80px Georgia';ctx.fillText('Small wins.',82,490);ctx.fillText('Real growth.',82,582);
 ctx.fillStyle='#5a4b66';ctx.font='32px Arial';ctx.fillText(s.label,86,648);
 const items=[];if(fields.includes('active'))items.push([s.active+'/7','days I showed up']);if(fields.includes('checks'))items.push([String(s.total.done),'habit check-ins']);if(fields.includes('completion'))items.push([s.total.pct+'%','completion rate']);
 items.forEach(([value,label],i)=>{const y=720+i*146;ctx.fillStyle='#ffffffa8';ctx.beginPath();ctx.roundRect(84,y,912,122,24);ctx.fill();ctx.fillStyle='#302347';ctx.font='bold 48px Arial';ctx.fillText(value,116,y+57);ctx.font='27px Arial';ctx.fillText(label,116,y+95)});
 ctx.fillStyle='#53416e';ctx.font='27px Arial';ctx.fillText('Made with Bloom · Your pace is enough.',84,1260);ctx.font='22px Arial';ctx.fillText(backend.prototype?'My personal Bloom':location.host,84,1300);
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Could not create the postcard.');
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='bloom-progress-'+today+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);showToast('Your postcard is ready to share.');
}
function routineStudio(){
 return pageHeader('Routine studio','Choose what matters to you. Start with a small routine, then make it your own.')+
 '<section class="studio-banner"><div><span class="plan-kicker">DESIGNED BY YOU</span><h2>Make a routine that feels like you.</h2><p>No perfect schedules, no one-size-fits-all plans.</p></div><div class="routine-sculpture" aria-hidden="true"><span>✳</span><i></i><b></b></div></section>'+
 '<div class="pack-grid">'+ROUTINE_PACKS.map(pack=>'<article class="card pack-card pack-'+pack.tone+'"><div class="pack-illustration"><span>'+pack.symbol+'</span><small>'+esc(pack.tag)+'</small><i></i></div><div class="pack-copy"><h2>'+esc(pack.title)+'</h2><p>'+esc(pack.desc)+'</p><ul>'+pack.habits.map(([name])=>'<li>'+esc(name)+'</li>').join('')+'</ul><button class="btn primary" data-action="use-pack" data-pack="'+pack.id+'">Personalize this routine ↗</button></div></article>').join('')+'</div><section class="card routine-custom"><div><h2>Something entirely yours?</h2><p>Build a habit from scratch, whenever you’re ready.</p></div>'+button('+ Create habit','add-habit')+'</section>';
}
function usePackModal(id){
 const pack=ROUTINE_PACKS.find(p=>p.id===id);if(!pack)return;
 const known=new Set(activeHabits().map(h=>h.name.trim().toLowerCase()));
 const available=pack.habits.filter(([name])=>!known.has(name.toLowerCase()));
 if(!available.length){showToast('You already have all of these habits.');return}
 openModal(pack.title,'Choose the habits you want. You can change each habit’s schedule later.','<div class="studio-choice-list">'+available.map(([name,cat],i)=>'<label class="studio-choice"><input type="checkbox" name="packhabit" value="'+i+'" checked><span><strong>'+esc(name)+'</strong><small>'+esc(cat)+' · daily to start</small></span></label>').join('')+'</div>',fd=>{
 const selected=[...new Set(fd.getAll('packhabit').map(Number))].filter(i=>Number.isInteger(i)&&available[i]);
 if(!selected.length){showToast('Choose at least one habit.');return false}
 if(state.habits.length+selected.length>100){showToast('Your tracker supports up to 100 habits.');return false}
 selected.forEach(i=>{const [name,category]=available[i];state.habits.push({id:uid(),name,category,start:today,days:[0,1,2,3,4,5,6]})});
 changed(selected.length+' new '+(selected.length===1?'habit':'habits')+' added to your routine.');nav('habits');return true;
 },'Add selected habits');
}
function landingPage(){
 const demo=backend.prototype?'button':'a',demoAttrs=backend.prototype?'type="button" data-action="launch-demo"':'href="./demo.html"';
 const start=backend.prototype?'data-action="launch-demo"':'data-action="google-signin"';
 const startLabel=backend.prototype?'Explore interactive demo':'Continue with Google';
 return '<div class="public-landing"><header class="public-nav"><a class="public-brand" href="#" aria-label="Bloom home"><span class="brand-mark"><i></i><i></i><i></i></span><strong>bloom<span>.</span></strong></a><nav aria-label="Site navigation"><button data-action="landing-scroll" data-target="how-bloom-works">How it works</button><button data-action="landing-scroll" data-target="bloom-features">Explore features</button></nav><button type="button" class="public-top-cta" '+start+'>'+startLabel+' ↗</button></header><div class="public-main"><section class="public-hero"><div class="public-copy"><span class="public-hero-label"><i></i> YOUR PACE. YOUR SPACE.</span><h1>Life, at your<br>own <em>pace.</em></h1><p>Build habits that feel like you. Make room for your dreams, your wellbeing, and the little things that make a day yours.</p><div class="public-ctas"><button class="public-primary" '+start+'>'+startLabel+' <span>↗</span></button>'+(backend.prototype?'':'<'+demo+' class="public-secondary" '+demoAttrs+'>Try the demo</'+demo+'>')+'</div><p class="public-small">'+(backend.prototype?'Start with a clean tracker · no account needed':'Google sign-in · Personal tracker · No public leaderboard')+'</p></div><div class="public-visual"><div class="public-orbit-card public-tracker-preview"><div class="public-orbit-top"><span>My habit tracker</span><span>✓</span></div><div class="public-preview-progress"><strong>0 <small>/ 6</small></strong><span>Habits complete today</span><i><b></b></i></div><div class="public-preview-table" aria-label="Example habit tracker">'+[['Wake up on time',false],['Drink water',false],['Read a few pages',false],['Move my body',false],['Meditate',false],['Journal',false]].map(([name,done])=>'<div><span>'+name+'</span><i class="'+(done?'done':'')+'">'+(done?'✓':'')+'</i></div>').join('')+'</div><div class="public-orbit-bottom"><span>Daily · Weekly · Monthly</span><strong>At your pace</strong></div></div><div class="public-float float-mood"><span>✧</span><div><strong>Today’s progress</strong><small>Track the habits that matter.</small></div></div><div class="public-float float-week"><span>✓</span><div><strong>A fresh start</strong><small>Make it yours</small></div></div></div></section><section class="public-strip" id="how-bloom-works"><div><h3>Check in.</h3><p>Keep track of the little actions you want to repeat.</p></div><div><h3>Make it yours.</h3><p>Choose habits, create a routine and keep your vision close.</p></div><div><h3>Notice your progress.</h3><p>Celebrate the small moments that actually matter to you.</p></div></section><section class="public-feature-section" id="bloom-features"><div class="public-section-heading"><h2>One space.<br><em>All your little things.</em></h2><p>Personal tools that work together, without making life feel like a checklist.</p></div><div class="public-features"><article class="public-feature feature-rhythm"><div class="feature-art"><span>◐</span><i></i><b></b></div><h3>Habit tracker</h3><p>Check off habits in daily, weekly and monthly views.</p></article><article class="public-feature feature-journal"><div class="feature-art"><span>✎</span><i></i><b></b></div><h3>Reflect, not just track</h3><p>Make space for feelings and your own private thoughts.</p></article><article class="public-feature feature-vision"><div class="feature-art"><span>✳</span><i></i><b></b></div><h3>See your future</h3><p>Keep your vision board and goals close to the day.</p></article><article class="public-feature feature-story"><div class="feature-art"><span>↗</span><i></i><b></b></div><h3>Celebrate small wins</h3><p>Understand your weekly story and download a progress postcard.</p></article></div></section><section class="public-bottom"><h2>Become, without the pressure.</h2><p>Try Bloom, make it your own and build a routine that works for you.</p><button class="public-primary" '+start+'>'+startLabel+' ↗</button></section><footer class="public-footer"><span>bloom.</span>'+(backend.prototype?'<button type="button" class="public-footer-link" data-action="privacy-info">Privacy &amp; data</button>':'<a class="public-footer-link" href="./privacy.html">Privacy &amp; data</a>')+'<span>No public leaderboard</span></footer></div></div>';
}
function launchDemo(){if(authRequired&&!sessionReady){backend.signIn();return}landingPreview=false;try{sessionStorage.setItem('bloom.studio.explored','1')}catch{}page='overview';location.hash='overview';render();window.scrollTo({top:0,behavior:'auto'})}

function overview(){
 const t=stats([parse(today)]),greeting=SCENES[phaseAt(now)].greeting;
 return '<div class="page-header studio-heading essentials-heading"><div><span class="rhythm-date">'+esc(dates.format(now))+'</span><h1>'+esc(greeting+(firstName()==='there'?'.':', '+firstName()+'.'))+'</h1></div></div>'+
 heroPanel(t)+tracker()+visionStrip()+
 '<section class="essentials-wellness" aria-labelledby="wellbeing-heading"><div class="essentials-section-heading"><h2 id="wellbeing-heading">Wellbeing</h2></div><div class="wellness-grid essentials-wellness-grid">'+waterCard()+sleepCard()+moodCard()+balanceCard()+'</div></section>'+
 '<div class="two-cols essentials-insights"><section class="card panel"><div class="panel-heading"><div><h2>Daily consistency</h2><p>Your completion rate this week</p></div><button class="btn subtle" data-page="analytics">See analytics</button></div>'+barChart(weekDays(now),'week')+'</section>'+goalsPanel()+'</div>'+
 storyPanel();
}
function habitsPage(){const hs=activeHabits(),w=stats(weekDays(trackerCursor)),m=stats(monthDays(trackerCursor));return pageHeader('Habit tracker','Build a routine in your own time.')+tracker()+'<div class="section-grid">'+kpi('Active habits',hs.length,'Your current routine','☑','green')+kpi('Weekly completion',w.pct+'<span>%</span>',w.done+' of '+w.planned+' elapsed check-ins','▥','purple')+kpi('Monthly completion',m.pct+'<span>%</span>',m.done+' of '+m.planned+' elapsed check-ins','◔','blue')+'</div><div class="two-cols">'+goalsPanel()+'<section class="card panel"><div class="panel-heading"><div><h2>Manage habits</h2><p>Change your habit name, category or schedule.</p></div></div>'+ (hs.length?hs.map(h=>'<div class="goal"><span class="category-dot cat-'+esc(h.category)+'"></span><span class="goal-title">'+esc(h.name)+'</span><button class="btn subtle" data-action="edit-habit" data-id="'+esc(h.id)+'">Edit</button></div>').join(''):'<div class="empty">No active habits. Add your first one!</div>')+(state.habits.some(h=>h.archived)?'<h3 style="margin:19px 0 10px">Archived</h3>'+state.habits.filter(h=>h.archived).map(h=>'<div class="goal"><span class="goal-title">'+esc(h.name)+'</span><button class="btn subtle" data-action="restore-habit" data-id="'+esc(h.id)+'">Restore</button></div>').join(''):'')+'</section></div>'}
function workoutPage(){
 const month=localDate(monthStart(workoutCursor)).slice(0,7),all=state.workouts.filter(w=>w.date.startsWith(month)),complete=all.filter(w=>w.status==='completed'),ds=weekDays(workoutCursor);
 const list=all.filter(w=>(workoutFilter==='all'||w.status===workoutFilter)&&(!selectedWorkoutDate||w.date===selectedWorkoutDate)).sort((a,b)=>b.date.localeCompare(a.date));
 const mins=complete.reduce((a,w)=>a+w.minutes,0);
 return pageHeader('Workouts','Plan your movement and keep a record of what you’ve done.',button('+ Log workout','add-workout'))+'<div class="section-grid">'+kpi('Completed sessions',complete.length,monthsLabel(workoutCursor),'✓','green')+kpi('Time logged',mins+' <span>min</span>','Completed sessions only','◷','purple')+kpi('Planned sessions',all.filter(w=>w.status==='planned').length,'This month','▦','gold')+'</div>'+
 '<section class="card tracker"><div class="section-header"><div><h2>Workout week</h2><p class="muted">Select a day to plan or view workouts.</p></div></div><div class="tracker-controls"><div class="date-nav">'+icon('‹','workout-prev','Previous week')+'<strong>'+esc(weekLabel(ds))+'</strong>'+icon('›','workout-next','Next week')+button('Today','workout-today','subtle')+'</div></div><div class="table-scroll"><div class="week-workouts">'+ds.map(d=>{const date=localDate(d),workouts=state.workouts.filter(w=>w.date===date);return '<div class="workout-day '+(date===today?'current':'')+'"><button class="btn subtle day-label" data-action="workout-select-day" data-date="'+date+'" title="Filter workout history">'+DAY[d.getDay()]+'<span class="day-date">'+d.getDate()+'</span></button>'+workouts.map(w=>'<button class="workout-tag '+w.status+'" data-action="edit-workout" data-id="'+esc(w.id)+'">'+(w.status==='completed'?'✓ ':'◷ ')+esc(w.name)+'</button>').join('')+'<button class="add-day" data-action="add-workout" data-date="'+date+'">+ Add</button></div>'}).join('')+'</div></div></section>'+
 '<section class="card panel"><div class="section-header"><div><h2>Workout history</h2><p class="muted">'+(selectedWorkoutDate?esc(fmt(parse(selectedWorkoutDate),{weekday:'long',day:'numeric',month:'long'})):esc(monthsLabel(workoutCursor)))+'</p></div>'+button('+ Add workout','add-workout','secondary')+'</div><div class="tracker-controls"><div class="date-nav">'+icon('‹','workout-month-prev','Previous month')+'<strong>'+esc(monthsLabel(workoutCursor))+'</strong>'+icon('›','workout-month-next','Next month')+(selectedWorkoutDate?button('Clear day','clear-workout-day','subtle'):'')+'</div><div class="segmented">'+['all','completed','planned'].map(s=>'<button data-action="workout-filter" data-filter="'+s+'" class="'+(workoutFilter===s?'selected':'')+'">'+s[0].toUpperCase()+s.slice(1)+'</button>').join('')+'</div></div><div class="workout-list">'+(list.length?list.map(w=>'<div class="workout-row"><span class="workout-symbol">⌁</span><div><h3>'+esc(w.name)+'</h3><p>'+esc(w.type)+(w.notes?' · '+esc(w.notes):'')+'</p></div><div class="workout-date"><span>'+esc(fmt(parse(w.date),{day:'numeric',month:'short'}))+'</span><p>'+DAY[parse(w.date).getDay()]+'</p></div><span class="workout-minutes">'+(w.minutes?w.minutes+' min':'—')+'</span><button class="status-chip '+(w.status==='completed'?'done':'')+'" style="border:0" title="Change workout status" data-action="workout-toggle" data-id="'+esc(w.id)+'">'+esc(w.status==='completed'?'Completed':'Planned')+'</button><button class="habit-edit" data-action="edit-workout" data-id="'+esc(w.id)+'" aria-label="Edit workout">⋯</button></div>').join(''):'<div class="empty"><strong>No workouts logged here yet</strong>Add a session to your schedule or record one you’ve finished.</div>')+'</div></section>'
}
function analyzePage(){
 let ds=analyticsMode==='week'?weekDays(analyticsCursor):analyticsMode==='month'?monthDays(analyticsCursor):listDays(new Date(analyticsCursor.getFullYear(),0,1),Math.round((new Date(analyticsCursor.getFullYear()+1,0,1)-new Date(analyticsCursor.getFullYear(),0,1))/86400000)),s=stats(ds);
 const ms=Array.from({length:12},(_,i)=>new Date(analyticsCursor.getFullYear(),i,1));
 const label=analyticsMode==='week'?weekLabel(ds):analyticsMode==='month'?monthsLabel(analyticsCursor):String(analyticsCursor.getFullYear());
 const hs=getHabits(ds).map(h=>({h,...stats(ds,[h])})).filter(s=>s.planned).sort((a,b)=>b.pct-a.pct);
 const dss=new Set(ds.map(localDate));const sessions=state.workouts.filter(w=>dss.has(w.date)&&w.status==='completed');
 const periodGoals=state.goals.filter(g=>analyticsMode==='year'?g.month.startsWith(String(analyticsCursor.getFullYear())):g.month===localDate(analyticsCursor).slice(0,7));
 const monthCalendar=monthDays(analyticsCursor),offset=(monthCalendar[0].getDay()-state.profile.weekStart+7)%7;
 const days=Array.from({length:7},(_,i)=>DAY[(i+state.profile.weekStart)%7]);
 return pageHeader('Your progress','Understand your consistency, celebrate your wins, and keep moving forward.',button('Export data','export','secondary'))+
 '<div class="tracker-controls"><div class="date-nav">'+icon('‹','analytics-prev','Previous period')+'<strong>'+esc(label)+'</strong>'+icon('›','analytics-next','Next period')+button('Today','analytics-today','subtle')+'</div><div class="segmented">'+['week','month','year'].map(v=>'<button data-action="analytics-mode" data-mode="'+v+'" class="'+(analyticsMode===v?'selected':'')+'">'+({week:'Weekly',month:'Monthly',year:'Yearly'}[v])+'</button>').join('')+'</div></div>'+
 '<div class="kpis">'+kpi('Check-ins completed',s.done,'of '+s.planned+' elapsed check-ins','✓','green')+kpi('Completion rate',s.pct+'<span>%</span>','Across scheduled habits','▥','purple')+kpi('Workout sessions',sessions.length,'Completed in period','⌁','blue')+kpi('Goals achieved',periodGoals.filter(g=>g.done).length+' <span>/ '+periodGoals.length+'</span>',analyticsMode==='year'?'This year':'Selected month','◎','gold')+'</div>'+
 '<div class="two-cols"><section class="card panel"><div class="panel-heading"><div><h2>'+ (analyticsMode==='year'?'Completion by month':'Daily completion')+'</h2><p>Percent of scheduled check-ins completed</p></div><span class="goal-header-count">'+s.pct+'% overall</span></div>'+barChart(analyticsMode==='year'?ms:ds,analyticsMode)+'</section><section class="card panel"><div class="panel-heading"><div><h2>Habit breakdown</h2><p>Consistency by individual habit</p></div></div>'+(hs.length?hs.map(({h,pct,done,planned})=>'<div class="rank-row"><strong>'+esc(h.name)+'</strong><div class="mini-progress" title="'+done+' of '+planned+'"><i style="width:'+pct+'%"></i></div><span>'+pct+'%</span></div>').join(''):'<div class="empty">No scheduled opportunities in this period.</div>')+'</section></div>'+
 '<div class="two-cols"><section class="card panel"><div class="panel-heading"><div><h2>'+ (analyticsMode==='year'?'Year at a glance':'Activity calendar')+'</h2><p>'+esc(analyticsMode==='year'?String(analyticsCursor.getFullYear()):monthsLabel(analyticsCursor))+'</p></div></div>'+ (analyticsMode==='year'?'<div class="year-grid">'+ms.map(d=>{const v=stats(monthDays(d));return '<button class="year-month" data-action="analytics-month-select" data-date="'+localDate(d)+'"><strong>'+MONTH[d.getMonth()]+'</strong><div class="value">'+v.pct+'%</div><div class="mini-progress"><i style="width:'+v.pct+'%"></i></div><small>'+v.done+' / '+v.planned+' check-ins</small></button>'}).join('')+'</div>':'<div class="heat-grid">'+days.map(d=>'<div>'+d+'</div>').join('')+'<div></div>'.repeat(offset)+monthCalendar.map(d=>{const v=stats([d]),color=v.pct>=100?'#82b68d':v.pct>=75?'#a6cda9':v.pct>=50?'#c1ddc4':v.pct>0?'#dfeddb':'#eff2ed';return '<button data-action="heat-date" data-date="'+localDate(d)+'" title="'+esc(fmt(d,{day:'numeric',month:'short'})+': '+v.done+'/'+v.planned+' completed')+'" aria-label="'+esc(fmt(d,{day:'numeric',month:'short'})+': '+v.done+' of '+v.planned+' completed')+'" style="background:'+color+'" '+(localDate(d)>today?'disabled':'')+'>'+d.getDate()+'</button>'}).join('')+'</div><div class="legend" style="margin-top:13px;font-size:12px;color:#829281"><span>Less</span>'+['#eff2ed','#dfeddb','#c1ddc4','#a6cda9','#82b68d'].map(c=>'<i style="background:'+c+'"></i>').join('')+'<span>More</span></div>')+'</section>'+goalsPanel()+'</div>'
}
function profilePage(){
 const total=Object.keys(state.checks).length,workouts=state.workouts.filter(w=>w.status==='completed').length,visionCount=visions().length;
 const info=backend.prototype?'Offline demo account':account.email||'Connected Google account';
 const identity='<section class="card profile-card profile-card-v2"><div class="profile-cover"><span class="profile-cover-orb"></span><span class="profile-cover-line"></span></div><div class="profile-card-main"><div class="profile-avatar">'+avatarHTML()+'</div><button class="btn subtle profile-photo-btn" data-action="profile-photo">Change photo</button><h2>'+esc(state.profile.name)+'</h2><p class="profile-email">'+esc(info)+'</p><span class="profile-private">✓ Private workspace</span><div class="profile-metric-grid"><div><strong>'+total+'</strong><span>Check-ins</span></div><div><strong>'+workouts+'</strong><span>Workouts</span></div><div><strong>'+activeHabits().length+'</strong><span>Active habits</span></div><div><strong>'+visionCount+'</strong><span>Visions</span></div></div></div></section>';
 const details='<section class="card panel profile-details"><div class="panel-heading"><div><h2>Personal details</h2><p>Make Bloom feel like your own space.</p></div></div><form id="profile-form"><label class="field"><span>Display name</span><input name="name" maxlength="80" required value="'+esc(state.profile.name)+'"></label><label class="field"><span>Signed-in email</span><input value="'+esc(info)+'" readonly aria-label="Signed-in email"><small>'+ (backend.prototype?'Local demo identity. Change your display name anytime.':'Managed by your Google account.') +'</small></label><label class="field"><span>Personal focus or intention</span><textarea name="focus" maxlength="300" placeholder="What do you want to focus on?">'+esc(state.profile.focus)+'</textarea><small>This appears on your overview.</small></label><label class="field"><span>Start the week on</span><select name="weekStart"><option value="1" '+(state.profile.weekStart===1?'selected':'')+'>Monday</option><option value="0" '+(state.profile.weekStart===0?'selected':'')+'>Sunday</option></select></label><button class="btn primary" type="submit">Save changes</button></form></section>';
 const privacy='<section class="card panel profile-account-panel"><div class="panel-heading"><div><h2>Account & privacy</h2><p>Secure sign-in and personal data</p></div></div><div class="profile-account-row"><span class="profile-lock" aria-hidden="true">✓</span><div><strong>'+ (backend.prototype?'Offline demo session':'Signed in with Google') +'</strong><small>'+esc(info)+'</small></div>'+button('Sign out','signout','secondary')+'</div><div class="profile-privacy-note"><h3>Private account access</h3><p>'+(backend.prototype?'This offline demo does not connect to Google or Firebase. Your entries stay in browser storage; account management is simulated.':'Verified Google accounts can join. Each tracker is limited to the signed-in account; the owner can manage member access, not read private entries through the app.')+'</p><button type="button" class="well-link" data-action="privacy-info">Read privacy &amp; data information</button></div><div class="profile-account-row motion-row"><span class="profile-lock" aria-hidden="true">✦</span><div><strong>Interface motion</strong><small>'+ (reducedMotion?'Reduced motion enabled':'Animations enabled') +'</small></div>'+button(reducedMotion?'Enable motion':'Reduce motion','motion-preference','secondary','aria-pressed="'+reducedMotion+'"')+'</div></section>';
 const data='<section class="card panel profile-data-panel"><div class="panel-heading"><div><h2>Your data</h2><p>Keep a backup of your personal records.</p></div></div><div class="data-actions">'+button('Export all data (JSON)','export','secondary')+button('Export check-ins (CSV)','export-csv','secondary')+button('Import Bloom backup','import-backup','secondary')+button('Retry sync','retry','secondary')+(backend.prototype?button('Reset demo data','reset-demo','secondary'):'')+'</div><p class="muted" style="margin-top:15px">'+(backend.prototype?'Prototype records are saved locally in this browser. Export JSON for a backup.':'Your database is linked to your signed-in account. JSON includes the vision details; download saved images separately from the vision board.')+'</p></section>';
 return pageHeader('My profile','Your account, preferences and personal progress.')+'<div class="profile-layout profile-layout-v2">'+identity+details+'</div><div class="profile-secondary-grid">'+privacy+data+'</div>';
}
function render(){
 if(!loaded)return;document.body?.classList.add('workspace-loaded');const showLanding=landingPreview||(authRequired&&!sessionReady&&backend.configured!==false&&!blockedAccount&&!authError&&!loadFailed);document.body?.classList.toggle('landing-view',showLanding);document.body?.classList.toggle('signed-out',showLanding||(authRequired&&!sessionReady));if(showLanding){$('#content').innerHTML=landingPage();return}if(authRequired&&!sessionReady){$('#content').innerHTML=backend.prototype?signedOutPage().replace('<span class="google-g" aria-hidden="true">G</span> Continue with Google','Open offline demo').replace('Sign in with your Google account to access your private tracker.','This demo starts with default habits and uses no real Google account.').replace('Any verified Google account can join. Personal records are connected to your own account.','No real accounts or cloud data are used.'):signedOutPage();return}setProfileUI();
 const authNotice=authRequired?'<div class="notice"><span>Your access may have expired or been revoked. Export any unsaved changes before reconnecting.</span>'+button('Reload','reload','secondary')+'</div>':'';
 const notice=authNotice+(loadFailed||conflict||dirty&&!saving&&$('#sync-status').textContent.includes('Not synced')?'<div class="notice"><span>'+(loadFailed?'Could not connect to your saved tracker. Changes in this tab are not yet saved.':conflict?'Your tracker was updated on another device. Export your changes before refreshing.':'Changes are not synced. Retry to save them.')+'</span>'+button('Retry','retry','secondary')+'</div>':'');
 const old=$('.table-wrap'),scroll=old?.scrollLeft||0,oldPeriod=old?.dataset?.period;$('#content').innerHTML=(backend.prototype?'<div class="demo-notice"><span><strong>Interactive prototype</strong> · Your records are saved only in this browser.</span><button type="button" data-action="preview-landing" class="well-link">View public landing page ↗</button></div>':'')+notice+({overview,habits:habitsPage,rituals:routineStudio,journal:journalPage,workouts:workoutPage,analytics:analyzePage,vision:visionPage,profile:profilePage,admin:adminPage}[page]());const wrap=$('.table-wrap');if(wrap){if(oldPeriod===wrap.dataset?.period&&!trackerJump)wrap.scrollLeft=scroll;else alignTrackerToday(wrap)}trackerJump=false;lastRingPct=stats([parse(today)]).pct;
}
function openModal(title,subtitle,body,onSubmit,submit='Save',kind=''){
 $('#modal-title').textContent=title;$('#modal-subtitle').textContent=subtitle;$('#modal-body').innerHTML=body;$('#modal-submit').textContent=submit;modalAction=onSubmit;const modal=$('#modal');modal.classList.toggle('vision-modal',kind.startsWith('vision'));modal.classList.toggle('vision-detail-modal',kind==='vision-detail');modal.classList.toggle('signout-modal',kind==='signout');modal.classList.toggle('profile-photo-modal',kind==='profile-photo');modal.showModal();modal.scrollTop=0;const inp=$('#modal-body input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]),#modal-body select');if(inp)setTimeout(()=>inp.focus({preventScroll:true}),40);
}
function closeModal(){if(modalBusy)return;$('#modal').close();modalAction=null;revokeVisionPreview()}
function opts(values,selected){return values.map(v=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(v)+'</option>').join('')}
function habitModal(h){
 const item=h||{name:'',category:'Personal',days:[0,1,2,3,4,5,6],start:today};
 openModal(h?'Edit habit':'Add a habit',h?'Update your routine.':'Choose something you want to do consistently.',
 '<label class="field"><span>Habit name</span><input name="name" maxlength="80" required placeholder="e.g. Read before bed" value="'+esc(item.name)+'"></label><label class="field"><span>Category</span><select name="category">'+opts(CATEGORIES,item.category)+'</select></label><div class="field"><span>Repeat on</span><div class="day-options">'+[1,2,3,4,5,6,0].map(day=>'<label class="day-option"><input type="checkbox" name="days" value="'+day+'" '+(item.days.includes(day)?'checked':'')+'><span>'+DAY[day]+'</span></label>').join('')+'</div><small>Choose at least one day of the week.</small></div><label class="field"><span>Start date</span><input type="date" name="start" required value="'+esc(item.start)+'"></label>'+(h&&!h.archived?'<button type="button" class="danger-link" data-action="archive-habit" data-id="'+esc(h.id)+'">Archive habit</button>':''),
 form=>{const name=String(form.get('name')).trim(),days=form.getAll('days').map(Number),start=String(form.get('start'));if(!name||!days.length||!start){showToast('Enter a habit name, start date and at least one day.');return false}const data={name,category:form.get('category'),days,start};if(h)Object.assign(h,data);else state.habits.push({id:uid(),...data});changed(h?'Habit updated':'Habit added');return true},h?'Save changes':'Add habit')
}
function goalModal(g){
 openModal('Edit goal','Update your monthly goal.','<label class="field"><span>Goal</span><input required name="title" maxlength="160" value="'+esc(g.title)+'"></label><label class="field"><span>Month</span><input type="month" required name="month" value="'+esc(g.month)+'"></label><button type="button" class="danger-link" data-action="delete-goal" data-id="'+esc(g.id)+'">Delete goal</button>',form=>{const title=String(form.get('title')).trim();if(!title)return false;g.title=title;g.month=form.get('month');changed('Goal updated');return true})
}
function workoutModal(w,date){
 const item=w||{name:'',date:date||today,type:'Strength',status:date&&date>today?'planned':'completed',minutes:0,notes:''};
 openModal(w?'Edit workout':'Log a workout','Record your session or plan a future workout.',
 '<label class="field"><span>Workout name</span><input name="name" maxlength="120" required value="'+esc(item.name)+'" placeholder="e.g. Upper body"></label><div class="fields-grid"><label class="field"><span>Date</span><input required type="date" name="date" value="'+esc(item.date)+'"></label><label class="field"><span>Workout type</span><select name="type">'+opts(WORKOUT_TYPES,item.type)+'</select></label></div><div class="fields-grid"><label class="field"><span>Duration (minutes)</span><input type="number" name="minutes" min="0" max="1440" step="1" value="'+(item.minutes||'')+'" placeholder="Optional"></label><label class="field"><span>Status</span><select name="status"><option value="completed" '+(item.status==='completed'?'selected':'')+'>Completed</option><option value="planned" '+(item.status==='planned'?'selected':'')+'>Planned</option></select></label></div><label class="field"><span>Exercises / notes (optional)</span><textarea name="notes" maxlength="1000" placeholder="e.g. Squats, rows, sets and reps…">'+esc(item.notes)+'</textarea></label>'+(w?'<button type="button" class="danger-link" data-action="delete-workout" data-id="'+esc(w.id)+'">Delete workout</button>':''),
 form=>{const name=String(form.get('name')).trim(),date=String(form.get('date'));if(!name||!date)return false;const status=form.get('status');if(status==='completed'&&date>today){showToast('Choose Planned for a future workout.');return false}const data={name,date,type:form.get('type'),minutes:Number(form.get('minutes')||0),notes:form.get('notes'),status};if(w)Object.assign(w,data);else state.workouts.push({id:uid(),...data});workoutCursor=parse(date);selectedWorkoutDate='';changed(w?'Workout updated':'Workout logged');return true},w?'Save changes':'Save workout')
}
function download(name,data,mime){const blob=new Blob([data],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);showToast('Your export is ready.')}
function csv(){const quote=s=>'"'+String(s).replace(/"/g,'""')+'"';const rows=[['Date','Habit','Category','Completed']];for(const k of Object.keys(state.checks).sort()){const [id,date]=k.split('|'),h=state.habits.find(h=>h.id===id);if(h)rows.push([date,h.name,h.category,'Yes'])}download('bloom-check-ins-'+today+'.csv',rows.map(row=>row.map(v=>quote(/^[=+@-]/.test(v)?'\''+v:v)).join(',')).join('\n'),'text/csv;charset=utf-8')}
function selectDateForTracker(date){trackerCursor=parse(date);trackerMode='week';nav('habits')}
const getHabit=id=>state.habits.find(h=>h.id===id);
const getWorkout=id=>state.workouts.find(w=>w.id===id);
const getGoal=id=>state.goals.find(g=>g.id===id);
document.addEventListener('click',async e=>{
 if(!e.target.closest('.account-control'))closeAccountMenu();
 const el=e.target.closest('[data-action],[data-page],[data-close]');if(!el)return;
 if(el.hasAttribute('data-close')){closeModal();return}
 if(el.dataset.page){nav(el.dataset.page);return}
 const d=el.dataset,id=d.id,h=getHabit(id),w=getWorkout(id),g=getGoal(id),v=getVision(id);
 switch(d.action){
 case 'preview-landing':if(backend.prototype){landingPreview=true;render();window.scrollTo({top:0,behavior:'auto'})}break;
 case 'launch-demo':launchDemo();break;
 case 'landing-scroll':document.getElementById(d.target)?.scrollIntoView({behavior:reducedMotion?'auto':'smooth',block:'start'});break;
 case 'open-routines':nav('rituals');break;
 case 'use-pack':usePackModal(d.pack);break;
 case 'make-postcard':postcardModal();break;
 case 'toggle-theme':themeMode=themeMode==='dark'?'light':'dark';try{localStorage.setItem('bloom.theme.v3',themeMode)}catch{}applyColorTheme();break;
 case 'water-plus':case 'water-minus':{const record=dayRecord(today,true),before=record.water;record.water=Math.min(99,Math.max(0,record.water+(d.action==='water-plus'?1:-1)));if(before!==record.water){changed();if(d.action==='water-plus')document.querySelector('.water-card')?.classList.add('pouring');const control=document.querySelector('[data-action="'+d.action+'"]');control?.focus({preventScroll:true})}break}
 case 'sleep-record':recordSleep(Number($('#sleep-range').value));break;
 case 'sleep-clear':dayRecord(today,true).sleep=null;changed('Sleep entry cleared.');break;
 case 'wellness-goals':goalsWellnessModal();break;
 case 'mood-select':if(MOOD_OPTIONS.some(m=>m[0]===d.mood)&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)&&d.date<=today){dayRecord(d.date,true).mood=d.mood;changed('Mood check-in saved.');document.querySelector('.mood-option.selected')?.focus({preventScroll:true})}break;
 case 'journal-prev':setJournalDate(localDate(addDays(parse(journalDate),-1)));break;
 case 'journal-next':setJournalDate(localDate(addDays(parse(journalDate),1)));break;
 case 'journal-today':setJournalDate(today);break;
 case 'journal-select':setJournalDate(d.date);break;
 case 'google-signin':{el.disabled=true;try{await backend.signIn()}catch(err){showToast(err.message||'Google sign-in did not finish.');el.disabled=false}break}
 case 'google-signout':{if(saving){showToast('Wait for saving to finish before signing out.');break}if(dirty&&!confirm('Your unsaved changes will be lost. Sign out?'))break;const wasDirty=dirty;dirty=false;clearTimeout(saveTimer);el.disabled=true;try{await backend.signOut()}catch(err){dirty=wasDirty;showToast(err.message||'Could not sign out.');el.disabled=false}break}
 case 'reload':location.reload();break;
 case 'member-refresh':await refreshMembers();break;
 case 'member-revoke':case 'member-restore':{if(!account.owner)break;const approve=d.action==='member-restore';if(!confirm((approve?'Restore access for ':'Revoke access for ')+d.email+'?'))break;el.disabled=true;try{await backend.setMember(d.email,approve);await refreshMembers();showToast(approve?'Access restored.':'Access revoked.')}catch(err){showToast(err.message);el.disabled=false}break}
 case 'privacy-info':privacyInfo();break;
 case 'reset-demo':{
  if(!backend.prototype||typeof backend.reset!=='function')break;
  if(saving){showToast('Please wait for saving to finish.');break}
  if(!confirm('Reset this demo to the original starter habits? This removes the records, photos and profile changes saved by the demo in this browser. Export a backup first to keep them.'))break;
  if(backend.reset()){clearTimeout(saveTimer);dirty=false;location.hash='overview';location.reload()}
  else showToast('Unable to reset browser storage.');
  break;
 }
 case 'import-backup':importModal();break;
 case 'check':if(h){const date=parse(d.date);if(!eligible(h,date))return;const k=key(h,d.date),completed=!state.checks[k],before=stats([parse(today)]);if(!completed)delete state.checks[k];else state.checks[k]=true;changed();if(!completed){[...document.querySelectorAll('[data-action=check]')].find(b=>b.dataset.id===id&&b.dataset.date===d.date)?.focus({preventScroll:true})}if(completed){celebrateCheck('check',id,d.date);const after=stats([parse(today)]);if(d.date===today&&after.planned>0&&after.done===after.planned&&before.done<before.planned)showToast('Beautiful work! You finished all of today’s habits.')}}break;
 case 'scene-motion':{scenePaused=!scenePaused;const hero=$('.visual-hero'),label=scenePaused?'Resume illustration motion':'Pause illustration motion';hero?.classList.toggle('scene-paused',scenePaused);el.setAttribute('aria-pressed',String(scenePaused));el.setAttribute('aria-label',label);el.title=label;el.textContent=scenePaused?'▶':'Ⅱ';break}
 case 'motion-preference':reducedMotion=!reducedMotion;document.body?.classList.toggle('motion-reduced',reducedMotion);try{localStorage.setItem('bloom.motion.v1',reducedMotion?'reduce':'full')}catch{}render();break;
 case 'sidebar-toggle':sidebarCollapsed=!sidebarCollapsed;applySidebar();saveSidebar();break;
 case 'account-menu':toggleAccountMenu();break;
 case 'signout':signoutModal();break;
 case 'signout-sync':if(!saving){await flush();closeModal();signoutModal()}else showToast('Saving is in progress. Try again in a moment.');break;
 case 'profile-photo':profilePhotoModal();break;
 case 'profile-remove-photo':if(!modalBusy){revokeVisionPreview();$('#vision-photo').value='';$('#vision-upload-preview').innerHTML='<span>'+esc(initials())+'</span>';$('#vision-remove-value').value='1';$('#vision-remove-photo').hidden=true;$('#vision-file-name').textContent='Photo removed.'}break;
 case 'vision-focus':visionFocus=!visionFocus;render();animatePage();break;
 case 'vision-focus-dashboard':visionFocus=true;nav('vision');break;
 case 'add-vision':visionModal(null,d.category);break;
 case 'edit-vision':if(v){if($('#modal').open)closeModal();visionModal(v)}break;
 case 'vision-detail':if(v)visionDetail(v);break;
 case 'vision-filter':visionFilter=d.filter;render();break;
 case 'vision-pin':if(v){v.pinned=!v.pinned;changed(v.pinned?'Vision pinned to your dashboard':'Vision unpinned')}break;
 case 'vision-detail-pin':if(v){v.pinned=!v.pinned;closeModal();changed(v.pinned?'Vision pinned to your dashboard':'Vision unpinned')}break;
 case 'vision-achieve':if(v){v.achieved=!v.achieved;changed(v.achieved?'Congratulations — a vision achieved!':'Vision marked in progress')}break;
 case 'delete-vision':if(v&&!modalBusy&&confirm('Delete this vision and its photo?')){state.vision=visions().filter(x=>x.id!==id);closeModal();changed('Vision deleted')}break;
 case 'vision-remove-photo':if(!modalBusy){revokeVisionPreview();$('#vision-photo').value='';$('#vision-upload-preview').innerHTML='<span aria-hidden="true">▧</span><strong>Add a photo</strong><small>JPG, PNG or WebP · up to 5 MB (optimized for storage)</small>';$('#vision-remove-value').value='1';$('#vision-remove-photo').hidden=true;$('#vision-file-name').textContent='Photo removed from this vision.'}break;
 case 'add-habit':habitModal();break;
 case 'edit-habit':if(h)habitModal(h);break;
 case 'archive-habit':if(h&&confirm('Archive this habit? Past check-ins will be kept.')){h.archived=localDate(addDays(parse(today),1));closeModal();changed('Habit archived')}break;
 case 'restore-habit':if(h){delete h.archived;changed('Habit restored')}break;
 case 'today-list':trackerCursor=parse(today);trackerMode='day';trackerJump=true;render();document.getElementById('habit-tracker')?.scrollIntoView({behavior:reducedMotion?'auto':'smooth',block:'start'});break;
 case 'tracker-day':selectTrackerMode('day');break;
 case 'tracker-week':selectTrackerMode('week');break;
 case 'tracker-month':selectTrackerMode('month');break;
 case 'tracker-prev':trackerCursor=trackerMode==='day'?addDays(trackerCursor,-1):trackerMode==='week'?addDays(trackerCursor,-7):shiftMonth(trackerCursor,-1);trackerJump=true;render();break;
 case 'tracker-next':trackerCursor=trackerMode==='day'?addDays(trackerCursor,1):trackerMode==='week'?addDays(trackerCursor,7):shiftMonth(trackerCursor,1);trackerJump=true;render();break;
 case 'tracker-today':trackerCursor=parse(today);trackerJump=true;render();break;
 case 'goal-prev':goalsCursor=shiftMonth(goalsCursor,-1);render();break;
 case 'goal-next':goalsCursor=shiftMonth(goalsCursor,1);render();break;
 case 'goal-check':if(g){g.done=!g.done;changed(g.done?'Goal completed!':'Goal reopened');if(g.done)celebrateCheck('goal-check',id)}break;
 case 'edit-goal':if(g)goalModal(g);break;
 case 'delete-goal':if(g&&confirm('Delete this goal?')){state.goals=state.goals.filter(x=>x.id!==id);closeModal();changed('Goal deleted')}break;
 case 'add-workout':workoutModal(null,d.date||selectedWorkoutDate||today);break;
 case 'edit-workout':if(w)workoutModal(w);break;
 case 'delete-workout':if(w&&confirm('Delete this workout?')){state.workouts=state.workouts.filter(x=>x.id!==id);closeModal();changed('Workout deleted')}break;
 case 'workout-toggle':if(w){if(w.status==='planned'&&w.date>today){showToast('Future workouts can be marked complete on that day.');break}w.status=w.status==='planned'?'completed':'planned';changed('Workout status updated')}break;
 case 'workout-prev':workoutCursor=addDays(workoutCursor,-7);selectedWorkoutDate='';render();break;
 case 'workout-next':workoutCursor=addDays(workoutCursor,7);selectedWorkoutDate='';render();break;
 case 'workout-today':workoutCursor=parse(today);selectedWorkoutDate='';render();break;
 case 'workout-month-prev':workoutCursor=shiftMonth(workoutCursor,-1);selectedWorkoutDate='';render();break;
 case 'workout-month-next':workoutCursor=shiftMonth(workoutCursor,1);selectedWorkoutDate='';render();break;
 case 'workout-select-day':selectedWorkoutDate=d.date;workoutCursor=parse(d.date);render();break;
 case 'clear-workout-day':selectedWorkoutDate='';render();break;
 case 'workout-filter':workoutFilter=d.filter;render();break;
 case 'analytics-mode':analyticsMode=d.mode;goalsCursor=analyticsCursor;render();break;
 case 'analytics-prev':case 'analytics-next':{const n=d.action==='analytics-prev'?-1:1;analyticsCursor=analyticsMode==='week'?addDays(analyticsCursor,n*7):shiftMonth(analyticsCursor,n*(analyticsMode==='year'?12:1));goalsCursor=analyticsCursor;render();break}
 case 'analytics-today':analyticsCursor=parse(today);goalsCursor=analyticsCursor;render();break;
 case 'analytics-month-select':analyticsCursor=parse(d.date);goalsCursor=analyticsCursor;analyticsMode='month';render();break;
 case 'heat-date':selectDateForTracker(d.date);break;
 case 'export':download('bloom-backup-'+today+'.json',JSON.stringify(state,null,2),'application/json');break;
 case 'export-csv':csv();break;
 case 'retry':if(conflict||loadFailed){if(dirty){showToast('Export your data first, then refresh to reconnect.');break}location.reload();break}dirty=true;status('Saving…');await flush();render();break;
 }
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.target,fd=new FormData(form);
 if(form.id==='modal-form'){
  if(modalBusy||!modalAction)return;
  modalBusy=true;const trigger=$('#modal-submit'),original=trigger.textContent;trigger.disabled=true;trigger.textContent='Saving…';
  let success=false;try{success=(await modalAction(fd))!==false}catch(err){showToast('Unable to save. Please try again.');console.error(err)}
  finally{modalBusy=false;trigger.disabled=false;trigger.textContent=original}
  if(success)closeModal();return
 }
 if(form.id==='reflection-form'){await flush();showToast(dirty||saving?'Your reflection is in this tab; sync is pending.':'Your reflection is saved.');return}
 if(form.id==='member-form'){if(!account.owner)return;const email=String(fd.get('email')).trim();const submit=form.querySelector('button[type=submit]');submit.disabled=true;try{await backend.setMember(email,true);await refreshMembers();showToast('Access granted.')}catch(err){showToast(err.message);submit.disabled=false}return}
 if(form.id==='goal-form'){const title=String(fd.get('goal')).trim();if(!title)return;state.goals.push({id:uid(),title,done:false,month:localDate(goalsCursor).slice(0,7)});changed('Goal added')}
 if(form.id==='profile-form'){const name=String(fd.get('name')).trim();if(!name){showToast('Please enter your name.');return}state.profile={...state.profile,name,focus:String(fd.get('focus')).trim(),weekStart:Number(fd.get('weekStart'))};changed('Profile saved')}
});
$('#modal').addEventListener('cancel',e=>{if(modalBusy)e.preventDefault();else{modalAction=null;revokeVisionPreview()}});
function closeDrawer(restore=false){
 const wasOpen=$('#sidebar').classList.contains('open');
 $('#sidebar').classList.remove('open');$('#overlay').hidden=true;
 $('#menu-toggle').setAttribute('aria-expanded','false');document.body?.classList.remove('drawer-open');
 if(wasOpen&&restore)$('#menu-toggle').focus();
}
$('#menu-toggle').addEventListener('click',()=>{
 if($('#sidebar').classList.contains('open')){closeDrawer(true);return}
 $('#sidebar').classList.add('open');$('#overlay').hidden=false;
 $('#menu-toggle').setAttribute('aria-expanded','true');document.body?.classList.add('drawer-open');
 $('#sidebar button[data-page].active')?.focus({preventScroll:true});
});
$('#overlay').addEventListener('click',()=>closeDrawer(true));
window.addEventListener('resize',()=>{if(window.innerWidth>850)closeDrawer(false)});
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(['overview','habits','rituals','journal','workouts','analytics','vision','profile','admin'].includes(p)&&p!==page){if(p==='admin'&&!account.owner)return;page=p;if(p!=='vision')visionFocus=false;render();animatePage();if(p==='admin')refreshMembers()}});
if(['overview','habits','rituals','journal','workouts','analytics','vision','profile','admin'].includes(location.hash.slice(1)))page=location.hash.slice(1);
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'){
  if(!$('#account-popover').hidden){closeAccountMenu();$('#account-trigger').focus()}
  else if($('#sidebar').classList.contains('open'))closeDrawer(true);
 }
 if(e.key==='Tab'&&$('#sidebar').classList.contains('open')){
  const items=[...$('#sidebar').querySelectorAll('button:not([disabled]),a[href]')].filter(el=>el.offsetParent!==null&&!el.hidden);
  if(items.length){const first=items[0],last=items.at(-1),active=document.activeElement;
   if(e.shiftKey&&(active===first||!$('#sidebar').contains(active))){e.preventDefault();last.focus()}
   else if(!e.shiftKey&&(active===last||!$('#sidebar').contains(active))){e.preventDefault();first.focus()}
  }
 }
});
document.addEventListener('change',e=>{if(e.target.id==='journal-date'){setJournalDate(e.target.value);return}if(e.target.id==='sleep-range'){recordSleep(Number(e.target.value));document.querySelector('#sleep-range')?.focus({preventScroll:true});return}if(e.target.id==='vision-photo'){updateVisionPhoto(e.target);return}if(e.target.id==='vision-category-filter'){visionCategory=e.target.value;render();return}if(e.target.id==='scene-select'){setScene(e.target.value);document.getElementById('scene-select')?.focus({preventScroll:true})}});
setInterval(()=>{
 const previous=phaseAt(now),oldDate=today;now=new Date();today=localDate(now);
 if(!loaded)return;
 if(today!==oldDate){
   if(journalDate===oldDate)journalDate=today;
   if(localDate(trackerCursor)===oldDate)trackerCursor=parse(today);
   if(localDate(workoutCursor)===oldDate)workoutCursor=parse(today);
   if(localDate(analyticsCursor)===oldDate)analyticsCursor=parse(today);
   if(localDate(goalsCursor)===oldDate)goalsCursor=parse(today);
   if(!document.querySelector('dialog[open]')&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName))render();
 }else if(previous!==phaseAt(now)&&page==='overview'){
   if(sceneMode==='auto')setScene('auto');
   const heading=document.querySelector('#content .page-header h1');if(heading)heading.textContent=SCENES[phaseAt(now)].greeting+(firstName()==='there'?'.':', '+firstName()+'.');
 }
},60000);
document.addEventListener('input',e=>{
 if(e.target.id==='sleep-range'){setSleepPreview(Number(e.target.value));return}
 const f=e.target.dataset?.journalField;if(!f)return;const entry=dayRecord(journalDate,true);
 if(f==='note')entry.note=e.target.value.slice(0,2000);
 else if(f==='gratitude')entry.gratitude[Number(e.target.dataset.index)]=e.target.value.slice(0,240);
 dirty=true;status('Saving…');clearTimeout(saveTimer);saveTimer=setTimeout(flush,700);
});
let sleepPointer=null;
function pointerSleep(event){const arc=document.querySelector('.sleep-arc');if(!arc)return;const r=arc.getBoundingClientRect(),x=(event.clientX-r.left-r.width*.5)/(r.width*.45),y=(r.top+r.height*.91-event.clientY)/(r.height*.79),theta=Math.atan2(Math.max(0,y),-x);setSleepPreview(Math.round(theta/Math.PI*32)/2)}
document.addEventListener('pointerdown',e=>{if(e.target.closest('.sleep-arc')){sleepPointer=e.pointerId;pointerSleep(e);e.target.closest('.sleep-arc').setPointerCapture?.(e.pointerId)}});
document.addEventListener('pointermove',e=>{if(sleepPointer===e.pointerId)pointerSleep(e)});
document.addEventListener('pointerup',e=>{if(sleepPointer===e.pointerId){sleepPointer=null;const range=$('#sleep-range');if(range)recordSleep(Number(range.value))}});
document.addEventListener('pointercancel',()=>{sleepPointer=null});
initTheme();
initSidebar();
init();
