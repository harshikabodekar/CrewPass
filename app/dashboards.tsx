import {Activity,ArrowRight,CalendarDays,CheckCircle2,ClipboardList,Clock3,MapPin,ScanLine,Sparkles,Ticket,Users} from 'lucide-react'
import type {ReactNode} from 'react'

export function WelcomeArt(){
 return <aside className="welcome-art" aria-hidden="true">
  <div className="welcome-index"><Ticket/> CREWPASS <span>EVENT OPERATIONS / 01</span></div>
  <div className="welcome-ticket"><div>ALL ACCESS <Ticket/></div><strong>Showtime.</strong><div>THE CREW MAKES IT HAPPEN.<span className="ticket-barcode"/></div></div>
  <div className="welcome-copy"><p>BUILT FOR EVENT DAY</p><strong>Big events.<br/>Clear roles.</strong><span>One place for the work backstage and the experience out front.</span></div>
 </aside>
}
export function Metrics({items}:{items:[string,string|number][]}){
 return <div className="role-metrics hi-metrics">{items.map(([name,value])=><article key={name}><small>{name}</small><b>{value}</b></article>)}</div>
}
export function DashTop({label,title,description,action}:{label:string,title:string,description:string,action?:ReactNode}){
 return <div className="dash-top"><div><span className="dash-label"><Activity size={14}/>{label}</span><h2>{title}</h2><p>{description}</p></div>{action}</div>
}
type Destination = {title:string,detail:string,icon:typeof Users,go:()=>void}
export function Destinations({items}:{items:Destination[]}){
 return <div className="dash-destinations">{items.map(({title,detail,icon:Icon,go})=><button type="button" key={title} aria-label={title} aria-description={detail} onClick={go}><span className="dash-icon"><Icon/></span><span className="dash-destination-copy"><b>{title}</b><small>{detail}</small></span><ArrowRight className="dash-arrow"/></button>)}</div>
}
type Task={id:string,title:string,team:string,status:string}
export function FocusQueue({tasks,open,empty}:{tasks:Task[],open:(id:string)=>void,empty:string}){
 return tasks.length?<div className="focus-queue">{tasks.slice(0,4).map(task=><button key={task.id} type="button" onClick={()=>open(task.id)}><span className="dash-icon"><ClipboardList/></span><span className="dash-destination-copy"><b>{task.title}</b><small>{task.team} / {task.status}</small></span><ArrowRight className="dash-arrow"/></button>)}</div>:<div className="focus-empty"><CheckCircle2/>{empty}</div>
}
export const NavigationIcons={Board:ClipboardList,Crew:Users,Assistant:Sparkles,Gate:ScanLine,Schedule:CalendarDays,Updates:Clock3,Location:MapPin}