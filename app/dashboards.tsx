import {Activity,ArrowRight,CalendarDays,CheckCircle2,ClipboardList,Clock3,MapPin,ScanLine,Sparkles,Ticket,Users} from 'lucide-react'
import type {ReactNode} from 'react'

export function LandingIntro(){
 return <section className="landing-intro" aria-labelledby="landing-title">
  <div className="landing-venue"><div className="landing-heading">
   <h1 id="landing-title">CrewPass</h1>
   <p>Plan events, assign tasks, and check guests in.</p>
   <a className="landing-entry" href="#crewpass-access">Get started<ArrowRight aria-hidden="true"/></a>
  </div><p className="venue-tagline">For the crew behind the event.</p></div>
  <ul className="landing-runbook" aria-label="CrewPass features">
   <li><span className="runbook-step"><Sparkles aria-hidden="true"/></span><span>AI task drafts</span></li>
   <li><span className="runbook-step"><CalendarDays aria-hidden="true"/></span><span>Live schedule</span></li>
   <li><span className="runbook-step"><ScanLine aria-hidden="true"/></span><span>QR passes</span></li>
  </ul>
 </section>
}
export function Metrics({items}:{items:[string,string|number][]}){
 return <div className="role-metrics hi-metrics">{items.map(([name,value])=><article key={name}><small>{name}</small><b>{value}</b></article>)}</div>
}
export function DashTop({label,title,description,action}:{label:string,title:string,description:string,action?:ReactNode}){
 return <div className="dash-top"><div><span className="dash-label">{label}</span><h2>{title}</h2>{description&&<p>{description}</p>}</div>{action}</div>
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