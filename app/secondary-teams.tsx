'use client'
import {useEffect,useRef,useState} from 'react'
import {DashTop} from './dashboards'
type Api=(action:string,body?:Record<string,unknown>)=>Promise<any>
type Request={id:string,team:string,reason:string,status:'pending'|'approved'|'rejected',name?:string,primary?:string}
type State={primary:string,teams:string[],requests:Request[]}
export function SecondaryTeams({api,organizer}:{api:Api,organizer:boolean}){
 const [data,setData]=useState<State|null>(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false)
 const latest=useRef(api);latest.current=api
 useEffect(()=>{let live=true;const refresh=()=>latest.current('team_extra_state').then(x=>{if(live)setData(x)}).catch(e=>{if(live)setError(e.message)});void refresh();const timer=setInterval(refresh,7000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh)}},[])
 async function act(action:string,details:Record<string,unknown>,success:string){
  if(busy)return
  setBusy(true);setError('');setNotice('')
  try{await latest.current(action,details);setNotice(success);setData(await latest.current('team_extra_state'))}
  catch(e){setError((e as Error).message)}
  finally{setBusy(false)}
 }
 const active=data?.requests.some(r=>r.status==='pending'||r.status==='approved')
 return <section className={organizer?'dash-panel secondary-teams':'dashboard secondary-teams'} aria-label={organizer?'Second-team approvals':'My teams'}>
  {organizer?<h3>Second-team approvals</h3>:<DashTop label="Coordinator workspace" title="My teams" description="You belong to one team unless the organizer approves an exception."/>}
  {!data&&!error&&<p role="status">Loading team requests…</p>}{error&&<p className="expense-message" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {data&&<>
   {!organizer&&<div className="dash-panel"><h3>Primary team</h3><b>{data.primary}</b>
   {!active&&(data.teams.length?<form onSubmit={e=>{e.preventDefault();void act('team_extra_request',Object.fromEntries(new FormData(e.currentTarget)),'Second-team request sent.')}}>
    <label>Additional team<select required defaultValue="" name="team"><option value="">Choose a team</option>{data.teams.map(t=><option key={t}>{t}</option>)}</select></label>
    <label>Why do you need to join?<textarea name="reason" required maxLength={400} placeholder="Explain what you’ll help with on this team."/></label>
    <button className="primary" disabled={busy}>Request second team</button>
   </form>:<p>No other event teams are available.</p>)}</div>}
   {data.requests.length?data.requests.map(r=><article className="dash-panel" key={r.id}>
    <div className="row"><b>{organizer?r.name+' → '+r.team:r.team}</b><small className="tag">{r.status==='pending'?'Pending approval':r.status==='approved'?'Approved':'Declined'}</small></div>
    {organizer&&r.primary&&<small>Primary team: {r.primary}</small>}<p>{r.reason}</p>
    {organizer&&r.status==='pending'&&<div className="actions"><button className="primary" disabled={busy} onClick={()=>act('team_extra_decide',{id:r.id,decision:'approved'},'Second team approved.')}>Approve second team</button><button className="soft" disabled={busy} onClick={()=>act('team_extra_decide',{id:r.id,decision:'rejected'},'Second-team request declined.')}>Decline request</button></div>}
   </article>):organizer?<p>No second-team requests yet.</p>:null}
  </>}
 </section>
}
