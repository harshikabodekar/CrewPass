import {fixtureEventFields} from './fixture-event.mjs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {relative,sep,isAbsolute} from 'node:path'
const cwd=realpathSync(process.cwd()),fragment=relative(realpathSync(tmpdir()),cwd)
assert.ok(fragment&&!fragment.startsWith('..'+sep)&&fragment!=='..'&&!isAbsolute(fragment))
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
const origin=new URL(process.env.CREWPASS_TEST_URL);assert.equal(origin.hostname,'127.0.0.1')
const health=await fetch(new URL('/api/demo-health',origin))
assert.equal(health.headers.get('x-crewpass-demo'),createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex'))
const api=new URL('/api',origin),headers={'content-type':'application/json',authorization:'Bearer demo0'}
const hostile='https://untrusted.example'
const preflight=await fetch(api,{method:'OPTIONS',headers:{Origin:hostile,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}})
assert.notEqual(preflight.headers.get('access-control-allow-origin'),'*')
assert.notEqual(preflight.headers.get('access-control-allow-origin'),hostile)
const csrf=await fetch(api,{method:'POST',headers:{Origin:hostile,'content-type':'application/json'},body:JSON.stringify({action:'create'})})
assert.equal(csrf.status,401)
const bad=await fetch(api,{method:'POST',headers,body:'{'})
assert.equal(bad.status,400)
const badtype=await fetch(api,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:'action=create'})
assert.equal(badtype.status,415)
const payload='<img src=x onerror="window.__crewpassXss=1">'
const created=await fetch(api,{method:'POST',headers,body:JSON.stringify({action:'create',...fixtureEventFields,title:payload,name:'Synthetic Owner',venue:'QA Hall',date:'2030-03-01',methods:['any'],accessMode:'any',published:true,requestId:randomUUID()})})
const result=await created.json();assert.equal(created.status,200,JSON.stringify(result))
const {id}=result
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage()
 await page.goto(new URL('/events/'+id,origin).href)
 await page.getByRole('heading',{name:payload,exact:true}).waitFor()
 assert.equal(await page.locator('img[onerror]').count(),0)
 assert.equal(await page.evaluate(()=>window.__crewpassXss),undefined)
 console.log('PASS untrusted-origin preflight denies CORS, missing bearer CSRF blocked, malformed JSON/type rejected, public event renders hostile markup as text, no script execution')
}finally{await browser.close()}
