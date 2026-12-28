import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {fixtureEventFields} from './fixture-event.mjs'
const origin=process.env.CREWPASS_TEST_URL
assert.match(origin||'',/^http:\/\/127\.0\.0\.1:\d+$/)
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
const cwd=realpathSync(process.cwd())
const demo=await fetch(origin+'/api/demo-health')
assert.equal(demo.headers.get('x-crewpass-demo'),createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex'),'Use only a disposable demo checkout')
async function api(actor,action,body={},status=200){
 const r=await fetch(origin+'/api',{method:'POST',headers:{Authorization:'Bearer '+actor,'Content-Type':'application/json'},body:JSON.stringify({action,...body})})
 const payload=await r.json();assert.equal(r.status,status,JSON.stringify({action,status:r.status,error:payload.error}));return payload
}
const browser=await chromium.launch({channel:'chrome'})
try{
 const title='Synthetic invitation '+randomUUID().slice(0,8)
 const {id:event}=await api('demo0','create',{...fixtureEventFields,name:'Test Organizer',title,venue:'Synthetic Hall',date:'2030-04-01',accessMode:'any',teamNames:'Design'})
 const {token}=await api('demo0','crew_invite_link',{event,role:'lead'})
 const join={event,name:'QA Crew',phone:'+919876543210',requestedRole:'lead',team:'Design'}
 const wrongEvent=(await api('demo0','create',{...fixtureEventFields,name:'Test Organizer',title:'Different '+title,venue:'Synthetic Hall',date:'2030-04-01',accessMode:'any',teamNames:'Design'})).id
 await api('demo1','crew_invite_link',{event,role:'lead'},403)
 await api('demo1','join',join,403)
 await api('demo1','join',{...join,crewInvite:token+'x'},403)
 await api('demo1','join',{...join,requestedRole:'coordinator',crewInvite:token},403)
 await api('demo1','join',{...join,event:wrongEvent,crewInvite:token},403)
 assert.ok(!(await api('demo1','state',{event})).member)
 const desktop=await browser.newContext({viewport:{width:1280,height:850}})
 const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
 for(const c of [desktop,phone])await c.addInitScript(()=>{sessionStorage.setItem('role','demo1');sessionStorage.setItem('loginRole','lead')})
 const a=await desktop.newPage(),b=await phone.newPage()
 await b.goto(origin+'/');await b.getByRole('combobox',{name:'Choose event'}).waitFor({timeout:30000})
 assert.ok(!(await b.getByRole('combobox',{name:'Choose event'}).innerText()).includes(title))
 await a.goto(origin+'/?event='+event+'&join=lead&crewInvite='+encodeURIComponent(token))
 await a.getByRole('heading',{name:'Join the crew'}).waitFor({timeout:30000})
 await a.getByLabel('Full name and surname').fill('QA Crew')
 await a.getByLabel('Phone number').fill('+919876543210')
 await a.getByLabel('Team to join').selectOption('Design')
 await a.getByRole('button',{name:'Request to join'}).click()
 await a.getByText('Waiting for organizer approval',{exact:true}).first().waitFor({timeout:30000})
 const {member}=await api('demo1','state',{event});assert.equal(member.status,'pending');assert.equal(member.role,'lead')
 await api('demo0','approve',{event,id:member.id,role:'lead',team:'Design',designation:'Lead'})
 // The separate phone session refreshes its canonical membership list on foreground.
 await b.bringToFront()
 await b.evaluate(()=>window.dispatchEvent(new Event('focus')))
 await b.waitForFunction(title=>Array.from(document.querySelectorAll('select[aria-label="Choose event"] option')).some(x=>x.textContent===title),title,{timeout:30000})
 await b.getByRole('combobox',{name:'Choose event'}).selectOption(event)
 await b.getByRole('heading',{name:'Lead dashboard',exact:true}).waitFor({timeout:30000})
 await a.getByRole('heading',{name:'Lead dashboard',exact:true}).waitFor({timeout:30000})
 assert.equal((await api('demo1','list')).memberships.find(x=>x.event===event).role,'lead')
 assert.ok(!(await api('demo4','list')).memberships.some(x=>x.event===event))
 assert.ok(await b.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 console.log('PASS unsigned/tampered/cross-role/cross-event joins denied; organizer-only issue; mobile and desktop same account receive approved event; other user isolated; mobile no overflow.')
}finally{await browser.close()}
