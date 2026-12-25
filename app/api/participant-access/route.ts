import {rows} from '../../../lib/store'
import {participantLoginPolicy} from '../../../lib/registration-access.mjs'
import {REQUEST_ID_HEADER,requestTrace} from '../../../lib/request-observability.mjs'
export const dynamic='force-dynamic'
export const runtime='nodejs'

export async function GET(request:Request){
 const trace=requestTrace()
 const reply=(data:unknown,status:number)=>{
  trace.finish({action:'participant_access_hint',status})
  return Response.json(data,{status,headers:{'Cache-Control':'no-store',[REQUEST_ID_HEADER]:trace.id}})
 }
 const event=new URL(request.url).searchParams.get('event')||''
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(event))return reply({error:'Event invitation unavailable.'},404)
 try{
  const row=(await rows('events',{id:event}))[0]
  if(!row)return reply({error:'Event invitation unavailable.'},404)
  // Do not return event metadata, member details, pricing or any privileged fields.
  return reply(participantLoginPolicy(row),200)
 }catch{return reply({error:'Could not check event email requirements. Try again.'},503)}
}