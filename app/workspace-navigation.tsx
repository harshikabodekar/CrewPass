'use client'
import {useEffect,useRef,useState} from 'react'
import {CalendarDays,ChartNoAxesColumnIncreasing,ClipboardList,LayoutGrid,Menu,MessageCircle,ReceiptText,ScanLine,Sparkles,Ticket,Users,X} from 'lucide-react'

type Item={label:string,href?:string,count?:number}
const icons:Record<string,typeof Menu>={Dashboard:LayoutGrid,Board:ClipboardList,Crew:Users,Assistant:Sparkles,Gate:ScanLine,Progress:ChartNoAxesColumnIncreasing,Billing:ReceiptText,'My teams':Users,'Team reviews':MessageCircle,'Entry pass':Ticket,'Get pass':Ticket,Schedule:CalendarDays}
export function WorkspaceNavigation({items,active,participant=false,change}:{items:Item[],active:string,participant?:boolean,change:(view:string)=>void}){
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null)
 const [shown,show]=useState(false)
 useEffect(()=>{
  const query=matchMedia('(max-width:890px)')
  const closeWide=()=>{if(!query.matches&&dialog.current?.open)dialog.current.close()}
  query.addEventListener('change',closeWide)
  return ()=>query.removeEventListener('change',closeWide)
 },[])
 const label=participant?'Participant navigation':'Workspace navigation'
 const quick=participant?items:items.filter(item=>item.label==='Dashboard'||item.label==='Board'||item.label==='Gate'&&!items.some(i=>i.label==='Board'))
 const close=()=>{dialog.current?.close()}
 const render=(item:Item,mobile=false)=>{
  const Icon=icons[item.label]||LayoutGrid
  const isActive=!item.href&&item.label===active
  const contents=<><Icon aria-hidden="true"/><span>{item.label}</span>{!!item.count&&<em aria-hidden="true">{item.count}</em>}</>
  return item.href?<a key={item.label} href={item.href}>{contents}</a>:<button type="button" key={item.label} className={isActive?'active':''} aria-current={isActive?'page':undefined}
   onClick={()=>{if(dialog.current?.open)close();change(item.label);if(mobile)window.scrollTo({top:0,behavior:'instant'})}}>{contents}</button>
 }
 return <>
  <div className="workspace-rail"><div className="rail-title">{participant?'Event guide':'Workspace'}</div><nav aria-label={label}>{items.map(i=>render(i))}</nav></div>
  <div className="workspace-mobile-nav"><nav aria-label={label} data-participant={participant||undefined}>
   {quick.map(i=>render(i,true))}
   {!participant&&<button ref={trigger} type="button" aria-controls="workspace-views" aria-expanded={shown} aria-haspopup="dialog" className={!quick.some(i=>i.label===active)?'active':''}
    onClick={()=>{if(dialog.current&&!dialog.current.open){dialog.current.showModal();show(true)}}}><Menu aria-hidden="true"/><span>Menu</span></button>}
  </nav></div>
  {!participant&&<dialog id="workspace-views" className="workspace-mobile-sheet" ref={dialog} aria-labelledby="workspace-views-title"
   onClose={()=>{show(false);if(trigger.current?.getClientRects().length)trigger.current.focus({preventScroll:true})}}
   onClick={e=>{if(e.target===e.currentTarget)close()}}>
   <div className="workspace-sheet-body"><div className="workspace-sheet-heading"><h2 id="workspace-views-title">Workspace menu</h2><button type="button" aria-label="Close workspace menu" onClick={close}><X aria-hidden="true"/></button></div>
    <nav aria-label="All workspace views">{items.map(i=>render(i,true))}</nav>
   </div>
  </dialog>}
 </>
}
