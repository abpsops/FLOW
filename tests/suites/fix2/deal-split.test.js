/* Loading Deals — a loading split over two deals of the same supplier, supplier totals,
   the deal done month, and the look of the reports.
   • a loading bigger than what its deal has free takes the rest from the supplier's other
     open deal of the grade: the first deal gives what it has, the second the rest
     (picked on the Loading form, changeable by hand; saved as deal2 { id, first })
   • each deal counts only its share (scheduled, then lifted per BL); on completion the BL
     quantity fills the first deal and the rest goes to the second
   • removing / unlinking one deal of a split leaves the loading whole on the other
   • Supplier totals on the Loading Deals page add up every open deal of a supplier and grade
   • a deal has a "deal done month" (follows the deal date until set by hand), shown on the
     card, in the supplier totals and in the reports
   • reports: no bracketed remarks in the captions, coloured sections, split shown as Remarks
   node suites/fix2/deal-split.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const H = require(path.join(__dirname, '..', '..', 'harness', 'harness.js'));
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const NOW = Date.now();
const iso = h => new Date(NOW + h * 3600000).toISOString();
const ld = (id, qty, s, e, extra) => Object.assign({ id, qty, barge: 'FNSA 11', grade: 'VLSFO', terminal: 'VOPAK TERMINAL', notes: '', surveyor: '', startAt: iso(s), endAt: iso(e), preOpsHours: 2.5, postOpsHours: 3.5, pumpHours: 5, estimatedHours: 11, endOverridden: false, updatedAt: NOW }, extra || {});
const deal = (id, supplier, qty, date, extra) => Object.assign({ id, supplier, terminal: 'VOPAK TERMINAL', grade: 'VLSFO', qty, date, ref: id.toUpperCase(), notes: '', status: 'open', createdAt: 1, updatedAt: 1 }, extra || {});
function seed(loadings, deals) {
  const s = U.seedPayload({});
  s.state.barges = [{ id: 1, name: 'FNSA 10', vrob: 3000, mrob: 300, vcap: 5000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 }, { id: 2, name: 'FNSA 11', vrob: 400, mrob: 400, vcap: 5000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 }];
  // ARAMCO: an older deal with 1,500 MT left (10,000 bought, 8,500 lifted) and a newer one of 20,000;
  // VITOL: one deal — never part of an ARAMCO split
  s.state.loadingDeals = deals || [deal('a1', 'ARAMCO', 10000, '2026-11-05'), deal('a2', 'Aramco ', 20000, '2026-12-02'), deal('v1', 'VITOL', 30000, '2026-11-20')];
  s.state.loadingRecords = [ld('l_old', 8500, -300, -290, { dealId: 'a1', completed: true, completedAt: Date.parse('2026-11-10T08:00:00Z'), blQty: 8500, blDate: '2026-11-10' })].concat(loadings || []);
  return s;
}
const stats = () => { const o = {}; _loadingDeals.filter(d => !d.deletedAt).forEach(d => { const s = _dealStats(d); o[d.id] = [s.lifted, s.committed, s.remaining, s.available]; }); return o; };

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid) => { const a = await U.open(browser, db, uid); await U.helpers(a); await a.page.evaluate(() => { window.__toasts = []; window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); window.confirm = () => true; }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const errs = [].concat(...apps.map(a => U.realErrors(a)));
    check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  const fillForm = `(qty) => {
    showPage('loading');
    document.getElementById('ld-terminal').value = 'VOPAK TERMINAL';
    document.getElementById('ld-grade').value = 'VLSFO';
    const q = document.getElementById('ld-qty'); q.value = String(qty); q.dispatchEvent(new Event('input'));
    document.getElementById('ld-start-date').value = _localDateInputStr(new Date(Date.now() + 5 * 864e5));
    const s2 = document.getElementById('ld-deal2');
    return { deal: document.getElementById('ld-deal').value, shown: !document.getElementById('ld-split').hidden, deal2: s2.value, first: document.getElementById('ld-deal-first').value,
      opts: [...s2.options].map(o => o.value), msg: document.getElementById('ld-split-msg').textContent, firstShown: document.getElementById('ld-deal-first-wrap').style.display !== 'none' };
  }`;

  await scenario('D1 the Loading form splits a loading over two deals', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db, 'user-operator');
    const f = await A.page.evaluate('(' + fillForm + ')(4000)');
    check('D1 4,000 MT: the older ARAMCO deal (1,500 left) is finished first and the rest comes from the newer ARAMCO deal', f.deal === 'a1' && f.shown && f.deal2 === 'a2' && f.first === '1500' && f.firstShown, f);
    check('D1 only the same supplier\'s other deal is offered (not VITOL), and the split is said in words', JSON.stringify(f.opts) === JSON.stringify(['', 'a2']) && /1,500 MT from ARAMCO · A1 \+ 2,500 MT from Aramco · A2\./.test(f.msg), f);
    const saved = await A.page.evaluate(async (stats) => {
      submitLoadingForm(); await _waitForSaveIdle();
      const r = _loadingRecords.find(x => !x.completed);
      return { dealId: r.dealId, deal2: r.deal2, qty: r.qty, st: eval('(' + stats + ')')(), line: document.querySelector('#loading-list .ld-deal-line').textContent };
    }, stats.toString());
    check('D1 saved with both deals; each counts its share as scheduled (a1: 1,500 → 0 free; a2: 2,500 → 17,500 free)', saved.dealId === 'a1' && saved.deal2 && saved.deal2.id === 'a2' && saved.deal2.first === 1500 && JSON.stringify(saved.st.a1) === JSON.stringify([8500, 1500, 1500, 0]) && JSON.stringify(saved.st.a2) === JSON.stringify([0, 2500, 20000, 17500]) && JSON.stringify(saved.st.v1) === JSON.stringify([0, 0, 30000, 30000]), saved);
    check('D1 the loading list names both deals with their share', /Deal: ARAMCO · A1 1,500 MT \+ Aramco · A2 2,500 MT/.test(saved.line), saved.line);
    const cloud = U.row(db).payload.state.loadingRecords.find(r => !r.completed);
    check('D1 the split reaches the cloud', cloud && cloud.dealId === 'a1' && cloud.deal2 && cloud.deal2.id === 'a2' && cloud.deal2.first === 1500, cloud);
    // a loading that fits the older deal is not split; one that fits no ARAMCO leftover goes whole to a deal with room
    const small = await A.page.evaluate('(' + fillForm + ')(1000)');
    check('D1 a loading that a deal can take whole is not split', small.deal2 === '' && !small.firstShown, small);
    const cards = await A.page.evaluate(() => { showPage('deals'); const rows = id => [...document.querySelectorAll('.deal-card[data-deal-id="' + id + '"] .deal-tbl tbody tr')].map(tr => [...tr.children].map(td => td.textContent.replace(/\s+/g, ' ').trim())); return { a1: rows('a1'), a2: rows('a2'), tip: (document.querySelector('.deal-card[data-deal-id="a1"] .deal-split') || {}).title }; });
    check('D1 each deal card lists the loading with its own share and a SPLIT tag', cards.a1.length === 2 && cards.a1[1][3] === '1,500' && /SPLIT/.test(cards.a1[1][6]) && cards.a2.length === 1 && cards.a2[0][3] === '2,500' && /SPLIT/.test(cards.a2[0][6]) && /2,500 MT from Aramco · A2/.test(cards.tip), cards);
  });

  await scenario('D2 by hand, edit, and the BL fills the first deal first', async (openT) => {
    const db = H.createDb({ workspace: seed([ld('l_s', 4000, -30, -20, { dealId: 'a1', deal2: { id: 'a2', first: 1500 } })]), realtime: false });
    const A = await openT(db, 'user-operator');
    const ed = await A.page.evaluate(() => { showPage('loading'); editLoadingRecord('l_s'); return { deal: document.getElementById('ld-deal').value, deal2: document.getElementById('ld-deal2').value, first: document.getElementById('ld-deal-first').value, shown: !document.getElementById('ld-split').hidden }; });
    check('D2 editing a split loading opens with its two deals and the first deal\'s share', ed.deal === 'a1' && ed.deal2 === 'a2' && ed.first === '1500' && ed.shown, ed);
    const bad = await A.page.evaluate(() => { const f = document.getElementById('ld-deal-first'); f.value = '5000'; f.dispatchEvent(new Event('input')); const msg = document.getElementById('ld-split-msg').textContent; submitLoadingForm(); return { msg, alerts: window.__alerts.slice(), first: _loadingRecords.find(r => r.id === 'l_s').deal2.first }; });
    check('D2 a share bigger than the loading is refused with a message', /Enter how much/.test(bad.msg) && bad.alerts.some(a => /comes from the first deal/.test(a)) && bad.first === 1500, bad);
    const hand = await A.page.evaluate(async (stats) => { const f = document.getElementById('ld-deal-first'); f.value = '1000'; f.dispatchEvent(new Event('input')); submitLoadingForm(); await _waitForSaveIdle(); const r = _loadingRecords.find(x => x.id === 'l_s'); return { deal2: r.deal2, st: eval('(' + stats + ')')() }; }, stats.toString());
    check('D2 the share set by hand is saved (1,000 from a1, 3,000 from a2)', hand.deal2.first === 1000 && hand.st.a1[1] === 1000 && hand.st.a2[1] === 3000, hand);
    // back to no split by hand
    const none = await A.page.evaluate(async () => { editLoadingRecord('l_s'); const s = document.getElementById('ld-deal2'); s.value = ''; s.dispatchEvent(new Event('change')); submitLoadingForm(); await _waitForSaveIdle(); const r = _loadingRecords.find(x => x.id === 'l_s'); return { has: 'deal2' in r, dealId: r.dealId, reopen: (editLoadingRecord('l_s'), document.getElementById('ld-deal2').value) }; });
    check('D2 "No" removes the split, and an unsplit loading is not split again just by opening it', !none.has && none.dealId === 'a1' && none.reopen === '', none);
    const re = await A.page.evaluate(async () => { const s = document.getElementById('ld-deal2'); s.value = 'a2'; s.dispatchEvent(new Event('change')); const first = document.getElementById('ld-deal-first').value; submitLoadingForm(); await _waitForSaveIdle(); return { first, deal2: _loadingRecords.find(x => x.id === 'l_s').deal2 }; });
    check('D2 picking the second deal by hand proposes what the first deal has free (1,500)', re.first === '1500' && re.deal2 && re.deal2.first === 1500, re);
    // completion: BL 4,012 → a1 gets its 1,500, a2 the rest
    const m = await A.page.evaluate(() => { showPage('loading'); completeLoadingPrompt('l_s'); const q = document.getElementById('bl-qty'); const before = { shown: document.getElementById('bl-first-wrap').style.display !== 'none', first: document.getElementById('bl-first').value, label: document.getElementById('bl-first-label').textContent }; q.value = '4012'; q.dispatchEvent(new Event('input')); return { before, first: document.getElementById('bl-first').value, prev: document.getElementById('bl-deal').textContent.replace(/\s+/g, ' ') }; });
    check('D2 Mark Completed shows the first deal\'s share, kept at what it has left when the BL figure changes', m.before.shown && m.before.first === '1500' && /ARAMCO · A1/.test(m.before.label) && m.first === '1500', m);
    check('D2 the preview shows both deals: a1 1,500 → 0, a2 20,000 → 17,488', /ARAMCO · A1 gives 1,500 MT — left to lift 1,500 → 0 MT/.test(m.prev) && /Aramco · A2 gives 2,512 MT — left to lift 20,000 → 17,488 MT/.test(m.prev), m.prev);
    const done = await A.page.evaluate(async (stats) => { document.getElementById('bl-date').value = '2026-12-10'; blConfirm(); await _waitForSaveIdle(); const r = _loadingRecords.find(x => x.id === 'l_s'); return { completed: r.completed, blQty: r.blQty, deal2: r.deal2, st: eval('(' + stats + ')')(), toast: (window.__toasts || []).join(' | ') }; }, stats.toString());
    check('D2 completed: a1 lifted 10,000 (0 left), a2 lifted 2,512 (17,488 left)', done.completed && done.blQty === 4012 && done.deal2.first === 1500 && JSON.stringify(done.st.a1) === JSON.stringify([10000, 0, 0, 0]) && JSON.stringify(done.st.a2) === JSON.stringify([2512, 0, 17488, 17488]), done);
    // a short BL (1,200): everything fits the first deal's share
    const short = await A.page.evaluate(async (stats) => { editLoadingBl('l_s'); const first0 = document.getElementById('bl-first').value; const q = document.getElementById('bl-qty'); q.value = '1200'; q.dispatchEvent(new Event('input')); const f = document.getElementById('bl-first'); f.value = '1200'; f.dispatchEvent(new Event('input')); blConfirm(); await _waitForSaveIdle(); return { first0, st: eval('(' + stats + ')')() }; }, stats.toString());
    check('D2 the BL button opens the saved share; a corrected BL is shared again (1,200 all from a1)', short.first0 === '1500' && short.st.a1[0] === 9700 && short.st.a2[0] === 0, short);
  });

  await scenario('D3 removing or unlinking one deal of a split', async (openT) => {
    const mk = () => seed([ld('l_s', 4000, 30, 40, { dealId: 'a1', deal2: { id: 'a2', first: 1500 } })]);
    let db = H.createDb({ workspace: mk(), realtime: false });
    let A = await openT(db, 'user-operator');
    const un = await A.page.evaluate(async (stats) => { showPage('deals'); dealUnlinkLoading('l_s', 'a2'); await _waitForSaveIdle(); const r = _loadingRecords.find(x => x.id === 'l_s'); return { dealId: r.dealId, has: 'deal2' in r, st: eval('(' + stats + ')')() }; }, stats.toString());
    check('D3 × on the second deal\'s card: the loading is whole on the first deal again (4,000 scheduled, 2,500 short)', un.dealId === 'a1' && !un.has && un.st.a1[1] === 4000 && un.st.a1[3] === -2500 && un.st.a2[1] === 0, un);
    db = H.createDb({ workspace: mk(), realtime: false });
    A = await openT(db, 'user-operator');
    const del = await A.page.evaluate(async (stats) => { showPage('deals'); dealDelete('a1'); await _waitForSaveIdle(); const r = _loadingRecords.find(x => x.id === 'l_s'); const old = _loadingRecords.find(x => x.id === 'l_old'); return { dealId: r.dealId, has: 'deal2' in r, oldDeal: old.dealId || '', st: eval('(' + stats + ')')() }; }, stats.toString());
    check('D3 removing the first deal: the split loading lifts whole from the second (4,000 scheduled); a loading only on the removed deal is unlinked', del.dealId === 'a2' && !del.has && del.oldDeal === '' && del.st.a2[1] === 4000 && !del.st.a1, del);
    // an older app version (no deal2 knowledge) still sees the loading on its first deal: dealId is kept
    const cloud = U.row(db).payload.state.loadingRecords.find(r => r.id === 'l_s');
    check('D3 the change reaches the cloud', cloud.dealId === 'a2' && !cloud.deal2, cloud);
  });

  await scenario('D4 supplier totals and the deal done month', async (openT) => {
    const db = H.createDb({ workspace: seed([ld('l_s', 4000, 30, 40, { dealId: 'a1', deal2: { id: 'a2', first: 1500 } }), ld('l_m', 300, 50, 60, { grade: 'LSMGO', dealId: 'm1' })],
      [deal('a1', 'ARAMCO', 10000, '2026-11-05'), deal('a2', 'Aramco ', 20000, '2026-12-02'), deal('v1', 'VITOL', 30000, '2026-11-20'), deal('m1', 'ARAMCO', 2000, '2026-12-03', { grade: 'LSMGO' }), deal('c1', 'ARAMCO', 5000, '2026-10-01', { status: 'closed', closedAt: 5 })]), realtime: false });
    const A = await openT(db, 'user-operator');
    const t = await A.page.evaluate(() => { showPage('deals'); const el = document.getElementById('deal-sup'); return { first: document.getElementById('deal-list').firstElementChild.id, head: [...el.querySelectorAll('thead th')].map(x => x.textContent), rows: [...el.querySelectorAll('tbody tr')].map(tr => [...tr.children].map(td => td.textContent.replace(/\s+/g, ' ').trim())), pills: [...document.querySelectorAll('.deal-card .deal-month')].map(p => p.textContent) }; });
    check('D4 Supplier totals sit above the deal cards with bought / lifted / left to lift / scheduled / free to plan', t.first === 'deal-sup' && /Left to lift MT/.test(t.head.join('|')) && /Deal done month/.test(t.head.join('|')), t);
    check('D4 ARAMCO VLSFO: its two open deals added up (30,000 bought, 8,500 lifted, 21,500 left, 4,000 scheduled, 17,500 free) — the closed deal and the other grade are not in it', JSON.stringify(t.rows[1]) === JSON.stringify(['ARAMCO', 'VLSFO', '2', 'Nov 2026, Dec 2026', '30,000', '8,500', '21,500', '4,000', '17,500']), t.rows);
    check('D4 one line per supplier and grade: ARAMCO LSMGO, ARAMCO VLSFO, VITOL VLSFO', t.rows.length === 3 && JSON.stringify(t.rows[0].slice(0, 5)) === JSON.stringify(['ARAMCO', 'LSMGO', '1', 'Dec 2026', '2,000']) && t.rows[2][0] === 'VITOL' && t.rows[2][6] === '30,000', t.rows);
    check('D4 every deal card shows its deal done month', t.pills.includes('NOV 2026') && t.pills.includes('DEC 2026') && t.pills.includes('OCT 2026'), t.pills);
    // the form: the month follows the date until set by hand; saved, shown, synced
    const f = await A.page.evaluate(async () => {
      dealToggleForm(true);
      const dt = document.getElementById('dl-date'), mo = document.getElementById('dl-month');
      dt.value = '2026-12-20'; dt.dispatchEvent(new Event('change')); const follow = mo.value;
      mo.value = '2027-01'; mo.dispatchEvent(new Event('change')); dt.value = '2026-12-22'; dt.dispatchEvent(new Event('change')); const kept = mo.value;
      document.getElementById('dl-supplier').value = 'BP'; document.getElementById('dl-qty').value = '8000'; document.getElementById('dl-ref').value = 'JAN-1';
      dealSubmit(); await _waitForSaveIdle();
      const d = _loadingDeals.find(x => x.supplier === 'BP');
      const card = document.querySelector('.deal-card[data-deal-id="' + d.id + '"]');
      dealEdit(d.id); const editMonth = document.getElementById('dl-month').value; dealCancelEdit();
      return { follow, kept, month: d.month, date: d.date, pill: card.querySelector('.deal-month').textContent, label: _dealLabel(d), editMonth, sup: [...document.querySelectorAll('#deal-sup tbody tr')].map(tr => tr.textContent.replace(/\s+/g, ' ')).find(x => /BP/.test(x)) };
    });
    check('D4 the deal done month follows the deal date, and stays as set by hand', f.follow === '2026-12' && f.kept === '2027-01' && f.month === '2027-01' && f.date === '2026-12-22', f);
    check('D4 it shows on the card, in the deal\'s name where the date does not say it, in the supplier totals, and opens again for edit', f.pill === 'JAN 2027' && /Jan 2027$/.test(f.label) && /Jan 2027/.test(f.sup) && f.editMonth === '2027-01', f);
    const cloud = U.row(db).payload.state.loadingDeals.find(d => d.supplier === 'BP');
    check('D4 the month reaches the cloud; an older deal without one uses its deal date\'s month', cloud && cloud.month === '2027-01' && await A.page.evaluate(() => _dealMonth(_dealById('a1')) === '2026-11' && _dealMonth({ date: '' }) === ''), cloud);
    const bad = await A.page.evaluate(() => { dealToggleForm(true); const mo = document.getElementById('dl-month'); mo.type = 'text'; mo.value = 'Dec'; document.getElementById('dl-supplier').value = 'X'; document.getElementById('dl-qty').value = '1'; const n = _loadingDeals.length; dealSubmit(); mo.type = 'month'; return { alerts: window.__alerts.slice(), same: _loadingDeals.length === n }; });
    check('D4 a month that is not YYYY-MM is refused with a message', bad.same && bad.alerts.some(a => /deal done month as YYYY-MM/.test(a)), bad);
  });

  await scenario('D5 reports', async (openT) => {
    const db = H.createDb({ workspace: seed([
      ld('l_s', 4000, -60, -50, { dealId: 'a1', deal2: { id: 'a2', first: 1500 }, completed: true, completedAt: Date.parse('2026-12-10T08:00:00Z'), blQty: 4012, blDate: '2026-12-10' }),
      ld('l_n', 3000, 40, 50, { dealId: 'a2' }),
      ld('l_p', 2000, -90, -80, { dealId: 'v1', completed: true, completedAt: Date.parse('2026-12-11T08:00:00Z') })]), realtime: false });
    const A = await openT(db, 'user-operator');
    const grab = `async (fn, sheet) => {
      let got = null, name = '';
      const orig = _flowSaveOrShareBlob; _flowSaveOrShareBlob = async (b, n) => { got = b; name = n; };
      try { await fn(); } finally { _flowSaveOrShareBlob = orig; }
      if (/\\.pdf$/.test(name)) { const buf = new Uint8Array(await got.arrayBuffer()); let txt = ''; for (let i = 0; i < buf.length; i++) txt += String.fromCharCode(buf[i]); return { name, txt }; }
      const wb = new (await _loadExcelJS()).Workbook(); await wb.xlsx.load(await got.arrayBuffer());
      const ws = wb.getWorksheet(sheet); const rows = [], fills = {};
      ws.eachRow(r => { rows.push(r.values.slice(1).map(v => v == null ? '' : String(v))); r.eachCell(c => { const a = c.fill && c.fill.fgColor && c.fill.fgColor.argb; if (a) fills[a] = 1; }); });
      return { name, rows, fills: Object.keys(fills), grid: (ws.views[0] || {}).showGridLines };
    }`;
    const x1 = await A.page.evaluate('(' + grab + ')(() => dealExportLiftingExcel("a1", null), "Lifting report")');
    const flat1 = x1.rows.map(r => r.join(' | ')).join('\n');
    check('D5 lifting report (first deal): its share of the split lifting (1,500, left 0) with the rest named under Remarks', /2 \| 10 Dec 2026 \| FNSA 11 \| VOPAK TERMINAL \| 1500 \| 1500 \| 0 \| Split loading — 2,512 MT from Aramco · A2/.test(flat1) && /Total lifted \|  \| 10000 \| 0/.test(flat1), flat1.slice(0, 2200));
    check('D5 lifting report: the deal done month is in the deal details; plain captions, no bracketed remarks', /Deal done month \| Deal done month \| November 2026/.test(flat1) && /^Liftings( \| Liftings)*$/m.test(flat1) && /^Scheduled loadings( \| Scheduled loadings)*$/m.test(flat1) && !/BL-date order|not yet completed|per BL/.test(flat1), flat1.slice(0, 1200));
    check('D5 lifting report: coloured (title band, green liftings, amber scheduled) and no grid lines', ['FF0B2545', 'FF147A58', 'FFB8790F'].every(c => x1.fills.includes(c)) && x1.fills.length >= 6 && x1.grid === false, x1.fills);
    const x2 = await A.page.evaluate('(' + grab + ')(() => dealExportLiftingExcel("a2", null), "Lifting report")');
    const flat2 = x2.rows.map(r => r.join(' | ')).join('\n');
    check('D5 lifting report (second deal): the other share (2,512, left 17,488) and its scheduled loading', /1 \| 10 Dec 2026 \| FNSA 11 \| VOPAK TERMINAL \| 2500 \| 2512 \| 17488 \| Split loading — 1,500 MT from ARAMCO · A1/.test(flat2) && /\| FNSA 11 \| VOPAK TERMINAL \| 3000/.test(flat2), flat2.slice(0, 2200));
    const x3 = await A.page.evaluate('(' + grab + ')(() => dealExportLiftingExcel("v1", null), "Lifting report")');
    const flat3 = x3.rows.map(r => r.join(' | ')).join('\n');
    check('D5 a deal without a split has no Remarks column; a lifting without BL figures is marked with the short note', !/Remarks/.test(flat3) && /\* Provisional: BL date or BL quantity not yet entered\./.test(flat3) && !/No BL date \/ BL quantity entered/.test(flat3), flat3.slice(0, 1500));
    const p1 = await A.page.evaluate('(' + grab + ')(() => dealExportLiftingPdf("a1", null))');
    check('D5 lifting PDF: text PDF with the plain captions, the month and the split remark; no bracketed remarks', /^%PDF-/.test(p1.txt) && /\(Liftings\)/.test(p1.txt) && /\(Scheduled loadings\)/.test(p1.txt) && /November 2026/.test(p1.txt) && /Split loading/.test(p1.txt) && /Remarks/.test(p1.txt) && !/BL-date order|not yet completed/.test(p1.txt) && !/\/Subtype \/Image/.test(p1.txt), p1.txt.length);
    check('D5 lifting PDF is coloured: navy band, green and amber sections', /0\.043 0\.145 0\.271 rg/.test(p1.txt) && /0\.078 0\.478 0\.345 rg/.test(p1.txt) && /0\.722 0\.475 0\.059 rg/.test(p1.txt), (p1.txt.match(/[\d.]+ [\d.]+ [\d.]+ rg/g) || []).slice(0, 12));
    const m1 = await A.page.evaluate('(' + grab + ')(() => { showPage("deals"); document.getElementById("ld-rep-month").value = "2026-12"; return loadingMonthReportExcel(null); }, "Loading report")');
    const flatM = m1.rows.map(r => r.join(' | ')).join('\n');
    check('D5 monthly report: the split lifting once at its full BL quantity, with both deal references and months', /1 \| 10 Dec 2026 \| ARAMCO \| A1 \+ A2 \| Nov 2026 \+ Dec 2026 \| VOPAK TERMINAL \| FNSA 11 \| VLSFO \| 4000 \| 4012/.test(flatM) && /2 \| 11 Dec 2026 \* \| VITOL \| V1 \| Nov 2026 \|/.test(flatM), flatM.slice(0, 2600));
    check('D5 monthly report: plain captions (By BL date, Scheduled loadings — December 2026), coloured, short note', /^By BL date/m.test(flatM) && /^Scheduled loadings — December 2026/m.test(flatM) && !/not yet completed|at the BL quantity|\(BL date\)/.test(flatM) && /\* Provisional: BL date or BL quantity not yet entered\./.test(flatM) && ['FF0B2545', 'FF0E7A9B', 'FF5B4FBF', 'FF147A58', 'FFB8790F'].every(c => m1.fills.includes(c)), { fills: m1.fills, tail: flatM.slice(-600) });
    const pm = await A.page.evaluate('(' + grab + ')(() => loadingMonthReportPdf(null))');
    check('D5 monthly PDF: plain captions, deal month column, coloured, no bracketed remarks', /\(By supplier\)/.test(pm.txt) && /\(By BL date\)/.test(pm.txt) && /Scheduled loadings/.test(pm.txt) && /Deal month/.test(pm.txt) && !/not yet completed|at the BL quantity/.test(pm.txt) && /0\.357 0\.31 0\.749 rg/.test(pm.txt) && /0\.043 0\.145 0\.271 rg/.test(pm.txt), (pm.txt.match(/[\d.]+ [\d.]+ [\d.]+ rg/g) || []).slice(0, 14));
  });

  await scenario('D6 Inventory and sync', async (openT) => {
    const db = H.createDb({ workspace: seed([ld('l_s', 4000, 30, 40, { dealId: 'a1', deal2: { id: 'a2', first: 1500 } })]), realtime: false });
    const A = await openT(db, 'user-operator');
    const B = await openT(db, 'user-operator2');
    const inv = await A.page.evaluate(() => { const d = _invData(); return d.deals.map(x => [x.id, x.left, x.scheduled]); });
    check('D6 Inventory counts each deal\'s own share (a1: 1,500 left / 1,500 scheduled; a2: 20,000 / 2,500)', JSON.stringify(inv.find(x => x[0] === 'a1')) === JSON.stringify(['a1', 1500, 1500]) && JSON.stringify(inv.find(x => x[0] === 'a2')) === JSON.stringify(['a2', 20000, 2500]), inv);
    await A.page.evaluate(async () => { showPage('loading'); completeLoadingPrompt('l_s'); document.getElementById('bl-date').value = '2026-12-12'; const q = document.getElementById('bl-qty'); q.value = '3990'; q.dispatchEvent(new Event('input')); blConfirm(); await _waitForSaveIdle(); });
    const b = await B.page.evaluate(async (stats) => { await _pollOnce(true); showPage('deals'); return { st: eval('(' + stats + ')')(), sup: [...document.querySelectorAll('#deal-sup tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim()))[0] }; }, stats.toString());
    check('D6 another device gets the split lifting: a1 lifted 10,000, a2 2,490; supplier total left 17,510', b.st.a1[0] === 10000 && b.st.a2[0] === 2490 && b.sup[6] === '17,510', b);
  });

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
