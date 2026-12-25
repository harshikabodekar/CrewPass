import {admin,demo,rows,crewMemberships,crewProfiles} from './store'
import {makeProgress,sameTeam} from './team-progress'
import {canonicalRole} from './event-experience.mjs'

export async function teamProgressReports(event:string,actor:string,role:string,ownTeam:string,teams:string[]){
 if(role==='lead'&&!ownTeam.trim())return []
 if(!['organiser','lead'].includes(role))throw Error('Forbidden')
 if(!demo){
  const {data,error}=await admin().rpc('team_progress_totals',{p_event:event,p_actor:actor,p_teams:teams})
  if(error||!Array.isArray(data))throw Error('Could not load team progress totals')
  return data
 }
 const [members,tasks,extras]=await Promise.all([crewMemberships(event),rows('tasks',{event}),rows('coordinator_team_requests',{event,status:'approved'})])
 const roster=members.filter(m=>m.role!=='attendee').map(m=>({user:m.user,role:canonicalRole(m.role),team:m.team,status:m.status}))
 const delegated=extras.flatMap(x=>{const m=roster.find(m=>m.user===x.user&&m.role==='coordinator'&&m.status==='approved');return m&&!sameTeam(m.team,x.team)?[{...m,team:x.team}]:[]})
 const reports=makeProgress(teams,[...roster,...delegated],tasks,role==='lead'?ownTeam:undefined)
 const names=await crewProfiles(reports.flatMap(r=>r.coordinators.map(c=>c.id)))
 return reports.map(r=>({...r,coordinators:r.coordinators.map(c=>({...c,name:names.get(c.id)?.full_name||'Coordinator'}))}))
}

