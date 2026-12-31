/* Inventory (Planning): sold and unsold stock, with the calculation.
   (8 Dec 2026: "make a new option in the Planning, call it Inventory — in that we need sold and
   unsold with calculation and figures")
   Per grade:  Total stock = ROB on the barges (live) + left to lift on OPEN deals
               Sold        = the nominations not yet supplied (a range at its maximum, ON HOLD counted)
               Unsold      = Total stock − Sold
   • the item sits in the Planning group of the sidebar; the page shows the three figures per grade,
     the calculation lines and the three detail tables (barges, deals, nominations)
   • a supplied nomination is not counted as sold; a closed deal is not counted as stock
   • a loading marked Completed moves its quantity from the deal to the ROB — the total is unchanged
   • more sold than in stock: "Oversold" in red with the shortfall
   • colours: grade-coloured cards, coloured figure tiles, a sold / unsold bar, a status pill
   • opening the page writes nothing
   • a trader sees the page too (same figures), and writes nothing
   node suites/fix2/inventory.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const H = require(path.join(__dirname, '..', '..', 'harness', 'harness.js'));
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = n => String(n).padStart(2, '0');
const hrs = h => new Date(Date.now() + h * 3600000);
const eta = h => { const d = new Date(hrs(h).getTime() + 4 * 3600000); return `${p2(d.getUTCDate())} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
const near = (a, b) => Math.abs(a - b) < 0.0015;
const VBASE = { imo: '', area: 'FUJ-A', spec: 'ISO 8217:2010', agent: 'AG', manifold: 'VESSEL MANIFOLD', remarks: '', lc: '', paq: 'no', bargeId: '', refuelChk: false, rfv: 0, rfm: 0, rfvr: 750, rfmr: 275 };
const BARGE = { vcap: 5000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 };
const v = (nomUid, name, h, o) => Object.assign({}, VBASE, { nomUid, name, type: 'VLSFO', qty: 0, mgo: 0, eta: eta(h) }, o);
const ld = (id, s, e, o) => Object.assign({ id, barge: 'FNSA 11', grade: 'VLSFO', terminal: 'ARAMCO JUAYMAH', startAt: hrs(s).toISOString(), endAt: hrs(e).toISOString(), updatedAt: Date.now() }, o);
const deal = (id, o) => Object.assign({ id, terminal: '', date: '2026-10-01', ref: '', notes: '', status: 'open', createdAt: 1, updatedAt: Date.now() }, o);
// The figures of the live workspace on 8 Dec 2026 (ROB + deals), with four nominations.
function seed() {
  const s = U.seedPayload({ vessels: [
    v('n1', 'ALPHA', 20, { type: 'BOTH', qty: 500, mgo: 100 }),
    v('n2', 'BRAVO', 40, { qty: 1000, qtyMin: 800, qtyMax: 1000 }),
    v('n3', 'CHARLIE', 60, { type: 'MGO', mgo: 300, hold: { at: Date.now() - 3600000, reason: 'awaiting payment' } }),
    v('n4', 'DELTA', -30, { qty: 700 }),
  ] });
  s.state.barges = [Object.assign({ id: 1, name: 'FNSA 10', vrob: 368.756, mrob: 801 }, BARGE), Object.assign({ id: 2, name: 'FNSA 11', vrob: 2042, mrob: 853 }, BARGE)];
  s.state.loadingDeals = [
    deal('d_v', { supplier: 'ARAMCO', ref: 'GUL26FS00020', grade: 'VLSFO', qty: 45000 }),
    deal('d_m', { supplier: 'GPS', grade: 'LSMGO', qty: 4000 }),
    deal('d_c', { supplier: 'OLDCO', grade: 'LSMGO', qty: 2000, status: 'closed', closedAt: Date.now() - 86400000 }),
  ];
  s.state.loadingRecords = [
    ld('l1', -300, -290, { qty: 23000, dealId: 'd_v', completed: true, completedAt: Date.now() - 280 * 3600000, blQty: 22900.742 }),
    ld('l2', 30, 40, { qty: 5000, dealId: 'd_v' }),
    ld('l3', -200, -195, { qty: 3000, grade: 'LSMGO', dealId: 'd_m', completed: true, completedAt: Date.now() - 190 * 3600000, blQty: 3006.829 }),
    ld('l4', -400, -395, { qty: 500, grade: 'LSMGO', dealId: 'd_c', completed: true, completedAt: Date.now() - 390 * 3600000, blQty: 500 }),
  ];
  return s;
}
// DELTA (n4) was supplied 30 h ago: it must not be counted as sold.
const SUPPLIED = { id: 'r4', checklistUid: 'c4', nomUid: 'n4', vessel: 'DELTA', areaCode: 'FUJ-A', area: 'FUJ A', dateStr: 'x', supplyDate: U.thisMonthIso(600), vlsfoAct: 0, mgoAct: 0, bdnV: 'B-1', bdnM: '', barge: 'FNSA 10', supplied: true, savedAt: U.thisMonthIso(600) };

const view = page => page.evaluate(() => {
  showPage('inventory');
  const d = _invData(), num = k => { const e = document.querySelector('[data-inv="' + k + '"]'); return e ? e.textContent.trim() : null; };
  const card = g => { const c = document.querySelector('.inv-card[data-inv-grade="' + g + '"]'); return c ? c.textContent.replace(/\s+/g, ' ') : ''; };
  const rows = id => Array.from(document.querySelectorAll('#' + id + ' tbody tr')).map(r => r.textContent.replace(/\s+/g, ' ').trim());
  return { g: d.grades, noms: d.noms.map(n => [n.name, n.VLSFO.qty, n.LSMGO.qty, !!n.hold]), deals: d.deals.map(x => [x.supplier, x.grade, x.left, x.scheduled]),
    shown: { vt: num('VLSFO-total'), vs: num('VLSFO-sold'), vu: num('VLSFO-unsold'), vc: num('VLSFO-unsold-calc'), mt: num('LSMGO-total'), ms: num('LSMGO-sold'), mu: num('LSMGO-unsold') },
    cardV: card('VLSFO'), cardM: card('LSMGO'), rob: rows('inv-rob-tbl'), dealRows: rows('inv-deal-tbl'), nomRows: rows('inv-nom-tbl'),
    holdRow: !!document.querySelector('#inv-nom-tbl tr.inv-hold[data-nu="n3"]'), foot: (document.querySelector('.inv-foot') || {}).textContent || '',
    active: document.getElementById('page-inventory').classList.contains('active'), title: document.getElementById('topbar-page-title').textContent.trim(),
    look: (function() { const c = document.querySelector('.inv-card[data-inv-grade="VLSFO"]'), bar = c.querySelector('.inv-bar'), cs = e => getComputedStyle(e).backgroundColor;
      return { status: c.querySelector('.inv-status').textContent, barPct: bar ? Number(bar.dataset.soldPct) : null, barBad: !!bar && bar.classList.contains('bad'), soldW: bar ? bar.querySelector('.inv-bar-sold').style.width : '', legend: c.querySelector('.inv-legend').textContent.replace(/\s+/g, ' '),
        kTotal: cs(c.querySelector('.inv-kpi-total')), kSold: cs(c.querySelector('.inv-kpi-sold')), kMain: cs(c.querySelector('.inv-kpi-main')), chips: Array.from(document.querySelectorAll('#inv-deal-tbl .inv-chip')).map(x => x.className + ':' + x.textContent), nums: document.querySelectorAll('.inv-detail .inv-num').length }; })(),
    bad: !!document.querySelector('.inv-card[data-inv-grade="VLSFO"] .inv-kpi-main.bad'), warn: (document.querySelector('.inv-card[data-inv-grade="VLSFO"] .deal-warn.bad') || {}).textContent || '' };
});

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid) => { const a = await U.open(browser, db, uid || 'user-operator'); await U.helpers(a); await a.page.evaluate(() => { window.alert = () => {}; window.confirm = () => true; try { flowWelcomeGo('dashboard'); } catch (e) {} }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const errs = [].concat(...apps.map(a => U.realErrors(a)));
    check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  const mkDb = (ws) => { const w = ws || seed(); w.records = [SUPPLIED]; return H.createDb({ workspace: w, realtime: false }); };

  await scenario('I1 figures and calculation', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    const nav = await A.page.evaluate(() => {
      const el = document.getElementById('nav-inventory'); let sec = '';
      for (let p = el.previousElementSibling; p; p = p.previousElementSibling) if (!p.classList.contains('sidebar-item')) { sec = p.textContent.trim(); break; }
      return { text: el.textContent.trim(), sec, afterAvail: el.previousElementSibling && el.previousElementSibling.id };
    });
    check('I1 sidebar: "Inventory" sits in the Planning group, after Availability Check', nav.text === 'Inventory' && /planning/i.test(nav.sec) && nav.afterAvail === 'nav-availability', nav);
    const w0 = U.writes(db, 'user-operator').length;
    const s = await view(A.page);
    const V = s.g.VLSFO, M = s.g.LSMGO;
    check('I1 the page opens with the title "Inventory"', s.active && s.title === 'Inventory', [s.active, s.title]);
    check('I1 ROB on the barges = the live ROB of the two barges (VLSFO 2,410.756 · LSMGO 1,654)', near(V.rob, 2410.756) && near(M.rob, 1654), [V.rob, M.rob]);
    check('I1 left on open deals = bought − lifted per BL (VLSFO 22,099.258 · LSMGO 993.171); the closed deal is not counted', near(V.dealLeft, 22099.258) && near(M.dealLeft, 993.171) && s.deals.length === 2 && !s.deals.some(d => d[0] === 'OLDCO'), [V.dealLeft, M.dealLeft, s.deals]);
    check('I1 total stock = ROB + left on deals (VLSFO 24,510.014 · LSMGO 2,647.171)', near(V.total, 24510.014) && near(M.total, 2647.171), [V.total, M.total]);
    check('I1 sold = nominations to supply: VLSFO 1,500 (500 + range 800–1000 at 1,000), LSMGO 400 (100 + 300 on hold)', V.sold === 1500 && V.soldMin === 1300 && V.soldCount === 2 && M.sold === 400 && M.soldCount === 2 && M.holdCount === 1 && M.holdQty === 300, [V, M]);
    check('I1 the supplied nomination (DELTA) is not counted as sold', !s.noms.some(n => n[0] === 'DELTA') && s.noms.length === 3, s.noms);
    check('I1 unsold = total − sold (VLSFO 23,010.014 · LSMGO 2,247.171)', near(V.unsold, 23010.014) && near(M.unsold, 2247.171), [V.unsold, M.unsold]);
    check('I1 the page shows those figures', s.shown.vt === '24,510.014' && s.shown.vs === '1,500' && s.shown.vu === '23,010.014' && s.shown.vc === '23,010.014' && s.shown.mt === '2,647.171' && s.shown.ms === '400' && s.shown.mu === '2,247.171', s.shown);
    check('I1 the calculation lines are written out, with the barges, the scheduled loading and the range note', /ROB on the barges/.test(s.cardV) && /FNSA 10 368\.756 \+ FNSA 11 2,042/.test(s.cardV) && /Left on open deals/.test(s.cardV) && /5,000 MT of it is scheduled to load/.test(s.cardV) && /Sold — nominations to supply/.test(s.cardV) && /at the minimums: 1,300 sold, 23,210\.014 unsold/.test(s.cardV) && /1 on hold \(300 MT\) included/.test(s.cardM) && /Unsold/.test(s.cardV), [s.cardV, s.cardM]);
    check('I1 detail tables: barges with a total, the two open deals, the three nominations (ON HOLD marked, range shown)', s.rob.length === 3 && /Total2,410\.7561,654/.test(s.rob[2]) && s.dealRows.length === 3 && /ARAMCO GUL26FS00020/.test(s.dealRows[0]) && /45,000/.test(s.dealRows[0]) && /22,900\.742/.test(s.dealRows[0]) && s.nomRows.length === 4 && /ALPHA/.test(s.nomRows[0]) && /BRAVO.*1,000.*range 800/.test(s.nomRows[1]) && /CHARLIE ON HOLD\s*awaiting payment/.test(s.nomRows[2]) && s.holdRow && /Total sold1,500400/.test(s.nomRows[3]), [s.rob, s.dealRows, s.nomRows]);
    check('I1 colours: status "STOCK FREE", the sold/unsold bar at 6.1 % sold, three differently coloured figure tiles, grade chips, numbered sections', s.look.status === 'STOCK FREE' && s.look.barPct === 6.1 && !s.look.barBad && s.look.soldW === '6.12%' && /Sold 6\.1% of stock/.test(s.look.legend) && /Unsold 93\.9%/.test(s.look.legend) && new Set([s.look.kTotal, s.look.kSold, s.look.kMain]).size === 3 && s.look.chips.join('|') === 'inv-chip v:VLSFO|inv-chip m:LSMGO' && s.look.nums === 3, s.look);
    check('I1 not oversold: no red, no warning', !s.bad && !s.warn, [s.bad, s.warn]);
    await A.page.evaluate(() => _waitForSaveIdle());
    check('I1 opening the page writes nothing', U.writes(db, 'user-operator').length === w0, [w0, U.writes(db, 'user-operator').length]);
  });

  await scenario('I2 a loading is counted once (deal → ROB)', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    const s0 = await view(A.page);
    // (a) ended 2 h ago, the reload recorded on the barge, not yet marked Completed: still on the deal AND in the ROB
    await A.page.evaluate(async () => {
      const rec = _loadingRecords.find(x => x.id === 'l2');
      rec.startAt = new Date(Date.now() - 12 * 3600000).toISOString(); rec.endAt = new Date(Date.now() - 2 * 3600000).toISOString(); rec.updatedAt = Date.now();
      _bargeReloads.push({ id: 'rl_t1', bargeId: 2, v: 5000, m: 0, at: Date.now() - 3600000, by: '', note: 'Reload' });
    });
    const a = await view(A.page);
    check('I2 reload recorded, loading not marked Completed: "Already in the ROB" −5,000 keeps the total at 24,510.014', near(a.g.VLSFO.rob, s0.g.VLSFO.rob + 5000) && near(a.g.VLSFO.dealLeft, s0.g.VLSFO.dealLeft) && a.g.VLSFO.inRob === 5000 && near(a.g.VLSFO.total, 24510.014) && /Already in the ROB/.test(a.cardV) && /FNSA 11 5,000/.test(a.cardV) && a.shown.vt === '24,510.014', [a.g.VLSFO, a.cardV]);
    // (b) now marked Completed with its BL: off the deal, in the ROB — no correction line left
    const r = await A.page.evaluate(async () => {
      const rec = _loadingRecords.find(x => x.id === 'l2');
      rec.completed = true; rec.completedAt = Date.now(); rec.blQty = 5000; rec.updatedAt = Date.now();
      await saveLoadingRecords(); await _waitForSaveIdle();
      return document.querySelector('[data-inv="VLSFO-total"]').textContent.trim();
    });
    const b = await view(A.page);
    check('I2 marked Completed (BL 5,000): 5,000 less on the deal, no correction line, the same total and unsold', near(b.g.VLSFO.dealLeft, s0.g.VLSFO.dealLeft - 5000) && b.g.VLSFO.inRob === 0 && b.g.VLSFO.transit === 0 && near(b.g.VLSFO.total, 24510.014) && near(b.g.VLSFO.unsold, s0.g.VLSFO.unsold) && !/Already in the ROB|not yet in the ROB/.test(b.cardV), [b.g.VLSFO, b.cardV]);
    check('I2 the open page refreshed itself when the loading was saved', r === '24,510.014', r);
  });

  await scenario('I2b Completed before the reload is recorded', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    await A.page.evaluate(() => {
      const rec = _loadingRecords.find(x => x.id === 'l2');
      rec.startAt = new Date(Date.now() - 12 * 3600000).toISOString(); rec.endAt = new Date(Date.now() - 2 * 3600000).toISOString();
      rec.completed = true; rec.completedAt = Date.now(); rec.blQty = 4990.5; rec.updatedAt = Date.now();
    });
    const a = await view(A.page);
    check('I2b BL 4,990.5 entered, no reload on the barge yet: "Loaded, not yet in the ROB" +4,990.5 — the total does not drop', near(a.g.VLSFO.dealLeft, 22099.258 - 4990.5) && near(a.g.VLSFO.rob, 2410.756) && near(a.g.VLSFO.transit, 4990.5) && near(a.g.VLSFO.total, 24510.014) && /Loaded, not yet in the ROB/.test(a.cardV) && /FNSA 11 4,990\.5/.test(a.cardV), [a.g.VLSFO, a.cardV]);
    await A.page.evaluate(() => { _bargeReloads.push({ id: 'rl_t2', bargeId: 2, v: 4990.5, m: 0, at: Date.now(), by: '', note: 'Reload' }); });
    const b = await view(A.page);
    check('I2b once the reload is recorded: in the ROB, the line is gone, the same total', near(b.g.VLSFO.rob, 2410.756 + 4990.5) && b.g.VLSFO.transit === 0 && near(b.g.VLSFO.total, 24510.014) && !/not yet in the ROB/.test(b.cardV), b.g.VLSFO);
    check('I2b the old completed loadings (ended days ago) are not added again', a.g.LSMGO.transit === 0 && near(a.g.LSMGO.total, 2647.171), a.g.LSMGO);
  });

  await scenario('I2c a scheduled loading that slipped stays in the stock', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    const s0 = await view(A.page);
    // the 5,000 MT loading on FNSA 11 was planned to end 20 h ago and is not marked Completed; the ROB was
    // typed in afterwards (a routine update) — the barge holds 2,042 MT, so it cannot have taken 5,000
    await A.page.evaluate(() => {
      const rec = _loadingRecords.find(x => x.id === 'l2');
      rec.startAt = new Date(Date.now() - 32 * 3600000).toISOString(); rec.endAt = new Date(Date.now() - 20 * 3600000).toISOString(); rec.updatedAt = Date.now();
      _manualROB['2_measured'] = { v: Date.now() - 3600000, m: Date.now() - 3600000 };
    });
    const a = await view(A.page);
    const due = await A.page.evaluate(() => { const el = document.querySelector('[data-inv="VLSFO-due"]'); return { txt: el ? el.textContent : '', m: !!document.querySelector('[data-inv="LSMGO-due"]'), doc: _invDoc().sheets[0].sections[0] }; });
    check('I2c ROB typed in after a loading that did not happen (barge at 2,042 MT, loading 5,000): nothing is taken off — total = ROB + left on deals (24,510.014)', a.g.VLSFO.inRob === 0 && near(a.g.VLSFO.due, 5000) && near(a.g.VLSFO.rob, s0.g.VLSFO.rob) && near(a.g.VLSFO.dealLeft, 22099.258) && near(a.g.VLSFO.total, 24510.014) && a.shown.vt === '24,510.014' && !/Already in the ROB/.test(a.cardV), [a.g.VLSFO, a.cardV]);
    check('I2c the page says which loading is counted as still to load', /Scheduled loading not marked Completed: FNSA 11 5,000 MT \(planned \d{2} \w{3}\) — counted as still to load/.test(due.txt) && !due.m &&
      JSON.stringify(due.doc.rows.map(x => x[0])) === JSON.stringify(['ROB on the barges', '+ Left on open deals', '= Total stock', '- Sold: nominations to supply']) && /VLSFO scheduled loading not marked Completed: FNSA 11 5,000 MT/.test(due.doc.note), due);
    // the same, but the barge now holds the cargo (ROB typed in as 6,900 after the loading): it is in the ROB
    await A.page.evaluate(() => { const i = document.getElementById('b2-vrob'); if (i) { i.value = '6900'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); } (_bargeConfig || []).forEach(b => { if (b.id === 2) b.vrob = 6900; }); _manualROB['2_measured'] = { v: Date.now(), m: Date.now() - 3600000 }; });
    const b = await view(A.page);
    check('I2c ROB typed in after the loading and the barge holds it (6,900 MT): "Already in the ROB" −5,000, so it is not counted twice', b.g.VLSFO.inRob === 5000 && b.g.VLSFO.due === 0 && near(b.g.VLSFO.total, b.g.VLSFO.rob + 22099.258 - 5000) && /Already in the ROB/.test(b.cardV) && /FNSA 11 5,000/.test(b.cardV) && /Mark it Completed \(Loading\)/.test(b.cardV), [b.g.VLSFO, b.cardV]);
    // a ROB typed in while the loading was still under way says nothing about it
    await A.page.evaluate(() => { const rec = _loadingRecords.find(x => x.id === 'l2'); rec.endAt = new Date(Date.now() - 600000).toISOString(); _manualROB['2_measured'] = { v: Date.now() - 3600000, m: 0 }; });
    const c = await view(A.page);
    check('I2c a ROB typed in before the planned end does not take the loading off', c.g.VLSFO.inRob === 0 && near(c.g.VLSFO.due, 5000) && near(c.g.VLSFO.total, c.g.VLSFO.rob + 22099.258), c.g.VLSFO);
  });

  await scenario('I3 oversold', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    await A.page.evaluate(() => { showPage('nominations'); __setV('n1', 'vlsfo', '30000'); upd(Number(__cardFor('n1'))); });
    const s = await view(A.page);
    check('I3 31,000 MT sold against 24,510.014 MT: "Oversold" in red, 6,489.986 MT short, with the warning', s.g.VLSFO.sold === 31000 && near(s.g.VLSFO.unsold, -6489.986) && s.bad && s.shown.vu === '6,489.986' && s.shown.vc === '-6,489.986' && /Oversold/.test(s.cardV) && /6,489\.986 MT short/.test(s.warn), [s.g.VLSFO, s.shown, s.bad, s.warn]);
    check('I3 the bar is all red, status "OVERSOLD", legend "Sold 126.5% of stock · Short 26.5%"', s.look.status === 'OVERSOLD' && s.look.barBad && parseFloat(s.look.soldW) === 100 && /Sold 126\.5% of stock/.test(s.look.legend) && /Short 26\.5%/.test(s.look.legend), s.look);
    check('I3 the other grade is not affected', near(s.g.LSMGO.unsold, 2247.171) && /Unsold/.test(s.cardM) && !/Oversold/.test(s.cardM), s.g.LSMGO);
  });

  await scenario('I5 download PDF and Excel', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    const w0 = U.writes(db, 'user-operator').length;
    const r = await A.page.evaluate(async () => {
      showPage('inventory');
      const grab = async (id) => { let got = null, name = ''; const orig = _flowSaveOrShareBlob; _flowSaveOrShareBlob = async (b, n) => { got = b; name = n; };
        try { document.getElementById(id).click(); for (let i = 0; i < 100 && !got; i++) await new Promise(r => setTimeout(r, 100)); } finally { _flowSaveOrShareBlob = orig; }
        return { got, name }; };
      const d = _invData(), doc = _invDoc();
      const btns = ['inv-pdf-btn', 'inv-xlsx-btn'].map(id => { const b = document.getElementById(id); return b ? b.textContent.trim() : null; });
      const P = await grab('inv-pdf-btn');
      const buf = new Uint8Array(await P.got.arrayBuffer()); let txt = ''; for (let i = 0; i < buf.length; i++) txt += String.fromCharCode(buf[i]);
      const X = await grab('inv-xlsx-btn');
      const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await X.got.arrayBuffer());
      const sheets = wb.worksheets.map(ws => { const rows = []; ws.eachRow(row => { rows.push(row.values.slice(1).map(v => v && typeof v === 'object' && v.richText ? v.richText.map(t => t.text).join('') : v)); }); return { name: ws.name, rows }; });
      const pal = Object.values(_YP), off = {};
      (txt.match(/(?:\d*\.?\d+ ){3}(?:rg|RG)\b/g) || []).forEach(m => { const c = m.split(' ').slice(0, 3).map(x => Math.round(Number(x) * 255)); if (!pal.some(q => q.every((v, i) => Math.abs(v - c[i]) <= 2)) && !(c[0] === c[1] && c[1] === c[2])) off[c.join(',')] = 1; });
      return { btns, g: d.grades, doc: { title: doc.title, file: doc.file, tiles: doc.tiles.map(t => [t.l, t.v]), secs: doc.sheets[0].sections.map(x => x.t), calc: doc.sheets[0].sections[0].rows, tot: doc.sheets[0].sections[0].totals, note: doc.sheets[0].sections[0].note },
        pdf: { name: P.name, head: txt.slice(0, 4), txt, pages: (txt.match(/\/Type \/Page\b/g) || []).length, off: Object.keys(off) }, xl: { name: X.name, sheets }, busy: ['inv-pdf-btn', 'inv-xlsx-btn'].map(id => document.getElementById(id).disabled) }; });
    const has = t => r.pdf.txt.includes('(' + t + ')'), g = r.g, mt = x => x.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
    check('I5 the page has Download PDF and Download Excel beside Refresh', JSON.stringify(r.btns) === JSON.stringify(['Download PDF', 'Download Excel']) && r.busy.every(x => x === false), r.btns);
    check('I5 the document carries the page\'s figures: total stock and unsold per grade on top, the calculation line by line, then the three lists', /^FLOW_Inventory_\d{4}-\d{2}-\d{2}$/.test(r.doc.file) &&
      JSON.stringify(r.doc.tiles.map(t => t[0])) === JSON.stringify(['VLSFO total stock MT', 'VLSFO unsold MT', 'LSMGO total stock MT', 'LSMGO unsold MT']) &&
      JSON.stringify(r.doc.secs) === JSON.stringify(['Stock position', '1. ROB on the barges', '2. Left on open deals', '3. Sold: nominations to supply']) &&
      JSON.stringify(r.doc.calc.map(x => x[0])) === JSON.stringify(['ROB on the barges', '+ Left on open deals', '= Total stock', '- Sold: nominations to supply']) &&
      near(r.doc.calc[0][1], g.VLSFO.rob) && near(r.doc.calc[1][2], g.LSMGO.dealLeft) && near(r.doc.calc[2][1], g.VLSFO.total) && near(r.doc.calc[3][1], 1500) && near(r.doc.calc[3][2], 400) &&
      r.doc.tot[0] === '= Unsold' && near(r.doc.tot[1], g.VLSFO.unsold) && near(r.doc.tot[2], g.LSMGO.unsold) && /ranges are counted at their maximum/.test(r.doc.note) && /1 nomination on hold \(300 MT\)/.test(r.doc.note), r.doc);
    check('I5 Download PDF: a portrait A4 PDF named after the day, in the report look (navy/blue only), with the figures, the barges, the open deals and the nominations — the supplied one and the closed deal left out', r.pdf.name === r.doc.file + '.pdf' && r.pdf.head === '%PDF' && /MediaBox \[0 0 595\.2\d* 841\.8\d*\]/.test(r.pdf.txt) && r.pdf.off.length === 0 &&
      has('FLOW') && has('Stock position') && has('VLSFO TOTAL STOCK MT') && has(mt(g.VLSFO.total)) && has(mt(g.LSMGO.unsold)) && has('FNSA 10') && has('FNSA 11') && has('ARAMCO') && has('GUL26FS00020') && has('GPS') && !has('OLDCO') &&
      has('ALPHA') && has('BRAVO') && has('CHARLIE') && !has('DELTA') && /ON HOLD: awaiting payment/.test(r.pdf.txt) && /Page 1 of/.test(r.pdf.txt), { name: r.pdf.name, pages: r.pdf.pages, off: r.pdf.off, t: (r.pdf.txt.match(/\(([^()]{2,60})\) Tj/g) || []).slice(0, 14) });
    const xr = r.xl.sheets[0] ? r.xl.sheets[0].rows : [];
    check('I5 Download Excel: one sheet "Inventory" with the same sections and numbers', r.xl.name === r.doc.file + '.xlsx' && r.xl.sheets.length === 1 && r.xl.sheets[0].name === 'Inventory' && r.doc.secs.every(t => xr.some(x => x[0] === t)) &&
      xr.some(x => x[0] === '= Total stock' && near(x[1], g.VLSFO.total) && near(x[2], g.LSMGO.total)) && xr.some(x => x[0] === '= Unsold' && near(x[1], g.VLSFO.unsold) && near(x[2], g.LSMGO.unsold)) &&
      xr.some(x => x[0] === 'FNSA 11' && near(x[1], 2042) && near(x[2], 853)) && xr.some(x => x[0] === 'ARAMCO' && x[1] === 'GUL26FS00020' && x[3] === 'VLSFO' && near(x[4], 45000) && near(x[5], 22900.742)) &&
      xr.some(x => x[1] === 'BRAVO' && near(x[4], 1000) && /range/.test(String(x[6]))) && xr.some(x => x[1] === 'Total sold' && near(x[4], 1500) && near(x[5], 400)) && !xr.some(x => x[1] === 'DELTA'), { name: r.xl.name, rows: xr.slice(0, 12) });
    await new Promise(r => setTimeout(r, 1200));
    check('I5 downloading writes nothing to the cloud', U.writes(db, 'user-operator').length === w0 && U.realErrors(A).length === 0, U.realErrors(A).slice(0, 3));
  });

  await scenario('I6 an oversold grade in the download', async (openT) => {
    const s = seed(); s.state.vessels.push(v('n9', 'ZULU', 80, { qty: 30000 }));
    const db = mkDb(s);
    const A = await openT(db);
    const r = await A.page.evaluate(() => { showPage('inventory'); const d = _invData(), doc = _invDoc(), s0 = doc.sheets[0].sections[0]; return { unsold: d.grades.VLSFO.unsold, tiles: doc.tiles.map(t => [t.l, t.v]), tot: s0.totals, note: s0.note }; });
    check('I6 an oversold grade reads "oversold" on its figure, the unsold line is a minus figure and the note says how much is short', r.unsold < 0 && r.tiles[1][0] === 'VLSFO oversold MT' && r.tiles[1][1] === (-r.unsold).toLocaleString('en-US', { maximumFractionDigits: 3 }) &&
      /a minus figure is oversold/.test(r.tot[0]) && near(r.tot[1], r.unsold) && /VLSFO is oversold: .* MT short\./.test(r.note), r);
  });

  await scenario('I4 a trader sees Inventory too', async (openT) => {
    const db = mkDb();
    const T = await openT(db, 'user-trader');
    await new Promise(r => setTimeout(r, 500));
    const w0 = U.writes(db, 'user-trader').length;
    const nav = await T.page.evaluate(() => ({ trader: isTrader(), inv: document.getElementById('nav-inventory').style.display !== 'none', deals: document.getElementById('nav-deals').style.display !== 'none', loading: document.getElementById('nav-loading').style.display !== 'none' }));
    const s = await view(T.page);
    check('I4 the trader has the Inventory item (Loading and Loading Deals stay hidden) and the page opens', nav.trader && nav.inv && !nav.deals && !nav.loading && s.active && s.title === 'Inventory', [nav, s.active, s.title]);
    check('I4 the trader sees the same figures as the operator', s.shown.vt === '24,510.014' && s.shown.vs === '1,500' && s.shown.vu === '23,010.014' && s.shown.mt === '2,647.171' && s.shown.ms === '400' && s.shown.mu === '2,247.171' && s.nomRows.length === 4 && s.dealRows.length === 3 && s.rob.length === 3, s.shown);
    await T.page.evaluate(() => _waitForSaveIdle());
    check('I4 nothing is written from the trader session', U.writes(db, 'user-trader').length === w0, [w0, U.writes(db, 'user-trader').length]);
  });

  await browser.close();
  console.log(`\ninventory: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
