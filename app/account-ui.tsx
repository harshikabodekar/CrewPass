'use client'
import {useEffect,useRef,useState} from 'react'
import {Bell,ChevronDown,Download,ImagePlus,LogOut,Moon,Settings,Sun,UserRound} from 'lucide-react'

export function Avatar({photo,name}:{photo?:string,name?:string}){
 const [broken,mark]=useState('')
 const letters=name?.trim().split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase()
 return <span className="profile-avatar" aria-hidden="true">{photo&&photo!==broken?<img src={photo} alt="" referrerPolicy="no-referrer" onError={()=>mark(photo)}/>:letters||<UserRound/>}</span>
}
export function AccountMenu({name,photo,role,dark,notificationCount,profile,settings,install,theme,notifications,signout,exitLabel}:{
 name?:string,photo?:string,role?:string,dark:boolean,notificationCount:number,profile:()=>void,settings:()=>void,install:()=>void,theme:()=>void,notifications?:()=>void,signout:()=>void,exitLabel:string
}){
 const ref=useRef<HTMLDetailsElement>(null),trigger=useRef<HTMLElement>(null)
 useEffect(()=>{
  const dismiss=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node)&&ref.current)ref.current.open=false}
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&ref.current?.open){ref.current.open=false;trigger.current?.focus()}}
  document.addEventListener('pointerdown',dismiss);document.addEventListener('keydown',escape)
  return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('keydown',escape)}
 },[])
 const select=(run:()=>void)=>{if(ref.current)ref.current.open=false;trigger.current?.focus();run()}
 return <details className="account-menu" ref={ref}>
  <summary aria-label="Account menu" ref={el=>{trigger.current=el}}><Avatar name={name} photo={photo}/><span className="account-identity"><span className="account-name" title={name}>{name||'My account'}</span>{role&&<small>{role}</small>}</span>{notificationCount>0&&<em aria-label={notificationCount+' notifications'}>{notificationCount}</em>}<ChevronDown aria-hidden="true"/></summary>
  <div className="account-nav" aria-label="Account actions">
   <b>{name||'My account'}</b>
   <button onClick={()=>select(profile)}><UserRound/>Profile</button>
   <button onClick={()=>select(settings)}><Settings/>Settings</button>
   {notifications&&<button onClick={()=>select(notifications)}><Bell/>Notifications{notificationCount>0&&<em>{notificationCount}</em>}</button>}
   <button onClick={()=>select(install)}><Download/>Install app</button>
   <button onClick={()=>select(theme)}>{dark?<Sun/>:<Moon/>}{dark?'Use light theme':'Use dark theme'}</button>
   <button className="account-exit" onClick={()=>select(signout)}><LogOut/>{exitLabel}</button>
  </div>
 </details>
}
export function AvatarField({photo,name,pending,onPhoto,onBusy}:{photo?:string,name?:string,pending:string|null,onPhoto:(s:string|null)=>void,onBusy:(x:boolean)=>void}){
 const [error,F]=useState('')
 async function handle(file:File){
  onBusy(true);F('')
  try{
   if(file.size>20_000_000)throw Error('Choose a photo smaller than 20 MB.')
   const img=await createImageBitmap(file)
   try{
    const c=document.createElement('canvas');c.width=c.height=512
    const context=c.getContext('2d')!,side=Math.min(img.width,img.height)
    context.fillStyle='#fff';context.fillRect(0,0,512,512)
    context.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,512,512)
    onPhoto(c.toDataURL('image/jpeg',.86))
   }finally{img.close()}
  }catch(e){F(file.size>20_000_000?(e as Error).message:'Could not open this image. Try a JPG or PNG photo.')}
  finally{onBusy(false)}
 }
 return <div className="avatar-field"><Avatar photo={pending===null?photo:pending} name={name}/>
  <div><label className="avatar-upload"><ImagePlus/>Choose profile photo<input className="sr-only" type="file" accept="image/*" aria-label="Choose profile photo" onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void handle(file);e.currentTarget.value=''}}/></label>
   {(pending===null?photo:pending)&&<button type="button" onClick={()=>onPhoto('')}>Remove photo</button>}
   {error&&<small role="alert">{error}</small>}
  </div>
 </div>
}
