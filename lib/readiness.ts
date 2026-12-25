export async function readiness(checks:(()=>Promise<boolean>)[],timeoutMs=2000):Promise<boolean>{
 let timer:ReturnType<typeof setTimeout>|undefined
 try{
  const deadline=new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),timeoutMs)})
  return await Promise.race([Promise.all(checks.map(check=>Promise.resolve().then(check).catch(()=>false))).then(results=>results.every(Boolean)),deadline])
 }finally{if(timer!==undefined)clearTimeout(timer)}
}

