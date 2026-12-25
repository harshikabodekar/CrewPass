import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'

const url=new URL(process.env.CREWPASS_TEST_URL||'http://127.0.0.1:3101/')
if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('Use an isolated local CrewPass demo.')
const b=await chromium.launch({channel:'chrome'})
try{
 const p=await b.newPage({viewport:{width:1280,height:880},serviceWorkers:'block'})
 assert.equal((await p.request.get(new URL('/api/demo-health',url).href)).status(),204,'Use the local CrewPass demo')
 p.setDefaultTimeout(15000)
 const pageErrors=[];p.on('pageerror',e=>pageErrors.push(e.message))
 await p.addInitScript(()=>{
  const s=window.fakeMic={starts:0,stops:0,tracks:0,requests:0}
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
   s.requests++;await new Promise(r=>setTimeout(r,160));return {getTracks:()=>[{stop:()=>s.tracks++}]}
  }})
  window.MediaRecorder=class{
   state='inactive';mimeType='audio/webm'
   constructor(stream){this.stream=stream}
   start(){this.state='recording';s.starts++}
   stop(){
    if(this.state==='inactive')throw Error('Multiple stops')
    this.state='inactive';s.stops++
    setTimeout(()=>{this.ondataavailable?.({data:new Blob(['mock audio'])});this.onstop?.()},45)
   }
  }
 })
 const intercepted=new Map()
 await p.route('**/api',async route=>{
  let body
  try{body=route.request().postDataJSON()}catch{}
  if(!['ask','plan','nudge','voice','theme_draft'].includes(body?.action))return route.continue()
  const list=intercepted.get(body.action)||[]
  list.push({route,body})
  intercepted.set(body.action,list)
 })
 const getCount=action=>intercepted.get(action)?.length||0
 const one=async(action,count)=>{
  for(let i=0;i<60&&getCount(action)<count;i++)await sleep(25)
  assert.equal(getCount(action),count,action+' count')
  await sleep(120)
  assert.equal(getCount(action),count,action+' issued duplicate network calls')
  return intercepted.get(action)[count-1]
 }
 const give=async(action,count,value,status=200)=>{
  const item=await one(action,count)
  await item.route.fulfill({status,json:value})
  return item.body
 }
 const btn=n=>p.getByRole('button',{name:n,exact:true})
 const head=n=>p.getByRole('heading',{name:n,exact:true})
 const nav=n=>p.getByRole('navigation',{name:'Workspace navigation',exact:true}).getByRole('button',{name:n,exact:true}).click()
 const visible=x=>p.getByText(x,{exact:false}).first().waitFor()
 const dialog=()=>p.getByRole('dialog')
 const twice=loc=>loc.evaluate(el=>{el.click();el.click()})
 const submitTwice=loc=>loc.evaluate(el=>{el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); el.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})
 await p.goto(url.href);await p.getByRole('radio',{name:/Organizer/}).check();await btn('Explore demo').click()
 await p.getByLabel('Demo ID',{exact:true}).fill('demo@crewpass.test');await p.getByLabel('Demo password',{exact:true}).fill('CrewPassDemo!');await btn('Enter demo').click()
 await head('Organizer dashboard').waitFor()
 await nav('Assistant')
 const question=p.getByPlaceholder('Who is handling the stage?')
 await question.fill('Who owns the stage?')
 assert.equal(await question.getAttribute('maxlength'),'2000')
 const form=question.locator('..')
 await submitTwice(form);await btn('Ask').waitFor();assert.equal(await btn('Ask').isDisabled(),true)
 await question.press('Enter')
 await give('ask',1,{answer:'Mock ask result'});await visible('Mock ask result');assert.equal(await btn('Ask').isEnabled(),true)

 await btn('Ask').click();await give('ask',2,{error:'Mock AI unavailable'},503);await visible('Mock AI unavailable')
 assert.equal(await btn('Ask').isEnabled(),true)
 await btn('Ask').click();const stale=await one('ask',3)
 await p.getByLabel('Demo role',{exact:true}).selectOption('demo1');await head('Lead dashboard').waitFor();await nav('Assistant')
 await stale.route.fulfill({json:{answer:'Stale organizer response'}}).catch(()=>{})
 assert.equal(await p.getByText('Stale organizer response',{exact:true}).count(),0)
 assert.equal(await p.getByText('Mock ask result',{exact:true}).count(),0)
 await question.fill('Current question')
 await btn('Ask').click();await give('ask',4,{answer:'Current lead response'});await visible('Current lead response')

 await p.getByLabel('Demo role',{exact:true}).selectOption('demo0');await head('Organizer dashboard').waitFor()
 await nav('Board');await head('Task board').waitFor();await btn('AI planner').click();await dialog().waitFor()
 const planForm=dialog().locator('textarea[name="text"]').locator('..')
 await dialog().locator('textarea[name="text"]').fill('Test plan request')
 assert.equal(await dialog().locator('textarea[name="text"]').getAttribute('maxlength'),'2000')
 await submitTwice(planForm);await one('plan',1);assert.equal(await btn('Draft plan').isDisabled(),true)
 const tasks=[{title:'Mock task for test',description:'Review me',team:'Stage',due_at:'2030-01-02T10:00:00.000Z'}]
 await give('plan',1,{tasks});await dialog().getByLabel('title',{exact:true}).waitFor()
 assert.equal(await dialog().getByLabel('title',{exact:true}).inputValue(),'Mock task for test')
 await btn('Close').click()

 await nav('Assistant')
 const follow=head('Follow up').locator('..').getByRole('button').first()
 await twice(follow);await one('nudge',1);await give('nudge',1,{answer:'Mock reminder'});await dialog().locator('textarea').waitFor()
 assert.equal(await dialog().locator('textarea').inputValue(),'Mock reminder')
 await btn('Close').click()
 await nav('Board');await btn('New task').click();await twice(btn('Record voice note'));await btn('Stop and draft tasks').waitFor()
 await twice(btn('Stop and draft tasks'));await one('voice',1)
 assert.deepEqual(await p.evaluate(()=>window.fakeMic),{starts:1,stops:1,tracks:1,requests:1})
 await give('voice',1,{tasks});await dialog().getByLabel('title',{exact:true}).waitFor();assert.equal(await dialog().getByLabel('title',{exact:true}).inputValue(),'Mock task for test')
 await btn('Close').click()
 await btn('New task').click();await btn('Record voice note').click();await btn('Close').click();await sleep(260)
 assert.deepEqual(await p.evaluate(()=>window.fakeMic),{starts:1,stops:1,tracks:2,requests:2})
 assert.equal(getCount('voice'),1,'closing during microphone permission must not start recording')

 const theme={name:'Mock palette',preset:'minimal',primary:'#123456',accent:'#789abc',background:'#edf5ff',foreground:'#101010',direction:'A bright ocean palette.'}
 const second={name:'Deep ocean',preset:'night',primary:'#065A72',accent:'#7EEBDC',background:'#071E2B',foreground:'#FFFFFF',direction:'Deep water and seafoam.'}
 const themes=[theme,second]
 await btn('New event').click()
 await p.getByText('Draft a theme with Gemini (optional)',{exact:true}).click()
 await p.getByLabel('Theme brief').fill('Mock theme brief')
 await twice(btn('Draft palettes'))
 await one('theme_draft',1)
 assert.equal(await p.getByRole('button',{name:/Drafting two themes/}).isDisabled(),true)
 assert.equal(await p.getByLabel('Theme brief').isDisabled(),false)
 await p.getByLabel('Theme brief').fill('ocean')
 const oldBody=await give('theme_draft',1,{themes});assert.equal(Object.hasOwn(oldBody,'event'),false)
 await btn('Draft palettes').waitFor()
 assert.equal(await p.getByRole('region',{name:'Theme options'}).count(),0,'stale draft must not render')
 await btn('Draft palettes').click()
 const newBody=await give('theme_draft',2,{themes});assert.equal(newBody.themePrompt,'ocean');assert.equal(Object.hasOwn(newBody,'event'),false)
 const options=p.getByRole('region',{name:'Theme options'})
 await options.waitFor();assert.equal(await options.locator('article').count(),2)
 await p.getByLabel('Theme option preview type').getByRole('button',{name:'Entry pass'}).click()
 assert.equal(await options.locator('.event-experience-preview-pass').count(),2)
 assert.equal(await dialog().locator('input[name=themeName]').inputValue(),'CrewPass Blue')
 await p.getByRole('button',{name:'Use Deep ocean palette'}).click()
 assert.equal(await dialog().locator('input[name=themeName]').inputValue(),'Deep ocean')
 assert.equal(await options.locator('article').count(),2)
 await btn('Close').click()
 await nav('Dashboard');await btn('Event appearance').click();await p.getByText('Draft a theme with Gemini (optional)',{exact:true}).click();await p.getByLabel('Theme brief').fill('Mock appearance brief')
 await p.getByLabel('Theme brief').press('Enter')
 const existingBody=await give('theme_draft',3,{themes});assert.equal(typeof existingBody.event,'string');assert.ok(existingBody.event)
 await visible('Mock palette')
 assert.deepEqual(pageErrors,[])
 console.log('AI UI concurrency passed: Ask x4 (duplicate click/Enter, 503 recovery, role-switch stale result), plan x1, nudge x1, voice x1 (permission race and stop race), theme x3 (stale result suppressed, new/event edit, previews).')
}finally{await b.close()}
