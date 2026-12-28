import {createHmac,timingSafeEqual} from 'node:crypto'
const roles=new Set(['lead','coordinator'])
const eventId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ttl=7*24*60*60*1000
// Separate signing domain from QR passes. A link requests membership, never grants access.
const sign=(body,key)=>createHmac('sha256',key).update('crewpass:crew-invitation:v1:'+body).digest('base64url')
export function issueCrewInvite(event,role,key,now=Date.now()){
 if(!eventId.test(event)||!roles.has(role))throw Error('Invalid crew invitation')
 const body=[event,role,now+ttl].join('.')
 return body+'.'+sign(body,key)
}
export function verifyCrewInvite(token,event,role,key,now=Date.now()){
 if(typeof token!=='string'||token.length>180||!eventId.test(event)||!roles.has(role))return false
 const parts=token.split('.')
 if(parts.length!==4||parts[0]!==event||parts[1]!==role||!/^\d{13}$/.test(parts[2])||!/^[-_A-Za-z0-9]{43}$/.test(parts[3]))return false
 const expires=Number(parts[2])
 if(expires<=now||expires>now+ttl)return false
 const expected=Buffer.from(sign(parts.slice(0,3).join('.'),key)),actual=Buffer.from(parts[3])
 return expected.length===actual.length&&timingSafeEqual(expected,actual)
}
