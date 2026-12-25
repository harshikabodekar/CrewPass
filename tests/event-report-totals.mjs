import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const code=ts.transpileModule(readFileSync(new URL('../lib/event-report-totals.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const row={team:'Stage',tasks:1205,done:1001,expenseCount:1205,expensePaise:150625}
function harness(store){
 const mod={}
 const resolve=name=>name==='./store'?store:name==='./team-progress'?{sameTeam:(a,b)=>a.trim().toLowerCase()===b.trim().toLowerCase()}:null
 new Function('require','exports',code)(resolve,mod)
 return mod.reportTeamTotals
}
test('hosted report requests a scoped aggregate RPC once, never page-limited row reads',async()=>{
 let calls=0;const totals=harness({demo:false,rows(){throw Error('unexpected broad read')},admin:()=>({rpc(name,args){calls++;assert.equal(name,'event_report_team_totals');assert.deepEqual(args,{p_event:'e',p_actor:'u',p_teams:['Stage']});return {data:[row]}}})})
 assert.deepEqual(await totals('e','u',['Stage']),[row]);assert.equal(calls,1)
})
test('hosted report rejects provider error or malformed totals instead of returning partial counts',async()=>{
 for(const answer of [{error:true},{data:[]},{data:[{...row,done:2000}]}]){
  const totals=harness({demo:false,admin:()=>({rpc:()=>answer})})
  await assert.rejects(totals('e','u',['Stage']),/Could not load event report totals/)
 }
})
test('synthetic report retains all 1205 matching task/expense rows and exact INR paise',async()=>{
 const tasks=Array.from({length:1205},(_,i)=>({team:'Stage',status:i<1001?'done':'assigned'}))
 const expenses=Array.from({length:1205},()=>({team:' stage ',amount_paise:125}))
 const totals=harness({demo:true,rows:(table,scope)=>{assert.deepEqual(scope,{event:'e'});return table==='tasks'?tasks:expenses}})
 assert.deepEqual(await totals('e','u',['Stage']),[row])
})
