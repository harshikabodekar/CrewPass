# CrewPass phone notifications

Disabled by default. The migration must run before enabling this feature. Keep a separate key pair per staging/production environment. Use a stable HTTPS origin: browser permissions and subscriptions are tied to it.

1. Run the installed tool locally: `npx --no-install web-push generate-vapid-keys`. Enter values directly in the host's secret settings. Do not paste secrets into chat or commit them.
2. Set `CREWPASS_PUSH_ENABLED=1`, `CREWPASS_PUSH_PUBLIC_KEY`, `CREWPASS_PUSH_PRIVATE_KEY`, and `CREWPASS_PUSH_CONTACT` (a monitored `mailto:` address). Set `CREWPASS_PUSH_WORKER_SECRET` to a separate random secret of at least 32 characters.
3. Configure a trusted scheduler that can reach this environment to POST `/api/push-worker` with `Authorization: Bearer <CREWPASS_PUSH_WORKER_SECRET>` regularly, e.g. every minute. Do not bypass staging protection or expose the worker secret. Each pass takes at most 20 jobs; task assignment and announcement writes kick off a best-effort pass immediately. Without a scheduler, retries and overflow are not guaranteed.
4. Android: open the HTTPS app in a supported browser. On iPhone/iPad, use Share → Add to Home Screen, then open the installed app. On either device, sign in and open Settings → Phone notifications → Turn on, then grant OS permission. Publish a synthetic announcement or assign a test task from a second account. Verify receipt while the receiving app is closed. Deny or turn off permission and verify no delivery.

When a task is marked Stuck, only eligible teammates receive a help alert. Tapping it opens the request in CrewPass. The first response wins, and the claimant can release it if necessary. CrewPass uses the same notification tag for the Help assigned update; OS lock-screen replacement and timing vary. The in-app request always shows the current state.

Notifications are opt-in per account/device. Lock-screen text is generic: no names, task details, event titles, or attendee data. Opening a notification still requires the same CrewPass event permissions. The outbox retries transient failures at most three attempts total, expires after one hour and discards expired browser subscriptions. Devices or providers can still delay or suppress notifications; do not use it as the only urgent communication channel. No large-event capacity has been verified.
