import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const origin=new URL(process.env.CREWPASS_TEST_URL)
assert.equal(process.env.CREWPASS_DISPOSABLE_LOCAL,'1')
assert.equal(origin.hostname,'127.0.0.1')
assert.equal(origin.protocol,'http:')
const event='11111111-1111-4111-8111-111111111111'
const auth='http://127.0.0.1:54321'
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL,auth)
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:390,height:844}})
 page.setDefaultTimeout(25000)
 let sends=0,mode='domains',domains=['college.test'],unavailable=false
 await page.route('**/api/participant-access?event=*',route=>route.fulfill({status:unavailable?503:200,contentType:'application/json',body:JSON.stringify({mode,domains})}))
 await page.route(auth+'/auth/v1/otp**',async route=>{
  if(route.request().method()!=='POST')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST, OPTIONS'}})
  sends++
  assert.equal(route.request().postDataJSON().email,'student@college.test')
  return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:'{}'})
 })
 await page.goto(new URL('/?event='+event+'&join=attendee',origin).href)
 await page.getByText('Sign in with your email ending in @college.test.',{exact:true}).waitFor()
 assert.equal(await page.getByRole('button',{name:'Continue with Google'}).count(),0)
 await page.getByRole('button',{name:'Sign up',exact:true}).click()
 const input=page.getByLabel('Email address',{exact:true}),submit=page.getByRole('button',{name:'Email me a code'})
 for(const email of ['personal@gmail.com','personal+crewpass-test@gmail.com','student@college.test.evil.com','student@sub.college.test']){
  await input.fill(email);await submit.click()
  await page.getByRole('alert').filter({hasText:'@college.test'}).waitFor()
  assert.equal(sends,0)
 }
 // Test a changed server-side policy rather than trusting the previously displayed hint.
 domains=['newcollege.test'];await input.fill('student@college.test');await submit.click()
 await page.getByRole('alert').filter({hasText:'@newcollege.test'}).waitFor();assert.equal(sends,0)
 unavailable=true;await submit.click()
 await page.getByRole('alert').filter({hasText:'Could not check'}).waitFor();assert.equal(sends,0)
 unavailable=false;domains=['college.test'];await submit.click()
 await page.getByRole('heading',{name:'Check your email'}).waitFor()
 assert.equal(sends,1)
 console.log('PASS: hint before login, wrong domain/subdomain/alias rejected before mail, fresh policy change, fail-closed network, eligible address invokes OTP once (mock provider).')
}finally{await browser.close()}