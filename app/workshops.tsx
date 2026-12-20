'use client'
type Row=Record<string,any>
export function WorkshopBookings({slots,bookings,change,busy}:{slots:Row[],bookings:Row[],change:(slot:string,op:'book'|'cancel')=>void,busy:boolean}){
 const available=slots.filter(s=>Number(s.capacity)>0)
 if(!available.length)return null
 return <section className="panel" aria-label="Workshop bookings"><h3>Workshop bookings</h3>
 <p>Book a workshop or join its waitlist. If a seat opens, it goes to the next person in line.</p>
 {available.map(slot=>{const status=bookings.find(b=>b.slot===slot.id)?.status;const closed=Date.parse(slot.starts_at)<=Date.now();return <div className="row" key={slot.id}>
 <div><b>{slot.title}</b><p>{slot.venue} · {slot.capacity} places{status?' · '+(status==='confirmed'?'Confirmed':'On waitlist'):''}</p></div>
 <button disabled={busy||closed} onClick={()=>change(slot.id,status?'cancel':'book')}>{closed?'Booking closed':status?'Cancel booking':'Reserve or join waitlist'}</button>
 </div>})}
 </section>
}
