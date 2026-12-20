
import assert from 'node:assert/strict'
import {chromium, firefox, webkit} from 'playwright'

const url = new URL(process.env.CREWPASS_TEST_URL || 'http://127.0.0.1:3101/')
if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw Error('Use a disposable local CrewPass demo.')
const cases = [['Chrome',chromium,{channel:'chrome'}],['Firefox',firefox,{}],['WebKit',webkit,{}]]
for (const [name, engine, launch] of cases) {
 const browser = await engine.launch(launch)
 try {
  // This tests app hydration and requests, not the independent service-worker navigation tests.
  const context = await browser.newContext({viewport:{width:320,height:760},serviceWorkers:'block'})
  const page = await context.newPage()
  assert.equal((await page.request.get(new URL('/api/demo-health',url).href)).status(),204)
  page.setDefaultTimeout(20_000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(()=>sessionStorage.role='demo0')
  let firstList, listCount=0, askCount=0, rejectAsk=true, firstListAt=0
  const questions=[]
  await page.route('**/api',async route=>{
   const body=route.request().postDataJSON()
   if(body.action==='list' && ++listCount===1){firstList=route;firstListAt=Date.now();return}
   if(body.action==='ask'){
    askCount++;questions.push(body.text)
    return rejectAsk?route.abort('failed'):route.fulfill({json:{answer:'Stage coverage found.'}})
   }
   return route.continue()
  })
  const button=(n)=>page.getByRole('button',{name:n,exact:true})
  const heading=(n)=>page.getByRole('heading',{name:n,exact:true})
  const connectionError=page.getByRole('alert').filter({hasText:/couldn’t reach the server/i})
  await page.goto(url.href)
  await button('Retry event list').waitFor()
  const recoveredPromptMs=Date.now()-firstListAt
  assert.ok(recoveredPromptMs>=6_500 && recoveredPromptMs<=9_500,[name,recoveredPromptMs].join(': '))
  await firstList.abort().catch(()=>{})
  await button('Retry event list').click()
  await heading('Organizer dashboard').waitFor()
  await page.evaluate(()=>document.documentElement.style.fontSize='200%')
  const measure=()=>page.locator('.row.picker').evaluate(el=>({
   children:[...el.children].map(c=>c.getBoundingClientRect().right),
   viewport:document.documentElement.clientWidth,
   width:document.documentElement.scrollWidth
  }))
  const {children,viewport,width}=await measure()
  assert.ok(children.every(right=>right<=viewport+0.5),JSON.stringify({name,children,viewport,width}))
  assert.ok(width<=viewport+1,JSON.stringify({name,children,viewport,width}))
  await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'))
  await page.getByRole('button',{name:'Menu'}).click()
  await page.getByRole('navigation',{name:'All workspace views'}).getByRole('button',{name:'Assistant',exact:true}).click()
  const ask=page.getByLabel('Your question',{exact:true})
  await ask.fill('Who has the stage?')
  await button('Ask').click()
  await connectionError.waitFor()
  assert.equal(await page.getByText(/Failed to fetch|NetworkError|Load failed/).count(),0)
  assert.equal(await ask.inputValue(),'Who has the stage?')
  const listsBeforeReconnect=listCount
  // Simulate the device coming back online without resubmitting the AI write.
  rejectAsk=false
  const freshList=page.waitForResponse(r=>r.url().endsWith('/api')&&r.request().postDataJSON().action==='list')
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await freshList
  assert.ok(listCount>listsBeforeReconnect)
  assert.equal(await ask.inputValue(),'Who has the stage?')
  assert.equal(askCount,1)
  await button('Retry question').click()
  await page.getByText('Stage coverage found.',{exact:true}).waitFor()
  assert.deepEqual(questions,['Who has the stage?','Who has the stage?'])
  assert.deepEqual(errors,[])
  console.log(name+': hung initial list bounded ('+recoveredPromptMs+' ms); chosen controls fit at 320px/200%; labelled text retained; network failure announced; online refreshed reads only; explicit retry sent same prompt.')
 } finally { await browser.close() }
}
