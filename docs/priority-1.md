# CinCin and seasonal artwork

## Before changes

Clean checkout 62c2850. All 124 original backend tests passed with inherited credentials removed. No production data was consulted.

* The campaign still mounted a homepage query, entry UI, source capture, admin tab, launch and preview. The PostgreSQL freeze trigger, serialized review, appeal, claim, fulfillment, cleanup and accepted v3 snapshot already existed in migration 0001 and server/christmas*.ts. Publication and redemption state on the live site are unknown.
* The website library supported manual logo presets. The homepage preloaded a second small logo. There was no calendar resolver. The repository contained logo-hero.webp and logo-christmas.webp. The original named Logo.webp came from the supplied archive.
* Reservation self-service was implemented end to end. LiveRegistrationSection → server/routes.ts → bookTeam/stageBooking → NotificationService.deliver → managementUrl → /api/rezervare → authorizeBooking → editBooking/releaseTable. Tests in reservation.test.ts, booking-db.test.ts and browser/reservation.spec.ts already exercised mutations, PGlite rollback, redaction and a private page. The latter used synthetic special events separately from weekly registration. Automatic FIFO and scheduled local-noon checks already existed. Manual approval staged a promotion without the organiser notice.
* Existing import, survey, staged capacity, game and team identity logic had regression suites. No real editions 10–11 workbook was required.

## Local verification · 28 December 2026

The original status below describes the checked-out application. Results use local fixtures, disposable PGlite and an in-memory browser server with synthetic mail interception. Local tests use no live database, production workbook, operator credentials, provider connections or live cron jobs. Server-side dates are evaluated in Europe/Bucharest. The reference fixture resolves to Season I, edition 12 on Tuesday 5 January 2027 at CinCin, Str. Observatorului 32–34, Cluj-Napoca. The event mail shows arrival at 19:45, start at 20:00, 10 lei per person and cash or card. The application reads edition and venue data dynamically.

| # | At checkout | Work and evidence | Local result and outstanding check |
|---|---|---|---|
| 1 | Campaign still exposed. Review and tickets already existed. | Removed entry UI, launch and normal queries. Added permanent submission closure, direct HTML, protected closeout, frozen published order and retirement. `christmas.test.ts` and `christmas.spec.ts` cover stale POST, auth, saved tab, rollback, claims, reserves, consent, appeals, concurrent use, archive, redirects and late cleanup. | Passed. Organisers must inspect actual publication, messages, tickets and social posts. |
| 2 | Import implemented. | `leaderboard.test.ts` and `priority.spec.ts` import the same synthetic Excel twice through 11. One total of 66, edition 11 worth 11, earlier scores retained, absent distinct from zero. | Passed. Actual 10 and 11 are left for the colleague. |
| 3 | Complete reservation self-service for all four paths. | Kept existing controls. `priority.spec.ts` follows each weekly signup through actual intercepted HTML/text to size edit, reload and cancellation or withdrawal. `reservation.test.ts` and `booking-db.test.ts` exercise authorization, races, failure and persistence. | Passed. Real mail and client rendering unverified. |
| 4 | Automatic FIFO implemented. Manual approval lacked an organiser alert. | Staged the extra deduplicated manual alert and late flag. `reservation.test.ts`, `waitlist.test.ts` and `booking-db.test.ts` cover simultaneous releases, competing signup, stable tie, admin action, cancellation, retry and rollback. | Passed. Verify receipt at the organiser mailbox. |
| 5 | Local-noon suppression and rescheduling implemented. | Retained scheduler. Checked summer, winter, Wednesday, noon ±1 ms, missed pass, delayed confirmation, member change, reschedule, cancellation, auth, previews, overrides and redaction in reservation, notifications, security, website and admin tests. | Passed locally. Hosting cadence, saved copy, acceptance and final delivery remain separate checks. |
| 6 | Configurable stages and fixed limits working. | Unchanged. Reservation fixture checks every registration through 21. Capacity is 12 at 10 confirmed, 15 at 11–13 and 20 from 14. Number 21 waits. Also exercised fixed caps and concurrent final places. | Passed. One table per team of 1–6, no separate venue-wide player limit configured in code. Owner thresholds untouched. |
| 7 | Static presets and campaign-dependent artwork. | New server resolver, persisted schedule and protected editor. `logos.test.ts`, `booking-db.test.ts`, `logos.spec.ts` and website tests cover ±1 ms, DST, rollover, overrides, conflicts, changed and unpublished finales, restart, failed image, preview isolation, a Los Angeles client, timers, resume and button coordinates. | Passed locally. Check selected preset, actual published calendar and CDN after deployment. |
| 8 | Working registration and survey. Short offline layouts needed adjustment. | Preserved full emblem and rounded card, adjusted short-screen spacing, added team autofill and clarified waiting language. Homepage, registration, priority, navigation and viewport specs exercise guest, captain, attendance, scroll, forms, duplicate prevention, survey branches and reports. | Chromium emulation. Real keyboard, toolbar, autofill, hosted fonts and Safari require device verification. |
| 9 | Existing calendar-linked games. | Kept gameplay, keys and normal weekly Pariul, Joker and prizes. Season, game schedule, weekly games and weekly browser tests cover practice, 5 January, Wednesday replacement, independent upcoming event, shared progress, solo and guest play, first solver, five solves, preview and eligible mail. | Passed. Optional analytics disabled in normal fixtures. Explicit statistics tests use local data. |
| 10 | Team identities, links and standings implemented. | Captain and teammate saw the same synthetic 66 in both views. Standings, site and leaderboard tests cover per-edition and mobile rows, aliases, conflict, rename/undo, leadership and tie rules. All 15 editions count. | Passed. Verify real imported names and aliases after upload. |

### Booking and email trace

The weekly signup POST creates the booking and individual delivery records under the edition lock. The registered owner follows the verified leader ID. A guest follows their booking contact. Team name matching is never used for reservation access. The sender adds the private URL only to the owner's eligible copy at delivery. The captain fixture has two account members and signs up three players. The guest needs no account. A reload through the original email proves the updated size of six persisted. In the fixture each eligible person receives one change notice with the new 60 lei total, then one link-free receipt. The waitlist remains conditional and retains its FIFO timestamp. A campaign query parameter does not answer the optional source survey or create a booking referral. Existing tests cover the same normalised team under a new captain, a distinct numeric suffix, YouTube, an optional referring team, Altă sursă and protected counts.

`server/booking-access.ts` stores a verifier and binds access to the booking, generation and owner. The fragment is cleared on the private page. GET/HEAD cannot commit. `server/reservation.ts` checks current authorization, version, status and deadline under lock. A double edit or cancellation can commit once. Invalid sizes leave the previous booking in place. Edits are allowed at 18:59:59 and closed at 19:00:00 and 19:00:01, or earlier at start. The owner screen then becomes read-only, with access expiring 24 hours after start. Leadership or contact changes, material rescheduling, withdrawal and cancellation invalidate the old link.

An early confirmation accepted before event-day noon can get one reminder at the first successful check from noon until start. A pending confirmation, delayed delivery accepted after noon, or confirmation/promotion at or after noon suppresses the extra reminder. In the intercepted missed-noon test, only the early recipient got a reminder. A retry reused the promotion delivery ID. The earlier paired-message regression did not reproduce. Date, time or venue edits update the schedule, owner access and mail. Cancellation blocks new reminders and promotions. See [the earlier technical trace](reservations-and-email.md) for the delivery matrix and private-link precautions.

## Calendar and assets

Untouched, opaque WebP masters are retained in `assets/source/seasonal/`. Run `node script/seasonal-logos.mjs` with libwebp tools to rebuild the seven public 1254 × 1254 WebPs. The earlier homepage used a preprocessed alpha channel derived from brightness. The seasonal exporter tracks brightness barriers from the border, protects enclosed shadows, removes the black matte from open edges and feathers faint perimeter light. It uses lossless alpha and high-quality lossy RGB. No client-side processing, redraw or crop. Bright rays and gold remain vivid. Very faint background particles may blend into the page. Case-sensitive URLs use `?v=2` for these assets and `?v=1` for the legacy file.

| Public path | From local midnight | First midnight without this selection |
|---|---|---|
| `/logos/Logo.webp` | Default outside active windows, including 2 and 5 January 2027 | Next enabled change |
| `/logo-christmas.webp` | Legacy alternative only | No automatic window |
| `/logos/finala.webp` | 20 January and 19 May 2027 in the bundled calendar | 27 January and 26 May 2027 respectively |
| `/logos/valentines.webp` | 9 February, annually from 2027 | 15 February |
| `/logos/paste.webp` | 26 April 2027 only | 4 May 2027. Set future years explicitly. |
| `/logos/halloween.webp` | 25 October, annually from 2027 | 1 November |
| `/logos/ziua-nationala.webp` | 29 November, annually from 2027 | 2 December |
| `/logos/craciun.webp` | 23 December 2026 once, then 15 December annually from 2027 | 2 January of the next year |

The bundled calendars identify edition 15 in seasons I and II as the finale. A published eligible edition controls the dates. Link other seasons explicitly. The start is six calendar days before the final, delayed if necessary to the day after the preceding regular edition. Missing, cancelled and unpublished finals do not trigger it. An expiring override wins, then a finale, an enabled window and finally the original. As a preservation decision, a previously selected custom upload pauses the calendar until the operator selects the original preset. A temporary override still takes priority. The editor warns about this and finale collisions. Live selections are unknown.

Use **Admin → Website → Logo-uri → Calendar și previzualizare**. Edit dates, draft or enable intervals, choose artwork and preview a local date before saving. Use **Revino la calendar** and save to clear a temporary choice. The server rejects overlapping enabled windows, unknown images, expired overrides and stale revisions. Only the resolved image is preloaded. A failed image falls back to the original. The schedule response is private and uncached. New requests see saved edits immediately. Open pages refresh at the boundary, on resume or focus and on the regular 60-second poll. No logo cron is required.

The one-off 2026 transition is a saved boolean. Enabled installations automatically select the new snow artwork without rewriting any stored values. If an override blocks it, use **Revino la calendar → Salvează logo-urile**. If a custom preset is selected, activate the original Transilvania Trivia preset in Website → Logo to resume the calendar. If the owner disabled the transition, enable **Crăciun 2026 · cu zăpadă** and save only if desired.

### Captures

[Desktop contact sheet](priority-1/contact.png) · [Mobile sheet](priority-1/mobile.png) · [Admin](priority-1/admin.png) · [Original comparison](priority-1/Logo-comparison.png) · [Christmas comparison](priority-1/craciun-comparison.png)

| WebP | Desktop | Mobile | Short mobile |
|---|---|---|---|
| Logo | [1440 × 900](priority-1/Logo-1440.png) | [390 × 844](priority-1/Logo-390.png) | [375 × 667](priority-1/Logo-375.png) |
| craciun | [1440 × 900](priority-1/craciun-1440.png) | [390 × 844](priority-1/craciun-390.png) | [375 × 667](priority-1/craciun-375.png) |
| valentines | [1440 × 900](priority-1/valentines-1440.png) | [390 × 844](priority-1/valentines-390.png) | [375 × 667](priority-1/valentines-375.png) |
| paste | [1440 × 900](priority-1/paste-1440.png) | [390 × 844](priority-1/paste-390.png) | [375 × 667](priority-1/paste-375.png) |
| halloween | [1440 × 900](priority-1/halloween-1440.png) | [390 × 844](priority-1/halloween-390.png) | [375 × 667](priority-1/halloween-375.png) |
| ziua-nationala | [1440 × 900](priority-1/ziua-nationala-1440.png) | [390 × 844](priority-1/ziua-nationala-390.png) | [375 × 667](priority-1/ziua-nationala-375.png) |
| finala | [1440 × 900](priority-1/finala-1440.png) | [390 × 844](priority-1/finala-390.png) | [375 × 667](priority-1/finala-375.png) |

Original archive captures for [Christmas desktop](priority-1/craciun-before-1440.png), [Christmas mobile](priority-1/craciun-before-390.png), [original desktop](priority-1/Logo-before-1440.png) and [original mobile](priority-1/Logo-before-390.png). Earlier [legacy 375](priority-1/festive-375.png) and [legacy 390](priority-1/festive-390.png) captures are historical. The browser test compares primary button coordinates across the seven designs and with both unprocessed originals, and checks each preview against its public URL. The fixture uses simulated dates and fallback fonts. Below 660 px of mobile viewport height the primary action precedes event details.

## Fișă de operare înainte de 5 ianuarie

1. **Închiderea concursului.** Deschide direct `/admin/inchidere-2026` și autentifică-te cu parola obișnuită de administrator. Doar cei doi organizatori au acces la date. Verifică starea și orele afișate. Dacă lista este provizorie, urmează pașii de mai jos. Nu deduce validarea sau folosirea unui premiu din simpla publicare.
2. **La CinCin.** Înregistrează echipa, ediția și opțiunea personală sau transferul conform instrucțiunii primite. La sosire verifică rezervarea confirmată, echipa și contul câștigătorului. Apasă **Marchează folosit** o singură dată pentru fiecare premiu și scade 10 lei. Premiul nu rezervă o masă.
3. **Excel.** După importul real pentru edițiile 10 și 11, verifică o echipă din fișier. Compară punctele pe ediții, inclusiv una mai veche, cu totalul unic din Clasament și Echipa mea. Verifică diferența dintre absență și zero.
4. **Programare.** Verifică în găzduire rularea autorizată fără trafic după prânz, apoi în Emailuri starea și istoricul fără linkuri private. Separat, verifică acceptarea la furnizor și primirea efectivă în căsuța de test aprobată. Verifică în Logo-uri presetarea activă și simulările din 2 și 5 ianuarie.
5. **iPhone real.** În Safari, cu barele vizibile, verifică sigla întreagă, butonul, calendarul, adresa și harta. Într-un mediu de test verifică tastatura, completarea automată, derularea, înscrierea ca invitat și căpitan, lista de așteptare și linkul privat.

### Finalizare manuală și termene

* Consultă regulamentul v3 la `/pariudecraciun/regulament` și lista la `/pariudecraciun`. Folosește orele României. Dacă lipsește un istoric așteptat, verifică jurnalul și configurația corectă cu celălalt organizator înainte de orice publicare. Nu recrea datele și nu modifica orele anunțurilor.
* Deschide fiecare candidat. Verifică mesajele private de pe platforma înscrisă și e-mailurile alternative. Înregistrează ora **primului** mesaj trimis în cele 48 de ore de la anunțul acelei persoane, chiar dacă îl citești mai târziu. Confirmă deținerea contului, participarea personală și eligibilitatea. Înregistrează separat reconfirmarea publicării numelui complet numai dacă există deja acordul inițial. La retragere, maschează pe site și elimină numele din postările controlate, apoi confirmă operația.
* Pentru o respingere justificată, verifică toate canalele și consemnează motivul fără date personale. Soluționează contestațiile înainte de acordare. Termenul de sesizare este de 48 de ore de la anunțul relevant, iar răspunsul motivat se comunică în trei zile lucrătoare. Controlează ordinea rezervelor. Aprobă explicit **Publicare provizorie** pentru candidatul înlocuitor. Fiecare rezervă are 48 de ore de la propriul anunț. Nu republica lista existentă.
* După expirarea termenelor și rezolvarea contestațiilor, verifică toți candidații rămași, cel mult cinci. Dacă nu există deja o listă finală, folosește **Publicare finală** și confirmă rezultatul pe pagina publică. Nu există validare, atribuire sau publicare finală automată.
* O intrare individuală se poate folosi pe 5, 12, 19 sau 26 ianuarie 2027. Mai mulți câștigători pot indica aceeași echipă. Nu colecta date despre beneficiarul transferului. Dacă organizatorul anulează ediția aleasă sau nu mai există locuri la nicio ediție eligibilă la validare, documentează excepția și alege următoarea ediție disponibilă. Confirmă expirarea numai după ultima dată aplicabilă. Arhivează doar după soluționarea tuturor cazurilor.
* La 30 de zile de la **publicarea finală efectivă**, elimină rezultatele individuale din anunțurile proprii de pe Instagram, TikTok și Facebook și confirmă separat în instrument. Verifică și curățarea înscrierilor până în ziua 90. Păstrează separat doar documentele obligatorii. Nu copia mesaje, liste sau date de identificare în rapoarte.

## Deployment and recovery

1. No schema or dependency change is required. Preserve the existing PostgreSQL database, historical migrations, locked rules snapshot, settings, owner credentials, delivery history and analytics configuration. Before rollout, save a restricted copy of the existing website, calendar and logo settings with revisions. Confirm the application database, runtime permissions and usual admin authentication are configured. Never put secrets in links, logs or this report.
2. Release API, compiled client, seven static files, existing festive asset and both direct-link rewrites in `vercel.json` together. The normal SPA fallback must come last. Confirm case-sensitive WebP paths, clean 302 targets, uncached API and HTML responses, and the 410 submission response in an isolated environment first. Startup seeds only missing `app_runtime_settings` key `content:logos` under the website lock. No overwrite of saved disabled intervals. Increase the asset URL version if bytes change later.
3. Verify current venue, fee, edition, capacity policy, material reschedules, Emailuri copy overrides, configured sender domain, contact reply address, provider configuration and private-link tracking disabled. Redact authorization headers. Do not copy management URLs into support tools. Check the trusted booking origin and provider history separately from actual mailbox delivery.
4. Keep the existing authenticated GET `/api/cron/notifications` with a matching `CRON_SECRET` in the server and scheduler secret stores, sent as a bearer header. The repository requests a 300-second function duration and schedules `0 10 * * *` UTC, noon in winter and 13:00 in summer. Verify the actual plan, runtime, successful execution and alerting. A missed daily invocation has no guaranteed same-day retry. Where available, schedule the **same** authorised endpoint every five minutes for retries and a first check near local noon. The persistent non-Vercel process already checks every five minutes. Never run two independent mail systems.
5. To roll back a visual issue, save an expiring Original override, or disable the affected interval, finale or transition. Restore the previous selected preset and saved logo values through the editor with the latest revision. Do not delete the settings key because restart would seed it. For a release rollback keep the 410, no-index routes, private settlement, scheduler cleanup and all current booking, prize and delivery records. Revert only the affected code, rebuild and rerun checks. Do not restore deleted identifiers, reset used tickets or redeploy the old launch surface. Data minimisation is intentionally irreversible.

### End of closeout

The server restores the approved order from legacy publication audit IDs when necessary. If a legacy log is missing or unreadable, inspect the original records privately. The public page will not guess an order. New announcements save their approved order. Provisional publication alone never starts a retention clock. At final publication plus 30 local calendar days, all individual public rows disappear even during an appeal. Unless an appeal is pending, the results URL responds with a temporary redirect to `/` and drops every query parameter. Rules follow after public obligations, unused prizes and other cases end. Neither page accepts signups or records campaign link sources.

The shared notification job continues after public retirement and even after private archive. The first successful cleanup from day 89 allows a daily scheduler to meet the 90-day limit. Missed runs require immediate recovery and monitoring. Cleanup removes identifiable entries and decision history, retaining anonymous counts and minimal open cases only. Resolved cases are discarded. Verify the scheduler and the cleanup timestamp independently. The authenticated API refuses further closeout access after social removal is acknowledged, no cases remain and archive or purge has completed.

On an authorised snapshot, check counts and flags without exposing participant data.

```sql
SELECT state ? 'final' AS final_published,
       state ? 'removed' AS social_removed,
       COALESCE((state->>'removal')::boolean, false) AS removal_pending,
       state ? 'purged' AS purged,
       rules IS NOT NULL AS rules_preserved,
       (SELECT count(*) FROM christmas_entries) AS entries,
       (SELECT count(*) FROM christmas_audit) AS decisions,
       (SELECT count(*) FROM christmas_outstanding) AS open_cases
FROM christmas_campaign;
```

Only after final publication, all deadlines, confirmed social removal, purge, zero counts, no pending removal and separate preservation of the accepted rules, retire the private route, component, read/review endpoints, HTML renderer and campaign-only cleanup hook. Keep permanent 410 and clean temporary redirects, shared scheduler, existing migrations, rules archive and independently used holiday artwork. Update tests for the retired endpoints. No campaign-specific runtime secret is needed. Locate remaining references with the following command and review each match.

```sh
rg -n 'inchidere-2026|pariudecraciun|api/(admin/)?christmas|christmas\.cleanup|registerChristmas|AdminChristmas' client/src server shared vercel.json
```

## Changed files

* Client shell and pages — `client/index.html`, `client/src/App.tsx`, `client/src/index.css`, `client/src/lib/locales/en.json`, `client/src/pages/{AdminPanel,Home}.tsx`. Removed `client/src/pages/{Christmas,ChristmasRules}.tsx`.
* Components under `client/src/components/` — `AdminChristmas.tsx`, `AdminLogos.tsx`, `AdminWebsite.tsx`, `FooterSection.tsx`, `HeroSection.tsx`, `LiveRegistrationSection.tsx`, `SiteLogo.tsx`. Removed `ChristmasLink.tsx`. The seven new WebPs are in `client/public/logos/` as mapped above.
* Server under `server/` — `booking.ts`, `booking-mail.ts`, `christmas.ts`, `christmas-page.ts`, `christmas-review.ts`, `email.ts`, `logos.ts`, `routes.ts`, `storage.ts`. Shared types and defaults in `shared/{christmas,logos,mail}.ts`.
* Server tests — `server/{booking-db,christmas,leaderboard,logos,reservation,waitlist}.test.ts`. Browser tests — `tests/browser/{christmas,logos,navigation,priority,site,website,weekly}.spec.ts`.
* Tooling and routes — `script/seasonal-logos.mjs`, `playwright.config.ts`, `script/browser-server.mjs`, `script/local-preview.mjs`, `vercel.json`.
* Documentation — `README.md`, `docs/christmas-2026-implementation.md`, `docs/pariul-de-craciun-2026.md`, `docs/priority-1.md` and the screenshots and comparison sheets linked above. The two older launch guides are historical.

## Reproduction and outcomes

Run from the repository with installed dependencies, the local Chromium headless shell and no production environment. Each command was run in a clean environment with only the local path, home, temporary directory, language and browser channel supplied. The test scripts explicitly discard provider and DB variables. The browser fixture binds only to loopback, excludes external fonts and uses synthetic clients with third-party traffic blocked. Avoid retaining traces of any real booking.

```sh
npm run check
npm test
npm run build
PLAYWRIGHT_CHANNEL=chromium npm run test:browser
PLAYWRIGHT_CHANNEL=chromium node_modules/.bin/playwright test tests/browser/logos.spec.ts --output=/private/tmp/tt-extra-logos
git diff --check
```

* TypeScript passed. Server tests passed 133/133, including real local HTTP calls for the January edition, immediate schedule changes after admin saves and cancellations, and disposable database transactions. Initial unmodified suite passed 124/124.
* Production build succeeded. Vite warns about chunks above 500 kB, including the main and Globle bundles.
* Focused Chromium run passed 6/6. The reduced viewport used 375 × 560 for toolbar constraints, then 375 × 330 for keyboard space. Tab order, scrolling, 44 px inputs, reachable submit and the configured CinCin Maps target were checked without opening Google. A ZIP content comparison verified the seven unprocessed masters byte-for-byte. Git whitespace check passed.
* During verification the short-screen layout, failed-schedule fallback, isolated workbook state and test-client rate limits required fixes. The production rate limit was retained. No WebKit executable was installed. Chromium emulation cannot verify a physical iPhone, actual iOS autofill, live provider tracking, external fonts or a real mail inbox.
* Final full Chromium run passed 140 tests with zero failures in 3.5 minutes. Six intentionally skipped mobile duplicates are the homepage, registration and four explicit width matrices already run by the desktop project. Both projects executed the new weekly booking, workbook, logo, closeout and keyboard scenarios.
