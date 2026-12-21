'use client'

import {useEffect,useId,useRef,useState} from 'react'
import './event-phone.css'
import {eventPhoneInitial,normalizeEventPhone,phoneCountries} from '../lib/event-phone.mjs'

export function EventPhone({initial}:{initial?:string}){
 const id=useId()
 const field=useRef<HTMLInputElement>(null)
 const [phone,setPhone]=useState(()=>eventPhoneInitial(initial))
 const [touched,setTouched]=useState(false)
 const region=phoneCountries.find(region=>region.code===phone.country)
 let error=''
 if(phone.local){
  try{normalizeEventPhone(phone.country,phone.local)}
  catch(e){error=e instanceof Error?e.message:'Enter a valid phone number.'}
 }
 useEffect(()=>{field.current?.setCustomValidity(error)},[error])
 return <fieldset className="event-phone-fields">
  <legend>Organizer phone (required)</legend>
  <label>Country code<select name="phoneCountry" autoComplete="tel-country-code" required value={phone.country}
   onChange={e=>setPhone({...phone,country:e.target.value})}>
   {phoneCountries.map(item=><option key={item.code} value={item.code}>{item.name} (+{item.dial})</option>)}
  </select></label>
  <label>Phone number<input name="phoneLocal" type="tel" inputMode="numeric" autoComplete="tel-national" required
   ref={field} pattern={phone.country==='IN'?'[0-9]{10}':'[0-9]{4,15}'}
   value={phone.local} onChange={e=>setPhone({...phone,local:e.target.value})} onBlur={()=>setTouched(true)}
   aria-describedby={id} aria-invalid={touched&&error?true:undefined}/></label>
  <small id={id}>{(touched&&error)||(phone.country==='IN'?'Enter 10 digits, without +91.':`Enter your local number without +${region?.dial}.`)}</small>
 </fieldset>
}
