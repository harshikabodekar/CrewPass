import {spawn} from 'node:child_process'
import {createRequire} from 'node:module'
import {createServer} from 'node:net'
import {createHash} from 'node:crypto'
import {realpathSync} from 'node:fs'

const host='127.0.0.1'
const args=process.argv.slice(2)
const raw=args.length===0?'3101':args.length===1?args[0].replace(/^--port=/,''):args.length===2&&args[0]==='--port'?args[1]:''
if(!/^\d{4,5}$/.test(raw)||Number(raw)<1024||Number(raw)>65535){
 console.error('Usage: npm run demo (or npm run demo -- 3102 to choose a different port)')
 process.exit(1)
}
const port=Number(raw),url='http://'+host+':'+port+'/'
const cwd=realpathSync(process.cwd())
const id=createHash('sha256').update(process.platform==='win32'?cwd.toLowerCase():cwd).digest('hex')
function canListen(){
 return new Promise((resolve,reject)=>{
  const s=createServer()
  s.once('error',error=>error.code==='EADDRINUSE'?resolve(false):reject(error))
  s.listen({host,port,exclusive:true},()=>s.close(error=>error?reject(error):resolve(true)))
 })
}
async function existing(){
 try{
  const result=await fetch(url+'api/demo-health',{signal:AbortSignal.timeout(8000),redirect:'error',cache:'no-store'})
  return result.ok&&result.headers.get('x-crewpass-demo')===id
 }catch{return false}
}
async function main(){
 if(!await canListen()){
  if(await existing()){console.log('CrewPass demo is already running: '+url);return}
  console.error('Port '+port+' is in use by another app or checkout. To use a different port: npm run demo -- '+(port===3102?3103:3102))
  process.exitCode=1
  return
 }
 const require=createRequire(import.meta.url)
 const env={...process.env,CREWPASS_LOCAL_DEMO:'1',NEXT_PUBLIC_SUPABASE_URL:'',NEXT_PUBLIC_SUPABASE_ANON_KEY:'',SUPABASE_SERVICE_ROLE_KEY:'',GEMINI_API_KEY:'',GEMINI_MODEL:'',PASS_SECRET:''}
 const child=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','-H',host,'-p',String(port)],{stdio:'inherit',env})
 for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>child.kill(sig))
 child.on('error',e=>{console.error(e.message);process.exitCode=1})
 child.on('exit',code=>{process.exitCode=code??0})
}
await main().catch(e=>{console.error('Could not start the CrewPass demo: '+e.message);process.exitCode=1})
