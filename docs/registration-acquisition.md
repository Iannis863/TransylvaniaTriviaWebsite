# Registration and team acquisition

## Deployment

Deploy the client, server and root `schema.sql` together. The startup routine in `server/database-init.ts` applies the change under the existing PostgreSQL transaction lock. The database role must be able to rename the old acquisition table and create the new table and indexes. No manual Drizzle push, new environment variable or contact backfill is required.

For installations with the former guest/account schema, the migration retains the original table as `app_team_acquisitions_legacy`. Only the earliest valid source per normalized name enters the live table. Registration ID breaks timestamp ties. Invalid and duplicate rows remain in the archive and never feed the report. New installations create only the live table.

The YouTube update extends the source constraint and adds nullable `source_details` to the existing table. It leaves all response values and timestamps intact. The retired `university` identifier remains valid for history, and only the current public choices are accepted for new answers.

## Local verification

After API edits, start a fresh process. Vite reloads the frontend independently of the server. An older process can accept bookings while missing both the survey and report routes. To keep an existing memory preview open, use a free port, for example `PORT=3334 npm run dev:local`. Preview data lasts until that process exits. No outbound mail is sent.

The registration response should contain a signed `receipt` and an `askSource` boolean. A development-only notice flags a missing receipt. Avoid sharing receipts in logs. The confirmation endpoint requires the receipt and returns HTTP 403 without it. A missing route returns HTTP 404.

## Identity and persistence

- Marketing uses only the saved team name. The server trims outer whitespace, collapses interior whitespace, lowercases in the Romanian locale and normalizes to Unicode NFC. Numbers and punctuation remain meaningful. Two teams using the same normalized name share one answer. A renamed team is eligible again if the new name has never answered.
- Both the question and the report use the same validated source identifiers. Unanswered bookings, earlier attendance and account records never suppress a question. If the lookup fails, the question remains available and the write rechecks eligibility. A failed save can be retried independently of the booking.
- Each successful registration receives a one-hour signed receipt scoped to the registration, edition and normalized name. A changed name invalidates the old write permission. Booking ownership and leaderboard rules are independent.
- PostgreSQL enforces a unique normalized name and a primary key on registration ID. Conflicting inserts preserve the first saved answer. The original confirmation can fill the optional referring team for `team` or the explanation for `other` once. Closing or skipping retains the source. Explanations accept up to 200 characters and are returned only in the protected admin report.
- The existing organiser action deletes a reservation. An open confirmation can show cancellation while its receipt is valid. The original acquisition row survives deletion. There is no new cancellation history or customer cancellation endpoint.

## Admin report

The population consists of unique teams with a booking or an original response in the selection, including waiting teams. The response count uses the edition associated with each original answer. A returning team whose only answer was collected outside the selection is counted as having no response in that selection. The all-seasons view counts that answer once. The date shown is the submission timestamp in Bucharest time. It does not establish a team's debut.

Source percentages use the number of answered teams. Named referrals are grouped by normalized, manually entered team name. Spelling variations can remain separate. Unnamed referrals have their own count. YouTube and university events count separately. The university row appears when the selection contains a historical university response. The list of other sources includes only nonempty explanations in the selection. There is no public directory lookup.

## Files changed

| Area | Files |
| --- | --- |
| Pages in `client/src/pages` | `Home.tsx`, `CustomEvent.tsx`, `AdminPanel.tsx` |
| Components in `client/src/components` | `HeroSection.tsx`, `AuthModal.tsx`, `LiveRegistrationSection.tsx`, `RegistrationConfirmation.tsx`, `RegisteredTeamsGrid.tsx`, `TeamRegistrationStatus.tsx`, `AdminAcquisition.tsx`, `AdminCustomEvents.tsx` |
| English translations | `client/src/lib/locales/en.json` |
| PostgreSQL and shared definitions | `schema.sql`, `shared/schema.ts`, `shared/acquisition.ts`, `shared/booking.ts`, `shared/custom-events.ts` |
| Server in `server` | `routes.ts`, `custom-event-routes.ts`, `booking.ts`, `storage.ts`, `database-init.ts`, `acquisition.ts`, `acquisition-identity.ts`, `acquisition-report.ts` |
| Server tests | `server/acquisition.test.ts`, `server/waitlist.test.ts` |
| Isolated browser fixtures | `script/browser-server.mjs` |
| Browser tests in `tests/browser` | `registration.spec.ts`, `site.spec.ts`, `custom-events.spec.ts`, `website.spec.ts` |
