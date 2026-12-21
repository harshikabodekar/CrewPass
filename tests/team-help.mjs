import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFile} from 'node:fs/promises'
import {oauthReturnTo} from '../lib/auth.mjs'
const task='12345678-1234-4234-8234-123456789012',event='12345678-1234-4234-8234-123456789013'
test('help alerts use one task tag; assignment replaces it and opens the claim',async()=>{
 const events=new Map(),notices=[],urls=[]
 const source=await readFile(new URL('../public/sw.js',import.meta.url),'utf8')
 vm.runInNewContext(source,{URL,self:{location:{origin:'https://crewpass.test'},
  addEventListener:(key,fn)=>events.set(key,fn),
  registration:{showNotification:(title,opts)=>notices.push(opts)},
  clients:{openWindow:url=>urls.push(url)}
 }})
 for(const kind of ['help','help_claimed'])events.get('push')({data:{json:()=>({event,task,kind,id:task,body:'Private name'})},waitUntil:()=>{}})
 assert.equal(notices.length,2)
 assert.equal(notices[0].tag,notices[1].tag)
 assert.match(notices[1].body,/Help assigned/)
 assert.doesNotMatch(notices[1].body,/Private/)
 assert.equal(notices[1].renotify,false)
 events.get('notificationclick')({notification:{data:notices[1].data,close:()=>{}},waitUntil:()=>{}})
 assert.equal(urls[0],`https://crewpass.test/?event=${event}&help=${task}`)
})
test('OAuth accepts only a UUID as a help destination',()=>{
 assert.equal(oauthReturnTo(`https://crewpass.test/?event=${event}&help=${task}`),`https://crewpass.test/?event=${event}&help=${task}`)
 assert.equal(oauthReturnTo(`https://crewpass.test/?event=${event}&help=https://outside.test`),`https://crewpass.test/?event=${event}`)
})
