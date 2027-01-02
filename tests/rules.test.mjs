// Run against the Firestore emulator, never against production.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,collection,getDoc,getDocs,setDoc,serverTimestamp,Bytes} from 'firebase/firestore';

test('Firestore admission, owner management, private data and revocation',async()=>{
  if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Start the local Firestore emulator first.');
  const rules=fs.readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
  const env=await initializeTestEnvironment({projectId:'demo-bloom',firestore:{rules}});
  const ownerEmail=rules.match(/email\(\) == '([^']+)'/)?.[1];
  assert.ok(ownerEmail);
  const auth=(uid,email,verified=true,provider='google.com')=>env.authenticatedContext(uid,{email,email_verified:verified,firebase:{sign_in_provider:provider}}).firestore();
  const owner=auth('owner-id',ownerEmail),member=auth('member-id','member@example.test'),blocked=auth('blocked-id','blocked@example.test'),unverified=auth('unverified-id','unverified@example.test',false),password=auth('password-id','password@example.test',true,'password'),anonymous=env.unauthenticatedContext().firestore();
  const meta=revision=>({revision,chunkCount:1,updatedAt:serverTimestamp()});
  const invite=(email,approved)=>({email,approved,updatedAt:serverTimestamp()});
  try{
    await env.clearFirestore();
    await assertSucceeds(getDoc(doc(owner,'admin','owner')));
    await assertFails(getDoc(doc(member,'admin','owner')));
    await assertFails(getDocs(collection(member,'access')));
    await assertFails(setDoc(doc(anonymous,'access','anonymous@example.test'),invite('anonymous@example.test',true)));
    await assertFails(setDoc(doc(unverified,'access','unverified@example.test'),invite('unverified@example.test',true)));
    await assertFails(setDoc(doc(password,'access','password@example.test'),invite('password@example.test',true)));
    await assertFails(setDoc(doc(member,'access',ownerEmail),invite(ownerEmail,true)));
    await assertFails(setDoc(doc(member,'access','blocked@example.test'),invite('blocked@example.test',true)));
    await assertFails(setDoc(doc(member,'access','member@example.test'),{...invite('member@example.test',true),role:'admin'}));
    await assertFails(setDoc(doc(member,'access','member@example.test'),invite('member@example.test',false)));
    await assertFails(setDoc(doc(member,'trackers','member-id'),meta(1)));
    await assertSucceeds(setDoc(doc(member,'access','member@example.test'),invite('member@example.test',true)));
    await assertFails(setDoc(doc(member,'access','member@example.test'),invite('member@example.test',true)));
    await assertFails(getDoc(doc(blocked,'access','member@example.test')));
    await assertFails(setDoc(doc(blocked,'trackers','blocked-id'),meta(1)));
    await assertFails(getDoc(doc(anonymous,'trackers','owner-id')));
    await assertSucceeds(setDoc(doc(owner,'access','member@example.test'),invite('member@example.test',true)));
    await assertSucceeds(getDocs(collection(owner,'access')));
    await assertSucceeds(setDoc(doc(member,'trackers','member-id'),meta(1)));
    await assertSucceeds(setDoc(doc(member,'trackers','member-id','chunks','0'),{json:'{"private":"example"}'}));
    const photo='aa111111-2222-3333-4444-abcde1234567';
    await assertSucceeds(setDoc(doc(member,'trackers','member-id','photos',photo),{bytes:Bytes.fromUint8Array(new Uint8Array([1,2,3])),type:'image/jpeg',createdAt:serverTimestamp()}));
    await assertFails(getDoc(doc(owner,'trackers','member-id')));
    await assertFails(getDoc(doc(owner,'trackers','member-id','chunks','0')));
    await assertFails(getDoc(doc(owner,'trackers','member-id','photos',photo)));
    await assertFails(getDoc(doc(unverified,'trackers','unverified-id')));
    await assertFails(setDoc(doc(member,'trackers','owner-id'),meta(1)));
    await assertSucceeds(getDoc(doc(member,'trackers','member-id')));
    await assertSucceeds(setDoc(doc(owner,'access','member@example.test'),invite('member@example.test',false)));
    await assertFails(getDoc(doc(member,'trackers','member-id')));
    await assertFails(setDoc(doc(member,'trackers','member-id'),meta(2)));
    await assertFails(getDoc(doc(member,'trackers','member-id','photos',photo)));
    await assertFails(setDoc(doc(member,'access','member@example.test'),invite('member@example.test',true)));
    await assertSucceeds(setDoc(doc(owner,'access','member@example.test'),invite('member@example.test',true)));
    await assertSucceeds(getDoc(doc(member,'trackers','member-id')));
    await assertFails(setDoc(doc(member,'trackers','member-id'),{...meta(2),revision:99}));
    await assertFails(setDoc(doc(member,'trackers','member-id','chunks','0'),{json:'x',role:'admin'}));
  }finally{await env.cleanup()}
});
