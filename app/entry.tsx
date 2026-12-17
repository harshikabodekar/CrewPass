import {useState,useEffect,useRef} from 'react'
import {ScanLine,Camera,Ticket,MapPin,CheckCircle2} from 'lucide-react'
type Api=(action:string,body?:Record<string,any>)=>Promise<any>
async function codec(){
 const z=await import('zxing-wasm')
 z.prepareZXingModule({overrides:{locateFile:()=>'/zxing_full.wasm'}})
 return z
}
export function Selfie({name,save,domains,busy}:{name:string,save:Api,domains:string[],busy:boolean}){
 const [image,setImage]=useState(''),[error,setError]=useState(''),[camera,setCamera]=useState<'off'|'starting'|'live'>('off'),[ready,setReady]=useState(false)
 const video=useRef<HTMLVideoElement>(null),stream=useRef<MediaStream|null>(null),generation=useRef(0)
 function stopTracks(){generation.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null}
 useEffect(()=>()=>stopTracks(),[])
 function closeCamera(){stopTracks();setCamera('off');setReady(false)}
 async function openCamera(){
  setError('');setReady(false);setCamera('starting')
  const attempt=++generation.current
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera access needs HTTPS or localhost.')
   const input=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'},width:{ideal:960},height:{ideal:720}},audio:false})
   if(attempt!==generation.current){input.getTracks().forEach(t=>t.stop());return}
   if(!video.current){input.getTracks().forEach(t=>t.stop());throw new Error('The preview did not load. Try opening the camera again.')}
   stream.current=input;video.current.srcObject=input
   await video.current.play()
   if(attempt===generation.current){setCamera('live');setReady(video.current.readyState>=2)}
  }catch(e){
   if(attempt!==generation.current)return
   closeCamera()
   const issue=e as Error
   setError(['NotAllowedError','SecurityError'].includes(issue.name)?'Camera permission was denied. Allow it in your browser, then try again.':
   issue.name==='NotFoundError'?'No camera found. Connect one or open CrewPass on your phone.':
   issue.name==='NotReadableError'?'The camera is busy. Close the other app using it, then try again.':issue.message||'Could not open the camera.')
  }
 }
 function capture(){
  const v=video.current
  if(!v?.videoWidth||!v.videoHeight){setError('Wait for the live preview, then try again.');return}
  const c=document.createElement('canvas'),scale=Math.min(1,850/Math.max(v.videoWidth,v.videoHeight))
  c.width=Math.max(1,Math.round(v.videoWidth*scale));c.height=Math.max(1,Math.round(v.videoHeight*scale))
  const ctx=c.getContext('2d')
  if(!ctx)return
  ctx.drawImage(v,0,0,c.width,c.height);setImage(c.toDataURL('image/jpeg',.82));setError('');closeCamera()
 }
 return <form className="capture-form" onSubmit={e=>{e.preventDefault();if(busy||!image)return;const f=new FormData(e.currentTarget);if(f.has('consent'))void save('register',{name:f.get('name'),image,consent:true})}}>
  <ol className="capture-steps" aria-label="Registration steps"><li><b>01</b> Your details</li><li className={camera==='live'?'current':''}><b>02</b> Live selfie</li><li className={image?'current':''}><b>03</b> Entry pass</li></ol>
  {domains.length>0&&<small>Allowed email domains: {domains.join(', ')}</small>}
  <label>Full name and surname<input required name="name" autoComplete="name" defaultValue={name}/></label>
  <fieldset className="selfie-studio"><legend>Live selfie</legend>
   <div className={'camera-frame '+(image?'has-photo':'')}>
    <video ref={video} muted playsInline autoPlay hidden={camera==='off'} aria-label="Live camera preview" onLoadedData={()=>setReady(true)}/>
    {camera!=='off'&&<span className="face-guide" aria-hidden="true"/>}
    {image&&camera==='off'&&<img src={image} alt="Captured selfie preview"/>}
    {!image&&camera==='off'&&<div className="camera-placeholder"><Camera aria-hidden="true"/><b>Face the camera</b><small>Find good light and keep your face inside the guide.</small></div>}
    {camera==='live'&&<span className="camera-live">Live</span>}
    {camera==='starting'&&<span className="camera-live" role="status">Opening camera…</span>}
   </div>
   <div className="actions">
    {camera==='off'?<button type="button" className="soft" disabled={busy} onClick={openCamera}><Camera/>{image?'Retake selfie':'Open camera'}</button>:<><button type="button" className="primary" onClick={capture} disabled={camera!=='live'||!ready}><Camera/>Capture selfie</button><button type="button" onClick={closeCamera}>Close camera</button></>}
   </div>
   {error&&<p className="capture-error" role="alert">{error}</p>}
  </fieldset>
  <label className="check"><input type="checkbox" required name="consent"/>I consent to storing my selfie for face checks at entry until event cleanup.</label>
  <button className="primary" disabled={busy||!image||camera!=='off'}><Ticket/>{busy?'Creating pass…':'Create my pass'}</button>
 </form>
}
type TicketDetails={reference:string,name:string,registered_at:string,event_name:string,venue:string,event_date:string,event_time?:string|null,admitted:boolean,expired:boolean}
const india='Asia/Kolkata'
const ticketDay=(date:string)=>new Date(date+'T12:00:00+05:30').toLocaleDateString('en-IN',{dateStyle:'long',timeZone:india})
const ticketTime=(date:string,time?:string|null)=>time?new Date(date+'T'+time.slice(0,5)+':00+05:30').toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:india})+' IST':'Start time not announced'
const stamp=(date:string)=>new Date(date).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:india})+' IST'
export function Pass({api}:{api:Api}){
 const [qr,Q]=useState(''),[error,F]=useState(''),[ticket,T]=useState<TicketDetails|null>(null)
 const latest=useRef(api);latest.current=api
 useEffect(()=>{
  let live=true,busy=false,lastToken=''
  const refresh=async()=>{
   if(!live||busy)return
   busy=true
   try{
    const r=await latest.current('pass')
    if(!live)return
    T(r.ticket)
    if(!r.token){Q('');lastToken=''}
    else if(r.token!==lastToken){
     const z=await codec(),out=await z.writeBarcode(r.token,{format:'QRCode',scale:6})
     if(!out.svg)throw Error('QR failed')
     if(live){lastToken=r.token;Q('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(out.svg))}
    }
    if(live)F('')
   }catch{if(live&&!lastToken)F('Pass unavailable. Check your connection and reopen this page.')}
   finally{busy=false}
  }
  void refresh();const timer=setInterval(refresh,10000)
  const wake=()=>{if(!document.hidden)void refresh()}
  document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake)
  return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake)}
 },[])
 return <section className="pass-ticket" aria-label="Registration ticket">
  <div className="ticket-cover"><div className="ticket-brand"><Ticket aria-hidden="true"/> CrewPass <small>EVENT PASSPORT</small></div><h2>Your entry pass</h2>{ticket&&<><h3>{ticket.event_name}</h3><p><MapPin aria-hidden="true"/>{ticket.venue}</p></>}</div>
  {ticket&&<dl className="ticket-details"><div><dt>Registered to</dt><dd>{ticket.name}</dd></div><div><dt>Event date & time</dt><dd><time dateTime={ticket.event_date}>{ticketDay(ticket.event_date)}</time> · {ticketTime(ticket.event_date,ticket.event_time)}</dd></div><div><dt>Registered on</dt><dd><time dateTime={ticket.registered_at}>{stamp(ticket.registered_at)}</time></dd></div><div><dt>Registration ID</dt><dd className="ticket-reference">{ticket.reference}</dd></div></dl>}
  <div className="ticket-stub">
   {ticket?.admitted?<p className="entry-used"><CheckCircle2 aria-hidden="true"/>Already checked in</p>:ticket?.expired?<p role="status">This entry pass has expired.</p>:qr?<><img src={qr} className="qr" alt="Entry QR code"/><b>Valid through {ticketDay(ticket!.event_date)} (IST)</b></>:<p role="status">{error||'Generating your entry QR…'}</p>}
   <small>One entry per person. Keep this pass private and show it at the gate.</small>
  </div>
 </section>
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
