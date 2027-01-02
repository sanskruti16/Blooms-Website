import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signInWithRedirect,getRedirectResult,onAuthStateChanged,signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {getFirestore,doc,collection,getDocFromServer,getDocsFromServer,runTransaction,setDoc,serverTimestamp,Bytes} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import {firebaseConfig} from './config.js';
import {normalizeEmail,validEmail,chunksFor,photoRefs,validState,IMAGE_ID,importBackup} from './state-utils.js';

const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
export function createBackend(){
 if(Object.values(firebaseConfig).some(v=>String(v).includes('REPLACE_WITH'))) throw Error('Bloom is awaiting its owner’s Firebase configuration.');
 const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app),provider=new GoogleAuthProvider();
 provider.setCustomParameters({prompt:'select_account'});
 const urlCache=new Map();let lastState=null,authenticated=null,isOwner=false,ownerChecked=false;
 let authInitialized=false;
 const ready=new Promise((resolve,reject)=>{
  onAuthStateChanged(auth,u=>{
   const prior=authenticated?.uid||'';authenticated=u;
   if(!authInitialized){authInitialized=true;resolve(u);return}
   if((u?.uid||'')!==prior){clearPhotos();location.reload()}
  },reject);
 });
 // Completing a mobile redirect is safe even if the visitor arrived normally.
 getRedirectResult(auth).catch(()=>{});
 const account=()=>({name:authenticated?.displayName||authenticated?.email?.split('@')[0]||'My account',email:authenticated?.email||'',owner:isOwner});
 async function admitted(){
  const u=authenticated;if(!u||!u.emailVerified)return false;
  const token=await u.getIdTokenResult();
  if(token.signInProvider!=='google.com')return false;
  if(!ownerChecked){
   try{await getDocFromServer(doc(db,'admin','owner'));isOwner=true}
   catch(e){if(e.code!=='permission-denied')throw e;isOwner=false}
   ownerChecked=true;
  }
  if(isOwner)return true;
  const email=normalizeEmail(u.email);
  if(!validEmail(email))return false;
  const memberRef=doc(db,'access',email);
  const entry=await getDocFromServer(memberRef);
  if(entry.exists())return entry.data().approved===true;
  // Register verified Google accounts once; an owner revocation is never overwritten.
  // The read and create occur in a transaction so concurrent registrations or revocations are safe.
  return runTransaction(db,async tx=>{
   const current=await tx.get(memberRef);
   if(current.exists())return current.data().approved===true;
   tx.set(memberRef,{email,approved:true,updatedAt:serverTimestamp()});
   return true;
  });
 }
 const root=()=>doc(db,'trackers',authenticated.uid);
 const chunkRef=i=>doc(root(),'chunks',String(i));
 const photoRef=id=>doc(root(),'photos',id);
 function clearPhotos(){for(const url of urlCache.values())URL.revokeObjectURL(url);urlCache.clear()}
 async function fetchPhoto(id){
  if(urlCache.has(id)||!IMAGE_ID.test(id))return;
  try{const entry=await getDocFromServer(photoRef(id));if(entry.exists()){
   const data=entry.data();urlCache.set(id,URL.createObjectURL(new Blob([data.bytes.toUint8Array()],{type:'image/jpeg'})));
  }}catch(e){console.warn('A private photo could not be loaded.',e.code)}
 }
 async function readState(){
  // A transaction gives one consistent revision across the chunk documents.
  return runTransaction(db,async tx=>{
   const meta=await tx.get(root());
   if(!meta.exists())return {state:null,revision:0};
   const {revision,chunkCount}=meta.data();
   if(!Number.isInteger(chunkCount)||chunkCount<1||chunkCount>16)throw Error('Invalid saved tracker');
   const chunks=await Promise.all(Array.from({length:chunkCount},(_,i)=>tx.get(chunkRef(i))));
   if(chunks.some(s=>!s.exists()))throw Error('Incomplete saved tracker');
   const state=JSON.parse(chunks.map(s=>s.data().json).join(''));if(!validState(state))throw Error('Invalid saved tracker');
   return {state,revision};
  });
 }
 async function saveState(state,revision){
  if(!validState(state)||!Number.isInteger(revision)||revision<0)throw Error('Invalid tracker data');
  const chunks=chunksFor(state),oldPhotos=photoRefs(lastState),newPhotos=photoRefs(state);
  const removed=[...oldPhotos].filter(id=>!newPhotos.has(id));
  await runTransaction(db,async tx=>{
   const meta=await tx.get(root()),prev=meta.exists()?meta.data():{revision:0,chunkCount:0};
   if(prev.revision!==revision){const e=Error('Another tab updated your tracker');e.code='bloom/conflict';throw e}
   tx.set(root(),{revision:revision+1,chunkCount:chunks.length,updatedAt:serverTimestamp()});
   chunks.forEach((json,i)=>tx.set(chunkRef(i),{json}));
   for(let i=chunks.length;i<prev.chunkCount;i++)tx.delete(chunkRef(i));
   removed.forEach(id=>tx.delete(photoRef(id)));
  });
  lastState=structuredClone(state);
  for(const id of removed){const url=urlCache.get(id);if(url)URL.revokeObjectURL(url);urlCache.delete(id)}
  return revision+1;
 }
 async function photoBytes(file){
  if(!file||!file.size||file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Choose a JPG, PNG or WebP image under 5 MB.');
  const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas');
  try{
   let scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height)),quality=.84;
   for(let attempt=0;attempt<10;attempt++){
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(blob&&blob.size<=700000)return blob;
    scale*=.78;quality=Math.max(.58,quality-.04);
   }
   throw Error('Could not compress this image. Try a smaller photo.');
  }finally{bitmap.close()}
 }
 return {
  importBackup,account,ready,
  async signIn(){try{await signInWithPopup(auth,provider);location.reload()}catch(e){if(e.code==='auth/popup-blocked'){await signInWithRedirect(auth,provider);return}throw e}},
  async signOut(){await signOut(auth);clearPhotos();location.reload()},
  photoURL:id=>urlCache.get(id)||'',
  async listMembers(){await ready;if(!account().owner)throw Error('Only the owner can manage access.');const docs=await getDocsFromServer(collection(db,'access'));return docs.docs.map(d=>({email:d.id,approved:d.data().approved===true})).sort((a,b)=>a.email.localeCompare(b.email))},
  async setMember(email,approved){await ready;email=normalizeEmail(email);if(!account().owner||!validEmail(email)||email===normalizeEmail(authenticated?.email))throw Error('Enter a valid member email different from the owner.');await setDoc(doc(db,'access',email),{email,approved:!!approved,updatedAt:serverTimestamp()})},
  async fetch(path,options={}){
   await ready;
   if(!authenticated)return reply({error:'Sign in with Google.'},401);
   try{
    if(!await admitted())return reply({error:'Your Google account is not eligible or access has been revoked.',account:account()},403);
    const user=account();
    if(path==='/api/state'&&(!options.method||options.method==='GET')){
     const info=await readState();lastState=info.state;
     await Promise.all([...photoRefs(info.state)].map(fetchPhoto));
     return reply({...info,account:user});
    }
    if(path==='/api/state'&&options.method==='PUT'){
     const {state,revision}=JSON.parse(options.body);return reply({revision:await saveState(state,revision)});
    }
    if(path==='/api/vision-images'&&options.method==='POST'){
     const blob=await photoBytes(options.body),id=crypto.randomUUID();
     await setDoc(photoRef(id),{bytes:Bytes.fromUint8Array(new Uint8Array(await blob.arrayBuffer())),type:'image/jpeg',createdAt:serverTimestamp()});
     urlCache.set(id,URL.createObjectURL(blob));return reply({id},201);
    }
    return reply({error:'Not found'},404);
   }catch(e){
    if(e.code==='bloom/conflict')return reply({error:e.message},409);
    if(e.code==='permission-denied')return reply({error:'Access is restricted or revoked. Contact the owner if you need help.',account:account()},403);
    return reply({error:e.message||'Unable to connect to Firebase.'},503);
   }
  }
 };
}
