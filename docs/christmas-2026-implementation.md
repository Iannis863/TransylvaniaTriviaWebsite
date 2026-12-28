> Document istoric. Înscrierile, lansarea, simularea și exportul au fost retrase. Folosește [procedura de închidere](priority-1.md).

# Pariul de Crăciun 2026 · Implementation report

**Release of 23 December 2026.** The campaign defaults to disabled. The organizer must freeze the real reference and schedule the opening before 17:50 Bucharest time. The release contains no real reference or participant data. The [Romanian operator guide](pariul-de-craciun-2026.md) includes the launch checklist, preview steps, moderation and redemption instructions, masked social copy and deletion schedule.

## File inventory

| Area | Files | Purpose |
| --- | --- | --- |
| Routing and landing page | `client/src/App.tsx`, `client/src/pages/Home.tsx`, `client/src/components/HeroSection.tsx`, `client/src/components/ChristmasLink.tsx`, `shared/custom-events.ts` | Reserve the slug, handle both direct URLs, carry a single allowlisted source and keep registration visible on phones during the contest. |
| Entry and rules | `client/src/pages/Christmas.tsx`, `client/src/pages/ChristmasRules.tsx`, `client/src/components/EditionCountdown.tsx`, `client/src/components/FooterSection.tsx` | Romanian review, confirmation, public results, anchored rules, shared countdown calculation and social icons. The giveaway page and admin preview use the supplied festive artwork in `client/public/logo-christmas.webp`. The homepage keeps its regular logo. |
| Admin | `client/src/pages/AdminPanel.tsx`, `client/src/components/AdminChristmas.tsx` | Isolated preview, one-time scheduling, moderation and appeal history, publication, export, outreach, consent, prize and retention controls. |
| Shared definitions | `shared/christmas.ts`, `shared/christmas-rules.ts` | Schedule, lossless numeric input, account validation, disclosure strings, DTOs and supplied v3 rules. |
| Server | `server/christmas.ts`, `server/christmas-review.ts`, `server/routes.ts`, `server/scheduler.ts` | Transactions, authorization, projections, ordering, moderation, retention and daily cleanup through the existing notification job. |
| PostgreSQL | `migrations/0001_christmas_2026.sql`, `schema.sql` | The same versioned SQL is included in the repository's automatic schema initialization. |
| Verification | `server/christmas.test.ts`, `tests/browser/christmas.spec.ts` | Isolated database, HTTP, browser and responsive regression tests. |
| Local simulation | `script/local-preview.mjs` | `PORT=3342 npm run dev:local -- --christmas` opens the homepage campaign with a disposable database, fictional reference and simulated time. The production entry point receives no override. |
| Handoff | `docs/pariul-de-craciun-2026.md`, `docs/christmas-2026-implementation.md` | Operational and technical instructions. |

## Storage and access

The migration adds `christmas_campaign`, `christmas_entries`, `christmas_audit` and `christmas_outstanding`. The seed contains no answer. The first authorized scheduling transaction freezes the reference, regulation, declaration, optional disclosure and version. Database triggers prevent overwriting the frozen configuration or original receipt fields. Each entry records its own eligibility acceptance and separate publication choice with timestamps. The existing schema initializer applies changed SQL inside its locked transaction. No destructive reset or additional schema push is needed.

`GET /api/christmas` returns an explicit public projection. `POST /api/christmas` accepts only the versioned entry shape. No response echoes a submitted guess. The success view uses only its in-memory submission. Shared readers and exclusive writers lock the campaign row. PostgreSQL time is sampled after the lock, and the receipt timestamp and immutable sequence establish the order. The active platform and canonical handle have a partial unique index. Exact retries with the same request UUID return the same acknowledgment. Competition ranking uses integer arithmetic, receipt time and sequence. A human must establish common identity across accounts.

Admin reads, mutations and CSV export use existing admin authentication at `/api/admin/christmas` and `/api/admin/christmas/export`. Responses prohibit caching. No standing appears before cutoff. A reviewed candidate list and matching revision are required for manual releases. Individual deadlines derive from each actual announcement. Ticket redemption is conditional on the assigned edition, identifier, team, date and unredeemed state. No booking, acquisition, mail or game records are written by this feature.

The public results projection suppresses individuals at 30 days. Daily cleanup starts at day 89 to allow a daily run before the 90-day limit. It removes identifiable receipts and audit rows, retaining anonymous counts and minimal open cases. A manual admin fallback uses the same logic. An archived campaign still participates in cleanup.

## Verification and limits

- All seven supplied reference cases passed separately. The public regulation matches the supplied v3 Markdown with the requested removal of the family definition in section 2 and the revised one-entry wording in section 5. A scan of public build output found no private handoff, test fixture answer or campaign database code.
- TypeScript and the production build passed. Vite reported the main bundle above its 500 kB warning threshold.
- All 124 repository server tests passed. Disposable PGlite transactions covered migration replay, boundaries, frozen values, failed commit handling, duplicate races, moderation, ranking, consent, reserves, simultaneous redemption, retention and a one-winner HTTP flow. PGlite serializes its connection. These tests do not measure throughput or network behavior on hosted Neon.
- The final Playwright run passed 128 cases, skipped six existing duplicate viewport cases and had zero failures. Earlier runs exhausted the loopback authentication bucket in other suites. A separate fixture address for the campaign browser context, including popups, resolved it without changing application limits. Browser verification used isolated Chromium with desktop and mobile projects. The active public UI used synthetic API responses. The protected preview and disabled public state ran against the local app. A separate Chromium walkthrough with animation enabled used a disposable PostgreSQL database and fictional clock to exercise the real setup form, public entry, source attribution, manual releases, DM verification, assignment, redemption and archival. It caught an animated logo intercepting clicks. The link now sits above the glow. The 320, 390, 430 and 1440 pixel checks covered registration visibility and the giveaway flow. The signed-out Facebook share link resolved to the Transilvania Trivia page in Cluj-Napoca.
- This is a small, single-campaign implementation. The admin view loads the full entry history. The existing process-local request limiter is a coarse abuse control. The shared admin login records decisions without identifying which organizer used it. Correct account ownership, timely DM receipt, the fallback venue date, external deletion and actual reservation confirmation require organizer review.
- Production infrastructure, inbox access, media rights, official disclosures, legal classification, provider locations, transfer arrangements, cron execution and approval of the proposed terms remain owner checks. A missed start requires a newly approved date in both the code and rules before enabling. Never backdate.
