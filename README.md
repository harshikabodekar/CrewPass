<div align="center">

# CrewPass

**One event. One shared plan. A clearer path from preparation to the gate.**

An AI-assisted, role-aware event operations platform that connects planning, crew coordination, attendee registration, QR admission and live updates in one mobile-first workspace.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-App%20Router-111111?logo=nextdotjs)](https://nextjs.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![Gemini](https://img.shields.io/badge/Gemini-Structured%20AI-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev/)

[Local demo](#run-locally) · [AI engineering](#ai-engineering) · [Architecture](#system-architecture) · [Verification](#verification--release-status)

</div>

## Why CrewPass?

Events don't fail only because of missing ticketing software. They fail when task ownership is unclear, information is fragmented across group chats, a schedule changes without reaching attendees, or a gate cannot tell whether a pass has already been used.

CrewPass treats these as one operational problem. An organizer publishes the event and its rules, the crew coordinates the work, participants receive event-specific passes, and gate staff verify admissions. AI reduces the time spent converting a messy event brief into a useful plan; it does not make decisions about who can enter or who has elevated permissions.

## Product at a glance

| Role | What the workspace enables |
| :--- | :--- |
| **Organizer** | Create and brand an event, configure eligibility, invite co-organizers, approve crew, manage teams, publish schedules and updates, review expenses and export aggregate reports. |
| **Lead** | Create and assign tasks within the approved team, track individual and team progress, coordinate blockers and reviews, and record authorized manual entry with a reason. |
| **Coordinator** | Accept assignments, mark work stuck or done, request help, discuss tasks, submit expense evidence and request an additional team. |
| **Participant** | Join an event through its link, verify an eligible email, consent to selfie capture, obtain a signed QR pass and follow the live schedule. |
| **Gate staff** | Look up registered attendees, verify a signed pass online, compare the consented photo, and receive a clear admitted/duplicate/recheck result. |

Additional workflows include multi-day admissions, private guest invitations, capacity-limited workshops with waitlists, event templates, opt-in phone notifications and responsive light/dark dashboards. Expenses track records and evidence; CrewPass does not process payments.

**Invitations and accounts.** Organizers generate signed, role-bound crew invitation links (valid for seven days); a valid link is required to request crew access, and an organizer still approves each request. Existing approved and pending members retain their membership. Older unsigned crew links must be regenerated. Organizer and special guest invitations keep their own restrictions; attendees follow the organizer's registration policy. Invitation email drafts support editing the recipient, subject and message, then opening Gmail or the device's email app for sending; no automatic email delivery or added OTP quota usage. The authenticated account's event list refreshes when the app regains focus and periodically while open. Use the same verified email and the same CrewPass deployment on every device; a phone number is a contact field, not a reason to merge identities.

## AI engineering

CrewPass deliberately separates **probabilistic generation** from **deterministic operations**. The model is a bounded collaborator, not an administrator.

| Capability | Engineering approach |
| :--- | :--- |
| Event planning | Transform an unstructured brief into a bounded JSON task draft with teams, descriptions and deadlines. Organizers review, edit and approve before anything is saved. |
| Voice-to-task | Convert a short recorded instruction into structured task proposals. Match named people against eligible crew; ambiguous names stay unassigned for review. |
| Grounded event assistant | Rank relevant, permission-filtered task records, pass bounded evidence to the model, validate its selected reference, and construct answers from actual records. If evidence is missing, say so. |
| Task nudges | Draft a suggested follow-up from relevant task context. A human approves the message before sending. |
| Theme generation | Return two structured palette options at a time, validate hex colors and text contrast, preview the event/pass, and generate additional distinct options on request. |

### Prompt-to-action lifecycle

```mermaid
flowchart LR
    U["User brief / voice / question"] --> A["Server session + role check"]
    A --> C["Scoped context & input limits"]
    C --> G["Shared quota + request dedupe"]
    G --> M["Gemini structured response"]
    M --> V["Schema, bounds & reference validation"]
    V --> R["Preview / grounded response"]
    R --> H{"Human approval for writes"}
    H -->|Approve| D["Authorized API mutation"]
    H -->|Reject or edit| R
    V -->|Invalid or missing evidence| F["Safe error or abstention"]
```

The interesting engineering decisions:

- **Bounded context and grounding:** event/team scope is resolved before provider access. Task retrieval is lexical over actual records, not a claim of a trained retrieval model or vector database. Missing evidence produces an explicit abstention.
- **Structured output:** generated task and theme objects are validated in code, including field allowlists, maximum sizes, deadlines, eligible ownership and color validity. Model text never becomes an arbitrary command or database query.
- **Human-in-the-loop:** drafts are editable; mutation endpoints independently enforce authorization. The model cannot assign a role, change an eligibility rule, admit an attendee or bypass consent.
- **Reliability and cost control:** request single-flight, shared database reservations, deduplication, bounded input/output, operation-specific deadlines, transient-only retry caps, sanitized failures, usage logging and an AI kill switch.
- **Privacy boundaries:** provider requests exclude raw selfies and phone fields; email/phone-like strings are redacted where possible. Task text and explicitly submitted voice audio can still contain personal information, so avoid sensitive input and apply provider/data-retention controls before release.

Live AI is **off by default**. Enable only after configuring a server-side Gemini key, approved model and quota guard. A theme-only scope permits palette generation without enabling other live AI actions. Local demo suggestions are labeled samples, not live inference. See [operations notes](docs/OPERATIONS.md).

## System architecture

```mermaid
flowchart TB
    B["Mobile / desktop browser"] --> N["Next.js App Router UI"]
    N --> API["Route handlers: auth, validation, role/event checks"]
    B --> AUTH["Supabase Auth: email OTP / crew Google OAuth"]
    AUTH --> API
    API --> DB["PostgreSQL: events, memberships, tasks, registrations, receipts"]
    API --> ST["Private object storage: consented images"]
    API --> Q["Signed QR verification + atomic admission"]
    Q --> DB
    API --> AI["Bounded Gemini adapter"]
    API --> PUSH["Opt-in web push"]
    DB --> N
```

| Layer | Technology |
| :--- | :--- |
| Application | Next.js App Router, React, TypeScript, Tailwind CSS |
| Identity and data | Supabase Auth, PostgreSQL, Row Level Security, private Storage |
| AI | Google GenAI SDK, Gemini, structured response validation |
| Admission | Signed event-specific passes, ZXing WASM QR scanning, transactional duplicate protection |
| Image handling | Sharp, client-side normalization, HEIC/HEIF support |
| Reliability | PostgreSQL-backed request limits, paginated reads, atomic mutations, idempotency, health/readiness and structured request logs |
| Delivery and QA | Vercel preview hosting, Dockerfile, GitHub Actions, Node test runner, Playwright, SQL integration suites |

### Security and admission invariants

- Roles are event-specific, granted by approved membership rather than the role selected on the login screen.
- Attendee enrollment requires a verified email-code session. Organizer-defined domains are matched exactly; a lookalike or subdomain is not implicitly accepted. Restricted links display the expected domain and block mismatches before requesting an email code. The server enforces eligibility again at registration.
- Public event information is separate from private crew data. Participants cannot obtain internal task records or privileged keys. Private event schedules only become available after registration.
- QR credentials are signed, event-bound and checked against the permitted admission day. A successful scan and its audit are committed atomically; retries use the original request ID and deliberate duplicate scans are rejected. The exported QR can be presented offline, but admission requires an online verification.
- Server-only credentials never enter the frontend. Private photos use limited-access storage and short-lived signed URLs; consent and retention matter independently of authentication.

## Run locally

**Requirements:** Node.js 22, npm and Git. No API credentials are needed for the synthetic demo.

```bash
git clone https://github.com/harshikabodekar/CrewPass.git
cd CrewPass
npm ci
npm run demo
```

Open http://127.0.0.1:3101, select a role, and choose **Explore demo**.

| Synthetic demo login | Value |
| :--- | :--- |
| Demo ID | demo@crewpass.test |
| Demo password | CrewPassDemo! |

These credentials work only in the local fictional demo. Do not put real photos, personal or financial data into demo fixtures. The production build does not expose demo login. Run the demo on another loopback port with `npm run demo -- 3102` if needed.

### Try the full workflow

1. Enter as Organizer and create or select a sample event. Configure access, schedule and team tasks.
2. Draft a plan with the sample AI planner and approve it. Switch to Lead and assign a task.
3. Switch to Coordinator, accept the task and request help if blocked.
4. Enter as Participant, grant camera permission, capture a synthetic selfie, consent and register.
5. Open Gate staff, scan the pass and scan it again. The first admission succeeds and the second is refused as duplicate. Use **Recheck** if a response is lost.

### Connect your own isolated services

Copy `.env.example` to `.env.local` and enter values locally. Do not commit the file. Use a dedicated non-production Supabase project for development/staging.

| Variable | Purpose |
| :--- | :--- |
| NEXT_PUBLIC_SUPABASE_URL | Isolated project URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Public client key |
| SUPABASE_SERVICE_ROLE_KEY | **Server only**; privileged service key |
| PASS_SECRET | **Server only**; unique strong pass signing secret |
| GEMINI_API_KEY / GEMINI_MODEL | Optional server-side provider configuration |
| CREWPASS_LIVE_AI_ENABLED | Default `0`; explicitly enable verified scope |
| CREWPASS_LIVE_AI_SCOPE | `theme-only` or `all` when AI is enabled |
| CREWPASS_PUSH_ENABLED + push credentials | Optional opt-in notifications |

For a new database, apply `supabase/schema.sql` once, then all migration files in the canonical sequence returned by:

```bash
node --input-type=module -e "import {migrationFiles} from './scripts/migration-order.mjs'; console.log(migrationFiles().join('\n'))"
```

For an existing database, apply only pending migrations in that order after a verified dry run. Do not reset a live database or run synthetic SQL fixtures against it. Configure numeric email OTP templates using `{{ .Token }}`, custom SMTP delivery, the exact HTTPS origin/redirect URL, and optional crew Google OAuth in Supabase.

```bash
npm run dev -- -H 127.0.0.1
```

Camera and microphone require localhost or HTTPS. For staging deployment, configure the public values at build time and server secrets in Vercel's environment settings; keep staging separate from production. Follow the [staging recovery runbook](docs/STAGING_RECOVERY_RUNBOOK.md).

## Verification & release status

The December 25 release candidate is a functional staging-tested implementation. Local checks and actual staging observations are identified separately.

| Verification | Result |
| :--- | :--- |
| Unit tests | **119 / 119 passed** |
| Isolated SQL integration suites | **21 / 21 passed** |
| TypeScript and production build | Passed |
| Browser registration-to-gate journey (synthetic/local) | Passed including selfie consent, QR refresh, duplicate rejection and used-pass display |
| Mobile, tablet and desktop layouts | 50 responsive role/theme/width checks |
| Isolated staging HTTPS, liveness and readiness | HTTP 200 |
| Staging restricted-domain login | Wrong addresses blocked before OTP; eligible request targeted isolated Auth provider (intercepted) |
| Staging custom SMTP | Three real numeric code deliveries; not evidence of production email volume |

### Performance evidence, not a capacity guarantee

| Scenario | Measured outcome |
| :--- | :--- |
| 6,000 synthetic local demo journeys, six concurrent | All registered, issued and admitted; sampled duplicates refused. Journey p95 1.85 s. |
| Local production-build journey ramp, 100 concurrent | p95 3.49 s; zero errors |
| Local production-build journey ramp, 250 concurrent | p95 8.17 s; zero errors, **misses <5 s target** |

These results were measured in local synthetic environments; they are not evidence that a hosted deployment supports 7,000–10,000 concurrent users. Target admission capacity must be established with a separate, realistic hosted load/soak test. Real eligible-domain OTP login, physical iPhone/Android camera/push, production mail volume, monitored recovery and backups remain launch gates. Paid ticket checkout is disabled.

```bash
npm test
npm run build
npx tsc --noEmit
```

GitHub Actions runs build, unit, browser and disposable database checks. Integration scripts can create synthetic records, so run them only against a disposable loopback or explicitly isolated test environment. See [QA evidence](docs/QA_LOG.md) and [operations notes](docs/OPERATIONS.md).

## Repository map

```text
app/                 Role-aware UI, public event pages and API routes
lib/                 AI adapter, guards, admission, authorization and data services
public/              PWA assets, worker and image licenses
supabase/            Baseline schema and ordered database migrations
scripts/             Local demo, guarded regression and load-test tools
tests/               Node unit and transactional SQL tests
docs/                QA evidence, recovery and operations
.github/workflows/    CI verification
```

---

**Built by Harshika Bodekar** · [Portfolio](https://harshiibuilds.vercel.app/) · [GitHub](https://github.com/harshikabodekar)

CrewPass is an engineering project focused on grounded AI, reliable state transitions, and human-centered event operations.