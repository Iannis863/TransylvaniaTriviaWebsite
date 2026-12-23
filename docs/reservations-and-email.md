# Reservations and email · G2 technical report

23 December 2026 · Baseline `85cf1b2`

## Findings and evidence

There was no G1 report in the project. I traced weekly signups and approvals in `server/routes.ts`, custom signups in `server/custom-event-routes.ts`, account and game hooks, calendar and venue changes, `server/scheduler.ts`, the delivery queue in `server/notifications.ts`, the Resend adapter in `server/email.ts` and the admin preview and edit routes.

The reported sample had 36 of 37 reminders accepted during the same minute as a confirmation. On the baseline, a signup or approval after local noon queued both messages and immediately drained the booking's pending deliveries. The weekly eligibility check ignored the confirmation time. Special events used a separate 24-hour window. A scheduled pass could also retry a delayed confirmation at the same time as a reminder.

I reproduced the immediate hooks locally with a synthetic booking ID per case, edition `s1-e1` on 6 October 2026 at 20:00 Bucharest time and an intercepted successful sender. These times are simulated.

| Case and recipient | Baseline result | G2 behavior |
| --- | --- | --- |
| Early booking, `early@example.test` | Confirmation on 5 October at 10:00. No later request meant no further work without a scheduler. | The first eligible scheduled check sends the reminder independently of signups. |
| Same-day booking, `late@example.test` | Confirmation and reminder both recorded at 14:00 on 6 October. | One immediate confirmation including arrival and start. |
| Waiting team accepted, `approved@example.test` | Confirmation and reminder both recorded at 14:00 on 6 October. | One promotion with arrival and start. |
| Delayed confirmation or promotion | Both kinds could be pending for one recipient. | A pending or post-noon confirmation or promotion for that booking, event and address suppresses the separate reminder. |

These results establish a reproducible cause. They cannot establish which live rows followed that path. No production records, saved overrides, scheduler logs or provider dashboards were accessed. No production writes, provider requests, real mail, live cron execution or deployment were performed for this work.

### Historical review

The following read-only query groups results without returning recipient addresses. Run it on an authorized snapshot to compare the last recorded acceptance minute, booking, edition, event instant and normalized recipient. Replace the date range as appropriate. A retry or late worker can still require request logs for attribution. Historical rows already lost through legacy cascade deletion cannot be recovered from this table.

```sql
WITH per_recipient AS (
  SELECT r.edition_id, d.registration_id, d.event_date, lower(trim(d.email)) AS recipient,
    min(d.sent_at) FILTER (WHERE d.kind IN ('confirmation','promotion')) AS accepted,
    min(d.sent_at) FILTER (WHERE d.kind = 'reminder') AS reminded
  FROM app_email_deliveries d
  JOIN app_registrations r ON r.id = d.registration_id
  WHERE d.sent_at IS NOT NULL AND d.event_date >= DATE '2026-09-01'
  GROUP BY r.edition_id, d.registration_id, d.event_date, lower(trim(d.email))
)
SELECT edition_id, event_date, count(*) AS reminders,
  count(*) FILTER (WHERE date_trunc('minute', accepted) =
                          date_trunc('minute', reminded)) AS same_minute
FROM per_recipient
WHERE reminded IS NOT NULL
GROUP BY edition_id, event_date
ORDER BY event_date;
```

## Booking access and transactions

- `server/booking-access.ts` scopes a 256-bit HMAC to the booking, ownership generation, current leader and normalized contact. It uses the database's persistent secret with a distinct domain label. Local memory storage uses a process key. Only the SHA-256 verifier is stored under `content:booking-access:<id>`. No secret is added to the booking API, history or preview.
- The absolute URL uses `https://transilvaniatrivia.ro/api/rezervare` with a fragment. The standalone Romanian document clears the fragment before making requests. It has no external assets, analytics, cookie dependency or referrer. Requests use a bearer header. A page refresh requires reopening the original email. Anyone holding a valid forwarded owner link can use it, so disable provider click tracking and redact authorization headers in any external monitoring.
- GET and HEAD are read-only. Only a strict JSON POST with the current version and action can change the booking. Destructive actions also require separate confirmation. The server checks authorization again under the team and edition locks. Cancellation, withdrawal, contact replacement, leadership transfer, date or venue changes and event cancellation invalidate prior credentials. Eligible new owners receive fresh access. Links expire 24 hours after start. The earlier of 19:00 local and event start closes changes, including at the boundary. An already-open page also disables controls at the cutoff.
- The only participant edit is 1–6 people. The configured inventory is tables, with one table per confirmed booking. A smaller party frees no table. Waiting edits retain the original timestamp and ID. Changes leave account membership and the team name untouched. No public deletion control was added.
- `server/booking.ts` uses the existing edition transaction and capacity settings. FIFO is ordered by original registration time and then ID. A confirmed release, a real capacity increase or an available table before a new signup fills eligible waiting entries first. A waiting withdrawal alone never promotes. The existing manual approval remains available to organizers. Fixed and staged policies keep their configured limits and cannot displace confirmed teams.
- Changes, promotion claims and per-recipient delivery records commit together. Delivery starts after commit. A failed provider request can retry only its existing delivery. Organizer releases can promote after 19:00 until start, with a prominent late notice. An unpublished special event pauses delivery. Explicit cancellation stops new admissions, reminders and promotions before staging one notice per affected recipient. The original booking records stay available for audit. Removing a booking detaches its redacted delivery history before the legacy cascade can delete it.

## Email matrix

`shared/mail.ts` defines the catalog and variables. **Admin → Emailuri** provides 31 audience and status previews, with controls for special events, game availability and the cutoff. The demo button uses an inert fragment. Preview uses synthetic names and a demonstration reset code and never sends. Current subject and intro overrides remain stored per language, kind and audience. The screen identifies nonempty overrides for the selected language. Clear the appropriate subject or intro and save to restore the default. Review older custom cancellation suggestions manually. No saved override was overwritten.

“Team” below means the guest contact alone or the verified captain and current registered members, addressed individually and deduplicated by normalized address. Only the owner receives an active management button. Waiting entries use “Gestionează înscrierea”. Registration mail follows the signup language, account mail follows the account language and organizer alerts use Romanian.

| Kind | Trigger and audience | Additional behavior |
| --- | --- | --- |
| `confirmation` | Confirmed signup, team | Immediate. Games invitation only for the exact linked playable edition. |
| `waitlist` | Waiting signup, team | Conditional fee and no promised position. |
| `promotion` | Organizer or automatic acceptance, team | Replaces the confirmation. Same games check. |
| `reminder` | Eligible event-day check, team | Confirmed before noon. One per recipient and schedule. |
| `headcount` | Committed size change, team | Old and new sizes, current status and revised estimate. |
| `cancelled` | Confirmed booking removed, team | Receipt without management access. |
| `withdrawn` | Waiting entry removed, team | Separate receipt without management access. |
| `rescheduled` | Material date, time or venue change, team | Previous and current details, status and updated owner access. |
| `event-cancelled` | Event cancelled, confirmed and waiting teams | No individual cancellation cascade. |
| `owner` | Ownership or owner email changed, new contact | Updated access while eligible. |
| `waitlist-admin` | New waiting entry, organizer | One alert and the protected admin destination. |
| `promotion-admin` | Automatic promotion, organizer | Occupied tables, remaining queue and late flag. |
| `password-reset` | Account request, account holder | Existing direct sender, ten-minute code, no durable queue or real code in history. |
| `welcome` | Account created, account holder | Team setup, invitation code, captain registration, games and verified results. Seven-day retry horizon. |
| `games-completed` | Five current solves, each eligible team member | First solver from `app_weekly_puzzle_progress.solved_by_user_id` for each game. Missing or contact-like names fall back to “Rezolvat în echipă”. The category stays out of email. Existing week, reset and deduplication rules apply. |

The standard event uses arrival 15 minutes before start, 10 lei per person, estimated total, cash or card and a direct Maps search. Special events use their own venue, page and authored fee label. A recognizable numeric per-person rate produces an estimate. For a team price, donation or other free text, the original label is retained. Special events have no separate payment-method field. Include the method in the fee label when relevant. The 15-minute arrival offset is an implementation assumption for nonstandard starts.

## Scheduler and recovery

The repository documents Vercel Hobby. The actual subscription, production environment variables and active schedule could not be verified from local files. `vercel.json` retains one daily GET to `/api/cron/notifications` at `0 10 * * *` UTC. The route requires `Authorization: Bearer <CRON_SECRET>` and fails closed if unset. `api/index.js` runs the five-minute in-process interval only outside Vercel. The Vercel function requests a 300-second limit.

[Vercel's cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) allow one run per day per Hobby job, within its UTC hour. The configured check therefore falls in 12:00–12:59 in winter and 13:00–13:59 in summer in Bucharest. [Vercel's cron operations guide](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) says failed invocations are not automatically retried. A missed daily check can lose the entire reminder window. A quiz starting before noon has no separate reminder window. No delivery time or inbox arrival is guaranteed.

**Recommended live setup for reliable recovery**

1. Verify the hosting plan and runtime duration. Set the same high-entropy `CRON_SECRET` in the production function and a trusted scheduler's secret store. Keep the existing database and Resend configuration. Verify the sender domain and disable tracking for private links.
2. On Hobby, configure an external HTTPS scheduler at `*/5 * * * *` UTC, daily including Wednesdays. Use GET `https://transilvaniatrivia.ro/api/cron/notifications` with the bearer header above. Use the canonical host without forwarding credentials through redirects. Set a 300-second timeout, prevent overlapping runs, alert on non-2xx responses and inspect the JSON `failed` count. On a plan supporting five-minute native cron, changing the existing job's schedule is another option. Neither configuration was activated here.
3. For a missed check, invoke the same authenticated job from the trusted scheduler before start. A later check re-evaluates booking status and the current schedule. After start the reminder expires. No signup is required. Review **Emailuri** and the provider logs before any manual resend.
4. Production claims up to 300 due rows with five-minute leases and `FOR UPDATE SKIP LOCKED`. The scheduled worker budgets four minutes and reserves time to record results. Large queues can require multiple checks. The retry cooldown is one minute. Stable per-delivery idempotency keys protect retries. Unknown outcomes are held after 23 hours from the first attempt to stay within [Resend's 24-hour deduplication window](https://resend.com/docs/dashboard/emails/idempotency-keys). Investigate held rows in provider logs. Acceptance, rejection, unconfigured transport, pending retry, unknown outcome and expiry are separate from inbox delivery. There is no delivery webhook evidence in this project.

## Migration and rollback

`server/database-init.ts` applies the changed `schema.sql` under the existing schema advisory lock and transaction on first initialization. No production migration ran in this session.

- Registration columns add `booking_version`, `schedule_revision`, `access_epoch` and `confirmed_at`. Legacy confirmed rows use the earliest recorded confirmation acceptance or registration time as a fallback. This is an estimate when historical approval time is unavailable.
- Delivery columns add `context`, `attempts`, `outcome` and `attempt_started_at` plus a registration, recipient and kind index. Existing sent rows, scope keys, queue flags and reminder flags remain in place. The migration does not enqueue messages. Date changes reset reminder eligibility for the new schedule. A venue-only edit keeps previously accepted reminder history.
- Before a future rollout, take a database snapshot. For rollback, pause scheduling and booking writes, let active workers finish, and retain the additive columns and audit rows. Restoring the previous code alone would reintroduce the old reminder logic and could misinterpret new pending kinds. Keep those rows isolated from legacy workers and reconcile committed promotions, schedule changes and outstanding messages before resuming mail. Prefer a forward fix. A full snapshot restore requires reconciling all writes and accepted emails since the snapshot. No automatic reversal of committed bookings or accepted mail is safe.

## Verification

The local test harness strips database and provider credentials. Tests use synthetic recipients, injected clocks, intercepted senders, in-memory fixtures and disposable PostgreSQL via the development-only PGlite dependency. The database test applies the old schema, seeds an accepted legacy reminder, applies the new schema twice, forces a transaction rollback and checks promotion, deduplication and redacted archives. PGlite exercises PostgreSQL semantics in one embedded instance. Independent production hosts, real network latency and provider behavior remain unverified.

### Local results

| Check | Result |
| --- | --- |
| `npm run check` | TypeScript passed. |
| `npm test` | 121 passed, zero failures or skips. |
| `npm run build` | Client and server built. Vite reported chunks above 500 kB. |
| `PLAYWRIGHT_CHANNEL=chromium node_modules/.bin/playwright test` | Final full run passed in 3.5 minutes. 122 passed, six intentional duplicate viewport runs skipped, zero failures. |
| `git diff --cached --check` | Passed. |

The tests cover missing and incorrect cron authorization and one valid fixture-only invocation, summer and winter boundaries, Wednesday editions, concurrent workers, delayed and late confirmations, retries, revoked links, scanner requests, strict payloads, stale versions, simultaneous cancellation, 1–6 players, staged limits, FIFO ties, waiting withdrawals, late organizer promotions, rescheduling, event cancellation, account transfers, member privacy and solver attribution. They also check that custom text appears escaped in HTML and as readable plain text.

During verification an earlier browser run timed out during mobile weekly-game teardown. A later run exposed a test event created at the machine’s current hour, causing two incorrect 19:00 assertions in the morning. I stopped that run, fixed the fixture to use 20:00 Bucharest time and added a 17:00 event to verify the earlier cutoff separately. The application’s cutoff rule stayed unchanged.

The clean run passed both desktop and mobile coverage, including the previously timed-out teardown, all 31 preview variants and the new private booking flows. The browser checks covered 320, 390, 430 and 1440 px, keyboard defaults for destructive confirmations, fragment removal and the absence of tokens in request URLs.

### Outstanding operational decisions

Confirm the active Vercel plan and whether to use the external five-minute check. Review the saved template overrides and any special-event fees or arrival times that differ from the assumptions above. These checks require the live operator’s configuration. No change was made to the Christmas campaign.
