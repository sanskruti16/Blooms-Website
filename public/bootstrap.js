import {importBackup} from './state-utils.js';
try{
 const {createBackend}=await import('./backend.js?v=remove-admin');
 window.BloomBackend=createBackend();
}catch(error){
 // Fail closed: no local mock accounts, no access through an unconfigured deployment.
 window.BloomBackend={
  configured:false,configurationError:error.message,importBackup,
  fetch:async()=>new Response(JSON.stringify({error:error.message}),{status:401}),
  photoURL:()=>'',signIn:async()=>{throw Error('The owner must finish the Firebase setup first.')},
  signOut:async()=>{},listMembers:async()=>[],setMember:async()=>{throw Error('Not configured')}
 };
}
await import('./app.js?v=remove-admin');
