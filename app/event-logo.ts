// Device-side normalization: original camera photos never enter the API payload.
export const MAX_LOGO_INPUT_BYTES=25_000_000
const MAX_DATA_URL=133_000 // less than 100 KB decoded; server's existing cap is 140,000
const MAX_PIXELS=64_000_000
const ACCEPTED='Choose a PNG, JPG, WebP, AVIF or HEIC/HEIF image.'
const output=/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
type Decoded={image:CanvasImageSource;width:number;height:number;close:()=>void}

async function identify(file:File){
 const bytes=new Uint8Array(await file.slice(0,128).arrayBuffer())
 const str=(a:number,b:number)=>String.fromCharCode(...bytes.slice(a,b))
 if(bytes[0]===0x89&&str(1,4)==='PNG'&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10)return 'png'
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpeg'
 if(str(0,4)==='RIFF'&&str(8,12)==='WEBP')return 'webp'
 if(str(4,8)==='ftyp'){
  const size=new DataView(bytes.buffer).getUint32(0)
  const brands=[str(8,12)]
  for(let i=16;i+4<=Math.min(size,bytes.length);i+=4)brands.push(str(i,i+4))
  if(brands.some(b=>['avif','avis'].includes(b)))return 'avif'
  if(brands.some(b=>['heic','heix','hevc','hevx','heim','heis','hevm','hevs','mif1','msf1'].includes(b)))return 'heic'
 }
 throw Error(ACCEPTED)
}

function bitmapDecoded(bitmap:ImageBitmap):Decoded {
 return {image:bitmap,width:bitmap.width,height:bitmap.height,close:()=>bitmap.close()}
}

async function nativeDecode(blob:Blob):Promise<Decoded>{
 if(typeof createImageBitmap==='function'){
  try{return bitmapDecoded(await createImageBitmap(blob))}catch{/* Safari/device codec fallback */}
 }
 const url=URL.createObjectURL(blob)
 const image=new Image()
 try{
  await new Promise<void>((resolve,reject)=>{
   const timer=setTimeout(()=>{image.src='';reject(Error('Image decoding timed out.'))},15_000)
   image.onload=()=>{clearTimeout(timer);resolve()}
   image.onerror=()=>{clearTimeout(timer);reject(Error('Image decoding failed.'))}
   image.src=url
  })
  return {image,width:image.naturalWidth,height:image.naturalHeight,close:()=>{image.src='';URL.revokeObjectURL(url)}}
 }catch(error){URL.revokeObjectURL(url);throw error}
}

export async function logoData(file:File){
 if(!file.size)throw Error('Choose a non-empty image.')
 if(file.size>MAX_LOGO_INPUT_BYTES)throw Error('Choose an image up to 25 MB.')
 const kind=await identify(file)
 const mime=kind==='heic'?'image/heic':'image/'+kind
 // Some phone browsers supply no MIME or application/octet-stream. Trust the checked header, not the name.
 const blob=file.slice(0,file.size,mime)
 let decoded:Decoded
 try{
  if(kind==='heic'){
   try{decoded=await nativeDecode(blob)}catch{
    // Load the converter only when a phone HEIC cannot be decoded natively.
    const {heicTo}=await import('heic-to/csp')
    decoded=typeof createImageBitmap==='function'
     ?bitmapDecoded(await heicTo({blob,type:'bitmap'}))
     :await nativeDecode(await heicTo({blob,type:'image/png'}))
   }
  }else decoded=await nativeDecode(blob)
 }catch{throw Error('Could not read this image. Try exporting it as JPG or PNG.')}
 try{
  const {width,height}=decoded
  if(!width||!height||width*height>MAX_PIXELS)throw Error('This image is too large to process safely. Choose one under 64 megapixels.')
  const canvas=document.createElement('canvas')
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Could not prepare this logo.')
  const usable=(value:string)=>output.test(value)&&value.length<=MAX_DATA_URL
  // Prefer lossless transparency. Reduce dimensions/quality rather than reject a detailed camera photo.
  for(const bound of [512,384,320,256,192,144]){
   const scale=Math.min(1,bound/Math.max(width,height))
   canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale))
   ctx.drawImage(decoded.image,0,0,canvas.width,canvas.height)
   const png=canvas.toDataURL('image/png')
   if(usable(png))return png
   for(const quality of [.88,.72,.55]){
    const webp=canvas.toDataURL('image/webp',quality)
    if(webp.startsWith('data:image/webp;')&&usable(webp))return webp
   }
   // Old Safari encoders may not support WebP. JPEG is safe only for opaque logos.
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
   let opaque=true
   for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==255){opaque=false;break}
   if(opaque)for(const quality of [.90,.75,.55]){
    const jpeg=canvas.toDataURL('image/jpeg',quality)
    if(jpeg.startsWith('data:image/jpeg;')&&usable(jpeg))return jpeg
   }
  }
  throw Error('Could not compress this image. Try another logo.')
 }finally{decoded.close()}
}
