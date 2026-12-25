import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import sharp from 'sharp'
import {fixtureEventFields} from './fixture-event.mjs'
const url=new URL(process.env.CREWPASS_TEST_URL??'http://127.0.0.1:37319/')
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
assert.ok(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password&&!url.search&&!url.hash)
const cwd=realpathSync(process.cwd()),hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',url),{redirect:'error'})).headers.get('x-crewpass-demo'),hash)
async function api(user,action,b={},status=200){
 const r=await fetch(new URL('/api',url),{method:'POST',headers:{authorization:'Bearer demo'+user,'content-type':'application/json'},body:JSON.stringify({action,...b}),redirect:'error'})
 const result=await r.json();assert.equal(r.status,status,JSON.stringify({action,code:result.code}));return result
}
const profile={name:'Synthetic QA',phone:'9876543210'}
const {id:event}=await api(0,'create',{...fixtureEventFields,...profile,title:'Selfie validation '+randomUUID(),venue:'QA hall',date:'2030-01-01',methods:['any']})
const corrupted='data:image/jpeg;base64,/9j/AAAA'
assert.equal((await api(4,'register',{...profile,event,image:corrupted,consent:true},400)).code,'invalid_selfie')
assert.equal((await api(4,'state',{event})).registered,false)
await api(4,'pass',{event},400)
const valid='data:image/jpeg;base64,'+(await sharp({create:{width:64,height:64,channels:3,background:'blue'}}).jpeg().toBuffer()).toString('base64')
await api(4,'register',{...profile,event,image:valid,consent:true})
assert.ok((await api(4,'pass',{event})).token)
await api(4,'register',{...profile,event,image:valid,consent:true},400)
console.log('Corrupt selfie blocked before registration; valid capture issued a pass; duplicate rejected.')
