import {admin,demo} from '../../../lib/store'
import {readiness} from '../../../lib/readiness'
import {REQUEST_ID_HEADER,requestTrace} from '../../../lib/request-observability.mjs'
export const runtime='nodejs'
export const dynamic='force-dynamic'

let cached:{ok:boolean,until:number}|undefined,flight:Promise<boolean>|undefined
async function probe(){
 let ok=false
 try{
  if(demo)ok=true
  else{
   const base=process.env.NEXT_PUBLIC_SUPABASE_URL
   const anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
   const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY
   if(base&&anon&&serviceKey&&process.env.PASS_SECRET&&process.env.PASS_SECRET.length>=32){
    const url=new URL('/auth/v1/health',base)
    const db=admin(),signal=AbortSignal.timeout(1700)
    ok=await readiness([
     async()=>{const r=await db.from('events').select('id').limit(1).abortSignal(signal);return !r.error},
     async()=>{const r=await fetch(url,{headers:{apikey:anon},signal,cache:'no-store',redirect:'error'});return r.ok},
     async()=>{const r=await fetch(new URL('/storage/v1/bucket/selfies',base),{headers:{apikey:serviceKey,Authorization:'Bearer '+serviceKey},signal,cache:'no-store',redirect:'error'});return r.ok}
    ])
   }
  }
 }catch{/* No dependency secrets or details enter the response. */}
 return ok
}
export async function GET(){
 const trace=requestTrace()
 if(!cached||cached.until<=Date.now()){
  flight??=probe().then(ok=>{cached={ok,until:Date.now()+5000};return ok}).finally(()=>{flight=undefined})
  await flight
 }
 const ok=cached?.ok===true
 const status=ok?200:503
 trace.finish({status,action:'ready',code:ok?undefined:'readiness_failed'})
 return Response.json({ok},{status,headers:{'Cache-Control':'no-store',[REQUEST_ID_HEADER]:trace.id}})
}

