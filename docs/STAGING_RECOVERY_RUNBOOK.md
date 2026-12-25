# CrewPass staging and recovery runbook

Status: local verification only. Do not use these steps against production or the old/demonstration database. Staging is a separate project with synthetic data only; never reuse credentials or release test data publicly.

## Deployment gates

1. Confirm the exact Git revision to test, isolated staging project ref and HTTPS preview origin. Check that no production variables or privileged keys enter the browser bundle. Keep live AI off and push notifications off until their own tests. Set environment-specific secrets directly in the provider console, never in chat or Git.
2. Create an isolated working copy of the migration sequence. Verify the stage project name and ref; dry-run database migration; inspect the exact pending list. Obtain explicit approval before applying. After applying, check migration history and a repeat dry run with zero pending. Stop at first error; never reset or mark a migration applied manually.
3. Deploy Preview against the staging project only. Test /api/health as process liveness and /api/ready as dependency readiness. Require HTTPS, request ID, no-store, scoped real sign-in and correct OAuth callback. A ready response checks configured dependencies, not application capacity.
4. Verify custom SMTP with real test email OTP, both confirm-signup and magic-link templates using the token. Test participant and crew on three independent verified identities. Include a different event and deliberately rejected cross-team and cross-account requests. No bypass of OTP, consent, roles or invitation approval.
5. Confirm Android Chrome and iPhone Safari/Home Screen app, actual camera and QR, duplicate retry/recheck, notifications permission, offline error and reconnect. Browser emulation is not real-device verification.
6. Execute progressively larger full journeys only with synthetic data in an isolated environment and provider plan/budget approval. Stop first failing tier. Target p95 <5 seconds, zero incorrect admissions or data leakage, no unexpected errors. Distinguish concurrent arrivals from total event attendance. Current local 250 tier FAIL, 10,000 NOT VERIFIED.
7. Confirm a monitored alert arrives and that a stopped deployment instance is replaced. Stage a one-hour soak and recovery test; no public release until scoped identity, camera and data safety pass.

## Recovery and backups

Local rehearsal: scripts/local-backup-drill.ps1 uses a fresh, network-isolated PostgreSQL container, runs all migration/test fixtures, seeds 100 fictional attendee records, dumps to a disposable archive, restores into a second database in that container, compares seven table data fingerprints and asserts RLS, permissions and uniqueness. It does NOT exercise Supabase hosted backup settings, object storage bytes, OAuth, secret management or recovery time at production data volume.

For staging before any launch:
- Verify whether backups and point-in-time recovery are actually available on the chosen plan. If not, establish an encrypted, access-controlled logical export schedule with retention and a measured recovery point objective. Do not commit backup archives or download real user information to an untrusted device.
- Backup private selfie/receipt/avatar storage independently; a database dump contains references, not object bytes. Inventory and compare restored object counts and hashes to restored database references; verify storage ACLs, signed URL expiry and ownership.
- Preserve configuration/secret references separately (never plaintext in Git): correct Supabase ref, auth redirect, SMTP, Google OAuth, pass signing key, push and provider controls. Rotate compromised secrets; do not casually rotate the pass key if active passes depend on it.
- Restore only into a new isolated test database or project, never overwrite active staging/production. Validate migrations, permissions, counts, event membership, registrations, scan receipts, duplicate refusal and a complete test journey. Measure elapsed time, lost-data interval, and document exceptions. Set an agreed RPO/RTO from measured evidence.

## Rollback

- Keep the last verified app revision and migration list, protected preview URL, and recovery archive. Before a risky release, record health, latency, and migration checks.
- If the new revision fails auth, leakage protection or gate correctness, stop promotion and suspend the affected staging flow. Restore the previous preview/app deployment only if its DB schema is compatible. Avoid trying to reverse migrations blindly; use a tested forward compensation or restore to a separate target after explicitly approving cutover and reconciling admissions. Never delete active admission receipts to clear a fault.
- Rerun readiness, login, role isolation, create-event, registration/pass, scan/duplicate and recheck, and notification smoke tests before reopening.

## Monitoring

- Structured request log: use X-Request-Id to locate a request; log status/action/duration/category, not tokens, photos, raw errors or names. Sample successful traffic; errors always logged.
- Configure alerts and confirm actual delivery for repeated auth failures, sustained 5xx, p95 >5s, provider limits/storage errors, gate uncertainty and DB/pool saturation. Do not claim monitoring is connected until a deliberate test alert is received.
- Configure service-only quota expiry cleanup daily; set budget alert/cap before high concurrency. Hosted scheduler, alert delivery, backup automation, actual instance recovery, 60-minute soak, and production capacity remain NOT VERIFIED.
