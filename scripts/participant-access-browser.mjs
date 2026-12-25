import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {fixtureEventFields} from './fixture-event.mjs'
import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'
const host=process.env.CREWPASS_TEST_URL
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
const base=new URL(host);assert.equal(base.hostname,'127.0.0.1');assert.equal(base.protocol,'http:')
const cwd=realpathSync(process.cwd()),fingerprint=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',base))).headers.get('x-crewpass-demo'),fingerprint)
async function api(action,body){const r=await fetch(new URL('/api',base),{method:'POST',headers:{authorization:'Bearer demo0','content-type':'application/json'},body:JSON.stringify({action,...body})});const v=await r.json();assert.equal(r.status,200,JSON.stringify(v));return v}
const {id:event}=await api('create',{...fixtureEventFields,name:'QA Owner',title:'Restricted invitation QA',date:'2030-01-03',venue:'Test Hall',accessMode:'domains',domains:'college.test'})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
 const context=await browser.newContext({viewport:{width:390,height:844}})
 const page=await context.newPage();page.setDefaultTimeout(25000)
 await context.addInitScript(()=>{sessionStorage.setItem('role','demo4');sessionStorage.setItem('loginRole','attendee')})
 const link=new URL('/?event='+event+'&join=attendee',base).href
 await page.goto(link);await page.getByRole('heading',{name:'Participant access required'}).waitFor()
 assert.match(await page.locator('section[aria-labelledby=participant-access-title]').getByRole('alert').innerText(),/approved college/); await page.getByText(/Sign in with your email ending in @college.test/).waitFor()
 assert.equal(await page.getByRole('heading',{name:'Participant dashboard'}).count(),0)
 assert.equal(await page.getByRole('heading',{name:'Get your pass'}).count(),0)
 assert.equal(await page.getByRole('button',{name:'Join the crew'}).count(),0)
 assert.equal(await page.getByRole('button',{name:'Use a different email'}).count(),1)
 await api('registration_access_save',{event,accessMode:'domains',domains:'example.test'})
 await page.reload();await page.getByRole('heading',{name:'Get your pass'}).waitFor()
 assert.equal(await page.getByRole('heading',{name:'Participant access required'}).count(),0)
 await context.close()
 const anon=await browser.newPage({viewport:{width:390,height:844}})
 await anon.goto(link);await anon.getByText('Participant invitation. Use an email address permitted by the organizer.').waitFor();await anon.getByText('Sign in with your email ending in @example.test.').waitFor();const policy=await anon.request.get(new URL('/api/participant-access?event='+event,base).href);assert.equal(policy.status(),200);assert.deepEqual(await policy.json(),{mode:'domains',domains:['example.test']});assert.equal((await anon.request.get(new URL('/api/participant-access?event=invalid',base).href)).status(),404)
 assert.equal(await anon.getByRole('radio',{name:/Organizer/}).count(),0);assert.equal(await anon.getByRole('button',{name:'Continue with Google'}).count(),0)
 console.log('PASS mobile browser: existing wrong-domain session blocked, eligible account reaches registration, explicit participant invite locks role and hides Google.')
}finally{await browser.close()}
