import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,realpathSync} from 'node:fs'
import {readFile,writeFile} from 'node:fs/promises'
import {basename,isAbsolute,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright'

const cwd=realpathSync(process.cwd()),rel=relative(realpathSync(tmpdir()),cwd)
assert.ok(rel&&!isAbsolute(rel)&&!rel.split(sep).includes('..')&&basename(cwd).startsWith('crewpass-pages-')&&!existsSync('.git')&&!existsSync('.local'),'Use a fresh disposable CrewPass copy.')
for(const f of ['.env','.env.local','.env.development','.env.development.local','.env.production','.env.production.local'])assert.ok(!existsSync(f),'Do not copy env files.')
const url=new URL(process.env.CREWPASS_TEST_URL||'http://127.0.0.1:36443/')
assert.ok(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.pathname==='/'&&!url.username&&!url.password&&!url.search&&!url.hash)
const health=await fetch(new URL('/api/demo-health',url),{redirect:'error'})
assert.equal(health.status,204)
assert.equal(health.headers.get('x-crewpass-demo'),createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex'))
const list=await fetch(new URL('/api',url),{method:'POST',redirect:'error',headers:{Authorization:'Bearer demo0','Content-Type':'application/json'},body:JSON.stringify({action:'list'})})
assert.equal(list.status,200)
const event=(await list.json()).events[0].id
const filename='.local/demo.json',store=JSON.parse(await readFile(filename,'utf8'))
const fixtureID=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0')
const showTask=i=>'Paging sample task '+String(i).padStart(3,'0')
const showMessage=i=>'Paging sample update '+String(i).padStart(3,'0')
const time=Date.now()-200000
for(let i=1;i<=125;i++){
 store.tasks.push({id:fixtureID(i),event,title:showTask(i),description:'',team:'Production',assignee:i%2?'demo0':'demo1',due_at:new Date(time+86400000).toISOString(),status:i%5?'assigned':'done'})
 store.messages.push({id:fixtureID(i),event,task:fixtureID(1),author:'demo1',body:showMessage(i),created_at:new Date(time+i*1000).toISOString()})
}
await writeFile(filename,JSON.stringify(store))
const counts={total:store.tasks.length,done:store.tasks.filter(t=>t.status==='done').length}
const b=await chromium.launch({channel:'chrome'})
try{
 const p=await b.newPage({viewport:{width:1280,height:880},serviceWorkers:'block'})
 p.setDefaultTimeout(15000)
 const failures=[];p.on('pageerror',e=>failures.push(e.message))
 const fetches={tasks:0,messages:0}
 let polls=0,gateOld=false,releaseOld,oldStarted
 await p.route('**/api',async route=>{
  let body
  try{body=route.request().postDataJSON()}catch{}
  if(body?.action==='state_page')fetches[body.section]++
  if(body?.action==='state'){
   polls++
   if(gateOld){
    gateOld=false
    const snapshot=await route.fetch()
    await new Promise(resolve=>{releaseOld=resolve;oldStarted?.()})
    return route.fulfill({response:snapshot}).catch(()=>{})
   }
  }
  return route.continue()
 })
 const btn=n=>p.getByRole('button',{name:n,exact:true})
 const title=n=>p.getByRole('heading',{name:n,exact:true})
 const nav=n=>p.getByRole('navigation',{name:'Workspace navigation'}).getByRole('button',{name:n,exact:true}).click()
 const role=r=>p.getByLabel('Demo role',{exact:true}).selectOption(r)
 const task=n=>p.getByRole('button',{name:new RegExp(showTask(n))})
 const dialog=n=>p.getByRole('dialog',{name:n})
 const close=()=>p.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click()
 await p.goto(url.href);await p.getByRole('radio',{name:/Organizer/}).check();await btn('Explore demo').click()
 await p.getByLabel('Demo ID',{exact:true}).fill('demo@crewpass.test');await p.getByLabel('Demo password',{exact:true}).fill('CrewPassDemo!');await btn('Enter demo').click()
 await title('Organizer dashboard').waitFor()
 await p.getByText(counts.done+' / '+counts.total+' tasks done',{exact:true}).waitFor()
 await nav('Board');await task(1).waitFor()
 assert.equal(await task(125).count(),0)
 await p.getByText('Showing 100 of '+counts.total+' visible tasks.',{exact:false}).waitFor()
 await btn('Load more tasks').evaluate(e=>{e.click();e.click()})
 await task(125).waitFor()
 assert.equal(fetches.tasks,1)
 assert.equal(await task(1).count(),1)
 const before=polls;await p.waitForFunction(()=>document.querySelector('[data-signed-in="yes"]')!==null)
 for(let i=0;i<60&&polls===before;i++)await new Promise(r=>setTimeout(r,100))
 assert.ok(polls>before);await task(125).waitFor()
 assert.equal(await btn('Load more tasks').count(),0)
 console.log('Exact task counts and two board pages: one request after double-click, no duplicates; retained after polling')

 await p.getByLabel('Account menu',{exact:true}).click()
 await p.getByRole('button',{name:/^Notifications/}).click()
 await dialog('Notifications').getByRole('button',{name:'Load older updates',exact:true}).waitFor();await close()
 await task(1).click()
 const details=dialog('Task details')
 await details.getByText(showMessage(125),{exact:false}).waitFor()
 assert.equal(await details.getByText(showMessage(1),{exact:false}).count(),0)
 await btn('Load older updates').evaluate(e=>{e.click();e.click()})
 await details.getByText(showMessage(1),{exact:false}).waitFor()
 const history=await details.innerText()
 assert.ok(history.indexOf(showMessage(1))<history.indexOf(showMessage(125)))
 assert.equal(await details.getByText(showMessage(125),{exact:false}).count(),1)
 assert.equal(fetches.messages,1)
 await close()
 await p.getByLabel('Account menu',{exact:true}).click();await p.getByRole('button',{name:/^Notifications/}).click()
 await dialog('Notifications').getByRole('button',{name:new RegExp(showMessage(1))}).waitFor()
 await close()
 console.log('Messages: both older-update affordances present, one request after double-click, chronological task history and shared cache')

 await task(1).click()
 gateOld=true
 const old=new Promise(r=>{oldStarted=r})
 await old
 await btn('Mark done').click()
 await details.waitFor({state:'hidden'})
 await task(1).evaluate(el=>{if(!el.closest('.lane.done'))throw Error('Mutation not reflected')})
 const latest=polls
 releaseOld()
 await p.waitForFunction(()=>[...document.querySelectorAll('.lane.done .card')].some(x=>x.textContent.includes('Paging sample task 001')))
 assert.ok(latest>=before+2,'Explicit state read ran while older poll held')
 assert.equal(await task(125).count(),1)
 console.log('Held old poll cannot overwrite an acknowledged status mutation; loaded task pages survive')

 await role('demo1');await title('Lead dashboard').waitFor();await nav('Board')
 await task(1).waitFor()
 assert.equal(await task(125).count(),0)
 await btn('Load more tasks').waitFor()
 await role('demo4');await title('Participant dashboard').waitFor()
 assert.equal(await btn('Load more tasks').count(),0)
 assert.deepEqual(failures,[])
 console.log('Role switches clear extra pages; participant never sees crew page affordances; no client errors')
}finally{await b.close()}
