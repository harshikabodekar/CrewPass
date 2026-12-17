import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'

export function GET(req:Request){
 const hostname=new URL(req.url).hostname
 if(process.env.NODE_ENV!=='development'||process.env.CREWPASS_LOCAL_DEMO!=='1'||process.env.NEXT_PUBLIC_SUPABASE_URL||!['localhost','127.0.0.1'].includes(hostname))return new Response(null,{status:404})
 const cwd=realpathSync(process.cwd())
 const id=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
 return new Response(null,{status:204,headers:{'X-CrewPass-Demo':id,'Cache-Control':'no-store'}})
}
