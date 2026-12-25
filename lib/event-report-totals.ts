import {admin,demo,rows} from './store'
import {sameTeam} from './team-progress'

type TeamTotals={team:string;tasks:number;done:number;expenseCount:number;expensePaise:number}
export async function reportTeamTotals(event:string,actor:string,teams:string[]):Promise<TeamTotals[]>{
 if(demo){
  const [taskRows,expenses]=await Promise.all([rows('tasks',{event}),rows('expense_entries',{event})])
  return teams.map(team=>{
   const work=taskRows.filter(t=>sameTeam(t.team,team)),costs=expenses.filter(e=>sameTeam(e.team,team))
   return {team,tasks:work.length,done:work.filter(t=>t.status==='done').length,expenseCount:costs.length,expensePaise:costs.reduce((sum,r)=>sum+Number(r.amount_paise||0),0)}
  })
 }
 const {data,error}=await admin().rpc('event_report_team_totals',{p_event:event,p_actor:actor,p_teams:teams})
 if(error||!Array.isArray(data)||data.length!==teams.length)throw Error('Could not load event report totals')
 for(let i=0;i<teams.length;i++){
  const row=data[i]
  if(!row||row.team!==teams[i]||![row.tasks,row.done,row.expenseCount,row.expensePaise].every(n=>Number.isSafeInteger(n)&&n>=0)||row.done>row.tasks)throw Error('Could not load event report totals')
 }
 return data as TeamTotals[]
}
