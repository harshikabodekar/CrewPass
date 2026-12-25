'use client'
import {useEffect,useRef,useState} from 'react'
import {ChartNoAxesColumnIncreasing,MessageSquare,Plus,Users} from 'lucide-react'
import {DashTop,Metrics} from './dashboards'
import type {Counts} from '../lib/team-progress'
type Api=(action:string,body?:Record<string,unknown>)=>Promise<any>
type Report={team:string,crew:number,counts:Counts,coordinators:{id:string,name:string,counts:Counts}[]}
type Review={id:string,team:string,body:string,author_name:string,created_at:string}
const fmt=(time:string)=>new Date(time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'})
function Progress({counts,label}:{counts:Counts,label:string}){
 return <div className="track-progress"><b>{counts.total?counts.done+' of '+counts.total+' done':'No tasks assigned'}</b>
 {counts.total>0&&<progress aria-label={label} value={counts.done} max={counts.total}/>}
 <small>{counts.assigned} assigned · {counts.accepted} in progress · {counts.stuck} blocked</small></div>
}
export function TeamProgress({api,organizer,reviewsOnly=false,openAdd}:{api:Api,organizer:boolean,reviewsOnly?:boolean,openAdd?:()=>void}){
 const [reports,setReports]=useState<Report[]>([]),[reviews,setReviews]=useState<Review[]>([]),[teams,setTeams]=useState<string[]>([]),[team,selectTeam]=useState('')
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[saving,setSaving]=useState(false),[notice,setNotice]=useState('')
 const [next,setNext]=useState<string|null>(null),[more,setMore]=useState(false),[reload,setReload]=useState(0)
 const latest=useRef(api),generation=useRef(0),busy=useRef(false),expanded=useRef(false)
 latest.current=api
 const apply=(x:any)=>{setReports(x.reports);setReviews(x.reviews);setTeams(x.teams);setNext(x.reviewNext)}
 useEffect(()=>{
  const id=++generation.current;busy.current=false;expanded.current=false;setMore(false);setLoading(true);setReviews([]);setNext(null)
  async function refresh(first=false){
   if(busy.current||(!first&&(document.hidden||expanded.current)))return
   busy.current=true
   try{const x=await latest.current('team_progress',team?{teamFilter:team}:{});if(id===generation.current){apply(x);setError('')}}
   catch(e){if(id===generation.current)setError((e as Error).message)}
   finally{if(id===generation.current){busy.current=false;setLoading(false)}}
  }
  void refresh(true);const timer=setInterval(()=>void refresh(),20000)
  return()=>{generation.current++;clearInterval(timer)}
 },[team,reload])
 async function loadMore(){
  if(!next||busy.current)return
  const id=generation.current;expanded.current=true;busy.current=true;setMore(true);setError('')
  try{const x=await latest.current('team_review_page',{reviewCursor:next,...(team?{teamFilter:team}:{})})
   if(id===generation.current){setReviews(old=>[...old,...x.reviews.filter((r:Review)=>!old.some(o=>o.id===r.id))]);setNext(x.reviewNext)}}
  catch(e){if(id===generation.current)setError((e as Error).message)}
  finally{if(id===generation.current){busy.current=false;setMore(false)}}
 }
 async function post(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(saving)return
  const form=e.currentTarget;setSaving(true);setError('');setNotice('')
  try{await latest.current('team_review_add',Object.fromEntries(new FormData(form)));form.reset();setNotice('Team review posted.');setReload(n=>n+1)}
  catch(e){setError((e as Error).message)}
  finally{setSaving(false)}
 }
 const selected=team?reports.filter(r=>r.team===team):reports
 const notes=reviews
 return <section className="dashboard team-progress" aria-label={reviewsOnly?'Team reviews':'Team progress'}>
  <DashTop label={organizer?'Organizer':'Your team'} title={reviewsOnly?'Team reviews':organizer?'Team progress':'Coordinator progress'} description={organizer?'See tasks completed by team and coordinator.':reviewsOnly?'Read feedback from the event organizer.':'See what your coordinators have finished and read organizer feedback.'} action={organizer&&openAdd?<button className="primary" onClick={openAdd}><Plus/>Add team</button>:undefined}/>
  {loading&&<p role="status">Loading team progress…</p>}{error&&<p className="expense-message" role="alert">{error}</p>}
  {organizer&&teams.length>0&&<label className="track-filter">Filter by team<select value={team} disabled={loading||more} onChange={e=>selectTeam(e.target.value)}><option value="">All teams</option>{teams.map(t=><option key={t}>{t}</option>)}</select></label>}
  {!reviewsOnly&&!loading&&<div className="track-grid">{selected.map(r=><article className="dash-panel" key={r.team}>
   <div className="row"><h3><Users aria-hidden="true"/>{r.team}</h3><small>{r.crew} approved crew</small></div>
   <Progress counts={r.counts} label={r.team+' completion'}/>
   <h4>Coordinators</h4>{r.coordinators.length?r.coordinators.map(c=><div className="track-person" key={c.id}><strong>{c.name}</strong><Progress counts={c.counts} label={c.name+' completion'}/></div>):<small>No approved coordinators on this team yet.</small>}
  </article>)}</div>}
  <div className="dash-panel">
   <h3><MessageSquare aria-hidden="true"/>Organizer reviews</h3>
   {organizer&&<form onSubmit={post} className="review-form"><label>Review team<select name="team" required defaultValue=""><option value="">Choose a team</option>{teams.map(t=><option key={t}>{t}</option>)}</select></label><label>Review comment<textarea name="body" placeholder="What went well? What should the team improve?" required maxLength={800}/></label><button className="primary" disabled={saving||!teams.length}>Post team review</button></form>}
   {notice&&<p role="status">{notice}</p>}
   {notes.length?notes.map(review=><article className="track-note" key={review.id}><div className="row"><b>{review.team}</b><small>{fmt(review.created_at)} IST</small></div><p>{review.body}</p><small>By {review.author_name}</small></article>):!loading&&<p>No team reviews yet.</p>}
   <div className="row">{next&&<button type="button" className="soft" disabled={more||loading} onClick={()=>void loadMore()}>{more?'Loading…':'Load more reviews'}</button>}<button type="button" className="soft" disabled={loading||more} onClick={()=>setReload(n=>n+1)}>Refresh reviews</button></div>
  </div>
 </section>
}
