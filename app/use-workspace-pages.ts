'use client'

import {useLayoutEffect,useRef,useState} from 'react'
import {ApiRequestError} from './use-retryable-mutation'

type Row={id:string;[name:string]:any}
type Section='tasks'|'messages'
type Extra={items:Row[];started:boolean;next:string|null;loading:boolean;error:string}
type Extras=Record<Section,Extra>
type Preview={tasks?:Row[];messages?:Row[];statePage?:Record<Section,string|null>;taskCounts?:{total:number;done:number;mine:number};user?:string}
type Api=(action:string,body:Record<string,unknown>,signal?:AbortSignal)=>Promise<any>

function empty():Extras{
 return {tasks:{items:[],started:false,next:null,loading:false,error:''},messages:{items:[],started:false,next:null,loading:false,error:''}}
}
function merge(earlier:Row[],latest:Row[]){
 return [...new Map([...earlier,...latest].filter(row=>typeof row?.id==='string').map(row=>[row.id,row])).values()]
}

export function useWorkspacePages(scope:string,preview:Preview,api:Api,onAccessFailure:()=>void){
 const [stored,setStored]=useState<{scope:string;extra:Extras}>({scope,extra:empty()})
 const previous=useRef<{scope:string;preview:Preview}|null>(null)
 const pending=useRef<Partial<Record<Section,AbortController>>>({})
 const extras=stored.scope===scope?stored.extra:empty()
 const enabled=Boolean(preview.statePage)
 function cancelAll(){for(const request of Object.values(pending.current))request.abort();pending.current={}}
 useLayoutEffect(()=>()=>cancelAll(),[scope])
 useLayoutEffect(()=>{
  const before=previous.current
  previous.current={scope,preview}
  const reduced=before?.scope===scope&&(
   ((preview.taskCounts?.total??0)<(before.preview.taskCounts?.total??0))||
   ((preview.taskCounts?.mine??0)<(before.preview.taskCounts?.mine??0))
  )
  if(!enabled||before?.scope!==scope||reduced){
   cancelAll();setStored({scope,extra:empty()})
   return
  }
  // A newly created row can move an existing row out of the head page. Keep the
  // previous head once older pages are open; latest server data wins on overlap.
  setStored(current=>{
   if(current.scope!==scope)return current
   const extra={...current.extra}
   let changed=false
   for(const section of ['tasks','messages'] as const){
    if(!extra[section].started&&!extra[section].loading)continue
    extra[section]={...extra[section],items:merge(merge(extra[section].items,before.preview[section]||[]),preview[section]||[])}
    changed=true
   }
   return changed?{scope,extra}:current
  })
 },[scope,preview,enabled])
 function next(section:Section){return enabled?(extras[section].started?extras[section].next:preview.statePage?.[section]??null):null}
 function setSection(section:Section,update:(value:Extra)=>Extra){
  setStored(value=>{
   const base=value.scope===scope?value.extra:empty()
   return {scope,extra:{...base,[section]:update(base[section])}}
  })
 }
 async function load(section:Section){
  const cursor=next(section)
  if(!cursor||pending.current[section])return
  const request=new AbortController()
  pending.current[section]=request
  setSection(section,v=>({...v,loading:true,error:''}))
  const current=()=>pending.current[section]===request&&!request.signal.aborted
  try{
   const result=await api('state_page',{section,cursor},request.signal)
   if(!current())return
   if(result.section!==section||!Array.isArray(result.items)||(typeof result.next!=='string'&&result.next!==null)||result.next===cursor)throw Error('Could not load this page. Try again.')
   setSection(section,v=>({...v,items:merge(v.items,result.items),started:true,next:result.next,loading:false,error:''}))
  }catch(error){
   if(!current())return
   if(error instanceof ApiRequestError&&[401,403,404].includes(error.status)){
    cancelAll();setStored({scope,extra:empty()});onAccessFailure()
   }else setSection(section,v=>({...v,loading:false,error:error instanceof Error?error.message:'Could not load this page.'}))
  }finally{if(current())delete pending.current[section]}
 }
 function patchTask(id:string,patch:Record<string,unknown>){
  setSection('tasks',v=>({...v,items:v.items.map(item=>item.id===id?{...item,...patch}:item)}))
 }
 const tasks=merge(extras.tasks.items,(preview.tasks||[])).sort((a,b)=>a.id.localeCompare(b.id))
 const messages=merge(extras.messages.items,(preview.messages||[])).sort((a,b)=>(Date.parse(a.created_at)||0)-(Date.parse(b.created_at)||0)||a.id.localeCompare(b.id))
 return {tasks,messages,next,load,extras,patchTask}
}
