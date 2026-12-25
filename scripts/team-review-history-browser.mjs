import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {realpathSync} from 'node:fs'
import {fixtureEventFields} from './fixture-event.mjs'
const url=new URL(process.env.CREWPASS_TEST_URL)
assert.ok(process.env.CREWPASS_DISPOSABLE_DEMO==='1'&&url.protocol==='http:'&&url.hostname==='127.0.0.1')
const cwd=realpathSync(process.cwd()),hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',url))).headers.get('x-crewpass-demo'),hash)
async function api(action,b={},code=200){
 const r=await fetch(new URL('/api',url),{method:'POST',redirect:'error',headers:{Authorization:'Bearer demo0','Content-Type':'application/json'},body:JSON.stringify({action,...b})})
 const v=await r.json();assert.equal(r.status,code,JSON.stringify(v));return v
}
const {id:event}=await api('create',{...fixtureEventFields,name:'QA Organizer',title:'Paged Reviews '+randomUUID(),venue:'Test hall',date:'2030-01-02',accessMode:'any',teamNames:'Stage, Design'})
for(let i=0;i<55;i++)await api('team_review_add',{event,body:'Fixture review '+i,team:i<5?'Design':'Stage'})
const a=await api('team_progress',{event});assert.equal(a.reviews.length,50);assert.ok(a.reviewNext)
const b=await api('team_review_page',{event,reviewCursor:a.reviewNext});assert.equal(b.reviews.length,5);assert.equal(b.reviewNext,null)
assert.equal(new Set([...a.reviews,...b.reviews].map(r=>r.id)).size,55)
await api('team_review_page',{event,teamFilter:'Design',reviewCursor:a.reviewNext},400)
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:390,height:844}})
 page.setDefaultTimeout(20000)
 await page.goto(url.href)
 await page.getByRole('radio',{name:/Organizer/}).check()
 await page.getByRole('button',{name:'Explore demo',exact:true}).click()
 await page.getByLabel('Demo ID',{exact:true}).fill('demo@crewpass.test')
 await page.getByLabel('Demo password',{exact:true}).fill('CrewPassDemo!')
 await page.getByRole('button',{name:'Enter demo',exact:true}).click()
 await page.getByLabel('Choose event').selectOption(event)
 await page.getByRole('heading',{name:'Organizer dashboard'}).waitFor()
 await page.getByRole('button',{name:'Menu',exact:true}).click()
 await page.getByRole('navigation',{name:'All workspace views',exact:true}).getByRole('button',{name:'Progress',exact:true}).click()
 await page.getByRole('button',{name:'Load more reviews',exact:true}).waitFor()
 assert.equal(await page.locator('.track-note').count(),50)
 await page.getByRole('button',{name:'Load more reviews',exact:true}).click()
 await page.waitForFunction(()=>document.querySelectorAll('.track-note').length===55)
 await page.getByLabel('Filter by team').selectOption('Design')
 await page.waitForFunction(()=>document.querySelectorAll('.track-note').length===5)
 assert.equal(await page.getByRole('button',{name:'Load more reviews',exact:true}).count(),0)
 console.log('PASS: mobile reviews 50+5 and server-side filter, no duplicate/missing pages')
}finally{await browser.close()}

