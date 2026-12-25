import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {RequestInputError} from '../lib/ai-request.mjs'
function load(file,resolve=()=>null){const src=ts.transpileModule(readFileSync(new URL('../lib/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const out={};new Function('require','exports',src)(resolve,out);return out}
const {verifyAccount}=load('server-auth.ts',()=>({RequestInputError}))
const {readiness}=load('readiness.ts')
test('verified identity required; invalid token is 401, expired session is distinct, provider outage 503',()=>{
 assert.deepEqual(verifyAccount({id:'a',email:'qa@example.test',email_confirmed_at:'now'},null),{user:'a',email:'qa@example.test'})
 for(const [identity,error,status,code] of [[null,{status:401},401,'auth_required'],[null,{code:'session_not_found'},401,'session_ended'],[null,{status:503},503,'auth_unavailable'],[{id:'a',email:'qa@example.test'},null,401,'auth_required']]){
  assert.throws(()=>verifyAccount(identity,error),e=>e.status===status&&e.code===code)
 }
})
test('dependency readiness fails closed on errors or timeout, without waiting indefinitely',async()=>{
 assert.equal(await readiness([async()=>true,async()=>true],100),true)
 assert.equal(await readiness([async()=>{throw Error('private detail')}],100),false)
 const start=Date.now();assert.equal(await readiness([()=>new Promise(()=>{})],25),false);assert.ok(Date.now()-start<500)
})

