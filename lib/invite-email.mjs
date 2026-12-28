// Compose locally; the mail client is responsible for sending.
export function inviteMailDraft({eventName,role,link}) {
 const name=String(eventName||'the event').trim()
 const roles={lead:'a team lead',coordinator:'a coordinator',participant:'a participant','co-organizer':'a co-organizer',guest:'a special guest'}
 const who=roles[role]||'an attendee'
 return {subject:'Invitation to '+name, message:'Hello,\n\nYou’re invited to '+name+' as '+who+'. Open this private CrewPass invitation to continue.\n\nSee you there!\n'}
}
export function inviteMailto({to,subject,message,link,boundEmail=''}) {
 const recipient=String(to||'').trim()
 if(!/^[A-Za-z0-9.!#$%&'*+\-/=?^_`{|}~]+@[A-Za-z0-9]+(?:[.-][A-Za-z0-9]+)*\.[A-Za-z]{2,63}$/.test(recipient)||recipient.length>254)throw Error('Enter one valid recipient email.')
 if(boundEmail&&recipient.toLowerCase()!==boundEmail.trim().toLowerCase())throw Error('This invite is restricted to '+boundEmail+'. Create a new invitation for a different email.')
 const title=String(subject||'').trim()
 if(!title||title.length>200||/[\r\n]/.test(title))throw Error('Enter a subject on one line.')
 let url
 try{url=new URL(link)}catch{throw Error('Invite link is unavailable. Generate a new invite.')}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Invite link is unavailable. Generate a new invite.')
 const draft=String(message||'').trim()
 if(draft.length>1500)throw Error('Keep the message under 1,500 characters.')
 // Keep the actual invitation link in the outgoing draft.
 const body=(draft?draft+'\n\n':'')+'Invite link:\n'+link
 return 'mailto:'+encodeURIComponent(recipient).replace(/%40/g,'@')+'?subject='+encodeURIComponent(title)+'&body='+encodeURIComponent(body)
}


export function inviteGmailDraft(input){
 const mail=new URL(inviteMailto(input))
 const gmail=new URL('https://mail.google.com/mail/u/0/')
 gmail.searchParams.set('view','cm')
 gmail.searchParams.set('fs','1')
 gmail.searchParams.set('to',decodeURIComponent(mail.pathname))
 gmail.searchParams.set('su',mail.searchParams.get('subject')||'')
 gmail.searchParams.set('body',mail.searchParams.get('body')||'')
 return gmail.href
}