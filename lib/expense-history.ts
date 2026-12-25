import {admin,demo,rows} from './store'
import {RequestInputError} from './ai-request.mjs'
const size=50
const invalid=()=>new RequestInputError(400,'invalid_expense_cursor','This expense page is out of date. Refresh and try again.')
function parseCursor(raw:unknown,event:string,user:string,team:string|null){
 if(raw===undefined||raw===null)return null
 if(typeof raw!=='string'||raw.length>1024||!/^[A-Za-z0-9_-]+$/.test(raw))throw invalid()
 try{
  const bytes=Buffer.from(raw,'base64url')
  if(bytes.toString('base64url')!==raw)throw invalid()
  const v=JSON.parse(bytes.toString('utf8'))
  if(!Array.isArray(v)||v.length!==6||v[0]!==1||v[1]!==event||v[2]!==user||v[3]!==team||typeof v[4]!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(v[4])||!Number.isFinite(Date.parse(v[4]))||typeof v[5]!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v[5]))throw invalid()
  return {at:v[4],id:v[5]}
 }catch{throw invalid()}
}
function cursor(event:string,user:string,team:string|null,row:{created_at:string,id:string}){
 return Buffer.from(JSON.stringify([1,event,user,team,row.created_at,row.id])).toString('base64url')
}
const cmp=(a:Record<string,any>,b:Record<string,any>)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id)
export async function expenseHistory(b:any,event:string,user:string,role:string){
 if(!['organiser','lead','coordinator'].includes(role))throw new RequestInputError(403,'access_denied','Access denied')
 if(b.team!==undefined&&(typeof b.team!=='string'||b.team.length>120))throw invalid()
 const team=b.team||null,after=parseCursor(b.cursor,event,user,team)
 let data
 if(demo){
  const all=await rows('expense_entries',role==='organiser'?{event}:{event,submitted_by:user})
  const filtered=all.filter(e=>!team||e.team===team)
  const entries=filtered.sort(cmp).filter(e=>!after||cmp(e,{id:after.id,created_at:after.at})>0).slice(0,size+1).map(({id,title,team,store_name,amount_paise,created_at,receipt_path,payment_path})=>({id,title,team,store_name,amount_paise,created_at,hasReceipt:!!receipt_path,hasPayment:!!payment_path}))
  data={entries,totalCount:filtered.length,totalPaise:filtered.reduce((n,r)=>n+r.amount_paise,0),teams:[...new Set(all.map(r=>r.team))].sort().slice(0,100)}
 }else{
  const result=await admin().rpc('expense_history_page',{p_event:event,p_actor:user,p_team:team,p_before:after?.at??null,p_before_id:after?.id??null})
  if(result.error||!result.data||!Array.isArray(result.data.entries)||!Array.isArray(result.data.teams)||!Number.isSafeInteger(result.data.totalCount)||!Number.isSafeInteger(result.data.totalPaise))throw Error('Could not load expense history')
  data=result.data
 }
 const entries=data.entries.slice(0,size)
 return {...data,entries,next:data.entries.length>size?cursor(event,user,team,entries[entries.length-1]):null}
}

