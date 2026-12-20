import {admin,demo,rows,writeDemoWorkshop} from './store'
export async function workshopChange(e:string,s:string,actor:string,op:string,seats?:unknown) {
 if(!['capacity','book','cancel'].includes(op)||!/^[\w-]{1,44}$/.test(s))throw Error('Choose a valid workshop.')
 const count=op==='capacity'?Number(seats):null
 if(op==='capacity'&&(!Number.isInteger(count)||count!<1||count!>7000))throw Error('Enter a capacity of 1 to 7,000.')
 if(demo)return {status:writeDemoWorkshop(e,s,actor,op,count)}
 const {data,error}=await admin().rpc('update_workshop',{e,s,actor,op,seats:count})
 if(error)throw Error('Could not update this workshop. Check its capacity, timing and your event access.')
 return {status:data}
}
export async function myWorkshops(event:string,user:string) {
 return (await rows('workshop_bookings',{event,user})).map(({slot,status})=>({slot,status}))
}
