import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cleanLookup,searchDemoAttendees} from '../lib/gate-search.mjs'
test('lookup searches past first 1000 records and only gives gate-safe fields',()=>{
 const regs=Array.from({length:1200},(_,i)=>({id:'preview-'+i,user:i,selfie_path:'secret',admitted_at:null}))
 const profiles=regs.map(({user})=>({id:user,full_name:'Guest '+user,email:'hidden@example.test'}))
 regs.push({id:'preview-rare000123',user:1201,admitted_at:'test',selfie_path:'secret'})
 profiles.push({id:1201,full_name:'Ada Lovelace'})
 assert.deepEqual(searchDemoAttendees(regs,profiles,' LOVELACE '),[{id:'preview-rare000123',name:'Ada Lovelace',checked_in:true}])
 assert.equal(searchDemoAttendees(regs,profiles,'000123').length,1)
 assert.equal(searchDemoAttendees(regs,profiles,'123').some(x=>x.name==='Ada Lovelace'),false)
 assert.equal(searchDemoAttendees(regs,profiles,'guest').length,10)
 assert.deepEqual(searchDemoAttendees(regs,profiles,'guest %'),[])
 assert.throws(()=>cleanLookup(' '),/at least two/)
})
