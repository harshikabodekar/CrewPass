import './style.css'
import './dashboard.css'
import './event-day.css'
import './campus-style.css'
import './organizer-desk.css'
import './landing.css'
import './brand.css'
import './venue-landing.css'
import './workspace-ui.css'
export const metadata={title:'CrewPass • Event workspace',description:'Plan your event, coordinate your crew and check in guests.',manifest:'/manifest.webmanifest',icons:{icon:'/icon-192.png?v=crewpass-blue',apple:'/icon-192.png?v=crewpass-blue'}}
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
