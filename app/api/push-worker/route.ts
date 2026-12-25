import {timingSafeEqual} from 'node:crypto'
import {drainPhonePush} from '../../../lib/phone-push-service'
export const runtime='nodejs'
export const maxDuration=30

export async function POST(request:Request){
 const key=process.env.CREWPASS_PUSH_WORKER_SECRET??''
 const expected=Buffer.from('Bearer '+key), supplied=Buffer.from(request.headers.get('authorization')??'')
 if(key.length<32||expected.length!==supplied.length||!timingSafeEqual(expected,supplied))
  return Response.json({error:'Unauthorized'},{status:401})
 try{return Response.json(await drainPhonePush(),{headers:{'Cache-Control':'no-store'}})}
 catch{return Response.json({error:'Push queue temporarily unavailable'},{status:503})}
}
