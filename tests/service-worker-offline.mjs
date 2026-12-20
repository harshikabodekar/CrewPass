import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import test from 'node:test'

const source=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8')
const origin='https://crewpass.example.test'
function setup(fetch){
 const handlers={}
 const timers=new Map()
 let id=0
 let skip=0,claims=0
 const self={
  location:{origin},
  clients:{claim:async()=>{claims++}},
  skipWaiting:async()=>{skip++},
  addEventListener:(type,listener)=>{handlers[type]=listener}
 }
 runInNewContext(source,{self,fetch,AbortController,URL,Response,
  setTimeout:(f,ms)=>{const token=++id;timers.set(token,{f,ms});return token},
  clearTimeout:token=>timers.delete(token),
 },{filename:'public/sw.js'})
 function navigation(properties={}){
  let response
  handlers.fetch({
   request:{mode:'navigate',method:'GET',url:origin+'/?fixture=never-echo%40example.test#hidden-fragment',...properties},
   respondWith:v=>{assert.equal(response,undefined);response=v}
  })
  return response
 }
 return {navigation,timers,handlers,state:()=>({skip,claims})}
}

test('service worker passes through non-navigations, non-GET and cross-origin requests',()=>{
 let calls=0
 const {navigation,timers}=setup(async()=>{calls++;return Response.json({ok:true})})
 assert.equal(navigation({mode:'cors'}),undefined)
 assert.equal(navigation({method:'POST'}),undefined)
 assert.equal(navigation({url:'https://other.example.test/'}),undefined)
 assert.equal(calls,0)
 assert.equal(timers.size,0)
})

test('online same-origin GET goes directly to the network without caching or altering HTTP errors',async()=>{
 const original=new Response('specific upstream response',{status:503})
 let options
 const instance=setup(async(request,init)=>{options=init;assert.match(request.url,/fixture/);return original})
 const response=await instance.navigation()
 assert.equal(response,original)
 assert.equal(await response.text(),'specific upstream response')
 assert.equal(options.cache,'no-store')
 assert.equal(options.signal.aborted,false)
 assert.equal(instance.timers.size,0)
})

test('failed navigation returns accessible 503 HTML without private location data',async()=>{
 const instance=setup(async()=>{throw new TypeError('Untrusted raw diagnostic SECRET_FIXTURE')})
 const response=await instance.navigation()
 assert.equal(response.status,503)
 assert.equal(response.headers.get('cache-control'),'no-store')
 assert.match(response.headers.get('content-type'),/^text\/html/)
 assert.equal(response.headers.get('referrer-policy'),'no-referrer')
 const html=await response.text()
 assert.match(html,/<html lang="en">/)
 assert.match(html,/<main aria-labelledby="connection-title">/)
 assert.match(html,/<button type="button" id="retry-connection">Retry<\/button>/)
 assert.match(html,/<noscript>/)
 for(const marker of ['never-echo','hidden-fragment','SECRET_FIXTURE','crewpass.example.test'])assert.equal(html.includes(marker),false)
 for(const [tag,directive] of [['style','style-src'],['script','script-src']]){
  const text=html.match(new RegExp('<'+tag+'>([^]*?)</'+tag+'>'))[1]
  const hash=createHash('sha256').update(text).digest('base64')
  assert.ok(response.headers.get('content-security-policy').includes(directive+" 'sha256-"+hash+"'"))
 }
 assert.equal(instance.timers.size,0)
})

test('stalled navigation is capped at seven seconds, aborts fetch, and resolves even if fetch never rejects',async()=>{
 let signal
 const instance=setup((_,init)=>{signal=init.signal;return new Promise(()=>{})})
 const response=instance.navigation()
 assert.equal(instance.timers.size,1)
 const timer=[...instance.timers.values()][0]
 assert.equal(timer.ms,7000)
 timer.f()
 assert.equal(signal.aborted,true)
 assert.equal((await response).status,503)
 assert.equal(instance.timers.size,0)
})

test('manual Retry and reconnect each reload the same document at most once; no automatic timer reload',async()=>{
 const html=await (await setup(async()=>{throw Error('offline')}).navigation()).text()
 const script=html.match(/<script>([^]*?)<\/script>/)[1]
 for(const sourceFirst of ['click','online']){
  let reloads=0
  const events={}
  runInNewContext(script,{
   document:{getElementById: id=>{assert.equal(id,'retry-connection');return {addEventListener:(type,listener)=>{events[type]=listener}}}},
   window:{addEventListener:(type,listener,options)=>{assert.equal(options.once,true);events[type]=listener},location:{reload:()=>{reloads++}}},
   setTimeout:()=>{throw Error('unexpected polling')},
  })
  assert.equal(reloads,0)
  events[sourceFirst]()
  events.click()
  events.online()
  assert.equal(reloads,1)
 }
})

test('installation and activation keep service worker progress tracked by waitUntil',async()=>{
 const instance=setup(async()=>Response.json({ok:true}))
 for(const type of ['install','activate']){
  let pending
  instance.handlers[type]({waitUntil:promise=>{pending=promise}})
  await pending
 }
 assert.deepEqual(instance.state(),{skip:1,claims:1})
})
