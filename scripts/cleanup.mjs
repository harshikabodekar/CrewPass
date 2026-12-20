import {createClient} from '@supabase/supabase-js'
const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY)
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date())
const {data:events,error}=await db.from('events').select('id,date,experience').lt('date',today)
if(error)throw error
for(const e of events){
 if(typeof e.experience?.endDate==='string'&&e.experience.endDate>=today)continue
 for(;;){
  const {data,error}=await db.from('registrations').select('id,selfie_path').eq('event',e.id).not('selfie_path','is',null).limit(100)
  if(error)throw error
  if(!data.length)break
  if(!process.argv.includes('--apply')){console.log(e.id,'has expired selfies');break}
  const removed=await db.storage.from('selfies').remove(data.map(x=>x.selfie_path))
  if(removed.error)throw removed.error
  const reset=await db.from('registrations').update({selfie_path:null}).in('id',data.map(x=>x.id))
  if(reset.error)throw reset.error
 }
}
