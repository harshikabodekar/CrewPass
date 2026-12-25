import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
const origin=new URL(process.env.CREWPASS_TEST_URL)
assert.ok(process.env.CREWPASS_DISPOSABLE_DEMO==='1'&&origin.protocol==='http:'&&origin.hostname==='127.0.0.1')
const cwd=realpathSync(process.cwd()),hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',origin))).headers.get('x-crewpass-demo'),hash)
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:390,height:844}})
 page.setDefaultTimeout(20000)
 await page.goto(origin.href)
 await page.getByRole('radio',{name:/Organizer/}).check()
 await page.getByRole('button',{name:'Explore demo',exact:true}).click()
 await page.getByLabel('Demo ID',{exact:true}).fill('demo@crewpass.test')
 await page.getByLabel('Demo password',{exact:true}).fill('CrewPassDemo!')
 await page.getByRole('button',{name:'Enter demo',exact:true}).click()
 await page.getByRole('button',{name:'New event',exact:true}).click()
 const title='Lost response QA '+randomUUID()
 await page.getByLabel('Full name',{exact:true}).fill('QA Organizer')
 await page.locator('select[name=phoneCountry]').selectOption('IN')
 await page.locator('input[name=phoneLocal]').fill('9876543210')
 await page.locator('input[name=title]').fill(title)
 await page.locator('input[name=date]').fill('2030-01-02')
 await page.locator('input[name=startTime]').fill('09:30')
 await page.locator('input[name=venue]').fill('Synthetic hall')
 await page.locator('textarea[name=description]').fill('Synthetic QA event')
 await page.locator('input[type=file]').setInputFiles('public/crewpass-ticket-mark.png')
 await page.waitForFunction(()=>Boolean(document.querySelector('input[name=logo]')?.value))
 let createdId,requestId,attempts=0
 await page.route('**/api',async route=>{
  if(route.request().method()!=='POST'||route.request().postDataJSON()?.action!=='create')return route.fallback()
  const body=route.request().postDataJSON();attempts++
  if(attempts===1){requestId=body.requestId;const response=await route.fetch();assert.equal(response.status(),200);createdId=(await response.json()).id;return route.abort('failed')}
  assert.equal(body.requestId,requestId);return route.continue()
 })
 await page.getByRole('button',{name:'Create event',exact:true}).click()
 await page.getByRole('button',{name:'Recheck event creation',exact:true}).waitFor()
 await page.getByRole('button',{name:'Recheck event creation',exact:true}).click()
 await page.waitForFunction(id=>document.querySelector('select[aria-label="Choose event"]')?.value===id,createdId)
 assert.equal(attempts,2)
 const r=await page.request.post(new URL('/api',origin).href,{headers:{Authorization:'Bearer demo0'},data:{action:'list',event:createdId}})
 assert.equal(r.status(),200)
 const data=await r.json();assert.equal(data.events.filter(e=>e.name===title).length,1)
 console.log('PASS: browser recovered committed create response using the same request ID; one event only')
}finally{await browser.close()}

