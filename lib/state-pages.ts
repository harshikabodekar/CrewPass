export const statePageSize=100
export type StateSection='tasks'|'messages'
type Cursor={id:string;at?:string|null}
export class InvalidStateCursor extends Error{
 constructor(){super('This page link is invalid. Reload and try again.');this.name='InvalidStateCursor'}
}
export function readStateCursor(section:StateSection,event:string,raw:string|undefined,demo:boolean):Cursor|undefined{
 if(raw===undefined)return undefined
 if(typeof raw!=='string'||raw.length>768||!/^[A-Za-z0-9_-]+$/.test(raw))throw new InvalidStateCursor()
 try{
  const bytes=Buffer.from(raw,'base64url')
  if(bytes.toString('base64url')!==raw)throw new InvalidStateCursor()
  const value:unknown=JSON.parse(bytes.toString('utf8'))
  if(!Array.isArray(value)||value.length!==(section==='tasks'?4:5)||value[0]!==1||value[1]!==section||value[2]!==event)throw new InvalidStateCursor()
  const id=value[3]
  if(typeof id!=='string'||!(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)||(demo&&section==='tasks'&&/^task[0-9]{1,8}$/.test(id))))throw new InvalidStateCursor()
  if(section==='tasks')return {id}
  const at=value[4]
  if(at!==null&&(typeof at!=='string'||!validTimestamp(at)))throw new InvalidStateCursor()
  return {id,at}
 }catch{throw new InvalidStateCursor()}
}
function validTimestamp(value:string){
 const fields=/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d{1,6})?(?:Z|[+-](\d\d):(\d\d))$/.exec(value)
 if(!fields)return false
 const [year,month,day,hour,minute,second,zoneHour=0,zoneMinute=0]=fields.slice(1).map(x=>x===undefined?0:Number(x))
 const leap=year%4===0&&(year%100!==0||year%400===0)
 const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31]
 return year>0&&month>=1&&month<=12&&day>=1&&day<=days[month-1]&&hour<=23&&minute<=59&&second<=59&&zoneHour<=15&&zoneMinute<=59&&Number.isFinite(Date.parse(value))
}
export function writeStateCursor(section:StateSection,event:string,id:string,at?:string|null):string{
 return Buffer.from(JSON.stringify(section==='tasks'?[1,section,event,id]:[1,section,event,id,at??null])).toString('base64url')
}
type StateRow=Record<string,any>
function timestampMicros(value:string|null|undefined):bigint|null{
 if(!value||!validTimestamp(value))return null
 const fraction=/\.(\d{1,6})/.exec(value)?.[1]??''
 // Date parses milliseconds. Compare the unrounded sub-millisecond remainder as well.
 return BigInt(Date.parse(value))*1000n+BigInt(fraction.padEnd(6,'0').slice(3))
}
function compareId(a:string,b:string){return a<b?-1:a>b?1:0}
function compareMessage(a:StateRow,b:StateRow){
 const left=timestampMicros(a.created_at),right=timestampMicros(b.created_at)
 if(left===right)return compareId(b.id,a.id)
 if(left===null)return 1
 if(right===null)return -1
 return left>right?-1:1
}
const taskFields=['id','event','team','title','description','assignee','due_at','status'] as const
const messageFields=['id','event','task','author','body','created_at'] as const
export function demoStatePage(section:StateSection,rows:StateRow[],event:string,after?:Cursor):StateRow[]{
 const a=section==='tasks'?{id:after?.id}:{id:after?.id,created_at:after?.at}
 const cmp=section==='tasks'?(x:StateRow,y:StateRow)=>compareId(x.id,y.id):compareMessage
 const fields=section==='tasks'?taskFields:messageFields
 return rows.filter(row=>row.event===event&&(!after||cmp(row,a)>0)).sort(cmp).slice(0,statePageSize+1)
  .map(row=>Object.fromEntries(fields.map(key=>[key,row[key]??null])))
}
