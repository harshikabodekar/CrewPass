'use client'
import {useEffect,useState} from 'react'
import {CalendarDays,MapPin} from 'lucide-react'
export const loginRoles=[
 ['attendee','Participant','Live schedule and entry pass'],
 ['lead','Lead','Assign work and manage your team'],
 ['coordinator','Coordinator','Track assignments and crew updates'],
 ['organiser','Organizer','Run the event and manage leads'],
] as const
export const roleName=(role:string)=>loginRoles.find(r=>r[0]===role)?.[1]||({gate:'Gate staff',volunteer:'Volunteer'} as Record<string,string>)[role]||''
export const roleIntent=(raw:string|null)=>loginRoles.some(([id])=>id===raw)?raw||'':''
export type Slot={id:string,title:string,team:string,venue:string,starts_at:string,ends_at:string}
export function Timeline({slots,edit}:{slots:Slot[],edit?:(s:Slot)=>void}){
 const [now,setNow]=useState(0)
 useEffect(()=>{const tick=()=>setNow(Date.now());tick();const timer=setInterval(tick,5000);return()=>clearInterval(timer)},[])
 const ordered=[...slots].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))
 const live=ordered.filter(s=>Date.parse(s.starts_at)<=now&&now<Date.parse(s.ends_at))
 const next=ordered.find(s=>Date.parse(s.starts_at)>now)
 const time=(x:string)=>new Date(x).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'})
 const day=(x:string)=>new Date(x).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',month:'short',day:'numeric'})
 const card=(s:Slot)=><div className="slot-info"><b>{s.title}</b><small><MapPin aria-hidden="true"/>{s.venue} · {s.team}</small><small><CalendarDays aria-hidden="true"/>{day(s.starts_at)} · {time(s.starts_at)}–{time(s.ends_at)} IST</small></div>
 return <section className="panel role-timeline"><h2>Live event schedule</h2><p>Automatically refreshed while this dashboard is open.</p>
 {!ordered.length?<p>No schedule has been published yet.</p>:<>
 <div className="role-metrics"><article><span className="tag schedule-live">Happening now</span>{live.length?live.map(s=><div key={s.id}>{card(s)}</div>):<p>No session live right now.</p>}</article>
 <article><span className="tag schedule-next">Up next</span>{next?<div>{card(next)}</div>:<p>No upcoming session.</p>}</article></div>
 <h3>Full timeline</h3><ol>{ordered.map(s=><li key={s.id}>{card(s)}{edit&&<button onClick={()=>edit(s)}>Edit {s.title}</button>}</li>)}</ol></>}</section>
}
