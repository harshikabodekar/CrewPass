import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {RequestInputError} from '../lib/ai-request.mjs'
const code=ts.transpileModule(readFileSync(new URL('../lib/expense-history.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const records=Array.from({length:1205},(_,i)=>({id:'a0000000-0000-4000-8000-'+String(i).padStart(12,'0'),title:'Bill',team:i<1001?'Stage':'Design',store_name:'Shop',amount_paise:125,created_at:'2030-01-01T00:00:00.000Z',receipt_path:'private',submitted_by:i<1001?'lead':'coord'}))
function adapter(store){const out={};new Function('require','exports',code)(n=>n==='./store'?store:{RequestInputError},out);return out.expenseHistory}
test('all 1205 expenses traverse bounded pages and exact totals; attachment paths never returned',async()=>{
 const run=adapter({demo:true,rows:(_t,scope)=>records.filter(r=>!scope.submitted_by||r.submitted_by===scope.submitted_by)})
 let cursor,seen=new Set()
 do{
  const x=await run({cursor},'e','org','organiser');assert.equal(x.totalCount,1205);assert.equal(x.totalPaise,150625);assert.ok(x.entries.length<=50)
  for(const r of x.entries){assert.ok(!seen.has(r.id));seen.add(r.id);assert.equal(r.hasReceipt,true);assert.equal(r.receipt_path,undefined)}
  cursor=x.next
 }while(cursor)
 assert.equal(seen.size,1205)
 const lead=await run({},'e','lead','lead');assert.equal(lead.totalCount,1001);assert.equal(lead.totalPaise,125125);assert.deepEqual(lead.teams,['Stage'])
 await assert.rejects(run({cursor:lead.next},'e','coord','coordinator'),e=>e.status===400)
 await assert.rejects(run({cursor:lead.next,team:'Design'},'e','lead','lead'),e=>e.status===400)
 await assert.rejects(run({},'e','attendee','attendee'),e=>e.status===403)
})
test('hosted adapter uses one scoped aggregate/page RPC',async()=>{
 let calls=0
 const run=adapter({demo:false,admin:()=>({rpc(name,args){calls++;assert.equal(name,'expense_history_page');assert.deepEqual(args,{p_event:'e',p_actor:'org',p_team:null,p_before:null,p_before_id:null});return {data:{entries:records.slice(0,51),totalCount:1205,totalPaise:150625,teams:['Design','Stage']}}}})})
 const x=await run({},'e','org','organiser');assert.equal(x.entries.length,50);assert.ok(x.next);assert.equal(calls,1)
})

