# CrewPass

A mobile-first event workspace for organisers, leads, volunteers, gate staff and attendees. Next.js App Router, TypeScript, Tailwind, Supabase, Gemini and ZXing.

## Open in VS Code

Use **Git → Clone** with https://github.com/harshikabodekar/CrewPass.git and open a fresh checkout. Use Node 22. In the integrated terminal run

```sh
npm ci
npm run dev -- -H 127.0.0.1
```

Open http://127.0.0.1:3000. Choose Participant, Lead, Coordinator or Organizer before logging in or signing up. This selection never assigns permissions. Organizers can manage assignments and publish the event schedule; participants see Now, Up next and the event timeline. Profile and Settings are in the signed-in header. For a separate, loopback-only demo even when Supabase is set up, run `npm run demo` and open http://127.0.0.1:3101. Select a role and choose Explore demo. Use demo@crewpass.test / CrewPassDemo! for any role. These credentials are for the fictional local demo only. This seeds Anantam and seven fictional users on first use. The demo is single-process, local only, with role switching instead of real authentication. Use fake photos and phone numbers only. To start clean, stop the server and move the ignored .local/demo.json to a backup location. Production disables demo access. If the demo from this checkout is already running, `npm run demo` prints its existing link. If another app is using port 3101, choose a free port with `npm run demo -- 3102`.

## Rehearse

1. As organiser, open Crew to approve the pending member. Copy separate links for crew and attendees under Invite. Select New event to set email methods. Uncheck Any email when restricting domains.
2. Open AI planner. Enter a brief, edit tasks, owners and deadlines, then approve. Without Gemini the demo displays labelled sample suggestions. It cannot transcribe without Gemini.
3. In a second tab choose Lead → New task. Type an assignment or record up to 45 seconds. Say a full name and deadline. Confirm ambiguous names yourself. Choose Volunteer in another tab to see assignments, mark them accepted, stuck or done, and post updates. Demo tabs poll every three seconds.
4. Use Assistant to ask who handles Stage or review a nudge for a delayed task. Approved nudges appear in the task discussion.
5. As Participant, use the camera to capture a selfie and give consent (use a simulated camera or a consenting tester). In a separate Gate staff tab, scan the entry QR, then scan it again. Expect admitted, then duplicate. Gate staff must compare the consented photo. A lead can search registered attendees and record a manual entry with a reason.
6. Camera and microphone require localhost or HTTPS. For two phones use the live HTTPS deployment. Install from Chrome’s menu or Safari → Share → Add to Home Screen. Pass issuance and admission require internet.

## Connect real services

- Create a dedicated Supabase project. Run supabase/schema.sql once for a new database. For an existing CrewPass database, apply supabase/migrations/20261217_roles_schedule.sql before using the new dashboards. Enable email confirmation and set the email templates to include {{ .Token }} for numeric codes. Configure custom SMTP before group testing. Use separate accounts for each role.
- Copy .env.example to .env.local. Fill in the project URL, public anon key, service role key, and a unique PASS_SECRET from a secure random generator with at least 32 random bytes. Share the same secret across service instances. Never expose the service key, Gemini key or signing secret to the browser.
- Run `npm ci` to install the official Google SDK with the rest of the dependencies. Set GEMINI_API_KEY and GEMINI_MODEL to an enabled model supporting audio and JSON. Restart the server. Event tasks, crew names and recordings used in an AI request go to Gemini. Phone fields and selfies are excluded. Avoid entering private data in task text.
- The server verifies Supabase sessions. Direct reads are limited by row-level policies. Private selfies are served by short-lived signed URLs. Schedule `node scripts/cleanup.mjs --apply` daily with server environment variables after events end in India. Without --apply it reports affected events only. This job must be configured by the operator. It retains entry logs. Set an appropriate retention policy for remaining records.
- Review data consent, request limits, email delivery, backup and gate staffing before real admissions. Phone OTP, approved lists and invitation codes are future features. Budget and payments are outside this build.

### Google sign-in (optional)

Enable Google in Supabase Auth for CrewPass. Create a Web application OAuth client in Google Auth Platform, add the Supabase provider callback under Authorized redirect URIs, and enter the ID and secret in Supabase only. Add your app origin to the Google client's allowed origins and configure its URL in Supabase Auth URL Configuration. For development, keep the same local host and port throughout (e.g. http://127.0.0.1:3100). Make sure the redirect allow list covers that origin and any invitation query parameters, not arbitrary sites.

Google sign-in does not require a mail sender. Attendee registration still needs an email-code session and any required email domain, and joining crew still needs approval.

## Check and deploy

`npm test` runs signature and expiry tests. GitHub Actions also builds the app, tests a disposable PostgreSQL schema with stand-ins for Supabase infrastructure, and uses a clean local demo for API and Chrome checks. The smoke and browser scripts write fixture records. Only use them in a disposable demo. These tests do not use real credentials.

For Cloud Run build the Dockerfile with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY as build arguments. Push to your Artifact Registry and deploy the image on port 8080. Supply SUPABASE_SERVICE_ROLE_KEY, PASS_SECRET, GEMINI_API_KEY through Secret Manager at runtime and GEMINI_MODEL as an environment variable. Configure the HTTPS origin in Supabase. Test OTP, two-device updates, microphone, selfie permissions, scanner and cleanup on a staging event before opening registration.

### Billing: capture and record event expenses

Apply the roles/schedule migration if not already applied, then `supabase/migrations/20261218_expenses.sql` in Supabase before using Billing outside demo. Organizers see all entries in their event; leads and coordinators see their own entries. Use **Add bill with photos** for a bill and optional proof of payment, or **Manual entry** for an INR amount and store name with no attachment. Team tags group expenses. Attachments stay in a dedicated private bucket and are opened through short-lived URLs. Use fictional receipts in demo. CrewPass does not move money. Review retention for financial records separately from event selfies.

### Event teams and reviews

Apply `supabase/migrations/20261218_team_reviews.sql` before using team progress outside demo. Organizers set available teams when creating an event or via **Progress → Add team**. Lead and Coordinator applicants pick a team after opening their event invitation; their request grants no access until an organizer approves the role and team. Organizers see all teams and coordinators. Leads see the progress report for their own team and can assign work only there. Completion is based on task statuses rather than a separate rating. Only organizers can post team reviews; approved leads, coordinators and volunteers can read reviews for their own team.

Coordinators start on one primary team. From **My teams** they may request one additional team with a reason. The organizer approves or declines under **Progress → Second-team approvals**. A pending request provides no access. Approval adds the coordinator to the second team’s progress roster, reviews and eligible task owners; it does not replace their primary team. Apply `supabase/migrations/20261218_secondary_teams.sql` before running this on Supabase.

For optional account photos, apply `supabase/migrations/20261218_profile_avatars.sql`. The account menu opens Profile and Settings. Photos are cropped to a square and stored in a private bucket; other crew do not receive your profile photo through the directory API. Profile photos are separate from check-in selfies.

### Camera and entry ticket

Apply `supabase/migrations/20261218_event_start_time.sql` to an existing database. Organizers can set the event start time (IST) from the dashboard. Attendees open the live camera and consent before saving a selfie. The entry pass shows the event and registration timestamps, a stable registration ID, and a stable, single-entry QR valid through the end of the event day in IST. Use HTTPS or localhost for the camera. Keep passes private. Copies use the same QR and can only be admitted once.
