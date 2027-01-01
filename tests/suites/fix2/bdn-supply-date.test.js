/* The BDN date is the supply date.
   (1 Jan 2027: "why my saved records and supplied data for Jan 1st 2027 onwards — I have already
   saved AL SEMAIH" … "AL SEMAIH done in Jan 1 as BDN date so it comes in Jan 2027; if it started
   on Dec 31 20:00 it will be completed on Jan 1st only, obviously")
   A supply was filed on its PLANNED moment, whatever BDN date was entered: the supply planned for
   31 Dec 20:00 and saved on 1 Jan with BDN date 1 Jan was filed under December and archived at once.
   • saving a supply: the record is filed on the BDN day (both grades dated: the later day); the
     time of day is the planned one, never later than now; it stays in Saved Records this month,
     the Delivery Log files it in the same month, the toast says so, the cloud row has it
   • no BDN date, the BDN day = the planned day, or a BDN dated after today: the planned moment
   • a BDN date more than a week from the plan is asked first (Cancel saves nothing)
   • Edit Record: a changed BDN date moves the record to that day; a changed supply date is kept
   • a changed supply date takes the record's Delivery Log entries with it (they used to stay in
     the month the supply was first logged), also for the next device
   The clock of the page is set to 1 January 2028, 12:00 (Dubai).
   node suites/fix2/bdn-supply-date.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const U = require('../r3/util.js');
const H = U.H;

let pass = 0, fail = 0;
function check(name, cond, info) {
  if (cond) pass++; else fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 1100)));
}
const NOW = new Date(Date.UTC(2028, 0, 1, 8, 0, 0)); // 1 Jan 2028 12:00 in Dubai
const iso = (y, mo, d, h, mi) => new Date(Date.UTC(y, mo, d, h - 4, mi || 0)).toISOString(); // a Dubai wall time
const VB = { imo: '', area: 'FUJ-A', spec: 'ISO 8217:2010', agent: 'AG', manifold: 'VESSEL MANIFOLD', remarks: '', lc: '', paq: 'no', bargeId: '1', refuelChk: false, rfv: 0, rfm: 0, rfvr: 750, rfmr: 275, type: 'BOTH', qty: 100, mgo: 40 };
const V = (uid, name, eta) => Object.assign({}, VB, { nomUid: uid, name, eta });
const seed = (vessels, records, dlog) => { const s = U.seedPayload({ vessels: vessels || [] }); s.state.bakedSupplyIds = {}; if (records) s.records = records; if (dlog) s.state.deliveryLog = dlog; return s; };

async function scenario(browser, name, fn) {
  const apps = [];
  try {
    await fn(async (db, uid) => {
      const a = await U.open(browser, db, uid || 'user-operator', { now: NOW }); await U.helpers(a);
      await a.page.evaluate(() => { window.__dialogs = []; window.__answer = true; window.alert = m => window.__dialogs.push('alert:' + m); window.confirm = m => { window.__dialogs.push('confirm:' + m); return window.__answer; }; try { flowWelcomeGo('dashboard'); } catch (e) {} });
      apps.push(a); return a;
    });
  } catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
  const errs = [].concat(...apps.map(a => U.realErrors(a)));
  check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
  for (const a of apps) await a.ctx.close();
}
// Save the checklist row of nomination `n`, planned for `planned` (ISO), with these BDN dates.
const saveRow = (page, n, planned, bdv, bdm, answer) => page.evaluate(async ([n, planned, bdv, bdm, answer]) => {
  const uid = 'n_' + n; window.__dialogs = []; window.__answer = answer !== false; window.__toasts.length = 0;
  showPage('checklist');
  _checklistRecords[uid].supplyDate = planned; // the plan: the barge starts on this vessel then
  document.getElementById('cl-av-' + uid).value = '99'; document.getElementById('cl-am-' + uid).value = '40';
  document.getElementById('cl-bv-' + uid).value = 'BV-' + n; document.getElementById('cl-bm-' + uid).value = 'BM-' + n;
  const v = document.getElementById('cl-bdv-' + uid); v.value = bdv || ''; v.dispatchEvent(new Event('change'));
  const m = document.getElementById('cl-bdm-' + uid); m.value = bdm || ''; m.dispatchEvent(new Event('change'));
  await saveChecklistRecord(uid); await _waitForSaveIdle();
  const r = _savedSupplies.find(x => x.nomUid === n), d = r ? new Date(r.supplyDate) : null;
  const log = []; Object.keys(_deliveryLog).forEach(k => ['timely', 'delayed', 'disputes'].forEach(b => (_deliveryLog[k][b] || []).forEach(e => { if (r && e.id === r.id) log.push(k + ':' + b + ':' + e.dateStr); })));
  return { saved: !!r, at: d ? [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()] : null, dateStr: r && r.dateStr, iso: r && r.supplyDate, bdn: r && [r.bdnDateV, r.bdnDateM], log, toasts: window.__toasts.slice(), dialogs: window.__dialogs.slice(), rowOpen: !!(_checklistRecords[uid] && !_checklistRecords[uid].lockedAt) };
}, [n, planned, bdv, bdm, answer]);

(async () => {
  const browser = await H.launch();

  await scenario(browser, 'S0 the rule', async (openT) => {
    const A = await openT(H.createDb({ workspace: seed([]), realtime: false }));
    const t = await A.page.evaluate(() => {
      const f = (p, v, m, now) => { const d = _supplyDateByBdn(p, v, m, new Date(now)); return d ? [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join('-') : null; };
      const P = new Date(2027, 11, 31, 20, 0).toISOString(), N = new Date(2028, 0, 1, 12, 0).getTime();
      return {
        clock: new Date().getFullYear(),
        next: f(P, '2028-01-01', '', N),                 // planned 31 Dec 20:00, BDN 1 Jan, saved at noon: 1 Jan, not later than now
        nextLate: f(P, '2028-01-01', '', new Date(2028, 0, 1, 23, 30).getTime()), // saved late in the evening: the planned time of day
        both: f(P, '2027-12-31', '2028-01-01', N),       // both grades: the later BDN day
        same: f(P, '2027-12-31', '', N),                 // the planned day: the planned moment
        none: f(P, '', '', N),
        future: f(P, '2028-01-09', '', N),               // a BDN dated after today: the planned moment
        early: f(new Date(2028, 0, 3, 6, 30).toISOString(), '2027-12-29', '', N), // supplied before the plan: that day, the planned time
        bad: f(P, '2028-02-31', 'junk', N),              // not a date: ignored
        noPlan: f(null, '2027-12-30', '', N), noPlanNoBdn: f(null, '', '', N),
        yearBack: f(new Date(2028, 0, 1, 9, 0).toISOString(), '2027-01-01', '', N),
      };
    });
    check('S0 the page runs on 1 January 2028', t.clock === 2028, t.clock);
    check('S0 planned 31 Dec 20:00, BDN dated 1 Jan: 1 January (at the time of saving, 12:00; saved at 23:30: 20:00)', t.next === '2028-1-1-12-0' && t.nextLate === '2028-1-1-20-0', t);
    check('S0 both grades dated: the later BDN day', t.both === '2028-1-1-12-0', t.both);
    check('S0 BDN on the planned day / no BDN date / a BDN dated after today / not a date: the planned moment', t.same === '2027-12-31-20-0' && t.none === '2027-12-31-20-0' && t.future === '2027-12-31-20-0' && t.bad === '2027-12-31-20-0', t);
    check('S0 supplied before the plan: the BDN day at the planned time; a year back stays a year back (asked first, see S2)', t.early === '2027-12-29-6-30' && t.yearBack === '2027-1-1-9-0', t);
    check('S0 without a planned moment: the BDN day at the current time; neither: nothing', t.noPlan === '2027-12-30-12-0' && t.noPlanNoBdn === null, t);
  });

  await scenario(browser, 'S1 save', async (openT) => {
    const db = H.createDb({ workspace: seed([V('n1', 'ALPHA', '31 Dec 2027 20:00'), V('n2', 'BRAVO', '01 Jan 2028 09:00'), V('n3', 'CHARLIE', '01 Jan 2028 08:00'), V('n4', 'DELTA', '01 Jan 2028 07:00')]), realtime: false });
    const A = await openT(db);
    await A.page.evaluate(async () => { calculate(); await _waitForSaveIdle(); });
    const a = await saveRow(A.page, 'n1', iso(2027, 11, 31, 20), '2028-01-01', '2028-01-01');
    check('S1 planned 31 Dec 20:00, BDN date 1 Jan: the record is filed on 1 January 2028 (12:00, when it was saved)', a.saved && JSON.stringify(a.at) === '[2028,1,1,12,0]' && a.dateStr === '01 Jan 2028  12:00' && JSON.stringify(a.bdn) === '["2028-01-01","2028-01-01"]', a);
    check('S1 the Delivery Log files it in January 2028 with the same date; no question was asked', a.log.length >= 1 && a.log.every(x => /^2028-01:(timely|delayed|disputes):01 Jan 2028  12:00$/.test(x)) && a.dialogs.length === 0, a);
    check('S1 the toast says it was filed on the BDN date', a.toasts.some(t => /ALPHA — supply logged.*filed on 01 Jan 2028, the BDN date/.test(t)), a.toasts);
    const b = await saveRow(A.page, 'n2', iso(2028, 0, 1, 9), '2028-01-01', '');
    const c = await saveRow(A.page, 'n3', iso(2027, 11, 31, 22, 30), '', '');
    const d = await saveRow(A.page, 'n4', iso(2028, 0, 1, 7), '2028-01-09', '');
    check('S1 BDN on the planned day: the planned moment, and the toast does not mention the BDN date', JSON.stringify(b.at) === '[2028,1,1,9,0]' && !b.toasts.some(t => /BDN date/.test(t)), b);
    check('S1 no BDN date: the planned moment (31 Dec 22:30), as before', JSON.stringify(c.at) === '[2027,12,31,22,30]' && c.log.every(x => /^2027-12:/.test(x)), c);
    check('S1 a BDN dated after today: the planned moment; the BDN date is kept as entered', JSON.stringify(d.at) === '[2028,1,1,7,0]' && d.bdn[0] === '2028-01-09' && d.dialogs.length === 0, d);
    const cloud = U.row(db).payload, cr = (cloud.records || []).find(r => r.nomUid === 'n1'), cl = ((cloud.state.deliveryLog || {})['2028-01'] || {});
    check('S1 the cloud row has the record on 1 January and its log entry in 2028-01', cr && cr.supplyDate === a.iso && cr.dateStr === '01 Jan 2028  12:00' && ['timely', 'delayed'].some(k => (cl[k] || []).some(e => e.id === cr.id)) && !JSON.stringify((cloud.state.deliveryLog || {})['2027-12'] || {}).includes(cr.id), { cr: cr && [cr.supplyDate, cr.dateStr], keys: Object.keys(cloud.state.deliveryLog || {}) });
    // the next load: ALPHA stays in Saved Records (this month); only the December supply is archived
    const B = await openT(db);
    const after = await B.page.evaluate(async () => { await _waitForSaveIdle(); showPage('records'); const live = _savedSupplies.map(r => r.vessel).sort(), dec = ((_archives[2027] || {}).Dec || {}).records || [];
      return { live, dec: dec.map(r => r.vessel), rows: [...document.querySelectorAll('.saved-record-row')].map(e => e.textContent.replace(/\s+/g, ' ').slice(0, 60)) }; });
    check('S1 after a reload ALPHA is still in Saved Records (January); only CHARLIE (31 Dec, no BDN date) went to the December archive', after.live.includes('ALPHA') && !after.dec.includes('ALPHA') && JSON.stringify(after.dec) === '["CHARLIE"]' && after.rows.some(t => /ALPHA/.test(t)), after);
  });

  await scenario(browser, 'S2 far', async (openT) => {
    const db = H.createDb({ workspace: seed([V('n1', 'ALPHA', '01 Jan 2028 09:00')]), realtime: false });
    const A = await openT(db);
    await A.page.evaluate(async () => { calculate(); await _waitForSaveIdle(); });
    const no = await saveRow(A.page, 'n1', iso(2028, 0, 1, 9), '2027-01-01', '', false);
    check('S2 a BDN date a year before the plan is asked first; Cancel saves nothing and the row stays open', !no.saved && no.rowOpen && no.dialogs.length === 1 && /^confirm:The BDN date puts this supply on 01 Jan 2027 — 365 days before 01 Jan 2028 \(ALPHA\)/.test(no.dialogs[0]) && (U.row(db).payload.records || []).length === 0, no);
    const yes = await saveRow(A.page, 'n1', iso(2028, 0, 1, 9), '2027-12-24', '', true);
    check('S2 eight days before the plan: asked, and OK files it on that day (24 Dec 2027, planned time)', yes.saved && JSON.stringify(yes.at) === '[2027,12,24,9,0]' && yes.dialogs.length === 1 && /8 days before/.test(yes.dialogs[0]), yes);
  });

  await scenario(browser, 'S3 edit', async (openT) => {
    const T = iso(2028, 0, 1, 9), rec = (id, n, cl, vessel) => ({ id, checklistUid: cl, nomUid: n, vessel, areaCode: 'FUJ-A', area: 'FUJ A', dateStr: '01 Jan 2028  09:00', supplyDate: T, vlsfoAct: 100, mgoAct: 0, bdnV: 'B-' + id, bdnM: '', bdnDateV: '2028-01-01', bdnDateM: '', barge: 'Barge 1', supplied: true, savedAt: T });
    const ent = (id, cl, vessel) => ({ id, checklistUid: cl, nomUid: null, vessel, dateStr: '01 Jan 2028  09:00', supplyDate: T, barge: 'Barge 1', vlsfoAct: 100, mgoAct: 0, remarks: '', loggedAt: T, updatedAt: 1000 });
    const dlog = { '2028-01': { timely: [ent('r1', 'c1', 'VITORIA'), ent('r3', 'c3', 'DAISY')], delayed: [ent('r2', 'c2', 'FURY')], disputes: [Object.assign(ent('r2', 'c2', 'FURY'), { isDispute: true, notes: 'short' })] } };
    const db = H.createDb({ workspace: seed([], [rec('r1', 'x1', 'c1', 'VITORIA'), rec('r2', 'x2', 'c2', 'FURY'), rec('r3', 'x3', 'c3', 'DAISY')], dlog), realtime: false });
    const A = await openT(db);
    const edit = (id, set) => A.page.evaluate(async ([id, set]) => {
      window.__dialogs = []; window.__toasts.length = 0; showPage('records'); openEditRecord(id);
      Object.keys(set).forEach(k => { const el = document.getElementById(k); el.value = set[k]; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); });
      await saveEditRecord(); await _waitForSaveIdle();
      const r = _savedSupplies.find(x => x.id === id), where = [];
      Object.keys(_deliveryLog).forEach(k => ['timely', 'delayed', 'disputes'].forEach(b => (_deliveryLog[k][b] || []).forEach(e => { if (e.id === id) where.push(k + ':' + b + ':' + e.dateStr); })));
      return { dateStr: r && r.dateStr, bdn: r && r.bdnDateV, bdnV: r && r.bdnV, where: where.sort(), removed: Object.keys((_deliveryLog['2028-01'] || {}).removed || {}).sort(), toasts: window.__toasts.slice(), dialogs: window.__dialogs.slice() };
    }, [id, set]);
    // the supply date corrected by hand (29 Dec 20:56): both log entries of the record follow
    const a = await edit('r2', { 'er-date': '29 Dec 2027 20:56' });
    check('S3 a supply date corrected to 29 Dec 2027 takes the record\'s Delivery Log entries (delayed and dispute) to December', a.dateStr === '29 Dec 2027  20:56' && JSON.stringify(a.where) === JSON.stringify(['2027-12:delayed:29 Dec 2027  20:56', '2027-12:disputes:29 Dec 2027  20:56']) && JSON.stringify(a.removed) === '["c2"]', a);
    // the BDN date changed in Edit Record: the supply date follows, same time of day
    const b = await edit('r1', { 'er-bdn-date-v': '2027-12-31' });
    check('S3 a BDN date changed to 31 Dec 2027 moves the record to that day (09:00 kept), the toast says so, the log entry follows', b.dateStr === '31 Dec 2027  09:00' && b.bdn === '2027-12-31' && JSON.stringify(b.where) === '["2027-12:timely:31 Dec 2027  09:00"]' && b.toasts.some(t => /Record updated for VITORIA — now filed on 31 Dec 2027, the BDN date/.test(t)) && b.dialogs.length === 0, b);
    // only the BDN number changed: the date stays
    const c = await edit('r3', { 'er-bdn-v': 'B-NEW' });
    check('S3 a changed BDN number alone moves nothing', c.dateStr === '01 Jan 2028  09:00' && c.bdnV === 'B-NEW' && JSON.stringify(c.where) === '["2028-01:timely:01 Jan 2028  09:00"]' && !c.toasts.some(t => /BDN date/.test(t)), c);
    // the supply date AND the BDN date changed in one edit: the supply date entered is kept
    const d = await edit('r3', { 'er-date': '01 Jan 2028 11:15', 'er-bdn-date-v': '2027-12-30' });
    check('S3 supply date and BDN date changed together: the supply date that was entered is kept', d.dateStr === '01 Jan 2028  11:15' && d.bdn === '2027-12-30' && JSON.stringify(d.where) === '["2028-01:timely:01 Jan 2028  11:15"]', d);
    const cl = U.row(db).payload.state.deliveryLog, ids = (k, b) => ((cl[k] || {})[b] || []).map(e => e.id).sort();
    check('S3 the cloud row: January keeps only DAISY, December has FURY (delayed + dispute) and VITORIA, with the marks for the two rows that left', JSON.stringify(ids('2028-01', 'timely')) === '["r3"]' && ids('2028-01', 'delayed').length === 0 && ids('2028-01', 'disputes').length === 0 && JSON.stringify(ids('2027-12', 'delayed')) === '["r2"]' && JSON.stringify(ids('2027-12', 'disputes')) === '["r2"]' && JSON.stringify(ids('2027-12', 'timely')) === '["r1"]' && JSON.stringify(Object.keys(cl['2028-01'].removed || {}).sort()) === '["c1","c2"]', cl);
    // a device that still has the old log (entries in January) does not bring them back
    const B = await openT(db);
    const merged = await B.page.evaluate(async (old) => { await _waitForSaveIdle(); _mergeDeliveryLog(old); const w = []; Object.keys(_deliveryLog).forEach(k => ['timely', 'delayed', 'disputes'].forEach(b => (_deliveryLog[k][b] || []).forEach(e => w.push(k + ':' + b + ':' + e.id)))); return w.sort(); }, dlog);
    check('S3 merging a device\'s old copy of the log does not put the moved entries back in January', JSON.stringify(merged) === JSON.stringify(['2027-12:delayed:r2', '2027-12:disputes:r2', '2027-12:timely:r1', '2028-01:timely:r3']), merged);
  });

  await browser.close();
  console.log(`\nbdn-supply-date: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
