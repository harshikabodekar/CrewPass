import type { CSSProperties } from 'react'
import { notFound } from 'next/navigation'
import { ArrowUpRight, CalendarDays, Clock3, MapPin, Ticket } from 'lucide-react'
import { rows } from '../../../lib/store'
import { modeForEvent } from '../../../lib/registration-access.mjs'
import styles from './event.module.css'

export const dynamic = 'force-dynamic'

const text = (value: unknown, size: number) => typeof value === 'string' ? value.trim().slice(0, size) : ''
const color = (value: unknown, fallback: string) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
const publicLogo = (value: unknown) => typeof value === 'string' && value.length <= 800000 && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(value) ? value : ''
const indiaDay = new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' })
const indiaTime = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const toCalendar = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')

function eventDay(value: string) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
 const utc = new Date(value + 'T00:00:00Z')
 return !isNaN(+utc) && utc.toISOString().slice(0, 10) === value
  ? new Date(value + 'T00:00:00+05:30')
  : null
}

function calendarLink(name: string, venue: string, date: string, start: Date | null, endDate?: string) {
 const url = new URL('https://calendar.google.com/calendar/render')
 url.searchParams.set('action', 'TEMPLATE')
 url.searchParams.set('text', name)
 url.searchParams.set('location', venue)
 if (start && !endDate) {
  // No finish time is public; record the start without inventing an event duration.
  const begin = toCalendar(start)
  url.searchParams.set('dates', begin + '/' + begin)
  url.searchParams.set('ctz', 'Asia/Kolkata')
 } else {
  const tomorrow = new Date(new Date((endDate ?? date) + 'T00:00:00Z').getTime() + 86_400_000)
  url.searchParams.set('dates', date.replace(/-/g, '') + '/' + toCalendar(tomorrow).slice(0, 8))
 }
 return url.href
}

export default async function PublicEvent({ params }: { params: Promise<{ id: string }> }) {
 const { id } = await params
 if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound()
 const event = (await rows('events', { id }))[0]
 if (event?.experience?.published !== true) notFound()

 const experience = event.experience
 const name = text(event.name, 120)
 const venue = text(event.venue, 120)
 const description = text(experience.description, 1000)
 const logo = publicLogo(experience.logo)
 const theme = experience.theme
 const primary = color(theme?.primary, '#000021')
 const accent = color(theme?.accent, '#6b7aff')
 const background = color(theme?.background, '#f2f4fa')
 const template = ['festival','sunrise','minimal','night'].includes(theme?.preset) ? theme.preset : 'festival'
 const entryPrice = typeof experience.pricing?.amount==='number' && Number.isFinite(experience.pricing.amount) ? new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(experience.pricing.amount) : ''
 const gate = text(experience.gateLabel,120)
 // Keep the labels on fixed high-contrast light surfaces; brand colors accent decoration.
 const vars = { '--event-primary': primary, '--event-accent': accent, '--event-bg': background } as CSSProperties
 const mode = experience.pricing?.mode ?? 'free'
 const inviteOnly = modeForEvent(event) === 'invite'
 const domainOnly = modeForEvent(event) === 'domains'
 const free = mode === 'free'
 const mixed = mode === 'mixed'
 const date = text(event.date, 10)
 const validDay = eventDay(date)
 const candidateEnd = text(experience.endDate, 10)
 const lastDay = validDay && candidateEnd > date ? eventDay(candidateEnd) : null
 const agenda = experience.publicSchedule === true
  ? (await rows('schedule_items', { event: id })).flatMap(row => {
     const title = text(row.title, 120)
     const starts = new Date(text(row.starts_at, 50))
     const ends = new Date(text(row.ends_at, 50))
     if (!title || isNaN(+starts) || isNaN(+ends) || ends <= starts) return []
     return [{ title, venue: text(row.venue, 120), team: text(row.team, 80), starts, ends }]
    }).sort((a, b) => +a.starts - +b.starts)
  : []
 const schedule = new Map<string, typeof agenda>()
 for (const slot of agenda) {
  const dayLabel = indiaDay.format(slot.starts)
  const sameDay = schedule.get(dayLabel)
  if (sameDay) sameDay.push(slot)
  else schedule.set(dayLabel, [slot])
 }
 const clock = text(event.start_time, 5)
 const start = validDay && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock) ? new Date(date + 'T' + clock + ':00+05:30') : null
 const directions = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(venue)
 const passUrl = '/?event=' + encodeURIComponent(id) + '&join=attendee'

 return <main className={styles.page} style={vars} data-template={template}>
   <div className={styles.frame}>
    <div className={styles.masthead}><div className={styles.brand}><img src="/crewpass-brand.webp" alt="CrewPass" width="1074" height="181"/></div><span>EVENT GUIDE</span></div>
    <section className={styles.poster} aria-labelledby="public-event-title">
     <div className={styles.pattern} aria-hidden="true" />
     <div className={styles.posterBody}>
      {logo && <img className={styles.logo} src={logo} alt="" width={72} height={72}/>}
      <p className={styles.kicker}>YOU&apos;RE INVITED</p>
      <h1 id="public-event-title">{name}</h1>
      <p className={styles.posterVenue}>{venue}</p>
     </div>
    </section>
    <div className={styles.details}>
     <section className={styles.information} aria-labelledby="public-event-about">
      <h2 id="public-event-about">Event details</h2>
      {description && <p className={styles.description}>{description}</p>}
      <dl className={styles.facts}>
       {validDay && <div><dt><CalendarDays aria-hidden="true"/> {lastDay ? "Dates" : "Date"}</dt><dd><time dateTime={date}>{indiaDay.format(validDay)}</time>{lastDay && <> to <time dateTime={candidateEnd}>{indiaDay.format(lastDay)}</time></>}</dd></div>}
       {start && <div><dt><Clock3 aria-hidden="true"/> Starts</dt><dd><time dateTime={start.toISOString()}>{indiaTime.format(start)} IST</time></dd></div>}
       <div><dt><MapPin aria-hidden="true"/> Venue</dt><dd>{venue}</dd></div>
       {gate&&<div><dt>Arrival instructions</dt><dd>{gate}</dd></div>}
      </dl>
      <div className={styles.utilities}>
       {venue && <a href={directions} target="_blank" rel="noopener noreferrer">Directions <ArrowUpRight aria-hidden="true"/></a>}
       {validDay && <a href={calendarLink(name, venue, date, start, lastDay ? candidateEnd : undefined)} target="_blank" rel="noopener noreferrer">Add to Google Calendar <ArrowUpRight aria-hidden="true"/></a>}
      </div>
     </section>
     <aside className={styles.registration} aria-labelledby="public-event-entry">
      <span className={styles.passLabel}><Ticket aria-hidden="true"/> ENTRY PASS</span>
      <h2 id="public-event-entry">{free ? 'See you there.' : mixed ? 'Mixed entry' : 'Paid entry'}</h2>
      {inviteOnly ? <p>Registration is invite-only. Use the private invitation link from the organizer.</p> : free ? <>
        <p>{domainOnly?'Registration is free with a verified email from an approved college or organization.':'Registration is free. Use your attendee account to get a pass or reopen one you already have.'}</p>
        <a className={styles.cta} href={passUrl}>Get or open my pass <ArrowUpRight aria-hidden="true"/></a>
       </> : mixed ? <>
        <p>Eligible students can register free with a verified student email. Paid registration{entryPrice?' ('+entryPrice+')':''} isn&apos;t open yet.</p>
        <a className={styles.cta} href={passUrl}>Verify student email <ArrowUpRight aria-hidden="true"/></a>
       </> : <p>Paid registration{entryPrice?' ('+entryPrice+')':''} isn&apos;t open yet.</p>}
     </aside>
    </div>
    {schedule.size > 0 && <section className={styles.schedule} aria-labelledby="public-event-schedule">
     <h2 id="public-event-schedule">Event schedule</h2>
     <p className={styles.scheduleNote}>All times in IST</p>
     {Array.from(schedule, ([dayLabel, slots]) => <section key={dayLabel}>
      <h3>{dayLabel}</h3>
      <ul className={styles.slots}>
       {slots.map((slot, i) => <li key={slot.starts.toISOString()+':'+i}>
        <div className={styles.slotTime}><time dateTime={slot.starts.toISOString()}>{indiaTime.format(slot.starts)}</time> to <time dateTime={slot.ends.toISOString()}>{indiaTime.format(slot.ends)}</time>{indiaDay.format(slot.ends) !== dayLabel && ' (next day)'}</div>
        <div><strong>{slot.title}</strong><p>{[slot.venue, slot.team].filter(Boolean).join(' | ')}</p></div>
       </li>)}
      </ul>
     </section>)}
    </section>}
   </div>
  </main>
}
