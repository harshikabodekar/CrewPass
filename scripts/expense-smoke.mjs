import {fixtureEventFields} from './fixture-event.mjs'
import assert from 'node:assert/strict'
import sharp from 'sharp'
const base=process.env.CREWPASS_TEST_URL||'http://127.0.0.1:3000'
async function api(who,action,fields={},status=200){
 const r=await fetch(base+'/api',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+who},body:JSON.stringify({action,event,...fields})})
 const data=await r.json()
 assert.equal(r.status,status,JSON.stringify(data).slice(0,240))
 return data
}
let event=''
event=(await api('demo0','list')).events[0].id
const info={team:'Design',store:'QA Print Shop',title:'QA Posters',amount:'125.50'}
const jpeg='data:image/jpeg;base64,'+(await sharp({create:{width:24,height:24,channels:3,background:'plum'}}).jpeg().toBuffer()).toString('base64')
const {id}=await api('demo1','expense_create',{mode:'photo',...info,receipt:jpeg,payment:jpeg})
const manual=await api('demo7','expense_create',{mode:'manual',...info,title:'QA No receipt',amount:'50'})
const mine=(await api('demo1','expense_list')).entries
assert.equal(mine.find(x=>x.id===id).amount_paise,12550)
assert.equal(mine.find(x=>x.id===id).hasReceipt,true)
assert.equal(mine.some(x=>x.id===manual.id),false)
assert.ok(!JSON.stringify(mine).includes('data:image'))
const org=(await api('demo0','expense_list')).entries
assert.ok(org.some(x=>x.id===manual.id&&!x.hasReceipt&&!x.hasPayment))
assert.match((await api('demo0','expense_photo',{id,kind:'payment'})).url,/^data:image\/jpeg;base64,/)
await api('demo7','expense_photo',{id,kind:'receipt'},400)
await api('demo4','expense_list',{},400)
await api('demo3','expense_create',{mode:'manual',...info},400)
await api('demo1','expense_create',{mode:'manual',...info,amount:'1e2'},400)
await api('demo1','expense_create',{mode:'photo',...info,receipt:'data:image/jpeg;base64,/9j/AAAA'},400)
await api('demo1','expense_create',{mode:'photo',...info,payment:jpeg},400)
const other=(await api('demo0','create',{...fixtureEventFields,name:'Aditi Sen',phone:'+919876543210',title:'QA separate event',venue:'Test Hall',date:'2030-01-02',methods:['any']})).id
await api('demo0','expense_photo',{id,kind:'receipt',event:other},400)
console.log('Expense API: both entry types, private attachments, exact INR, cross-role and cross-event denial passed')
