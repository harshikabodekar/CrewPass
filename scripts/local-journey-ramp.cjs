

const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {createClient}=require('@supabase/supabase-js');
const sharp=require('sharp');
const {prepareZXingModule,writeBarcode,readBarcodes}=require('zxing-wasm');
const origin='http://127.0.0.1:37329';
assert.equal(process.env.CREWPASS_DISPOSABLE_LOCAL,'1','Explicitly arm only a disposable local fixture database');
assert.equal(process.env.CREWPASS_LIVE_AI_ENABLED,'0');
const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(url,'http://127.0.0.1:54321');
const options={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(url,process.env.SUPABASE_SERVICE_ROLE_KEY,options);
const anon=()=>createClient(url,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,options);
const suffix=Date.now();
let stage='boot';
const pass=s=>console.log('PASS '+s);
const ok=x=>{if(x.error)throw Error(x.error.message);return x.data};
const api=async(actor,action,body={},expected=200)=>{
 const r=await fetch(origin+'/api',{method:'POST',headers:{'content-type':'application/json',...(actor?{authorization:'Bearer '+actor.token}:{})},body:JSON.stringify({action,...body}),signal:AbortSignal.timeout(45000),redirect:'error'});
 const j=await r.json();assert.equal(r.status,expected,action+' HTTP '+r.status+' '+(j.error||''));return j;
};
function actor(session){return {token:session.access_token,id:session.user.id};}
async function passwordUser(label){
 const email='qa-'+label+'-'+suffix+'@example.com',password=randomBytes(18).toString('hex');
 ok(await admin.auth.admin.createUser({email,password,email_confirm:true}));
 return actor(ok(await anon().auth.signInWithPassword({email,password})).session);
}
async function otpUser(label){
 const email='qa-'+label+'-'+suffix+'@example.com';
 const {properties}=ok(await admin.auth.admin.generateLink({type:'magiclink',email}));
 assert.ok(properties?.email_otp,'Missing local email-code fixture');
 return actor(ok(await anon().auth.verifyOtp({email,token:properties.email_otp,type:'email'})).session);
}

async function main(){
 let r;
 for(let i=0;i<32;i++){try{r=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(4000)});if(r.ok)break;}catch{}await new Promise(x=>setTimeout(x,1000));}
 assert.equal(r?.status,200);
 prepareZXingModule({overrides:{wasmBinary:new Uint8Array(readFileSync('public/zxing_full.wasm'))}});
 const width=638,height=850, raw=Buffer.alloc(width*height*3);
 let seed=0xc0ffee;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const noise=((seed>>>24)-128)*.30;
  const texture=28*Math.sin(x/9+y/31)+21*Math.cos(y/7-x/18)+12*Math.sin((x+y)/3);
  const shade=140+38*Math.sin(x/80)+24*Math.cos(y/115)+texture+noise;
  const off=(y*width+x)*3;
  for(let c=0;c<3;c++)raw[off+c]=Math.max(0,Math.min(255,Math.round(shade+(c-1)*13)));
 }
 const jpeg=await sharp(raw,{raw:{width,height,channels:3}}).jpeg({quality:82}).toBuffer();
 assert.ok(jpeg.length>50000&&jpeg.length<250000,'Unexpected synthetic photo size');
 const photo='data:image/jpeg;base64,'+jpeg.toString('base64');
 console.log(JSON.stringify({kind:'photo',width,height,quality:82,jpegBytes:jpeg.length,payloadImageChars:photo.length}));
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const org=await passwordUser('load-organizer');
 const {id:event}=await api(org,'create',{name:'Synthetic Organizer',phoneCountry:'IN',phoneLocal:'9876543210',description:'Synthetic isolated performance test',logo:'data:image/png;base64,'+readFileSync('public/crewpass-ticket-mark.png').toString('base64'),startTime:'09:30',title:'Synthetic Load '+suffix,venue:'Local QA',date,accessMode:'any',teamNames:'Gate'});
 const gate=await passwordUser('load-gate');
 await api(gate,'join',{event,crewInvite:(await api(org,'crew_invite_link',{event,role:'coordinator'})).token,name:'Synthetic Gate',phone:'0000000000',team:'Gate'});
 const pending=(await api(gate,'state',{event})).member;
 await api(org,'approve',{event,id:pending.id,role:'gate',team:'Gate',designation:'Synthetic Gate'});
 let total=0;
 const stats=values=>{
  const a=values.slice().sort((x,y)=>x-y);return {n:a.length,p50:Math.round(a[Math.ceil(a.length*.5)-1]??0),p95:Math.round(a[Math.ceil(a.length*.95)-1]??0)};
 };
 for(const n of [10,50,100,250,500]){
  stage='prepare '+n+' local OTP identities';
  const accounts=[];
  try{for(let i=0;i<n;i++)accounts.push(await otpUser('load-'+n+'-'+i));}
  catch(e){console.log(JSON.stringify({tier:n,status:'fixture_blocked',prepared:accounts.length,reason:e.message}));process.exitCode=3;return;}
  stage='local load tier '+n;
  const points={register:[],pass:[],qr:[],scan:[],journey:[]};
  async function measure(k,fn){const t=performance.now();try{return await fn();}finally{points[k].push(performance.now()-t);}}
  const started=performance.now();
  const results=await Promise.allSettled(accounts.map((a,i)=>measure('journey',async()=>{
   let at='register';
   try{
    await measure(at,()=>api(a,'register',{event,name:'Synthetic Guest '+n+' '+i,phone:'0000000000',image:photo,consent:true}));
    at='pass';const p=await measure(at,()=>api(a,'pass',{event}));assert.ok(p.token);
    at='qr';const token=await measure(at,async()=>{const code=await writeBarcode(p.token,{format:'QRCode',scale:4});const [decoded]=await readBarcodes(code.image,{formats:['QRCode'],maxNumberOfSymbols:1});assert.equal(decoded?.text,p.token);return decoded.text;});
    at='scan';const scan=await measure(at,()=>api(gate,'scan',{event,token,requestId:randomUUID()}));assert.equal(scan.result,'admitted');
   }catch(e){throw Error(at+': '+e.message);}
  })));
  const failures=results.filter(x=>x.status==='rejected');
  const summary={tier:n,success:n-failures.length,elapsedMs:Math.round(performance.now()-started),durationsMs:Object.fromEntries(Object.entries(points).map(([k,v])=>[k,stats(v)])),errors:failures.length,examples:[...new Set(failures.map(x=>x.reason.message))].slice(0,4)};
  console.log(JSON.stringify(summary));
  if(failures.length||summary.durationsMs.journey.p95>5000){process.exitCode=2;return;}
  total+=n;const state=await api(org,'state',{event});assert.equal(state.entry.admitted,total);assert.equal(state.entry.registered,total);
 }
}
main().catch(e=>{console.error('FAIL ['+stage+'] '+e.message);process.exitCode=1});


