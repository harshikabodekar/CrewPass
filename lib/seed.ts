export function seed(){
 const event='11111111-1111-4111-8111-111111111111'
 const names=['Aditi Sen','Kabir Shah','Mira Rao','Dev Das','Riya Roy','Tara Jain','Om Patil','Isha Kale']
 const teams=['Core','Production','Stage','Entry','Audience','Design','Stage','Production']
 const roles=['organiser','lead','coordinator','gate','attendee','coordinator','coordinator','coordinator']
 const profiles=names.map((full_name,i)=>({id:'demo'+i,full_name,phone:'+91000000000'+i,email:'demo'+i+'@example.test'}))
 const memberships=profiles.map(({id},i)=>({id,event,user:id,team:teams[i],role:roles[i],designation:['Event director','Production lead','Stage manager','Gate staff','Guest','Designer','Runner','Event coordinator'][i],status:i===6?'pending':'approved'}))
 const tasks=['Confirm sound check','Print crew badges','Set up the green room','Collect stage backdrop','Brief the gate team','Approve the festival artwork'].map((title,i)=>({id:'task'+i,event,title,team:teams[[2,5,2,2,3,5][i]],description:'',assignee:'demo'+[2,5,2,2,1,5][i],status:['accepted','assigned','assigned','stuck','done','done'][i],due_at:new Date(Date.now()+[2,4,6,-1,-3,-4][i]*3600000).toISOString()}))
 const start=Date.now();const schedule_items=[['Welcome and sound check','Stage','Main Lawn',-15,15],['Dance showcase','Dance','Main Stage',15,45],['Art exhibit','Design','Exhibition Hall',45,90]].map(([title,team,venue,begin,end],i)=>({id:'slot'+i,event,title,team,venue,starts_at:new Date(start+Number(begin)*60000).toISOString(),ends_at:new Date(start+Number(end)*60000).toISOString()}));
 return {profiles,memberships,tasks,schedule_items,events:[{id:event,name:'Anantam 2027',venue:'Main Lawn, PCU Pune',start_time:'10:00',date:new Date(Date.now()+7*86400000).toISOString().slice(0,10),verification_methods:['any'],allowed_email_domains:[],teams:[...new Set(teams)]}],registrations:[],messages:[],entry_logs:[]}
}
