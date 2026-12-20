import {createHash,randomBytes} from 'node:crypto';

export function newGuestToken(){
 return randomBytes(32).toString('base64url');
}
export function guestTokenHash(token){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('This guest invite is unavailable.');
 return createHash('sha256').update(token,'utf8').digest('hex');
}
export function guestInviteSettings(input,now=Date.now()){
 const title=typeof input.title==='string'?input.title.trim():'';
 if(!title||title.length>80)throw Error('Enter an invite label of 1 to 80 characters.');
 const hours=Number(input.hours);
 const max_uses=Number(input.maxUses);
 if(!Number.isInteger(hours)||hours<1||hours>336)throw Error('Choose an expiry between 1 and 336 hours.');
 if(!Number.isInteger(max_uses)||max_uses<1||max_uses>500)throw Error('Choose a usage limit between 1 and 500.');
 return {title,max_uses,expires_at:new Date(now+hours*3600000).toISOString()};
}
export function guestInviteAvailable(row,now=Date.now()){
 return Boolean(row&&!row.revoked_at&&Date.parse(row.expires_at)>now&&row.uses<row.max_uses);
}