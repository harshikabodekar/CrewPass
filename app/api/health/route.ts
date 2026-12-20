import {REQUEST_ID_HEADER,requestTrace} from '../../../lib/request-observability.mjs'

export const runtime='nodejs'
export const dynamic='force-dynamic'

// Liveness only: no dependency checks, secret fields or cache.
export function GET(){
 const trace=requestTrace()
 const response=Response.json({ok:true},{headers:{'Cache-Control':'no-store',[REQUEST_ID_HEADER]:trace.id}})
 trace.finish({status:response.status,action:'health'})
 return response
}
