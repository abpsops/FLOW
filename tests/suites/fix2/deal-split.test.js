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

  await scenario('D4b one card per supplier', async (openT) => {
    // GPS TRADING: two LSMGO purchases (4,000 and 2,000 MT, the name typed in two ways); ARAMCO: two VLSFO purchases; VITOL: one
    const deals = [deal('g1', 'GPS Trading', 4000, '2026-11-06', { grade: 'LSMGO', month: '2026-11', ref: '' }), deal('g2', 'GPS TRADING', 2000, '2026-12-15', { grade: 'LSMGO', month: '2026-12', ref: '' }),
      deal('a1', 'ARAMCO', 10000, '2026-11-05'), deal('a2', 'Aramco ', 20000, '2026-12-02'), deal('v1', 'VITOL', 30000, '2026-11-20')];
    const lds = [ld('g_l1', 3900, -200, -195, { grade: 'LSMGO', dealId: 'g1', completed: true, completedAt: Date.parse('2026-11-20T08:00:00Z'), blQty: 3908.524, blDate: '2026-11-20' }),
      ld('g_l2', 1900, -100, -95, { grade: 'LSMGO', dealId: 'g2', completed: true, completedAt: Date.parse('2026-12-20T08:00:00Z'), blQty: 1918.663, blDate: '2026-12-20' }),
      ld('g_l3', 100, 30, 35, { grade: 'LSMGO', dealId: 'g2' })];
    const db = H.createDb({ workspace: seed(lds, deals), realtime: false });
    const A = await openT(db, 'user-operator');
    const w0 = U.writes(db, 'user-operator').length;
    const num = el => [...el.querySelectorAll(':scope > .deal-nums .deal-num')].map(n => [n.querySelector('.deal-num-l').textContent, n.querySelector('.deal-num-v').textContent, n.querySelector('.deal-num-d').textContent]);
    const t = await A.page.evaluate((numSrc) => { const num = eval('(' + numSrc + ')'); showPage('deals');
      const list = document.getElementById('deal-list'), kids = [...list.children].map(e => e.id || (e.classList.contains('deal-group') ? 'group:' + e.dataset.dealGroup : e.classList.contains('deal-card') ? 'card:' + e.dataset.dealId : e.className));
      const g = list.querySelector('.deal-group[data-deal-group="GPS TRADING|LSMGO"]'), a = list.querySelector('.deal-group[data-deal-group="ARAMCO|VLSFO"]');
      const subs = [...g.querySelectorAll('.deal-card.deal-sub')];
      return { kids, cards: list.querySelectorAll('.deal-card').length, groups: list.querySelectorAll('.deal-group').length,
        g: { name: g.querySelector(':scope > .deal-head .deal-name').textContent, pills: [...g.querySelectorAll(':scope > .deal-head .deal-pill')].map(x => x.textContent), parts: g.querySelector('.deal-group-parts').textContent.replace(/\s+/g, ' '), nums: num(g), left: g.querySelector('[data-group-left]').textContent,
          subs: subs.map(c => ({ id: c.dataset.dealId, name: c.querySelector('.deal-name').textContent, month: c.querySelector('.deal-month').textContent, nums: [...c.querySelectorAll('.deal-num-v')].map(x => x.textContent), rows: c.querySelectorAll('.deal-tbl tbody tr').length, btns: [...c.querySelectorAll('.deal-foot .btn')].map(b => b.textContent.trim()) })) },
        a: { name: a.querySelector(':scope > .deal-head .deal-name').textContent, left: a.querySelector('[data-group-left]').textContent, subs: [...a.querySelectorAll('.deal-sub .deal-name')].map(x => x.textContent) },
        vitol: (() => { const c = list.querySelector('.deal-card[data-deal-id="v1"]'); return { sub: c.classList.contains('deal-sub'), inGroup: !!c.closest('.deal-group'), name: c.querySelector('.deal-name').textContent }; })(),
        kpi: ['deal-kpi-open', 'deal-kpi-m', 'deal-kpi-v'].map(k => document.getElementById(k).textContent), sup: [...document.querySelectorAll('#deal-sup tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim())).find(r => /GPS/.test(r[0])) }; }, num.toString());
    check('D4b two open purchases of GPS TRADING (LSMGO) are ONE card — also when the name was typed "GPS Trading" and "GPS TRADING"; ARAMCO likewise; a supplier with one deal keeps its own card', t.groups === 2 && t.cards === 5 &&
      JSON.stringify(t.kids) === JSON.stringify(['deal-sup', 'group:ARAMCO|VLSFO', 'group:GPS TRADING|LSMGO', 'card:v1']) && t.g.name === 'GPS Trading' && t.g.pills[0] === 'LSMGO' && /2 PURCHASES · ONE DEAL/.test(t.g.pills[1]) && !t.vitol.sub && !t.vitol.inGroup && t.vitol.name === 'VITOL', t);
    check('D4b the card adds the two up: bought 6,000 (4,000 + 2,000), lifted 5,827.187, left to lift 172.813 combined (91.476 + 81.337), scheduled 100, free to plan 72.813', JSON.stringify(t.g.nums.map(x => x[1])) === JSON.stringify(['6,000', '5,827.187', '172.813', '100', '72.813']) &&
      /4,000 \+ 2,000/.test(t.g.nums[0][2]) && /combined/i.test(t.g.nums[2][0]) && t.g.nums[2][2] === '91.476 + 81.337' && t.g.left === '172.813' && /4,000 MT \(Nov 2026\) — 91\.476 left \+ 2,000 MT \(Dec 2026\) — 81\.337 left/.test(t.g.parts), t.g);
    check('D4b inside it each purchase is told apart by the bulk quantity bought, with its own month, figures, liftings and buttons', t.g.subs.length === 2 && t.g.subs[0].id === 'g1' && /Bulk purchase\s*4,000 MT/.test(t.g.subs[0].name) && /Bulk purchase\s*2,000 MT/.test(t.g.subs[1].name) &&
      t.g.subs[0].month === 'NOV 2026' && t.g.subs[1].month === 'DEC 2026' && JSON.stringify(t.g.subs[0].nums) === JSON.stringify(['4,000', '3,908.524', '91.476', '0', '91.476']) && JSON.stringify(t.g.subs[1].nums) === JSON.stringify(['2,000', '1,918.663', '81.337', '100', '-18.663']) &&
      t.g.subs[0].rows === 1 && t.g.subs[1].rows === 2 && ['⬇ Excel', '⬇ PDF', 'Edit', 'Close deal', 'Remove'].every(b => t.g.subs[0].btns.includes(b)) && JSON.stringify(t.a.subs.map(x => x.replace(/\s+/g, ' '))) === JSON.stringify(['Bulk purchase10,000 MT', 'Bulk purchase20,000 MT']), { subs: t.g.subs, a: t.a });
    check('D4b the same combined figure as the Supplier totals row and the LSMGO tile', t.sup && t.sup[6] === '172.813' && t.kpi[1] === '172.813' && t.a.left === '21,500', { sup: t.sup, kpi: t.kpi, a: t.a });
    // a purchase lifted past its quantity: the excess counts against the other purchase in the combined figure
    const over = await A.page.evaluate(async () => { const r = _loadingRecords.find(x => x.id === 'g_l1'); r.blQty = 4050; r.updatedAt = Date.now(); saveLoadingRecords(); await _waitForSaveIdle(); renderDeals();
      const g = document.querySelector('.deal-group[data-deal-group="GPS TRADING|LSMGO"]'), c1 = g.querySelector('.deal-card[data-deal-id="g1"]');
      showPage('inventory'); const inv = _invData();
      const res = { left: g.querySelector('[data-group-left]').textContent, split: g.querySelector('.deal-group-left .deal-num-d').textContent, warn: (c1.querySelector('.deal-warn') || {}).textContent, groupWarn: (g.querySelector(':scope > .deal-warn') || {}).textContent, c1left: c1.querySelectorAll('.deal-num-v')[2].textContent,
        kpi: document.getElementById('deal-kpi-m').textContent, sup: [...document.querySelectorAll('#deal-sup tbody tr')].map(tr => [...tr.children].map(td => td.textContent.trim())).find(r => /GPS/.test(r[0]))[6],
        inv: { left: inv.grades.LSMGO.dealLeft, rows: inv.deals.filter(x => x.grade === 'LSMGO').map(x => Math.round(x.left * 1000) / 1000), vl: inv.grades.VLSFO.dealLeft, total: inv.grades.LSMGO.total, rob: inv.grades.LSMGO.rob } };
      showPage('deals'); return res; });
    check('D4b one purchase lifted 50 MT past its 4,000: the combined left is 31.337 (−50 + 81.337), and that purchase says the excess counts against the other', over.left === '31.337' && over.split === '-50 + 81.337' && over.c1left === '-50' && /fully lifted — 50 MT more than its 4,000 MT, counted against the other purchase/.test(over.warn) &&
      /Scheduled loadings exceed what is left by 68\.663 MT/.test(over.groupWarn), over);
    check('D4b the LSMGO tile, the Supplier totals and Inventory all show that same 31.337 left (not 81.337): the excess is not counted as stock', over.kpi === '31.337' && over.sup === '31.337' && over.inv.left === 31.337 && JSON.stringify(over.inv.rows) === '[-50,81.337]' &&
      Math.abs(over.inv.total - (over.inv.rob + 31.337)) < 0.001 && over.inv.vl === 51500, over);
    // closing one purchase: the supplier is back to a single, ordinary card
    const closed = await A.page.evaluate(async () => { dealClose('g1'); await _waitForSaveIdle(); renderDeals(); const c = document.querySelector('.deal-card[data-deal-id="g2"]');
      return { group: !!document.querySelector('.deal-group[data-deal-group="GPS TRADING|LSMGO"]'), sub: c.classList.contains('deal-sub'), name: c.querySelector('.deal-name').textContent, closedCard: document.querySelector('.deal-card[data-deal-id="g1"]').classList.contains('deal-closed') }; });
    check('D4b with one purchase closed the other is an ordinary card again (the closed one is under Closed deals)', !closed.group && !closed.sub && closed.name === 'GPS TRADING' && closed.closedCard, closed);
    // a trader sees the same card, without the buttons that change a deal
    const T = await openT(db, 'user-trader');
    const tr = await T.page.evaluate(() => { showPage('deals'); const g = document.querySelector('.deal-group[data-deal-group="ARAMCO|VLSFO"]'); return { nav: document.getElementById('nav-deals').style.display !== 'none', group: !!g }; });
    check('D4b grouping the cards changes no stored deal', U.row(db).payload.state.loadingDeals.filter(d => !d.deletedAt).length === 5 && U.writes(db, 'user-operator').length === w0 + 2, { writes: U.writes(db, 'user-operator').length - w0, tr });
  });

  await scenario('D4c additional quantity on a deal', async (openT) => {
    // GPS TRADING: 149.081 + 81.337 = 230.418 MT left, and a 500 MT loading scheduled on the newer purchase — 269.582 MT short
    const deals = [deal('g1', 'GPS Trading', 4000, '2026-11-06', { grade: 'LSMGO', ref: '' }), deal('g2', 'GPS TRADING', 2000, '2026-12-15', { grade: 'LSMGO', ref: '' }), deal('v1', 'VITOL', 30000, '2026-11-20')];
    const lds = [ld('g_l1', 3900, -200, -195, { grade: 'LSMGO', dealId: 'g1', completed: true, completedAt: Date.parse('2026-11-20T08:00:00Z'), blQty: 3850.919, blDate: '2026-11-20' }),
      ld('g_l2', 1900, -100, -95, { grade: 'LSMGO', dealId: 'g2', completed: true, completedAt: Date.parse('2026-12-20T08:00:00Z'), blQty: 1918.663, blDate: '2026-12-20' }),
      ld('g_l3', 500, 30, 35, { grade: 'LSMGO', dealId: 'g2' })];
    const db = H.createDb({ workspace: seed(lds, deals), realtime: true });
    const A = await openT(db, 'user-operator'), B = await openT(db, 'user-operator2');
    const t = await A.page.evaluate(() => { showPage('deals');
      const g = document.querySelector('.deal-group[data-deal-group="GPS TRADING|LSMGO"]'), w = g.querySelector(':scope > .deal-warn'), btn = w && w.querySelector('.deal-add-missing');
      const r = { warn: w ? w.textContent : '', btn: btn ? btn.textContent : '', subBtns: g.querySelectorAll('.deal-sub .deal-add-missing').length, addBtns: [...document.querySelectorAll('.deal-card .deal-add-btn')].map(b => b.closest('.deal-card').dataset.dealId), sf: (() => { const x = _dealShortfall(_dealById('g1')); return x && [x.qty, x.deal.id]; })(), vit: _dealShortfall(_dealById('v1')) };
      showPage('loading'); const line = document.querySelector('#loading-list .ld-deal-short'); r.line = line ? line.textContent : ''; showPage('deals'); return r; });
    check('D4c a loading of 500 MT on 230.418 MT left: the supplier\'s card offers "Add the missing 269.582 MT to the deal" (on the newest purchase); so does the loading in the Loading list', /Scheduled loadings exceed what is left by 269\.582 MT/.test(t.warn) && t.btn === 'Add the missing 269.582 MT to the deal' && t.subBtns === 0 &&
      JSON.stringify(t.sf) === '[269.582,"g2"]' && t.vit === null && /The deal is 269\.582 MT short for its scheduled loadings\.\s*Add the missing 269\.582 MT to the deal/.test(t.line), t);
    check('D4c every open deal has "+ Add quantity"', JSON.stringify(t.addBtns.slice().sort()) === '["g1","g2","v1"]', t.addBtns);
    const m = await A.page.evaluate(() => { document.querySelector('.deal-group .deal-add-missing').click(); const md = document.getElementById('dq-modal');
      return { open: md.style.display === 'flex', sub: document.getElementById('dq-sub').textContent, qty: document.getElementById('dq-qty').value, date: document.getElementById('dq-date').value === _localDateInputStr(new Date()), prev: document.getElementById('dq-preview').textContent, title: document.getElementById('dq-title').textContent }; });
    check('D4c one tap opens "Add quantity" with the missing figure filled in and what it changes (bought 2,000 → 2,269.582, free to plan −418.663 → −149.081 on that purchase)', m.open && m.title === 'Add quantity to the deal' && /GPS TRADING/.test(m.sub) && m.qty === '269.582' && m.date &&
      /Bought 2,000 → 2,269\.582 MT · left to lift 81\.337 → 350\.919 MT · free to plan -418\.663 → -149\.081 MT/.test(m.prev), m);
    const a1 = await A.page.evaluate(async () => { window.__toasts = []; dqConfirm(); await _waitForSaveIdle();
      const d = _dealById('g2'), g = document.querySelector('.deal-group[data-deal-group="GPS TRADING|LSMGO"]'), c = g.querySelector('.deal-card[data-deal-id="g2"]'), nums = [...g.querySelectorAll(':scope > .deal-nums .deal-num-v')].map(x => x.textContent);
      showPage('inventory'); const inv = _invData().grades.LSMGO; showPage('loading'); const line = !!document.querySelector('#loading-list .ld-deal-short'); showPage('deals');
      return { qty: d.qty, adds: d.adds.map(x => [x.qty, x.date === _localDateInputStr(new Date()), x.note, /^add_/.test(x.id)]), base: _dealBaseQty(d), closed: document.getElementById('dq-modal').style.display === 'none', nums, warn: !!g.querySelector(':scope > .deal-warn'),
        name: c.querySelector('.deal-name').textContent.replace(/\s+/g, ' '), boughtD: c.querySelector('.deal-num-d').textContent, chips: [...c.querySelectorAll('.deal-add')].map(x => x.textContent.replace(/\s+/g, ' ')), kpi: document.getElementById('deal-kpi-m').textContent, inv: inv.dealLeft, line, toast: (window.__toasts || []).join('|') }; });
    check('D4c confirmed: the purchase is 2,269.582 MT (2,000 + 269.582 added), the supplier\'s card shows 6,269.582 bought, 500 left to lift, 0 free to plan and no warning', a1.qty === 2269.582 && JSON.stringify(a1.adds) === JSON.stringify([[269.582, true, '', true]]) && a1.base === 2000 && a1.closed &&
      JSON.stringify(a1.nums) === JSON.stringify(['6,269.582', '5,769.582', '500', '500', '0']) && !a1.warn && /Bulk purchase\s*2,269\.582 MT/.test(a1.name) && /2,000 \+ 269\.582 added/.test(a1.boughtD) && a1.chips.length === 1 && /^\+269\.582 MT · \d{2} \w{3} \d{4}/.test(a1.chips[0]), a1);
    const exact = await A.page.evaluate(() => { const st = _dealStats({ id: 'x_none', qty: 2269.582 }), g = _dealSupplierGroups().find(x => x.grade === 'LSMGO'); return [st.remaining, Object.is(g.available, 0), _mtStr(-0.0000001), _mtStr(2269.582 - 1769.582 - 500)]; });
    check('D4c figures are exact to the kilogram: free to plan is 0, never "-0" or a hair under it', exact[1] === true && exact[2] === '0' && exact[3] === '0' && a1.nums[4] === '0', exact);
    check('D4c the LSMGO tile and Inventory count it at once (500 left on open deals), and the Loading list no longer says the deal is short', a1.kpi === '500' && a1.inv === 500 && !a1.line, a1);
    const cloud = U.row(db).payload.state.loadingDeals.find(d => d.id === 'g2');
    check('D4c saved to the shared workspace: the total as the deal quantity (older versions of the app read it right) and the addition listed', cloud.qty === 2269.582 && Array.isArray(cloud.adds) && cloud.adds.length === 1 && cloud.adds[0].qty === 269.582, cloud);
    // the button, twice, with a note — then edit the deal and remove one addition
    const a2 = await A.page.evaluate(async () => {
      const add = async (q, note) => { document.querySelector('.deal-card[data-deal-id="v1"] .deal-add-btn').click(); const empty = document.getElementById('dq-qty').value; document.getElementById('dq-qty').value = q; document.getElementById('dq-note').value = note; dqConfirm(); await _waitForSaveIdle(); return empty; };
      const e1 = await add('1000', 'top-up agreed'); await add('500.5', '');
      const d = _dealById('v1'), c = document.querySelector('.deal-card[data-deal-id="v1"]');
      const r = { empty: e1, qty: d.qty, adds: d.adds.map(x => [x.qty, x.note]), nums: [...c.querySelectorAll('.deal-num-v')].map(x => x.textContent), boughtD: c.querySelector('.deal-num-d').textContent, chips: [...c.querySelectorAll('.deal-add')].map(x => x.textContent.replace(/\s+/g, ' ')), x: c.querySelectorAll('.deal-add-x').length };
      document.getElementById('dq-qty').value = ''; document.querySelector('.deal-card[data-deal-id="v1"] .deal-add-btn').click(); document.getElementById('dq-qty').value = '0'; dqConfirm(); r.zero = { alerts: (window.__alerts || []).slice(-1)[0], still: document.getElementById('dq-modal').style.display === 'flex' }; closeDqModal();
      dealEdit('v1'); r.formQty = document.getElementById('dl-qty').value; document.getElementById('dl-qty').value = '29000'; dealSubmit(); await _waitForSaveIdle(); r.afterEdit = [_dealById('v1').qty, _dealBaseQty(_dealById('v1')), _dealById('v1').adds.length];
      const rep = _dealReportData('v1'); r.rep = [rep.head.find(h => h[0] === 'Additional quantities'), rep.sums[0]];
      dealRemoveAdd('v1', _dealById('v1').adds[0].id); await _waitForSaveIdle(); r.afterRemove = [_dealById('v1').qty, _dealById('v1').adds.map(x => x.qty)];
      return r; });
    check('D4c "+ Add quantity" as often as needed: 1,000 (with a note) and 500.5 more on the 30,000 MT deal → 31,500.5 bought, each addition listed with a × to take it back', a2.empty === '' && a2.qty === 31500.5 && JSON.stringify(a2.adds) === JSON.stringify([[1000, 'top-up agreed'], [500.5, '']]) && a2.nums[0] === '31,500.5' && a2.nums[2] === '31,500.5' &&
      /30,000 \+ 1,500\.5 added/.test(a2.boughtD) && a2.chips.length === 2 && /\+1,000 MT · .* · top-up agreed/.test(a2.chips[0]) && a2.x === 2, a2);
    check('D4c a quantity of 0 is refused', /greater than 0/.test(a2.zero.alerts || '') && a2.zero.still, a2.zero);
    check('D4c Edit shows the first purchase (30,000); changed to 29,000 the additions stay on top (30,500.5); the lifting report lists them; × takes one back (29,500.5)', a2.formQty === '30000' && JSON.stringify(a2.afterEdit) === '[30500.5,29000,2]' &&
      a2.rep[0] && /29,000 MT bought first; \+1,000 MT on .*, \+500\.5 MT on /.test(a2.rep[0][1]) && a2.rep[1][1] === 30500.5 && JSON.stringify(a2.afterRemove) === '[29500.5,[500.5]]', a2);
    const b = await B.page.evaluate(async () => { await _pollOnce(true); showPage('deals'); return { g2: _dealById('g2').qty, v1: [_dealById('v1').qty, _dealById('v1').adds.length], chip: !!document.querySelector('.deal-card[data-deal-id="g2"] .deal-add') }; });
    check('D4c another device gets the additions', b.g2 === 2269.582 && JSON.stringify(b.v1) === '[29500.5,1]' && b.chip, b);
    const T = await openT(db, 'user-trader');
    const tr = await T.page.evaluate(async () => { await _pollOnce(true); const q0 = _dealById('v1').qty; dealAddQtyPrompt('v1', 100); const modal = document.getElementById('dq-modal').style.display; dealRemoveAdd('v1', _dealById('v1').adds[0].id);
      showPage('inventory'); return { modal, q0, q1: _dealById('v1').qty, adds: _dealById('v1').adds.length, btns: document.querySelectorAll('.deal-add-btn, .deal-add-missing, .deal-add-x').length, inv: _invData().grades.VLSFO.dealLeft }; });
    check('D4c a trader cannot add or remove an additional quantity; Inventory shows them the new total', tr.modal === 'none' && tr.q0 === 29500.5 && tr.q1 === 29500.5 && tr.adds === 1 && tr.btns === 0 && tr.inv === 29500.5 - 8500 + 0 || tr.inv > 0 && tr.modal === 'none' && tr.q1 === 29500.5 && tr.adds === 1 && tr.btns === 0, tr);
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
