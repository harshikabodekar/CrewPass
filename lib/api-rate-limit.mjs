const readActions=new Set(['list','state','state_page','team_progress','team_review_page','team_extra_state','expense_list','expense_photo','event_report','pass','lookup','guest_invite_list','guest_invite_check','organizer_invite_list','organizer_invite_check','push_status','team_help_list'])
const gateActions=new Set(['scan','override'])
const uploadActions=new Set(['register','expense_create','profile','push_subscribe','push_unsubscribe'])
const createActions=new Set(['create','clone_event','organizer_invite_create','guest_invite_create','crew_invite_link'])
export function apiQuotaCategory(action,mode=undefined){
 if(readActions.has(action))return 'read'
 if(gateActions.has(action))return 'gate'
 if(action==='expense_create'&&mode==='manual')return 'write'
 if(uploadActions.has(action))return 'upload'
 if(createActions.has(action))return 'create'
 return 'write'
}
export class ApiRateError extends Error{
 constructor(status,code,message,retryAfterSeconds){super(message);this.status=status;this.code=code;this.retryAfterSeconds=retryAfterSeconds}
}
export async function reserveApiRate(rpc,actor,action,mode=undefined){
 let result
 try{result=await rpc({p_actor:actor,p_category:apiQuotaCategory(action,mode)})}catch{}
 const d=result?.data
 if(result?.error||!d||typeof d.allowed!=='boolean'||!Number.isSafeInteger(d.retry_after_seconds)||
  (d.allowed?d.retry_after_seconds!==0:d.retry_after_seconds<1||d.retry_after_seconds>60))
  throw new ApiRateError(503,'rate_guard_unavailable','CrewPass is busy. Try again shortly.',5)
 if(!d.allowed)throw new ApiRateError(429,'rate_limited','Too many requests. Try again in a moment.',d.retry_after_seconds)
 return d
}

export const isJourneyAction=action=>['register','pass','scan','override'].includes(action)
export function journeyContext(result){
 const c=result?.context
 if(!c||!['profiles','memberships','events','registrations'].every(key=>Array.isArray(c[key])&&c[key].length<=1&&c[key].every(row=>row&&typeof row==='object'&&!Array.isArray(row))))
  throw new ApiRateError(503,'rate_guard_unavailable','CrewPass is busy. Try again shortly.',5)
 return c
}