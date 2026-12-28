import {fixtureEventFields} from './fixture-event.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'
const host=process.env.CREWPASS_TEST_URL
assert.ok(host&&process.env.CREWPASS_DISPOSABLE_DEMO==='1')
const url=new URL(host)
assert.ok(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!url.username&&!url.password)
const cwd=realpathSync(process.cwd()),fingerprint=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',url),{redirect:'error'})).headers.get('x-crewpass-demo'),fingerprint)
async function api(user,action,b={},code=200){
 const r=await fetch(new URL('/api',url),{method:'POST',redirect:'error',headers:{Authorization:'Bearer demo'+user,'Content-Type':'application/json'},body:JSON.stringify({action,...b})})
 const v=await r.json();assert.equal(r.status,code,JSON.stringify(v));return v
}
const fields={...fixtureEventFields,name:'Test Organizer',title:'Private policy QA fixture',venue:'Test hall',date:'2030-01-02',accessMode:'domains',domains:'private.example.test',teamNames:'Design,Stage',pricingMode:'mixed',gateway:'stripe',amount:'50',studentDomains:'student.example.test',published:false}
const {id:event}=await api(0,'create',fields)
const view=async user=>(await api(user,'list',{event})).events.find(e=>e.id===event)
const owner=await view(0)
assert.deepEqual(owner.allowed_email_domains,['private.example.test'])
assert.deepEqual(owner.experience.pricing.studentDomains,['student.example.test'])
const outsider=await view(4)
assert.equal(outsider.name,fields.title);assert.equal(outsider.venue,fields.venue);assert.ok(outsider.teams.includes('Design'))
assert.ok(!JSON.stringify(outsider).includes('private.example.test'),'Nonmember received exact registration domain')
assert.ok(!JSON.stringify(outsider).includes('student.example.test'),'Nonmember received student domain')
assert.ok(!Object.hasOwn(outsider,'owner_id')&&!Object.hasOwn(outsider,'owner'))
assert.ok(!Object.hasOwn(outsider.experience,'pricing'),'Nonmember received internal pricing configuration')
assert.ok(Object.keys(outsider).every(k=>['id','name','date','start_time','venue','teams','experience'].includes(k)))
assert.ok(Object.keys(outsider.experience).every(k=>['accessMode','endDate','theme','logo'].includes(k)))
assert.ok(!(await api(4,'state',{event})).member)
assert.match((await api(4,'state',{event})).registrationBlock,/approved college or organization/)
assert.equal((await fetch(new URL('/events/'+event,url))).status,404)
await api(1,'join',{event,crewInvite:(await api(0,'crew_invite_link',{event,role:'lead'})).token,requestedRole:'lead',team:'Design',name:'Test Lead',phone:'9876543210'})
assert.ok(!(await view(1)).allowed_email_domains)
const pending=(await api(0,'state',{event})).directory.find(m=>m.user==='demo1')
assert.equal(pending.status,'pending')
await api(0,'approve',{event,id:pending.id,role:'lead',team:'Design',designation:'Lead'})
const lead=await view(1)
assert.ok(!lead.allowed_email_domains&&!lead.experience?.pricing?.studentDomains)
console.log('Event-link preview privacy, domain gate, private public route, pending and approved lead checks passed.')

