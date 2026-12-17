import {copyFileSync,mkdirSync} from 'node:fs'
import sharp from 'sharp'
mkdirSync('public',{recursive:true})
copyFileSync('node_modules/zxing-wasm/dist/full/zxing_full.wasm','public/zxing_full.wasm')
for(const size of [192,512])await sharp(Buffer.from('<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" rx="100" fill="#5842ce"/><g transform="rotate(-14 256 256)" stroke="white" fill="none" stroke-width="26" stroke-linejoin="round"><path d="M99 145H413V215A41 41 0 0 0 413 297V367H99V297A41 41 0 0 0 99 215Z"/><path d="M307 151V361" stroke-dasharray="26 20"/></g></svg>')).resize(size).png().toFile('public/icon-'+size+'.png')
