/* Barge transfer: "Start after supply".
   (2 Dec 2026: "add an option in transfer loading: after which supply I can transfer")
   • a transfer's form lists the upcoming supplies of its two barges (time order); picking one fills
     the start (its ETC + contingency + travel) and locks the date / time; saved with the supply
   • it follows that supply: its ETA moves → Generate Schedule moves the transfer with it
   • no room before the next supply: the next supply on either barge waits for the transfer
   • the supply gone from the schedule: the transfer keeps its time; Edit opens with the supply,
     "at the date and time typed" drops it
   node suites/fix2/transfer-after-job.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const H = require(path.join(__dirname, '..', '..', 'harness', 'harness.js'));
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const NOW = Date.now(), HR = 3600000;
const MO = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const at = h => Math.floor((NOW + h * HR) / 60000) * 60000;
const eta = h => { const d = new Date(at(h) + 4 * HR); const p = n => String(n).padStart(2, '0'); return `${p(d.getUTCDate())} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
const BARGES = [
  { id: 1, name: 'FNSA 10', vrob: 6000, mrob: 300, vcap: 8000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 },
  { id: 2, name: 'FNSA 11', vrob: 3000, mrob: 400, vcap: 8000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 250, mtph: 100, vrfr: 750, mrfr: 275 },
];
const vessel = (nomUid, name, h, qty, bargeId) => ({ nomUid, name, imo: '', area: 'FUJ-A', type: 'VLSFO', qty, mgo: 0, spec: 'ISO 8217:2010', agent: 'AG', manifold: 'VESSEL MANIFOLD', remarks: '', lc: '', eta: eta(h), paq: 'no', bargeId: String(bargeId), refuelChk: false, rfv: 0, rfm: 0, rfvr: 750, rfmr: 275 });
function seed(vessels, loadings) {
  const s = U.seedPayload({ vessels });
  s.state.barges = JSON.parse(JSON.stringify(BARGES));
  s.state.calcParams = { hoseHrs: 6, travelHrs: 1, contingencyHrs: 1 };
  s.state.loadingRecords = loadings || [];
  return s;
}
// FNSA 11: JIN YU FU TONG +10h, HAYAT +20h; FNSA 10: ALPHA +60h
const SHIPS = () => [vessel('n1', 'JIN YU FU TONG', 10, 400, 2), vessel('n2', 'HAYAT', 20, 750, 2), vessel('n4', 'ALPHA', 60, 300, 1)];

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid) => { const a = await U.open(browser, db, uid || 'user-operator'); await U.helpers(a); await a.page.evaluate(() => { window.__alerts = []; window.__confirms = []; window.alert = m => window.__alerts.push(String(m)); window.confirm = m => { window.__confirms.push(String(m)); return true; }; window.__toasts = []; const t = window.showToast; window.showToast = (m, ...r) => { window.__toasts.push(String(m)); return t && t(m, ...r); }; try { flowWelcomeGo('loading'); } catch (e) {} }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const errs = [].concat(...apps.map(a => U.realErrors(a)));
    check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  const generate = page => page.evaluate(async () => {
    showPage('schedule'); calculate(); await new Promise(r => setTimeout(r, 300)); await _waitForSaveIdle();
    const job = n => { const j = _lastSched.find(x => x.name === n); return j && { start: new Date(j.bargeStart).getTime(), etc: new Date(j.etc).getTime() }; };
    const x = id => { const r = _loadingRecords.find(y => y.id === id); return r && { start: new Date(r.startAt).getTime(), end: new Date(r.endAt).getTime(), req: r.reqStartAt ? new Date(r.reqStartAt).getTime() : null, after: r.afterJob || null, note: _xferMovedNote(r) }; };
    const all = {}; _lastSched.forEach(j => { all[j.name] = { start: new Date(j.bargeStart).getTime(), etc: new Date(j.etc).getTime() }; });
    const xs = {}; _loadingRecords.forEach(r => { xs[r.id] = x(r.id); });
    return { jobs: all, xs, toasts: window.__toasts.slice() };
  });
  // the transfer form: FNSA 10 → FNSA 11, VLSFO 1,500 MT, after the supply picked (key) or at a typed time
  const addXfer = (page, pick) => page.evaluate(async pick => {
    showPage('loading');
    const k = document.getElementById('ld-kind'); k.value = 'transfer'; _ldKindChanged();
    const f = document.getElementById('ld-from-barge'); f.value = 'FNSA 10'; f.dispatchEvent(new Event('change'));
    const t = document.getElementById('ld-barge'); t.value = 'FNSA 11'; t.dispatchEvent(new Event('change'));
    document.getElementById('ld-grade').value = 'VLSFO'; document.getElementById('ld-qty').value = '1500';
    const sel = document.getElementById('ld-after-job');
    const opts = [...sel.options].map(o => o.textContent);
    sel.value = pick; sel.dispatchEvent(new Event('change'));
    const d = document.getElementById('ld-start-date'), tm = document.getElementById('ld-start-time');
    const form = { date: d.value, time: tm.value, locked: d.disabled && tm.disabled };
    const n0 = _loadingRecords.length;
    addLoadingRecord(); await _waitForSaveIdle();
    const r = _loadingRecords.length > n0 ? _loadingRecords[_loadingRecords.length - 1] : null;
    return { opts, form, rec: r && { id: r.id, start: new Date(r.startAt).getTime(), end: new Date(r.endAt).getTime(), req: new Date(r.reqStartAt).getTime(), after: r.afterJob || null } };
  }, pick);
  const cloudRec = (db, id) => (U.row(db).payload.state.loadingRecords || []).find(r => r.id === id);

  await scenario('J1 pick the supply', async (openT) => {
    const db = H.createDb({ workspace: seed(SHIPS()), realtime: false });
    const A = await openT(db);
    const g0 = await generate(A.page);
    const r = await addXfer(A.page, 'n:n2');
    const xStart = g0.jobs['HAYAT'].etc + 2 * HR; // ETC + contingency 1h + travel 1h
    check('J1 the list: "at the time typed", then the upcoming supplies of FNSA 10 and FNSA 11 in time order, with barge and ETC', r.opts[0] === '— at the date and time typed' && r.opts.length === 4 && /^JIN YU FU TONG · FNSA 11 · ETC /.test(r.opts[1]) && /^HAYAT · FNSA 11 · ETC /.test(r.opts[2]) && /^ALPHA · FNSA 10 · ETC /.test(r.opts[3]), r.opts);
    check('J1 picking HAYAT fills in the start right after it and locks the date / time', r.form.locked && r.rec && r.rec.start === xStart, { form: r.form, rec: r.rec, xStart });
    check('J1 saved with the supply (nomination + name); asked-for = that start (not a "move")', r.rec.after && r.rec.after.nomUid === 'n2' && r.rec.after.name === 'HAYAT' && r.rec.req === xStart && (cloudRec(db, r.rec.id) || {}).afterJob && cloudRec(db, r.rec.id).afterJob.nomUid === 'n2', { rec: r.rec, cloud: cloudRec(db, r.rec.id) });
    const g = await generate(A.page);
    const list = await A.page.evaluate(() => { showPage('loading'); renderLoadingList(); return document.getElementById('loading-list').textContent.replace(/\s+/g, ' '); });
    check('J1 after Generate it stays right after HAYAT; the list says "Starts after HAYAT\'s supply"; no "moved" message', g.xs[r.rec.id].start === g.jobs['HAYAT'].etc + 2 * HR && /Starts after HAYAT's supply/.test(list) && !/Moved after/.test(list) && !g.toasts.some(t => /Supplies first/.test(t)), { x: g.xs[r.rec.id], hayat: g.jobs['HAYAT'], toasts: g.toasts });
  });

  await scenario('J2 follows the supply', async (openT) => {
    const db = H.createDb({ workspace: seed(SHIPS()), realtime: false });
    const A = await openT(db);
    await generate(A.page);
    const r = await addXfer(A.page, 'n:n2');
    // HAYAT's ETA moves 6 hours later
    await A.page.evaluate(async etaTxt => {
      const card = [...document.querySelectorAll('.vcard[id^="vessel-"]')].find(c => c.dataset.nomUid === 'n2');
      const id = card.id.replace('vessel-', ''); const el = document.getElementById('v' + id + '-eta'); el.value = etaTxt; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    }, eta(26));
    const g = await generate(A.page);
    check('J2 HAYAT later → the transfer moves with it (still right after it)', g.jobs['HAYAT'].start === at(26) && g.xs[r.rec.id].start === g.jobs['HAYAT'].etc + 2 * HR && g.xs[r.rec.id].start > r.rec.start, { hayat: g.jobs['HAYAT'], x: g.xs[r.rec.id], before: r.rec.start });
  });

  await scenario('J3 the next supply waits', async (openT) => {
    // ZETA on FNSA 11 is due 2h after HAYAT's ETC (+29h): no room for the 7h45 transfer before it
    const db = H.createDb({ workspace: seed(SHIPS().concat([vessel('n5', 'ZETA', 31, 300, 2)])), realtime: false });
    const A = await openT(db);
    const g1 = await generate(A.page);
    const r = await addXfer(A.page, 'n:n2');
    const g = await generate(A.page);
    const x = g.xs[r.rec.id];
    check('J3 the transfer keeps its place right after HAYAT', x.start === g.jobs['HAYAT'].etc + 2 * HR, { x, hayat: g.jobs['HAYAT'] });
    check('J3 ZETA (due before the transfer ends) waits for it: starts at its end + travel', g1.jobs['ZETA'].start < x.end && g.jobs['ZETA'].start === x.end + HR, { zetaBefore: g1.jobs['ZETA'], zeta: g.jobs['ZETA'], xEnd: x.end });
    check('J3 a supply on a barge not in the transfer is not touched (ALPHA on FNSA 10 still at its ETA)', g.jobs['ALPHA'].start === at(60), g.jobs['ALPHA']);
  });

  await scenario('J4 supply gone, edit', async (openT) => {
    const db = H.createDb({ workspace: seed(SHIPS()), realtime: false });
    const A = await openT(db);
    await generate(A.page);
    const r = await addXfer(A.page, 'n:n2');
    const e = await A.page.evaluate(id => { editLoadingRecord(id); const s = document.getElementById('ld-after-job'); return { val: s.value, locked: document.getElementById('ld-start-date').disabled }; }, r.rec.id);
    check('J4 Edit opens with HAYAT picked and the start locked', e.val === 'n:n2' && e.locked, e);
    await A.page.evaluate(() => cancelLoadingEdit());
    // HAYAT removed from the nominations
    await A.page.evaluate(async () => { const card = [...document.querySelectorAll('.vcard[id^="vessel-"]')].find(c => c.dataset.nomUid === 'n2'); _trashVesselCard(card.id.replace('vessel-', '')); await new Promise(r => setTimeout(r, 900)); await _waitForSaveIdle(); });
    const g = await generate(A.page);
    check('J4 the supply gone from the schedule: the transfer keeps its time', g.xs[r.rec.id].start === r.rec.start && !g.jobs['HAYAT'], { x: g.xs[r.rec.id], before: r.rec.start });
    const e2 = await A.page.evaluate(async id => {
      editLoadingRecord(id); const s = document.getElementById('ld-after-job');
      const label = s.options[s.selectedIndex].textContent;
      s.value = ''; s.dispatchEvent(new Event('change'));
      const unlocked = !document.getElementById('ld-start-date').disabled;
      updateLoadingRecord(id); await _waitForSaveIdle();
      return { label, unlocked, after: 'afterJob' in _loadingRecords.find(x => x.id === id) };
    }, r.rec.id);
    check('J4 Edit shows it as no longer in the schedule; "at the date and time typed" unlocks the start and drops the supply', /HAYAT — no longer in the schedule/.test(e2.label) && e2.unlocked && !e2.after && !('afterJob' in cloudRec(db, r.rec.id)), e2);
  });

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
