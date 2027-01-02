import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {chunksFor,importBackup,validState,photoRefs,normalizeEmail,validEmail} from '../public/state-utils.js';

const id='aa111111-2222-3333-4444-abcde1234567';
function fixture(){return {version:1,profile:{name:'Test Member',focus:'My next step',weekStart:1,avatar:id},habits:[{id:'h',name:'Read',category:'Learning',start:'2026-12-22',days:[1,2,3,4,5]}],checks:{'h|2026-12-22':true},goals:[{id:'g',title:'Finish project',month:'2026-12',done:false}],workouts:[{id:'w',name:'Workout',type:'Strength',date:'2026-12-22',minutes:40,status:'completed',notes:''}],vision:[{id:'v',title:'Creative studio',note:'Design more',category:'Career',color:'lavender',target:'2027-01-01',pinned:true,achieved:false,created:'2026-12-22',image:id}]}}
test('preserve backup data and safely remove inaccessible old photo IDs',()=>{const original=fixture();assert.ok(validState(original));assert.equal(photoRefs(original).size,1);const imported=importBackup(JSON.stringify(original));assert.equal(imported.hadPhotos,true);assert.deepEqual(imported.state.checks,original.checks);assert.deepEqual(imported.state.workouts,original.workouts);assert.deepEqual(imported.state.goals,original.goals);assert.equal(imported.state.vision[0].title,'Creative studio');assert.equal(photoRefs(imported.state).size,0);assert.throws(()=>importBackup('{"invalid":true}'));assert.throws(()=>importBackup('malformed'))});
test('chunking preserves Unicode; limits data',()=>{const x={long:'😃'.repeat(200000)};const chunks=chunksFor(x);assert.ok(chunks.length>1);assert.deepEqual(JSON.parse(chunks.join('')),x);for(const c of chunks)assert.ok(new TextEncoder().encode(c).length<700000);assert.throws(()=>chunksFor({long:'x'.repeat(2_000_000)}))});
test('email canonicalization does not allow document-path separators',()=>{assert.equal(normalizeEmail(' OWNER@Example.com '),'owner@example.com');assert.ok(validEmail('someone+tag@gmail.com'));assert.equal(validEmail('a/b@gmail.com'),false);assert.equal(validEmail('invalid'),false)});
test('existing screens, Google sign in, admin gating and profile render',()=>{
 const nodes=new Map(),node=()=>({textContent:'',innerHTML:'',hidden:false,classList:{toggle(){},add(){},remove(){},contains(){return false}},addEventListener(){},setAttribute(){},removeAttribute(){},style:{},showModal(){},close(){}});
 const document={querySelector:s=>{if(!nodes.has(s))nodes.set(s,node());return nodes.get(s)},querySelectorAll:()=>[],addEventListener(){}};
 const backend={photoURL:()=>'',configured:true,listMembers:async()=>[],setMember:async()=>{},importBackup};
 const ctx=vm.createContext({document,window:{BloomBackend:backend,addEventListener(){},scrollTo(){}},location:{hash:''},Intl,Date,console,setTimeout:()=>0,setInterval:()=>0,clearTimeout(){},globalThis:{},confirm:()=>true});
 const source=fs.readFileSync(new URL('../public/app.js',import.meta.url),'utf8').replace(/init\(\);\s*$/,'');
 vm.runInContext(source,ctx);
 vm.runInContext(`
 loaded=true;render();
 if(state.habits.length!==6||Object.keys(state.checks).length||state.goals.length||state.workouts.length||state.vision.length||Object.keys(state.wellness.days).length)throw Error('Unexpected starter data');
 if(!landingPage().includes('0 <small>/ 6</small>')||!landingPage().includes('privacy.html'))throw Error('Landing defaults and privacy link missing');
 privacyInfo();if(!$('#modal-body').innerHTML.includes('not end-to-end encrypted'))throw Error('Privacy disclosure missing');
 if(!$('#content').innerHTML.includes('Habit tracker'))throw Error('Overview failed');
 const h=state.habits[0],date=parse(today);state.checks[key(h,date)]=true;if(stats([date]).done!==1)throw Error('Check-in failed');
 const dashboard=overview();if(!(dashboard.indexOf('visual-hero')<dashboard.indexOf('id="habit-tracker"')&&dashboard.indexOf('id="habit-tracker"')<dashboard.indexOf('vision-strip')))throw Error('Task priority is incorrect');
 for(const unwanted of ['Today’s garden','Focus ritual','MY DAILY RHYTHM','YOUR GROWTH COMPANION'])if(dashboard.includes(unwanted))throw Error('Removed section: '+unwanted);
 for(const mode of ['day','week','month']){trackerMode=mode;if(!tracker().includes(mode+'-table'))throw Error('Missing '+mode+' view')}
 if(habitsPage().indexOf('id="habit-tracker"')>habitsPage().indexOf('Active habits'))throw Error('Habits page actions not first');
 
 for(const pg of ['habits','workouts','analytics','vision','profile']){page=pg;render();if(!$('#content').innerHTML.includes('page-header'))throw Error('Missing '+pg)}
 if(!signedOutPage().includes('Continue with Google'))throw Error('Google sign-in missing');
 blockedAccount=true;account={name:'Member',email:'member@example.test',owner:false};if(!signedOutPage().includes('Access is restricted'))throw Error('Access gate missing');
 if(!adminPage().includes('Access denied'))throw Error('Non-owner admin UI allowed');
 account={name:'Owner',email:'owner@example.test',owner:true};page='admin';members=[{email:'member@example.test',approved:true},{email:'revoked@example.test',approved:false}];render();if(!$('#content').innerHTML.includes('Grant access')||!$('#content').innerHTML.includes('member@example.test')||!$('#content').innerHTML.includes('Restore'))throw Error('Admin UI incomplete');
 page='profile';render();if(!$('#content').innerHTML.includes('Import Bloom backup')||!$('#content').innerHTML.includes('Signed in with Google'))throw Error('Profile missing');
 signoutModal();if(!$('#modal-body').innerHTML.includes('google-signout'))throw Error('No sign-out control');
 `,ctx)
});

test('wellness records are backwards compatible, validated and preserved by backup import',()=>{
 const base=fixture();
 assert.ok(validState(base));
 base.wellness={settings:{waterGoal:8,sleepGoal:7.5},days:{'2026-12-23':{water:3,sleep:7.5,mood:'good',gratitude:['Read a chapter','',''],note:'My private reflection'}}};
 assert.ok(validState(base));const imported=importBackup(JSON.stringify(base));
 assert.deepEqual(imported.state.wellness,base.wellness);
 const invalid=structuredClone(base);invalid.wellness.days['2026-12-23'].water=-2;assert.equal(validState(invalid),false);
 invalid.wellness.days['2026-12-23'].water=3;invalid.wellness.days['2026-12-23'].sleep=25;assert.equal(validState(invalid),false);
 invalid.wellness.days['2026-12-23'].sleep=7.5;invalid.wellness.days['2026-12-23'].mood='unknown';assert.equal(validState(invalid),false);
 invalid.wellness.days['2026-12-23'].mood='good';invalid.wellness.days['2026-12-23'].note='x'.repeat(2001);assert.equal(validState(invalid),false);
});

test('daily rhythm is optional, validates pace and priorities and survives backup import',()=>{
 const base=fixture();assert.ok(validState(base));
 base.rhythm={days:{'2026-12-23':{pace:'steady',priorities:['h']}}};
 assert.ok(validState(base));assert.deepEqual(importBackup(JSON.stringify(base)).state.rhythm,base.rhythm);
 for(const bad of [{pace:'unknown',priorities:['h']},{pace:'build',priorities:['h','h']},{pace:'restore',priorities:['a','b','c','d']}]){
  const candidate=structuredClone(base);candidate.rhythm.days['2026-12-23']=bad;assert.equal(validState(candidate),false);
 }
});

test('growth companion is an optional per-profile preference preserved by backup import',()=>{
 const base=fixture();assert.ok(validState(base));
 for(const view of ['plant','tree','orbit']){base.profile.growthView=view;assert.ok(validState(base));assert.equal(importBackup(JSON.stringify(base)).state.profile.growthView,view)}
 base.profile.growthView='invalid';assert.equal(validState(base),false);
});


test('clean offline demo ignores earlier sample data, persists new entries, and resets only its own records',async()=>{
 const previous='bloom.studio.prototype.v3';
 const values=new Map([[previous,JSON.stringify({state:fixture()})]]);
 const localStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const window={};const ctx=vm.createContext({Response,window,localStorage,validState,importBackup,normalizeEmail,validEmail,Date,console});
 const source=fs.readFileSync(new URL('../tools/demo-backend.js',import.meta.url),'utf8');
 vm.runInContext(source,ctx);
 const api=window.BloomBackend;
 let data=await (await api.fetch('/api/state')).json();
 assert.ok(validState(data.state));assert.equal(data.state.profile.name,'Guest');assert.equal(data.state.habits.length,6);
 assert.deepEqual(data.state.checks,{});assert.deepEqual(data.state.wellness.days,{});
 for(const key of ['goals','vision','workouts'])assert.deepEqual(data.state[key],[]);
 data.state.checks[data.state.habits[0].id+'|'+data.state.habits[0].start]=true;
 const saved=await api.fetch('/api/state',{method:'PUT',body:JSON.stringify({state:data.state,revision:data.revision})});assert.equal(saved.status,200);
 data=await (await api.fetch('/api/state')).json();assert.equal(Object.keys(data.state.checks).length,1);
 assert.equal(api.reset(),true);
 data=await (await api.fetch('/api/state')).json();assert.deepEqual(data.state.checks,{});assert.equal(data.state.habits.length,6);
 assert.equal(values.get(previous),JSON.stringify({state:fixture()}));
});
