import {getCountries,getCountryCallingCode,parsePhoneNumberFromString} from 'libphonenumber-js/max'

const countries=getCountries()
const supported=new Set(countries)
const names=new Intl.DisplayNames('en',{type:'region'})
export const phoneCountries=countries.map(code=>({code,name:names.of(code)??code,dial:getCountryCallingCode(code)}))
 .sort((a,b)=>a.name.localeCompare(b.name,'en'))

export function normalizeEventPhone(country,value){
 if(typeof country!=='string'||!supported.has(country))throw Error('Choose a country code.')
 if(typeof value!=='string'||!/^\d{4,15}$/.test(value)||(country==='IN'&&value.length!==10))
  throw Error(country==='IN'?'Enter exactly 10 digits for India, without +91 or a leading zero.':'Enter the local phone number using digits only.')
 const number=parsePhoneNumberFromString(value,{defaultCountry:country,extract:false})
 if(!number||number.country!==country||!number.isValid()||
  (value!==number.nationalNumber&&(country==='IN'||value!==number.formatNational().replace(/\D/g,''))))
  throw Error(country==='IN'?'Enter a valid 10-digit Indian phone number.':'Enter a valid local number for the selected country.')
 return number.number
}

export function eventPhoneInitial(value){
 if(typeof value==='string'&&value.startsWith('+')){
  const number=parsePhoneNumberFromString(value,{extract:false})
  if(number?.country)return {country:number.country,local:String(number.nationalNumber)}
 }
 return {country:'IN',local:typeof value==='string'?value.replace(/\D/g,'').slice(0,15):''}
}
