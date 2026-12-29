/* BDN search — find a delivery by its BDN number from the top-bar search.
   • typing a BDN number in the top-bar search lists the delivery it belongs to (saved and
     archived records; spaces, dashes, slashes and letter case don't matter), BDN hits first
     when the query has a digit; the vessel search keeps working
   • clicking the hit opens the BDN details: vessel, when the nomination was added to FLOW
     (read from the nomination's id), the nomination's details (ETA, laycan, port, agent, spec,
     IMO, deal done date, nomination remarks), nominated and actual quantity of each grade,
     BDN numbers and BDN dates, supply day, barge, laycan status / dispute and the remarks
   • a supply saved from the Checklist keeps the nomination's details with the record
     (record.nom), so they are still shown after the nomination card is removed — also after
     the record is edited, and on another device; a delivery saved before that takes them
     from its card while the card is there
   • the panel can be printed (the sheet alone, A4 portrait) and downloaded as a PDF in the
     look of the other reports — same sections as the panel
   • nothing is changed by searching, opening, printing or downloading (no cloud write)
   node suites/fix2/bdn-search.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const U = require('../r3/util.js');
const H = U.H;

let pass = 0, fail = 0;
function check(name, cond, info) {
  if (cond) pass++; else fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 1100)));
}
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = n => String(n).padStart(2, '0');
// An ETA h hours from now as the app reads it (the test browser runs in Asia/Dubai, UTC+4).
const eta = h => { const d = new Date(Date.now() + h * 3600000 + 4 * 3600000); return `${p2(d.getUTCDate())} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
const VB = { imo: '', area: 'FUJ-A', spec: 'ISO 8217:2010', agent: 'AG', manifold: 'VESSEL MANIFOLD', remarks: '', lc: '', paq: 'no', bargeId: '1', refuelChk: false, rfv: 0, rfm: 0, rfvr: 750, rfmr: 275 };
// nomination ids as the app makes them: "nom_<ms>_<random>" — the ms is when the card was added
const ADDED = Date.UTC(2026, 10, 2, 5, 30);                       // 02 Nov 2026 09:30 in Dubai
const N_ALPHA = 'nom_' + ADDED + '_abc123', N_VIT = 'nom_' + (ADDED + 864e5) + '_vit001';
const ALPHA = Object.assign({}, VB, { nomUid: N_ALPHA, name: 'ALPHA', type: 'BOTH', qty: 100, mgo: 40, eta: eta(3), imo: '9321483', agent: 'GAC Fujairah', remarks: 'Call master 2 h before arrival', dealDate: '2026-11-01' });
const VITORIA = Object.assign({}, VB, { nomUid: N_VIT, name: 'VITORIA', type: 'BOTH', qty: 700, mgo: 120, eta: eta(30), agent: 'ISS', area: 'KFK-A' });
const T1 = U.thisMonthIso(300), T2 = U.thisMonthIso(200);
const R1 = { id: 'r1', checklistUid: 'c1', nomUid: N_VIT, vessel: 'VITORIA', areaCode: 'KFK-A', area: 'KFK A — Khor Fakkan Anchorage', dateStr: 'x', supplyDate: T1, vlsfoNom: 700, mgoNom: 120, vlsfoAct: 697.5, mgoAct: 120, bdnV: 'ABP 1024 / 26', bdnM: 'ABP 1025 / 26', bdnDateV: '2026-10-30', bdnDateM: '', barge: 'Barge 1', notes: 'Short delivery claimed by vessel', supplied: true, savedAt: T1 };
const R2 = { id: 'r2', checklistUid: 'c2', vessel: 'DAISY', areaCode: 'FUJ-A', area: 'FUJ A — Fujairah Anchorage', dateStr: 'x', supplyDate: T2, vlsfoNom: null, mgoNom: 450, vlsfoAct: 0, mgoAct: 449, bdnV: '', bdnM: 'M/77', barge: 'Barge 1', supplied: true, savedAt: T2 };
const ARCH = { id: 'a1', vessel: 'OLD TRADER', supplyDate: '2026-03-05T06:00:00Z', dateStr: '05 Mar 2026  10:00', vlsfoAct: 1200, mgoAct: 0, vlsfoNom: 1200, bdnV: 'ABP-0102/26', bdnM: '', bdnDateV: '2026-03-05', barge: 'Barge 1', nomUid: 'legacy-7' };
function seed(vessels, records) {
  const s = U.seedPayload({ vessels: vessels || [] });
  s.state.bakedSupplyIds = {};
  s.state.archives = { 2026: { Mar: { records: [ARCH], archivedAt: '2026-04-01T00:00:00Z', month: 2, year: 2026 } } };
  s.state.deliveryLog = { [T1.slice(0, 7)]: { timely: [], delayed: [{ id: 'r1', checklistUid: 'c1', vessel: 'VITORIA', supplyDate: T1, remarks: 'Short delivery claimed by vessel', loggedAt: T1, updatedAt: 5 }], disputes: [{ id: 'r1', checklistUid: 'c1', vessel: 'VITORIA', supplyDate: T1, remarks: 'Short delivery claimed by vessel', isDispute: true, loggedAt: T1, updatedAt: 5 }] } };
  if (records) s.records = records;
  return s;
}
// In the page: type in the top-bar search and read the result rows.
const SEARCH = `window.__search = function(q) {
  const i = document.getElementById('global-search-input'); i.value = q; i.dispatchEvent(new Event('input'));
  return [...document.querySelectorAll('#global-search-results .gs-result')].map(e => [...e.children].map(c => c.textContent.trim()));
};
window.__panel = function() {
  const m = document.getElementById('bdn-modal'); if (!m || m.style.display !== 'flex') return null;
  const kv = id => { const o = {}; document.querySelectorAll('#' + id + ' .bdn-kv').forEach(e => { o[e.children[0].textContent] = e.children[1].textContent; }); return o; };
  return { title: document.getElementById('bdn-title').textContent, sub: document.getElementById('bdn-sub').textContent, vessel: document.querySelector('#bdn-body .bdn-vessel').textContent.trim(),
    nom: kv('bdn-nom'), nomRemarks: (document.getElementById('bdn-nom-remarks') || {}).textContent || '', hint: !!document.querySelector('#bdn-body .bdn-hint:not(#bdn-deal-hint)'), dealHint: !!document.getElementById('bdn-deal-hint'),
    qty: [...document.querySelectorAll('#bdn-qty tbody tr')].map(t => [...t.children].map(c => c.textContent.trim()).concat(t.className ? ['HIT'] : [])),
    del: kv('bdn-del'), remarks: document.getElementById('bdn-remarks').textContent, go: document.getElementById('bdn-go-btn').textContent };
};
window.__pick = function(q, n) { __search(q); document.querySelectorAll('#global-search-results .gs-result')[n || 0].click(); return __panel(); };`;

async function scenario(browser, name, fn) {
  const apps = [];
  try {
    await fn(async (db, uid) => {
      const a = await U.open(browser, db, uid || 'user-operator'); await U.helpers(a);
      await a.page.evaluate(SEARCH);
      await a.page.evaluate(() => { window.alert = () => {}; window.confirm = () => true; try { flowWelcomeGo('dashboard'); } catch (e) {} });
      apps.push(a); return a;
    });
  } catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
  const errs = [].concat(...apps.map(a => U.realErrors(a)));
  check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
  for (const a of apps) await a.ctx.close();
}
const day = iso => { const d = new Date(Date.parse(iso) + 4 * 3600000); return `${p2(d.getUTCDate())} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

(async () => {
  const browser = await H.launch();

  await scenario(browser, 'S1 search', async (openT) => {
    const db = H.createDb({ workspace: seed([VITORIA], [R1, R2]), realtime: false });
    const A = await openT(db);
    const before = U.writes(db, 'user-operator').length;
    const ph = await A.page.evaluate(() => document.getElementById('global-search-input').placeholder);
    check('S1 the top-bar search says it takes a vessel or a BDN No.', /BDN No\./.test(ph) && /vessel/i.test(ph), ph);
    const r = await A.page.evaluate(() => ({ exact: __search('ABP 1024 / 26'), loose: __search('abp-1024'), part: __search('1025'), slash: __search('m77'), arch: __search('0102/26'), many: __search('abp'), one: __search('7'), none: __search('ZZ-999'), vessel: __search('vitoria'), noneTxt: (__search('ZZ-999'), document.getElementById('global-search-results').textContent) }));
    check('S1 a BDN number finds its delivery: BDN badge, "number — vessel", grade and supply day', r.exact.length === 1 && r.exact[0][0] === 'BDN' && r.exact[0][1] === 'ABP 1024 / 26 — VITORIA' && r.exact[0][2] === 'VLSFO · 30 Oct 2026' && day(T1) !== '30 Oct 2026', r.exact);
    check('S1 spaces, dashes, slashes and letter case do not matter; a part of the number is enough', r.loose.length === 1 && r.loose[0][1] === 'ABP 1024 / 26 — VITORIA' && r.part.length === 1 && r.part[0][1] === 'ABP 1025 / 26 — VITORIA' && r.part[0][2].startsWith('LSMGO') && r.slash.length === 1 && r.slash[0][1] === 'M/77 — DAISY', r);
    check('S1 archived deliveries are found too', r.arch.length === 1 && r.arch[0][1] === 'ABP-0102/26 — OLD TRADER' && r.arch[0][2] === 'VLSFO · 05 Mar 2026', r.arch);
    check('S1 several matches are all listed, the most recent delivery first', r.many.length === 3 && r.many.every(x => x[0] === 'BDN') && /OLD TRADER/.test(r.many[2][1]), r.many);
    check('S1 one character is not searched as a BDN; nothing found says so', r.one.every(x => x[0] !== 'BDN') && r.none.length === 0 && /No vessel or BDN No\. matching "ZZ-999"/.test(r.noneTxt), r);
    check('S1 the vessel search still works (nomination card + saved record)', r.vessel.some(x => x[0] === 'Nomination' && x[1] === 'VITORIA') && r.vessel.some(x => x[0] === 'Record' && x[1] === 'VITORIA') && r.vessel.every(x => x[0] !== 'BDN'), r.vessel);

    const p = await A.page.evaluate(() => { showPage('schedule'); return __pick('1024'); });
    check('S1 clicking the hit opens the BDN details with the number, grade and vessel', p && p.title === 'BDN No. ABP 1024 / 26' && p.sub === 'VLSFO · VITORIA' && p.vessel === 'VITORIA', p);
    check('S1 nomination: when it was added to FLOW (from the nomination id), ETA, port, agent and spec from its card', p.nom['Added to FLOW'] === '03 Nov 2026, 09:30' && p.nom.ETA === VITORIA.eta && p.nom.Port === 'KFK A — Khor Fakkan Anchorage' && p.nom.Agent === 'ISS' && p.nom.Spec === 'ISO 8217:2010' && !p.hint, p.nom);
    check('S1 the deal done date is always shown: "—" with a note where to enter it when none is known', p.nom['Deal done date'] === '—' && p.dealHint && Object.keys(p.nom)[1] === 'Deal done date', p.nom);
    check('S1 quantities: nominated and actual of both grades, BDN numbers and dates; the searched BDN is marked', JSON.stringify(p.qty) === JSON.stringify([['VLSFO', '700 MT', '697.5 MT', 'ABP 1024 / 26', '30 Oct 2026', 'HIT'], ['LSMGO', '120 MT', '120 MT', 'ABP 1025 / 26', '—']]), p.qty);
    check('S1 delivery: Supplied is the BDN date (not the scheduled day on the record), barge, laycan status and dispute from the Delivery Log; the remarks', p.del.Supplied === '30 Oct 2026' && p.del.Barge === 'Barge 1' && p.del['Laycan status'] === 'After laycan' && p.del.Dispute === 'Yes' && p.remarks === 'Short delivery claimed by vessel' && p.go === 'Open Saved Records', p);
    const m = await A.page.evaluate(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); const closed = document.getElementById('bdn-modal').style.display; const q = __pick('1025'); return { closed, q, input: document.getElementById('global-search-input').value }; });
    check('S1 Esc closes the panel; the LSMGO number opens the same delivery with the LSMGO row marked; with no LSMGO BDN date, Supplied takes the other grade\'s', m.closed === 'none' && m.q.title === 'BDN No. ABP 1025 / 26' && m.q.sub === 'LSMGO · VITORIA' && m.q.qty[1][5] === 'HIT' && m.q.qty[0].length === 5 && m.input === '' && m.q.del.Supplied === '30 Oct 2026', m);
    const d = await A.page.evaluate(() => { closeBdnDetails(); return __pick('M/77'); });
    check('S1 a delivery of one grade shows that grade only; no nomination card and nothing kept: what the record has, with a note; with no BDN date at all, Supplied is the record\'s day', JSON.stringify(d.qty) === JSON.stringify([['LSMGO', '450 MT', '449 MT', 'M/77', '—', 'HIT']]) && d.nom.Port === 'FUJ A — Fujairah Anchorage' && !d.nom.ETA && !d.nom['Added to FLOW'] && d.hint && /No remarks/.test(d.remarks) && !d.del.Dispute && d.del.Supplied === day(T2), d);
    const a = await A.page.evaluate(() => { closeBdnDetails(); const x = __pick('0102'); document.getElementById('bdn-go-btn').click(); return { x, page: document.querySelector('.page.active') && document.querySelector('.page.active').id, open: document.getElementById('bdn-modal').style.display }; });
    check('S1 an archived delivery says so and its button opens Archives', a.x.sub === 'VLSFO · OLD TRADER · archived record' && a.x.go === 'Open Archives' && a.x.qty[0][1] === '1,200 MT' && a.x.qty[0][4] === '05 Mar 2026' && a.x.del.Supplied === '05 Mar 2026' && a.page === 'page-archives' && a.open === 'none', a);
    // Print and Download PDF from the panel (the first delivery again)
    const out = await A.page.evaluate(async () => {
      showPage('records'); __pick('1024');
      let got = null, name = ''; const orig = _flowSaveOrShareBlob; _flowSaveOrShareBlob = async (b, n) => { got = b; name = n; };
      const btn = document.getElementById('bdn-pdf-btn'); btn.click();
      for (let i = 0; i < 100 && !got; i++) await new Promise(r => setTimeout(r, 100));
      _flowSaveOrShareBlob = orig;
      const buf = new Uint8Array(await got.arrayBuffer()); let txt = ''; for (let i = 0; i < buf.length; i++) txt += String.fromCharCode(buf[i]);
      let printed = 0; const oPrint = window.print; window.print = () => { printed++; };
      document.getElementById('bdn-print-btn').click();
      await new Promise(r => setTimeout(r, 300));
      const c = document.getElementById('print-only-container');
      const sheet = { shown: c.style.display, text: c.textContent.replace(/\s+/g, ' '), rows: [...c.querySelectorAll('.bdnp-q tbody tr')].map(t => [...t.children].map(x => x.textContent).concat(t.className ? ['HIT'] : [])), page: (document.getElementById('bdn-print-page') || {}).textContent };
      window.dispatchEvent(new Event('afterprint')); window.print = oPrint;
      return { name, pdf: txt.startsWith('%PDF'), txt, btn: [btn.disabled, btn.textContent], printed, sheet, after: [c.style.display, c.innerHTML.length], panel: document.getElementById('bdn-modal').style.display };
    });
    const has = t => out.txt.includes('(' + t + ')');
    check('S1 Download PDF: a PDF named after the BDN and the vessel; the button is usable again', out.pdf && out.name === 'BDN_ABP-1024-26_VITORIA.pdf' && out.btn[0] === false && out.btn[1] === 'Download PDF', { name: out.name, btn: out.btn });
    check('S1 the PDF carries the title, nomination, both grades with BDN numbers and dates, the delivery and the remarks', has('Nomination') && has('Quantities and BDN') && has('Delivery') && has('Remarks') && has('ISS') && has('697.5 MT') && has('ABP 1024 / 26') && has('ABP 1025 / 26') && has('30 Oct 2026') && has('After laycan') && has('Short delivery claimed by vessel') && /BDN No\. ABP 1024 \/ 26/.test(out.txt) && /Page 1 of 1/.test(out.txt), out.txt.match(/\(([^()]{2,60})\) Tj/g));
    check('S1 the PDF is in the reports\' colours (navy band, fuel tiles, purple table)', /0\.04\d* 0\.1[45]\d* 0\.27\d* rg/.test(out.txt) && /0\.3[56]\d* 0\.31\d* 0\.7[45]\d* rg/.test(out.txt) && /0\.17\d* 0\.37\d* 0\.66\d* rg/.test(out.txt), (out.txt.match(/[\d.]+ [\d.]+ [\d.]+ rg/g) || []).filter((x, i, a) => a.indexOf(x) === i).slice(0, 14));
    check('S1 Print: the sheet alone goes to the printer (A4 portrait, white) with the same sections; cleared afterwards, the panel stays open', out.printed === 1 && out.sheet.shown === 'block' && /A4 portrait/.test(out.sheet.page) && /BDN No\. ABP 1024 \/ 26 — VITORIA/.test(out.sheet.text) && /Nomination.*Quantities and BDN.*Delivery.*Remarks ?Short delivery claimed by vessel/.test(out.sheet.text) && /Agent ?ISS/.test(out.sheet.text) && JSON.stringify(out.sheet.rows) === JSON.stringify([['VLSFO', '700 MT', '697.5 MT', 'ABP 1024 / 26', '30 Oct 2026', 'HIT'], ['LSMGO', '120 MT', '120 MT', 'ABP 1025 / 26', '—']]) && out.after[0] === 'none' && out.after[1] === 0 && out.panel === 'flex', { printed: out.printed, sheet: out.sheet, after: out.after });
    await A.page.evaluate(() => _waitForSaveIdle());
    check('S1 searching, opening, printing and downloading write nothing to the cloud', U.writes(db, 'user-operator').length === before, { before, after: U.writes(db, 'user-operator').length });
    check('S1 the printed sheet and the PDF carry the deal done date line too', /Deal done date ?—/.test(out.sheet.text) && /Deal done date/i.test(out.txt.replace(/\) Tj[^(]*\(/g, '')), out.sheet.text.slice(0, 300));
    // an older delivery (no nomination card, nothing kept): the deal done date is entered in Saved Records > Edit
    const dd = await A.page.evaluate(async () => {
      closeBdnDetails(); openEditRecord('r2');
      const e = document.getElementById('er-deal-date'), was = e.value; e.value = '2026-11-20'; updateEditDiff();
      const diff = document.getElementById('er-diff-rows').textContent.replace(/\s+/g, ' ');
      await saveEditRecord(); await _waitForSaveIdle();
      const p = __pick('M/77'), rec = _savedSupplies.find(x => x.id === 'r2');
      closeBdnDetails(); openEditRecord('r2'); const shown = document.getElementById('er-deal-date').value;
      document.getElementById('er-deal-date').value = ''; await saveEditRecord(); await _waitForSaveIdle();
      const cleared = __pick('M/77'); closeBdnDetails();
      return { was, diff, p, rec: { dealDate: rec.dealDate, mgoAct: rec.mgoAct, bdnM: rec.bdnM, supplyDate: rec.supplyDate }, shown, cleared, after: _savedSupplies.find(x => x.id === 'r2').dealDate };
    });
    const cr2 = (U.row(db).payload.records || []).find(r => r.id === 'r2');
    check('S1 Edit Record has a Deal Done Date: entered there, it shows in the BDN details and is saved with the record (nothing else changes)', dd.was === '' && /Deal done date: — → 20 Nov 2026/.test(dd.diff) && dd.p.nom['Deal done date'] === '20 Nov 2026' && !dd.p.dealHint && dd.rec.dealDate === '2026-11-20' && dd.rec.mgoAct === 449 && dd.rec.bdnM === 'M/77' && dd.rec.supplyDate === T2 && dd.shown === '2026-11-20', dd);
    check('S1 emptying it again shows "—" (also in the cloud)', dd.cleared.nom['Deal done date'] === '—' && dd.cleared.dealHint && dd.after === '' && cr2 && cr2.dealDate === '', { cleared: dd.cleared.nom, after: dd.after, cr2: cr2 && cr2.dealDate });
  });

  await scenario(browser, 'S2 kept with the record', async (openT) => {
    const db = H.createDb({ workspace: seed([ALPHA]), realtime: false });
    const A = await openT(db);
    const uid = await A.page.evaluate(async () => { calculate(); await _waitForSaveIdle(); showPage('checklist'); return Object.keys(_checklistRecords)[0]; });
    const s = await A.page.evaluate(async (uid) => {
      const set = (k, v) => { const e = document.getElementById('cl-' + k + '-' + uid); e.value = v; e.dispatchEvent(new Event('change')); };
      set('av', '99'); set('am', '40'); set('bv', 'FLW-5001'); set('bm', 'FLW-5002'); set('bdv', '2026-11-04'); set('bdm', '2026-11-05');
      await saveChecklistRecord(uid); await _waitForSaveIdle();
      const r = _savedSupplies.find(x => x.bdnV === 'FLW-5001');
      return { nom: r && r.nom };
    }, uid);
    const cr = (U.row(db).payload.records || []).find(r => r.bdnV === 'FLW-5001');
    check('S2 saving a supply keeps the nomination details with the record (also in the cloud)', s.nom && s.nom.eta === ALPHA.eta && s.nom.agent === 'GAC Fujairah' && s.nom.imo === '9321483' && s.nom.spec === 'ISO 8217:2010' && s.nom.remarks === 'Call master 2 h before arrival' && s.nom.dealDate === '2026-11-01' && s.nom.type === 'BOTH' && cr && cr.nom && cr.nom.agent === 'GAC Fujairah', { s, cr: cr && cr.nom });
    // the nomination card is removed afterwards: the details stay with the delivery
    const p = await A.page.evaluate(async () => {
      document.querySelectorAll('.vcard[id^="vessel-"]').forEach(c => c.remove()); await saveSharedState(); await _waitForSaveIdle();
      return { cards: document.querySelectorAll('.vcard[id^="vessel-"]').length, p: __pick('flw 5002') };
    });
    check('S2 after the nomination card is removed the BDN details still show the nomination', p.cards === 0 && p.p && p.p.title === 'BDN No. FLW-5002' && p.p.nom['Added to FLOW'] === '02 Nov 2026, 09:30' && p.p.nom.ETA === ALPHA.eta && p.p.nom.Agent === 'GAC Fujairah' && p.p.nom.IMO === '9321483' && p.p.nom['Deal done date'] === '01 Nov 2026' && /Call master 2 h before arrival/.test(p.p.nomRemarks) && !p.p.hint, p);
    check('S2 quantities and BDN dates of the saved supply', JSON.stringify(p.p.qty) === JSON.stringify([['VLSFO', '100 MT', '99 MT', 'FLW-5001', '04 Nov 2026'], ['LSMGO', '40 MT', '40 MT', 'FLW-5002', '05 Nov 2026', 'HIT']]), p.p.qty);
    // the record is edited afterwards (Saved Records → Edit): the kept details stay, the panel follows the edit
    const again = await A.page.evaluate(async () => {
      closeBdnDetails(); showPage('records');
      const r0 = _savedSupplies.find(x => x.bdnV === 'FLW-5001');
      openEditRecord(r0.id);
      const dealShown = document.getElementById('er-deal-date').value;
      document.getElementById('er-vlsfo-act').value = '98'; document.getElementById('er-notes').value = 'Hose connected late';
      await saveEditRecord(); await _waitForSaveIdle();
      const r = _savedSupplies.filter(x => x.bdnV === 'FLW-5001');
      return { n: r.length, act: r[0] && r[0].vlsfoAct, nom: r[0] && r[0].nom && r[0].nom.agent, dealShown, dealOwn: r[0] && r[0].dealDate, dealKept: r[0] && r[0].nom && r[0].nom.dealDate };
    });
    check('S2 editing the saved record keeps the nomination details; Edit Record shows the deal done date kept from the nomination and leaves it alone when untouched', again.n === 1 && +again.act === 98 && again.nom === 'GAC Fujairah' && again.dealShown === '2026-11-01' && again.dealOwn === undefined && again.dealKept === '2026-11-01', again);
    // another device sees the same details
    const B = await openT(db, 'user-operator2');
    const b = await B.page.evaluate(async () => { await _pollOnce(true); return __pick('FLW-5001'); });
    check('S2 another device finds the BDN with the same details', b && b.title === 'BDN No. FLW-5001' && b.nom.Agent === 'GAC Fujairah' && b.nom.ETA === ALPHA.eta && b.nom['Deal done date'] === '01 Nov 2026' && b.qty[0][2] === '98 MT' && b.remarks === 'Hose connected late', b);
  });

  await scenario(browser, 'S3 trader', async (openT) => {
    const db = H.createDb({ workspace: seed([VITORIA], [R1]), realtime: false });
    const T = await openT(db, 'user-trader');
    const t = await T.page.evaluate(() => ({ role: typeof _userRole !== 'undefined' ? _userRole : (typeof currentRole !== 'undefined' ? currentRole : ''), p: __pick('1024') }));
    check('S3 a trader can look a BDN up too (view only)', t.p && t.p.title === 'BDN No. ABP 1024 / 26' && t.p.qty.length === 2, t);
  });

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
