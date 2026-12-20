const escapeText=(value='')=>String(value).replace(/\\/g,'\\\\').replace(/[\r\n]+/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,')
const compact=(date)=>date.replace(/-/g,'')
const instant=(date)=>date.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
export function ticketCalendar(ticket,now=new Date()){
 const dates=ticket.eligible_days??[]
 const start=dates[0]??ticket.event_date,end=dates.at(-1)??ticket.event_date
 const lines=[
  'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CrewPass//Entry Pass//EN','CALSCALE:GREGORIAN',
  'BEGIN:VEVENT','UID:'+escapeText(ticket.reference||'event')+'@crewpass.app','DTSTAMP:'+instant(now),
  'SUMMARY:'+escapeText(ticket.event_name),'LOCATION:'+escapeText(ticket.venue)
 ]
 if(start===end&&start===ticket.event_date&&ticket.event_time){
  lines.push('DTSTART:'+instant(new Date(start+'T'+ticket.event_time.slice(0,5)+':00+05:30')))
 }else{
  const tomorrow=new Date(Date.parse(end+'T00:00:00Z')+86_400_000).toISOString().slice(0,10)
  lines.push('DTSTART;VALUE=DATE:'+compact(start),'DTEND;VALUE=DATE:'+compact(tomorrow))
 }
 return [...lines,'END:VEVENT','END:VCALENDAR',''].join('\r\n')
}
