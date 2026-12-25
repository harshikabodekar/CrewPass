import {readdirSync} from 'node:fs'
const legacy=[
 '20261217_roles_schedule.sql',
 '20261218_event_start_time.sql','20261218_expenses.sql','20261218_profile_avatars.sql','20261218_secondary_teams.sql','20261218_team_reviews.sql',
 '20261219_event_experience.sql','20261219_event_template_clone.sql','20261219_event_updates.sql','20261219_gate_lookup.sql','20261219_guest_invites.sql','20261219_multiday_admissions.sql','20261219_workshops.sql','20261219_z_registration_access.sql',
 '20261220_ai_guard.sql','20261220_retry_operations.sql','20261220_state_pagination.sql'
]
export function orderedMigrations(names){
 const files=names.filter(n=>n.endsWith('.sql'))
 const remaining=new Set(files)
 if(remaining.size!==files.length)throw Error('Duplicate migration filename')
 const result=legacy.map(name=>{if(!remaining.delete(name))throw Error('Missing legacy migration: '+name);return name})
 const next=[...remaining].map(name=>{
  const match=/^(\d{8})0000(\d{2})_[a-z0-9_]+\.sql$/.exec(name)
  if(!match)throw Error('Unrecognized migration filename: '+name)
  return {name,order:Number(match[2])}
 }).sort((a,b)=>a.order-b.order)
 for(let i=0;i<next.length;i++){
  if(next[i].order!==18+i)throw Error('Missing or duplicate migration sequence at '+(18+i))
  result.push(next[i].name)
 }
 return result
}
export function migrationFiles(){
 return orderedMigrations(readdirSync(new URL('../supabase/migrations/',import.meta.url)))
}

