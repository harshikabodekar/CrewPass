const DAY=86_400_000

export function parseCloneDay(day){
 if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day.startsWith('0000-'))throw Error('Choose a valid start date.')
 const time=Date.parse(day+'T00:00:00.000Z')
 if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==day)throw Error('Choose a valid start date.')
 return time
}
const toDay=time=>new Date(time).toISOString().slice(0,10)
const allowedTheme=t=>Object.fromEntries(['preset','name','primary','accent','background','foreground']
 .filter(key=>typeof t?.[key]==='string').map(key=>[key,t[key]]))

// Build only explicitly allowed rows. The store commits them together in one write.
export function draftClonedEvent(state,{eventId,actor,title,date},newId){
 const member=state.memberships.find(m=>m.event===eventId&&m.user===actor&&m.role==='organiser'&&m.status==='approved')
 const source=state.events.find(e=>e.id===eventId)
 if(!source||!member)throw Error('Only the event organizer can clone this template.')
 const name=typeof title==='string'?title.trim():''
 if(!name||name.length>120)throw Error('Enter a new event name up to 120 characters.')
 const first=parseCloneDay(source.date),start=parseCloneDay(date),delta=start-first
 const old=source.experience??{}
 const end=old.endDate?parseCloneDay(old.endDate):first
 if(end<first||end-first>13*DAY)throw Error('The source has an invalid event date range.')
 const event={
  id:newId(),name,date,venue:source.venue,start_time:source.start_time??null,
  verification_methods:[...source.verification_methods],allowed_email_domains:[...source.allowed_email_domains],teams:[...(source.teams??[])],
  experience:{published:false,publicSchedule:false,pricing:{mode:'free'},theme:allowedTheme(old.theme),
   ...(['any','domains','invite'].includes(old.accessMode)?{accessMode:old.accessMode}:{}),
   description:typeof old.description==='string'?old.description:'',
   logo:typeof old.logo==='string'?old.logo:'',
   gateLabel:typeof old.gateLabel==='string'?old.gateLabel:'',
   ...(end>first?{endDate:toDay(end+delta)}:{})}
 }
 const membership={id:newId(),event:event.id,user:actor,role:'organiser',designation:'Organiser',team:'Core',status:'approved'}
 const slots=state.schedule_items.filter(slot=>slot.event===eventId).map(slot=>({
  id:newId(),event:event.id,title:slot.title,team:slot.team,venue:slot.venue,
  starts_at:new Date(Date.parse(slot.starts_at)+delta).toISOString(),
  ends_at:new Date(Date.parse(slot.ends_at)+delta).toISOString()
 }))
 return {event,membership,slots}
}
