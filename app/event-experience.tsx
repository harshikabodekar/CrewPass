'use client'

import {useId, useRef, useState, type CSSProperties} from 'react'
import './event-experience.css'
import {useSingleFlight} from './use-single-flight'

type Theme = {preset: string; name: string; primary: string; accent: string; background: string; foreground: string}
type Api = (action: string, body: Record<string, unknown>, signal?:AbortSignal) => Promise<{theme?: unknown; sample?: boolean}>
type PricingMode = 'free' | 'paid' | 'mixed'
type Gateway = 'razorpay' | 'stripe'
type Experience = {
 published?: boolean; publicSchedule?: boolean; gateLabel?: string; description?: string; logo?: string; endDate?: string; theme?: Theme
 pricing?: {mode?: PricingMode; gateway?: Gateway; amount?: number; studentDomains?: string[]}
}

const themes: Theme[] = [
 {preset:'festival', name:'Festival Lights', primary:'#6725d4', accent:'#e0ff75', background:'#221044', foreground:'#ffffff'},
 {preset:'sunrise', name:'Sunrise', primary:'#8d2c38', accent:'#ffb264', background:'#fff2de', foreground:'#3d1919'},
 {preset:'minimal', name:'Campus Classic', primary:'#105846', accent:'#91e5ce', background:'#edf8f3', foreground:'#172b24'},
 {preset:'night', name:'CrewPass Blue', primary:'#000021', accent:'#6b7aff', background:'#f2f4fa', foreground:'#181a32'}
]
const hex = /^#[0-9a-f]{6}$/i
const pricing: {value:PricingMode; title:string; detail:string}[] = [
 {value:'free',title:'Free',detail:'All eligible attendees register without paying.'},
 {value:'paid',title:'Paid',detail:'Every attendee has the same ticket price.'},
 {value:'mixed',title:'Partly paid',detail:'Verified student-domain emails are free; faculty and other attendees pay.'}
]

function parseDraft(value: unknown): Theme {
 if (!value || typeof value !== 'object') throw Error('The theme draft was incomplete. Try again or choose a preset.')
 const t = value as Record<string, unknown>
 const name = typeof t.name === 'string' ? t.name.trim().slice(0,60) : ''
 const {primary,accent,background,foreground} = t
 if (!name || typeof primary !== 'string' || typeof accent !== 'string' || typeof background !== 'string' || typeof foreground !== 'string' || ![primary,accent,background,foreground].every(c=>hex.test(c))) throw Error('The theme draft was incomplete. Try again or choose a preset.')
 const preset=typeof t.preset==='string'&&themes.some(x=>x.preset===t.preset)?t.preset:'festival'
 return {preset,name,primary,accent,background,foreground}
}

function luminance(hexColor:string) {
 const c = [1,3,5].map(i=>parseInt(hexColor.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 return .2126*c[0]+.7152*c[1]+.0722*c[2]
}
function readable(ink:string,paper:string) {
 const a=luminance(ink),b=luminance(paper)
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5 ? ink : (b>.179?'#000000':'#ffffff')
}

async function logoData(file:File) {
 if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('Choose a PNG, JPG or WebP logo.')
 if (file.size>4_000_000) throw Error('Choose a logo smaller than 4 MB.')
 const logo=await createImageBitmap(file)
 try {
  const scale=Math.min(1,320/Math.max(logo.width,logo.height))
  const canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(logo.width*scale))
  canvas.height=Math.max(1,Math.round(logo.height*scale))
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Could not prepare this logo.')
  ctx.drawImage(logo,0,0,canvas.width,canvas.height)
  const png=canvas.toDataURL('image/png')
  const data=png.length<=140000?png:canvas.toDataURL('image/webp',.78)
  if(!/^data:image\/(png|webp);base64,/.test(data)||data.length>140000)throw Error('This logo is too detailed. Try a smaller image.')
  return data
 }finally{logo.close()}
}

export function EventExperienceFields({api,initial,appearanceOnly=false,creating=false}:{api:Api;initial?:Experience;appearanceOnly?:boolean;creating?:boolean}) {
 const id=useId()
 const [theme,setTheme]=useState(initial?.theme||themes.find(t=>t.preset==='night')!), [draft,setDraft]=useState<(Theme&{sample?:boolean})|null>(null)
 const [prompt,setPrompt]=useState(''), [draftError,setDraftError]=useState('')
 const draftRequest=useSingleFlight(),draftBusy=draftRequest.busy
 const [logo,setLogo]=useState(initial?.logo||''), [logoBusy,setLogoBusy]=useState(false), [logoError,setLogoError]=useState('')
 const [pricingMode,setPricingMode]=useState<PricingMode>(initial?.pricing?.mode||'free')
 const [gateway,setGateway]=useState<Gateway>(initial?.pricing?.gateway||'razorpay'), [amount,setAmount]=useState(initial?.pricing?.amount?.toString()||''), [studentDomains,setStudentDomains]=useState(initial?.pricing?.studentDomains?.join(', ')||'')
 const fileInput=useRef<HTMLInputElement>(null)
 const logoAttempt=useRef(0)
 const [published,setPublished]=useState(Boolean(initial?.published))
 const [preview,setPreview]=useState<'page'|'pass'>('page')
 const styles={
  '--event-primary':theme.primary, '--event-accent':theme.accent, '--event-bg':theme.background,
  '--event-fg':readable(theme.foreground,theme.background), '--event-btn-fg':readable('#ffffff',theme.primary),
  '--event-accent-fg':readable('#141414',theme.accent)
 } as CSSProperties
 async function draftTheme(){
  const themePrompt=prompt.trim()
  if(!themePrompt)return
  const request=draftRequest.begin()
  if(!request)return
  setDraftError('');setDraft(null)
  try{
   const result=await api('theme_draft',{themePrompt,...(!appearanceOnly?{event:undefined}:{})},request.signal)
   if(draftRequest.isCurrent(request))setDraft({...parseDraft(result.theme),sample:result.sample===true})
  }catch(error){
   if(draftRequest.isCurrent(request))setDraftError(error instanceof Error?error.message:'Could not draft a theme. The built-in presets still work.')
  }finally{draftRequest.finish(request)}
 }
 return <div className="event-experience">
  <fieldset>
   <legend>Event page and branding</legend>
   <div className="event-experience-intro"><span>ATTENDEE VIEW</span><p>Set what guests see when they open the event link and get their pass.</p></div>
   {!appearanceOnly&&<><label>Last event day (optional)<input type="date" name="endDate" defaultValue={initial?.endDate} aria-describedby={id+'-last-day'}/></label>
   <small id={id+'-last-day'}>Leave blank for a single-day event. Otherwise, choose the final day attendees can enter.</small></>}
   <label>Event description {creating&&<small>(required)</small>}<textarea name="description" required={creating} defaultValue={initial?.description} rows={3} maxLength={1600} placeholder="Tell attendees what to expect, what to bring and where to enter."/></label>
   <div className="event-experience-visibility">
    <strong>Sharing</strong>
    <label className="event-experience-check"><input name="published" type="checkbox" value="true" checked={published} onChange={e=>setPublished(e.target.checked)} aria-describedby={id+'-publish-note'}/> Make the event page public</label>
    <small id={id+'-publish-note'}>Anyone with the link can see the public event page. Crew and guest records stay private.</small>
    <label className="event-experience-check"><input name="publicSchedule" type="checkbox" value="true" defaultChecked={initial?.publicSchedule} aria-describedby={id+'-schedule-note'}/> Show the live schedule on the public page</label>
    <small id={id+'-schedule-note'}>Only published schedule entries appear, and only on a public page.</small>
   </div>
   <label>Entry gate or arrival instructions<input name="gateLabel" maxLength={120} defaultValue={initial?.gateLabel} placeholder="Gate 2, next to the main auditorium"/></label>
   <div className="event-experience-subheading"><strong>Visual identity</strong><small>{creating?'Add your event logo. A preset theme is selected for you.':'Choose a starting look. Make it yours with a logo or custom colors.'}</small></div>
   <label>Event logo {creating&&<small>(required)</small>}<input type="file" required={creating&&!logo} aria-busy={logoBusy} aria-describedby={id+'-logo-note'} accept="image/png,image/jpeg,image/webp" ref={fileInput} onChange={async e=>{
    const input=e.currentTarget,file=input.files?.[0]
    if(!file)return
    const attempt=++logoAttempt.current
    if(creating)setLogo('')
    input.setCustomValidity('Wait for the logo to finish processing.')
    setLogoBusy(true);setLogoError('')
    try{const next=await logoData(file);if(attempt===logoAttempt.current)setLogo(next)}
    catch(error){
     if(attempt!==logoAttempt.current)return
     setLogoError(error instanceof Error?error.message:'Could not read the logo.');input.value=''
    }
    finally{if(attempt===logoAttempt.current){input.setCustomValidity('');setLogoBusy(false)}}
   }}/></label>
   <small id={id+'-logo-note'}>PNG, JPG or WebP up to 4 MB. The image is resized on your device.</small>
   {logoBusy&&<small role="status">Preparing your logo.</small>}
   {logoError&&<small role="alert">{logoError}</small>}
   {logo&&<button className="event-experience-clear" type="button" disabled={logoBusy} onClick={()=>{setLogo('');setLogoError('');if(fileInput.current)fileInput.current.value=''}}>Remove logo</button>}
   <input type="hidden" name="logo" value={logo}/>
   <div className="event-experience-swatches" role="group" aria-label="Built-in event themes">
    {themes.map(t=><button key={t.preset} type="button" aria-pressed={theme.preset===t.preset} onClick={()=>setTheme(t)}>
     <span aria-hidden="true" className="event-experience-chip" style={{background:t.primary,borderColor:t.accent}}/>{t.name}
    </button>)}
   </div>
   <details>
    <summary>Fine-tune colors</summary>
    <div className="event-experience-colors">
    <label>Primary color<input type="color" name="primary" value={theme.primary} onChange={e=>setTheme({...theme,primary:e.target.value})}/></label>
    <label>Accent color<input type="color" name="accent" value={theme.accent} onChange={e=>setTheme({...theme,accent:e.target.value})}/></label>
    </div>
   </details>
   <input type="hidden" name="preset" value={theme.preset}/>
   <input type="hidden" name="background" value={theme.background}/>
   <input type="hidden" name="foreground" value={readable(theme.foreground,theme.background)}/>
   <input type="hidden" name="themeName" value={theme.name}/>
   <div className="event-experience-review">
    <div className="event-experience-preview-toolbar">
     <strong>Live design preview</strong>
     <span className="event-experience-visibility-status">{published?'Public when saved':'Private when saved'}</span>
    </div>
    <div className="event-experience-preview-tabs" role="group" aria-label="Preview type">
     <button type="button" aria-pressed={preview==='page'} onClick={()=>setPreview('page')}>Event page</button>
     <button type="button" aria-pressed={preview==='pass'} onClick={()=>setPreview('pass')}>Entry pass</button>
    </div>
    <div className={`event-experience-preview event-experience-preview-${preview}`} aria-label="Event theme preview" style={styles}>
     {logo&&/* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="Uploaded event logo" width={48} height={48}/>}
     <small>{preview==='page'?'EVENT PAGE':'ENTRY PASS'} / {theme.name}</small>
     <strong>Your event name</strong>
     <span className="event-experience-sample">{preview==='page'?'Get my pass':'Participant pass'}</span>
     <i aria-hidden="true" className="event-experience-art"/>
    </div>
   </div>
   <details>
    <summary>Draft a theme with Gemini (optional)</summary>
    <label>Theme brief<input disabled={draftBusy} value={prompt} maxLength={200} placeholder="Sunrise festival, warm coral, paper textures" onChange={e=>{setPrompt(e.target.value);setDraft(null);setDraftError('')}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void draftTheme()}}}/></label>
    <small>Only this brief is sent to Gemini. No logo or guest data is sent. A draft changes nothing until you use it.</small>
    <button type="button" disabled={draftBusy||!prompt.trim()} onClick={()=>void draftTheme()}>{draftBusy?'Drafting.':'Draft palette'}</button>
    {draftError&&<small role="alert">{draftError}</small>}
    {draft&&<div className="event-experience-draft">
     <span>{draft.sample?'Demo sample: ':undefined}{draft.name} <span aria-hidden="true" className="event-experience-chip" style={{background:draft.primary,borderColor:draft.accent}}/></span>
     <button type="button" onClick={()=>{setTheme(draft);setDraft(null)}}>Use palette</button>
    </div>}
   </details>
  </fieldset>
  {!appearanceOnly&&<fieldset>
   <legend>Admission and pricing</legend>
   <div className="event-experience-intro"><span>REGISTRATION</span><p>Choose who can register for free and set up any future ticket price.</p></div>
   <div className="event-experience-options">
    {pricing.map(x=><label key={x.value} className={pricingMode===x.value?'is-selected':undefined}><input type="radio" name="pricingMode" value={x.value} checked={pricingMode===x.value} onChange={()=>setPricingMode(x.value)}/><span><strong>{x.title}</strong><small>{x.detail}</small></span></label>)}
   </div>
   {pricingMode!=='free'&&<>
    <div className="event-experience-colors">
     <label>Ticket amount (INR)<input required name="amount" type="number" min="1" step="0.01" max="50000" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
     <label>Preferred gateway<select name="gateway" value={gateway} onChange={e=>setGateway(e.target.value as Gateway)}><option value="razorpay">Razorpay</option><option value="stripe">Stripe</option></select></label>
    </div>
    <div className="event-experience-note"><strong>Paid checkout is off</strong><small>The gateway and amount are saved as settings only. No one can pay or be charged.{pricingMode==='mixed'?' Eligible students can still register for free.':''}</small></div>
   </>}
   {pricingMode==='mixed'&&<>
    <label>Student-only email domains<input required name="studentDomains" value={studentDomains} onChange={e=>setStudentDomains(e.target.value)} maxLength={1000} placeholder="students.college.edu"/></label>
    <small>Separate multiple domains with commas. Use domains issued only to students, not ones shared by faculty.</small>
   </>}
   <small>Faculty or guest admission never grants crew or organizer access.</small>
  </fieldset>}
 </div>
}