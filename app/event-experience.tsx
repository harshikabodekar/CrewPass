'use client'

import {useId, useRef, useState, type CSSProperties} from 'react'
import './event-experience.css'
import {useSingleFlight} from './use-single-flight'
import {logoData} from './event-logo'

type Theme = {preset: string; name: string; primary: string; accent: string; background: string; foreground: string}
type DraftTheme = Theme & {direction: string}
type Api = (action: string, body: Record<string, unknown>, signal?:AbortSignal) => Promise<{themes?: unknown; theme?: unknown; sample?: boolean}>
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

function parseDraft(value: unknown): DraftTheme {
 if (!value || typeof value !== 'object') throw Error('The theme draft was incomplete. Try again or choose a preset.')
 const t = value as Record<string, unknown>
 const name = typeof t.name === 'string' ? t.name.trim().slice(0,60) : ''
 const {primary,accent,background,foreground} = t
 if (!name || typeof primary !== 'string' || typeof accent !== 'string' || typeof background !== 'string' || typeof foreground !== 'string' || ![primary,accent,background,foreground].every(c=>hex.test(c))) throw Error('The theme draft was incomplete. Try again or choose a preset.')
 const preset=typeof t.preset==='string'&&themes.some(x=>x.preset===t.preset)?t.preset:'festival'
 const direction=typeof t.direction==='string'?t.direction.trim().slice(0,120):''
 if(!direction)throw Error('The theme draft was incomplete. Try again or choose a preset.')
 return {preset,name,primary,accent,background,foreground,direction}
}

function luminance(hexColor:string) {
 const c = [1,3,5].map(i=>parseInt(hexColor.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 return .2126*c[0]+.7152*c[1]+.0722*c[2]
}
function readable(ink:string,paper:string) {
 const a=luminance(ink),b=luminance(paper)
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5 ? ink : (b>.179?'#000000':'#ffffff')
}

function themeStyles(theme:Theme){
 return {'--event-primary':theme.primary,'--event-accent':theme.accent,'--event-bg':theme.background,'--event-fg':readable(theme.foreground,theme.background),'--event-btn-fg':readable('#ffffff',theme.primary),'--event-accent-fg':readable('#141414',theme.accent)} as CSSProperties
}
function ThemePreview({theme,logo,preview,label}:{theme:Theme;logo:string;preview:'page'|'pass';label:string}){
 return <div className={`event-experience-preview event-experience-preview-${preview}`} data-preset={theme.preset} aria-label={label} style={themeStyles(theme)}>
  <div className="theme-preview-masthead"><b>CrewPass</b><small>{preview==='page'?'EVENT GUIDE':'ADMISSION'}</small></div>
  <div className="theme-preview-cover">
   <i aria-hidden="true" className="event-experience-art"/>
   {logo&&/* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="Uploaded event logo" width={40} height={40}/>}
   <small>{preview==='page'?'YOU’RE INVITED':'ENTRY PASS'}</small>
   <strong>Your event name</strong>
   <small>Event date · Venue</small>
  </div>
  <div className="theme-preview-footer">{preview==='page'?<><span>Event details</span><span className="event-experience-sample">Get my pass</span></>:<><span className="theme-preview-qr" aria-hidden="true"/><span><b>Participant pass</b><small>QR preview only</small></span></>}</div>
 </div>
}
export function EventExperienceFields({api,initial,appearanceOnly=false,creating=false}:{api:Api;initial?:Experience;appearanceOnly?:boolean;creating?:boolean}) {
 const id=useId()
 const [theme,setTheme]=useState(initial?.theme||themes.find(t=>t.preset==='night')!), [drafts,setDrafts]=useState<DraftTheme[]>([]),[draftSample,setDraftSample]=useState(false),[selectedDraft,setSelectedDraft]=useState<string|null>(null)
 const [prompt,setPrompt]=useState(''), [draftError,setDraftError]=useState('')
 const draftRequest=useSingleFlight(),draftBusy=draftRequest.busy
 const briefRevision=useRef(0),[requestedBrief,setRequestedBrief]=useState('')
 const [logo,setLogo]=useState(initial?.logo||''), [logoBusy,setLogoBusy]=useState(false), [logoError,setLogoError]=useState('')
 const [pricingMode,setPricingMode]=useState<PricingMode>(initial?.pricing?.mode||'free')
 const [gateway,setGateway]=useState<Gateway>(initial?.pricing?.gateway||'razorpay'), [amount,setAmount]=useState(initial?.pricing?.amount?.toString()||''), [studentDomains,setStudentDomains]=useState(initial?.pricing?.studentDomains?.join(', ')||'')
 const fileInput=useRef<HTMLInputElement>(null)
 const logoAttempt=useRef(0)
 const [published,setPublished]=useState(Boolean(initial?.published))
 const [preview,setPreview]=useState<'page'|'pass'>('page')
 async function draftTheme(more=false){
  const themePrompt=prompt.trim()
  if(themePrompt.length<3||(more&&(!drafts.length||drafts.length>=8)))return
  const request=draftRequest.begin()
  if(!request)return
  const revision=briefRevision.current
  setRequestedBrief(themePrompt);setDraftError('');if(!more){setDrafts([]);setSelectedDraft(null)}
  try{
   const result=await api('theme_draft',{themePrompt,...(more?{previousPalettes:drafts.map(t=>[t.primary,t.accent,t.background])}:{}),...(!appearanceOnly?{event:undefined}:{})},request.signal)
   if(draftRequest.isCurrent(request)&&revision===briefRevision.current){
    if(!Array.isArray(result.themes)||result.themes.length!==2)throw Error('Could not generate two theme options. Try again with a clearer brief.')
    const next=result.themes.map(parseDraft);setDrafts(old=>more?[...old,...next]:next);setDraftSample(result.sample===true)
   }
  }catch(error){
   if(draftRequest.isCurrent(request)&&revision===briefRevision.current)setDraftError(error instanceof Error?error.message:'Could not draft a theme. The built-in presets still work.')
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
   <label>Event logo {creating&&<small>(required)</small>}<input type="file" required={creating&&!logo} aria-busy={logoBusy} aria-describedby={id+'-logo-note'} accept="image/*,.heic,.heif" ref={fileInput} onChange={async e=>{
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
   <small id={id+'-logo-note'}>PNG, JPG, WebP, AVIF or HEIC/HEIF up to 25 MB. Automatically resized on your device.</small>
   {logoBusy&&<small role="status">Preparing your logo.</small>}
   {logoError&&<small role="alert">{logoError}</small>}
   {logo&&<button className="event-experience-clear" type="button" disabled={logoBusy} onClick={()=>{setLogo('');setLogoError('');if(fileInput.current)fileInput.current.value=''}}>Remove logo</button>}
   <input type="hidden" name="logo" value={logo}/>
   <div className="event-experience-swatches" role="group" aria-label="Built-in event themes">
    {themes.map(t=><button key={t.preset} type="button" aria-pressed={theme.name===t.name&&theme.primary===t.primary&&theme.accent===t.accent&&theme.background===t.background} onClick={()=>{setTheme(t);setSelectedDraft(null)}}>
     <span aria-hidden="true" className="event-experience-chip" style={{background:t.primary,borderColor:t.accent}}/>{t.name}
    </button>)}
   </div>
   <details>
    <summary>Fine-tune colors</summary>
    <div className="event-experience-colors">
    <label>Primary color<input type="color" name="primary" value={theme.primary} onChange={e=>{setTheme({...theme,primary:e.target.value});setSelectedDraft(null)}}/></label>
    <label>Accent color<input type="color" name="accent" value={theme.accent} onChange={e=>{setTheme({...theme,accent:e.target.value});setSelectedDraft(null)}}/></label>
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
    <ThemePreview theme={theme} logo={logo} preview={preview} label="Event theme preview"/>
   </div>
   <details>
    <summary>Draft a theme with Gemini (optional)</summary>
    <label>Theme brief<input value={prompt} maxLength={200} placeholder="Ocean, translucent blue glass, soft seafoam" onChange={e=>{briefRevision.current++;setPrompt(e.target.value);setDrafts([]);setSelectedDraft(null);setDraftError('')}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void draftTheme(drafts.length>0)}}}/></label>
    <small>Describe the mood, visual motif and colors. Only this brief and, when generating more, the previous palette colors are sent to Gemini, not your logo or guest data. Nothing changes until you choose a palette.</small>
    <button type="button" disabled={draftBusy||prompt.trim().length<3||drafts.length>=8} aria-busy={draftBusy} onClick={()=>void draftTheme(drafts.length>0)}>{draftBusy?'Drafting two themes…':drafts.length?'Generate more':'Draft palettes'}</button>
    {draftBusy&&<p className="event-experience-draft-status" role="status">{prompt.trim()!==requestedBrief?'Your new brief is ready. Wait for the previous draft to finish, then generate again.':'Creating two options. You can keep editing the brief.'}</p>}
    {draftError&&<small role="alert">{draftError}</small>}
    {drafts.length>0&&<section className="event-experience-draft-results" aria-label="Theme options">
     <div className="event-experience-preview-toolbar"><strong>{draftSample?'Demo samples':'Compare your themes'}</strong><span className="event-experience-visibility-status">Nothing saved yet</span></div>
     <div className="event-experience-preview-tabs" role="group" aria-label="Theme option preview type">
      <button type="button" aria-pressed={preview==='page'} onClick={()=>setPreview('page')}>Event page</button>
      <button type="button" aria-pressed={preview==='pass'} onClick={()=>setPreview('pass')}>Entry pass</button>
     </div>
     <div className="event-experience-draft-grid">{drafts.map((draft,i)=><article className="event-experience-draft-card" key={i+':'+draft.name} data-selected={selectedDraft===String(i)}>
      <div className="event-experience-draft-heading"><small>OPTION {i+1}</small><strong>{draft.name}</strong><p>{draft.direction}</p></div>
      <ThemePreview theme={draft} logo={logo} preview={preview} label={draft.name+' preview'}/>
      <div className="event-experience-palette" aria-label="Palette colors">{[draft.primary,draft.accent,draft.background,draft.foreground].map((color,j)=><span key={j} title={color} style={{background:color}}/>)}</div>
      <button type="button" aria-pressed={selectedDraft===String(i)} aria-label={'Use '+draft.name+' palette'} onClick={()=>{setTheme(draft);setSelectedDraft(String(i))}}>{selectedDraft===String(i)?'Selected':'Use palette'}</button>
     </article>)}</div>
     {drafts.length<8?<button type="button" disabled={draftBusy} onClick={()=>void draftTheme(true)}>{draftBusy?'Generating more…':'Generate 2 more options'}</button>:<small>Eight options ready. Change the brief to start a fresh set.</small>}
    </section>}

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