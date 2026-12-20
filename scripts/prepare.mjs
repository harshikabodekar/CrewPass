import {copyFileSync,mkdirSync} from 'node:fs'
import sharp from 'sharp'
mkdirSync('public',{recursive:true})
copyFileSync('node_modules/zxing-wasm/dist/full/zxing_full.wasm','public/zxing_full.wasm')
for(const size of [192,512]){
 const inner=Math.round(size*.72)
 const artwork=await sharp('public/crewpass-ticket-mark.png').resize(inner,inner,{fit:'contain',background:'#000021'}).png().toBuffer()
 await sharp({create:{width:size,height:size,channels:3,background:'#000021'}})
  .composite([{input:artwork,gravity:'centre'}]).png().toFile('public/icon-'+size+'.png')
}
