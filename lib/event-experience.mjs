const hex=/^#[\da-f]{6}$/i;
const color=(value,fallback)=>typeof value==='string'&&hex.test(value)?value.toUpperCase():fallback;
const label=(value,limit)=>typeof value==='string'?value.trim().slice(0,limit):'';
const hostname=/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
export function sanitizeTheme(value={}){
 return {
  preset:['festival','sunrise','minimal','night','custom'].includes(value.preset)?value.preset:'festival',
  name:label(value.name,56)||'Night festival',
  primary:color(value.primary,'#7542EB'),accent:color(value.accent,'#D9FC54'),
  background:color(value.background,'#15102A'),foreground:color(value.foreground,'#FFFFFF')
 };
}
function safeLogo(value){
 if(!value)return '';
 if(typeof value!=='string'||value.length>140000||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('Use a PNG, JPEG or WebP logo under 100 KB.');
 const p=value.indexOf(',');const bytes=Buffer.from(value.slice(p+1),'base64');
 const valid=value.startsWith('data:image/png')?bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):
  value.startsWith('data:image/jpeg')?bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex')):
  bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
 if(!valid)throw Error('Choose a valid image file.');
 return value;
}
function isDay(value){return /^\d{4}-\d{2}-\d{2}$/.test(value)&&!isNaN(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;}
export function parseExperience(input){
 const b=input||{};
 const mode=b.pricingMode||'free';
 if(!['free','paid','mixed'].includes(mode))throw Error('Choose a pricing model.');
 const pricing={mode};
 if(mode!=='free'){
  if(!['razorpay','stripe'].includes(b.gateway))throw Error('Choose a payment gateway.');
  const raw=String(b.amount??'').trim();
  const amount=Number(raw);
  if(!/^\d{1,5}(\.\d{1,2})?$/.test(raw)||!Number.isFinite(amount)||amount<1||amount>50000)throw Error('Enter an INR amount from ₹1 to ₹50,000.');
  Object.assign(pricing,{gateway:b.gateway,amount,amountPaise:Math.round(amount*100),currency:'INR',checkout:'disabled'});
  if(mode==='mixed'){
   const studentDomains=[...new Set(label(b.studentDomains,1000).toLowerCase().split(/[\s,]+/).filter(Boolean))];
   if(!studentDomains.length||studentDomains.length>15||studentDomains.some(d=>!hostname.test(d)))throw Error('Enter up to 15 student-only email domains, not a domain shared with staff.');
   Object.assign(pricing,{audience:'Students with a verified student email are free; other attendees pay.',studentDomains});
  }
 }
 const endDate=label(b.endDate,10);
 if(endDate&&(!isDay(endDate)||!isDay(b.date)||endDate<b.date||(Date.parse(endDate)-Date.parse(b.date))/86400000>13))throw Error('Last event day must be within 14 days of the start.');
 return {...(endDate?{endDate}:{}),published:b.published==='true'||b.published===true,publicSchedule:b.publicSchedule==='true'||b.publicSchedule===true,description:label(b.description,1600),gateLabel:label(b.gateLabel,120),logo:safeLogo(b.logo),
  theme:sanitizeTheme({preset:b.preset,name:b.themeName,primary:b.primary,accent:b.accent,background:b.background,foreground:b.foreground}),pricing};
}
export class NewEventInputError extends Error {}

export function parseNewEvent(b){
 function field(key,label,max){
  const value=typeof b[key]==='string'?b[key].trim():'';
  if(!value||value.length>max)throw new NewEventInputError(`Enter ${label} of 1 to ${max} characters.`);
  return value;
 }
 const name=field('title','an event name',120);
 const venue=field('venue','a venue',120);
 const description=field('description','an event description',1600);
 if(typeof b.date!=='string'||!isDay(b.date))throw new NewEventInputError('Choose a valid event date.');
 if(typeof b.startTime!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(b.startTime))throw new NewEventInputError('Choose a valid event start time (IST).');
 if(typeof b.logo!=='string'||!b.logo.trim())throw new NewEventInputError('Upload an event logo before creating the event.');
 const experience=parseExperience({...b,description});
 return {name,venue,date:b.date,start_time:b.startTime,experience};
}

export function registrationBlock(experience,email){
 const pricing=experience?.pricing;
 if(!pricing||pricing.mode==='free')return '';
 if(pricing.mode==='mixed'&&typeof email==='string'&&Array.isArray(pricing.studentDomains)&&email.includes('@')&&pricing.studentDomains.includes(email.trim().toLowerCase().split('@').at(-1)))return '';
 return pricing.mode==='mixed'?'Free registration requires a verified student email. Paid registration is not open yet.':'Paid registration is not open yet.';
}
export const canonicalRole=role=>role==='volunteer'?'coordinator':role;
