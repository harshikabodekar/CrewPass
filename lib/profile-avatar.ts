import {randomUUID} from 'node:crypto'
import sharp from 'sharp'
import {admin,demo} from './store'

const bucket='profile-avatars'
const prefix='data:image/jpeg;base64,'
export async function avatarLink(path:string|undefined){
 if(!path)return ''
 if(demo)return path
 const {data}=await admin().storage.from(bucket).createSignedUrl(path,3600)
 return data?.signedUrl||''
}
export async function saveAvatar(user:string,value:unknown){
 if(typeof value!=='string'||!value.startsWith(prefix)||value.length>350_000)throw Error('Choose a valid profile photo.')
 let jpeg:Buffer
 try{jpeg=await sharp(Buffer.from(value.slice(prefix.length),'base64'),{limitInputPixels:1_000_000,failOn:'error'}).resize(512,512,{fit:'cover'}).jpeg({quality:82}).toBuffer()}
 catch{throw Error('Could not read the photo. Try a JPG or PNG.')}
 if(jpeg.length>260_000)throw Error('Profile photo is too large.')
 if(demo)return prefix+jpeg.toString('base64')
 const path=user+'/'+randomUUID()+'.jpg'
 const {error}=await admin().storage.from(bucket).upload(path,jpeg,{contentType:'image/jpeg',upsert:false})
 if(error)throw Error('Could not upload your profile photo.')
 return path
}
export async function removeAvatar(path:string|undefined,user:string){
 if(!demo&&path?.startsWith(user+'/'))await admin().storage.from(bucket).remove([path])
}
export async function accountView(profile:Record<string,any>|undefined,email:string){
 if(!profile)return {email}
 const {avatar_path,...fields}=profile
 return {...fields,email,avatar_url:await avatarLink(avatar_path)}
}
