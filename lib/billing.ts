import {randomUUID} from 'node:crypto'
import sharp from 'sharp'
import {admin,demo,insert,rows} from './store'

const bucket='expense-receipts'
const limit=850_000
const dataPrefix='data:image/jpeg;base64,'
const table='expense_entries'
type ImageKind='receipt'|'payment'
export const billingRoles=['organiser','lead','coordinator'] as const
export function expensePaise(value:unknown){
 if(typeof value!=='string'||!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim()))throw Error('Enter a valid amount in INR, with up to two decimal places.')
 const [rupees,paise='']=value.trim().split('.')
 const n=Number(rupees)*100+Number(paise.padEnd(2,'0'))
 if(n<=0)throw Error('Amount must be greater than zero.')
 return n
}
function field(value:unknown,name:string){
 if(typeof value!=='string'||!value.trim()||value.trim().length>120)throw Error('Enter '+name+' (up to 120 characters).')
 return value.trim()
}
async function image(value:unknown){
 if(value===undefined||value==='')return null
 if(typeof value!=='string'||!value.startsWith(dataPrefix)||value.length>Math.ceil(limit/3)*4+dataPrefix.length)throw Error('Choose a supported photo no larger than 850 KB after resizing.')
 const bytes=Buffer.from(value.slice(dataPrefix.length),'base64')
 if(bytes.length>limit||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw Error('Choose a valid receipt or payment image.')
 try{
  return await sharp(bytes,{limitInputPixels:6_000_000,failOn:'error'}).resize({width:1800,height:1800,fit:'inside',withoutEnlargement:true}).jpeg({quality:84}).toBuffer()
 }catch{throw Error('Could not read that image. Try another photo.')}
}
export async function billingAction(b:any,event:string,user:string,role:string){
 if(!billingRoles.some(r=>r===role))throw Error('Access denied')
 const scope=role==='organiser'?{event}:{event,submitted_by:user}
 if(b.action==='expense_list'){
  const entries=(await rows(table,scope)).sort((a,b)=>b.created_at.localeCompare(a.created_at))
  return {entries:entries.map(({id,title,team,store_name,amount_paise,created_at,receipt_path,payment_path})=>({
   id,title,team,store_name,amount_paise,created_at,hasReceipt:!!receipt_path,hasPayment:!!payment_path
  }))}
 }
 if(b.action==='expense_photo'){
  const kind:ImageKind=b.kind
  if(kind!=='receipt'&&kind!=='payment')throw Error('Invalid attachment type')
  if(typeof b.id!=='string'||!/^[a-f0-9-]{36}$/i.test(b.id))throw Error('Invalid expense ID')
  const entry=(await rows(table,{...scope,id:b.id}))[0]
  const path=entry?.[kind+'_path']
  if(!path)throw Error('Attachment not found')
  if(demo)return {url:path}
  const {data,error}=await admin().storage.from(bucket).createSignedUrl(path,60)
  if(error||!data?.signedUrl)throw Error('Could not open attachment')
  return {url:data.signedUrl}
 }
 if(b.action!=='expense_create')throw Error('Unknown billing action')
 if(b.mode!=='photo'&&b.mode!=='manual')throw Error('Choose how to add this expense.')
 const store_name=field(b.store,'the store name')
 const title=field(b.title||store_name,'a title')
 const team=field(b.team,'a team tag')
 const amount_paise=expensePaise(b.amount)
 const [receipt,payment]=b.mode==='photo'?await Promise.all([image(b.receipt),image(b.payment)]):[null,null]
 if(b.mode==='photo'&&!receipt)throw Error('Attach a bill photo, or use Manual entry.')
 const id=randomUUID(),uploaded:string[]=[]
 async function put(bytes:Buffer|null,kind:ImageKind){
  if(!bytes)return null
  if(bytes.length>limit)throw Error('This photo is too large. Try a smaller image.')
  if(demo)return dataPrefix+bytes.toString('base64')
  const path=event+'/'+id+'/'+kind+'.jpg'
  const {error}=await admin().storage.from(bucket).upload(path,bytes,{contentType:'image/jpeg',upsert:false})
  if(error)throw Error('Could not upload '+kind+' image.')
  uploaded.push(path);return path
 }
 try{
  const receipt_path=await put(receipt,'receipt'),payment_path=await put(payment,'payment')
  await insert(table,[{id,event,submitted_by:user,title,team,store_name,amount_paise,receipt_path,payment_path,created_at:new Date().toISOString()}])
 }catch(e){
  if(uploaded.length)await admin().storage.from(bucket).remove(uploaded)
  throw e
 }
 return {id}
}
