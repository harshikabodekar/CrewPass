'use client'
import {useEffect,useRef,useState} from 'react'
import {Check,X} from 'lucide-react'
type Api=(action:string,body?:Record<string,unknown>,signal?:AbortSignal)=>Promise<any>
type Item={id:string;title:string;team:string;requestedAt:string;requester:string;helper:string|null;helperIsMe:boolean;isMine:boolean;canClaim:boolean}

export function TeamHelp({api,target}:{api:Api;target?:string}){
 const [items,setItems]=useState<Item[]>([]),[status,setStatus]=useState(''),[error,setError]=useState('')
 const [loading,setLoading]=useState(true),[pending,setPending]=useState(''),[closed,setClosed]=useState<string[]>([])
 const latest=useRef(api);latest.current=api
 const working=useRef(false),version=useRef(0)
 async function refresh(signal?:AbortSignal){
  const rev=version.current
  try{
   const res=await latest.current('team_help_list',target?{task:target}:{},signal)
   if(!signal?.aborted&&rev===version.current&&!working.current){setItems(res.items);setError('')}
  }catch(e){if(signal?.reason?.name!=='AbortError'&&rev===version.current&&!working.current)setError(signal?.aborted?'Team help is taking too long to load. Try again.':e instanceof Error?e.message:'Could not load team help.')}
  finally{if(signal?.reason?.name!=='AbortError')setLoading(false)}
 }
 useEffect(()=>{
  const abort=new AbortController()
  let reading=false
  const check=async()=>{
   if(reading||working.current||document.hidden)return
   reading=true
   try{await refresh(AbortSignal.any([abort.signal,AbortSignal.timeout(7000)]))}
   finally{reading=false}
  }
  void check()
  const timer=setInterval(()=>void check(),8000)
  document.addEventListener('visibilitychange',check)
  return ()=>{abort.abort();clearInterval(timer);document.removeEventListener('visibilitychange',check)}
 },[target])
 async function respond(item:Item,op:'claim'|'release'){
  if(working.current)return
  working.current=true;version.current++;setPending(item.id);setError('');setStatus('')
  try{
   const result=await latest.current('team_help_respond',{id:item.id,requestedAt:item.requestedAt,op})
   setItems(current=>[...current.filter(x=>x.id!==item.id),...result.items].sort((a,b)=>b.requestedAt.localeCompare(a.requestedAt)))
   setStatus(result.outcome==='claimed'?'You’re helping. Your team can see that help is assigned.':result.outcome==='released'?'The request is open again.':result.outcome==='already_claimed'?'Someone else already claimed this request.':"This request is no longer open.")
  }catch(e){setError(e instanceof Error?e.message:'Could not confirm the response. Refresh to check.')}
  finally{working.current=false;setPending('')}
 }
 const visible=items.filter(x=>!closed.includes(x.id+x.requestedAt))
 return <div className="settings-actions">
  <p>One person can take each request. The task owner stays the same.</p>
  {error&&<p role="alert">{error}</p>}
  {status&&<p role="status">{status}</p>}
  {loading&&!error&&<p role="status">Loading help requests…</p>}
  {!loading&&!error&&!visible.length&&<p>{target?'This request is closed or unavailable to you.':'No open help requests for your team.'}</p>}
  {visible.map(item=><section className="panel" key={item.id+item.requestedAt}>
   <strong>{item.title}</strong>
   <p>{item.isMine?'You marked this task stuck.':item.requester+' marked this task stuck.'} <small>{item.team}</small></p>
   {item.helper?<div role="status">
    <strong>Help assigned</strong>
    <p style={{overflowWrap:'anywhere'}}>Helping: {item.helper}{item.helperIsMe?' (you)':''}</p>
   </div>:<p>Waiting for someone to help</p>}
   <div className="actions">
    {item.helperIsMe?<button type="button" disabled={Boolean(pending)} onClick={()=>void respond(item,'release')}>Release claim</button>:
     !item.helper&&item.canClaim&&<button type="button" className="primary" disabled={Boolean(pending)} onClick={()=>void respond(item,'claim')}><Check aria-hidden="true"/>I can help</button>}
    {!item.isMine&&!item.helperIsMe&&<button type="button" disabled={Boolean(pending)} onClick={()=>setClosed(current=>[...current,item.id+item.requestedAt])}><X aria-hidden="true"/>{item.helper?'Dismiss':'Can’t help'}</button>}
   </div>
  </section>)}
  {!target&&closed.length>0&&<button type="button" onClick={()=>setClosed([])}>Show dismissed requests</button>}
  <button type="button" disabled={Boolean(pending)} onClick={()=>void refresh(AbortSignal.timeout(7000))}>Refresh requests</button>
 </div>
}
