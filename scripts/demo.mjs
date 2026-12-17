import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const env={...process.env,CREWPASS_LOCAL_DEMO:'1',NEXT_PUBLIC_SUPABASE_URL:'',NEXT_PUBLIC_SUPABASE_ANON_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',GEMINI_API_KEY:'',GEMINI_MODEL:'',PASS_SECRET:''}
const args=process.argv.slice(2)
if(args.length&&!(args.length===2&&args[0]==='--port'&&/^\d{4,5}$/.test(args[1])&&Number(args[1])<=65535)){
 console.error('Usage: npm run demo -- --port 3101');process.exit(1)
}
const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','-H','127.0.0.1','-p',args[1]||'3101'],{stdio:'inherit',env})
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>child.kill(sig))
child.on('error',e=>{console.error(e.message);process.exitCode=1})
child.on('exit',code=>{process.exitCode=code??0})
