import {admin,demo} from './store'
import {RequestInputError} from './ai-request.mjs'
import {nudgePhonePush} from './phone-push-service'
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
function invalid(message:string):never{throw new RequestInputError(400,'invalid_team_help',message)}
export async function teamHelp(b:Record<string,unknown>,user:string){
 if(demo)return {items:[],demo:true}
 if(typeof b.event!=='string'||!uuid.test(b.event))invalid('Choose a valid event.')
 const params={p_event:b.event,p_actor:user}
 const db=admin()
 let outcome:string|undefined
 if(b.action==='team_help_respond'){
  if(typeof b.id!=='string'||!uuid.test(b.id)||!(b.op==='claim'||b.op==='release')||
   typeof b.requestedAt!=='string'||b.requestedAt.length>40||!Number.isFinite(Date.parse(b.requestedAt)))invalid('Refresh the help request and try again.')
  const result=await db.rpc('respond_to_team_help',{...params,p_task:b.id,p_revision:b.requestedAt,p_op:b.op})
  if(result.error)throw new RequestInputError(503,'team_help_unavailable','Could not update the help request. Try again.')
  outcome=result.data
  if(outcome==='claimed'||outcome==='released')nudgePhonePush()
 }
 if(b.task!==undefined&&(typeof b.task!=='string'||!uuid.test(b.task)))invalid('That help request is unavailable.')
 const result=await db.rpc('team_help_items',{...params,p_task:(b.action==='team_help_respond'?b.id:b.task)??null})
 if(result.error)throw new RequestInputError(503,'team_help_unavailable','Could not load team help. Try again.')
 return {items:result.data??[],outcome}
}
