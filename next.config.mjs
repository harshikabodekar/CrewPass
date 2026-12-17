export default {...(process.env.CREWPASS_LOCAL_DEMO==='1'?{distDir:'.next-demo'}:{}),devIndicators:false,serverExternalPackages:['@google/genai']}
