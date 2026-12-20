'use client'
import {useEffect,useState} from 'react'
import {CalendarDays,MapPin} from 'lucide-react'
export const loginRoles=[
 ['attendee','Participant','Live schedule and entry pass'],
 ['lead','Lead','Assign work and manage your team'],
 ['coordinator','Coordinator','Track assignments and crew updates'],
 ['organiser','Organizer','Run the event and manage leads'],
] as const
export const roleName=(role:string)=>loginRoles.find(r=>r[0]===role)?.[1]||({gate:'Gate staff',volunteer:'Coordinator'} as Record<string,string>)[role]||''
export const roleIntent=(raw:string|null)=>loginRoles.some(([id])=>id===raw)?raw||'':''
export type Slot={id:string,title:string,team:string,venue:string,starts_at:string,ends_at:string}
export function Timeline({slots,add,edit}:{slots:Slot[],add?:()=>void,edit?:(s:Slot)=>void}){
 const [now,setNow]=useState(0),[venue,setVenue]=useState(''),[team,setTeam]=useState('')
 useEffect(()=>{const tick=()=>setNow(Date.now());tick();const timer=setInterval(tick,5000);return()=>clearInterval(timer)},[])
 const venues=[...new Set(slots.map(s=>s.venue))].sort(),teams=[...new Set(slots.map(s=>s.team))].sort()
 const ordered=slots.filter(s=>(!venue||s.venue===venue)&&(!team||s.team===team)).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))
 const live=ordered.filter(s=>Date.parse(s.starts_at)<=now&&now<Date.parse(s.ends_at))
 const next=ordered.find(s=>Date.parse(s.starts_at)>now)
 const time=(x:string)=>new Date(x).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'})
 const day=(x:string)=>new Date(x).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',month:'short',day:'numeric'})
 const card=(s:Slot)=><div className="slot-info"><b>{s.title}</b><small><MapPin aria-hidden="true"/>{s.venue} · {s.team}</small><small><CalendarDays aria-hidden="true"/>{day(s.starts_at)} · {time(s.starts_at)}–{time(s.ends_at)} IST</small></div>
 return <section className="panel role-timeline" aria-labelledby={edit?'organizer-live-schedule':'participant-live-schedule'}><div className="schedule-header"><h2 id={edit?'organizer-live-schedule':'participant-live-schedule'} tabIndex={edit?-1:undefined}>Live event schedule</h2>{add&&<button className="primary" onClick={add}>Add schedule item</button>}</div><p>{edit?'Publishing updates the schedule guests see.':'Times and venues may change during the event.'}</p>
 {!!slots.length&&<div className="actions"><label>Venue<select value={venue} onChange={e=>setVenue(e.target.value)}><option value="">All venues</option>{venues.map(v=><option key={v}>{v}</option>)}</select></label><label>Team<select value={team} onChange={e=>setTeam(e.target.value)}><option value="">All teams</option>{teams.map(t=><option key={t}>{t}</option>)}</select></label></div>}
 {!ordered.length?<p>{slots.length?'No sessions match these filters.':'No sessions have been published yet.'}</p>:<>
 <div className="role-metrics"><article><span className="tag schedule-live">Happening now</span>{live.length?live.map(s=><div key={s.id}>{card(s)}</div>):<p>Nothing scheduled right now.</p>}</article>
 <article><span className="tag schedule-next">Up next</span>{next?<div>{card(next)}</div>:<p>No more sessions scheduled.</p>}</article></div>
 <h3>Full timeline</h3><ol className={edit?"agenda-list":undefined}>{ordered.map(s=><li key={s.id}>{edit?<><div className="agenda-time"><time dateTime={s.starts_at}>{time(s.starts_at)}</time><small>{day(s.starts_at)} · IST</small></div><div className="agenda-session"><b>{s.title}</b><small>{s.venue} · {s.team}</small><small>Ends {time(s.ends_at)}</small></div><button onClick={()=>edit(s)} aria-label={'Edit '+s.title}>Edit</button></>:card(s)}</li>)}</ol></>}</section>
}
