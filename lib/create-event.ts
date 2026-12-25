import {admin,demo,createDemoEvent,RetryConflict} from './store'
import {createHash} from 'node:crypto'
import {RequestInputError} from './ai-request.mjs'
type Row=Record<string,unknown>
export async function createOwnedEvent(actor:string,requestId:string,profile:Row,event:Row){
 const fingerprint=createHash('sha256').update(JSON.stringify({profile,event})).digest('hex')
 if(demo)return createDemoEvent(actor,requestId,fingerprint,profile,event)
 const {data,error}=await admin().rpc('create_event_with_owner',{p_actor:actor,p_request:requestId,p_fingerprint:fingerprint,p_profile:profile,p_event:event})
 if(data?.status==='conflict')throw new RetryConflict()
 if(error||data?.status!=='ok'||typeof data.id!=='string')throw new RequestInputError(503,'operation_unconfirmed','Could not confirm event creation. Recheck or retry this same request.')
 return data.id
}

