'use client'
import {useState} from 'react'
type Row=Record<string,any>
export function EventUpdates({items}:{items:Row[]}){
 if(!items.length)return null
 return <section className="panel" aria-label="Live event updates"><h3>Live event updates</h3><ul>{items.map(x=><li key={x.id}><b>{x.title}</b><p>{x.body}</p></li>)}</ul></section>
}
export function UpdateComposer({api,teams,slots,done}:{api:(action:string,b:Row)=>Promise<unknown>,teams:string[],slots:Row[],done:()=>void}){
 const [audience,setAudience]=useState('participants'),[busy,setBusy]=useState(false),[error,setError]=useState('')
 return <form onSubmit={async e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));setBusy(true);setError('');try{await api('announce',fields);done()}catch(reason){setError(reason instanceof Error?reason.message:'Could not publish this update.')}finally{setBusy(false)}}}>
  <p>The selected group sees your post in CrewPass. No messages are sent outside the app.</p>
  <label>Send to<select value={audience} name="audience" onChange={e=>setAudience(e.target.value)}>
   <option value="participants">All registered participants</option><option value="team">A crew team</option>{slots.length>0&&<option value="session">Confirmed workshop attendees</option>}
  </select></label>
  {audience==='team'&&<label>Crew team<select required name="target" defaultValue=""><option value="">Choose a team</option>{teams.map(x=><option key={x}>{x}</option>)}</select></label>}
  {audience==='session'&&<label>Workshop<select required name="target" defaultValue=""><option value="">Choose a workshop</option>{slots.map(x=><option key={x.id} value={x.id}>{x.title}</option>)}</select></label>}
  <label>Title<input name="title" required maxLength={120} placeholder="Dance final has moved indoors"/></label>
  <label>Update<textarea name="body" required maxLength={600} rows={4} placeholder="Head to the auditorium by 3 PM."/></label>
  {error&&<p role="alert">{error}</p>}<button className="primary" disabled={busy}>Publish in-app update</button>
 </form>
}
