import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto'
function sign(s,key){return createHmac('sha256',key).update(s).digest('base64url')}
export function issue(event,id,key,now=Date.now()){
 const expires=now+30000
 const s=[event,id,randomBytes(16).toString('hex'),expires].join('.')
 return {token:s+'.'+sign(s,key),expires}
}
export function verify(token,event,key,now=Date.now()){
 const parts=token.split('.'),mac=Buffer.from(parts.pop()||'')
 const expected=Buffer.from(sign(parts.join('.'),key))
 if(parts.length!==4||mac.length!==expected.length||!timingSafeEqual(mac,expected))return {error:'invalid'}
 if(parts[0]!==event)return {error:'wrong event'}
 if(Number(parts[3])<=now)return {error:'expired'}
 return {id:parts[1]}
}
