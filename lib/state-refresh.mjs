const CREW=new Set(['organiser','lead','coordinator','gate'])
const SECOND=1_000
const idle=()=>Promise.resolve()
const noop=()=>{}

/** @param {()=>number} random */
const sample=random=>{const n=Number(random());return Number.isFinite(n)?Math.max(0,Math.min(1,n)):.5}

export function stateDelayMs({demo=false,role='',registered=false}={},random=Math.random){
 if(demo)return 3*SECOND
 if(role==='attendee'&&registered)return Math.round((45+30*sample(random))*SECOND)
 if(CREW.has(role))return Math.round((15+10*sample(random))*SECOND)
 return 10*SECOND
}

export function stateMinIntervalMs({demo=false,role='',registered=false}={}){
 return !demo&&role==='attendee'&&registered?10*SECOND:2500
}

export function stateRealtimeTables(role){
 if(CREW.has(role))return ['tasks','messages','memberships']
 if(role==='attendee')return []
 return ['memberships']
}

/**
 * Background work respects both the elapsed interval and failure backoff.
 * An explicit post-mutation read can supersede an old background snapshot.
 * @param {{
 *  refresh:(signal:AbortSignal)=>unknown, delay:()=>number, minInterval?:()=>number,
 *  visible?:()=>boolean, now?:()=>number, schedule?:(fn:()=>void,ms:number)=>any,
 *  cancel?:(timer:any)=>void, onError?:(error:unknown)=>void
 * }} options
 */
export function createStateRefresh({
 refresh,delay,minInterval=()=>2500,visible=()=>true,now=Date.now,
 schedule=(fn,ms)=>setTimeout(fn,ms),cancel=id=>clearTimeout(id),onError=noop
}){
 let timer=null,dueAt=Infinity,active=null,queued=false,stopped=false,holds=0
 let lastStarted=-Infinity,backoffUntil=-Infinity,failures=0
 const canRun=()=>!stopped&&!holds&&visible()
 const eligibleAt=()=>Math.max(lastStarted+minInterval(),backoffUntil)
 function clear(){
  if(timer!==null){cancel(timer);timer=null}
  dueAt=Infinity
 }
 function abandon(){
  const previous=active
  active=null
  previous?.controller.abort()
 }
 function arm(at){
  if(!canRun()||dueAt<=at)return
  clear()
  dueAt=at
  timer=schedule(()=>{timer=null;dueAt=Infinity;void trigger()},Math.max(0,at-now()))
 }
 function armRegular(){
  arm(Math.max(now()+delay(),eligibleAt()))
 }
 function start(intentional){
  clear()
  const request={controller:new AbortController(),promise:Promise.resolve()}
  active=request
  lastStarted=now()
  request.promise=Promise.resolve().then(()=>{
   if(active===request&&!request.controller.signal.aborted)return refresh(request.controller.signal)
  }).then(()=>{
   if(active===request){failures=0;backoffUntil=-Infinity}
  }).catch(error=>{
   if(active!==request||request.controller.signal.aborted)return
   failures++
   backoffUntil=now()+Math.min(60*SECOND,Math.max(3*SECOND,minInterval())*2**Math.min(5,failures-1))
   if(intentional)throw error
   if(failures===1)onError(error)
  }).finally(()=>{
   if(active!==request)return
   active=null
   if(!canRun())return
   if(queued){queued=false;arm(Math.max(now(),eligibleAt()));return}
   armRegular()
  })
  return request.promise
 }
 function trigger(queueIfBusy=false){
  if(!canRun())return idle()
  if(active){
   if(queueIfBusy)queued=true
   return active.promise
  }
  const at=eligibleAt()
  if(at>now()){arm(at);return idle()}
  queued=false
  return start(false)
 }
 function refreshNow(){
  if(!canRun())return idle()
  if(active){abandon()}
  queued=false
  return start(true)
 }
 function visibilityChanged(){
  if(stopped)return idle()
  if(visible())return trigger()
  clear();queued=false;abandon()
  return idle()
 }
 function pause(){
  if(stopped)return noop
  holds++
  if(holds===1){clear();queued=false;abandon()}
  let released=false
  return ()=>{
   if(released)return
   released=true
   holds--
   if(!holds)armRegular()
  }
 }
 function stop(){stopped=true;queued=false;clear();abandon()}
 return {trigger,refreshNow,visibilityChanged,pause,stop}
}
