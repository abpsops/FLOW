# FLOW tests

Browser tests for `../index.html`. Each suite opens the real app in headless
Chromium (Playwright) and drives it the way a user would.

**They never touch the real Supabase.** The harness swaps supabase-js for a fake
(`harness/mock-supabase.js`) backed by an in-memory database in Node, with the
same row-level rules and RPCs as `supabase_role_setup.sql`, plus fake realtime
events. Several browser windows can share one fake database, so "two operators
and a trader at once" is testable. CDN libraries are served from the
exact-version npm packages in `package.json`; any other outside request is
blocked and fails the test.

## What's covered

| Suite | Checks |
|---|---|
| `check-scripts` | every inline `<script>` in index.html parses |
| `build` | index.html is exactly what `src/` builds (an edit made in index.html instead of `src/` fails, naming the `src/` file and line); every `src/js` file parses on its own; the build tool refuses a stray file, a missing / duplicated / cyclic / outside / malformed include, a file without a final newline, CRLF, a byte-order mark, invalid UTF-8 and any byte difference in index.html; editor litter is ignored; `--where` maps lines; `.gitattributes` keeps LF; `src/` and `tools/` stay off the published site |
| `smoke` | operator and trader open every page with no errors |
| `r1-basics` | agents list escaping/deletion/copy, dark-theme colours, login form, the real `vercel.json` CSP |
| `r2-dashboard-email` | dashboard escaping and KPIs, role lookup, offline launch, nomination email logs |
| `r3-sync` | two operators + a trader editing one shared workspace |
| `r3-rob` | barge ROB overrides, baking, reloads, scheduler |
| `r3-misc` | parsing and formatting, removing vessels, clear-all reaching other devices |
| `r3-noise` | a plain refresh causes no extra cloud writes |
| `r4-schedule` | timeline, barge availability, checklist, notifications |
| `r5-data` | saved records, reports, archives, deletions, dates |
| `r5-io` | Word templates, storage, Excel export, Supabase wipe |
| `fix` | report totals, checklist duplicates, delivery-log deletions across devices, Nuclear clear |
| `xss` | hostile text in every field shows as text on every page and modal |
| `free-windows` | Free Windows planner maths and exports |
| `planner-core` | `planSchedule()` (the pure planner behind Generate) gives exactly the recorded plans for 300 seeded random weeks (barges, laycans, no-firm ETAs, time frames, ranges, refuels, pins, blocks, supplies, reloads) and never touches its inputs / the page. Re-record with `GOLDEN=write APP_DIR=<old app> node suites/planner/planner.test.js` only when the planner is changed on purpose |
| `sync-race` | a colleague's deletion never comes back when a save races a pull (forced interleavings; `RACE_ITER=n` repeats) |
| `fix-logout` | Audit fixes: the sync-failure banner never advises signing out; Log Out first tries to save, then warns with the number of unsynced changes before deleting this device's copy (Cancel keeps everything); signs out this device only (a second device on the same login keeps working); trader / offline logout still work |
| `fix-checklist` | Audit fixes: a supplied vessel never comes back as a Pending checklist row (reload, other device, colleague's edit); a second save of the same delivery is refused; two devices saving the same row converge on one record and ROB is deducted once (incl. the bake merge); an unsaved tick no longer exists — completion is only via Save |
| `fix-supplyedit` | Audit fixes: editing, moving between barges or deleting a saved (baked) supply adds a synced `correction` event so barge ROB follows on every device; delete + re-save deducted once; unbaked records unaffected; labels say Correction, never Reload |
| `fix-stalebuild` | Audit fixes: a new deploy is detected (ETag / Last-Modified / hash fallback) and shown as a Reload banner; auto-reload only when nothing is unsaved, focused or open; no loops; nothing while offline; vessel and barge fields written by a newer build survive saves, merges, trader saves and trash/restore by this build |
| `fix-laycan-only` | "Laycan only": a vessel due before its laycan is held to the laycan opening (button on the early row, card tick, synced, no button for traders) |
| `fix-voyage-email` | "Email to Barge": the ticked rows of the barge tab as the delivery-schedule e-mail — 11-column table layout, Captain e-mail per barge, unsent mail file (X-Unsent), formatted copy, plain-text alternative |
| `fix-pending-loading` | Stock forecast: a loading whose window passed without being marked Completed counts from now (capped at capacity) until completed, flagged on the card and in Projected events with a Mark Completed button; not counted once the ROB already holds it (reload recorded / ROB updated after it started / ended over 2 days ago); ordered against overdue jobs; scope (completed/deleted/other barge), trader |
| `fix-trackrecord-laycan` | Track Record: a vessel that came after its laycan (or before it — recorded on save as isEarly, held included) is flagged from its first supply, whole history; MT / MV prefixes merge names; the Dashboard watchlist keeps the last 2 months and drops older flags by itself; the history stays, so the vessel nominated again is back on the watchlist ("Nominated again", first), its card shows the banner (also after a reload), the bell lists it (click → card, new = one toast) and Generate Schedule warns once without blocking; trader sees the bell entry; "– Minimize" on the watchlist folds it to its title with the count ("· 2 vessels · 1 nominated again"), "▸ Show" opens it; remembered on this device (not saved to the workspace) |
| `fix-lifting-report` | Loading Deals: Mark Completed asks for the BL date (default the loading's end day; empty refused) and quantity, both saved, synced and editable with the BL button; the loading list shows the BL date; the deal card lists liftings in BL-date order with BL qty and left after; ⬇ Excel / ⬇ PDF lifting report (deal details, totals, each lifting with BL date, barge, terminal, planned, BL qty, left after, total lifted, scheduled loadings, * note for older liftings without a BL date / figure); a real text PDF; hostile supplier names stay text |
| `fix-barge-transfer` | Barge transfer (self cargo discharge, barge to barge) as a type on the Loading page: From / To barge, terminal / ops / deal hidden; duration = qty ÷ the giving barge's pump rate + hose-up; orange calendar ticket, orange entry on both barges' timelines, orange row in the list (KPIs count only loadings), dashboard feed; vessels on either barge are supplied first and the transfer moves after them (see `fix-transfer-after-supply`); Free Windows / conflict warnings see it on both barges; no stock forecast change, no deal link, Done without BL (ROB by hand); edit / switch back; sync; merge recompute with the barge's rate; trader view; hostile names stay text |
| `fix-loading-restore` | A completed loading (a lifting counted on its deal) has no × Remove and removing it is refused (Undo Done first); "Removed loadings" on the Loading page lists removed ones (90 days) with ↩ Restore — back exactly as they were, saved for every device; a trader sees the list without Restore |
| `fix-dup-nominations` | More than one open card for one vessel (same IMO, or the same name however typed; cancelled ones don't count): banner over the cards; Review duplicates lists them side by side (qty, location, ETA, laycan, barge, deal date, email sent); Keep this one (operators) → the others to the Trash (restorable, nothing emailed, "Merged into another card"), the kept card notes what was merged; Not duplicates — separate calls (saved, until another card turns up); a trader sees but cannot merge. Deal Done Date box on each card (empty until picked, saved only when set). Nominations Excel: navy header, frozen header with filters, banded rows, status colours, totals; old column order kept + Barge, IMO, Deal Done Date |
| `fix-third-party-barge` | Loading onto a third-party barge: the Barge list of a Loading (not a transfer) has "Other (third party)…" and a name box (names used before offered again; one of our barges typed there is ours); saved as that barge, marked third party; on its deal (committed, lifted with its BL) but never on our barges (no clash with their supplies, not in their timelines, the schedule does not move); "3rd party" on the calendar, the Loading list and the deal; a terminal booked by a third-party barge in the same window is warned either way round (Cancel saves nothing), two of our barges at one terminal are not; Edit opens with it, the name can change, choosing our barge drops the mark; synced |
| `fix-supply-hold` | Supply ON HOLD: "⏸ Hold" on a nomination card asks for an optional reason (Cancel = not held); the card turns red with "ON HOLD — reason (since …)" and the button becomes "▶ Release"; the supply keeps its place in the schedule (same start, also after Generate Schedule) with ON HOLD in the table; its calendar ticket is red with ON HOLD and the reason; listed first (red) in Operational Activity, a click opens the nominations; saved with the nomination (other devices); Release (asked first) takes it all back; a trader sees it but cannot hold or release |
| `fix-bunker-checklist` | Saved Records: a Month list (this month's records, then each archived month newest first with its count; an archived month is view only: Checklist, no Edit / Delete, said so; the month picked stays picked) and "📋 Checklist" on every record: the Checklist for Bunker Supply — the 10 documents ticked YES / NO in FLOW (All YES / Clear), "Prepared by" typed once and remembered, the sheet with the vessel, its BDN number(s) "10501 & 10502" and barge; Download PDF (one A4 portrait page) and Print (the sheet alone on A4 portrait, the page restored after); ticks and name kept on this device; works for an archived month's supply |
| `fix-report-letter` | Monthly Report (Excel + PDF) laid out as the letters sent: FUJ Only → Date : 01ST DECEMBER 2026 (02ND / 03RD / 11TH …), To, / The Harbour Master / Port of Fujairah, BUNKER SUPPLY AT FUJAIRAH OFFSHORE ANCHORAGE / <MONTH> YEAR <yyyy>; KFK Only and All Ports → MONTHLY BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11 (the barges on Barge Fleet) and "Please find below the Bunkering Report of our Barges – … for the Month of NOV 2026: -"; each port's supplies only; Total row in orange, then Signature / Name: ALTAF SIDDIQUI / Title: OPERATION MANAGER; no FLOW title / generated line; the PDF is landscape A4 on the GPS Bunkers letterhead: the logo alone at the top left of the first page with the letter (To, / The Harbour Master …, or the KFK title) under it, the company footer band over the full width but thin (English block left, round logo centred, Arabic block right, the name rule across) with the Total and the signature (room to sign) on the last; the Port column has the anchorage name only (Fujairah Anchorage); no BDN-date "*" / note; up to 30 supplies on one page, more than 30: the first page ends after the 22nd and the next pages take 30 each, the header row on every page; the archive PDF keeps the FLOW layout |
| `fix-supply-order` | Supply order by hand on the Voyage Schedule: click a vessel's No. and type N, it goes to place N and the others keep their order around it; each barge supplies in that order (Supply Start / ETC recalculated: a vessel due earlier waits), the No. shows it was set by hand, the number is saved with the nomination (cloud, other devices), two numbers each keep their place, empty = automatic again, not a number is refused; ↺ Reset order above a barge's table (only while one of its numbers is set by hand, asked first) puts that barge back to the automatic order, other barges keep theirs; a trader sees the order but cannot change it; the No. cell is plain text for the PDF / image / email |
| `fix-transfer-after-job` | Barge transfer "Start after supply": the form lists the upcoming supplies of the transfer's two barges in time order (vessel · barge · ETC); picking one fills in the start (its ETC + contingency + travel) and locks the date / time; saved with the supply (nomination + name), asked-for = that start, "Starts after HAYAT's supply" in the list, no "moved" message; the supply's ETA moves → Generate Schedule moves the transfer with it; no room before the next supply → the next supply on either barge waits (transfer end + travel), other barges untouched; the supply gone → the transfer keeps its time; Edit opens with it ("no longer in the schedule"), "at the date and time typed" unlocks and drops it |
| `fix-transfer-after-supply` | Vessel supplies have priority over barge transfers: Generate schedule supplies the vessels at their ETA (HAYAT on FNSA 11 is no longer pushed behind a transfer typed over its supply) and moves the transfer to the first gap at or after the start typed where both barges are free (after ETC + contingency + travel, blocks, loadings, other transfers); saved start/end move (cloud, timelines, Free Windows, other devices), the start typed is kept and shown ("Moved after the vessel supplies — asked for …"); a transfer clear of supplies is untouched; one under way still holds vessels back; adding / editing places it at once, edit opens with the start typed, it goes back once the supply no longer needs the time; the transfer is done before the loadings: a loading on EITHER barge asked for at or after the transfer's start moves to right after it (ullage; start typed kept, "Moved after the barge transfer", back once the transfer is gone; a loading typed inside is placed after it at once), a loading asked for before the transfer keeps its place and the transfer waits for it; a transfer is qty ÷ 400 MT/h (VLSFO) + 4h ops; the stock forecast counts it (receiving barge loaded at its end, discharging barge gives it at its start; reload advice and available-to-promise follow) |
| `fix-trackrecord-imo` | IMO from the Track Record on the nomination card: typing the name of a vessel supplied before ("M/T Hayat" = "HAYAT") fills an empty IMO box with the IMO it was supplied under, says so, saves it; a different IMO already typed is never overwritten ("Track Record: IMO … — use it" link); two IMOs for one name → nothing filled, both listed latest first to pick; the name changed afterwards → the IMO filled in goes; a card that only loads shows the link, no write; unknown vessel / no or unusable IMO in the log → nothing |
| `fix-loading-report` | Monthly loading report on the Loading Deals page (month picker, ⬇ Excel / ⬇ PDF, summary line): completed loadings by BL date at the BL quantity (planned / completion day when not entered, marked *), supplier = the deal's supplier else the terminal "(no deal)", totals per supplier and per date, each lifting, the month's still-scheduled loadings; transfers, deleted loadings and other months left out; bad month refused; live update on completion |
| `fix-bdn-date` | BDN date per grade: a calendar date box (no time) next to each BDN No. in the Checklist, saved with the supply, shown in Saved Records, editable in Edit (Change Summary, checklist row follows, can be cleared), synced; Monthly Report Excel and PDF show BDN Date (VLSFO / LSMGO) columns instead of the supply date and time — not entered → supply day marked * with a note, blank for a grade not supplied, totals and month unchanged; the archive PDF keeps its Date column |
| `fix-session-lost` | The sign-in expires while the app is open ("new row violates row-level security" on 12 Nov 2026): no cloud call without a confirmed sign-in — the sign-in form comes up (changes on this device kept), no attempt to create a new workspace, a pull while signed out (also when the refresh is refused with an error) is not taken as an empty workspace; a SIGNED_OUT event brings the form up too; signing in again with the same account resumes the app and merges this device's change with a colleague's, another account reloads; switching tabs on the first sign-in form does not count as a lost sign-in; the sent-e-mail log is not read as empty; the password is cleared |
| `fix-calling-pdf` | Calling Instructions: ⬇ Download PDF next to ⬇ Download .docx after Preview & Generate — the generated .docx itself (template letterhead, fonts, colours, alignment, page size, preview edits) drawn page by page with docx-preview: one PDF page per document page, A4 like the template; ⬇ Download .docx downloads the same formatted file again; named Calling_Instructions_<vessel>.pdf |
| `fix-calling-pdf-word` | Calling Instructions PDF laid out as Word lays out the GPS templates: the letterhead logo (a picture pushed right with a long run of spaces) ends at the right margin and the right-aligned address lines too; the template's own fonts (FLOW's harbour-skin app font no longer replaces them; a paragraph naming no style gets the default style's font, Normal = Century, not the document default Calibri); Word line spacing (9 pt Century lines 10.8 pt apart, an empty line as tall as its 9 pt paragraph mark, "at least 12 pt" = 12 pt, a 12 pt run of only spaces does not make its line taller); Tahoma drawn with Open Sans at 95.1% (Tahoma's widths, 1.207× lines); PDF maker r6 |
| `fix-deal-split` | Loading Deals: a loading bigger than what its deal has free takes the rest from the same supplier's other open deal (first deal gives what it has, second the rest; picked on the Loading form, changeable by hand, saved as `deal2 { id, first }`); each deal counts only its share (scheduled, then per BL — the BL fills the first deal first); unlinking / removing one deal leaves the loading whole on the other; Supplier totals above the deal cards add up every open deal of a supplier and grade; the deal done month (follows the deal date until set by hand) on the card, the totals and the reports; lifting and monthly reports (Excel + PDF) coloured, captions without bracketed remarks, split shown under Remarks; Inventory and a second device see each deal's share |
| `fix-deals` | Loading Deals (Planning, after Loading): a bulk purchase (supplier, terminal, grade, MT, date, ref) is drawn down by the loadings that lift from it — linked automatically on the Loading form (terminal match, else the oldest open deal of the grade with quantity free), the BL quantity asked for when a loading is marked Completed (list and forecast buttons), scheduled loadings shown as committed, remaining / free-to-plan per deal with exhausted / over-committed warnings; link / unlink from the card; close, reopen, remove; synced between devices (merged by id); the What-if Planner page, nav and code are gone |
| `fix-inventory` | Inventory (Planning): per grade, total stock = live ROB on the barges + left to lift on open deals; sold = the nominations not yet supplied (a range at its maximum, ON HOLD counted, a supplied one left out); unsold = total − sold, or "Oversold" in red with the shortfall. The calculation lines and the three detail tables are shown. A loading is counted once: "Already in the ROB" while the ROB was updated and it is not marked Completed, "Loaded, not yet in the ROB" while it is Completed and the reload is not recorded. A closed deal is not stock. Opening the page writes nothing. A trader sees the page too (same figures; Loading and Loading Deals stay hidden) |
| `fix-reports-fy` | Reports & Analytics tiles show the same figures as the Bunker Quantity chart: Total VLSFO / LSMGO Delivered are the current FY from January (historical Jan–Jul 2026 included); the number of deliveries and the average per delivery are blank in 2026 and count from January 2027; the Download Analytics header carries the same figures |
| `fix-weather` | Weather strip in the Dashboard banner: the Fujairah and Khor Fakkan anchorages from Open-Meteo (no key) — wind in knots with gusts (G) and direction, sea height, swell height with direction; the forecast for the grid point on the water (cell_selection=sea); one request per API; kept in the browser only (no workspace write); asked again after 30 min or on a click; hidden with no forecast, marked when a refresh fails or the figures are old; marine service down → sea and swell "—"; nothing asked or stored behind the login gate; a trader sees it; the real CSP lets both hosts through; the large weather card is no longer on the Dashboard |
| `fix-tracker-samename` | Remaining Supply Tracker: rows dedupe per nomination, so a second call of the same vessel (other dates/grade/barge) is its own row; duplicate rows of one nomination and legacy name-keyed rows still collapse |
| `fix-small` | Audit fixes (26 Oct): nomination import never hangs on a line starting with a rejected date-like token ("0.5% VLSFO…", "31/02"); a hand-picked barge never pins the Auto nominations (the remembered "preferred barge" is gone); a double-click on Save in the Reload dialog records one reload, negatives refused; "Save Parameters" keeps the manual ROB correction unless Opening ROB changed; barge Remove asks first and takes its ROB correction, baked ids, blocks and reloads with it; the wallboard page reads "Terminal Ops" in the sidebar, page title and top bar (was "Command Center"; page id `commandcenter` unchanged); Barge Fleet Status bars are measured against each grade's own capacity (993 of 1,000 MT LSMGO fills the bar); the Bunker Message gives the discharge rate as LSFO, never HSFO |
| `sts-operations` | STS (ship-to-ship) tick on a nomination: saved only when ticked; survives reload, two-operator merge (tick + untick), the trader save path and trash/restore; carried onto the schedule, checklist row and saved record; whole card / pill / row filled green on the nomination card, Weekly Planned Supply, Voyage Schedule, Supply Timeline, Checklist and Saved Records; ticking after Generate updates them at once; the plan itself never changes; phone width + dark |
| `reload-planner` | Barge stock forecast + reload plan: forecast equals Free Windows' stock/ATP, first breach per grade, reload-by = job start − travel − contingency, quantity to the next planned loading (rounded to 50, capped at tank room), slot around jobs and Unavailable blocks, no-slot → reassign + barges with stock, ranges plan the max, completed jobs out, Plan this loading pre-fills the Loading form (nothing saved until Add; then syncs to a 2nd device), trader view, dashboard alerts, hostile names, Harbour/Classic/phone (`SHOTS_DIR=…` saves screenshots) |
| `skin` | Harbour Light / Classic look switch |
| `bunker-modal` | Bunker Message opens from dashboard links |
| `layout-space` | sidebar and activity feed fill the window |
| `realtime` | instant sync between devices, polling fallback, reconnect, logout |
| `loose-ends` | FY labels follow the year, Danger zone typed confirmation |
| `nominations-parse` | Import nomination parser on 20 realistic samples (broker e-mail, WhatsApp, Excel/pipe tables, several vessels, ranges, IMO check digit, odd dates, Fujairah/Khor Fakkan synonyms, hostile names) |
| `nominations-import` | Import nomination panel: keyboard, paste/drop text or image → Read → review → edit → Add; nothing saved before Add; duplicates; validation; trader import; second device |
| `nominations-range` | Quantity ranges (500–600 MT): card entry/validation, every display and export, scheduler/availability/free windows plan the max, checklist in-range check, sync/trader/trash, legacy vessels unchanged |
| `nominations-ocr` | Screenshot import with the real Tesseract.js (WebAssembly worker) under the real `vercel.json` CSP, on PNGs rendered in the test |
| `eta-timeframe` | ETA / loading time frames (AM, PM…) on cards, schedule, sync, loading and the parser |
| `vessel-ids` | IMO + MMSI on nominations: check digit / MMSI rules, "IMO …" normalising, red / amber states and messages, header badge, auto-move between the boxes (keyboard), Look up links (validated digits or encoded name only), legacy 9-digit MMSI in the IMO box (and "IMO No. …") shown in the right box but saved back unchanged until that card's ID boxes are edited — no write, and an older build's save cannot lose it, capture only when set, two operators + merge + trader RPC + trash, Needs Attention + bell keyed per nomination (no toasts, also for traders), non-blocking warnings on Generate Schedule / Send Nomination Email / Generate Email, e-mail + calling-instruction `{{IMO}}` / `{{MMSI}}` (text and .docx), global search, import parser (incl. "IMO / MMSI: 9321483 / 636012345" and an IMO/MMSI column) + MMSI review column + add, Harbour / Classic / 390 px, hostile text (`SHOTS_DIR=…` saves screenshots) |

## Run locally

Needs Node 18+ (CI uses 22).

```sh
cd tests
npm ci
npx playwright install chromium
npm test
```

A full run takes about 3–4 minutes (three suites at a time). Each suite's full
output is written to `tests/.out/<suite>.log`, and a summary table is printed at
the end. The exit code is non-zero if anything fails.

- One suite, or a few: `npm test -- realtime` or `npm test -- r3- skin`
  (matches suite names and file paths). `node run-all.js --list` shows them all.
- A single file directly: `node suites/r3/sync.test.js` (optional first
  argument: a different folder containing an `index.html`).
- `JOBS=1 npm test` runs one suite at a time (slower machines);
  `APP_DIR=/some/other/copy npm test` tests another copy of the app.
- Chromium: Playwright's own download by default. `PLAYWRIGHT_BROWSERS_PATH`
  points Playwright at an existing browser folder; `CHROMIUM_PATH` uses a
  specific Chrome/Chromium executable.

GitHub Actions runs `npm test` on every push and pull request
(`.github/workflows/test.yml`); on failure the logs are attached to the run as
`test-logs`.

## Add a test

1. Add a file under `suites/<area>/`, e.g. `suites/r3/my-thing.test.js`:

   ```js
   const H = require('../../harness/harness.js');
   (async () => {
     const browser = await H.launch();
     const db = H.createDb(); // empty shared workspace; see createDb() for options
     const app = await H.openApp(browser, db, { uid: 'user-operator' }); // appDir defaults to the repo root
     const ok = await app.page.evaluate(() => typeof showPage === 'function');
     console.log((ok ? 'PASS ' : 'FAIL ') + 'app loaded');
     const errs = app.errors.filter(e => !/capacitorExports/.test(e));
     await browser.close();
     process.exit(ok && !errs.length ? 0 : 1);
   })().catch(e => { console.error(e); process.exit(2); });
   ```

   Print one `PASS …` / `FAIL …` line per check and exit non-zero on failure.
   `suites/r3/util.js` has helpers for multi-device tests (`seedPayload`,
   `check`, `open`, `row`, `writes`); the top of `harness/harness.js` documents
   the fake database (`db.intercept` to simulate failures, `readPolicy`,
   `realtime`, `beforeLoad`, `csp`, …).
2. Register it in the `SUITES` list at the top of `run-all.js`.
3. If index.html starts loading a new CDN library, add the npm package at the
   same exact version to `package.json` and a line to `CDN_MAP` in
   `harness/harness.js` — otherwise the request is blocked and tests fail.
   (Tesseract.js is an example: the library, its worker, the WebAssembly core
   and the English model are all pinned devDependencies mapped in `CDN_MAP`.)
