/* Runs the script syntax check + every browser suite, a few at a time.
   node run-all.js [filter...]      e.g.  npm test -- realtime   |   npm test -- r3- skin
   A suite runs when its name or file contains any filter word (case-insensitive).
   Env: APP_DIR (app to test, default the repository root), JOBS (parallel suites,
   default 3), SUITE_TIMEOUT_MIN (per-suite kill timer, default 15).
   Each suite's full output goes to tests/.out/<name>.log. */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const APP_DIR = path.resolve(process.env.APP_DIR || path.join(ROOT, '..'));
const OUT = path.join(ROOT, '.out');
const JOBS = Math.max(1, parseInt(process.env.JOBS, 10) || 3);
const TIMEOUT_MS = (parseFloat(process.env.SUITE_TIMEOUT_MIN) || 15) * 60000;

// name, script (relative to tests/), what it covers (shown by --list)
const SUITES = [
  ['check-scripts', 'check-scripts.js', 'every inline <script> in index.html parses'],
  ['build', 'suites/build/build.test.js', 'index.html is exactly what src/ builds; every src/js file parses; the build tool refuses mistakes'],
  ['smoke', 'harness/smoke.js', 'operator + trader open every page with no errors'],
  ['r1-basics', 'suites/r1/t1.js', 'agents XSS/tombstones, dark theme tokens, login form, real CSP'],
  ['r2-dashboard-email', 'suites/r2/r2.test.js', 'dashboard escaping/KPIs, role lookup, offline launch, email logs'],
  ['r3-sync', 'suites/r3/sync.test.js', 'two operators + trader editing one workspace'],
  ['r3-rob', 'suites/r3/rob.test.js', 'barge ROB overrides, baking, reloads, scheduler'],
  ['r3-misc', 'suites/r3/misc.test.js', 'parsing/formatting, vessel removal, clear-all propagation'],
  ['r3-noise', 'suites/r3/noise.test.js', 'a clean pull causes no extra writes'],
  ['r4-schedule', 'suites/r4/test_r4.js', 'timeline, availability engine, checklist, notifications'],
  ['r5-data', 'suites/r5/r5_data.test.js', 'records, reports, archives, tombstones, dates'],
  ['r5-io', 'suites/r5/r5_io.test.js', 'docx templates, storage, Excel export, Supabase wipe'],
  ['fix', 'suites/fix/fix.test.js', 'reports KPIs, checklist dedupe, delivery-log tombstones, nuclear clear'],
  ['xss', 'suites/fix/xss.test.js', 'stored-XSS sweep over every page and modal'],
  ['records-edit', 'suites/fix/records-edit.test.js', 'edited saved records reach Monthly Report / Distributed chart / Reports: port filter scoped, actual vs nominated, archived copies, stale dialog, archive merge, supply date, duplicates, blank actual'],
  ['barge-colours', 'suites/fix/barge-colours.test.js', 'barge identity colours: palette, defaults, picker, sync, every screen, hostile values, fuel/status colours untouched'],
  ['rob-merge', 'suites/fix/rob-merge.test.js', 'barge ROB when two saves meet: a colleague\'s supply deducted once (different / same grade, save in flight), an emptied barge stays empty, merge rules'],
  ['records-bdn', 'suites/fix/bdn.test.js', 'Saved Supply Records → Edit: BDN numbers (VLSFO / LSMGO), change summary, list, XSS'],
  ['track-record', 'suites/fix/trackrecord.test.js', 'disputes only when marked, vessel names merged, watchlist details'],
  ['free-windows', 'suites/fw/fw.test.js', 'Free Windows planner calculations and exports'],
  ['sync-race', 'suites/fw/race.test.js', 'deletions survive a save racing a pull (forced interleavings)'],
  ['reload-planner', 'suites/reload/reload.test.js', 'stock forecast, breaches, reload-by, slot, Plan this loading, alerts'],
  ['planner-core', 'suites/planner/planner.test.js', 'planSchedule() is the exact planner calculate() always was (300 recorded random weeks) and is pure'],
  ['skin', 'suites/skin/skin.test.js', 'Harbour Light / Classic look switch'],
  ['bunker-modal', 'suites/layout/bunker.test.js', 'Bunker Message opens from dashboard links'],
  ['layout-space', 'suites/layout/space.test.js', 'sidebar and activity feed fill the window'],
  ['realtime', 'suites/realtime/realtime.test.js', 'Supabase realtime sync, fallback polling, reconnect'],
  ['loose-ends', 'suites/realtime/loose.test.js', 'FY labels by year, Data Management typed confirmation'],
  ['nominations-parse', 'suites/nominations/parse.test.js', 'import parser: e-mail, WhatsApp, tables, ranges, IMO, dates, places'],
  ['nominations-import', 'suites/nominations/import.test.js', 'import panel: paste/drop → review → edit → add, duplicates, trader'],
  ['nominations-range', 'suites/nominations/range.test.js', 'quantity ranges: entry, displays, exports, planning max, sync'],
  ['nominations-ocr', 'suites/nominations/ocr.test.js', 'screenshot import with real Tesseract.js under the real CSP'],
  ['eta-timeframe', 'suites/nominations/timeframe.test.js', 'ETA / loading time frames (AM, PM…): card, schedule, sync, loading, parser'],
  ['sts-operations', 'suites/nominations/sts.test.js', 'STS tick on a nomination: stored only when ticked, merges between devices and via trader, green fill on card / calendar / voyage / timeline / checklist / saved records, plan unchanged'],
  ['fix-small', 'suites/fix2/small.test.js', 'audit fixes: import never freezes, Auto stays Auto (no preferred barge), reload saved once, Save Parameters keeps the ROB correction, barge removal asks + cleans up, the wallboard page is called Terminal Ops (was Command Center), Barge Fleet Status bars measured against each grade\'s own capacity, Bunker Message discharge rate reads LSFO (never HSFO)'],
  ['fix-logout', 'suites/fix2/logout.test.js', 'audit fixes: sync banner never says sign out, Log Out warns before losing unsynced edits, signs out this device only'],
  ['fix-checklist', 'suites/fix2/checklist.test.js', 'audit fixes: no ghost Pending row for a supplied vessel, one record per delivery across devices (ROB once), completion only via Save'],
  ['fix-supplyedit', 'suites/fix2/supplyedit.test.js', 'audit fixes: editing / moving / deleting a saved supply corrects barge ROB on every device'],
  ['fix-stalebuild', 'suites/fix2/stalebuild.test.js', 'audit fixes: new deploy detected (banner / safe auto-reload, no loops), fields from a newer build survive an older open copy'],
  ['fix-laycan-only', 'suites/fix2/laycan-only.test.js', 'Laycan only: an early arrival held to its laycan — button on the schedule row, card tick, synced, trader sees no button'],
  ['fix-voyage-email', 'suites/fix2/voyage-email.test.js', 'Email to Barge: the ticked rows of the barge tab as the delivery-schedule e-mail (table layout, Captain e-mail To line, unsent mail file, formatted copy)'],
  ['fix-pending-loading', 'suites/fix2/pending-loading.test.js', 'Stock forecast: a loading that ended but was not marked Completed counts until it is (not once the ROB already holds it), flagged with Mark Completed'],
  ['fix-tracker-samename', 'suites/fix2/tracker-samename.test.js', 'Remaining Supply Tracker: a second call of the same vessel (another nomination) is its own row'],
  ['fix-trackrecord-laycan', 'suites/fix2/trackrecord-laycan.test.js', 'Track Record: out-of-laycan (after / before) flagged from the first supply, rolling 2-month watchlist, history kept for re-nominations (card banner, bell, Generate Schedule); – Minimize folds the watchlist to its title + count (remembered on the device)'],
  ['fix-lifting-report', 'suites/fix2/lifting-report.test.js', 'Loading Deals: BL date + quantity on each lifting, deal card in BL-date order with left after, lifting report as Excel and PDF'],
  ['fix-barge-transfer', 'suites/fix2/barge-transfer.test.js', 'Barge transfer (barge to barge) on the Loading page: pump-rate window, orange on calendar / timelines, both barges busy, no deal / BL, grade Both (VLSFO + LSMGO at once)'],
  ['fix-trackrecord-imo', 'suites/fix2/trackrecord-imo.test.js', 'Nomination card: typing a vessel supplied before fills its IMO from the Track Record (empty box only; two IMOs for one name → pick)'],
  ['fix-loading-restore', 'suites/fix2/loading-restore.test.js', 'Completed loadings cannot be removed; Removed loadings list with Restore (Loading page)'],
  ['fix-dup-nominations', 'suites/fix2/dup-nominations.test.js', 'Duplicate nomination cards (banner, side-by-side, keep one / separate calls), Deal Done Date, coloured nominations Excel'],
  ['fix-third-party-barge', 'suites/fix2/third-party-barge.test.js', 'Loading onto a third-party barge: "Other (third party)…" + name, counts on its deal, never on our barges, "3rd party" on calendar / list / deal, terminal clash warning, edit, sync'],
  ['fix-supply-hold', 'suites/fix2/supply-hold.test.js', 'Supply ON HOLD: Hold / Release on a nomination card (optional reason); keeps its schedule place; red card, calendar ticket, schedule tag; first in Operational Activity; synced; trader read-only'],
  ['fix-bunker-checklist', 'suites/fix2/bunker-checklist.test.js', 'Saved Records: Month list (this month + archived months, view only) and the Checklist for Bunker Supply of each supply: tick YES / NO, Prepared by, vessel / BDN / barge, Download PDF (A4 portrait) and Print'],
  ['fix-report-letter', 'suites/fix2/report-letter.test.js', 'Monthly Report Excel + PDF: FUJ Only to the Harbour Master (Date 01ST DECEMBER 2026, To / The Harbour Master / Port of Fujairah, BUNKER SUPPLY AT FUJAIRAH OFFSHORE ANCHORAGE, <MONTH> YEAR <yyyy>); KFK Only and All Ports "MONTHLY BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11" + the sentence; Total in orange, then Signature / Name / Title; archive PDF unchanged'],
  ['fix-supply-order', 'suites/fix2/supply-order.test.js', 'Supply order by hand: the schedule No. typed puts a vessel at that place, the barge supplies in that order (times recalculated), saved with the nomination, empty = automatic, trader read-only'],
  ['fix-transfer-after-job', 'suites/fix2/transfer-after-job.test.js', 'Barge transfer "Start after supply": pick an upcoming supply of its two barges, starts right after it and follows it on every Generate; the next supply waits; supply gone keeps its time; edit'],
  ['fix-transfer-after-supply', 'suites/fix2/transfer-after-supply.test.js', 'Vessel supplies first: a barge transfer (VLSFO 400 MT/h + 4h ops) moves to after the supplies on both barges; loadings on either barge asked for after it follow it (saved times move, start typed kept)'],
  ['fix-loading-report', 'suites/fix2/loading-report.test.js', 'Monthly loading report: completed loadings by BL date, per supplier / per date / each lifting, Excel and PDF'],
  ['fix-bdn-date', 'suites/fix2/bdn-date.test.js', 'BDN date per grade (calendar, no time) in the Checklist and Saved Records; Monthly Report Excel/PDF shows it instead of the supply date'],
  ['fix-session-lost', 'suites/fix2/session-lost.test.js', 'sign-in expires while the app is open: sign-in form instead of an empty workspace, nothing written, resume and merge after signing in'],
  ['fix-calling-pdf', 'suites/fix2/calling-pdf.test.js', 'Calling Instructions: Download PDF = the generated .docx drawn page by page (same design), .docx re-download keeps the formatting'],
  ['fix-calling-pdf-word', 'suites/fix2/calling-pdf-word.test.js', 'Calling Instructions PDF laid out as Word: logo at the right margin, address right-aligned, the template\'s fonts (Normal = Century, not the app font), Word line spacing (single = font line height, empty lines, at least), Tahoma look-alike'],
  ['fix-deal-split', 'suites/fix2/deal-split.test.js', 'Loading Deals: a loading split over two deals of one supplier, supplier totals, deal done month, coloured reports without bracketed remarks'],
  ['fix-deals', 'suites/fix2/deals.test.js', 'Loading Deals: bulk purchases drawn down by loadings (BL quantity on completion), linked automatically, synced, closed/removed; What-if Planner gone'],
  ['fix-inventory', 'suites/fix2/inventory.test.js', 'Inventory (Planning): total stock (barge ROB + left on open deals), sold (nominations to supply, range at max, ON HOLD counted), unsold / oversold, a loading counted once, read-only'],
  ['fix-bdn-search', 'suites/fix2/bdn-search.test.js', 'BDN search: a BDN number in the top-bar search finds its delivery (saved + archived) and opens the BDN details — nomination (date added, ETA, laycan, agent…), nominated / actual quantities, BDN numbers and dates, remarks; Print and Download PDF; nomination details kept with the record'],
  ['fix-yearly-reports', 'suites/fix2/yearly-reports.test.js', 'Saved Records: download every completed supply of a month or a year (Excel, PDF) with its details and totals; Reports & Analytics: the yearly performance report (PDF, Excel) — quantities per month, deliveries, ports, barges, laycan performance, nominated vs actual, vessels, agents, cargo loaded, loading deals, record completeness'],
  ['fix-reports-fy', 'suites/fix2/reports-fy.test.js', 'Reports & Analytics tiles = the Bunker Quantity chart: the current FY from January; number of deliveries and average blank in 2026, counted from January 2027; Download Analytics the same'],
  ['fix-weather', 'suites/fix2/weather.test.js', 'Weather strip in the Dashboard banner: wind (with gusts) / sea / swell at the Fujairah + Khor Fakkan anchorages from Open-Meteo (sea grid point), kept in the browser only, asks again after 30 min or on a click, service down / marine down, nothing before sign-in, trader, real CSP; the large card is gone'],
  ['fix-date-pickers', 'suites/fix2/date-pickers.test.js', 'Date pickers after the year changes: the earliest date is 1 January 2026 in every picker; laycan and ETA take a date in the first days of January on a phone and on a computer; a blocked day looks blocked; the same with the clock set to 2028, 2030 and 2036 and across a year end; no picker is given a date limit as text'],
  ['fix-bdn-supply-date', 'suites/fix2/bdn-supply-date.test.js', 'The BDN date is the supply date: a saved supply is filed on its BDN day (planned 31 Dec, BDN 1 Jan = January); a far-off BDN date is asked first; Edit Record: a changed BDN date moves the record; the Delivery Log entries follow a changed supply date'],
  ['vessel-ids', 'suites/nominations/ids.test.js', 'IMO + MMSI on nominations: rules, card states, auto-move, look up, legacy move, sync, Needs Attention, warnings, placeholders, import'],
];

const args = process.argv.slice(2);
if (args.includes('--list')) {
  for (const [n, f, d] of SUITES) console.log(n.padEnd(20) + f.padEnd(36) + d);
  process.exit(0);
}
const filters = args.map(a => a.toLowerCase());
const chosen = SUITES.filter(([n, f]) => !filters.length || filters.some(w => n.toLowerCase().includes(w) || f.toLowerCase().includes(w)));
if (!chosen.length) { console.error('No suite matches: ' + args.join(' ') + '  (see node run-all.js --list)'); process.exit(2); }
if (!fs.existsSync(path.join(APP_DIR, 'index.html'))) { console.error('No index.html in ' + APP_DIR); process.exit(2); }

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function runOne([name, file]) {
  return new Promise(resolve => {
    const t0 = Date.now();
    const log = fs.createWriteStream(path.join(OUT, name + '.log'));
    const argv = file === 'check-scripts.js' ? [path.join(APP_DIR, 'index.html')] : [APP_DIR];
    const child = spawn(process.execPath, [path.join(ROOT, file), ...argv], {
      cwd: ROOT, env: Object.assign({}, process.env, { APP_DIR }), stdio: ['ignore', 'pipe', 'pipe'],
    });
    let tail = '', timedOut = false, buf = '', passed = 0;
    const keep = d => {
      log.write(d); const t = d.toString(); tail = (tail + t).slice(-4000);
      // count individual checks: suites print one "PASS …" / "  ok …" line per assertion
      buf += t; const ls = buf.split('\n'); buf = ls.pop();
      for (const l of ls) if (/^\s*(PASS|ok)\b/.test(l)) passed++;
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, TIMEOUT_MS);
    child.on('close', code => {
      clearTimeout(timer);
      const secs = (Date.now() - t0) / 1000;
      const last = tail.trim().split('\n').filter(Boolean).pop() || '';
      const ok = code === 0 && !timedOut;
      log.end((timedOut ? `\n[run-all] killed after ${TIMEOUT_MS / 60000} min\n` : '') + `\n[run-all] exit ${code} in ${secs.toFixed(1)}s\n`);
      console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (${secs.toFixed(1)}s)`);
      resolve({ name, ok, code, secs, passed, last: timedOut ? 'timed out' : last });
    });
  });
}

(async () => {
  const t0 = Date.now();
  console.log(`Testing ${APP_DIR} — ${chosen.length} suite(s), ${JOBS} at a time; logs in ${path.relative(process.cwd(), OUT) || OUT}/`);
  const queue = chosen.slice(), results = [];
  await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => {
    while (queue.length) results.push(await runOne(queue.shift()));
  }));
  const order = new Map(chosen.map(([n], i) => [n, i]));
  results.sort((a, b) => order.get(a.name) - order.get(b.name));
  const w = Math.max(...results.map(r => r.name.length), 5);
  const total = (Date.now() - t0) / 1000;
  const lines = ['', 'SUITE'.padEnd(w) + '  RESULT  CHECKS  TIME     LAST LINE', '-'.repeat(w + 68)];
  for (const r of results) lines.push(r.name.padEnd(w) + '  ' + (r.ok ? 'pass' : 'FAIL').padEnd(6) + '  ' + String(r.passed || '-').padStart(6) + '  ' + (r.secs.toFixed(1) + 's').padEnd(7) + '  ' + r.last.replace(/\s+/g, ' ').slice(0, 110));
  const failed = results.filter(r => !r.ok);
  lines.push('-'.repeat(w + 68));
  lines.push(`${results.length - failed.length}/${results.length} suites passed in ${total.toFixed(1)}s` + (failed.length ? ` — FAILED: ${failed.map(r => r.name).join(', ')} (see .out/<suite>.log)` : ''));
  console.log(lines.join('\n'));
  fs.writeFileSync(path.join(OUT, 'summary.txt'), lines.join('\n') + '\n');
  // The failing checks themselves, so a CI log shows what broke without the artifact.
  for (const r of failed) {
    let txt = '';
    try { txt = fs.readFileSync(path.join(OUT, r.name + '.log'), 'utf8'); } catch (e) {}
    const bad = txt.split('\n').filter(l => /\bFAIL\b|\(threw\)|Error\b|destroyed|Timeout|at .*\.test\.js:\d+/.test(l)).slice(0, 15);
    if (bad.length) console.log('\n' + r.name + ':\n  ' + bad.map(l => l.slice(0, 400)).join('\n  '));
  }
  process.exit(failed.length ? 1 : 0);
})();
