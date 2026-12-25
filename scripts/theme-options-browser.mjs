import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {realpathSync,mkdirSync} from 'node:fs'
const url=new URL(process.env.CREWPASS_TEST_URL||'http://127.0.0.1:3180/')
assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:')
const cwd=realpathSync(process.cwd()),fingerprint=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',url))).headers.get('x-crewpass-demo'),fingerprint)
// Pair from an approved free-tier synthetic ocean request; no live API use here.
const themes=[
 {preset:'sunrise',name:'Coastal Morning',primary:'#0077B6',accent:'#48CAE4',background:'#F0F8FF',foreground:'#03045E',direction:'Light airy morning light over shallow ocean waters and soft sandy shores.'},
 {preset:'night',name:'Abyssal Trench',primary:'#0096C7',accent:'#90E0EF',background:'#03045E',foreground:'#CAF0F8',direction:'Deep atmospheric ocean tones evoking mysterious bioluminescent deep waters.'}
]
const browser=await chromium.launch({channel:'chrome',headless:true})
mkdirSync('.local/theme-screens',{recursive:true})
try{
 for(const width of [320,390,768,1280]){
  const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});page.setDefaultTimeout(20000)
  await page.addInitScript(()=>{sessionStorage.setItem('role','demo0');sessionStorage.setItem('loginRole','organiser')})
  let calls=0
  const moreThemes=[{...themes[0],name:'Seafoam Coast',primary:'#136F63',accent:'#B0F1D8',background:'#E0FFF2'},{...themes[1],name:'Stormy Ocean',primary:'#376F8F',accent:'#D0CED8',background:'#19344F'}]
  await page.route('**/api',async route=>{
   let body;try{body=route.request().postDataJSON()}catch{}
   if(body?.action!=='theme_draft')return route.continue()
   calls++;assert.equal(body.themePrompt,'ocean');if(calls>1)assert.equal(body.previousPalettes.length,calls===2?2:4);await route.fulfill(calls===3?{status:503,json:{error:'AI temporarily unavailable'}}:{status:200,json:{themes:calls===1?themes:moreThemes}})
  })
  await page.goto(url.href);await page.getByRole('heading',{name:'Organizer dashboard'}).waitFor()
  await page.getByRole('button',{name:'New event',exact:true}).click()
  await page.getByText('Draft a theme with Gemini (optional)',{exact:true}).click()
  await page.getByLabel('Theme brief').fill('ocean');await page.getByRole('button',{name:'Draft palettes'}).click()
  const options=page.getByRole('region',{name:'Theme options'});await options.waitFor()
  assert.equal(calls,1);assert.equal(await options.locator('article').count(),2)
  assert.equal(await options.locator('.theme-preview-cover').count(),2)
  assert.equal(await page.locator('input[name=themeName]').inputValue(),'CrewPass Blue')
  assert.ok(await options.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'theme preview horizontal overflow at '+width)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'document overflow at '+width)
  await options.screenshot({path:'.local/theme-screens/page-'+width+'.png'})
  const previewTabs=options.getByRole('group',{name:'Theme option preview type'})
  await previewTabs.getByRole('button',{name:'Entry pass'}).click()
  assert.equal(await options.locator('.theme-preview-qr').count(),2)
  assert.equal(await page.locator('input[name=themeName]').inputValue(),'CrewPass Blue')
  await options.screenshot({path:'.local/theme-screens/pass-'+width+'.png'})
  await options.getByRole('button',{name:'Use Abyssal Trench palette'}).click()
  assert.equal(await page.locator('input[name=themeName]').inputValue(),'Abyssal Trench')
  assert.equal(await options.getByRole('button',{name:'Use Abyssal Trench palette'}).getAttribute('aria-pressed'),'true')
  assert.equal(await options.locator('article').count(),2)
  const boxes=await options.locator('article').evaluateAll(items=>items.map(x=>({x:x.getBoundingClientRect().x,y:x.getBoundingClientRect().y})))
  if(width>=768){assert.ok(Math.abs(boxes[0].y-boxes[1].y)<2 && boxes[1].x>boxes[0].x,'desktop/tablet options must be side by side')}
  else assert.ok(boxes[1].y>boxes[0].y,'mobile options should stack')
  await options.getByRole('button',{name:'Generate 2 more options'}).click()
  await options.getByRole('button',{name:'Use Stormy Ocean palette'}).waitFor()
  assert.equal(await options.locator('article').count(),4)
  assert.equal(await options.locator('.theme-preview-qr').count(),4)
  assert.equal(await page.locator('input[name=themeName]').inputValue(),'Abyssal Trench')
  await options.getByRole('button',{name:'Generate 2 more options'}).click()
  await page.locator('small[role=alert]').filter({hasText:'AI temporarily unavailable'}).waitFor()
  assert.equal(await options.locator('article').count(),4)
  assert.equal(await page.locator('input[name=themeName]').inputValue(),'Abyssal Trench')
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow after extra options')
  console.log('PASS paired previews and additional options, failure retains prior selection: '+width+'px')
  await page.close()
 }
}finally{await browser.close()}
