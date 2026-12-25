import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
function compile(name,resolve){
 const code=ts.transpileModule(readFileSync(new URL('../lib/'+name,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const out={}
 new Function('require','exports',code)(resolve,out)
 return out
}
const progress=compile('team-progress.ts')
const tasks=Array.from({length:1205},(_,i)=>({team:'Stage',assignee:'c',status:i<1001?'done':'assigned'}))
const members=[{user:'c',role:'coordinator',team:'Stage',status:'approved'}]
const expected={team:'Stage',crew:1,counts:{total:1205,assigned:204,accepted:0,stuck:0,done:1001},coordinators:[{id:'c',name:'QA Coordinator',counts:{total:1205,assigned:204,accepted:0,stuck:0,done:1001}}]}
function adapter(store){
 return compile('team-progress-totals.ts',s=>s==='./store'?store:s==='./team-progress'?progress:{canonicalRole:r=>r==='volunteer'?'coordinator':r}).teamProgressReports
}
test('reproduce old REST page truncation: 1,205 tasks reported as 1,000',()=>{
 const old=progress.makeProgress(['Stage'],members,tasks.slice(0,1000))[0]
 assert.equal(old.counts.total,1000)
 assert.notEqual(old.counts.total,expected.counts.total)
})
test('hosted team progress requests exact database aggregate once and does not read tasks or per-user profiles',async()=>{
 let calls=0
 const run=adapter({demo:false,rows(){throw Error('unexpected row read')},crewProfiles(){throw Error('unexpected profile read')},admin:()=>({rpc(name,args){calls++;assert.equal(name,'team_progress_totals');assert.deepEqual(args,{p_event:'e',p_actor:'u',p_teams:['Stage']});return {data:[expected]}}})})
 assert.deepEqual(await run('e','u','organiser','Core',['Stage']),[expected])
 assert.equal(calls,1)
})
test('provider failures and missing lead scope fail safely',async()=>{
 const run=adapter({demo:false,admin:()=>({rpc:()=>({error:true})})})
 await assert.rejects(run('e','u','organiser','Core',['Stage']),/Could not load/)
 assert.deepEqual(await run('e','u','lead','',['Stage']),[])
 await assert.rejects(run('e','u','attendee','Stage',['Stage']),/Forbidden/)
})
test('local synthetic adapter retains exact counts and does one batched name lookup',async()=>{
 let calls=0
 const run=adapter({demo:true,crewMemberships:()=>members,rows:(t)=>t==='tasks'?tasks:[],crewProfiles:ids=>{calls++;assert.deepEqual(ids,['c']);return new Map([['c',{full_name:'QA Coordinator'}]])}})
 assert.deepEqual(await run('e','u','lead','Stage',['Stage']),[expected])
 assert.equal(calls,1)
})

