'use client'
import { useState } from 'react'
import { Download } from 'lucide-react'

type Report={counts:{registered:number,admitted:number},admissionCounts:{day:string,total:number}[],teams:{team:string,tasks:number,done:number,expenseCount:number,expensePaise:number}[]}
export function EventReport({api}:{api:(action:string)=>Promise<Report>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[status,setStatus]=useState('')
 async function exportReport(){
  setBusy(true);setError('');setStatus('')
  try{
   const r=await api('event_report')
   const rows:(string|number)[][]=[
    ['Section','Label','Registered','Checked in','Not yet checked in','Tasks','Done','Expense count','Expense INR'],
    ['Attendance','Unique attendees',r.counts.registered,r.counts.admitted,Math.max(0,r.counts.registered-r.counts.admitted)],
    ...r.admissionCounts.map(x=>['Event day',x.day,'',x.total]),
    ...r.teams.map(t=>['Team',t.team,'','','',t.tasks,t.done,t.expenseCount,(t.expensePaise/100).toFixed(2)])
   ]
   // Neutralize spreadsheet formulas in organizer-entered labels.
   const cell=(value:string|number)=>{const text=String(value);return '"'+(/^[\s]*[=+@-]/.test(text)?"'"+text:text).replaceAll('"','""')+'"'}
   const csv=rows.map(row=>Array.from({length:9},(_,i)=>cell(row[i]??'')).join(',')).join('\r\n')
   const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
   const a=document.createElement('a');a.href=url;a.download='crewpass-event-summary.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
   setStatus('Event summary downloaded.')
  }catch(e){setError(e instanceof Error?e.message:'Could not export this event.')}
  finally{setBusy(false)}
 }
 return <div><button type="button" disabled={busy} onClick={()=>void exportReport()}><Download/>{busy?'Preparing…':'Download event summary CSV'}</button><small>Export attendance by day and team task and expense totals, without attendee names or photos.</small>{error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}</div>
}
