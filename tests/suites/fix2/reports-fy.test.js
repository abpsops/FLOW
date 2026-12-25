/* Reports & Analytics tiles = the Bunker Quantity chart.
   • Total VLSFO / LSMGO Delivered show the current FY from January — the same series as the
     Bunker Quantity chart, the historical Jan–Jul 2026 figures included — so the tiles and
     the chart's Total FO / Total MGO are one number (they used to add up the saved records
     only, which left the historical months out)
   • the number of deliveries and the average per delivery are blank in 2026 (the historical
     months have quantities but no delivery records) and count from January 2027: that
     year's completed deliveries only
   • the Download Analytics header carries the same figures
   node suites/fix2/reports-fy.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
function payload() {
  const p = U.seedPayload();
  const rec = (id, date, v, m, extra) => Object.assign({ id, vessel: 'REC ' + id, supplied: true, supplyDate: date, savedAt: date, vlsfoAct: v, mgoAct: m, barge: 'Barge 1', area: 'FUJ-A' }, extra || {});
  p.records = [
    rec('jul26', '2026-07-14T08:00:00Z', 5000, 50),    // July 2026 is a historical month — its figure comes from the seed, not from records
    rec('aug26', '2026-08-10T08:00:00Z', 1000, 100),
    rec('nov26', '2026-11-03T08:00:00Z', 500.5, 20.25),
    rec('drf26', '2026-11-04T08:00:00Z', 900, 90, { supplied: false }), // a draft: not delivered
    rec('jan27', '2027-01-20T08:00:00Z', 2222, 22),
    rec('feb27', '2027-02-02T08:00:00Z', 778, 0),
    rec('feb27b', '2027-02-09T08:00:00Z', 0, 60),
    rec('drf27', '2027-02-10T08:00:00Z', 400, 40, { supplied: false }),
  ];
  return p;
}
const probe = () => (async () => {
  const o = document.getElementById('flow-welcome-overlay'); if (o) o.remove();
  showPage('reports'); refreshReports();
  await new Promise(r => setTimeout(r, 400));
  const t = id => document.getElementById(id).textContent.trim();
  const tiles = [...document.querySelectorAll('#rep-monthly-qty-summary > div')].map(d => [...d.children].map(c => c.textContent.trim()));
  const seed = FY_SEED_BY_YEAR[new Date().getFullYear()];
  const sum = k => seed ? Object.keys(seed.months).reduce((s, m) => s + seed.months[m][k], 0) : 0;
  // the header of the Download Analytics page, without opening a window or loading the charts plugin
  let html = '';
  const oSave = window._flowSaveOrShareBlob, oLoad = window._loadChartDataLabels;
  window._loadChartDataLabels = async () => { throw new Error('not loaded in the test'); }; // charts are drawn without labels
  window._flowSaveOrShareBlob = async blob => { html = await blob.text(); };
  try { await downloadAnalyticsReport(); } catch (e) { html += ' ERR ' + e.message; }
  window._flowSaveOrShareBlob = oSave; window._loadChartDataLabels = oLoad;
  const tmp = document.createElement('div'); tmp.innerHTML = html.replace(/<img[^>]*>/g, '');
  return {
    year: new Date().getFullYear(), v: t('rep-total-vlsfo'), m: t('rep-total-lsmgo'), vSub: t('rep-total-vlsfo-sub'), mSub: t('rep-total-lsmgo-sub'),
    ops: t('rep-ops-count'), opsSub: t('rep-ops-sub'), avg: t('rep-avg-vol'), avgV: t('rep-avg-vlsfo'), avgM: t('rep-avg-mgo'),
    chartFO: (tiles[0] || [])[1], chartMGO: (tiles[1] || [])[1], seedFO: sum('fo'), seedMGO: sum('mgo'),
    f: [1500.5, 120.25, 3000, 82, 1000, 82 / 3, 1000 + 82 / 3].map(n => fmtMT(n)), fSeed: [fmtMT(sum('fo') + 1500.5), fmtMT(sum('mgo') + 120.25)],
    meta: (tmp.querySelector('.meta') || {}).textContent || html.slice(0, 200),
    kpis: [...tmp.querySelectorAll('.kpi')].map(k => [...k.children].map(c => c.textContent.trim())),
  };
})();

(async () => {
  const browser = await U.H.launch();
  for (const [label, iso] of [['2026', '2026-12-25T10:00:00+04:00'], ['2027', '2027-02-15T10:00:00+04:00']]) {
    const db = U.H.createDb({ workspace: payload() });
    const app = await U.open(browser, db, 'user-operator', { beforeLoad: (ctx, page) => page.clock.setSystemTime(new Date(iso)) });
    const r = await app.page.evaluate(probe);
    check('R' + label + ' the page clock reads ' + label, String(r.year) === label, r.year);
    if (label === '2026') {
      check('R2026 Total VLSFO / LSMGO = historical Jan–Jul + the delivered records from August (a July record and a draft add nothing)', r.v === r.fSeed[0] + ' MT' && r.m === r.fSeed[1] + ' MT' && r.seedFO > 90000, r);
      check('R2026 the tiles show the same figures as the Bunker Quantity chart (Total FO / Total MGO)', r.v === r.chartFO + ' MT' && r.m === r.chartMGO + ' MT', r);
      check('R2026 the tiles say which period: FY26, January onward', r.vSub === 'MT — FY26, January onward' && r.mSub === r.vSub, r);
      check('R2026 the number of deliveries is blank, counted from January 2027', r.ops === '—' && r.opsSub === 'Counted from January 2027', r);
      check('R2026 the average per delivery is blank too', r.avg === '—' && r.avgV === '—' && r.avgM === '—', r);
      check('R2026 Download Analytics: same totals, deliveries blank, period FY26', /Deliveries: —/.test(r.meta) && /Period: FY26 — January onward/.test(r.meta) && r.kpis[0][1] === r.v && r.kpis[1][1] === r.m && r.kpis[2][1] === '—' && r.kpis[2][2] === 'Counted from January 2027' && r.kpis[3][1] === '—', { meta: r.meta, kpis: r.kpis });
    } else {
      check('R2027 Total VLSFO / LSMGO = this year\'s delivered records from January (nothing of 2026, no draft)', r.v === r.f[2] + ' MT' && r.m === r.f[3] + ' MT' && r.seedFO === 0, r);
      check('R2027 the tiles show the same figures as the Bunker Quantity chart', r.v === r.chartFO + ' MT' && r.m === r.chartMGO + ' MT', r);
      check('R2027 the tiles say FY27, January onward', r.vSub === 'MT — FY27, January onward', r);
      check('R2027 deliveries are counted from January 2027: 3 completed', r.ops === '3' && r.opsSub === 'Completed deliveries — FY27', r);
      check('R2027 average per delivery from this year\'s figures', r.avgV === r.f[4] + ' MT' && r.avgM === r.f[5] + ' MT' && r.avg === r.f[6] + ' MT', r);
      check('R2027 Download Analytics: same totals, 3 deliveries, period FY27', /Deliveries: 3/.test(r.meta) && /Period: FY27 — January onward/.test(r.meta) && r.kpis[0][1] === r.v && r.kpis[1][1] === r.m && r.kpis[2][1] === '3' && r.kpis[3][1] === r.avgV, { meta: r.meta, kpis: r.kpis });
    }
    const errs = U.realErrors(app);
    check('R' + label + ' no page errors', errs.length === 0, errs);
    await app.ctx.close();
  }
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
