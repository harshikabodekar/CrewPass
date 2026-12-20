export const lookupLimit=10
export const minLookupLength=2
export function cleanLookup(value){
 const result=typeof value==='string'?value.trim().slice(0,120):''
 if(result.length<minLookupLength)throw Error('Enter at least two characters of a name or six characters of a pass reference.')
 return result
}
export function searchDemoAttendees(registrations,profiles,query){
 const needle=cleanLookup(query).toLowerCase()
 const names=new Map(profiles.map(p=>[p.id,p.full_name]))
 return registrations.flatMap(r=>{
  const name=names.get(r.user)
  if(!name||!name.toLowerCase().includes(needle)&&!(needle.length>=6&&r.id.toLowerCase().endsWith(needle)))return []
  return [{id:r.id,name,checked_in:Boolean(r.admitted_at)}]
 }).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)).slice(0,lookupLimit)
}
