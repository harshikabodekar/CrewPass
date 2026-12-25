import {RequestInputError} from './ai-request.mjs'

type AuthFailure={code?:string;name?:string;status?:number}|null|undefined
type Identity={id:string;email?:string;email_confirmed_at?:string}|null|undefined

export function verifyAccount(identity:Identity,error:AuthFailure){
 if(error?.code==='session_not_found'||error?.name==='AuthSessionMissingError')
  throw new RequestInputError(401,'session_ended','Your session ended. Sign in again.')
 if(error?.name==='AuthRetryableFetchError'||error?.status===0||error?.status===429||(typeof error?.status==='number'&&error.status>=500))
  throw new RequestInputError(503,'auth_unavailable','Sign-in verification is temporarily unavailable. Try again.')
 if(error||!identity?.id||!identity.email_confirmed_at||!identity.email)
  throw new RequestInputError(401,'auth_required','Sign in again.')
 return {user:identity.id,email:identity.email}
}

