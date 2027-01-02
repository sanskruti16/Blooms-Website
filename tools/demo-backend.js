// Offline prototype adapter. No requests are sent to Firebase or Google.
(function(){
 const STORAGE='bloom.launch.demo.v1', SESSION=STORAGE+'.session';
 const clone=x=>JSON.parse(JSON.stringify(x));
 const date=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
 const member={name:'Guest',email:'demo@example.invalid',owner:true,prototype:true};
 const initial=()=>{
  const today=date(),all=[0,1,2,3,4,5,6];
  const names=[['Wake up on time','Morning'],['Drink water','Wellness'],['Read a few pages','Learning'],['Move my body','Fitness'],['Meditate','Wellness'],['Journal','Personal']];
  const habits=names.map(([name,category],i)=>({id:'starter-'+i,name,category,start:today,days:[...all]}));
  return {version:1,profile:{name:member.name,focus:'',weekStart:1,avatar:''},habits,checks:{},
   goals:[],workouts:[],vision:[],wellness:{settings:{waterGoal:8,sleepGoal:8},days:{}}};
 };
 let data={state:initial(),revision:1,photos:{},members:[]},logged=true,storageOK=true;
 try{const saved=localStorage.getItem(STORAGE);if(saved){const parsed=JSON.parse(saved);if(validState(parsed.state))data=parsed;}logged=localStorage.getItem(SESSION)!=='out'}catch{storageOK=false}
 const persist=()=>{try{localStorage.setItem(STORAGE,JSON.stringify(data));storageOK=true;return true}catch{storageOK=false;return false}};
 const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
 const resize=async file=>{
  if(!file||file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPG, PNG or WebP under 5 MB.');
  const bmp=await createImageBitmap(file),canvas=document.createElement('canvas'),s=Math.min(1,900/Math.max(bmp.width,bmp.height));
  try{canvas.width=Math.max(1,Math.round(bmp.width*s));canvas.height=Math.max(1,Math.round(bmp.height*s));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bmp,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',.73)}finally{bmp.close()}
 };
 window.BloomBackend={
  prototype:true,configured:true,ready:Promise.resolve(),account:()=>member,importBackup,
  reset:()=>{const previous=data;data={state:initial(),revision:1,photos:{},members:[]};if(persist())return true;data=previous;return false},
  signIn:async()=>{logged=true;try{localStorage.removeItem(SESSION)}catch{}location.reload()},
  signOut:async()=>{logged=false;try{localStorage.setItem(SESSION,'out')}catch{}location.reload()},
  photoURL:id=>typeof data.photos?.[id]==='string'&&data.photos[id].startsWith('data:image/jpeg;base64,')?data.photos[id]:'',
  listMembers:async()=>clone(data.members||[]),
  setMember:async(email,approved)=>{email=normalizeEmail(email);if(!validEmail(email))throw Error('Enter a valid email.');data.members=(data.members||[]).filter(m=>m.email!==email);data.members.push({email,approved});persist()},
  async fetch(path,options={}){
   if(!logged)return reply({error:'Open the local demo.'},401);
   if(path==='/api/state'&&(!options.method||options.method==='GET'))return reply({state:clone(data.state),revision:data.revision,account:member});
   if(path==='/api/state'&&options.method==='PUT'){
    const req=JSON.parse(options.body);
    if(!validState(req.state))return reply({error:'Invalid prototype data'},400);
    if(req.revision!==data.revision)return reply({error:'Revision conflict'},409);
    data.state=clone(req.state);data.revision++;persist();return reply({revision:data.revision,localStorage:storageOK});
   }
   if(path==='/api/vision-images'&&options.method==='POST'){
    try{const src=await resize(options.body),id=globalThis.crypto?.randomUUID?.()||'aaaaaaaa-bbbb-cccc-dddd-'+Math.random().toString(16).slice(2).padEnd(12,'0').slice(0,12);data.photos=data.photos||{};data.photos[id]=src;persist();return reply({id},201)}catch(e){return reply({error:e.message},400)}
   }
   return reply({error:'Demo route not found'},404);
  }
 };
})();
