import assert from 'node:assert/strict'
const base=process.env.CREWPASS_TEST_URL||'http://127.0.0.1:3000'
const profile={name:'Fixture Person',phone:'0000000000'}
let event=''
async function api(role,action,args={},expect=200){
 const r=await fetch(base+'/api',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer demo'+role},body:JSON.stringify({action,event,...args})})
 const json=await r.json();assert.equal(r.status,expect,JSON.stringify(json).slice(0,240));return json
}
event=(await api(0,'create',{...profile,title:'Team tracking fixture',venue:'Test Hall',date:'2030-03-01',methods:['any'],teamNames:'Design, Stage, design'})).id
assert.deepEqual((await api(0,'list')).events.find(x=>x.id===event).teams,['Core','Design','Stage'])
await api(1,'join',{...profile,requestedRole:'lead',team:'Unlisted'},400)
async function request(n,role,team){
 await api(n,'join',{...profile,requestedRole:role,team})
 const r=(await api(n,'state')).member
 assert.equal(r.status,'pending');assert.equal(r.role,role);assert.equal(r.team,team)
 await api(n,'team_progress',{},400)
 await api(n,'approve',{id:r.id,role,team,designation:role},400)
 await api(0,'approve',{id:r.id,role,team,designation:role})
}
await request(1,'lead','Design')
await request(7,'coordinator','Design')
await request(2,'coordinator','Stage')
await api(1,'team_add',{team:'Hospitality'},400)
await api(0,'team_add',{team:'Hospitality'})
await api(0,'team_add',{team:'hospitality'},400)
const due_at='2030-03-01T12:00:00Z'
await api(0,'assign',{tasks:[{title:'Publicity schedule',team:'Design',due_at,assignee:'demo7'},{title:'Sound board',team:'Stage',due_at,assignee:'demo2'}]})
await api(1,'assign',{tasks:[{title:'Cross-team denied',team:'Stage',due_at,assignee:'demo2'}]},400)
await api(1,'assign',{tasks:[{title:'Social cards',team:'Design',due_at,assignee:'demo7'}]})
const orgBefore=await api(0,'state')
await api(1,'status',{id:orgBefore.tasks.find(t=>t.title==='Sound board').id,status:'done'},400)
await api(7,'status',{id:orgBefore.tasks.find(t=>t.title==='Publicity schedule').id,status:'done'})
await api(1,'team_review_add',{team:'Design',body:'Lead cannot post on behalf of Organizer'},400)
await api(7,'team_review_add',{team:'Design',body:'Coordinator cannot post'},400)
await api(0,'team_review_add',{team:'Design',body:'Good handoff to print.'})
await api(0,'team_review_add',{team:'Stage',body:'Check cue timing.'})
const org=await api(0,'team_progress'),lead=await api(1,'team_progress'),coord=await api(7,'team_progress')
assert.equal(org.reports.length,4)
assert.deepEqual(lead.reports.map(x=>x.team),['Design'])
assert.deepEqual(lead.reports[0].coordinators.map(x=>x.id),['demo7'])
assert.equal(org.reports.find(x=>x.team==='Design').coordinators[0].counts.done,1)
assert.equal(lead.reports[0].counts.total,2)
assert.equal(lead.reports[0].counts.done,1)
assert.deepEqual(coord.reports,[])
assert.deepEqual(coord.reviews.map(x=>x.body),['Good handoff to print.'])
assert.deepEqual(lead.reviews.map(x=>x.body),['Good handoff to print.'])
assert.deepEqual(org.reviews.map(x=>x.team).sort(),['Design','Stage'])
await api(4,'team_progress',{},400)
console.log('Team request/approval, organizer-only team setup and reviews, scoped lead access and live task counts passed')

await request(3,'lead','Stage')
await api(1,'team_extra_request',{team:'Stage',reason:'Not a Coordinator'},400)
await api(7,'team_extra_request',{team:'Design',reason:'Already on this team'},400)
await api(7,'team_extra_request',{team:'Stage',reason:'Help with performance cues'})
await api(7,'team_extra_request',{team:'Hospitality',reason:'Third team'},400)
const queue=(await api(0,'team_extra_state')).requests
assert.equal(queue.length,1)
assert.equal(queue[0].status,'pending')
assert.equal(queue[0].primary,'Design')
assert.equal((await api(2,'team_extra_state')).requests.length,0)
await api(7,'team_extra_decide',{id:queue[0].id,decision:'approved'},400)
await api(3,'team_extra_decide',{id:queue[0].id,decision:'approved'},400)
await api(3,'assign',{tasks:[{title:'Pending cannot be assigned',team:'Stage',due_at,assignee:'demo7'}]},400)
assert.deepEqual((await api(7,'team_progress')).reviews.map(x=>x.team),['Design'])
await api(0,'team_extra_decide',{id:queue[0].id,decision:'approved'})
assert.equal((await api(7,'team_extra_state')).primary,'Design')
assert.equal((await api(7,'team_extra_state')).requests[0].status,'approved')
assert.deepEqual((await api(7,'team_progress')).reviews.map(x=>x.team).sort(),['Design','Stage'])
await api(3,'assign',{tasks:[{title:'Stage cue',team:'Stage',due_at,assignee:'demo7'}]})
const stage=(await api(3,'team_progress')).reports[0]
assert.equal(stage.team,'Stage')
assert.equal(stage.coordinators.find(x=>x.id==='demo7').counts.total,1)
assert.equal((await api(0,'team_progress')).reports.find(x=>x.team==='Stage').coordinators.find(x=>x.id==='demo7').counts.total,1)
await api(7,'team_extra_request',{team:'Hospitality',reason:'No third team'},400)
await api(0,'team_extra_decide',{id:queue[0].id,decision:'rejected'},400)
console.log('Extra membership: pending isolation, organizer-only approval, second-team reviews and assignment passed')
