'use client'
import {useEffect,useRef,useState} from 'react'
import {Camera,ImagePlus,LockKeyhole,Plus,ReceiptText,X} from 'lucide-react'
import {DashTop,Metrics} from './dashboards'

type Api=(action:string,body?:Record<string,unknown>)=>Promise<any>
type Entry={id:string,title:string,team:string,store_name:string,amount_paise:number,created_at:string,hasReceipt:boolean,hasPayment:boolean}
type Mode='list'|'photo'|'manual'
const money=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(paise/100)
async function resizePhoto(file:File){
 if(file.size>20_000_000)throw Error('Choose a photo smaller than 20 MB.')
 const img=await createImageBitmap(file)
 try{
  const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(img.width,img.height))
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
  const ctx=canvas.getContext('2d')!
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
  for(const q of [.88,.75,.60,.48]){
   const out=canvas.toDataURL('image/jpeg',q)
   if(out.length<1_100_000)return out
  }
  throw Error('Try a smaller, clearer photo.')
 }finally{img.close()}
}
function Attachment({name,value,onChange,onLoading}:{name:string,value:string,onChange:(s:string)=>void,onLoading:(delta:number)=>void}){
 const [error,setError]=useState(''),[loading,setLoading]=useState(false)
 async function pick(file:File|undefined){
  if(!file)return
  setError('');setLoading(true);onLoading(1)
  try{onChange(await resizePhoto(file))}
  catch(e){setError(file.size>20_000_000?(e as Error).message:'Could not open this photo. Try a JPG or PNG image.')}
  finally{setLoading(false);onLoading(-1)}
 }
 return <fieldset className="expense-attachment"><legend>{name}</legend>
  <div className="expense-pickers">
   <label className="expense-picker"><Camera aria-hidden="true"/>Camera<input className="sr-only" type="file" aria-label={'Take '+name.toLowerCase()+' with camera'} accept="image/*" capture="environment" disabled={loading} onChange={e=>{void pick(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/></label>
   <label className="expense-picker"><ImagePlus aria-hidden="true"/>Gallery<input className="sr-only" type="file" aria-label={'Upload '+name.toLowerCase()+' from gallery'} accept="image/*" disabled={loading} onChange={e=>{void pick(e.currentTarget.files?.[0]);e.currentTarget.value=''}}/></label>
  </div>
  {loading&&<small role="status">Preparing photo…</small>}
  {error&&<small role="alert">{error}</small>}
  {value&&<div className="expense-thumb"><img src={value} alt={name+' preview'}/><button type="button" onClick={()=>{onChange('');setError('')}}><X/>Remove {name.toLowerCase()}</button></div>}
 </fieldset>
}
export function Billing({eventName,team,organizer,api}:{eventName:string,team:string,organizer:boolean,api:Api}){
 const [mode,show]=useState<Mode>('list'),[rows,setRows]=useState<Entry[]>([]),[receipt,setReceipt]=useState(''),[payment,setPayment]=useState('')
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[preparing,setPreparing]=useState(0),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const [filter,setFilter]=useState(''),[preview,setPreview]=useState<{url:string,label:string}|null>(null),[previewLoading,setPreviewLoading]=useState(false)
 const [summary,setSummary]=useState({count:0,paise:0}),[teams,setTeams]=useState<string[]>([]),[next,setNext]=useState<string|null>(null),[more,setMore]=useState(false),[reload,setReload]=useState(0)
 const client=useRef(api),generation=useRef(0),pageFlight=useRef(false)
 client.current=api
 useEffect(()=>{
  const id=++generation.current;pageFlight.current=false;setLoading(true);setMore(false);setRows([]);setNext(null);setError('')
  client.current('expense_list',filter?{team:filter}:{}).then(x=>{if(id!==generation.current)return;setRows(x.entries);setNext(x.next);setTeams(x.teams);setSummary({count:x.totalCount,paise:x.totalPaise})})
   .catch(e=>{if(id===generation.current)setError(e.message)}).finally(()=>{if(id===generation.current)setLoading(false)})
  return()=>{generation.current++}
 },[filter,reload])
 const switchTo=(next:Mode)=>{show(next);setError('');setNotice('');setPreview(null);setReceipt('');setPayment('')}
 const visible=rows
 async function loadMore(){
  if(!next||pageFlight.current)return
  pageFlight.current=true;setMore(true);setError('');const id=generation.current
  try{const x=await client.current('expense_list',{cursor:next,...(filter?{team:filter}:{})});if(id!==generation.current)return
   setRows(old=>[...old,...x.entries.filter((r:Entry)=>!old.some(o=>o.id===r.id))]);setNext(x.next);setSummary({count:x.totalCount,paise:x.totalPaise});setTeams(x.teams)
  }catch(e){if(id===generation.current)setError((e as Error).message)}
  finally{if(id===generation.current){pageFlight.current=false;setMore(false)}}
 }
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(saving||preparing)return
  const fields=Object.fromEntries(new FormData(e.currentTarget))
  setError('');setNotice('');setSaving(true)
  try{
   await client.current('expense_create',{...fields,mode,...(mode==='photo'?{receipt,payment}:{})})
   switchTo('list');setFilter('');setNotice('Expense saved.')
   setReload(n=>n+1)
  }catch(e){setError((e as Error).message)}
  finally{setSaving(false)}
 }
 async function openPhoto(id:string,kind:'receipt'|'payment'){
  setError('');setPreview(null);setPreviewLoading(true)
  try{const x=await client.current('expense_photo',{id,kind});setPreview({url:x.url,label:kind==='receipt'?'Bill photo':'Payment screenshot'})}
  catch(e){setError((e as Error).message)}
  finally{setPreviewLoading(false)}
 }
 return <section className="dashboard billing-dashboard" aria-label="Billing workspace">
  <DashTop label="Staff workspace" title="Billing" description={eventName+' · Log expenses and attach receipts. This does not send or collect money.'}/>
  <div className="expense-modes" role="group" aria-label="Billing views">{([['list','Expense history',ReceiptText],['photo','Add bill with photos',Camera],['manual','Manual entry',Plus]] as const).map(([key,label,Icon])=><button key={key} type="button" className={mode===key?'soft':''} aria-pressed={mode===key} disabled={saving||preparing>0} onClick={()=>{if(mode!==key)switchTo(key)}}><Icon aria-hidden="true"/>{label}</button>)}</div>
  {error&&<p className="expense-message" role="alert">{error}</p>}{notice&&<p className="expense-message" role="status">{notice}</p>}
  {mode!=='list'?<form key={mode} className="dash-panel expense-form" onSubmit={submit}>
   <h3>{mode==='photo'?'Record a bill':'Add an expense without a bill'}</h3>
   <div className="expense-fields"><label>Store name<input name="store" required maxLength={120} placeholder="e.g. City Print Shop"/></label><label>Amount (₹)<input name="amount" required inputMode="decimal" placeholder="0.00" maxLength={10}/></label><label>Team tag<input name="team" required maxLength={120} defaultValue={team} placeholder="e.g. Design"/></label><label>Title (optional)<input name="title" maxLength={120} placeholder="e.g. Stage posters"/></label></div>
   {mode==='photo'&&<div className="expense-fields"><Attachment name="Bill photo" value={receipt} onChange={setReceipt} onLoading={d=>setPreparing(n=>n+d)}/><Attachment name="Payment screenshot" value={payment} onChange={setPayment} onLoading={d=>setPreparing(n=>n+d)}/></div>}
   {mode==='photo'&&<small>Bill photo required. Payment screenshot optional. Crop or cover private banking details first.</small>}
   <small><LockKeyhole aria-hidden="true"/>Only you and event organizers can view your submission.</small>
   <button className="primary" disabled={saving||preparing>0||(mode==='photo'&&!receipt)}>{saving?'Saving…':'Save expense'}</button>
  </form>:<>
   <Metrics items={[[organizer?'Event expenses':'My submissions',loading?'—':summary.count],['Recorded total',loading?'—':money(summary.paise)]]}/>
   <div className="dash-panel"><div className="heading row"><h3>{organizer?'Event expense history':'My expense history'}</h3>{teams.length>0&&<select className="compact" aria-label="Filter by team" value={filter} disabled={loading||more} onChange={e=>{setFilter(e.target.value);setPreview(null)}}><option value="">All teams</option>{teams.map(t=><option key={t}>{t}</option>)}</select>}</div>
   {loading?<p role="status">Loading expenses…</p>:visible.length?visible.map(r=><article className="expense-row" key={r.id}><div><b>{r.title}</b><small>{r.store_name} · {r.team} · {new Date(r.created_at).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata'})}</small>{!r.hasReceipt&&<small>Manual entry · no bill attached</small>}</div><strong>{money(r.amount_paise)}</strong>
   {(r.hasReceipt||r.hasPayment)&&<div className="actions">{r.hasReceipt&&<button className="soft" disabled={previewLoading} onClick={()=>openPhoto(r.id,'receipt')}>View bill</button>}{r.hasPayment&&<button className="soft" disabled={previewLoading} onClick={()=>openPhoto(r.id,'payment')}>View payment screenshot</button>}</div>}</article>):!error?<p>No expenses yet. Add a bill or enter an amount and store name.</p>:null}
   {next&&<div className="row"><small role="status">Showing {rows.length} of {summary.count} expenses</small><button type="button" className="soft" disabled={more||loading} onClick={()=>void loadMore()}>{more?'Loading…':'Load more expenses'}</button></div>}
   {error&&!rows.length&&!loading&&<button type="button" className="soft" onClick={()=>setReload(n=>n+1)}>Retry history</button>}
   </div>
   {preview&&<div className="dash-panel expense-preview"><div className="row"><h3>{preview.label}</h3><button title="Close photo" onClick={()=>setPreview(null)}><X/></button></div><img src={preview.url} alt={preview.label} referrerPolicy="no-referrer" onError={()=>{setPreview(null);setError('Could not load the photo. Open it again to refresh the link.')}}/></div>}
  </>}
 </section>
}
