# CrewPass

A mobile-first event workspace for organizers, leads, coordinators, gate staff and participants. Next.js App Router, TypeScript, Tailwind, Supabase, Gemini and ZXing.

## Open in VS Code

Use **Git → Clone** with https://github.com/harshikabodekar/CrewPass.git and open a fresh checkout. Use Node 22. In the integrated terminal run

```sh
npm ci
npm run dev -- -H 127.0.0.1
```

Open http://127.0.0.1:3000. Choose Participant, Lead, Coordinator or Organizer before logging in or signing up. This selection never assigns permissions. Organizers can manage assignments and publish the event schedule; participants see Now, Up next and the event timeline. Profile and Settings are in the signed-in header. For a separate, loopback-only demo even when Supabase is set up, run `npm run demo` and open http://127.0.0.1:3101. Select a role and choose Explore demo. Use demo@crewpass.test / CrewPassDemo! for any role. These credentials are for the fictional local demo only. This seeds Anantam and seven fictional users on first use. The demo is single-process, local only, with role switching instead of real authentication. Use fake photos and phone numbers only. To start clean, stop the server and move the ignored .local/demo.json to a backup location. Production disables demo access. If the demo from this checkout is already running, `npm run demo` prints its existing link. If another app is using port 3101, choose a free port with `npm run demo -- 3102`.

## Rehearse

1. As organiser, open Crew to approve the pending member. Copy separate links for crew and attendees under Invite. Select New event or Registration access to choose any verified email, approved email domains, or invite-only.
2. Open AI planner. Enter a brief, edit tasks, owners and deadlines, then approve. Without Gemini the demo displays labelled sample suggestions. It cannot transcribe without Gemini.
3. In a second tab choose Lead → New task. Type an assignment or record up to 45 seconds. Say a full name and deadline. Confirm ambiguous names yourself. Choose Coordinator in another tab to see assignments, mark them accepted, stuck or done, and post updates. Demo tabs poll every three seconds.
4. Use Assistant to ask who handles Stage or review a nudge for a delayed task. Approved nudges appear in the task discussion.
5. As Participant, use the camera to capture a selfie and give consent (use a simulated camera or a consenting tester). In a separate Gate staff tab, scan the entry QR, then scan it again. Expect admitted, then duplicate. Gate staff must compare the consented photo. A lead can search registered attendees and record a manual entry with a reason.
6. Camera and microphone require localhost or HTTPS. For two phones use the live HTTPS deployment. Install from Chrome’s menu or Safari → Share → Add to Home Screen. Pass issuance and admission require internet.

## Connect real services

- Create a dedicated Supabase project. Run supabase/schema.sql once for a new database. For an existing CrewPass database, apply supabase/migrations/20261217_roles_schedule.sql before using the new dashboards. Enable email confirmation and set the email templates to include {{ .Token }} for numeric codes. Configure custom SMTP before group testing. Use separate accounts for each role.
- Copy .env.example to .env.local. Fill in the project URL, public anon key, service role key, and a unique PASS_SECRET from a secure random generator with at least 32 random bytes. Share the same secret across service instances. Never expose the service key, Gemini key or signing secret to the browser.
- Run `npm ci` to install the official Google SDK with the rest of the dependencies. Set GEMINI_API_KEY and GEMINI_MODEL to an enabled model supporting audio and JSON. Restart the server. Event tasks, crew names and recordings used in an AI request go to Gemini. Phone fields and selfies are excluded. Avoid entering private data in task text.
- The server verifies Supabase sessions. Direct reads are limited by row-level policies. Private selfies are served by short-lived signed URLs. Schedule `node scripts/cleanup.mjs --apply` daily with server environment variables after events end in India. Without --apply it reports affected events only. This job must be configured by the operator. It retains entry logs. Set an appropriate retention policy for remaining records.
- Review data consent, request limits, email delivery, backup and gate staffing before real admissions. Phone OTP, approved lists and invitation codes are future features. Event expense tracking is separate from attendee ticket payments; checkout is currently disabled.

### Google sign-in (optional)

Enable Google in Supabase Auth for CrewPass. Create a Web application OAuth client in Google Auth Platform, add the Supabase provider callback under Authorized redirect URIs, and enter the ID and secret in Supabase only. Add your app origin to the Google client's allowed origins and configure its URL in Supabase Auth URL Configuration. For development, keep the same local host and port throughout (e.g. http://127.0.0.1:3100). Make sure the redirect allow list covers that origin and any invitation query parameters, not arbitrary sites.

Google sign-in does not require a mail sender. Attendee registration still needs an email-code session and any required email domain, and joining crew still needs approval.

## Check and deploy

`npm test` runs signature and expiry tests. GitHub Actions also builds the app, tests a disposable PostgreSQL schema with stand-ins for Supabase infrastructure, and uses a clean local demo for API and Chrome checks. The smoke and browser scripts write fixture records. Only use them in a disposable demo. These tests do not use real credentials.

For Cloud Run build the Dockerfile with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY as build arguments. Push to your Artifact Registry and deploy the image on port 8080. Supply SUPABASE_SERVICE_ROLE_KEY, PASS_SECRET, GEMINI_API_KEY through Secret Manager at runtime and GEMINI_MODEL as an environment variable. Configure the HTTPS origin in Supabase. Test OTP, two-device updates, microphone, selfie permissions, scanner and cleanup on a staging event before opening registration.

### Billing: capture and record event expenses

Apply the roles/schedule migration if not already applied, then `supabase/migrations/20261218_expenses.sql` in Supabase before using Billing outside demo. Organizers see all entries in their event; leads and coordinators see their own entries. Use **Add bill with photos** for a bill and optional proof of payment, or **Manual entry** for an INR amount and store name with no attachment. Team tags group expenses. Attachments stay in a dedicated private bucket and are opened through short-lived URLs. Use fictional receipts in demo. CrewPass does not move money. Review retention for financial records separately from event selfies.

### Event teams and reviews

Apply `supabase/migrations/20261218_team_reviews.sql` before using team progress outside demo. Organizers set available teams when creating an event or via **Progress → Add team**. Lead and Coordinator applicants pick a team after opening their event invitation; their request grants no access until an organizer approves the role and team. Organizers see all teams and coordinators. Leads see the progress report for their own team and can assign work only there. Completion is based on task statuses rather than a separate rating. Only organizers can post team reviews; approved leads and coordinators can read reviews for their own team.

Coordinators start on one primary team. From **My teams** they may request one additional team with a reason. The organizer approves or declines under **Progress → Second-team approvals**. A pending request provides no access. Approval adds the coordinator to the second team’s progress roster, reviews and eligible task owners; it does not replace their primary team. Apply `supabase/migrations/20261218_secondary_teams.sql` before running this on Supabase.

For optional account photos, apply `supabase/migrations/20261218_profile_avatars.sql`. The account menu opens Profile and Settings. Photos are cropped to a square and stored in a private bucket; other crew do not receive your profile photo through the directory API. Profile photos are separate from check-in selfies.

### Camera and entry ticket

Apply `supabase/migrations/20261218_event_start_time.sql` to an existing database. Organizers can set the event start time (IST) from the dashboard. Attendees open the live camera and consent before saving a selfie. The entry pass shows the event and registration timestamps, a stable registration ID, and a stable, single-entry QR valid through the end of the event day in IST. Use HTTPS or localhost for the camera. Keep passes private. Copies use the same QR and can only be admitted once.


### Event pages, passes and organizer tools

- **New event:** upload a logo, pick a built-in visual theme or review a Gemini palette draft, add gate instructions, and select free, paid, or partly paid. Public pages and public schedules are independent opt-ins. After creating an event, use Event appearance to change its branding or visibility and Invitations to open or copy its public URL.
- **Ticket prices:** Razorpay/Stripe are stored as preferences only. No provider credentials, checkout, money collection or payment confirmation are implemented. Mixed events require a distinct, verified student-only email domain and keep the paid path closed. Do not configure a domain shared by students and faculty. Crew expense receipts are not proof of participant payment.
- **Admission:** leave Last event day blank for a legacy single-day pass. Multi-day registrations can choose a single day or all days. The stable QR can be admitted once per eligible day (IST). Save QR exports the QR for private offline presentation; gate verification is still online. Admission is also searchable by authorized gate staff; only leads can do a manual admission with a reason.
- **Invites and updates:** special guest links expire and have an organizer-controlled use limit. They create attendee registrations only, use the full event date range, and never bypass sign-in, price rules, photo consent or crew approval. Announcements are in-app only and scoped to participants, the selected crew team, or confirmed attendees of one workshop. Set Workshop capacity on a published schedule item; after a cancellation, the next waitlisted attendee is confirmed automatically.
- **Reports and templates:** the organizer can export per-day attendance and team summaries without names or photos. A clone copies theme, team names and shifted schedule only; it starts private and free and copies no people, expense records or passes.
- **Database:** before hosting the branch, apply the pending migrations in chronological filename order on a staging copy, including the 20261218 expenses, avatars, and team tables. The 20261219 event-experience migration converts legacy Volunteer membership to Coordinator. Test the checkout in the local demo first. This branch does not configure credentials, update Supabase, deploy HTTPS, or replace the need for real OTP, physical-phone and peak-load testing.

### Local stress test (Windows, synthetic demo only)

On Dec 19, 2026, the loopback demo used 7,000 fictional registrations, 7,008 memberships and three synthetic gate identities. Each timed run made 264 measured requests across check-in, late-record lookup and organizer state. Both runs returned zero unexpected outcomes/timeouts. The 24 simultaneous attempts to use one pass resulted in one admission and 23 duplicate responses. This is a large-record and burst test, not a simulation of all 7,000 arrivals.

| Workload | Scan p95 before | Scan p95 after |
| --- | ---: | ---: |
| Paced, up to 5 concurrent requests | 1.02 s | 0.28 s |
| Surge, 10 concurrent requests | 2.27 s | 0.87 s |
| Burst, 24 concurrent requests | 5.20 s | 1.88 s |

At 24-way concurrency, mixed throughput increased from about 5.65 to 15.28 requests/sec. Request-scoped demo reads avoid repeatedly parsing the same synthetic JSON. Writes still read the newest file and synchronously serialize admission, so the demo is not an operational gate. Live performance is a separate question: deploy a test environment with a disposable database, exercise authentication, photo delivery, physical phones and the planned busiest arrival window before setting a capacity.

To reproduce, use a fresh system-temp folder named `crewpass-load-*`. Copy the app, runtime assets, scripts, configs, and test dependencies without .git, .env files or .local. In that copy, run `node scripts/load-test.mjs seed`, then `npm run demo -- 3112`. In a second terminal in the same copy, run `node scripts/load-test.mjs run http://127.0.0.1:3112`. The runner checks that the server belongs to the isolated folder and refuses non-loopback URLs.

### Organizer registration access

Registration access is separate from the public event-page switch. An organizer can choose any verified email (including personal), exact approved college or organization domains, or invite-only. Attendees still sign in by email code. An invite-only event requires a valid organizer-issued guest link; publishing the page never removes that requirement. Changing access applies to future registrations, not existing passes. Attendee invites never give access to the crew dashboard or bypass the price checks.

Registered attendees on the hosted app refresh event state every 45–75 seconds while visible, instead of every 10 seconds. Hidden tabs pause; returning to the app refreshes the state. At scale this reduces routine dashboard requests, but it does not establish a production attendance limit.
### 6,000 end-to-end local journeys

In a fresh disposable Windows demo event with zero existing registrations, a six-concurrent-journey run created 6,000 registrations through the app, issued 6,000 distinct signed passes, rendered and decoded 6,000 QR images, and admitted all 6,000. All 24 sampled repeats were rejected; the stored audit held 6,024 expected entries. Elapsed: 16m 56s. p95 was 758 ms for registration, 638 ms for pass retrieval, 7 ms for QR render/decode, 668 ms for scan, and 1.85 s for a complete journey.

The guarded runner is `scripts/journey-load.mjs`. It uses a disposable-copy-only fixture identity adapter, a generated JPEG, loopback and the app's usual demo routes. It does not test hosted Supabase, emails, provider storage, simultaneous 6,000-person load or physical gate camera behavior.

### Live AI rollout (off by default)
Keep `CREWPASS_LIVE_AI_ENABLED=0` for production and staging until explicitly enabling a verified staging deployment. For those environments, supply the server-only `GEMINI_API_KEY` and `GEMINI_MODEL` separately; never put them in a `NEXT_PUBLIC_*` variable. The local CrewPass demo uses only fixture responses. Live mode fails closed if its database guard has not been migrated.

Apply `supabase/migrations/20261220_ai_guard.sql` before enabling live AI. The database reserves up to two provider attempts per accepted operation, deduplicates matching user/action/event/input for 20 seconds, and enforces shared user, event and project quotas. Fingerprints and counters, not raw prompts, audio or replies, are retained. The service-role-only `ai_spending_alerts` outbox exposes one sanitized daily signal at each 80% and 100% reservation threshold. Connect a monitoring worker to forward these signals and set real billing alerts in the provider console; reservations are a conservative cost proxy, not invoiced spend. Configure a scheduled service-role call to `prune_ai_guard` to remove expired records even on quiet days.

The HTTP body reader enforces the actual 4.1 MB request limit whether or not a length header is present. AI input and provider context have their own limits. Production staging must verify provider credential handling, quotas, alert delivery, and permission filtering with separate synthetic event data before enabling live AI.

### Retry-safe QR check-in and comments
Apply `supabase/migrations/20261220_retry_operations.sql` to staging before testing the gate or sending task comments through the updated app. The legacy admissions and their rules are preserved. The new API expects a fresh UUID `requestId` for each deliberate scan, manual entry or comment; a timeout retry must reuse its original ID and input. New intentional comments or scans use a new ID. If an acknowledgement is missing, use **Recheck** and wait for a confirmed result before admitting the guest.

Gate receipts store only the operation fingerprint, event/actor, outcome and registration reference, not the QR token or photo. Retain receipts through the event and its operational retry window; do not purge active-event receipts. Ordinary comment text still lives in the existing event task discussion. A distinct comment can intentionally repeat the same wording. The demo keeps unresolved requests in the current browser session view, not as raw QR tokens in persistent browser storage.

### Hosting health and request logs
Use `GET /api/health` as the process liveness endpoint. It returns only `{"ok":true}` without calling Supabase or Gemini. Start with a startup grace period appropriate to your build (for example 30–60 seconds), 10-second probe intervals, a 2-second probe timeout and a restart after three consecutive failures. Rehearse a stopped instance, automatic restart or replacement, and local-to-hosted routing on staging. Keep deployment readiness separate: run a protected synthetic smoke check for authentication, database migrations, storage and check-in. Do not restart a healthy app instance just because an upstream provider is temporarily unavailable.

API and health responses carry a server-generated `X-Request-Id`. Search hosting logs for that ID in the `crewpass.request` event. Logs include a bounded action and error-code category, HTTP status and elapsed time, not request bodies, user IDs, URLs, tokens, stack traces or provider diagnostics. Error responses are logged; sample successful requests with `CREWPASS_REQUEST_LOG_SAMPLE_RATE` (default 0.01). Configure alerts for sustained 5xx, high latency, repeated restarts and missed check-in acknowledgements. Confirm log delivery and access on staging.

Apply `supabase/migrations/20261220_state_pagination.sql` before enabling the updated event workspace on staging. The event state sends the first bounded task and discussion pages; additional pages use event-scoped cursors. Counts are separate from the currently loaded rows.
