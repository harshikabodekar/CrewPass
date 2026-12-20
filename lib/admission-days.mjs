const dayMs=86_400_000
const isoDay=/^\d{4}-\d{2}-\d{2}$/
function milliseconds(value){
 const t=typeof value==='string'&&isoDay.test(value)?Date.parse(value+'T00:00:00.000Z'):NaN
 if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==value)throw Error('Enter a valid event date.')
 return t
}
export function festivalDays(start,end){
 if(end==null||end==='')return []
 const first=milliseconds(start),last=milliseconds(end)
 const count=(last-first)/dayMs+1
 if(count<1||count>14)throw Error('Choose an end date within 14 event days.')
 if(count===1)return []
 return Array.from({length:count},(_,i)=>new Date(first+i*dayMs).toISOString().slice(0,10))
}
export function selectedAdmissionDays(days,selection){
 if(!days.length||selection==null||selection===''||selection==='all')return null
 if(typeof selection!=='string'||!days.includes(selection))throw Error('Choose an eligible event day.')
 return [selection]
}
export function istDay(now=Date.now()){
 return new Date(now+19_800_000).toISOString().slice(0,10)
}
export function admissionDecision(days,eligible,today,checkedIn,note){
 if(today>days[days.length-1])return 'expired'
 if(!days.includes(today)||eligible&&!eligible.includes(today))return 'not today'
 if(checkedIn)return 'duplicate'
 return note?'override':'admitted'
}
