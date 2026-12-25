import {admin,demo,rows} from './store'
import {sameTeam} from './team-progress'
import {RequestInputError} from './ai-request.mjs'
const size=50
const invalid=()=>new RequestInputError(400,'invalid_review_cursor','This review page is out of date. Refresh and try again.')
type Cursor={at:string,id:string}
function parse(raw:unknown,event:string,user:string,team:string|null):Cursor|null{
 if(raw===undefined||raw===null)return null
 if(typeof raw!=='string'||raw.length>768||!/^[A-Za-z0-9_-]+$/.test(raw))throw invalid()
 try{
  const bytes=Buffer.from(raw,'base64url')
  if(bytes.toString('base64url')!==raw)throw invalid()
  const v=JSON.parse(bytes.toString('utf8'))
  if(!Array.isArray(v)||v.length!==6||v[0]!==1||v[1]!==event||v[2]!==user||v[3]!==team||typeof v[4]!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(v[4])||!Number.isFinite(Date.parse(v[4]))||typeof v[5]!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v[5]))throw invalid()
  return {at:v[4],id:v[5]}
 }catch{throw invalid()}
}
const cmp=(a:Record<string,any>,b:Record<string,any>)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id)
export async function teamReviewPage(b:any,event:string,user:string,role:string,ownTeam:string){
 if(!['organiser','lead','coordinator'].includes(role))throw new RequestInputError(403,'access_denied','Access denied')
 if(b.teamFilter!==undefined&&(typeof b.teamFilter!=='string'||b.teamFilter.length>60))throw invalid()
 const team=b.teamFilter||null,after=parse(b.reviewCursor,event,user,team)
 let data
 if(demo){
  const extras=role==='coordinator'?await rows('coordinator_team_requests',{event,user,status:'approved'}):[]
  const scope=[ownTeam,...extras.map(x=>x.team)]
  data=(await rows('team_reviews',{event})).filter(r=>(role==='organiser'||scope.some(t=>sameTeam(t,r.team)))&&(!team||sameTeam(team,r.team))&&(!after||cmp(r,{id:after.id,created_at:after.at})>0))
   .sort(cmp).slice(0,size+1).map(({id,team,body,author_name,created_at})=>({id,team,body,author_name,created_at}))
 }else{
  const result=await admin().rpc('team_review_page',{p_event:event,p_actor:user,p_team:team,p_before:after?.at??null,p_before_id:after?.id??null})
  if(result.error||!Array.isArray(result.data))throw Error('Could not load team reviews')
  data=result.data
 }
 const reviews=data.slice(0,size),last=reviews.at(-1)
 return {reviews,reviewNext:data.length>size&&last?Buffer.from(JSON.stringify([1,event,user,team,last.created_at,last.id])).toString('base64url'):null}
}

