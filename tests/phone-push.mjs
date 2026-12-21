import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFile} from 'node:fs/promises'
import {safePushEndpoint,validatedPushSubscription,pushFailure} from '../lib/phone-push.mjs'

test('push transport only allows recognized HTTPS delivery providers',()=>{
 for(const url of [
  'http://fcm.googleapis.com/send/test','https://fcm.googleapis.com.evil.test/send/test',
  'https://127.0.0.1/private','https://fcm.googleapis.com:81/send/test',
  'https://user@fcm.googleapis.com/send/test','https://fcm.googleapis.com/send/test#fragment'
 ]) assert.equal(safePushEndpoint(url),null)
 for(const url of ['https://fcm.googleapis.com/send/test','https://web.push.apple.com/send/test','https://updates.push.services.mozilla.com/wpush/v2/test','https://wns.notify.windows.com/w/test'])assert.equal(safePushEndpoint(url),url)
 const x={endpoint:'https://fcm.googleapis.com/send/test',keys:{p256dh:Buffer.concat([Buffer.from([4]),Buffer.alloc(64)]).toString('base64url'),auth:Buffer.alloc(16).toString('base64url')}}
 assert.deepEqual(validatedPushSubscription(x),{endpoint:x.endpoint,...x.keys})
 assert.equal(validatedPushSubscription({...x,keys:{...x.keys,auth:'short'}}),null)
})
test('only transient push errors retry; expired subscriptions are removed',()=>{
 for(const status of [undefined,429,500,503])assert.equal(pushFailure(status),'retry')
 for(const status of [404,410])assert.equal(pushFailure(status),'gone')
 for(const status of [400,401,403])assert.equal(pushFailure(status),'drop')
})
test('service worker displays only generic notifications and opens only the same event origin',async()=>{
 const handlers=new Map(), notices=[], urls=[]
 const source=await readFile(new URL('../public/sw.js',import.meta.url),'utf8')
 vm.runInNewContext(source,{URL,self:{
  location:{origin:'https://crewpass.example.test'},
  addEventListener:(name,fn)=>handlers.set(name,fn),
  registration:{showNotification:(title,opts)=>notices.push({title,opts})},
  clients:{openWindow:url=>urls.push(url)}
 }})
 const uuid='12345678-1234-4234-8234-123456789012'
 handlers.get('push')({data:{json:()=>({kind:'task',event:uuid,id:uuid,body:'Private test',url:'https://outside.example'})},waitUntil:()=>{}})
 handlers.get('push')({data:{json:()=>({kind:'other',event:uuid,id:uuid})},waitUntil:()=>assert.fail()})
 assert.equal(notices.length,1)
 assert.equal(notices[0].title,'CrewPass')
 assert.doesNotMatch(notices[0].opts.body,/Private test/)
 let closed=false
 handlers.get('notificationclick')({notification:{data:notices[0].opts.data,close:()=>{closed=true}},waitUntil:()=>{}})
 assert.equal(closed,true)
 assert.equal(urls[0],'https://crewpass.example.test/?event='+uuid)
})
