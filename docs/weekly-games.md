# Weekly games

## Language

The public site, weekly games, clues and solve checks use Romanian regardless of browser language, stored preferences or request parameters. The language switch is available only in the signed-in admin panel. Romanian previews open the public layout in a separate tab. The URL carries only the selected week index, so the signed-in admin tab keeps its current view. English previews stay inside the editor and use the protected admin content endpoint.

Both languages use existing 40-week rotations. English Wordle has its own word list and dictionary. Cronologie and Conexiuni have stored English sets. Atinge Ținta shares number recipes and translates two fixed hint phrases locally. Ghicește Țara shares country codes and uses map labels for English. A saved override applies only to its week and language. The weekly reset needs no AI service, translation requests or additional editorial work.

## Calendar and replay

The server resolves the published weekly calendar in Europe/Bucharest. In **Sezoane & Ediții**, a gold **Urmează** badge marks the next eligible start. Its game link is independent. Tonight’s games can remain active after the badge advances.

- **Automat** links Tuesday to the cycle ending the next midnight. A replacement Wednesday uses Thursday midnight and shortens the following cycle. The next normal reset is Wednesday.
- Choose an explicit week in the edition editor for an unusual date within that cycle. Choose **Fără legătură** to detach an edition. Duplicate assignments and out-of-range dates are flagged, with the secret and its notification suppressed until resolved. A cancelled or unpublished edition is excluded. Special events remain separate.
- Week indices continue from 2 September 2026. Existing storage keys stay fixed even after a date edit, including the original week 13 key `week-2026-12-03`. Changing an edition or its link never migrates puzzle results. The **Jocuri** selector and editor work by index. Previews use the selected week and do not submit starts, solves, resets or clue requests.
- The server validates solutions against that week’s Romanian content. The puzzle answers are used by the browser for gameplay. This is a casual game, and knowing the answers can still let a player submit valid solves. Only the server supplies the active linked secret after checking all five games. Team members share the existing progress. Solo and guest browsers keep signed receipts locally. Clearing browser data loses that local progress. The public progress card shows the next reset in Bucharest time. The manual replay control is available in previews, where it clears only preview progress.

## Analytics and privacy

Leave `GAME_ANALYTICS_ENABLED=false` or unset until the owner has reviewed the privacy notice, consent requirements, purpose and retention. To enable collection, set it to `true` in the server environment and restart the intended instance. The isolated browser test server enables it with disposable fixtures. Changing this flag never changes the calendar, unlock criteria or email recipients.

The first letter, number selection, placement, connection selection or country input records a start. Opening a game does not count. An accepted solution also establishes play if its start request was missed. The optional **Statistici** report groups teams, signed-in players without a team, and guest browsers separately. A shared completion never gives other members individual credit. One browser can represent multiple people. Clearing site data or using another device can count a new browser.

The new table stores one row per week, participant kind, participant key and game. It stores started and solved flags, the first solving account ID for team solves when known, and expiry. It stores no guesses, addresses, contact fields, device characteristics or IPs. The guest key is derived from a fresh random browser UUID and the week. The report returns numbered guest rows and current display names for known accounts, with no raw keys or contact fields. The admin password is required.

The server skips writes to this table when collection is off. Existing team progress can still establish observed completions and the recorded solver, if present. Starts are omitted when unavailable. Historical progress can be incomplete after an old replay or account deletion. No attribution is reconstructed from membership. Empty weeks show **Date indisponibile**.

Analytics expire 90 days after the weekly reset scheduled when the row was first recorded. The report excludes expired rows. The existing notification scheduler deletes them on its next successful run, so keep that job running for physical cleanup. The browser replaces the week-local identifier and discards old receipts when local play loads in a new week. Existing team progress, bookings, acquisition answers and delivery history retain their original lifecycle.

## Database and local checks

The existing versioned database initializer applies the additive `schema.sql` change. It creates `app_game_activity` with a composite primary key and expiry index. Optional edition links are fields of the existing calendar document. No historical backfill or capacity change is needed.

Run `npm run check`, `npm test`, `npm run build` and `PLAYWRIGHT_CHANNEL=chromium npm run test:browser`. Browser tests use an isolated in-memory server on port 4177. Use `npm run dev:local` for fixture-only manual checks. Confirm the date, clue, notification recipients and privacy settings before any later release.
