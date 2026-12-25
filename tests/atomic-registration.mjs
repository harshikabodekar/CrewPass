import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {RequestInputError} from '../lib/ai-request.mjs'
const code=ts.transpileModule(readFileSync(new URL('../lib/register-attendee.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const input={event:'event',user:'user',path:'event/unique.jpg',method:'any',days:null}
function setup(rpc,read){
 const removed=[]
 const store={demo:false,rows:read,admin:()=>({rpc,storage:{from:name=>{assert.equal(name,'selfies');return {remove:files=>{removed.push(...files)}}}}})}
 const out={}
 new Function('require','exports',code)(n=>n==='./store'?store:{RequestInputError},out)
 return {run:()=>out.registerAttendee(input),removed}
}
test('registration uses one transaction RPC with selected admission days',async()=>{
 const {run,removed}=setup((name,args)=>{assert.equal(name,'register_attendee');assert.deepEqual(args,{p_event:'event',p_user:'user',p_photo:'event/unique.jpg',p_days:null});return {data:'id'}},()=>{throw Error('unnecessary read')})
 await run();assert.deepEqual(removed,[])
})
test('lost RPC response after commit keeps the exact registered selfie',async()=>{
 const {run,removed}=setup(()=>{throw Error('timeout')},()=>[{selfie_path:input.path}])
 await run();assert.deepEqual(removed,[])
})
test('indeterminate database result retains upload and returns a recheck message',async()=>{
 const {run,removed}=setup(()=>{throw Error('timeout')},()=>{throw Error('db down')})
 await assert.rejects(run(),e=>e.status===503&&e.code==='registration_unconfirmed')
 assert.deepEqual(removed,[])
})
test('definite rollback or a different winning registration safely cleans only attempted upload',async()=>{
 for(const [error,rows,status] of [[{code:'P0001'},[],400],[{code:'23505'},[{selfie_path:'different'}],409]]){
  const {run,removed}=setup(()=>({error}),()=>rows)
  await assert.rejects(run(),e=>e.status===status)
  assert.deepEqual(removed,[input.path])
 }
})


// The guest path must use the same reconciliation (not unconditional photo removal).
test('guest invite lost response after commit keeps the photo and no second redemption',async()=>{
 const guestCode=ts.transpileModule(readFileSync(new URL('../lib/guest-invites.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 let calls=0;const removed=[]
 const store={demo:false,rows:()=>[{selfie_path:input.path}],admin:()=>({rpc(name,args){calls++;assert.equal(name,'redeem_guest_invite');assert.equal(args.photo_path,input.path);throw Error('timeout')},storage:{from:()=>({remove:files=>removed.push(...files)})}})}
 const reg={};new Function('require','exports',code)(n=>n==='./store'?store:{RequestInputError},reg)
 const guest={};new Function('require','exports',guestCode)(n=>n==='./store'?store:n==='./register-attendee'?reg:{guestTokenHash:()=> 'test-hash'},guest)
 await guest.redeemGuestInvite('test',input.event,input.user,input.method,input.path)
 assert.equal(calls,1);assert.deepEqual(removed,[])
})

