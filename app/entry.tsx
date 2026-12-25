import {useState,useEffect,useLayoutEffect,useRef} from 'react'
import {useRetryableMutation} from './use-retryable-mutation'
import {ticketCalendar} from '../lib/pass-calendar.mjs'
import {ScanLine,Camera,Ticket,MapPin,CheckCircle2} from 'lucide-react'
type Api=(action:string,body?:Record<string,any>,signal?:AbortSignal)=>Promise<any>
async function codec(){
 const z=await import('zxing-wasm')
 z.prepareZXingModule({overrides:{locateFile:()=>'/zxing_full.wasm'}})
 return z
}
export function Selfie({name,save,busy,days=[]}:{name:string,save:Api,busy:boolean,days?:string[]}){
 const [image,setImage]=useState(''),[error,setError]=useState(''),[camera,setCamera]=useState<'off'|'starting'|'live'>('off'),[ready,setReady]=useState(false),[consent,setConsent]=useState(false)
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
 return <form className="capture-form" onSubmit={e=>{e.preventDefault();if(busy||!image||!consent||camera!=='off')return;const f=new FormData(e.currentTarget);if(f.has('consent'))void save('register',{name:f.get('name'),image,consent:true,admissionDay:f.get('admissionDay')})}}>
  <ol className="capture-steps" aria-label="Registration steps">
   <li aria-current={!image&&camera==='off'?'step':undefined}><b>01</b> Your details</li>
   <li aria-current={camera!=='off'?'step':undefined}><b>02</b> Live selfie</li>
   <li aria-current={image&&camera==='off'?'step':undefined}><b>03</b> Entry pass</li>
  </ol>
  <label>Full name and surname<input required name="name" autoComplete="name" defaultValue={name}/></label>
  {days.length>0&&<label>Pass validity<select name="admissionDay" defaultValue="all"><option value="all">All event days</option>{days.map(day=><option key={day} value={day}>{ticketDay(day)}</option>)}</select></label>}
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
  <label className="check capture-consent"><input type="checkbox" required name="consent" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span><b>Allow selfie storage for entry</b><small>My selfie can be stored for face checks at the gate until event cleanup.</small></span></label>
  <button className="primary" disabled={busy||!consent||!image||camera!=='off'}><Ticket/>{busy?'Creating pass…':'Create my pass'}</button>
 </form>
}
type TicketDetails={entry_day_allowed?:boolean;reference:string,name:string,registered_at:string,event_name:string,venue:string,event_date:string,event_time?:string|null,admitted:boolean,expired:boolean,logo_url?:string,gate_label?:string,brand_theme?:{primary:string,accent:string,background:string},event_end_date?:string,eligible_days?:string[],checked_in_today?:boolean,valid_until?:string}
const india='Asia/Kolkata'
const ticketDay=(date:string)=>new Date(date+'T12:00:00+05:30').toLocaleDateString('en-IN',{dateStyle:'long',timeZone:india})
const ticketTime=(date:string,time?:string|null)=>time?new Date(date+'T'+time.slice(0,5)+':00+05:30').toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:india})+' IST':'Start time not announced'
const stamp=(date:string)=>new Date(date).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:india})+' IST'
function downloadFile(blob:Blob,name:string){
 const url=URL.createObjectURL(blob),link=document.createElement('a')
 link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function ticketTheme(theme:TicketDetails['brand_theme']){
 if(!theme||!/^#[0-9a-f]{6}$/i.test(theme.primary)||!/^#[0-9a-f]{6}$/i.test(theme.accent))return undefined
 const channels=[1,3,5].map(i=>parseInt(theme.primary.slice(i,i+2),16)/255)
 const [r,g,b]=channels.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 const dark=.2126*r+.7152*g+.0722*b<=.179
 return {background:theme.primary,color:dark?'#fff':'#000',borderTop:'5px solid '+theme.accent}
}
async function saveOfflineQr(src:string){
 const image=new Image()
 image.src=src
 await image.decode()
 const canvas=document.createElement('canvas')
 const scale=Math.max(1,Math.ceil(464/Math.max(image.naturalWidth,image.naturalHeight)))
 const width=image.naturalWidth*scale,height=image.naturalHeight*scale,padding=40
 canvas.width=width+2*padding;canvas.height=height+2*padding
 const ctx=canvas.getContext('2d')
 if(!ctx)throw Error('Could not save pass on this device.')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false
 ctx.drawImage(image,padding,padding,width,height)
 const result=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/png'))
 if(!result)throw Error('Could not save pass on this device.')
 downloadFile(result,'crewpass-entry-qr.png')
}
export function Pass({api}:{api:Api}){
 const [saving,setSaving]=useState(false),[saveError,setSaveError]=useState('')
 const [qr,Q]=useState(''),[error,F]=useState(''),[ticket,T]=useState<TicketDetails|null>(null)
 const latest=useRef(api);latest.current=api
 const retry=useRef<()=>void>(()=>{})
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
  retry.current=()=>void refresh();void refresh()
  const wake=()=>{if(!document.hidden)void refresh()}
  document.addEventListener('visibilitychange',wake);window.addEventListener('focus',wake)
  return()=>{live=false;retry.current=()=>{};document.removeEventListener('visibilitychange',wake);window.removeEventListener('focus',wake)}
 },[])
 return <section className="pass-ticket" aria-label="Registration ticket">
  <div className="ticket-cover" style={ticketTheme(ticket?.brand_theme)}><div className="ticket-brand"><img className="crewpass-wordmark" src="/crewpass-brand.webp" alt="CrewPass" width="1074" height="181"/><small style={{color:"inherit"}}>ADMISSION</small></div><h2>Your entry pass</h2>{ticket&&<><h3>{ticket.logo_url&&<img className="ticket-logo" src={ticket.logo_url} alt=""/>}{ticket.event_name}</h3><p style={{color:"inherit"}}><MapPin aria-hidden="true"/>{ticket.venue}</p>{ticket.gate_label&&<p style={{color:"inherit"}}>Entry gate: {ticket.gate_label}</p>}</>}</div>
  <div className="ticket-stub" aria-label="QR and entry status">
   {ticket?.admitted?<p className="entry-used"><CheckCircle2 aria-hidden="true"/>Already checked in</p>:ticket?.expired?<p role="status">This entry pass has expired.</p>:qr?<><img src={qr} className="qr" alt="Entry QR code"/><b className="ticket-valid">Valid through {ticketDay(ticket!.valid_until||ticket!.event_date)} (IST)</b></>:<p role="status">{error||'Generating your entry QR…'}</p>}
   {error&&<button type="button" onClick={()=>retry.current()}>Retry loading pass</button>}
   {ticket?.checked_in_today&&<p className="entry-used" role="status"><CheckCircle2 aria-hidden="true"/>Already checked in today</p>}
   <small>{ticket?.eligible_days?.length?'One entry per eligible day. Keep this pass private.':'One entry on the event date (IST). Keep this pass private and show it at the gate.'}</small>{ticket?.entry_day_allowed===false&&!ticket.expired&&!ticket.admitted&&<p role="status">Entry is not available today. Your QR remains valid for the eligible event day(s).</p>}
   {ticket?.eligible_days?.length ? <p>Entry days: {ticket.eligible_days.map(ticketDay).join(' · ')}</p> : null}
  </div>
  {ticket&&<div className="ticket-actions">
   {qr&&!ticket.expired&&!ticket.admitted&&<button type="button" className="save-pass" disabled={saving} onClick={async()=>{setSaving(true);setSaveError('');try{await saveOfflineQr(qr)}catch{setSaveError('Could not save the QR. Try again or keep this page open.')}finally{setSaving(false)}}}>{saving?'Saving pass…':'Save QR for offline'}</button>}
   <button type="button" onClick={()=>downloadFile(new Blob([ticketCalendar(ticket)],{type:'text/calendar;charset=utf-8'}),'crewpass-event.ics')}>Add to Calendar</button>
   {ticket.venue&&<a href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(ticket.venue)} rel="noreferrer" target="_blank">Directions</a>}
  </div>}
  {saveError&&<p className="capture-error" role="alert">{saveError}</p>}
  {ticket&&<dl className="ticket-details"><div><dt>Registered to</dt><dd>{ticket.name}</dd></div><div><dt>Event date & time</dt><dd><time dateTime={ticket.event_date}>{ticketDay(ticket.event_date)}</time> · {ticketTime(ticket.event_date,ticket.event_time)}</dd></div><div><dt>Registered on</dt><dd><time dateTime={ticket.registered_at}>{stamp(ticket.registered_at)}</time></dd></div><div><dt>Registration ID</dt><dd className="ticket-reference">{ticket.reference}</dd></div></dl>}
 </section>
}
type GateAttempt={action:'scan';token:string}|{action:'override';id:string;reason:string}
type GateReply={result:string;name?:string;image?:string}
const gateResults=new Set(['admitted','override','duplicate','expired','not today','wrong event','invalid'])
export function Gate({api,lead,active=true}:{api:Api;lead:boolean;active?:boolean}){
 const [result,R]=useState<GateReply|null>(null),[scan,S]=useState(false),[guests,G]=useState<any[]>(),[error,F]=useState('')
 const check=useRetryableMutation<GateAttempt>()
 const [decoding,setDecoding]=useState(false)
 const decoder=useRef(0),decodeLock=useRef(false)
 useLayoutEffect(()=>{
  if(!active){S(false);setDecoding(false)}
  return ()=>{decoder.current++;decodeLock.current=false}
 },[active])
 const checking=check.phase==='sending',unconfirmed=check.phase==='recheck'
 const blocked=checking||unconfirmed||decoding
 async function send(attempt:{payload:GateAttempt;requestId:string},signal:AbortSignal){
  const {action,...body}=attempt.payload
  const reply:GateReply=await api(action,{...body,requestId:attempt.requestId},signal)
  if(!gateResults.has(reply?.result))throw Error('Could not confirm check-in.')
  return reply
 }
 function start(payload:GateAttempt){
  if(!active||check.active())return
  S(false);R(null);F('')
  check.start(payload,send,R)
 }
 const [searching,setSearching]=useState(false),[searchError,setSearchError]=useState('')
 const searchAttempt=useRef(0)
 async function lookup(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault()
  const query=new FormData(e.currentTarget).get('query')
  const current=++searchAttempt.current
  setSearching(true);setSearchError('');G(undefined)
  try{const r=await api('lookup',{query});if(current===searchAttempt.current)G(r.guests)}
  catch(e){if(current===searchAttempt.current)setSearchError((e as Error).message)}
  finally{if(current===searchAttempt.current)setSearching(false)}
 }
 const video=useRef<HTMLVideoElement>(null)
 useEffect(()=>{
  if(!scan||!active)return
  let stream:MediaStream|undefined,live=true
  const stop=()=>stream?.getTracks().forEach(t=>t.stop())
  async function startCamera(){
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
     if(code?.text&&live){stop();start({action:'scan',token:code.text});return}
     await new Promise(r=>setTimeout(r,180))
    }
   }catch{if(live){F('Allow camera access on HTTPS or localhost.');S(false)}stop()}
  }
  startCamera();return ()=>{live=false;stop()}
 },[scan,active])
 const green=['admitted','override'].includes(result?.result||'')
 const heading=green?'Admitted':result?.result==='duplicate'?'Already checked in':result?.result==='expired'?'Pass expired':result?.result==='not today'?'Not valid today':result?.result==='wrong event'?'Pass is for another event':'Pass not valid'
 const detail=result?.result==='override'?'Manual entry recorded. Compare the attendee with their selfie.':green?'Compare the selfie with the guest before letting them through.':result?.result==='duplicate'?'This pass has already been used.':result?.result==='not today'?'Ask to see a pass for the current event day.':'Check the pass or ask a lead for help. Do not admit.'

 return <section className="panel narrow gate-station"><span className="dash-label">Entry desk</span><h2>{lead?'Manual entry':'Gate scanner'}</h2><p>{lead?'Find the guest and enter a reason for checking them in without a QR code.':'Scan a pass with the rear camera or upload a QR image. Match the photo to the guest.'}</p>
 {!lead&&<>
 {scan&&<div className="camera-frame gate-camera"><video playsInline muted ref={video} aria-label="Live gate camera"/><span className="gate-guide" aria-hidden="true"/></div>}<button className="primary gate-primary" disabled={blocked} onClick={()=>{if(check.active()||decodeLock.current)return;S(!scan);F('');R(null)}}><ScanLine/>{scan?'Stop camera':'Scan pass'}</button>
 <label className="gate-upload">Or scan a QR image<input type="file" disabled={blocked} accept="image/*" onChange={async e=>{
  const f=e.target.files?.[0];e.target.value=''
  if(!f||!active||decodeLock.current||check.active())return
  decodeLock.current=true
  const generation=++decoder.current
  setDecoding(true);S(false);R(null);F('')
  try{
   const [code]=await (await codec()).readBarcodes(f,{formats:['QRCode']})
   if(generation!==decoder.current)return
   if(!code?.text){F('No QR code found. Try a clear image of the entry pass.');return}
   start({action:'scan',token:code.text})
  }catch{if(generation===decoder.current)F('Cannot read this image. Try a different photo.')}
  finally{if(generation===decoder.current){decodeLock.current=false;setDecoding(false)}}
 }}/></label></>}
  {checking&&<p role="status" className="gate-checking">Checking pass…</p>}
 {unconfirmed&&<section className="panel gate-recheck" aria-label="Check-in not confirmed"><b role="status">Check-in not confirmed. Hold the guest until the result is confirmed.</b><div className="actions"><button className="primary" onClick={()=>void check.retry(send,R)}>Recheck</button><button className="soft" onClick={()=>check.discard()}>Discard and start over</button></div></section>}
 {(error||check.error)&&<p className="capture-error" role="alert">{error||check.error}</p>}
 {result&&<section role="status" className={'result gate-verdict '+(green?'green':'red')}><span className="gate-verdict-kicker">{green?'ACCEPTED':'STOP'}</span><h2>{heading}</h2>{result.name&&<b className="gate-guest">{result.name}</b>}{result.image&&<img className="photo" src={result.image} alt="Compare with attendee"/>}<p>{detail}</p></section>}
 <section className="gate-lookup" aria-label="Attendee lookup"><h3>{lead?'Find an attendee':'Can’t open a pass?'}</h3>
 <form onSubmit={lookup}><label>Attendee name or pass reference<input name="query" required minLength={2} maxLength={120} placeholder="e.g. Ada Lovelace or last 6 characters" autoComplete="off"/></label><button className="soft" disabled={searching}>{searching?'Finding attendee…':'Find attendee'}</button></form>
 {searchError&&<p className="capture-error" role="alert">{searchError}</p>}
 {guests?.length===0&&<p role="status">No matching attendees.</p>}{guests?.map(g=><div className="gate-lookup-result" key={g.id}><p><b>{g.name}</b> · …{g.id.slice(-6)}<br/><small>{g.checked_in?'Already checked in':'Not checked in'}</small></p>
 {lead&&!g.checked_in&&<form onSubmit={e=>{e.preventDefault();start({action:'override',id:g.id,reason:String(new FormData(e.currentTarget).get('reason')||'')})}}><label>Required override reason<input required name="reason" maxLength={120} disabled={blocked} placeholder="Why is a manual entry needed?"/></label><button className="primary" disabled={blocked}>Allow entry and log reason</button></form>}
 </div>)}
 {!lead&&!!guests?.length&&<small>To admit someone without a QR code, ask a lead to confirm their identity and log a manual entry.</small>}
 </section>
 </section>}
