const navigationDeadline=7000
const offlineHeaders={
 'Content-Type':'text/html; charset=utf-8',
 'Cache-Control':'no-store',
 'Referrer-Policy':'no-referrer',
 'X-Content-Type-Options':'nosniff',
 'Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'sha256-QaTcClLmy2Ebl/ol7DmQNSIwWHEmvzVLTTkQeWjC1lQ='; script-src 'sha256-brP2Pe5987204xkr4lrd0Wy5tMDItXDG3+JPMG1RNXQ='"
}
const offlineHtml="<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Connection unavailable | CrewPass</title><style>:root{color-scheme:light dark;font-family:system-ui,sans-serif}body{margin:0;background:#eef1ff;color:#171d3f}main{box-sizing:border-box;max-width:35rem;margin:clamp(1rem,12vh,6rem) auto;padding:clamp(1rem,5vw,2.75rem)}h1{font-size:clamp(1.65rem,6vw,2.8rem);line-height:1.15;margin:.6rem 0}p{max-width:45ch;line-height:1.5}button{min-height:44px;margin-top:.5rem;padding:.6rem 1.15rem;border:1px solid transparent;border-radius:.6rem;background:#2937bc;color:white;font:600 1rem system-ui,sans-serif;cursor:pointer}button:focus-visible{outline:3px solid #4656d3;outline-offset:4px}@media(prefers-color-scheme:dark){body{background:#101632;color:#f0f2ff}button{background:#adbbff;color:#131b40}button:focus-visible{outline-color:#adbbff}}</style></head><body><main aria-labelledby=\"connection-title\"><p>CrewPass</p><h1 id=\"connection-title\">Can’t reach CrewPass</h1><p>Check your internet connection and try again. If you’re using the local demo, make sure it’s still running.</p><button type=\"button\" id=\"retry-connection\">Retry</button><noscript><p>Reload this page in your browser to retry.</p></noscript></main><script>(()=>{let reloading=false;function retry(){if(reloading)return;reloading=true;window.location.reload()}document.getElementById('retry-connection').addEventListener('click',retry);window.addEventListener('online',retry,{once:true})})()</script></body></html>"
const connectionUnavailable=()=>new Response(offlineHtml,{status:503,headers:offlineHeaders})

async function fromNetwork(request){
 const controller=new AbortController()
 let timer
 const deadline=new Promise(resolve=>{
  timer=setTimeout(()=>{
   controller.abort()
   resolve(connectionUnavailable())
  },navigationDeadline)
 })
 try{
  // Never use the Cache API or retain navigations, which may be authenticated.
  return await Promise.race([deadline,fetch(request,{cache:'no-store',signal:controller.signal})])
 }catch{
  return connectionUnavailable()
 }finally{
  clearTimeout(timer)
 }
}
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const request=event.request
 if(request.method!=='GET'||request.mode!=='navigate'||new URL(request.url).origin!==self.location.origin)return
 event.respondWith(fromNetwork(request))
})
