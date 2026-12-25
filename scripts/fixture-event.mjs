import {readFileSync} from 'node:fs'
// Current event-creation requirements. Synthetic values only.
export const fixtureEventFields={
 description:'Synthetic QA event',
 logo:'data:image/png;base64,'+readFileSync(new URL('../public/crewpass-ticket-mark.png',import.meta.url)).toString('base64'),
 phoneCountry:'IN',phoneLocal:'9876543210',startTime:'09:30'
}
