import {useState,useEffect,useRef} from 'react'
import {ScanLine,Camera} from 'lucide-react'
type Api=(action:string,body?:Record<string,any>)=>Promise<any>
async function codec(){
 const z=await import('zxing-wasm')
 z.prepareZXingModule({overrides:{locateFile:()=>'/zxing_full.wasm'}})
 return z
}
export function Selfie({name,save,domains}:{name:string,save:Api,domains:string[]}){
 const [image,set]=useState(''),[error,F]=useState('')
 return <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);save('register',{name:f.get('name'),image,consent:f.has('consent')})}}>
 {domains.length>0&&<p>Allowed email domains · {domains.join(', ')}</p>}
 <label>Full name and surname<input required name="name" defaultValue={name}/></label>
 <label><span><Camera/>Take a selfie</span><input type="file" accept="image/*" capture="user" required onChange={async e=>{
 const file=e.target.files?.[0];set('');F('');if(!file)return
 try{const bitmap=await createImageBitmap(file),c=document.createElement('canvas'),scale=Math.min(1,850/Math.max(bitmap.width,bitmap.height))
 c.width=bitmap.width*scale;c.height=bitmap.height*scale;c.getContext('2d')!.drawImage(bitmap,0,0,c.width,c.height);bitmap.close();set(c.toDataURL('image/jpeg',.82))}
 catch{F('Choose a valid photo')}
 }}/></label>
 {image&&<img className="photo" src={image} alt="Selfie preview"/>}{error}
 <label className="check"><input type="checkbox" required name="consent"/>I consent to storing my selfie for face checks at entry until event cleanup.</label>
 <button className="primary" disabled={!image}>Create my pass</button></form>
}
export function Pass({api}:{api:Api}){
 const [qr,Q]=useState(''),[left,L]=useState(0),[error,F]=useState('')
 useEffect(()=>{
  let live=true,expiry=0,busy=false
  const tick=async()=>{
   if(!live||busy)return
   L(Math.max(0,Math.ceil((expiry-Date.now())/1000)))
   if(Date.now()<expiry-1000)return
   busy=true
   try{
    const z=await codec(),start=Date.now(),r=await api('pass'),out=await z.writeBarcode(r.token,{format:'QRCode',scale:6})
    if(!out.svg)throw Error('QR failed')
    if(live){expiry=start+30000;Q('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(out.svg));F('');L(30)}
   }catch{if(live){Q('');F('Pass unavailable. Check your connection.');expiry=Date.now()+5000}}
   finally{busy=false}
  }
  tick();const timer=setInterval(tick,500);return ()=>{live=false;clearInterval(timer)}
 },[])
 return <section className="panel narrow text-center"><h2>Your entry pass</h2>{qr&&left>0?<><img src={qr} className="qr" alt="Rotating entry code"/><b>Refreshes in {left}s</b><progress max="30" value={left}/></>:<p>{error||'Generating pass…'}</p>}<p>Single entry · Keep this screen open at the gate.</p></section>
}
export function Gate({api,lead}:{api:Api,lead:boolean}){
 const [result,R]=useState<any>(),[scan,S]=useState(false),[guests,G]=useState<any[]>(),[error,F]=useState('')
 const video=useRef<HTMLVideoElement>(null)
 async function check(action:string,b:any){
  R(null);F('')
  try{R(await api(action,b))}catch(e){F((e as Error).message)}
 }
 useEffect(()=>{
  if(!scan)return
  let stream:MediaStream|undefined,live=true
  const stop=()=>stream?.getTracks().forEach(t=>t.stop())
  async function start(){
   try{
    const z=await codec()
    if(!live)return
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}})
    if(!live)return stop()
    const v=video.current!,c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true})!
    v.srcObject=stream;await v.play()
    while(live){
     c.width=v.videoWidth;c.height=v.videoHeight;ctx.drawImage(v,0,0)
     const [code]=await z.readBarcodes(ctx.getImageData(0,0,c.width,c.height),{formats:['QRCode']})
     if(code&&live){stop();S(false);await check('scan',{token:code.text});return}
     await new Promise(r=>setTimeout(r,180))
    }
   }catch{if(live){F('Allow camera access on HTTPS or localhost.');S(false)}stop()}
  }
  start();return ()=>{live=false;stop()}
 },[scan])
 const green=['admitted','override'].includes(result?.result)
 return <section className="panel narrow"><h2>{lead?'Manual entry':'Gate scanner'}</h2>
 {lead?<><form onSubmit={async e=>{e.preventDefault();F('');try{G((await api('lookup',{query:new FormData(e.currentTarget).get('query')})).guests)}catch(e){F((e as Error).message)}}}><input name="query" required placeholder="Attendee name"/><button className="soft">Find attendee</button></form>
 {guests?.length===0&&<p>No matching attendees</p>}{guests?.map(g=><form key={g.id} onSubmit={e=>{e.preventDefault();check('override',{id:g.id,reason:new FormData(e.currentTarget).get('reason')})}}><b>{g.name} · {g.id.slice(-6)}</b><input required name="reason" placeholder="Required override reason"/><button className="primary">Allow entry and log reason</button></form>)}</>:<>
 {scan&&<video playsInline muted ref={video}/>}<button className="primary" onClick={()=>{S(!scan);F('');R(null)}}><ScanLine/>{scan?'Stop camera':'Scan pass'}</button>
 <label>Or scan a QR image<input type="file" accept="image/*" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;S(false);R(null);try{const [code]=await (await codec()).readBarcodes(f,{formats:['QRCode']});await check('scan',{token:code?.text||''})}catch{F('Cannot read image')}}}/></label></>}
 {error&&<p>{error}</p>}{result&&<section className={'result '+(green?'green':'red')}><h2>{green?'Admitted':'Denied'} · {result.result}</h2>{result.image&&<img className="photo" src={result.image} alt="Compare with attendee"/>}{result.name}<p>{green?'Compare the selfie with the guest.':'Do not admit.'}</p></section>}</section>
}
