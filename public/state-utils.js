export const IMAGE_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export const normalizeEmail = value => String(value??'').trim().toLowerCase();
export const validEmail = value => typeof value==='string' && value.length<=254 && /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(value);
export const photoRefs = s=>new Set([...(s?.vision||[]).map(v=>v.image),s?.profile?.avatar].filter(v=>typeof v==='string'&&IMAGE_ID.test(v)));
export function chunksFor(state){
  const raw=JSON.stringify(state);
  if(new TextEncoder().encode(raw).length>2_000_000)throw Error('Tracker storage limit reached. Export a backup before removing old records.');
  // Split on Unicode code points, so a non-BMP character cannot be corrupted at a boundary.
  const points=Array.from(raw),chunks=[];
  for(let i=0;i<points.length;i+=160000)chunks.push(points.slice(i,i+160000).join(''));
  if(chunks.length<1||chunks.length>16)throw Error('Tracker is too large.');
  return chunks;
}
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s));
const short=(s,n)=>typeof s==='string'&&s.length<=n;
const cats=['Career','Health & wellbeing','Personal growth','Relationships','Travel','Finances','Home','Other'];
const colors=['lavender','peach','sage','sky','rose','gold'];
const validVision=v=>v&&short(v.id,80)&&short(v.title,100)&&v.title.trim().length>0&&short(v.note,500)&&cats.includes(v.category)&&colors.includes(v.color)&&typeof v.pinned==='boolean'&&typeof v.achieved==='boolean'&&validDate(v.created)&&(!v.target||validDate(v.target))&&(v.image===''||IMAGE_ID.test(v.image));
// Optional, backwards-compatible version-1 wellness data. Older backups remain valid.
const MOODS = ['low','tired','okay','good','great'];
function validWellness(w) {
  if(w===undefined) return true;
  if(!w || typeof w!=='object' || !w.settings || !w.days || Array.isArray(w.days) || typeof w.days!=='object') return false;
  const {waterGoal,sleepGoal}=w.settings;
  if(!Number.isInteger(waterGoal)||waterGoal<1||waterGoal>24||!Number.isFinite(sleepGoal)||sleepGoal<1||sleepGoal>16)return false;
  const entries=Object.entries(w.days);
  return entries.length<=3660&&entries.every(([date,d])=>validDate(date)&&d&&typeof d==='object'&&
    Number.isInteger(d.water)&&d.water>=0&&d.water<=99&&
    (d.sleep===null||(Number.isFinite(d.sleep)&&d.sleep>=0&&d.sleep<=16))&&
    (d.mood===null||MOODS.includes(d.mood))&&Array.isArray(d.gratitude)&&d.gratitude.length===3&&
    d.gratitude.every(v=>short(v,240))&&short(d.note,2000)&&
    (d.focusMinutes===undefined||(Number.isInteger(d.focusMinutes)&&d.focusMinutes>=0&&d.focusMinutes<=1440))&&
    (d.focusSessions===undefined||(Number.isInteger(d.focusSessions)&&d.focusSessions>=0&&d.focusSessions<=288)));
}
function validRhythm(r){
 if(r===undefined)return true;
 if(!r||typeof r!=='object'||Array.isArray(r)||!r.days||typeof r.days!=='object'||Array.isArray(r.days))return false;
 const entries=Object.entries(r.days);
 return entries.length<=3660&&entries.every(([date,d])=>validDate(date)&&d&&['restore','steady','build'].includes(d.pace)&&Array.isArray(d.priorities)&&d.priorities.length<=3&&new Set(d.priorities).size===d.priorities.length&&d.priorities.every(id=>typeof id==='string'&&id.length>0&&id.length<=80));
}
export function validState(s){
  if(!s||typeof s!=='object'||s.version!==1||!s.profile||!short(s.profile.name,80)||!s.profile.name.trim()||!short(s.profile.focus,300)||![0,1].includes(s.profile.weekStart)||(s.profile.avatar!==undefined&&s.profile.avatar!==''&&!IMAGE_ID.test(s.profile.avatar)))return false;
  if(s.profile.growthView!==undefined&&!['plant','tree','orbit'].includes(s.profile.growthView))return false;
  if(!Array.isArray(s.habits)||s.habits.length>100||!s.habits.every(h=>h&&short(h.id,80)&&short(h.name,80)&&short(h.category,40)&&validDate(h.start)&&(!h.archived||validDate(h.archived))&&Array.isArray(h.days)&&h.days.length>0&&h.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)))return false;
  if(!s.checks||typeof s.checks!=='object'||Array.isArray(s.checks)||Object.keys(s.checks).length>50000||!Object.entries(s.checks).every(([key,v])=>key.length<=100&&v===true))return false;
  if(!Array.isArray(s.goals)||s.goals.length>2000||!s.goals.every(g=>g&&short(g.id,80)&&short(g.title,160)&&typeof g.done==='boolean'&&/^\d{4}-\d{2}$/.test(g.month)))return false;
  if(!Array.isArray(s.workouts)||s.workouts.length>3000||!s.workouts.every(w=>w&&short(w.id,80)&&validDate(w.date)&&short(w.name,120)&&short(w.type,40)&&short(w.notes,1000)&&Number.isInteger(w.minutes)&&w.minutes>=0&&w.minutes<=1440&&['completed','planned'].includes(w.status)))return false;
  if(s.vision!==undefined&&(!Array.isArray(s.vision)||s.vision.length>100||!s.vision.every(validVision)||new Set(s.vision.map(v=>v.id)).size!==s.vision.length))return false;
  return validWellness(s.wellness)&&validRhythm(s.rhythm);
}
export function importBackup(text){
  const obj=JSON.parse(text);
  if(!validState(obj))throw Error('That file is not a valid Bloom tracker backup.');
  const hadPhotos=photoRefs(obj).size>0;
  obj.vision=(obj.vision||[]).map(v=>({...v,image:''}));
  obj.profile.avatar='';
  chunksFor(obj);
  return {state:obj,hadPhotos};
}
