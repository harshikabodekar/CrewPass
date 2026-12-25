const protectiveHeaders=[
 {key:'X-Content-Type-Options',value:'nosniff'},
 {key:'Referrer-Policy',value:'no-referrer'},
 {key:'X-Frame-Options',value:'DENY'},
 {key:'Content-Security-Policy',value:"frame-ancestors 'none'; object-src 'none'; base-uri 'self'"},
 {key:'Permissions-Policy',value:'camera=(self), microphone=(self), geolocation=()'}
]
export default {
 ...(process.env.CREWPASS_LOCAL_DEMO==='1'?{distDir:'.next-demo'}:{}),
 devIndicators:false,
 serverExternalPackages:['@google/genai'],
 async headers(){return [{source:'/:path*',headers:protectiveHeaders}]}
}
