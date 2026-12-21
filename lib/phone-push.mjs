const allowedHost=host=>host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||
 host==='web.push.apple.com'||host.endsWith('.push.apple.com')||
 host==='notify.windows.com'||host.endsWith('.notify.windows.com')

export function safePushEndpoint(value){
 if(typeof value!=='string'||value.length>2048||!/^https:\/\//.test(value))return null
 try{
  const url=new URL(value)
  if(url.protocol!=='https:'||!allowedHost(url.hostname)||url.username||url.password||url.port||url.hash||url.pathname==='/')return null
  return url.href
 }catch{return null}
}

const urlKey=/^[A-Za-z0-9_-]+$/
export function validatedPushSubscription(input){
 const endpoint=safePushEndpoint(input?.endpoint), p256dh=input?.keys?.p256dh,auth=input?.keys?.auth
 if(!endpoint||typeof p256dh!=='string'||typeof auth!=='string'||p256dh.length!==87||auth.length!==22||!urlKey.test(p256dh)||!urlKey.test(auth))return null
 if(Buffer.from(p256dh,'base64url')[0]!==4)return null
 return {endpoint,p256dh,auth}
}
export const pushFailure=status=>status===404||status===410?'gone':!status||status===429||status>=500?'retry':'drop'
