export const keyTeam=(value:unknown)=>String(value??'').trim().toLowerCase()
export const sameTeam=(a:unknown,b:unknown)=>Boolean(keyTeam(a))&&keyTeam(a)===keyTeam(b)
export function teamList(values:unknown[]){
 const unique=new Map<string,string>()
 for(const value of values){
  if(typeof value!=='string')continue
  const team=value.trim().replace(/\s+/g,' ')
  if(team&&team.length<=60&&!unique.has(keyTeam(team)))unique.set(keyTeam(team),team)
 }
 return [...unique.values()]
}
export type Counts={total:number,assigned:number,accepted:number,stuck:number,done:number}
type Task={team?:string,assignee?:string|null,status?:string}
type Member={user:string,team?:string,role?:string,status?:string}
const count=(tasks:Task[]):Counts=>({
 total:tasks.length,assigned:tasks.filter(t=>t.status==='assigned').length,
 accepted:tasks.filter(t=>t.status==='accepted').length,stuck:tasks.filter(t=>t.status==='stuck').length,
 done:tasks.filter(t=>t.status==='done').length
})
export function makeProgress(teams:string[],members:Member[],tasks:Task[],scope?:string){
 const approved=members.filter(m=>m.status==='approved')
 const visibleTeams=scope?(scope.trim()?[scope]:[]):teamList([...teams,...approved.map(m=>m.team),...tasks.map(t=>t.team)])
 return visibleTeams.map(team=>{
  const teamTasks=tasks.filter(t=>sameTeam(t.team,team))
  const crew=approved.filter(m=>sameTeam(m.team,team))
  return {team,crew:crew.length,counts:count(teamTasks),coordinators:crew.filter(m=>m.role==='coordinator').map(m=>({
   id:m.user,counts:count(teamTasks.filter(t=>t.assignee===m.user))
  }))}
 })
}
