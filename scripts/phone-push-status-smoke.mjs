import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'
const base=new URL(process.env.CREWPASS_TEST_URL??'http://127.0.0.1:37319/')
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
assert.ok(base.protocol==='http:'&&base.hostname==='127.0.0.1'&&!base.username&&!base.password&&!base.search&&!base.hash)
const cwd=realpathSync(process.cwd()), hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
const health=await fetch(new URL('/api/demo-health',base),{redirect:'error'})
assert.equal(health.status,204)
assert.equal(health.headers.get('x-crewpass-demo'),hash)
const event='11111111-1111-4111-8111-111111111111'
async function api(action,b={}){
 const response=await fetch(new URL('/api',base),{method:'POST',headers:{authorization:'Bearer demo2','content-type':'application/json'},body:JSON.stringify({action,event,...b}),redirect:'error'})
 const data=await response.json()
 assert.equal(response.status,200,JSON.stringify({action,status:response.status,code:data.code}))
 return data
}
assert.deepEqual(await api('push_status'),{enabled:false,subscribed:false})
const before=(await api('state')).tasks.find(t=>t.id==='task0')
assert.ok(before)
const status=before.status==='done'?'accepted':'done'
await api('status',{id:before.id,status})
assert.equal((await api('state')).tasks.find(t=>t.id===before.id).status,status)
await api('status',{id:before.id,status:before.status})
console.log('Push status and task mutation passed (synthetic demo; actual delivery not tested).')
