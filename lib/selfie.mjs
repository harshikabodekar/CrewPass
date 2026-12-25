import sharp from 'sharp'
import {RequestInputError} from './ai-request.mjs'
const prefix='data:image/jpeg;base64,'
export async function validateSelfie(value){
 const invalid=()=>new RequestInputError(400,'invalid_selfie','Could not read your selfie. Retake the photo and try again.')
 if(typeof value!=='string'||!value.startsWith(prefix)||value.length>=2_000_000)throw invalid()
 const encoded=value.slice(prefix.length)
 if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)||encoded.length%4!==0)throw invalid()
 const bytes=Buffer.from(encoded,'base64')
 if(bytes.length>1_500_000||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)throw invalid()
 try{
  const decoder=sharp(bytes,{limitInputPixels:1_000_000,failOn:'warning'})
  const metadata=await decoder.metadata()
  if(metadata.format!=='jpeg'||!metadata.width||!metadata.height||metadata.width*metadata.height>1_000_000)throw invalid()
  // Browser capture is capped at 850px. Decode completely before any writes.
  await decoder.raw().toBuffer()
 }catch{throw invalid()}
 return bytes
}
