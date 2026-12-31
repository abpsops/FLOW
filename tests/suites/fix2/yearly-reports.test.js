/* Supply downloads (Saved Records) and the yearly performance report (Reports & Analytics).
   • Saved Records has a download bar: a month picker with Month Excel / Month PDF and a year
     picker with Year Excel / Year PDF — every completed supply (live and archived records) of
     the period with its details: supply date, vessel, port, barge, nominated and actual
     quantity of both grades, BDN numbers, deal done date, agent, remarks, and totals
   • a month's totals are the Monthly Report's; a year's are the Bunker Quantity series
     (historical months included, marked *), listed month by month with subtotals; the Excel
     file has a summary sheet and a supplies sheet
   • a pending (not completed) record is left out; downloading writes nothing to the cloud
   • Reports & Analytics has a "Yearly performance report" card: year picker, one-line summary,
     Download PDF / Download Excel. The PDF is a designed report — cover, executive summary,
     charts (columns per month, grade split, laycan columns, nominated against actual), tables
     with share / progress bars, one colour scheme, running header and page numbers. Both hold
     the same 12 sections built from FLOW's own records (quantities per
     month, deliveries, ports, anchorages, barges, laycan performance and disputes, nominated
     vs actual, vessels, cargo loaded by month / supplier / terminal, loading deals)
     with highlights on top
   • in a later year the earlier year is still offered, as a full January–December report
   • a historical month whose deliveries are recorded after all (they add up to its total) loses
     the "*" mark and is counted and listed like any other month; once every historical month is
     recorded like that, Reports & Analytics shows the year's number of deliveries and average
   node suites/fix2/yearly-reports.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const U = require('../r3/util.js');
const H = U.H;

let pass = 0, fail = 0;
function check(name, cond, info) {
  if (cond) pass++; else fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 1300)));
}
const p2 = n => String(n).padStart(2, '0');
const iso = (y, m, d, h) => new Date(Date.UTC(y, m, d, h || 6)).toISOString();
const VES = ['BAHRAIN PROSPERITY', 'OCEAN PRIDE', 'VITORIA', 'MSC ALINA', 'DAISY', 'STAR OF THE EAST', 'ALPHA', 'GOLDEN WAVE'];
// One completed supply: quantities and BDN numbers follow from i, so the expected totals can be worked out here.
const mk = (id, y, m, d, i, extra) => Object.assign({ id, checklistUid: 'c' + id, vessel: VES[i % VES.length], areaCode: i % 3 ? 'FUJ-A' : 'KFK-A', area: i % 3 ? 'FUJ A — Fujairah Anchorage' : 'KFK A — Khor Fakkan Anchorage',
  dateStr: 'x', supplyDate: iso(y, m, d), vlsfoNom: 500 + i * 60, mgoNom: i % 2 ? 80 : 0, vlsfoAct: 498.5 + i * 60, mgoAct: i % 2 ? 79.5 : 0, bdnV: 'V' + y + p2(m + 1) + p2(d), bdnM: i % 2 ? 'M' + y + p2(m + 1) + p2(d) : '',
  bdnDateV: `${y}-${p2(m + 1)}-${p2(d)}`, bdnDateM: i % 2 ? `${y}-${p2(m + 1)}-${p2(d)}` : '', barge: i % 2 ? 'FNSA 11' : 'FNSA 10', supplied: true, savedAt: iso(y, m, d, 9),
  notes: i % 4 === 0 ? 'Short delivery claimed by vessel' : '', agent: i % 3 === 0 ? 'GAC Fujairah' : (i % 3 === 1 ? 'ISS' : '') }, extra || {});
const ARCH = [[7, 'Aug', 6], [8, 'Sep', 5], [9, 'Oct', 8], [10, 'Nov', 9]]; // archived months of 2026: month, name, supplies
function seed(liveExtra) {
  const p = U.seedPayload();
  p.records = [];
  for (let i = 0; i < 9; i++) p.records.push(mk('d' + i, 2026, 11, 2 + i * 3, i, i === 2 ? { dealDate: '2026-11-28', sts: true } : {}));
  p.records.push(mk('pend', 2026, 11, 29, 3, { supplied: false, vessel: 'PENDING ONE' }));   // not completed: never downloaded
  (liveExtra || []).forEach(r => p.records.push(r));
  p.state.archives = { 2026: {} };
  ARCH.forEach(([m, name, n]) => { const recs = []; for (let i = 0; i < n; i++) recs.push(mk(name + i, 2026, m, 2 + i * 3, i + m)); p.state.archives[2026][name] = { year: 2026, month: m, records: recs, archivedAt: iso(2026, m + 1, 2) }; });
  // July is a historical month (quantities entered as a total) that also has one old-style archived row
  p.state.archives[2026].Jul = { year: 2026, month: 6, archivedAt: iso(2026, 7, 2), records: [{ name: 'OLD TRADER', vQ: 492.686, mQ: 0, dateStr: '04 Jul 2026  12:00', area: 'FUJ A', areaCode: 'FUJ-A', bargeLabel: 'FNSA 10' }] };
  p.state.deliveryLog = {};
  [[7, 4, 1, 1], [8, 4, 1, 0], [9, 6, 2, 1], [10, 7, 2, 1], [11, 7, 1, 2]].forEach(([m, t, d, x]) => {
    const key = '2026-' + p2(m + 1), e = (i, o) => Object.assign({ id: key + i, checklistUid: key + 'c' + i, vessel: VES[i % VES.length], dateStr: 'x', supplyDate: iso(2026, m, 2 + i), loggedAt: 1, updatedAt: 1 }, o || {});
    p.state.deliveryLog[key] = { timely: Array.from({ length: t }, (_, i) => e(i, i === 0 ? { isEarly: true } : {})), delayed: Array.from({ length: d }, (_, i) => e(20 + i)),
      disputes: Array.from({ length: x }, (_, i) => e(40 + i, { remarks: 'Short delivery claimed by vessel', isDispute: true })) };
  });
  p.state.loadingDeals = [{ id: 'dl1', supplier: 'ARAMCO', ref: 'AR-771', date: '2026-10-05', grade: 'VLSFO', qty: 12000, status: 'open', terminal: 'VTTI', createdAt: 1, updatedAt: 1 },
    { id: 'dl2', supplier: 'Vitol', ref: '', date: '2026-11-10', grade: 'LSMGO', qty: 1500, status: 'closed', terminal: 'FOTT', createdAt: 2, updatedAt: 2 }];
  p.state.loadingRecords = [[9, 8, 'dl1', 'VLSFO', 3000, 'VTTI'], [10, 3, 'dl1', 'VLSFO', 3200, 'VTTI'], [10, 18, 'dl2', 'LSMGO', 700, 'FOTT'], [11, 5, 'dl1', 'VLSFO', 2800, 'VTTI'], [11, 15, '', 'VLSFO', 900, 'FOT']].map(([m, d, deal, grade, qty, term], i) =>
    ({ id: 'ld' + i, barge: '1', grade, qty, blQty: qty - 1, terminal: term, dealId: deal || undefined, startAt: iso(2026, m, d), endAt: iso(2026, m, d, 18), blDate: `2026-${p2(m + 1)}-${p2(d)}`, completed: true, completedAt: Date.UTC(2026, m, d, 18), updatedAt: 1 }));
  return p;
}
// what the seed adds up to
const sumOf = (n, off) => { let v = 0, m = 0; for (let i = 0; i < n; i++) { const k = i + off; v += 498.5 + k * 60; m += k % 2 ? 79.5 : 0; } return [Math.round(v * 1000) / 1000, Math.round(m * 1000) / 1000]; };
const DEC = sumOf(9, 0);
const HELP = `
window.__grab = async function(fn) {
  let got = null, name = ''; const orig = _flowSaveOrShareBlob; _flowSaveOrShareBlob = async (b, n) => { got = b; name = n; };
  try { await fn(); } finally { _flowSaveOrShareBlob = orig; }
  if (!got) return null;
  const ab = await got.arrayBuffer(), buf = new Uint8Array(ab); let txt = ''; for (let i = 0; i < buf.length; i++) txt += String.fromCharCode(buf[i]);
  const out = { name, head: txt.slice(0, 4), type: got.type };
  if (/\\.pdf$/.test(name)) { out.txt = txt; out.box = (txt.match(/MediaBox \\[([^\\]]+)\\]/) || [])[1]; out.pages = (txt.match(/\\/Type \\/Page\\b/g) || []).length; }
  else { const wb = new (await _loadExcelJS()).Workbook(); await wb.xlsx.load(ab); out.sheets = wb.worksheets.map(ws => { const rows = []; ws.eachRow(r => rows.push(r.values.slice(1).map(v => v == null ? '' : (typeof v === 'object' && v.richText ? v.richText.map(t => t.text).join('') : v)))); return { name: ws.name, rows, landscape: (ws.pageSetup || {}).orientation }; }); }
  return out;
};`;
async function scenario(browser, name, when, fn) {
  const apps = [];
  try {
    await fn(async (db, uid) => {
      const a = await U.open(browser, db, uid || 'user-operator', { beforeLoad: (ctx, page) => page.clock.setSystemTime(new Date(when)) }); await U.helpers(a);
      await a.page.evaluate(HELP);
      await a.page.evaluate(() => { window.__alerts = []; window.alert = m => __alerts.push(String(m)); window.confirm = () => true; try { flowWelcomeGo('dashboard'); } catch (e) {} });
      apps.push(a); return a;
    });
  } catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
  const errs = [].concat(...apps.map(a => U.realErrors(a)));
  check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
  for (const a of apps) await a.ctx.close();
}
const pdfHas = (o, t) => o && o.txt.includes('(' + t + ')');

(async () => {
  const browser = await H.launch();

  await scenario(browser, 'S1 supply downloads', '2026-12-30T08:00:00Z', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    const before = U.writes(db, 'user-operator').length;
    const bar = await A.page.evaluate(() => { showPage('records'); const o = id => [...document.getElementById(id).options].map(x => x.text); return { months: o('sr-dl-month'), m: document.getElementById('sr-dl-month').value, years: o('sr-dl-year'), y: document.getElementById('sr-dl-year').value,
      btns: ['sr-dl-month-xlsx', 'sr-dl-month-pdf', 'sr-dl-year-xlsx', 'sr-dl-year-pdf'].map(id => document.getElementById(id).textContent.trim()), shown: getComputedStyle(document.getElementById('sr-dl-row')).display }; });
    check('S1 Saved Records has a download bar: the months that have supplies (newest first, this month picked), the years, and four buttons', JSON.stringify(bar.months) === JSON.stringify(['December 2026', 'November 2026', 'October 2026', 'September 2026', 'August 2026', 'July 2026']) && bar.m === '2026-12' &&
      JSON.stringify(bar.years) === '["2026"]' && bar.y === '2026' && JSON.stringify(bar.btns) === JSON.stringify(['Month Excel', 'Month PDF', 'Year Excel', 'Year PDF']) && bar.shown !== 'none', bar);

    // one month
    const mx = await A.page.evaluate(async () => { const o = await __grab(() => srDownload('month', 'xlsx', document.getElementById('sr-dl-month-xlsx'))); const mr = getMonthlyRows(11, 2026); o.monthly = [mr.length, mr.reduce((s, r) => s + r.vQ, 0), mr.reduce((s, r) => s + r.mQ, 0)]; o.btn = [document.getElementById('sr-dl-month-xlsx').disabled, document.getElementById('sr-dl-month-xlsx').textContent.trim()]; return o; });
    const ws = mx && mx.sheets && mx.sheets[0], rows = ws ? ws.rows : [];
    const hi = rows.findIndex(r => r[0] === '#'), data = hi < 0 ? [] : rows.slice(hi + 1, hi + 10), tot = hi < 0 ? [] : rows[hi + 10];
    check('S1 Month Excel: named after the month, one landscape sheet with the header of every detail', mx && mx.name === 'FLOW_Supplies_2026-12.xlsx' && mx.head.startsWith('PK') && mx.sheets.length === 1 && ws.name === 'Supplies Dec 2026' && ws.landscape === 'landscape' &&
      JSON.stringify(rows[hi]) === JSON.stringify(['#', 'Supply date', 'Vessel', 'Port', 'Barge', 'VLSFO nom. (MT)', 'VLSFO actual (MT)', 'LSMGO nom. (MT)', 'LSMGO actual (MT)', 'BDN VLSFO', 'BDN LSMGO', 'Deal done', 'Agent', 'Remarks']) && /Supply records — December 2026/.test(rows[0][0]), { name: mx && mx.name, hdr: rows[hi], r0: rows[0] });
    check('S1 a supply row carries its details: date (the BDN date), vessel, port, barge, nominated and actual of both grades, BDN numbers, agent and remarks', JSON.stringify(data[0]) === JSON.stringify([1, '02 Dec 2026', 'BAHRAIN PROSPERITY', 'KFK-A', 'FNSA 10', 500, 498.5, '—', '—', 'V20261202', '—', '—', 'GAC Fujairah', 'Short delivery claimed by vessel']) &&
      JSON.stringify(data[1]) === JSON.stringify([2, '05 Dec 2026', 'OCEAN PRIDE', 'FUJ-A', 'FNSA 11', 560, 558.5, 80, 79.5, 'V20261205', 'M20261205', '—', 'ISS', '—']), data.slice(0, 2));
    check('S1 the deal done date entered on a record and a ship-to-ship supply show in its row', data[2] && data[2][2] === 'VITORIA (STS)' && data[2][11] === '28 Nov 2026', data[2]);
    check('S1 the month lists its 9 completed supplies with a total — the same figures as the Monthly Report; the pending record is left out', data.length === 9 && data[8][0] === 9 && tot[2] === 'Total' && tot[6] === DEC[0] && tot[8] === DEC[1] &&
      mx.monthly[0] === 9 && Math.abs(mx.monthly[1] - DEC[0]) < 1e-6 && Math.abs(mx.monthly[2] - DEC[1]) < 1e-6 && !rows.some(r => r.includes('PENDING ONE')) && mx.btn[0] === false && mx.btn[1] === 'Month Excel', { n: data.length, tot, monthly: mx.monthly, DEC });
    const mp = await A.page.evaluate(() => __grab(() => srDownload('month', 'pdf', null)));
    check('S1 Month PDF: a landscape A4 PDF with the title, the tiles and the supplies', mp && mp.name === 'FLOW_Supplies_2026-12.pdf' && mp.head === '%PDF' && /^0 0 841\.8\d* 595\.2\d*$/.test(mp.box) && /\(Supply records .* December 2026\) Tj/.test(mp.txt) && pdfHas(mp, 'SUPPLIES') && pdfHas(mp, '9') &&
      pdfHas(mp, 'OCEAN PRIDE') && pdfHas(mp, 'V20261205') && pdfHas(mp, 'M20261205') && pdfHas(mp, 'Total') && !/PENDING ONE/.test(mp.txt) && /Page 1 of/.test(mp.txt), mp && { name: mp.name, box: mp.box, t: (mp.txt.match(/\(([^()]{2,50})\) Tj/g) || []).slice(0, 12) });

    // an archived month picked in the page's own list moves the download month there
    const fol = await A.page.evaluate(async () => { const s = document.getElementById('sr-month'); s.value = '2026|Oct'; s.dispatchEvent(new Event('change')); const m = document.getElementById('sr-dl-month').value;
      const o = await __grab(() => srDownload('month', 'xlsx', null)); return { m, name: o && o.name, n: o && o.sheets[0].rows.filter(r => typeof r[0] === 'number').length, sheet: o && o.sheets[0].name }; });
    check('S1 picking an archived month in the Month list moves the download month to it; its archived supplies download', fol.m === '2026-10' && fol.name === 'FLOW_Supplies_2026-10.xlsx' && fol.n === 8 && fol.sheet === 'Supplies Oct 2026', fol);

    // the whole year
    const yx = await A.page.evaluate(async () => { const o = await __grab(() => srDownload('year', 'xlsx', null)); const k = _fyKpis(2026); o.fy = [k.totalV, k.totalM]; return o; });
    const sumS = yx && yx.sheets[0], supS = yx && yx.sheets[1];
    const sh = sumS ? sumS.rows.findIndex(r => r[0] === 'Month') : -1, srows = sh < 0 ? [] : sumS.rows.slice(sh + 1, sh + 13), stot = sh < 0 ? [] : sumS.rows[sh + 13];
    check('S1 Year Excel: a summary sheet with a line per month — historical months marked *, their supplies not counted — and the year total of the Bunker Quantity chart', yx && yx.name === 'FLOW_Supplies_2026.xlsx' && yx.sheets.length === 2 && sumS.name === 'Summary 2026' && supS.name === 'Supplies 2026' &&
      JSON.stringify(srows.map(r => r[0])) === JSON.stringify(['January *', 'February *', 'March *', 'April *', 'May *', 'June *', 'July *', 'August', 'September', 'October', 'November', 'December']) &&
      JSON.stringify(srows.map(r => r[1])) === JSON.stringify(['—', '—', '—', '—', '—', '—', 1, 6, 5, 8, 9, 9]) && srows[0][2] === 25805.705 && srows[0][3] === 2872.832 && srows[11][2] === DEC[0] &&
      stot[0] === 'Total 2026' && stot[1] === 38 && Math.abs(stot[2] - yx.fy[0]) < 0.002 && Math.abs(stot[3] - yx.fy[1]) < 0.002 && sumS.rows.some(r => /^\* Historical monthly total/.test(r[0])), { name: yx && yx.name, srows: srows.map(r => r.slice(0, 3)), stot, fy: yx && yx.fy });
    const caps = supS ? supS.rows.filter(r => /^(January|February|March|April|May|June|July|August|September|October|November|December) 2026/.test(r[0])).map(r => r[0]) : [];
    const subt = supS ? supS.rows.filter(r => /^Total /.test(r[2] || '')).map(r => [r[2], r[6], r[8]]) : [];
    check('S1 the supplies sheet lists the year month by month, each with its own numbering and subtotal', JSON.stringify(caps) === JSON.stringify(['July 2026 *', 'August 2026', 'September 2026', 'October 2026', 'November 2026', 'December 2026']) && subt.length === 6 && subt[5][0] === 'Total December' && subt[5][1] === DEC[0] && subt[5][2] === DEC[1] &&
      subt[1][0] === 'Total August' && subt[1][1] === sumOf(6, 7)[0] && supS.rows.filter(r => r[0] === 1).length === 6 && supS.rows.filter(r => typeof r[0] === 'number').length === 38 && supS.rows.some(r => r[2] === 'OLD TRADER' && r[6] === 492.686), { caps, subt });
    const yp = await A.page.evaluate(() => __grab(() => srDownload('year', 'pdf', null)));
    // the supply PDFs wear the report's one colour scheme: every fill and ink is a colour of that palette
    const off = await A.page.evaluate((txts) => { const pal = Object.values(_YP), bad = {};
      txts.forEach(t => (t.match(/(?:\d*\.?\d+ ){3}(?:rg|RG)\b/g) || []).forEach(m => { const c = m.split(' ').slice(0, 3).map(x => Math.round(Number(x) * 255));
        if (!pal.some(q => q.every((v, i) => Math.abs(v - c[i]) <= 2)) && !(c[0] === c[1] && c[1] === c[2])) bad[c.join(',')] = 1; }));
      return Object.keys(bad); }, [mp.txt, yp.txt]);
    check('S1 The supply PDFs use the report colours only (navy, blue and greys — no coloured section bands), with the FLOW mark and a running header', off.length === 0 && pdfHas(mp, 'FLOW') && pdfHas(mp, 'Bunker Planning System') &&
      (yp.txt.match(/\(Supply records .{1,6} 2026\) Tj/g) || []).length === yp.pages, { off, pages: yp.pages, heads: (yp.txt.match(/\(Supply records .{1,6} 2026\) Tj/g) || []).length });
    check('S1 Year PDF: the summary and every month, on several landscape pages', yp && yp.name === 'FLOW_Supplies_2026.pdf' && yp.head === '%PDF' && /^0 0 841\.8\d* 595\.2\d*$/.test(yp.box) && yp.pages >= 3 && /\(Summary .* 2026\) Tj/.test(yp.txt) && pdfHas(yp, 'January *') && pdfHas(yp, 'Total December') && pdfHas(yp, 'OLD TRADER') && pdfHas(yp, 'Total 2026'), yp && { name: yp.name, pages: yp.pages });
    await A.page.evaluate(() => _waitForSaveIdle());
    check('S1 downloading writes nothing to the cloud and raises no message', U.writes(db, 'user-operator').length === before && (await A.page.evaluate(() => __alerts.length)) === 0, { before, after: U.writes(db, 'user-operator').length });
    // a trader can download too
    const T = await openT(db, 'user-trader');
    const t = await T.page.evaluate(async () => { showPage('records'); const o = await __grab(() => srDownload('month', 'pdf', null)); return { page: document.getElementById('page-records').classList.contains('active'), name: o && o.name }; });
    check('S1 a trader who opens Saved Records can download as well', !t.page || t.name === 'FLOW_Supplies_2026-12.pdf', t);
  });

  await scenario(browser, 'S2 yearly performance report', '2026-12-30T08:00:00Z', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    const before = U.writes(db, 'user-operator').length;
    const card = await A.page.evaluate(() => { showPage('reports'); return { title: document.querySelector('#yp-card .yp-title').textContent, years: [...document.getElementById('yp-year').options].map(o => o.text), y: document.getElementById('yp-year').value, sum: document.getElementById('yp-summary').textContent,
      btns: [document.getElementById('yp-pdf-btn').textContent.trim(), document.getElementById('yp-xlsx-btn').textContent.trim()], tile: document.getElementById('rep-total-vlsfo').textContent }; });
    check('S2 Reports & Analytics has the Yearly performance report card: year, a one-line summary and two download buttons', card.title === 'Yearly performance report' && JSON.stringify(card.years) === '["2026"]' && card.y === '2026' && JSON.stringify(card.btns) === '["Download PDF","Download Excel"]' &&
      /^FY26: [\d,.]+ MT delivered · 38 deliveries recorded · 80% on time · 10,595 MT loaded$/.test(card.sum), card);
    const d = await A.page.evaluate(() => { const D = _ypData(2026), k = _fyKpis(2026); return { tot: [D.totalV, D.totalM], fy: [k.totalV, k.totalM], n: D.n, seedMonths: D.months.filter(x => x.seed).length, best: D.best && D.best.name, ports: D.ports.map(g => [g.key, g.n]), areas: D.areas.map(g => g.key), barges: D.barges.map(g => [g.key, g.n]),
      tim: D.tim, timing: D.timing.map(x => [x.name, x.within, x.before, x.after, x.disputes]), nomAct: D.nomAct.map(x => [x.grade, x.n]), vessels: D.vessels.length, repeat: D.repeat, sts: D.sts, mix: D.mix, agents: D.agents, noAgent: D.noAgent,
      load: D.load, loadMonths: D.loadMonths.map(x => [x.name, x.n]), loadSup: D.loadSup.map(g => [g.key, g.n]), loadTerm: D.loadTerm.map(g => g.key), deals: D.deals.map(x => [x.supplier, x.grade, x.bought, x.lifted, x.left, x.status]) }; });
    check('S2 quantities are the Bunker Quantity series (January onward, 7 historical months); 38 deliveries recorded one by one', d.tot[0] === d.fy[0] && d.tot[1] === d.fy[1] && d.n === 38 && d.seedMonths === 7 && d.best === 'February', { tot: d.tot, fy: d.fy, n: d.n, best: d.best });
    check('S2 deliveries by port, anchorage and barge', JSON.stringify(d.ports.map(x => x[0]).sort()) === '["Fujairah","Khor Fakkan"]' && d.ports.reduce((s, x) => s + x[1], 0) === 38 && JSON.stringify(d.areas.slice().sort()) === '["FUJ-A","KFK-A"]' &&
      JSON.stringify(d.barges.map(x => x[0]).sort()) === '["FNSA 10","FNSA 11"]' && d.barges.reduce((s, x) => s + x[1], 0) === 38, { ports: d.ports, areas: d.areas, barges: d.barges });
    check('S2 laycan performance and disputes from the Delivery Log, month by month', JSON.stringify(d.timing) === JSON.stringify([['August', 3, 1, 1, 1], ['September', 3, 1, 1, 0], ['October', 5, 1, 2, 1], ['November', 6, 1, 2, 1], ['December', 6, 1, 1, 2]]) &&
      d.tim.within === 23 && d.tim.before === 5 && d.tim.after === 7 && d.tim.disputes === 5 && d.tim.all === 35, { timing: d.timing, tim: d.tim });
    check('S2 nominated vs actual, vessels, ship-to-ship and grade mix; agents are not in the report', JSON.stringify(d.nomAct) === '[["VLSFO",37],["LSMGO",17]]' && d.vessels === 9 && d.repeat === 8 && d.sts === 1 && d.mix.v + d.mix.m + d.mix.both === 38 && d.mix.both === 17 && d.mix.m === 0 &&
      d.agents === undefined && d.noAgent === undefined, { nomAct: d.nomAct, vessels: d.vessels, repeat: d.repeat, sts: d.sts, mix: d.mix, agents: d.agents, noAgent: d.noAgent });
    check('S2 cargo loaded by month, supplier and terminal (BL quantities), and the loading deals with what is left to lift', d.load.n === 5 && d.load.v === 9896 && d.load.m === 699 && JSON.stringify(d.loadMonths) === '[["October",1],["November",2],["December",2]]' &&
      JSON.stringify(d.loadSup) === '[["ARAMCO",3],["FOT (no deal)",1],["Vitol",1]]' && JSON.stringify(d.loadTerm) === '["VTTI","FOT","FOTT"]' &&
      JSON.stringify(d.deals) === JSON.stringify([['ARAMCO', 'VLSFO', 12000, 8997, 3003, 'Open'], ['Vitol', 'LSMGO', 1500, 699, 801, 'Closed']]), { load: d.load, loadMonths: d.loadMonths, loadSup: d.loadSup, loadTerm: d.loadTerm, deals: d.deals });
    check('S2 the report has no section about missing details of the records and none about agents', await A.page.evaluate(() => { const d = _ypDoc(2026); return d.D.complete === undefined && d.sheets[0].sections.length === 12 && !d.sheets[0].sections.some(x => /complete|agent/i.test(x.t)) && !d.sheets[0].sections.some(x => x.cols.some(c => /agent/i.test(c.t))); }));

    const pdf = await A.page.evaluate(() => __grab(() => ypDownload('pdf', document.getElementById('yp-pdf-btn'))));
    // section titles as they are written in the PDF (the dash and the brackets are encoded there)
    const titles = [/\(1\. Quantity delivered, month by month\) Tj/, /\(2\. Deliveries\) Tj/, /\(3\. By port\) Tj/, /\(4\. By anchorage\) Tj/, /\(5\. By barge\) Tj/, /\(6\. Laycan performance and disputes /, /\(7\. Nominated and actual quantity\) Tj/, /\(8\. Vessels /,
      /\(9\. Cargo loaded, month by month\) Tj/, /\(10\. Cargo loaded, by supplier\) Tj/, /\(11\. Cargo loaded, by terminal\) Tj/, /\(12\. Loading deals of 2026\) Tj/];
    const plain = pdf ? pdf.txt : '';
    check('S2 Download PDF: a portrait A4 report named after the year with all 12 sections and nothing about how complete the records are or about agents', pdf && !/How complete/.test(plain) && !/Agent/i.test(plain) && pdf.name === 'FLOW_Yearly_Performance_2026.pdf' && pdf.head === '%PDF' && /^0 0 595\.2\d* 841\.8\d*$/.test(pdf.box) && pdf.pages >= 3 && titles.every(t => t.test(plain)),
      pdf && { name: pdf.name, box: pdf.box, pages: pdf.pages, missing: titles.filter(t => !t.test(plain)).map(String) });
    check('S2 the PDF opens with the tiles and the highlights, and carries the figures', pdfHas(pdf, 'TOTAL MT') && pdfHas(pdf, 'ON TIME') && pdfHas(pdf, '80%') && pdfHas(pdf, 'DELIVERIES') && pdfHas(pdf, '38') && /Busiest month: February/.test(plain) && /of 35 logged deliveries were on time/.test(plain) &&
      pdfHas(pdf, 'January *') && pdfHas(pdf, '25,805.705') && pdfHas(pdf, 'Khor Fakkan') && pdfHas(pdf, 'FNSA 10') && pdfHas(pdf, 'ARAMCO') && pdfHas(pdf, '3,003') && !pdfHas(pdf, 'Deal done date') && /year to date/.test(plain), (plain.match(/\(([^()]{2,70})\) Tj/g) || []).slice(0, 16));
    // the PDF is a designed report: a cover, an executive summary, charts in the sections, a running header and page numbers
    const look = await A.page.evaluate(() => { const d = _ypDoc(2026), S = d.sheets[0].sections; return { viz: S.map(x => (x.viz || []).map(v => v.type).join('+')), colours: [...new Set(S.map(x => x.c.join(',')))], bars: S.map(x => x.cols.filter(c => c.bar).map(c => c.t).join('+')),
      months: S[0].viz[0].cats, v: S[0].viz[0].series.map(x => [x.name, x.vals.length, x.vals[0]]), lay: S[5].viz[1].series.map(x => [x.name, x.vals]), mix: S[1].viz[1].parts.map(x => [x.l, x.n]) }; });
    check('S2 the PDF has a cover (title, year, period, four headline figures) and an executive summary with the key findings', /\(Yearly Performance\) Tj/.test(plain) && /\(Bunker Planning System\) Tj/.test(plain) && /\(FY26 .* YEAR TO DATE\) Tj/.test(plain) && pdfHas(pdf, 'DELIVERED') && pdfHas(pdf, 'CARGO LOADED') && pdfHas(pdf, '10,595 MT') &&
      pdfHas(pdf, 'Executive summary') && pdfHas(pdf, 'Key findings') && pdf.pages >= 5, { pages: pdf.pages });
    check('S2 the sections carry charts: quantity per month (VLSFO / LSMGO columns), deliveries (figures, grade split, per month), laycan (figures and columns), nominated against actual, cargo loaded per month', JSON.stringify(look.viz) === JSON.stringify(['cols', 'cards+seg+cols', '', '', '', 'cards+cols', 'pairs', '', 'cols', '', '', '']) &&
      JSON.stringify(look.months) === JSON.stringify(['Jan*', 'Feb*', 'Mar*', 'Apr*', 'May*', 'Jun*', 'Jul*', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']) && JSON.stringify(look.v) === JSON.stringify([['VLSFO', 12, 25805.705], ['LSMGO', 12, 2872.832]]) &&
      JSON.stringify(look.lay) === JSON.stringify([['Within laycan', [3, 3, 5, 6, 6]], ['Before laycan', [1, 1, 1, 1, 1]], ['After laycan', [1, 1, 2, 2, 1]]]) && JSON.stringify(look.mix) === JSON.stringify([['VLSFO only', 21], ['Both grades', 17], ['LSMGO only', 0]]) &&
      pdfHas(pdf, 'Grades per delivery') && pdfHas(pdf, 'Deliveries per month') && pdfHas(pdf, 'Logged deliveries per month') && pdfHas(pdf, 'Nominated') && pdfHas(pdf, 'Jan*') && pdfHas(pdf, '30K'), look);
    check('S2 one colour scheme throughout, shares and progress drawn as bars in the tables, and every page after the cover numbered', look.colours.length === 1 && JSON.stringify(look.bars) === JSON.stringify(['Share', '', 'Share', 'Share', 'Share', '', '', 'Share', 'Share', 'Share', 'Share', 'Lifted %']) &&
      new RegExp('\\(Page 2 of ' + pdf.pages + '\\) Tj').test(plain) && new RegExp('\\(Page ' + pdf.pages + ' of ' + pdf.pages + '\\) Tj').test(plain) && !/\(Page 1 of/.test(plain) && /\(Yearly performance report 2026\) Tj/.test(plain), { colours: look.colours, bars: look.bars });
    const xl = await A.page.evaluate(() => __grab(() => ypDownload('xlsx', null)));
    const xr = xl && xl.sheets[0] ? xl.sheets[0].rows : [];
    const cap = xr.map(r => r[0]).filter(v => /^\d+\. /.test(String(v)));
    check('S2 Download Excel: one sheet with the same 12 sections (no agents), the tiles and the highlights', xl && xl.name === 'FLOW_Yearly_Performance_2026.xlsx' && xl.sheets.length === 1 && xl.sheets[0].name === 'Performance 2026' && cap.length === 12 && cap[0] === '1. Quantity delivered, month by month' && cap[8] === '9. Cargo loaded, month by month' && cap[11] === '12. Loading deals of 2026' && !xr.some(r => /^agent/i.test(String(r[0]))) &&
      xr.some(r => /^Total MT: .* ·   On time: 80%$/.test(r[0])) && xr.some(r => /Busiest month: February/.test(r[0])) && xr.some(r => r[0] === 'January *' && r[1] === '—' && r[2] === 25805.705) && xr.some(r => r[0] === 'Total 2026' && r[1] === 38) &&
      xr.some(r => r[0] === 'ARAMCO' && r[5] === 3003 && r[6] === '75%' && r[7] === 'Open') && !xr.some(r => r[0] === 'Deal done date' || /How complete/.test(String(r[0]))), { name: xl && xl.name, cap, rows: xr.slice(0, 6) });
    await A.page.evaluate(() => _waitForSaveIdle());
    check('S2 the report writes nothing to the cloud and raises no message', U.writes(db, 'user-operator').length === before && (await A.page.evaluate(() => __alerts.length)) === 0, { before, after: U.writes(db, 'user-operator').length });
  });

  await scenario(browser, 'S3 the next year', '2027-02-10T08:00:00Z', async (openT) => {
    const db = H.createDb({ workspace: seed([mk('j1', 2027, 0, 12, 1), mk('j2', 2027, 1, 3, 2)]), realtime: false });
    const A = await openT(db);
    const r = await A.page.evaluate(async () => { showPage('reports'); const sel = document.getElementById('yp-year'); const years = [...sel.options].map(o => o.text), y = sel.value, sumNow = document.getElementById('yp-summary').textContent;
      const d27 = _ypDoc(2027); sel.value = '2026'; sel.dispatchEvent(new Event('change')); const sum26 = document.getElementById('yp-summary').textContent; const d26 = _ypDoc(2026);
      showPage('records'); return { years, y, sumNow, sum26, sub27: d27.sub, sub26: d26.sub, n27: d27.D.n, seed27: d27.D.anySeed, lines27: d27.lines, m1: d27.sheets[0].sections[0].rows.map(x => x[0]), note27: d27.sheets[0].sections[0].note,
        dlM: [...document.getElementById('sr-dl-month').options].map(o => o.text).slice(0, 3), dlMv: document.getElementById('sr-dl-month').value, dlY: [...document.getElementById('sr-dl-year').options].map(o => o.text), dlYv: document.getElementById('sr-dl-year').value }; });
    check('S3 in 2027 both years are offered, the new one picked: all its months are live (no *), counted from January, compared with 2026', JSON.stringify(r.years) === '["2027","2026"]' && r.y === '2027' && /^FY27: .* · 2 deliveries recorded/.test(r.sumNow) && r.n27 === 2 && r.seed27 === false &&
      JSON.stringify(r.m1) === '["January","February"]' && !r.note27 && /year to date/.test(r.sub27) && r.lines27.some(t => /^Down [\d.]+% on 2026 /.test(t)), r);
    const early = await A.page.evaluate(async () => { showPage('reports'); const sel = document.getElementById('yp-year'); sel.value = '2027'; sel.dispatchEvent(new Event('change')); const a = await __grab(() => ypDownload('pdf', null));
      sel.value = '2026'; sel.dispatchEvent(new Event('change')); const b = await __grab(() => ypDownload('pdf', null)); showPage('records'); return { a: a && [a.name, a.pages, /\(FY27 .* YEAR TO DATE\) Tj/.test(a.txt), /\(Feb\) Tj/.test(a.txt)], b: b && [b.name, b.pages, /\(FY26 .* FULL YEAR\) Tj/.test(b.txt), /\(January to December 2026\) Tj/.test(b.txt)] }; });
    check('S3 the PDF of a year that has only just begun still draws (few months, few deliveries); the earlier year\'s cover says full year', early.a && early.a[0] === 'FLOW_Yearly_Performance_2027.pdf' && early.a[1] >= 3 && early.a[2] && early.a[3] && early.b && early.b[0] === 'FLOW_Yearly_Performance_2026.pdf' && early.b[2] && early.b[3], early);
    check('S3 2026 is then a full-year report (January to December 2026)', /^FY26: .* · 38 deliveries recorded/.test(r.sum26) && /January to December 2026/.test(r.sub26) && !/year to date/.test(r.sub26), { sum26: r.sum26, sub26: r.sub26 });
    check('S3 the Saved Records download bar follows: this month and this year picked, the earlier ones still listed', JSON.stringify(r.dlM) === JSON.stringify(['February 2027', 'January 2027', 'December 2026']) && r.dlMv === '2027-02' && JSON.stringify(r.dlY) === '["2027","2026"]' && r.dlYv === '2027', { dlM: r.dlM, dlMv: r.dlMv, dlY: r.dlY, dlYv: r.dlYv });
  });

  await scenario(browser, 'S4 a historical month with its deliveries recorded', '2026-12-30T08:00:00Z', async (openT) => {
    // January's deliveries are all there (they add up to its historical total): no "*"; February has none; July's one old row does not add up
    const p = seed();
    p.state.archives[2026].Jan = { year: 2026, month: 0, archivedAt: iso(2026, 11, 30), records: [
      mk('h1', 2026, 0, 4, 0, { vlsfoNom: 20000, vlsfoAct: 19805.705, mgoNom: 2900, mgoAct: 2872.832, bdnV: '10380', bdnM: '10381', checklistUid: undefined }),
      mk('h2', 2026, 0, 9, 0, { vlsfoNom: 6100, vlsfoAct: 6000, mgoNom: 0, mgoAct: 0, bdnV: '10396 / 10397', bdnM: '', bdnDateM: '', checklistUid: undefined })] };
    const db = H.createDb({ workspace: p, realtime: false });
    const A = await openT(db);
    const r = await A.page.evaluate(async () => { showPage('records'); const D = _ypData(2026), y = _supYearDoc(2026), d = _ypDoc(2026);
      const mo = await __grab(() => { document.getElementById('sr-dl-month').value = '2026-01'; return srDownload('month', 'xlsx', null); });
      const ser = getMonthlyQuantitySeries(2026), k = _fyKpis(2026);
      showPage('reports'); refreshReports();
      const tiles0 = [document.getElementById('rep-ops-count').textContent, document.getElementById('rep-ops-sub').textContent, document.getElementById('rep-avg-vol').textContent];
      // every historical month itemised: February–June and July get deliveries that add up to their totals too
      Object.keys(FY26_SEED_MONTHLY_QTY).map(Number).forEach((m) => { const q = FY26_SEED_MONTHLY_QTY[m]; if (m < 1 || m >= FY26_LIVE_FROM_MONTH) return; const d = '2026-' + String(m + 1).padStart(2, '0') + '-1';
        const one = (i, v, g) => ({ id: 'full' + m + i, vessel: 'FULL ' + m + i, supplied: true, supplyDate: d + i + 'T08:00:00.000Z', dateStr: '1' + i + ' ' + MO[m] + ' 2026', barge: 'FNSA 10', area: 'FUJ A — Fujairah Anchorage', areaCode: 'FUJ-A', vlsfoNom: v, vlsfoAct: v, mgoNom: g, mgoAct: g, bdnV: 'F' + m + i, bdnM: '' });
        // July is kept the way FLOW's oldest archive is: rows with the shown date and quantities only (name, vQ, mQ — no supply date)
        const old = (i, v, g) => ({ name: 'OLD ' + i, vQ: v, mQ: g, dateStr: '1' + i + ' Jul 2026  08:00', bargeLabel: 'FNSA 10', area: 'FUJ A — Fujairah Anchorage', areaCode: 'FUJ-A', agent: '', notes: '', spec: '', fromArchive: true });
        const mk2 = m === 6 ? old : one;
        _archives[2026][MO[m]] = { year: 2026, month: m, archivedAt: '2026-12-30T00:00:00.000Z', records: [mk2(0, 1000, 0), mk2(1, Math.round((q.fo - 1000) * 1000) / 1000, q.mgo)] }; });
      refreshReports();
      const kf = _fyKpis(2026), tiles1 = [document.getElementById('rep-ops-count').textContent, document.getElementById('rep-ops-sub').textContent, document.getElementById('rep-avg-vol').textContent];
      const full = { tiles0, tiles1, ops: kf.ops, rows: [0,1,2,3,4,5,6,7,8,9,10,11].reduce((a, m) => a + getMonthlyRows(m, 2026).length, 0), avg: Math.round((kf.avgV + kf.avgM) * kf.ops * 1000) / 1000, tot: Math.round((kf.totalV + kf.totalM) * 1000) / 1000, same: kf.totalV === k.totalV && kf.totalM === k.totalM, seedLeft: _ypData(2026).months.filter(x => x.seed).length };
      return { full, k0: [k.ops, k.countFrom], seed: D.months.map(x => x.seed), n: D.months.slice(0, 3).map(x => x.n), total: D.n, sum: y.sheets[0].sections[0].rows.slice(0, 3).map(x => x.slice(0, 3)), caps: y.sheets[1].sections.map(x => x.t).slice(0, 2), cats: d.sheets[0].sections[0].viz[0].cats.slice(0, 3),
        s1: d.sheets[0].sections[0].rows.slice(0, 2).map(x => x.slice(0, 2)), months: [...document.getElementById('sr-month').options].map(o => o.text).filter(t => /Jan 2026/.test(t)), dl: [...document.getElementById('sr-dl-month').options].map(o => o.text).slice(-2),
        rows: mo.sheets[0].rows.filter(x => typeof x[0] === 'number').map(x => [x[1], x[6], x[9]]), jan: [ser[0].fo, ser[0].mgo, ser[0].live], fy: [k.totalV, D.totalV], bdn: ['10396', '10397'].map(q => _bdnSearch(q).length) }; });
    check('S4 a historical month whose recorded deliveries add up to its total is no longer marked "*": the month is counted and listed like any other', JSON.stringify(r.seed) === JSON.stringify([false, true, true, true, true, true, true, false, false, false, false, false]) && JSON.stringify(r.n) === '[2,0,0]' && r.total === 40 &&
      JSON.stringify(r.sum) === JSON.stringify([['January', 2, 25805.705], ['February *', null, 32249.945], ['March *', null, 9508.502]]) && JSON.stringify(r.caps) === JSON.stringify(['January 2026', 'July 2026 *']) && JSON.stringify(r.cats) === JSON.stringify(['Jan', 'Feb*', 'Mar*']) &&
      JSON.stringify(r.s1) === JSON.stringify([['January', 2], ['February *', null]]), r);
    check('S4 that month shows in Saved Records and the downloads with its deliveries; the totals stay the historical figures; a delivery with two BDN numbers is found by either', r.months.length === 1 && /archived \(2\)/.test(r.months[0]) && r.dl[1] === 'January 2026' &&
      JSON.stringify(r.rows) === JSON.stringify([['04 Jan 2026', 19805.705, '10380'], ['09 Jan 2026', 6000, '10396 / 10397']]) && JSON.stringify(r.jan) === '[25805.705,2872.832,false]' && r.fy[0] === r.fy[1] && JSON.stringify(r.bdn) === '[1,1]', r);
    check('S4 Reports & Analytics: the number of deliveries and the average per delivery stay blank while a historical month is a total only, and show for the whole year once every month has its deliveries recorded — the quantities do not change',
      r.k0[0] === null && r.k0[1] === 2027 && r.full.tiles0[0] === '—' && /Counted from January 2027/.test(r.full.tiles0[1]) && r.full.tiles0[2] === '—' &&
      r.full.ops === r.full.rows && r.full.ops > 14 && r.full.tiles1[0] === String(r.full.ops) && /Completed deliveries/.test(r.full.tiles1[1]) && /MT/.test(r.full.tiles1[2]) && r.full.avg === r.full.tot && r.full.same && r.full.seedLeft === 0, { k0: r.k0, full: r.full });
  });

  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
