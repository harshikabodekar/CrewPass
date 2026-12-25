import {test} from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {validateSelfie} from '../lib/selfie.mjs'
const prefix='data:image/jpeg;base64,'
test('valid camera-size JPEG is fully decoded without changing source bytes',async()=>{
 const jpeg=await sharp({create:{width:850,height:640,channels:3,background:'blue'}}).jpeg().toBuffer()
 assert.deepEqual(await validateSelfie(prefix+jpeg.toString('base64')),jpeg)
})
test('rejects corrupt, truncated, wrong-format, malformed and excessive-dimension selfie data',async()=>{
 const jpg=await sharp({create:{width:64,height:64,channels:3,background:'blue'}}).jpeg().toBuffer()
 const png=await sharp({create:{width:10,height:10,channels:3,background:'orange'}}).png().toBuffer()
 const large=await sharp({create:{width:1200,height:1200,channels:3,background:'red'}}).jpeg().toBuffer()
 for(const input of [prefix+'/9j/AAAA',prefix+jpg.subarray(0,jpg.length-8).toString('base64'),prefix+png.toString('base64'),prefix+'/9j/!AAA',prefix+large.toString('base64')])await assert.rejects(validateSelfie(input),error=>error.code==='invalid_selfie'&&error.status===400)
})
