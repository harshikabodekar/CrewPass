import test from 'node:test'
import assert from 'node:assert/strict'
import {oauthReturnTo,hasEmailOtp} from '../lib/auth.mjs'

test('OAuth keeps the event invitation on the same origin, dropping unrelated inputs',()=>{
 const id='a987f654-3210-4fed-8765-43210abcdeff'
 assert.equal(oauthReturnTo('http://127.0.0.1:3100/?event='+id+'&join=crew&next=https://example.test#access_token=redacted'),'http://127.0.0.1:3100/?event='+id+'&join=crew')
 assert.equal(oauthReturnTo('https://crew.test/?event=invalid&join=attendee'),'https://crew.test/')
})

test('OAuth, passwords and absent authentication methods do not satisfy email OTP',()=>{
 for (const amr of [undefined,[],['oauth'],[{method:'oauth'}],['password'],['totp'],[{method:'oauth'},{method:'totp'}]]) assert.equal(hasEmailOtp(amr),false)
 assert.equal(hasEmailOtp(['otp']),true)
 assert.equal(hasEmailOtp([{method:'otp',timestamp:123}]),true)
})