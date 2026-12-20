import assert from 'node:assert/strict'
import test from 'node:test'
import {boundedJson,normalizeAiInput} from '../lib/ai-request.mjs'
const is=status=>e=>e.status===status&&!e.stack.includes('Gemini API key')
function stream(parts,headers={}){
 return new Request('http://127.0.0.1/api',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:new ReadableStream({start(controller){for(const part of parts)controller.enqueue(new TextEncoder().encode(part));controller.close()}}),duplex:'half'})
}
test('AI body reader accepts valid chunked JSON without length and measures actual bytes',async()=>{
 assert.deepEqual(await boundedJson(stream(['{"a":','"🌻"}']),20),{a:'🌻'})
 await assert.rejects(boundedJson(stream(['{"a":"','🌻🌻','"}']),10),is(413))
 await assert.rejects(boundedJson(stream(['{"a":"','abcdefgh','"}'],{'content-length':'2'}),10),is(413))
 await assert.rejects(boundedJson(stream(['x'],{'content-length':'11'}),10),is(413))
})
test('reject invalid JSON and content type with typed safe errors',async()=>{
 await assert.rejects(boundedJson(stream(['{'])),is(400))
 await assert.rejects(boundedJson(stream(['[1]'])),is(400))
 await assert.rejects(boundedJson(stream(['{}'],{'Content-Type':'text/html'})),is(415))
})
test('AI input refuses empty/whitespace/over-limit and keeps bounded multilingual text',()=>{
 for(const text of ['', ' \n\t ', 'x'.repeat(2001), '月'.repeat(667),' '.repeat(2000)+'x',undefined])
  assert.throws(()=>normalizeAiInput({action:'ask',text}),is(400))
 assert.deepEqual(normalizeAiInput({action:'ask',text:'  Stage ka in-charge? 🌻 `ask()`  '}),{text:'Stage ka in-charge? 🌻 `ask()`'})
 assert.equal(normalizeAiInput({action:'plan',text:'x'.repeat(2000)}).text.length,2000)
 assert.throws(()=>normalizeAiInput({action:'theme_draft',themePrompt:'ab'}),is(400))
 assert.throws(()=>normalizeAiInput({action:'theme_draft',themePrompt:'a'.repeat(201)}),is(400))
 assert.throws(()=>normalizeAiInput({action:'nudge',id:''}),is(400))
})
test('AI audio ingress accepts bounded base64 only',()=>{
 assert.deepEqual(normalizeAiInput({action:'voice',mime:'audio/wav',audio:'AQI='}),{mime:'audio/wav',audio:'AQI='})
 assert.throws(()=>normalizeAiInput({action:'voice',mime:'text/html',audio:'AQI='}),is(400))
 assert.throws(()=>normalizeAiInput({action:'voice',mime:'audio/wav',audio:'ABC???=='}),is(400))
 assert.throws(()=>normalizeAiInput({action:'voice',mime:'audio/wav',audio:Buffer.alloc(2*1024*1024+1).toString('base64')}),is(413))
})
