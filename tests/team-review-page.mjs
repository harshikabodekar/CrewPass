import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
import {RequestInputError} from '../lib/ai-request.mjs'
const code=ts.transpileModule(readFileSync(new URL('../lib/team-review-page.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const rows=Array.from({length:1205},(_,i)=>({id:'b0000000-0000-4000-8000-'+String(i).padStart(12,'0'),team:i<1001?'Stage':'Design',body:'Fixture',author_name:'QA',created_at:'2030-01-01T00:00:00.000Z'}))
function adapter(store){const out={};new Function('require','exports',code)(n=>n==='./store'?store:n==='./team-progress'?{sameTeam:(a,b)=>a.toLowerCase().trim()===b.toLowerCase().trim()}:{RequestInputError},out);return out.teamReviewPage}
test('review pages retain all 1205 records and enforce filter and actor cursor scope',async()=>{
 const run=adapter({demo:true,rows:t=>t==='team_reviews'?rows:[{team:'Stage'}]})
 let reviewCursor,seen=new Set()
 do{const p=await run({reviewCursor},'e','org','organiser','Core');assert.ok(p.reviews.length<=50);for(const r of p.reviews){assert.ok(!seen.has(r.id));seen.add(r.id)}reviewCursor=p.reviewNext??undefined}while(reviewCursor)
 assert.equal(seen.size,1205)
 assert.deepEqual((await run({teamFilter:'Design'},'e','lead','lead','Stage')).reviews,[])
 const p=await run({},'e','coord','coordinator','Design')
 assert.ok(p.reviewNext)
 await assert.rejects(run({reviewCursor:p.reviewNext},'e','lead','lead','Stage'),e=>e.status===400)
 await assert.rejects(run({reviewCursor:p.reviewNext,teamFilter:'Design'},'e','coord','coordinator','Design'),e=>e.status===400)
})

