import test from 'node:test'
import assert from 'node:assert/strict'
import {createStateRefresh,stateDelayMs,stateMinIntervalMs,stateRealtimeTables} from '../lib/state-refresh.mjs'

function setup(refresh,overrides={}){
 let visible=true,sequence=0,time=1000
 const timers=new Map()
 const clock={
  now:()=>time,
  schedule(fn,ms){const key=++sequence;timers.set(key,{fn,at:time+ms});return key},
  cancel(key){timers.delete(key)}
 }
 const runner=createStateRefresh({refresh,delay:()=>3000,visible:()=>visible,...clock,...overrides})
 return {
  runner, timers, visible(next){visible=next}, now:clock.now,
  wait(){return [...timers.values()].map(t=>t.at-time)},
  async advance(ms){
   const end=time+ms
   while(true){
    const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0]
    if(!next)break
    time=next[1].at;timers.delete(next[0]);next[1].fn()
    for(let n=0;n<8;n++)await Promise.resolve()
   }
   time=end
  }
 }
}

test('demo retains 3s; live crew jitter is 15–25s and registered attendee stays 45–75s',()=>{
 const samples=[0,.5,1].map(n=>()=>n),attendee={role:'attendee',registered:true}
 assert.deepEqual(samples.map(n=>stateDelayMs(attendee,n)),[45000,60000,75000])
 assert.deepEqual(samples.map(n=>stateDelayMs({role:'lead'},n)),[15000,20000,25000])
 assert.equal(stateDelayMs({...attendee,demo:true}),3000)
 assert.equal(stateDelayMs({role:'attendee'}),10000)
 assert.equal(stateMinIntervalMs(attendee),10000)
 assert.equal(stateMinIntervalMs({...attendee,demo:true}),2500)
 assert.deepEqual(stateRealtimeTables('attendee'),[])
 assert.deepEqual(stateRealtimeTables(''),['memberships'])
 assert.deepEqual(stateRealtimeTables('coordinator'),['tasks','messages','memberships'])
})

test('busy and rapid continuous triggers coalesce with a 2.5s floor',async()=>{
 const completions=[]
 const a=setup(()=>new Promise(resolve=>completions.push(resolve)))
 const first=a.runner.trigger()
 for(let n=0;n<40;n++)assert.equal(a.runner.trigger(true),first)
 await Promise.resolve();assert.equal(completions.length,1)
 completions[0]();await first
 assert.deepEqual(a.wait(),[2500])
 for(let n=0;n<20;n++)await a.runner.trigger(true)
 await a.advance(2499);assert.equal(completions.length,1)
 await a.advance(1);assert.equal(completions.length,2)
 completions[1]();await a.runner.trigger()
 assert.deepEqual(a.wait(),[3000]);a.runner.stop()
})

test('hiding aborts active refresh, and resuming honours the floor',async()=>{
 const requests=[]
 const a=setup(signal=>{requests.push(signal);return Promise.resolve()})
 await a.runner.trigger()
 a.visible(false);await a.runner.visibilityChanged();assert.equal(a.timers.size,0)
 await a.advance(10000);await a.runner.trigger();assert.equal(requests.length,1)
 a.visible(true);await a.runner.visibilityChanged();assert.equal(requests.length,2)
 const b=setup(signal=>{requests.push(signal);return new Promise(()=>{})})
 void b.runner.trigger();await Promise.resolve();const active=requests.at(-1)
 b.visible(false);await b.runner.visibilityChanged();assert.ok(active.aborted)
 b.visible(true);await b.runner.visibilityChanged();assert.deepEqual(b.wait(),[2500])
 b.runner.stop();a.runner.stop()
})

test('repeated errors exponentially back off despite incoming realtime events',async()=>{
 let calls=0,warnings=0
 const a=setup(()=>{calls++;if(calls<4)throw Error('network')},{onError:()=>warnings++})
 await a.runner.trigger();assert.equal(warnings,1);assert.deepEqual(a.wait(),[3000])
 await a.advance(3000);assert.equal(calls,2)
 for(let i=0;i<30;i++)await a.runner.trigger(true)
 assert.deepEqual(a.wait(),[6000])
 await a.advance(6000);assert.equal(calls,3);assert.deepEqual(a.wait(),[12000])
 await a.advance(12000);assert.equal(calls,4);assert.equal(warnings,1)
 assert.deepEqual(a.wait(),[3000]);a.runner.stop()
})

test('mutation pauses abort older reads and explicit read ignores normal interval after release',async()=>{
 const requests=[]
 const a=setup(signal=>new Promise(resolve=>requests.push({signal,resolve})))
 const old=a.runner.trigger()
 await Promise.resolve()
 const one=a.runner.pause(),two=a.runner.pause()
 assert.ok(requests[0].signal.aborted)
 one();await a.runner.trigger();assert.equal(requests.length,1)
 two();assert.deepEqual(a.wait(),[3000])
 const fresh=a.runner.refreshNow()
 await Promise.resolve();assert.equal(requests.length,2)
 requests[0].resolve(); await old
 assert.equal(a.timers.size,0)
 requests[1].resolve(); await fresh
 assert.deepEqual(a.wait(),[3000])
 a.runner.stop();assert.equal(a.timers.size,0)
})
