'use client'

import {useCallback,useLayoutEffect,useRef,useState} from 'react'

export class ApiRequestError extends Error {
 constructor(message:string, readonly status:number){super(message)}
}
type Phase='idle'|'sending'|'recheck'
type Attempt<T>={payload:T;requestId:string}
type Send<T,R>=(attempt:Attempt<T>,signal:AbortSignal)=>Promise<R>

export function useRetryableMutation<T>(timeoutMs=8500,scope?:string){
 const intent=useRef<Attempt<T>|null>(null)
 const flight=useRef<AbortController|null>(null)
 const [phase,setPhase]=useState<Phase>('idle')
 const [error,setError]=useState('')
 const abort=useCallback(()=>{
  intent.current=null
  const active=flight.current
  flight.current=null
  active?.abort()
 },[])
 useLayoutEffect(()=>{
  setPhase('idle');setError('')
  return abort
 },[abort,scope])

 async function run<R>(send:Send<T,R>,accept:(response:R)=>void){
  const attempt=intent.current
  if(!attempt||flight.current)return
  const request=new AbortController()
  flight.current=request
  setPhase('sending');setError('')
  const aborted=new Promise<never>((_,reject)=>{
   request.signal.addEventListener('abort',()=>reject(request.signal.reason),{once:true})
  })
  const timer=setTimeout(()=>request.abort(),timeoutMs)
  let result:R
  try{
   result=await Promise.race([aborted,send(attempt,request.signal)])
  }catch(reason){
   if(flight.current===request){
    flight.current=null
    if(reason instanceof ApiRequestError&&reason.status>=400&&reason.status<500&&reason.status!==408){
     intent.current=null
     setError(reason.message)
     setPhase('idle')
    }else setPhase('recheck')
   }
   return
  }finally{clearTimeout(timer)}
  if(flight.current!==request)return
  flight.current=null;intent.current=null;setPhase('idle')
  accept(result)
 }
 function start<R>(payload:T,send:Send<T,R>,accept:(response:R)=>void){
  if(intent.current||flight.current)return
  try{intent.current={payload,requestId:crypto.randomUUID()}}
  catch{setError('Open CrewPass over a secure connection and try again.');return}
  void run(send,accept)
 }
 function discard(){
  if(flight.current)return
  intent.current=null;setError('');setPhase('idle')
 }
 return {phase,error,start,retry:run,discard,active:()=>intent.current!==null,payload:intent.current?.payload}
}
