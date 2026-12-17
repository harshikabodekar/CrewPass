import {copyFileSync,mkdirSync} from 'node:fs'
mkdirSync('public',{recursive:true})
copyFileSync('node_modules/zxing-wasm/dist/full/zxing_full.wasm','public/zxing_full.wasm')
