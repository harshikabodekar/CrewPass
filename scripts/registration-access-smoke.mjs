import {fixtureEventFields} from './fixture-event.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'
import sharp from 'sharp'
const host=process.env.CREWPASS_TEST_URL
assert.ok(host&&process.env.CREWPASS_DISPOSABLE_DEMO==='1','Run only against an isolated CrewPass demo.')
const url=new URL(host)
assert.ok(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password)
const cwd=realpathSync(process.cwd()),fingerprint=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',url),{redirect:'error'})).headers.get('x-crewpass-demo'),fingerprint)
async function api(user,action,b={},code=200){
 const r=await fetch(new URL('/api',url),{method:'POST',redirect:'error',headers:{Authorization:'Bearer demo'+user,'Content-Type':'application/json'},body:JSON.stringify({action,...b})})
 const v=await r.json();assert.equal(r.status,code,JSON.stringify(v));return v
}
const image='data:image/jpeg;base64,'+(await sharp({create:{width:10,height:10,channels:3,background:'purple'}}).jpeg().toBuffer()).toString('base64')
const attendee={image,consent:true,name:'Test Attendee'}
const fields={...fixtureEventFields,name:'Test Organizer',phone:'1234567890',title:'Restricted demo fixture',venue:'Test hall',date:'2030-01-02',startTime:'10:00',accessMode:'domains',domains:'college.example.test',published:'true'}
await api(0,'create',{...fields,domains:''},400)
const {id:event}=await api(0,'create',fields)
const denied=await api(4,'register',{...attendee,event,accessMode:'any'},403)
assert.match(denied.error,/approved college or organization/)
assert.equal(denied.code,'participant_access_denied')
const blockedState=await api(4,'state',{event})
assert.match(blockedState.participantGate,/approved college or organization/)
assert.equal(blockedState.registered,false);assert.deepEqual(blockedState.schedule,[]);assert.deepEqual(blockedState.updates,[])
assert.match((await api(4,'register',{...attendee,event,invite:'spoofed'},403)).error,/approved college or organization/)
await api(4,'registration_access_save',{event,accessMode:'any'},400)
await api(0,'registration_access_save',{event,accessMode:'invite'})
const page=await fetch(new URL('/events/'+event,url))
assert.equal(page.status,200)
const html=await page.text()
assert.match(html,/Registration is invite-only/)
assert.doesNotMatch(html,/Get or open my pass|college\.example\.test/)
assert.equal((await api(4,'state',{event})).inviteRequired,true)
await api(4,'register',{...attendee,event},403)
await api(4,'register',{...attendee,event,invite:'spoofed'},400)
const {token:invite}=await api(0,'guest_invite_create',{event,title:'Faculty guests',hours:2,maxUses:1})
await api(4,'register',{...attendee,event,invite})
assert.equal((await api(4,'state',{event})).member.role,'attendee')
await api(5,'register',{...attendee,event,invite},400)
await api(0,'registration_access_save',{event,accessMode:'domains',domains:'example.test'})
await api(5,'register',{...attendee,event})
const firstPass=await api(4,'pass',{event})
await api(0,'registration_access_save',{event,accessMode:'invite'})
assert.equal((await api(4,'pass',{event})).token,firstPass.token)
console.log('Organizer-only changes, exact domain rules, private invites, existing passes and public-page separation passed.')
