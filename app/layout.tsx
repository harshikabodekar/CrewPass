import './style.css'
import './dashboard.css'
export const metadata={title:'CrewPass • Event workspace',description:'Plan your event, coordinate your crew and check in guests.',manifest:'/manifest.webmanifest',icons:{icon:'/icon-192.png',apple:'/icon-192.png'}}
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
