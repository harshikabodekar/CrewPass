export const JSON_BODY_LIMIT=4_100_000
export const AI_TEXT_LIMIT=2_000
const audioLimit=1_400_000
const actions=new Set(['ask','plan','voice','nudge','theme_draft'])
export const isAiAction=action=>actions.has(action)
export class RequestInputError extends Error{
 constructor(status,code,message){super(message);this.status=status;this.code=code}
}
const tooLarge=()=>new RequestInputError(413,'body_too_large','File too large')
const badJson=()=>new RequestInputError(400,'invalid_json','Send a valid JSON request.')
export async function boundedJson(req,limit=JSON_BODY_LIMIT){
 if(!/^application\/json(?:\s*;|\s*$)/i.test(req.headers.get('content-type')||''))
  throw new RequestInputError(415,'unsupported_type','Send a JSON request.')
 const announced=req.headers.get('content-length')
 if(announced&&/^\d+$/.test(announced)&&Number(announced)>limit)throw tooLarge()
 if(!req.body)throw badJson()
 const reader=req.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true}),parts=[]
 let size=0
 try{
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>limit){void reader.cancel().catch(()=>{});throw tooLarge()}
   parts.push(decoder.decode(value,{stream:true}))
  }
  parts.push(decoder.decode())
 }catch(error){if(error instanceof RequestInputError)throw error;void reader.cancel().catch(()=>{});throw badJson()}
 finally{reader.releaseLock()}
 try{
  const body=JSON.parse(parts.join(''))
  if(!body||Array.isArray(body)||typeof body!=='object')throw badJson()
  return body
 }catch{throw badJson()}
}
function text(value,min,max,message){
 if(typeof value!=='string'||value.length>max||value.trim().length<min)
  throw new RequestInputError(400,'invalid_ai_input',message)
 return value.trim()
}
export function normalizeAiInput(body){
 switch(body.action){
  case 'ask':
  case 'plan':{
   const message='Enter a message of up to 2 KB (2,000 English characters).';
   const normalized=text(body.text,1,AI_TEXT_LIMIT,message)
   if(Buffer.byteLength(normalized,'utf8')>AI_TEXT_LIMIT)throw new RequestInputError(400,'invalid_ai_input',message)
   return {text:normalized}
  }
  case 'theme_draft':{
   const themePrompt=text(body.themePrompt,3,200,'Describe the theme in 3-200 characters.')
   const previous=body.previousPalettes
   if(previous===undefined)return {themePrompt}
   if(!Array.isArray(previous)||previous.length>6||previous.some(p=>!Array.isArray(p)||p.length!==3||p.some(c=>typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c))))
    throw new RequestInputError(400,'invalid_ai_input','Invalid previous theme colors.')
   return {themePrompt,previousPalettes:previous.map(p=>p.map(c=>c.toLowerCase()))}
  }
  case 'nudge':return {id:text(body.id,1,120,'Choose a task for the follow-up.')}
  case 'voice':{
   const {mime,audio}=body
   if(typeof mime!=='string'||!/^audio\/(webm|mp4|ogg|wav)$/.test(mime)||typeof audio!=='string'||!audio.length)
    throw new RequestInputError(400,'invalid_audio','Record a short audio clip first.')
   if(audio.length>4*Math.ceil(audioLimit/3))throw tooLarge()
   if(audio.length%4||!/^([A-Za-z0-9+/]+={0,2})$/.test(audio))
    throw new RequestInputError(400,'invalid_audio','Could not read the audio recording.')
   const padding=audio.endsWith('==')?2:audio.endsWith('=')?1:0
   if(audio.length*3/4-padding>audioLimit)throw tooLarge()
   return {mime,audio}
  }
  default:throw new RequestInputError(400,'invalid_ai_action','Choose a supported AI action.')
 }
}
