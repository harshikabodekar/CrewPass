import {chromium} from 'playwright'
import assert from 'node:assert/strict'
assert.equal(process.env.CREWPASS_DISPOSABLE_LOCAL,'1')
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,'http://127.0.0.1:54321')
const origin='http://127.0.0.1:37329'
const browser=await chromium.launch({channel:'chrome'})
try {
 const page=await browser.newPage({viewport:{width:390,height:844}})
 page.setDefaultTimeout(20000)
 let sends=0
 await page.route('http://127.0.0.1:54321/auth/v1/otp**',async route=>{
  if(route.request().method()!=='POST')return route.continue()
  sends++
  assert.equal(new URL(route.request().url()).searchParams.get('redirect_to'),origin+'/')
  if(sends===1)return route.fulfill({status:429,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({code:'over_email_send_rate_limit',msg:'raw provider diagnostics'})})
  return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:'{}'})
 })
 await page.route('http://127.0.0.1:54321/auth/v1/verify**',async route=>{
  if(route.request().method()!=='POST')return route.continue()
  return route.fulfill({status:400,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({code:'otp_expired',error_code:'otp_expired',msg:'raw provider error',message:'raw provider error'})})
 })
 await page.goto(origin)
 await page.getByRole('radio',{name:/Participant/}).check()
 await page.getByRole('button',{name:'Sign up',exact:true}).click()
 await page.getByLabel('Email address',{exact:true}).fill('synthetic-ui@example.test')
 await page.getByRole('button',{name:'Email me a code'}).click()
 await page.getByText(/Too many code requests/).waitFor()
 assert.equal(await page.getByText('raw provider diagnostics',{exact:true}).count(),0)
 await page.getByRole('button',{name:'Email me a code'}).click()
 await page.getByRole('heading',{name:'Check your email'}).waitFor()
 const resend=page.getByRole('button',{name:/Resend code in/})
 await resend.waitFor()
 assert.ok(await resend.isDisabled());assert.equal(sends,2)
 await page.getByLabel('One-time code').fill('123456')
 await page.getByRole('button',{name:'Verify code'}).click()
 try{await page.getByText(/code is invalid or expired/).waitFor({timeout:6000})}catch(e){console.log('Observed safe error:',await page.getByRole('alert').allTextContents());throw e}
 console.log('PASS: correct preview-origin redirect, provider throttling message, 60s resend lock, expired-code feedback (mocked provider, no email sent)')
}finally{await browser.close()}

