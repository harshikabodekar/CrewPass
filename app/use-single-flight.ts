'use client'

import {useCallback,useLayoutEffect,useRef,useState} from 'react'

export function useSingleFlight() {
 const current=useRef<AbortController|null>(null)
 const [busy,setBusy]=useState(false)
 const abort=useCallback(()=>{
  const active=current.current
  current.current=null
  active?.abort()
 },[])
 const cancel=useCallback(()=>{abort();setBusy(false)},[abort])
 useLayoutEffect(()=>abort,[abort])
 const begin=()=>{
  if(current.current)return null
  const request=new AbortController()
  current.current=request
  setBusy(true)
  return request
 }
 const isCurrent=(request:AbortController)=>current.current===request&&!request.signal.aborted
 const finish=(request:AbortController)=>{
  if(!isCurrent(request))return
  current.current=null
  setBusy(false)
 }
 return {busy,active:()=>current.current!==null,begin,isCurrent,finish,cancel}
}
