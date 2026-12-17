/** Carry only known invitation params back to this same app after OAuth. */
export function oauthReturnTo(current) {
 const source = new URL(current)
 const target = new URL('/', source.origin)
 const event = source.searchParams.get('event')
 const join = source.searchParams.get('join')
 if (event && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(event)) {
  target.searchParams.set('event', event)
  if (join === 'crew' || join === 'attendee') target.searchParams.set('join', join)
 }
 return target.href
}

/** Only inspect AMR after server-side verification of the Supabase JWT. */
export function hasEmailOtp(amr) {
 return Array.isArray(amr) && amr.some(entry => (typeof entry === 'string' ? entry : entry?.method) === 'otp')
}