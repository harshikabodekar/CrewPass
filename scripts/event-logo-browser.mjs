import {chromium,devices} from 'playwright'
import assert from 'node:assert/strict'
import {createHash,randomUUID,randomBytes} from 'node:crypto'
import {realpathSync,readFileSync} from 'node:fs'
import sharp from 'sharp'
const origin=new URL(process.env.CREWPASS_TEST_URL)
assert.ok(process.env.CREWPASS_DISPOSABLE_DEMO==='1'&&origin.protocol==='http:'&&origin.hostname==='127.0.0.1')
const cwd=realpathSync(process.cwd()),hash=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
assert.equal((await fetch(new URL('/api/demo-health',origin))).headers.get('x-crewpass-demo'),hash)
const heic=readFileSync(process.env.CREWPASS_HEIC_FIXTURE)
const raw=randomBytes(2048*2048*3)
const source=()=>sharp(raw,{raw:{width:2048,height:2048,channels:3}})
const png=await source().png().toBuffer()
const jpeg=await source().jpeg({quality:100,chromaSubsampling:'4:4:4'}).toBuffer()
const webp=await source().resize(580).webp().toBuffer()
const avif=await source().resize(580).avif().toBuffer()
const transparent=await sharp(randomBytes(640*640*4),{raw:{width:640,height:640,channels:4}}).png().toBuffer()
assert.ok(png.length>4_000_000&&jpeg.length>4_000_000)
const fixture=(name,mimeType,buffer)=>({name,mimeType,buffer})
for(const [channel,device,fallback] of [['chrome','Pixel 7',false],['msedge','iPhone 13',false],['chrome','iPhone 13',true]]){
 const browser=await chromium.launch({channel})
 try{
  const page=await browser.newPage({...devices[device]})
  if(fallback)await page.addInitScript(()=>{
   window.createImageBitmap=undefined
   const original=HTMLCanvasElement.prototype.toDataURL
   HTMLCanvasElement.prototype.toDataURL=function(type,...args){return original.call(this,type==='image/webp'?'image/png':type,...args)}
  })
  page.setDefaultTimeout(35000)
  await page.goto(origin.href)
  await page.getByRole('radio',{name:/Organizer/}).check()
  await page.getByRole('button',{name:'Explore demo',exact:true}).click()
  await page.getByLabel('Demo ID',{exact:true}).fill('demo@crewpass.test')
  await page.getByLabel('Demo password',{exact:true}).fill('CrewPassDemo!')
  await page.getByRole('button',{name:'Enter demo',exact:true}).click()
  await page.getByRole('button',{name:'New event',exact:true}).click()
  const input=page.locator('input[type=file]').first()
  const data=page.locator('input[name=logo]')
  const good=async f=>{
   await input.setInputFiles(f)
   await page.waitForFunction(()=>document.querySelector('input[type=file]')?.getAttribute('aria-busy')==='false'&&Boolean(document.querySelector('input[name=logo]')?.value))
   const out=await data.inputValue()
   assert.match(out,/^data:image\/(png|jpeg|webp);base64,/)
   const bytes=Buffer.from(out.split(',')[1],'base64')
   assert.ok(bytes.length<100_000)
   const meta=await sharp(bytes).metadata()
   assert.ok(meta.width<=512&&meta.height<=512)
   console.log(channel,device,fallback?'legacy-codec simulation':'native',f.name,f.buffer.length,'=>',bytes.length,meta.format)
   return {out,meta,bytes}
  }
  await good(fixture('camera.png','image/png',png))
  await good(fixture('camera.jpg','image/jpeg',jpeg))
  await good(fixture('android.webp','image/webp',webp))
  await good(fixture('photo.avif','image/avif',avif))
  await good(fixture('no-type.png','application/octet-stream',png))
  const alpha=await good(fixture('transparent.png','image/png',transparent));assert.equal(alpha.meta.hasAlpha,true)
  await input.setInputFiles(fixture('fake.jpg','image/jpeg',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')))
  await page.getByText('Choose a PNG, JPG, WebP, AVIF or HEIC/HEIF image.',{exact:true}).waitFor()
  assert.equal(await data.inputValue(),'')
  await input.setInputFiles(fixture('oversize.jpg','image/jpeg',Buffer.alloc(25_000_001)))
  await page.getByText('Choose an image up to 25 MB.',{exact:true}).waitFor()
  assert.equal(await data.inputValue(),'')
  const valid=await good(fixture('iphone.heic','image/heic',heic))
  await page.getByLabel('Full name',{exact:true}).fill('Logo QA Organizer')
  await page.locator('select[name=phoneCountry]').selectOption('IN')
  await page.locator('input[name=phoneLocal]').fill('9876543210')
  const title='Logo QA '+randomUUID()
  await page.locator('input[name=title]').fill(title)
  await page.locator('input[name=date]').fill('2030-01-02')
  await page.locator('input[name=startTime]').fill('09:30')
  await page.locator('input[name=venue]').fill('Synthetic hall')
  await page.locator('textarea[name=description]').fill('Synthetic QA event')
  const response=page.waitForResponse(r=>r.url()===new URL('/api',origin).href&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='create')
  await page.getByRole('button',{name:'Create event',exact:true}).click()
  const created=await response
  assert.equal(created.status(),200,await created.text())
  const id=(await created.json()).id
  assert.equal(created.request().postDataJSON().logo,valid.out)
  const list=await page.request.post(new URL('/api',origin).href,{headers:{Authorization:'Bearer demo0'},data:{action:'list',event:id}})
  assert.equal(list.status(),200)
  assert.equal((await list.json()).events.find(e=>e.id===id).experience.logo,valid.out)
  console.log('PASS saved event logo',channel,device,fallback?'fallback':'normal')
 }finally{await browser.close()}
}


