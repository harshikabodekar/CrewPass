import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const origin=new URL(process.env.CREWPASS_TEST_URL||'http://127.0.0.1:37329')
assert.equal(origin.hostname,'127.0.0.1');assert.equal(process.env.CREWPASS_DISPOSABLE_DEMO,'1')
const cases=[['demo0','Organizer dashboard'],['demo1','Lead dashboard'],['demo7','Coordinator dashboard'],['demo3','Gate staff dashboard'],['demo4','Participant dashboard']]
const widths=[320,390,768,1024,1440]
const channels=(process.env.CREWPASS_TEST_BROWSERS||'chrome,msedge').split(',');assert.ok(channels.every(c=>['chrome','msedge'].includes(c)))
for(const channel of channels){
 const browser=await chromium.launch({channel})
 try{
 const page=await browser.newPage({viewport:{width:320,height:800}})
 let errors=[]; page.on('pageerror',e=>errors.push(e.message))
 const noOverflow=async context=>{
  const x=await page.evaluate(()=>({width:innerWidth,actual:document.documentElement.scrollWidth}))
  assert.ok(x.actual<=x.width+1,context+': '+JSON.stringify(x))
 }
 await page.goto(origin.href)
 await page.getByRole('region',{name:'Access CrewPass'}).waitFor()
 for(const width of widths){
  await page.setViewportSize({width,height:900})
  await noOverflow(channel+' sign-in '+width)
 }
 await page.setViewportSize({width:320,height:800})
 await page.getByRole('radio',{name:/Organizer/}).focus()
 await page.keyboard.press('Space')
 assert.ok(await page.getByRole('radio',{name:/Organizer/}).isChecked())
 await page.getByRole('button',{name:'Log in',exact:true}).click()
 await page.getByText('Log in to CrewPass',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Back',exact:true}).click()
 await page.getByRole('button',{name:'Explore demo'}).click()
 await page.getByLabel('Demo ID',{exact:true}).fill('demo@crewpass.test')
 await page.getByLabel('Demo password',{exact:true}).fill('CrewPassDemo!')
 await page.getByRole('button',{name:'Enter demo'}).click()
 await page.getByRole('heading',{name:'Organizer dashboard',exact:true}).waitFor()
 const account=()=>page.getByLabel('Account menu',{exact:true})
 const theme=async dark=>{
  const actual=await page.locator('.app').evaluate(e=>e.classList.contains('dark'))
  if(actual!==dark){await account().click();await page.getByRole('button',{name:dark?'Use dark theme':'Use light theme'}).click()}
  assert.equal(await page.locator('.app').evaluate(e=>e.classList.contains('dark')),dark)
 }
 for(const [role,heading] of cases){
  await page.getByLabel('Demo role').selectOption(role)
  await page.getByRole('heading',{name:heading,exact:true}).waitFor()
  for(const dark of [false,true]){
   await theme(dark)
   for(const width of widths){await page.setViewportSize({width,height:900});await noOverflow(channel+' '+role+' '+width+' dark='+dark)}
  }
  await page.setViewportSize({width:390,height:844})
  assert.equal(await page.getByRole('button',{name:'',exact:true}).count(),0,channel+' '+role+' unnamed buttons')
  if(role!=='demo4'){
   const menu=page.getByRole('navigation',{name:'Workspace navigation',exact:true}).getByRole('button',{name:'Menu',exact:true})
   await menu.focus();await page.keyboard.press('Enter')
   const dialog=page.getByRole('dialog',{name:'Workspace menu'});await dialog.waitFor()
   await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'})
   await page.waitForFunction(()=>document.querySelector('button[aria-controls=workspace-views]')?.getAttribute('aria-expanded')==='false')
   assert.equal(await menu.evaluate(e=>e===document.activeElement),true)
  }
  await account().press('Enter')
  await page.getByRole('button',{name:'Settings',exact:true}).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await account().evaluate(e=>e===document.activeElement),true)
  console.log('PASS',channel,role,'five widths; light/dark; keyboard menu focus')
 }
 assert.equal(errors.length,0,JSON.stringify(errors))
 }finally{await browser.close()}
}