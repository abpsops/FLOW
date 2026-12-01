/* Loading onto a third-party barge (not one of ours).
   (1 Dec 2026: "in schedule loading we can load third party barges as well, not only FNSA 11 or 10")
   • the Barge list of a Loading has "Other (third party)…" with a box for its name (names used before
     offered again); not for a barge transfer; one of our barges typed there is ours
   • saved as that barge (thirdParty); shown "3rd party" on the calendar, the Loading list and the deal
   • it counts on its deal (lifted / committed) but never on our barges: no clash with their supplies,
     not in their timelines, the schedule does not move for it
   • a terminal booked by a third-party barge at the same time: warned (either way round); two of our
     barges at one terminal: no new warning
   • Edit opens with it; changing to our barge drops the mark; synced to another device
   node suites/fix2/third-party-barge.test.js [appDir] */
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
const iso = h => new Date(at(h)).toISOString();
const eta = h => { const d = new Date(at(h) + 4 * HR); const p = n => String(n).padStart(2, '0'); return `${p(d.getUTCDate())} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
// the form's date / time boxes in the browser's time (Asia/Dubai)
const ymdhm = h => { const d = new Date(at(h) + 4 * HR); const p = n => String(n).padStart(2, '0'); return [`${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`, `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`]; };
const BARGES = [
  { id: 1, name: 'FNSA 10', vrob: 3000, mrob: 300, vcap: 8000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 },
  { id: 2, name: 'FNSA 11', vrob: 3000, mrob: 300, vcap: 8000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 },
];
const DEAL = { id: 'deal_1', supplier: 'ARAMCO', terminal: 'VOPAK TERMINAL', grade: 'VLSFO', qty: 45000, date: '2026-11-01', ref: 'GUL26', notes: '', status: 'open', createdAt: 1, updatedAt: 1 };
const vessel = (nomUid, name, h, qty, bargeId) => ({ nomUid, name, imo: '', area: 'FUJ-A', type: 'VLSFO', qty, mgo: 0, spec: 'ISO 8217:2010', agent: 'AG', manifold: 'VESSEL MANIFOLD', remarks: '', lc: '', eta: eta(h), paq: 'no', bargeId: String(bargeId), refuelChk: false, rfv: 0, rfm: 0, rfvr: 750, rfmr: 275 });
function seed(loadings) {
  const s = U.seedPayload({ vessels: [vessel('n1', 'HAYAT', 20, 750, 1)] });
  s.state.barges = JSON.parse(JSON.stringify(BARGES));
  s.state.calcParams = { hoseHrs: 6, travelHrs: 1 };
  s.state.loadingDeals = [DEAL];
  s.state.loadingRecords = loadings || [];
  return s;
}

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid) => { const a = await U.open(browser, db, uid || 'user-operator'); await U.helpers(a); await a.page.evaluate(() => { window.__alerts = []; window.__confirms = []; window.__answer = true; window.alert = m => window.__alerts.push(String(m)); window.confirm = m => { window.__confirms.push(String(m)); return window.__answer; }; try { flowWelcomeGo('loading'); } catch (e) {} showPage('schedule'); calculate(); showPage('loading'); }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const errs = [].concat(...apps.map(a => U.realErrors(a)));
    check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  // fill the Loading form and press Add (barge: one of ours, or { other: 'NAME' })
  const add = (page, f) => page.evaluate(async f => {
    window.__alerts = []; window.__confirms = [];
    showPage('loading');
    const k = document.getElementById('ld-kind'); k.value = 'loading'; _ldKindChanged();
    const sel = document.getElementById('ld-barge');
    if (f.other != null) { sel.value = '__other'; sel.dispatchEvent(new Event('change')); document.getElementById('ld-barge-other').value = f.other; }
    else { sel.value = f.barge; sel.dispatchEvent(new Event('change')); }
    document.getElementById('ld-terminal').value = f.terminal || 'VOPAK TERMINAL';
    document.getElementById('ld-grade').value = 'VLSFO';
    document.getElementById('ld-qty').value = String(f.qty || 3000);
    document.getElementById('ld-start-date').value = f.date; document.getElementById('ld-start-time').value = f.time;
    _ldRefreshDealSelect();
    const dl = document.getElementById('ld-deal'); if (f.deal !== undefined) { dl.value = f.deal; dl.dataset.manual = f.deal ? '1' : 'none'; }
    const n0 = _loadingRecords.length;
    addLoadingRecord(); await _waitForSaveIdle();
    const r = _loadingRecords.length > n0 ? _loadingRecords[_loadingRecords.length - 1] : null;
    return { rec: r && { id: r.id, barge: r.barge, thirdParty: r.thirdParty || false, dealId: r.dealId || '', start: new Date(r.startAt).getTime() }, alerts: window.__alerts.slice(), confirms: window.__confirms.slice() };
  }, f);
  const cloudRec = (db, id) => (U.row(db).payload.state.loadingRecords || []).find(r => r.id === id);

  await scenario('P1 the form', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    const ui = await A.page.evaluate(() => {
      const k = document.getElementById('ld-kind'); k.value = 'loading'; _ldKindChanged();
      const sel = document.getElementById('ld-barge'), inp = document.getElementById('ld-barge-other');
      const opts = [...sel.options].map(o => o.textContent);
      const hidden0 = inp.style.display === 'none';
      sel.value = '__other'; sel.dispatchEvent(new Event('change'));
      const shown = inp.style.display !== 'none';
      k.value = 'transfer'; _ldKindChanged();
      const xferOpts = [...document.getElementById('ld-barge').options].map(o => o.textContent), xferHidden = inp.style.display === 'none';
      k.value = 'loading'; _ldKindChanged();
      return { opts, hidden0, shown, xferOpts, xferHidden };
    });
    check('P1 a Loading\'s Barge list has "Other (third party)…" after our barges; picking it shows the name box', JSON.stringify(ui.opts) === JSON.stringify(['FNSA 10', 'FNSA 11', 'Other (third party)…']) && ui.hidden0 && ui.shown, ui);
    check('P1 a barge transfer only has our barges', JSON.stringify(ui.xferOpts) === JSON.stringify(['FNSA 10', 'FNSA 11']) && ui.xferHidden, ui);
    const [d, t] = ymdhm(30);
    const e = await add(A.page, { other: '  ', date: d, time: t });
    check('P1 no name typed: says so, nothing saved', !e.rec && e.alerts.some(a => /name of the third-party barge/.test(a)), e);
    const r = await add(A.page, { other: 'MT  Alpha Star', date: d, time: t, deal: 'deal_1' });
    check('P1 saved as that barge (spaces tidied), marked third party, on its deal; no barge clash asked', r.rec && r.rec.barge === 'MT Alpha Star' && r.rec.thirdParty === true && r.rec.dealId === 'deal_1' && r.confirms.length === 0, r);
    check('P1 saved to the cloud', (cloudRec(db, r.rec.id) || {}).thirdParty === true, cloudRec(db, r.rec.id));
    const own = await add(A.page, { other: 'fnsa 11', date: ymdhm(200)[0], time: ymdhm(200)[1] });
    check('P1 one of our barges typed in the box is ours (not third party)', own.rec && own.rec.barge === 'FNSA 11' && own.rec.thirdParty === false, own);
    const dl = await A.page.evaluate(() => { _populateLoadingBargeSelect(); return [...document.querySelectorAll('#ld-other-barge-list option')].map(o => o.value); });
    check('P1 the name is offered again next time', JSON.stringify(dl) === JSON.stringify(['MT Alpha Star']), dl);
    const B = await openT(db, 'user-operator2');
    const b = await B.page.evaluate(id => { const r = _loadingRecords.find(x => x.id === id); return r && { barge: r.barge, tp: r.thirdParty }; }, r.rec.id);
    check('P1 another device has it', b && b.barge === 'MT Alpha Star' && b.tp === true, b);
  });

  await scenario('P2 not on our barges', async (openT) => {
    // HAYAT on FNSA 10 at +20h; the third-party loading is in the same window
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    const h0 = await A.page.evaluate(() => { const j = _lastSched.find(x => x.name === 'HAYAT'); return new Date(j.bargeStart).getTime(); });
    const [d, t] = ymdhm(20);
    const r = await add(A.page, { other: 'MT ALPHA STAR', date: d, time: t, deal: 'deal_1' });
    const s = await A.page.evaluate(async id => {
      showPage('schedule'); calculate(); await new Promise(r => setTimeout(r, 300)); await _waitForSaveIdle();
      const j = _lastSched.find(x => x.name === 'HAYAT');
      const inTl = ['FNSA 10', 'FNSA 11'].some(n => _loadingsForBargeName(n).some(x => x.id === id) || _getBargeTimeline(_bargeConfig.find(b => b.name === n).id, n).some(op => op.loadingId === id || op.id === id));
      showPage('dashboard'); try { renderCalendar(); } catch (e) {}
      const cal = [...document.querySelectorAll('.cal-ticket-loading')].map(e => e.textContent.replace(/\s+/g, ' '));
      showPage('loading'); renderLoadingList();
      const list = [...document.querySelectorAll('#loading-list .card')].map(e => e.textContent.replace(/\s+/g, ' ')).find(t => /ALPHA STAR/.test(t)) || '';
      const conflictFNSA10 = _checkLoadingConflict('FNSA 10', new Date(Date.now() + 20 * 3600000).toISOString(), new Date(Date.now() + 24 * 3600000).toISOString(), null);
      return { hayat: new Date(j.bargeStart).getTime(), inTl, cal, list, conflictFNSA10, stats: _dealStats(_dealById('deal_1')) };
    }, r.rec.id);
    check('P2 saving it asked nothing about FNSA 10\'s supply (HAYAT) in the same window', r.rec && r.confirms.length === 0, r);
    check('P2 the schedule does not move for it; it is in neither barge\'s timeline nor their clash checks', s.hayat === h0 && !s.inTl && !s.conflictFNSA10.some(c => /ALPHA/.test(c)), { s, h0 });
    check('P2 calendar and Loading list show it as "3rd party"', s.cal.some(t => /MT ALPHA STAR/.test(t) && /3rd party/.test(t)) && /MT ALPHA STAR/.test(s.list) && /3rd party/.test(s.list), { cal: s.cal, list: s.list });
    check('P2 its deal counts it as committed', s.stats.committed === 3000, s.stats);
    const done = await A.page.evaluate(async id => { markLoadingRecordDone(id, 2987.5, '2026-11-30'); await _waitForSaveIdle(); const st = _dealStats(_dealById('deal_1')); showPage('deals'); try { renderDealsPage(); } catch (e) {} return { lifted: st.lifted, committed: st.committed, page: (document.getElementById('page-deals') || document.body).textContent.replace(/\s+/g, ' ') }; }, r.rec.id);
    check('P2 completed with its BL: lifted on the deal (2,987.5 MT), shown "3rd party" there', done.lifted === 2987.5 && done.committed === 0 && /MT ALPHA STAR\s*3rd party/.test(done.page), { lifted: done.lifted, committed: done.committed, page: done.page.slice(done.page.indexOf('ALPHA') - 80, done.page.indexOf('ALPHA') + 80) });
  });

  await scenario('P3 terminal booked', async (openT) => {
    const tp = { id: 'tp1', barge: 'MT ALPHA STAR', thirdParty: true, terminal: 'VOPAK TERMINAL', grade: 'VLSFO', qty: 3000, startAt: iso(100), endAt: iso(110), preOpsHours: 2.5, postOpsHours: 3.5, pumpHours: 4, estimatedHours: 10, endOverridden: false, surveyor: '', notes: '', updatedAt: NOW };
    const own = { id: 'own1', barge: 'FNSA 11', terminal: 'GPS CHEMOIL', grade: 'VLSFO', qty: 3000, startAt: iso(150), endAt: iso(160), preOpsHours: 2.5, postOpsHours: 3.5, pumpHours: 4, estimatedHours: 10, endOverridden: false, surveyor: '', notes: '', updatedAt: NOW };
    const db = H.createDb({ workspace: seed([tp, own]), realtime: false });
    const A = await openT(db);
    const a = await add(A.page, { barge: 'FNSA 10', terminal: 'vopak  terminal', date: ymdhm(104)[0], time: ymdhm(104)[1] });
    check('P3 our Loading at a terminal a third-party barge has then: warned (with its barge and window)', a.confirms.length === 1 && /VOPAK TERMINAL is already booked during this window/i.test(a.confirms[0]) && /MT ALPHA STAR \(3rd party\)/.test(a.confirms[0]) && a.rec, a);
    const b = await add(A.page, { other: 'MT BETA', terminal: 'GPS CHEMOIL', date: ymdhm(155)[0], time: ymdhm(155)[1] });
    check('P3 a third-party Loading at a terminal one of ours has then: warned', b.confirms.length === 1 && /GPS CHEMOIL is already booked/.test(b.confirms[0]) && /FNSA 11 — VLSFO 3,000 MT/.test(b.confirms[0]), b);
    await A.page.evaluate(() => { window.__answer = false; });
    const c = await add(A.page, { other: 'MT GAMMA', terminal: 'VOPAK TERMINAL', date: ymdhm(106)[0], time: ymdhm(106)[1] });
    check('P3 answering Cancel saves nothing', !c.rec && c.confirms.length === 1, c);
    await A.page.evaluate(() => { window.__answer = true; });
    const d = await add(A.page, { barge: 'FNSA 11', terminal: 'GPS CHEMOIL', date: ymdhm(300)[0], time: ymdhm(300)[1] });
    const e = await add(A.page, { barge: 'FNSA 10', terminal: 'GPS CHEMOIL', date: ymdhm(302)[0], time: ymdhm(302)[1] });
    check('P3 two of our barges at one terminal: no terminal warning (as before)', d.rec && e.rec && !e.confirms.some(x => /already booked/.test(x)), { d, e });
  });

  await scenario('P4 edit', async (openT) => {
    const tp = { id: 'tp1', barge: 'MT ALPHA STAR', thirdParty: true, terminal: 'VOPAK TERMINAL', grade: 'VLSFO', qty: 3000, startAt: iso(100), endAt: iso(110), preOpsHours: 2.5, postOpsHours: 3.5, pumpHours: 4, estimatedHours: 10, endOverridden: false, surveyor: '', notes: '', dealId: 'deal_1', updatedAt: NOW };
    const db = H.createDb({ workspace: seed([tp]), realtime: false });
    const A = await openT(db);
    const r = await A.page.evaluate(async () => {
      editLoadingRecord('tp1');
      const sel = document.getElementById('ld-barge').value, name = document.getElementById('ld-barge-other').value, shown = document.getElementById('ld-barge-other').style.display !== 'none';
      document.getElementById('ld-barge-other').value = 'MT ALPHA STAR II';
      updateLoadingRecord('tp1'); await _waitForSaveIdle();
      const after1 = Object.assign({}, _loadingRecords.find(x => x.id === 'tp1'));
      editLoadingRecord('tp1');
      const s = document.getElementById('ld-barge'); s.value = 'FNSA 10'; s.dispatchEvent(new Event('change'));
      updateLoadingRecord('tp1'); await _waitForSaveIdle();
      const after2 = _loadingRecords.find(x => x.id === 'tp1');
      return { sel, name, shown, after1: { barge: after1.barge, tp: after1.thirdParty, deal: after1.dealId }, after2: { barge: after2.barge, tp: 'thirdParty' in after2 } };
    });
    check('P4 Edit opens with "Other" and its name', r.sel === '__other' && r.name === 'MT ALPHA STAR' && r.shown, r);
    check('P4 the name can be changed (still third party, deal kept)', r.after1.barge === 'MT ALPHA STAR II' && r.after1.tp === true && r.after1.deal === 'deal_1', r.after1);
    check('P4 changed to one of our barges: the third-party mark goes', r.after2.barge === 'FNSA 10' && r.after2.tp === false && !('thirdParty' in cloudRec(db, 'tp1')), { r: r.after2, cloud: cloudRec(db, 'tp1') });
  });

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
