import { randomUUID } from 'node:crypto'

export const REQUEST_ID_HEADER='X-Request-Id'
const unknownAction='unknown'
const unknownCode='request_failed'
const defaultSampleRate=.01
const actions=new Set([
 'health','ready','list','state','state_page','profile','create','join','register','clone_event',
 'registration_access_save','event_appearance_save','announce','event_time_save',
 'team_add','team_review_add','team_progress','team_review_page','team_extra_state','team_extra_request','team_extra_decide',
 'guest_invite_create','guest_invite_list','guest_invite_revoke','guest_invite_check','guest_invite_redeem',
 'expense_list','expense_create','expense_photo','workshop_change',
 'organizer_invite_list','organizer_invite_create','organizer_invite_accept','organizer_invite_revoke','organizer_invite_check','push_status','push_subscribe','push_unsubscribe','team_help_list','team_help_respond',
 'event_report','schedule_save','pass','scan','override','lookup','approve','assign','status','owner','message',
 'ask','plan','voice','nudge','theme_draft',
])
const codes=new Set([
 'request_failed','bad_request','unauthorized','forbidden','not_found','invalid_request',
 'invalid_json','invalid_content_type','payload_too_large','request_timeout','auth_required','access_denied','rate_limited','rate_guard_unavailable',
 'internal_error','retry_key_conflict','operation_unconfirmed',
 'invalid_state_cursor','invalid_expense_cursor','invalid_review_cursor','already_registered','registration_unconfirmed','registration_rejected','participant_access_denied','invalid_selfie','invalid_event_phone','event_input_required','session_ended','auth_unavailable','readiness_failed','state_page_forbidden','request_rejected','request_unavailable',
 'invalid_request_id','invalid_operation_input','operation_role_required','operation_task_unavailable',
 'body_too_large','unsupported_type','invalid_ai_input','invalid_audio','invalid_ai_action',
 'ai_invalid_draft','ai_provider_auth','ai_provider_limit','ai_timeout','ai_unavailable','ai_disabled',
 'ai_context_too_large','ai_invalid_audio','ai_audio_too_large','ai_invalid_theme_brief','ai_context_unavailable',
 'ai_demo_voice_unavailable','ai_invalid_operation','ai_invalid_input','ai_no_delayed_task',
 'ai_no_teams','invalid_ai_event','ai_role_required','ai_event_unavailable','ai_task_unavailable','ai_task_current',
 'AI_GUARD_UNAVAILABLE','AI_DUPLICATE','AI_RATE_LIMITED',
])
const statuses=new Set([200,201,202,204,304,400,401,403,404,405,408,409,410,413,415,422,429,500,502,503,504])

function fraction(value, fallback=defaultSampleRate){
 if((typeof value!=='number'&&typeof value!=='string')||(typeof value==='string'&&!value.trim()))return fallback
 const n=Number(value)
 return Number.isFinite(n)&&n>=0&&n<=1?n:fallback
}
function defaultSink(line,failed){
 if(failed)console.warn(line)
 else console.info(line)
}

/**
 * Every request gets a fresh server UUID. The optional dependencies make tests deterministic;
 * production callers must never pass user input as configuration.
 * @param {{now?: () => number, random?: () => number, sampleRate?: number|string,
 *   write?: (line: string, failed: boolean) => void}} [options]
 */
export function requestTrace(options={}){
 const id=randomUUID()
 const now=options.now||(()=>performance.now())
 const random=options.random||Math.random
 const sampleRate=fraction(options.sampleRate??process.env.CREWPASS_REQUEST_LOG_SAMPLE_RATE)
 const write=options.write||defaultSink
 const started=now()
 let finished=false
 return {
  id,
  /**
   * Only fixed or bounded values can enter the log; do not forward raw diagnostics.
   * @param {{status: number, action?: unknown, code?: unknown}} result
   */
  finish({status,action,code}){
   if(finished)return
   finished=true
   const safeStatus=statuses.has(status)?status:500
   const failed=safeStatus>=400
   try{
    if(!failed&&(sampleRate===0||(sampleRate<1&&random()>=sampleRate)))return
    const elapsed=now()-started
    const entry={
     event:'crewpass.request',requestId:id,status:safeStatus,
     action:typeof action==='string'&&actions.has(action)?action:unknownAction,
     elapsedMs:Number.isFinite(elapsed)?Math.round(Math.max(0,elapsed)):0,
    }
    write(JSON.stringify(failed?{
     ...entry,code:typeof code==='string'&&codes.has(code)?code:unknownCode,
    }:entry),failed)
   }catch{
    // Logging is best effort and must never change an application response.
   }
  },
 }
}
