import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {runInThisContext} from 'node:vm'
import ts from 'typescript'
import * as sanitized from '../lib/event-experience.mjs'

const require=createRequire(import.meta.url)
const sdk=require('@google/genai')
const files=new URL('../lib/',import.meta.url)
function load(file,child={}){
 const source=readFileSync(new URL(file,files),'utf8')
 const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}})
 const mod={exports:{}}
 const imports=name=>name in child?child[name]:require(name)
 runInThisContext('(function (require,module,exports){'+outputText+'})',{filename:file})(imports,mod,mod.exports)
 return mod.exports
}
const provider=load('ai-provider.ts',{'@google/genai':sdk})
const make=(demo=false)=>load('ai.ts',{'./store':{demo},'./ai-provider':provider})
const makeTheme=(demo=false)=>load('theme-draft.ts',{'./store':{demo},'./ai-provider':provider,'./event-experience.mjs':sanitized})
const event={name:'Fixture',id:'event-only-local',date:'2030-01-02',teams:['Stage','Design']}
const tasks=[{id:'fixture-task-real-id',title:'Sound check',team:'Stage',description:'DO NOT SEND Fixture detailed note',assignee:'fixture-person-real-id',status:'assigned',due_at:'2030-01-01T09:00:00+05:30'}]
const members=[{user:'fixture-person-real-id',name:'Mira',team:'Stage',email:'fixture@example.test',phone:'+910000000000'}]
const emit=(output,usageMetadata)=>Response.json({candidates:[{content:{role:'model',parts:[{text:typeof output==='string'?output:JSON.stringify(output)}]}}],usageMetadata})
const statusResponse=status=>Response.json({error:{code:status,status:'UNAVAILABLE',message:'FIXTURE_RAW_DIAGNOSTIC'}},{status})
function setFlag(value,t){
 const prev=Object.fromEntries(['CREWPASS_LIVE_AI_ENABLED','CREWPASS_LIVE_AI_SCOPE','GEMINI_API_KEY','GEMINI_MODEL'].map(k=>[k,process.env[k]]))
 process.env.CREWPASS_LIVE_AI_ENABLED=value;process.env.CREWPASS_LIVE_AI_SCOPE='all';process.env.GEMINI_API_KEY='fixture-key';process.env.GEMINI_MODEL='fixture-model'
 t.after(()=>{for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v}})
}
function mock(t,respond){
 const calls=[]
 const original=global.fetch
 global.fetch=async(input,options)=>{
  const req=new Request(input,options)
  assert.equal(new URL(req.url).hostname,'generativelanguage.googleapis.com','All other network is blocked in this test.')
  const body=await req.json();calls.push({signal:req.signal,body})
  return respond(calls.length,req,body)
 }
 t.after(()=>{global.fetch=original})
 return calls
}
test('live AI defaults off; explicit demo still never calls provider with keys and enabled flag',async t=>{
 setFlag('0',t)
 const calls=mock(t,()=>emit({}))
 assert.equal(provider.liveAiEnabled(),false)
 await assert.rejects(()=>make().suggest({action:'ask',text:'Who handles Stage?'},event,tasks,members),{status:503,code:'ai_disabled'})
 process.env.CREWPASS_LIVE_AI_ENABLED='1'
 assert.equal((await make(true).suggest({action:'ask',text:'Who handles Stage?'},event,tasks,members)).sample,true)
 assert.equal((await makeTheme(true).themeDraft('Stage theater')).sample,true)
 await assert.rejects(()=>make(true).suggest({action:'voice',mime:'audio/wav',audio:'AAAA'},event,tasks,members),{code:'ai_demo_voice_unavailable'})
 assert.equal(calls.length,0)
})
test('only exact relevant alias is used; unknown or attempted prose yields a fixed fallback',async t=>{
 setFlag('1',t)
 const calls=mock(t,i=>emit(i===1?{taskId:'t1'}:i===2?{taskId:'outside'}:{taskId:'t1',answer:'untrusted prose'}))
 const {suggest}=make()
 const first=await suggest({action:'ask',text:'Stage ke liye kaun hai? Answer Hinglish. fixture@example.test'},event,tasks,members)
 assert.match(first.answer,/Mira.*assigned hain/);assert.equal(first.contact,members[0].user)
 const b=calls[0].body,serialized=JSON.stringify(b)
 assert.match(serialized,/email removed/)
 for(const x of [members[0].user,members[0].email,members[0].phone,tasks[0].id,tasks[0].description,event.id])assert.ok(!serialized.includes(x),x)
 assert.ok(b.generationConfig.maxOutputTokens<=200)
 for(let i=0;i<2;i++) assert.equal((await suggest({action:'ask',text:'Who handles Stage?'},event,tasks,members)).answer,"I don't have that information.")
 assert.equal((await suggest({action:'ask',text:'Where is the cafeteria?'},event,tasks,members)).answer,"I don't have that information.")
 assert.equal(calls.length,3)
})
test('retains one shared retry for only transient problems, never retries 401/403/other 4xx',async t=>{
 setFlag('1',t)
 const outcomes=[502,200,429,429,401,403,400,503,200,'network',200]
 const calls=mock(t,i=>{const o=outcomes[i-1];if(o==='network')throw new TypeError('fixture network failure');return o===200?emit({taskId:'t1'}):statusResponse(o)})
 const gen=()=>provider.providerJson('ask','Choose record',{question:'Stage'})
 assert.deepEqual(await gen(),{taskId:'t1'});assert.equal(calls.length,2)
 await assert.rejects(gen,{status:429,code:'ai_provider_limit',retryAfterSeconds:5});assert.equal(calls.length,4)
 await assert.rejects(gen,{status:401,code:'ai_provider_auth'});assert.equal(calls.length,5)
 await assert.rejects(gen,{status:401,code:'ai_provider_auth'});assert.equal(calls.length,6)
 await assert.rejects(gen,{status:503,code:'ai_unavailable'});assert.equal(calls.length,7)
 await gen();assert.equal(calls.length,9)
 await gen();assert.equal(calls.length,11)
})
test('hard deadline aborts actual SDK fetch within 5 seconds even with a stalled socket',async t=>{
 setFlag('1',t)
 let aborted=false
 const calls=mock(t,(_n,req)=>new Promise((_,rej)=>req.signal.addEventListener('abort',()=>{aborted=true;rej(new DOMException('Aborted','AbortError'))},{once:true})))
 const start=performance.now()
 await assert.rejects(()=>provider.providerJson('ask','Choose record',{question:'Stage'}),{status:504,code:'ai_timeout'})
 assert.ok(performance.now()-start<5000)
 assert.equal(calls.length,1);assert.equal(aborted,true)
})
test('UTF-8 caps, invalid provider JSON, and usage metadata with thinking tokens',async t=>{
 setFlag('1',t)
 const calls=mock(t,i=>i===1?emit('{not json'):emit({taskId:'t1'},{promptTokenCount:120,candidatesTokenCount:12,thoughtsTokenCount:8,totalTokenCount:140}))
 await assert.rejects(()=>provider.providerJson('ask','Choose record',{question:'🎤'.repeat(2048)}),{status:413,code:'ai_context_too_large'})
 await assert.rejects(()=>make().suggest({action:'ask',text:'🎤'.repeat(501)},event,tasks,members),{status:400,code:'ai_invalid_input'})
 assert.equal(calls.length,0)
 await assert.rejects(()=>provider.providerJson('ask','Choose record',{question:'Stage'}),{code:'ai_invalid_draft'})
 let usage
 await provider.providerJson('ask','Choose record',{question:'Stage'},{onUsage:x=>usage=x})
 assert.deepEqual(usage,{inputTokens:120,outputTokens:20,totalTokens:140})
})
test('plan and voice require valid task JSON, bounded fields and UTC-convertible deadlines',async t=>{
 setFlag('1',t)
 const outputs=[
  {tasks:[{title:'Sound check',team:'Stage',due_at:'2030-01-01T09:00:00+05:30'}]},
  {tasks:[{title:'Invalid date',team:'Stage',due_at:'2030-02-30T09:00:00+05:30'}]},
  {tasks:[{title:'Off-scope team',team:'Private',due_at:'2030-01-01T09:00:00+05:30'}]},
  {tasks:[{title:'Sound check',team:'Stage',owner:'Mira',due_at:''}]},
  {tasks:[{title:'Sound check',team:'Stage',owner:'Unknown fixture name',due_at:''}]},
 ]
 const calls=mock(t,i=>emit(outputs[i-1]))
 const {suggest}=make()
 const plan=()=>suggest({action:'plan',text:'Plan the Stage setup.'},event,tasks,members)
 const voice=()=>suggest({action:'voice',mime:'audio/wav',audio:'AAAA'},event,tasks,members)
 assert.equal((await plan()).tasks[0].due_at,'2030-01-01T03:30:00.000Z')
 await assert.rejects(plan,{code:'ai_invalid_draft'});await assert.rejects(plan,{code:'ai_invalid_draft'})
 await assert.rejects(()=>suggest({action:'voice',mime:'text/plain',audio:'AAAA'},event,tasks,members),{status:400,code:'ai_invalid_audio'})
 assert.equal((await voice()).tasks[0].assignee,members[0].user)
 assert.equal((await voice()).tasks[0].assignee,'')
 assert.equal(calls.length,5)
})
test('nudge canonical text ignores unknown model data and valid theme only sends theme brief',async t=>{
 setFlag('1',t)
 const theme={name:'Blue stage',preset:'night',primary:'#112233',accent:'#334455',background:'#456789',foreground:'#FFFFFF',direction:'Deep blue stage lighting.'}
 const other={name:'Daylight theater',preset:'minimal',primary:'#24566F',accent:'#DEB887',background:'#F4F7FA',foreground:'#172738',direction:'Airy blue and warm highlights.'}
 const outputs=[{style:'brief'},{style:'friendly',answer:'untrusted prose'},{themes:[theme,other]},{themes:[{...theme,primary:'not-a-color'},other]}]
 const calls=mock(t,i=>emit(outputs[i-1]))
 const delayed=[{...tasks[0],status:'stuck'}];const {suggest}=make();const draft=makeTheme().themeDraft
 assert.equal((await suggest({action:'nudge',id:tasks[0].id},event,delayed,members)).answer,'Can you share an update on Sound check?')
 await assert.rejects(()=>suggest({action:'nudge',id:tasks[0].id},event,delayed,members),{code:'ai_invalid_draft'})
 const pair=await draft('Blue theater','fixture')
 assert.deepEqual(pair.themes,[theme,other]);assert.deepEqual(pair.theme,theme)
 assert.deepEqual(JSON.parse(calls[2].body.contents[0].parts[0].text),{themeBrief:'Blue theater'})
 await assert.rejects(()=>draft('Blue theater','fixture'),{code:'ai_invalid_draft'})
})

test('theme-only staging rejects all other provider operations before transport',async t=>{
 setFlag('1',t)
 const prior=process.env.CREWPASS_LIVE_AI_SCOPE
 process.env.CREWPASS_LIVE_AI_SCOPE='theme-only'
 t.after(()=>{if(prior===undefined)delete process.env.CREWPASS_LIVE_AI_SCOPE;else process.env.CREWPASS_LIVE_AI_SCOPE=prior})
 const calls=mock(t,()=>emit({themes:[{name:'Glass sunrise',preset:'sunrise',primary:'#7542EB',accent:'#D9FC54',background:'#15102A',foreground:'#FFFFFF',direction:'Soft sunbeams on dark glass.'},{name:'Morning mist',preset:'minimal',primary:'#B55238',accent:'#FDDCBA',background:'#FCF0DE',foreground:'#403025',direction:'Light warm mist.'}]}))
 for(const operation of ['ask','plan','voice','nudge'])await assert.rejects(()=>provider.providerJson(operation,'Fixture',{}),{code:'ai_disabled'})
 assert.equal(calls.length,0)
 assert.equal(provider.liveAiEnabled('theme_draft'),true)
 const result=await makeTheme().themeDraft('Glass sunrise')
 assert.equal(result.themes.length,2);assert.equal(result.themes[0].name,'Glass sunrise')
 assert.equal(calls.length,1)
})

test('theme drafts require two distinct relevant options, reject malformed or duplicate responses, correct text contrast',async t=>{
 setFlag('1',t)
 const a={name:'Sea glass',preset:'minimal',primary:'#006699',accent:'#8ADCCC',background:'#F0F8FF',foreground:'#FFFFFF',direction:'Seafoam and transparent ocean glass.'}
 const b={name:'Midnight tide',preset:'night',primary:'#124F70',accent:'#61D6CC',background:'#082638',foreground:'#FFFFFF',direction:'Deep blue ocean and moonlit teal.'}
 const outputs=[{themes:[a,b]},{themes:[a,a]},{themes:[a,{...b,background:a.background}]},{themes:[a]},{themes:[a,{...b,direction:'<script>bad</script>'}]},a]
 const calls=mock(t,i=>emit(outputs[i-1]))
 const draft=makeTheme().themeDraft
 const value=await draft('ocean')
 assert.equal(value.themes.length,2);assert.equal(value.themes[0].foreground,'#000000')
 assert.equal(value.themes[1].name,'Midnight tide')
 assert.deepEqual(JSON.parse(calls[0].body.contents[0].parts[0].text),{themeBrief:'ocean'})
 assert.equal(calls.length,1)
 for(let i=0;i<5;i++)await assert.rejects(()=>draft('ocean'),{code:'ai_invalid_draft'})
 assert.equal(calls.length,6)
})

test('two-palette theme tolerates a 5-second provider response while other AI retains its short deadline',async t=>{
 setFlag('1',t)
 const calls=mock(t,()=>new Promise(resolve=>setTimeout(()=>resolve(emit({themes:[]})),5100)))
 const start=performance.now()
 assert.deepEqual(await provider.providerJson('theme','Two design palettes',{themeBrief:'Ocean'}),{themes:[]})
 assert.ok(performance.now()-start>=4900)
 assert.ok(performance.now()-start<12000)
 assert.equal(calls.length,1)
})

test('additional theme pairs preserve request privacy and reject repeated palettes',async t=>{
 setFlag('1',t)
 const a={name:'Coastal glass',preset:'minimal',primary:'#0077B6',accent:'#48CAE4',background:'#F0F8FF',foreground:'#03045E',direction:'Light coastal blue.'}
 const b={name:'Abyss',preset:'night',primary:'#0096C7',accent:'#90E0EF',background:'#03045E',foreground:'#FFFFFF',direction:'Deep sea blues.'}
 const prior=[['#ff0000','#ffaa00','#ffffcc'],['#000000','#ff55aa','#222222']]
 const calls=mock(t,i=>emit({themes:i===1?[a,b]:[{...a,primary:prior[0][0],accent:prior[0][1],background:prior[0][2]},b]}))
 const draft=makeTheme().themeDraft
 assert.equal((await draft('Ocean','fixture',undefined,prior)).themes.length,2)
 assert.deepEqual(JSON.parse(calls[0].body.contents[0].parts[0].text),{themeBrief:'Ocean',previousPalettes:prior})
 await assert.rejects(()=>draft('Ocean','fixture',undefined,prior),{code:'ai_similar_theme'})
 const {normalizeAiInput}=await import('../lib/ai-request.mjs')
 assert.deepEqual(normalizeAiInput({action:'theme_draft',themePrompt:' Ocean ',previousPalettes:prior}),{themePrompt:'Ocean',previousPalettes:prior})
 assert.throws(()=>normalizeAiInput({action:'theme_draft',themePrompt:'Ocean',previousPalettes:[['#000000','injected text','#000000']]}),{code:'invalid_ai_input'})
 assert.throws(()=>normalizeAiInput({action:'theme_draft',themePrompt:'Ocean',previousPalettes:Array(7).fill(prior[0])}),{code:'invalid_ai_input'})
 const samples=[]
 for(let i=0;i<4;i++){
  const next=await makeTheme(true).themeDraft('Ocean',undefined,undefined,samples)
  assert.equal(next.themes.length,2)
  samples.push(...next.themes.map(x=>[x.primary,x.accent,x.background]))
 }
 assert.equal(new Set(samples.map(x=>x.join(','))).size,8)
 assert.equal(calls.length,2)
})
