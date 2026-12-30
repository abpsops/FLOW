/* ══════════════════════════════════════════════════════
   SUPPLY DOWNLOADS (Saved Records) and the YEARLY PERFORMANCE REPORT
   (Reports & Analytics) — Excel and PDF, in the reports' look (_REP).

   Supply downloads: every completed supply of one month, or of one year
   month by month, with the details FLOW holds for it. A month is the
   month the Monthly Report files the supply under (its supply date), from
   the saved records and the archived months alike, so the totals agree
   with the Monthly Report and the Bunker Quantity chart.

   Yearly performance report: one calendar year, built from what FLOW
   already holds — nothing is typed in for it. Volumes per month (the
   Bunker Quantity series, historical months included), deliveries, ports,
   barges, laycan performance and disputes (Delivery Log), nominated vs
   actual, vessels, agents, cargo loaded and loading deals, and how
   complete the records are.

   Both are described as a "document" (title, tiles, notes, sections of
   rows) and drawn by one PDF writer and one Excel writer below.
   ══════════════════════════════════════════════════════ */
const _YR_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const _YR_SEED_NOTE = '* Historical monthly total, entered before FLOW tracked each delivery; supplies are listed where FLOW has them.';
function _yrR3(n) { return Math.round((Number(n) || 0) * 1000) / 1000; }
// A month FLOW shows from a historical total (entered before each delivery was tracked) is marked
// "*" in the reports — unless its deliveries are all recorded after all, i.e. they add up to that total.
function _yrSeedOnly(q, recs) {
  if (q.live) return false;
  if (!recs.length) return true;
  const v = recs.reduce(function(a, r) { return a + _recActQty(r, 'v'); }, 0), m = recs.reduce(function(a, r) { return a + _recActQty(r, 'm'); }, 0);
  return Math.abs(v - q.fo) > 0.5 || Math.abs(m - q.mgo) > 0.5;
}
function _yrPct(part, whole) { return whole > 0 ? (Math.round(part / whole * 1000) / 10) + '%' : '—'; }

/* ── The document writers ──────────────────────────────────────────
   doc: { title, sub, file, footer, landscape, tiles: [{ l, v, c, lt }], lines: [text],
          sheets: [{ name, sections: [section] }] }
   section: { t, c, lt, cols: [{ t, w (share of the width), x (Excel width), k: 'mt' | 'int' | '' , b }],
              rows: [[…]], totals: […] | null, empty, note }
   A 'mt' / 'int' cell holds a number (null = nothing to show). */
function _repDocCell(col, v) {
  if (col.k === 'mt') return v === null || v === undefined || v === '' ? '—' : _mtStr(v);
  if (col.k === 'int') return v === null || v === undefined || v === '' ? '—' : String(v);
  return v === null || v === undefined || v === '' ? '—' : String(v);
}
// A list document (the supply downloads) in the report look: a navy title band, figure cards, then
// each section under its heading as a quiet table; a running header and page numbers.
async function _repDocPdf(doc) {
  const jsPDF = await _loadJsPDF();
  const pdf = new jsPDF({ orientation: doc.landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const K = _ypKit(pdf, 14, 23, 17), C = _YP, W = K.W, H = K.H, M = K.M, tw = K.tw;
  K.fill(C.navy); pdf.rect(0, 0, W, 25, 'F'); K.fill(C.blue); pdf.rect(0, 25, W, 1.4, 'F');
  K.font(1, 15); K.fit(doc.title, tw - 30, 15, 10); K.ink(C.white); pdf.text(doc.title, M, 12.2);
  K.font(0, 8.5); K.ink(C.coverSub); pdf.text(doc.sub, M, 18.8, { maxWidth: tw - 30 });
  K.font(1, 12); K.ink(C.white); pdf.text('FLOW', W - M, 12.2, { align: 'right' });
  K.font(0, 7); K.ink(C.coverSub); pdf.text('Bunker Planning System', W - M, 16.6, { align: 'right' });
  K.y = 33;
  if (doc.tiles && doc.tiles.length) K.cards({ list: doc.tiles });
  doc.sheets.forEach(function(sh) {
    sh.sections.forEach(function(s) { K.heading(s.t, 30); K.table(s); if (s.note) K.note(s.note); });
  });
  const pages = pdf.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    K.font(0, 8); K.ink(C.muted); K.stroke(C.line, 0.2);
    if (i > 1) {
      K.font(1, 8.5); K.ink(C.navy); pdf.text('FLOW', M, 12);
      const fx = M + pdf.getTextWidth('FLOW') + 2.5;
      K.font(0, 8); K.ink(C.muted); pdf.text(doc.title, fx, 12); pdf.line(M, 15.5, W - M, 15.5);
    }
    pdf.line(M, H - 11.5, W - M, H - 11.5);
    pdf.text(doc.footer, M, H - 7.2); pdf.text('Page ' + i + ' of ' + pages, W - M, H - 7.2, { align: 'right' });
  }
  await _flowSaveOrShareBlob(pdf.output('blob'), doc.file + '.pdf');
}
async function _repDocExcel(doc) {
  const ExcelJS = await _loadExcelJS();
  const wb = new ExcelJS.Workbook();
  doc.sheets.forEach(function(sh, si) {
    const n = Math.max.apply(null, sh.sections.map(function(s) { return s.cols.length; }).concat([4]));
    const ws = wb.addWorksheet(sh.name);
    const widths = [];
    sh.sections.forEach(function(s) { s.cols.forEach(function(c, i) { widths[i] = Math.max(widths[i] || 0, c.x || Math.max(9, Math.round(c.w * 120))); }); });
    ws.columns = Array.from({ length: n }, function(_, i) { return { width: widths[i] || 12 }; });
    const k = _repXlKit(ws, n);
    k.band(doc.title, doc.sub);
    if (si === 0 && doc.tiles && doc.tiles.length) { k.merge(doc.tiles.map(function(t) { return t.l + ': ' + t.v; }).join('   ·   '), { bold: true, size: 11, color: { argb: _repArgb(_REP.navy) } }, _REP.zebra, 22); k.gap(); }
    if (si === 0 && doc.lines && doc.lines.length) { doc.lines.forEach(function(t) { const c = k.merge(t, { size: 10, color: { argb: _repArgb(_REP.ink) } }); c.alignment = { vertical: 'middle', indent: 1, wrapText: true }; }); k.gap(); }
    sh.sections.forEach(function(s) {
      k.caption(s.t, s.c, s.lt);
      k.header(s.cols.map(function(c) { return c.t + (c.k === 'mt' ? ' (MT)' : ''); }), s.c);
      if (!s.rows.length) k.empty(s.empty || 'None.');
      const cell = function(v, i) { const c = s.cols[i]; return (c.k === 'mt' || c.k === 'int') ? (v === null || v === undefined || v === '' ? '—' : (c.k === 'mt' ? _yrR3(v) : Number(v))) : (v === null || v === undefined || v === '' ? '—' : v); };
      s.rows.forEach(function(row) {
        const r = k.line(row.map(cell), 1);
        s.cols.forEach(function(c, i) {
          const x = r.getCell(i + 1);
          if (c.b) x.font = Object.assign({}, x.font, { bold: true });
          x.alignment = { horizontal: c.k === 'mt' || c.k === 'int' || c.r ? 'right' : (c.t === '#' ? 'center' : 'left'), vertical: 'middle', wrapText: !!c.wrap };
        });
      });
      if (s.totals && s.rows.length) {
        const r = k.line(s.totals.map(function(v, i) { return v === '' ? '' : cell(v, i); }), 1, { bold: true, bg: s.lt });
        s.cols.forEach(function(c, i) { r.getCell(i + 1).alignment = { horizontal: c.k === 'mt' || c.k === 'int' || c.r ? 'right' : 'left', vertical: 'middle' }; });
      }
      if (s.note) k.merge(s.note, { size: 9, color: { argb: _repArgb(_REP.muted) } });
      k.gap();
    });
  });
  const buf = await wb.xlsx.writeBuffer();
  await _flowSaveOrShareBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), doc.file + '.xlsx');
}
async function _repDocBusy(btn, what, fn) {
  const label = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = 'Preparing…'; }
  await new Promise(function(r) { setTimeout(r, 0); });
  try { await fn(); }
  catch (err) { alert('Could not create the ' + what + ': ' + ((err && err.message) || err)); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
}

/* ── Supply downloads (Saved Records) ────────────────────────────── */
// Completed supplies of a year (mon = 0–11 for one month) in date order — the records the
// Monthly Report counts, live and archived.
function _supRecsOf(yr, mon) {
  return _getAllReportRecords().filter(function(r) {
    if (!r || !r.supplyDate || r.supplied !== true) return false;
    const d = _parseDateLocal(r.supplyDate);
    return !isNaN(d.getTime()) && d.getFullYear() === yr && (mon === null || mon === undefined || d.getMonth() === mon);
  }).sort(function(a, b) { return _parseDateLocal(a.supplyDate) - _parseDateLocal(b.supplyDate); });
}
function _supPort(r) {
  const code = String(r.areaCode || '').trim();
  if (code) return code;
  return String(r.area || '').trim();
}
function _supAgent(r) { return String(r.agent || (_isPlainObj(r.nom) && r.nom.agent) || '').trim(); }
const _SUP_COLS = [
  { t: '#', w: 0.03, x: 5 }, { t: 'Supply date', w: 0.078, x: 13 }, { t: 'Vessel', w: 0.115, x: 28, b: 1, wrap: 1 }, { t: 'Port', w: 0.046, x: 9 }, { t: 'Barge', w: 0.058, x: 13 },
  { t: 'VLSFO nom.', w: 0.072, x: 13, k: 'mt' }, { t: 'VLSFO actual', w: 0.08, x: 14, k: 'mt', b: 1 }, { t: 'LSMGO nom.', w: 0.074, x: 13, k: 'mt' }, { t: 'LSMGO actual', w: 0.082, x: 14, k: 'mt', b: 1 },
  { t: 'BDN VLSFO', w: 0.074, x: 16 }, { t: 'BDN LSMGO', w: 0.074, x: 16 }, { t: 'Deal done', w: 0.066, x: 13 }, { t: 'Agent', w: 0.065, x: 20, wrap: 1 }, { t: 'Remarks', w: 0.086, x: 36, wrap: 1 },
];
function _supRow(r, i) {
  const nom = function(v) { const n = Number(v); return v === null || v === undefined || v === '' || !(n > 0) ? null : n; };
  const actV = _recActQty(r, 'v'), actM = _recActQty(r, 'm'), deal = typeof _recDealDate === 'function' ? _recDealDate(r) : '';
  return [i + 1, _bdnSupplyDay(r, 'v'), (r.vessel || r.name || '—') + (r.sts ? ' (STS)' : ''), _supPort(r), _resolveRecordBargeName(r),
    nom(r.vlsfoNom), actV > 0 ? actV : null, nom(r.mgoNom), actM > 0 ? actM : null,
    String(r.bdnV || '').trim(), String(r.bdnM || '').trim(), deal ? _dealDateStr(deal) : '', _supAgent(r), String(r.notes || '').trim()];
}
function _supSection(title, recs, totalLabel) {
  const c = _YP.navy, lt = _YP.panel;
  let v = 0, m = 0;
  recs.forEach(function(r) { v += _recActQty(r, 'v'); m += _recActQty(r, 'm'); });
  return { t: title, c: c, lt: lt, cols: _SUP_COLS, rows: recs.map(_supRow), empty: 'No completed supply.', v: v, m: m, n: recs.length,
    totals: ['', '', totalLabel || 'Total', '', '', '', _yrR3(v), '', _yrR3(m), '', '', '', '', ''] };
}
function _supTiles(n, v, m) {
  return [{ l: 'Supplies', v: String(n) }, { l: 'VLSFO MT', v: _mtStr(v) }, { l: 'LSMGO MT', v: _mtStr(m) }, { l: 'Total MT', v: _mtStr(v + m) }];
}
// One month: ym = 'YYYY-MM'.
function _supMonthDoc(ym) {
  const yr = Number(ym.slice(0, 4)), mon = Number(ym.slice(5, 7)) - 1, label = _YR_MONTHS[mon] + ' ' + yr;
  const s = _supSection('Supplies — ' + label, _supRecsOf(yr, mon));
  return { title: 'Supply records — ' + label, sub: 'Completed supplies · Generated ' + fmt24(new Date()).replace(/\s{2,}/, ' '), file: 'FLOW_Supplies_' + ym, footer: 'FLOW · Supply records · ' + label,
    landscape: true, tiles: _supTiles(s.n, s.v, s.m), count: s.n, sheets: [{ name: 'Supplies ' + MO[mon] + ' ' + yr, sections: [s] }] };
}
// One year, month by month, with a summary. The summary's quantities are the Bunker Quantity
// series (historical months included), so the year total is the one FLOW shows everywhere.
function _supYearDoc(yr) {
  const series = getMonthlyQuantitySeries(yr), seed = FY_SEED_BY_YEAR[yr];
  const secs = [], sum = [];
  let n = 0, anySeed = false;
  series.forEach(function(q, m) {
    const recs = _supRecsOf(yr, m), isSeed = _yrSeedOnly(q, recs);
    if (isSeed) anySeed = true;
    if (!recs.length && !(q.fo + q.mgo > 0)) return; // a month with nothing
    sum.push([_YR_MONTHS[m] + (isSeed ? ' *' : ''), recs.length || (isSeed ? null : 0), q.fo, q.mgo, q.fo + q.mgo]);
    n += recs.length;
    if (recs.length) secs.push(_supSection(_YR_MONTHS[m] + ' ' + yr + (isSeed ? ' *' : ''), recs, 'Total ' + _YR_MONTHS[m]));
  });
  const tv = series.reduce(function(a, q) { return a + q.fo; }, 0), tm = series.reduce(function(a, q) { return a + q.mgo; }, 0);
  const summary = { t: 'Summary — ' + yr, c: _YP.navy, lt: _YP.panel, note: anySeed && seed ? _YR_SEED_NOTE : '',
    cols: [{ t: 'Month', w: 0.3, x: 18, b: 1 }, { t: 'Supplies', w: 0.16, x: 11, k: 'int' }, { t: 'VLSFO', w: 0.18, x: 16, k: 'mt' }, { t: 'LSMGO', w: 0.18, x: 16, k: 'mt' }, { t: 'Total', w: 0.18, x: 16, k: 'mt', b: 1 }],
    rows: sum, empty: 'No supply in ' + yr + '.', totals: ['Total ' + yr, n, _yrR3(tv), _yrR3(tm), _yrR3(tv + tm)] };
  return { title: 'Supply records — ' + yr, sub: 'Completed supplies, month by month · Generated ' + fmt24(new Date()).replace(/\s{2,}/, ' '), file: 'FLOW_Supplies_' + yr, footer: 'FLOW · Supply records · ' + yr,
    landscape: true, tiles: _supTiles(n, tv, tm), count: sum.length,
    sheets: [{ name: 'Summary ' + yr, sections: [summary] }, { name: 'Supplies ' + yr, sections: secs.length ? secs : [_supSection('Supplies — ' + yr, [])] }] };
}
// The months ('YYYY-MM') and years that have a completed supply (a year with historical totals too), newest first.
function _supPeriods() {
  const ms = {}, ys = {};
  _getAllReportRecords().forEach(function(r) {
    if (!r || !r.supplyDate || r.supplied !== true) return;
    const d = _parseDateLocal(r.supplyDate); if (isNaN(d.getTime())) return;
    ms[d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0')] = 1; ys[d.getFullYear()] = 1;
  });
  Object.keys(FY_SEED_BY_YEAR).forEach(function(y) { ys[y] = 1; });
  ys[_currentFY()] = 1;
  return { months: Object.keys(ms).sort().reverse(), years: Object.keys(ys).map(Number).sort(function(a, b) { return b - a; }) };
}
// Fills the two pickers of the Saved Records download bar; keeps what was picked.
// follow = 'YYYY-MM' moves the month picker there (the page's own Month list was changed).
function _srDlFill(follow) {
  const mSel = document.getElementById('sr-dl-month'), ySel = document.getElementById('sr-dl-year');
  if (!mSel || !ySel) return;
  const P = _supPeriods(), now = new Date(), cur = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const months = P.months.length ? P.months : [cur];
  const mPrev = follow && months.indexOf(follow) >= 0 ? follow : mSel.value, yPrev = ySel.value;
  mSel.innerHTML = months.map(function(ym) { return '<option value="' + ym + '">' + esc(_YR_MONTHS[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4)) + '</option>'; }).join('');
  mSel.value = months.indexOf(mPrev) >= 0 ? mPrev : (months.indexOf(cur) >= 0 ? cur : months[0]);
  ySel.innerHTML = P.years.map(function(y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
  ySel.value = P.years.indexOf(Number(yPrev)) >= 0 ? yPrev : String(P.years.indexOf(now.getFullYear()) >= 0 ? now.getFullYear() : P.years[0]);
}
// what: 'month' | 'year' · kind: 'xlsx' | 'pdf'
async function srDownload(what, kind, btn) {
  const mSel = document.getElementById('sr-dl-month'), ySel = document.getElementById('sr-dl-year');
  let doc;
  if (what === 'year') {
    const yr = Number(ySel && ySel.value); if (!yr) { alert('Pick a year.'); return; }
    doc = _supYearDoc(yr);
    if (!doc.count) { alert('No supply in ' + yr + '.'); return; }
  } else {
    const ym = mSel ? mSel.value : ''; if (!/^\d{4}-\d{2}$/.test(ym)) { alert('Pick a month.'); return; }
    doc = _supMonthDoc(ym);
    if (!doc.count) { alert('No completed supply in ' + _YR_MONTHS[Number(ym.slice(5, 7)) - 1] + ' ' + ym.slice(0, 4) + '.'); return; }
  }
  await _repDocBusy(btn, 'supply download', function() { return kind === 'pdf' ? _repDocPdf(doc) : _repDocExcel(doc); });
}

/* ── Yearly performance report (Reports & Analytics) ─────────────── */
function _ypPortOf(r) {
  const s = (String(r.areaCode || '') + ' ' + String(r.area || '')).toUpperCase();
  return /KFK|KHOR/.test(s) ? 'Khor Fakkan' : /FUJ/.test(s) ? 'Fujairah' : 'Other / not recorded';
}
// group(list, keyFn, labelFn) → [{ key, n, v, m }] by quantity, largest first
function _ypGroup(recs, keyFn, labelFn) {
  const map = {};
  recs.forEach(function(r) {
    const key = keyFn(r); if (!key) return;
    const g = map[key] || (map[key] = { key: labelFn ? labelFn(r) : key, n: 0, v: 0, m: 0 });
    g.n++; g.v += _recActQty(r, 'v'); g.m += _recActQty(r, 'm');
  });
  return Object.values(map).sort(function(a, b) { return (b.v + b.m) - (a.v + a.m) || b.n - a.n || String(a.key).localeCompare(String(b.key)); });
}
// Everything the yearly report shows, as plain values.
function _ypData(yr) {
  const now = new Date(), series = getMonthlyQuantitySeries(yr), recs = _supRecsOf(yr, null);
  const D = { yr: yr, label: _fyLabel(yr), current: yr === now.getFullYear(), generated: fmt24(now).replace(/\s{2,}/, ' ') };
  // 1. volumes per month
  const perMon = series.map(function() { return []; });
  recs.forEach(function(r) { perMon[_parseDateLocal(r.supplyDate).getMonth()].push(r); });
  D.months = series.map(function(q, m) { return { m: m, name: _YR_MONTHS[m], v: q.fo, mg: q.mgo, tot: q.fo + q.mgo, n: perMon[m].length, seed: _yrSeedOnly(q, perMon[m]) }; });
  D.totalV = D.months.reduce(function(a, x) { return a + x.v; }, 0); D.totalM = D.months.reduce(function(a, x) { return a + x.mg; }, 0); D.total = D.totalV + D.totalM;
  D.anySeed = D.months.some(function(x) { return x.seed; });
  D.active = D.months.filter(function(x) { return x.tot > 0; });
  D.best = D.active.slice().sort(function(a, b) { return b.tot - a.tot; })[0] || null;
  D.low = D.active.length > 1 ? D.active.slice().sort(function(a, b) { return a.tot - b.tot; })[0] : null;
  D.avgMonth = D.active.length ? D.total / D.active.length : 0;
  const prev = yr - 1 >= FY_FIRST_YEAR ? getMonthlyQuantitySeries(yr - 1) : null;
  D.prevTotal = prev ? prev.reduce(function(a, q) { return a + q.fo + q.mgo; }, 0) : null;
  // 2. deliveries FLOW tracked one by one
  D.n = recs.length;
  D.recV = recs.reduce(function(a, r) { return a + _recActQty(r, 'v'); }, 0); D.recM = recs.reduce(function(a, r) { return a + _recActQty(r, 'm'); }, 0);
  D.avg = D.n ? (D.recV + D.recM) / D.n : 0;
  D.largest = recs.slice().sort(function(a, b) { return (_recActQty(b, 'v') + _recActQty(b, 'm')) - (_recActQty(a, 'v') + _recActQty(a, 'm')); })[0] || null;
  const look = typeof _stsLookup === 'function' ? _stsLookup() : null;
  D.sts = recs.filter(function(r) { return look ? _stsOf(look, r) : !!r.sts; }).length;
  D.mix = { v: 0, m: 0, both: 0 };
  recs.forEach(function(r) { const v = _recActQty(r, 'v') > 0, m = _recActQty(r, 'm') > 0; if (v && m) D.mix.both++; else if (m) D.mix.m++; else if (v) D.mix.v++; });
  // 3. ports and anchorages · 4. barges
  D.ports = _ypGroup(recs, _ypPortOf);
  D.areas = _ypGroup(recs, function(r) { return _supPort(r) || 'Not recorded'; });
  D.barges = _ypGroup(recs, function(r) { return _resolveRecordBargeName(r); });
  // 5. laycan performance and disputes (Delivery Log)
  D.timing = []; D.tim = { within: 0, before: 0, after: 0, disputes: 0 };
  for (let m = 0; m < 12; m++) {
    const mo = (typeof _deliveryLog !== 'undefined' && _deliveryLog ? _deliveryLog : {})[yr + '-' + String(m + 1).padStart(2, '0')];
    if (!mo) continue;
    const timely = _dlLive(mo.timely), before = timely.filter(function(e) { return e.isEarly; }).length, within = timely.length - before;
    const after = _dlLive(mo.delayed).length, disputes = _dlLive(mo.disputes).filter(_dlIsDispute).length;
    if (!(within + before + after + disputes)) continue;
    D.timing.push({ name: _YR_MONTHS[m], within: within, before: before, after: after, disputes: disputes, all: within + before + after });
    D.tim.within += within; D.tim.before += before; D.tim.after += after; D.tim.disputes += disputes;
  }
  D.tim.all = D.tim.within + D.tim.before + D.tim.after;
  // 6. nominated vs actual (deliveries that carry a nominated quantity)
  D.nomAct = [['VLSFO', 'vlsfoNom', 'v'], ['LSMGO', 'mgoNom', 'm']].map(function(x) {
    let n = 0, nom = 0, act = 0;
    recs.forEach(function(r) { const q = Number(r[x[1]]); if (q > 0) { n++; nom += q; act += _recActQty(r, x[2]); } });
    return { grade: x[0], n: n, nom: nom, act: act };
  });
  // 7. vessels · 8. agents
  D.vessels = _ypGroup(recs, function(r) { return _normVesselKey(r.vessel || r.name || ''); }, function(r) { return String(r.vessel || r.name || '—').trim(); });
  D.repeat = D.vessels.filter(function(g) { return g.n > 1; }).length;
  D.agents = _ypGroup(recs, function(r) { return _supAgent(r).toUpperCase(); }, _supAgent);
  D.noAgent = recs.filter(function(r) { return !_supAgent(r); }).length;
  // 9. cargo loaded (completed loadings by BL date) · 10. loading deals
  D.loadMonths = []; D.load = { n: 0, v: 0, m: 0 };
  const sup = {}, term = {};
  if (typeof _ldMonthReportData === 'function') for (let m = 0; m < 12; m++) {
    const R = _ldMonthReportData(yr + '-' + String(m + 1).padStart(2, '0'));
    if (!R.tot.liftings) continue;
    D.loadMonths.push({ name: _YR_MONTHS[m], n: R.tot.liftings, v: R.tot.v, m: R.tot.m });
    D.load.n += R.tot.liftings; D.load.v += R.tot.v; D.load.m += R.tot.m;
    R.lifted.forEach(function(x) {
      [[sup, x.supplier.toUpperCase(), x.supplier], [term, String(x.terminal || 'Not recorded').toUpperCase(), x.terminal || 'Not recorded']].forEach(function(t) {
        const g = t[0][t[1]] || (t[0][t[1]] = { key: t[2], n: 0, v: 0, m: 0 });
        g.n++; if (x.grade === 'LSMGO') g.m += x.qty; else g.v += x.qty;
      });
    });
  }
  const byQty = function(o) { return Object.values(o).sort(function(a, b) { return (b.v + b.m) - (a.v + a.m) || a.key.localeCompare(b.key); }); };
  D.loadSup = byQty(sup); D.loadTerm = byQty(term);
  D.deals = (typeof _loadingDeals !== 'undefined' && _loadingDeals ? _loadingDeals : []).filter(function(d) {
    return d && !d.deletedAt && (String(d.date || '').slice(0, 4) === String(yr) || String(_dealMonth(d) || '').slice(0, 4) === String(yr));
  }).map(function(d) {
    const st = _dealStats(d);
    return { supplier: String(d.supplier || '—').replace(/\s+/g, ' ').trim(), ref: d.ref || '', month: _dealMonthStr(_dealMonth(d)) || '', grade: _dealGrade(d), bought: st.bought, lifted: st.lifted, left: st.remaining, status: d.status === 'closed' ? 'Closed' : 'Open' };
  }).sort(function(a, b) { return a.supplier.localeCompare(b.supplier) || a.month.localeCompare(b.month); });
  // 11. how complete the records are
  const miss = function(fn) { return recs.filter(fn).length; };
  D.complete = [
    ['BDN number', miss(function(r) { return (_recActQty(r, 'v') > 0 && !String(r.bdnV || '').trim()) || (_recActQty(r, 'm') > 0 && !String(r.bdnM || '').trim()); })],
    ['BDN date', miss(function(r) { return (_recActQty(r, 'v') > 0 && !_bdnYmd(r.bdnDateV)) || (_recActQty(r, 'm') > 0 && !_bdnYmd(r.bdnDateM)); })],
    ['Deal done date', miss(function(r) { return !(typeof _recDealDate === 'function' && _recDealDate(r)); })],
    ['Agent', D.noAgent],
    ['Barge', miss(function(r) { return _resolveRecordBargeName(r) === 'Unassigned'; })],
    ['Port', miss(function(r) { return !_supPort(r); })],
  ];
  return D;
}
function _ypHighlights(D) {
  const out = [], mt = function(n) { return _mtStr(n) + ' MT'; };
  if (!(D.total > 0) && !D.n) return ['No supply is recorded for ' + D.yr + ' yet.'];
  out.push(mt(D.total) + ' delivered in ' + D.yr + (D.current ? ' so far' : '') + ': VLSFO ' + mt(D.totalV) + ' (' + _yrPct(D.totalV, D.total) + '), LSMGO ' + mt(D.totalM) + ' (' + _yrPct(D.totalM, D.total) + ').');
  if (D.prevTotal !== null && D.prevTotal > 0) out.push((D.total >= D.prevTotal ? 'Up ' : 'Down ') + _yrPct(Math.abs(D.total - D.prevTotal), D.prevTotal) + ' on ' + (D.yr - 1) + ' (' + mt(D.prevTotal) + ').');
  if (D.best) out.push('Busiest month: ' + D.best.name + ' with ' + mt(D.best.tot) + (D.low ? '; quietest: ' + D.low.name + ' with ' + mt(D.low.tot) : '') + '. Average ' + mt(D.avgMonth) + ' a month over ' + D.active.length + ' month' + (D.active.length === 1 ? '' : 's') + '.');
  if (D.n) out.push(D.n + ' deliveries recorded one by one' + (D.anySeed ? ' (the months marked * are historical totals)' : '') + ', ' + mt(D.avg) + ' on average' + (D.sts ? ', ' + D.sts + ' ship-to-ship' : '') + '.');
  if (D.tim.all) out.push(_yrPct(D.tim.within + D.tim.before, D.tim.all) + ' of ' + D.tim.all + ' logged deliveries were on time (' + D.tim.within + ' within laycan, ' + D.tim.before + ' before it); ' + D.tim.after + ' after laycan; ' + D.tim.disputes + ' dispute' + (D.tim.disputes === 1 ? '' : 's') + '.');
  if (D.barges[0]) out.push('Barge with the most delivered: ' + D.barges[0].key + ', ' + mt(D.barges[0].v + D.barges[0].m) + ' in ' + D.barges[0].n + ' deliveries (' + _yrPct(D.barges[0].v + D.barges[0].m, D.recV + D.recM) + ' of the recorded quantity).');
  if (D.vessels[0]) out.push(D.vessels.length + ' different vessels supplied, ' + D.repeat + ' of them more than once. Largest receiver: ' + D.vessels[0].key + ', ' + mt(D.vessels[0].v + D.vessels[0].m) + ' in ' + D.vessels[0].n + ' call' + (D.vessels[0].n === 1 ? '' : 's') + '.');
  if (D.load.n) out.push('Cargo loaded: ' + mt(D.load.v + D.load.m) + ' in ' + D.load.n + ' lifting' + (D.load.n === 1 ? '' : 's') + (D.loadSup[0] ? '; largest supplier ' + D.loadSup[0].key + ' (' + mt(D.loadSup[0].v + D.loadSup[0].m) + ')' : '') + '.');
  return out;
}
// The report's own look: one navy, one blue, neutral greys; the fuel grades keep the app's blue and amber.
// The chart colours were checked as sets for colour-blind separation (blue/amber, blue/light blue/red, blue/teal/amber).
const _YP = {
  navy: [11, 37, 69], ink: [24, 33, 47], body: [52, 63, 80], sub: [92, 104, 122], muted: [138, 149, 165], line: [223, 228, 235], grid: [234, 237, 242], axis: [186, 194, 204],
  panel: [245, 247, 250], track: [226, 233, 243], white: [255, 255, 255], coverSub: [176, 196, 220], navy2: [20, 53, 94],
  blue: [31, 95, 174], blueLt: [106, 171, 241], amber: [232, 145, 45], teal: [0, 168, 136], red: [220, 60, 61],
};
function _ypDoc(yr) {
  const D = _ypData(yr), P = _YP, sec = function(o) { o.c = P.navy; o.lt = P.panel; return o; };
  const mon3 = function(name) { return String(name).slice(0, 3); };
  const share = function(w) { return { t: 'Share', w: w, x: 9, r: 1, bar: 1 }; };
  const qCols = function(first) { return [{ t: first, w: 0.26, x: 26, b: 1, wrap: 1 }, { t: 'Deliveries', w: 0.11, x: 12, k: 'int' }, { t: 'VLSFO', w: 0.14, x: 15, k: 'mt' }, { t: 'LSMGO', w: 0.13, x: 15, k: 'mt' }, { t: 'Total', w: 0.14, x: 15, k: 'mt', b: 1 }, share(0.22)]; };
  const recTot = D.recV + D.recM;
  const qRows = function(list, max) { return list.slice(0, max || list.length).map(function(g) { return [g.key, g.n, g.v, g.m, g.v + g.m, _yrPct(g.v + g.m, recTot)]; }); };
  const qTot = function(list) { return ['Total', list.reduce(function(a, g) { return a + g.n; }, 0), _yrR3(list.reduce(function(a, g) { return a + g.v; }, 0)), _yrR3(list.reduce(function(a, g) { return a + g.m; }, 0)), _yrR3(list.reduce(function(a, g) { return a + g.v + g.m; }, 0)), '']; };
  const onTime = D.tim.all ? _yrPct(D.tim.within + D.tim.before, D.tim.all) : '—';
  const S = [];
  S.push(sec({ t: '1. Quantity delivered, month by month', note: D.anySeed ? _YR_SEED_NOTE.replace('; supplies are listed where FLOW has them', '') : '',
    viz: D.total > 0 ? [{ type: 'cols', h: 50, unit: 'MT', peak: 1, cats: D.months.map(function(x) { return mon3(x.name) + (x.seed ? '*' : ''); }),
      series: [{ name: 'VLSFO', c: P.blue, vals: D.months.map(function(x) { return x.v; }) }, { name: 'LSMGO', c: P.amber, vals: D.months.map(function(x) { return x.mg; }) }] }] : [],
    cols: [{ t: 'Month', w: 0.2, x: 16, b: 1 }, { t: 'Deliveries', w: 0.12, x: 12, k: 'int' }, { t: 'VLSFO', w: 0.15, x: 15, k: 'mt' }, { t: 'LSMGO', w: 0.14, x: 15, k: 'mt' }, { t: 'Total', w: 0.15, x: 15, k: 'mt', b: 1 }, share(0.24)],
    rows: D.months.filter(function(x) { return x.tot > 0 || x.n; }).map(function(x) { return [x.name + (x.seed ? ' *' : ''), x.n || (x.seed ? null : 0), x.v, x.mg, x.tot, _yrPct(x.tot, D.total)]; }),
    empty: 'No supply in ' + yr + '.', totals: ['Total ' + yr, D.n, _yrR3(D.totalV), _yrR3(D.totalM), _yrR3(D.total), ''] }));
  const largestQty = D.largest ? _recActQty(D.largest, 'v') + _recActQty(D.largest, 'm') : 0, largestName = D.largest ? String(D.largest.vessel || D.largest.name || '—') : '';
  const counted = D.months.filter(function(x) { return x.n > 0 || !x.seed; });
  S.push(sec({ t: '2. Deliveries', pdfNoTable: D.n > 0, cols: [{ t: 'Measure', w: 0.5, x: 34, b: 1 }, { t: 'Value', w: 0.5, x: 24, wrap: 1 }],
    viz: D.n ? [{ type: 'cards', per: 3, list: [{ l: 'Deliveries recorded', v: String(D.n) }, { l: 'Average per delivery', v: _mtStr(D.avg) + ' MT' },
        { l: 'Largest delivery', v: _mtStr(largestQty) + ' MT', n: largestName + ' · ' + _bdnSupplyDay(D.largest, 'v') },
        { l: 'Different vessels', v: String(D.vessels.length) }, { l: 'Supplied more than once', v: String(D.repeat) }, { l: 'Ship-to-ship supplies', v: String(D.sts) }] },
      { type: 'seg', title: 'Grades per delivery', parts: [{ l: 'VLSFO only', n: D.mix.v, c: P.blue }, { l: 'Both grades', n: D.mix.both, c: P.teal }, { l: 'LSMGO only', n: D.mix.m, c: P.amber, dark: 1 }] },
      { type: 'cols', title: 'Deliveries per month', h: 32, int: 1, peak: 1, cats: counted.map(function(x) { return mon3(x.name); }), series: [{ name: 'Deliveries', c: P.blue, vals: counted.map(function(x) { return x.n; }) }] }] : [],
    rows: [['Deliveries recorded one by one', String(D.n)], ['Average per delivery', D.n ? _mtStr(D.avg) + ' MT' : '—'],
      ['Largest delivery', D.largest ? largestName + ' — ' + _mtStr(largestQty) + ' MT on ' + _bdnSupplyDay(D.largest, 'v') : '—'],
      ['VLSFO only / LSMGO only / both grades', D.mix.v + ' / ' + D.mix.m + ' / ' + D.mix.both], ['Ship-to-ship supplies', String(D.sts)],
      ['Different vessels supplied', String(D.vessels.length)], ['Vessels supplied more than once', String(D.repeat)]], empty: 'None.' }));
  S.push(sec({ t: '3. By port', cols: qCols('Port'), rows: qRows(D.ports), totals: D.ports.length ? qTot(D.ports) : null, empty: 'No delivery recorded.' }));
  S.push(sec({ t: '4. By anchorage', cols: qCols('Anchorage'), rows: qRows(D.areas), totals: D.areas.length ? qTot(D.areas) : null, empty: 'No delivery recorded.' }));
  S.push(sec({ t: '5. By barge', cols: qCols('Barge'), rows: qRows(D.barges), totals: D.barges.length ? qTot(D.barges) : null, empty: 'No delivery recorded.' }));
  S.push(sec({ t: '6. Laycan performance and disputes (Delivery Log)',
    viz: D.timing.length ? [{ type: 'cards', per: 5, list: [{ l: 'On time', v: onTime, n: (D.tim.within + D.tim.before) + ' of ' + D.tim.all + ' logged' }, { l: 'Within laycan', v: String(D.tim.within) }, { l: 'Before laycan', v: String(D.tim.before) },
        { l: 'After laycan', v: String(D.tim.after) }, { l: 'Disputes', v: String(D.tim.disputes) }] },
      { type: 'cols', title: 'Logged deliveries per month', h: 36, int: 1, cats: D.timing.map(function(x) { return mon3(x.name); }),
        series: [{ name: 'Within laycan', c: P.blue, vals: D.timing.map(function(x) { return x.within; }) }, { name: 'Before laycan', c: P.blueLt, vals: D.timing.map(function(x) { return x.before; }) }, { name: 'After laycan', c: P.red, vals: D.timing.map(function(x) { return x.after; }) }] }] : [],
    cols: [{ t: 'Month', w: 0.24, x: 16, b: 1 }, { t: 'Within laycan', w: 0.15, x: 13, k: 'int' }, { t: 'Before laycan', w: 0.15, x: 13, k: 'int' }, { t: 'After laycan', w: 0.15, x: 13, k: 'int' }, { t: 'On time', w: 0.15, x: 11, r: 1, b: 1 }, { t: 'Disputes', w: 0.16, x: 11, k: 'int' }],
    rows: D.timing.map(function(x) { return [x.name, x.within, x.before, x.after, _yrPct(x.within + x.before, x.all), x.disputes]; }), empty: 'Nothing in the Delivery Log for ' + yr + '.',
    totals: D.timing.length ? ['Total ' + yr, D.tim.within, D.tim.before, D.tim.after, onTime, D.tim.disputes] : null }));
  const nomAct = D.nomAct.filter(function(x) { return x.n; });
  S.push(sec({ t: '7. Nominated and actual quantity',
    viz: nomAct.length ? [{ type: 'pairs', la: 'Nominated', lb: 'Actual', rows: nomAct.map(function(x) { return { name: x.grade, a: x.nom, b: x.act }; }) }] : [],
    cols: [{ t: 'Grade', w: 0.16, x: 12, b: 1 }, { t: 'Deliveries', w: 0.14, x: 12, k: 'int' }, { t: 'Nominated', w: 0.19, x: 15, k: 'mt' }, { t: 'Actual', w: 0.19, x: 15, k: 'mt', b: 1 }, { t: 'Difference', w: 0.18, x: 15, k: 'mt' }, { t: 'Actual / nom.', w: 0.14, x: 12, r: 1 }],
    rows: nomAct.map(function(x) { return [x.grade, x.n, x.nom, x.act, _yrR3(x.act - x.nom), _yrPct(x.act, x.nom)]; }), empty: 'No delivery with a nominated quantity.' }));
  S.push(sec({ t: '8. Vessels — the ten largest receivers', cols: qCols('Vessel'), rows: qRows(D.vessels, 10), empty: 'No delivery recorded.',
    note: D.vessels.length > 10 ? (D.vessels.length - 10) + ' more vessel' + (D.vessels.length - 10 === 1 ? '' : 's') + ' not shown.' : '' }));
  S.push(sec({ t: '9. Agents', cols: qCols('Agent'), rows: qRows(D.agents, 10), empty: 'No agent is recorded on the deliveries of ' + yr + '.',
    note: D.noAgent && D.n ? D.noAgent + ' of ' + D.n + ' deliveries have no agent recorded.' : '' }));
  const loadTot = D.load.v + D.load.m;
  const lCols = function(first) { return [{ t: first, w: 0.28, x: 28, b: 1, wrap: 1 }, { t: 'Liftings', w: 0.1, x: 11, k: 'int' }, { t: 'VLSFO', w: 0.14, x: 15, k: 'mt' }, { t: 'LSMGO', w: 0.13, x: 15, k: 'mt' }, { t: 'Total', w: 0.14, x: 15, k: 'mt', b: 1 }, share(0.21)]; };
  const lRows = function(list) { return list.map(function(g) { return [g.key || g.name, g.n, g.v, g.m, g.v + g.m, _yrPct(g.v + g.m, loadTot)]; }); };
  const lTot = ['Total', D.load.n, _yrR3(D.load.v), _yrR3(D.load.m), _yrR3(loadTot), ''];
  S.push(sec({ t: '10. Cargo loaded, month by month', cols: lCols('Month'), rows: lRows(D.loadMonths), totals: D.load.n ? lTot : null, empty: 'No completed loading in ' + yr + '.',
    viz: D.load.n ? [{ type: 'cols', h: 36, unit: 'MT', peak: 1, cats: D.loadMonths.map(function(x) { return mon3(x.name); }),
      series: [{ name: 'VLSFO', c: P.blue, vals: D.loadMonths.map(function(x) { return x.v; }) }, { name: 'LSMGO', c: P.amber, vals: D.loadMonths.map(function(x) { return x.m; }) }] }] : [] }));
  S.push(sec({ t: '11. Cargo loaded, by supplier', cols: lCols('Supplier'), rows: lRows(D.loadSup), totals: D.load.n ? lTot : null, empty: 'No completed loading in ' + yr + '.' }));
  S.push(sec({ t: '12. Cargo loaded, by terminal', cols: lCols('Terminal'), rows: lRows(D.loadTerm), totals: D.load.n ? lTot : null, empty: 'No completed loading in ' + yr + '.' }));
  S.push(sec({ t: '13. Loading deals of ' + yr,
    cols: [{ t: 'Supplier', w: 0.18, x: 24, b: 1, wrap: 1 }, { t: 'Ref / month', w: 0.15, x: 18, wrap: 1 }, { t: 'Grade', w: 0.08, x: 10 }, { t: 'Bought', w: 0.11, x: 14, k: 'mt' }, { t: 'Lifted', w: 0.12, x: 14, k: 'mt' }, { t: 'Left to lift', w: 0.12, x: 14, k: 'mt', b: 1 },
      { t: 'Lifted %', w: 0.17, x: 10, r: 1, bar: 1, track: 1 }, { t: 'Status', w: 0.07, x: 10 }],
    rows: D.deals.map(function(d) { return [d.supplier, [d.ref, d.month].filter(Boolean).join(' · '), d.grade, d.bought, d.lifted, d.left, _yrPct(d.lifted, d.bought), d.status]; }), empty: 'No loading deal dated ' + yr + '.',
    totals: D.deals.length ? ['Total', '', '', _yrR3(D.deals.reduce(function(a, d) { return a + d.bought; }, 0)), _yrR3(D.deals.reduce(function(a, d) { return a + d.lifted; }, 0)), _yrR3(D.deals.reduce(function(a, d) { return a + d.left; }, 0)), '', ''] : null }));
  S.push(sec({ t: '14. How complete the records are',
    cols: [{ t: 'Detail', w: 0.3, x: 26, b: 1 }, { t: 'Deliveries without it', w: 0.24, x: 20, k: 'int' }, { t: 'Complete', w: 0.46, x: 12, r: 1, bar: 1, track: 1 }],
    rows: D.n ? D.complete.map(function(x) { return [x[0], x[1], _yrPct(D.n - x[1], D.n)]; }) : [], empty: 'No delivery recorded.' }));
  const period = D.current ? '1 January to ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + ' (year to date)' : 'January to December ' + yr;
  return { D: D, title: 'Yearly performance report — ' + yr, period: period, sub: D.label + ' · ' + period + ' · Generated ' + D.generated, file: 'FLOW_Yearly_Performance_' + yr, footer: 'FLOW · Yearly performance report · ' + yr,
    tiles: [{ l: 'Total MT', v: _mtStr(D.total), c: P.navy, lt: P.panel }, { l: 'VLSFO MT', v: _mtStr(D.totalV), c: P.navy, lt: P.panel }, { l: 'LSMGO MT', v: _mtStr(D.totalM), c: P.navy, lt: P.panel },
      { l: 'Deliveries', v: String(D.n), c: P.navy, lt: P.panel }, { l: 'On time', v: onTime, c: P.navy, lt: P.panel }],
    lines: _ypHighlights(D), sheets: [{ name: 'Performance ' + yr, sections: S }] };
}
/* The yearly report as a designed PDF: a cover, an executive summary, then the numbered sections —
   each with its chart (columns, a split bar, paired bars) and a quiet table whose share / progress
   columns are drawn as bars. Everything is vector drawing, so it prints sharp. */
/* The report look as building blocks on one jsPDF document: heading, figure cards, charts (columns,
   a split bar, paired bars) and the quiet table whose share / progress columns are drawn as bars.
   K.y is the next free line; room(h) starts a new page when h does not fit. */
function _ypKit(pdf, M, TOP, bottom) {
  const C = _YP, W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), tw = W - 2 * M, BOT = H - bottom;
  const K = { W: W, H: H, M: M, tw: tw, TOP: TOP, y: TOP };
  const ink = function(c) { pdf.setTextColor(c[0], c[1], c[2]); }, fill = function(c) { pdf.setFillColor(c[0], c[1], c[2]); };
  const stroke = function(c, w) { pdf.setDrawColor(c[0], c[1], c[2]); pdf.setLineWidth(w || 0.2); };
  const font = function(bold, size) { pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); };
  const room = function(h) { if (K.y + h > BOT) { pdf.addPage(); K.y = TOP; return true; } return false; };
  const fit = function(text, maxW, size, min) { let fs = size; pdf.setFontSize(fs); while (fs > min && pdf.getTextWidth(text) > maxW) { fs -= 0.5; pdf.setFontSize(fs); } };
  const whole = function(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); };
  const heading = function(title, need) {
    if (K.y > TOP) K.y += 5;
    room(need || 34);
    font(1, 12.5); ink(C.navy); pdf.text(title, M, K.y + 4.6);
    stroke(C.line, 0.2); pdf.line(M, K.y + 7.6, M + tw, K.y + 7.6); fill(C.blue); pdf.rect(M, K.y + 7.2, 14, 0.8, 'F');
    K.y += 12.5;
  };
  const cards = function(v) {
    const per = v.per || v.list.length, gap = 3, bw = (tw - gap * (per - 1)) / per, anyNote = v.list.some(function(t) { return t.n; }), h = anyNote ? 21.5 : 17.5;
    for (let i = 0; i < v.list.length; i += per) {
      room(h + 3);
      v.list.slice(i, i + per).forEach(function(t, j) {
        const x = M + j * (bw + gap);
        fill(C.panel); pdf.roundedRect(x, K.y, bw, h, 1.6, 1.6, 'F');
        font(1, 6.8); ink(C.sub); pdf.text(String(t.l).toUpperCase(), x + 3.5, K.y + 5.8);
        font(1, 13); fit(String(t.v), bw - 7, 13, 8); ink(C.navy); pdf.text(String(t.v), x + 3.5, K.y + 12.8);
        if (t.n) { font(0, 7.2); fit(String(t.n), bw - 7, 7.2, 5.5); ink(C.muted); pdf.text(String(t.n), x + 3.5, K.y + 17.8); }
      });
      K.y += h + 3;
    }
    K.y += 2;
  };
  const legend = function(items, unit) {
    let x = M; font(0, 8);
    items.forEach(function(it) { fill(it[1]); pdf.roundedRect(x, K.y + 0.4, 2.6, 2.6, 0.6, 0.6, 'F'); ink(C.sub); pdf.text(it[0], x + 3.9, K.y + 2.7); x += pdf.getTextWidth(it[0]) + 10; });
    if (unit) { ink(C.muted); pdf.text(unit, M + tw, K.y + 2.7, { align: 'right' }); }
    K.y += 6.5;
  };
  const nice = function(max, int) {
    if (!(max > 0)) return { top: 1, step: 1 };
    const raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
    if (int) step = Math.max(1, Math.round(step));
    return { top: Math.ceil(max / step - 1e-9) * step, step: step };
  };
  // columns, stacked when there is more than one series; the tallest column carries its value
  const colsChart = function(v) {
    const n = v.cats.length, h = v.h || 44, multi = v.series.length > 1;
    const tot = v.cats.map(function(_, i) { return v.series.reduce(function(a, s) { return a + (Number(s.vals[i]) || 0); }, 0); });
    const max = Math.max.apply(null, tot.concat([0]));
    if (!n || !(max > 0)) return;
    room(h + (v.title ? 6 : 0) + (multi || v.unit ? 6.5 : 0) + 16);
    if (v.title) { font(1, 8.5); ink(C.ink); pdf.text(v.title, M, K.y + 3); K.y += 6.5; }
    if (multi) legend(v.series.map(function(s) { return [s.name, s.c]; }), v.unit); else if (v.unit) { font(0, 8); ink(C.muted); pdf.text(v.unit, M + tw, K.y + 2.7, { align: 'right' }); K.y += 5; }
    const sc = nice(max, v.int), axisW = 13, x0 = M + axisW, pw = tw - axisW, y0 = K.y + 5, yb = y0 + h;
    const tick = function(val) { return sc.top >= 10000 ? (val ? (Math.round(val / 100) / 10) + 'K' : '0') : whole(val); };
    font(0, 7); ink(C.muted);
    for (let t = 0; t * sc.step <= sc.top + 1e-9; t++) {
      const val = t * sc.step, yy = yb - val / sc.top * h;
      if (t) { stroke(C.grid, 0.15); pdf.line(x0, yy, M + tw, yy); }
      pdf.text(tick(val), x0 - 2, yy + 0.9, { align: 'right' });
    }
    const slot = pw / n, bw = Math.min(7, slot * 0.56), gap = 0.5, peak = tot.indexOf(max);
    v.cats.forEach(function(cat, i) {
      const x = x0 + slot * i + (slot - bw) / 2; let cum = 0;
      const segs = v.series.map(function(s) { return { c: s.c, q: Number(s.vals[i]) || 0 }; }).filter(function(s) { return s.q > 0; });
      segs.forEach(function(s, j) {
        const top = yb - (cum + s.q) / sc.top * h, hh = s.q / sc.top * h - (j ? gap : 0), last = j === segs.length - 1;
        cum += s.q;
        if (hh <= 0.15) return;
        fill(s.c);
        if (last && hh > 1.6) { const r = Math.min(1.1, bw / 2); pdf.roundedRect(x, top, bw, hh, r, r, 'F'); pdf.rect(x, top + r, bw, hh - r, 'F'); } else pdf.rect(x, top, bw, hh, 'F');
      });
      font(0, 7.5); ink(C.sub); pdf.text(cat, x + bw / 2, yb + 4.6, { align: 'center' });
      if (v.peak && i === peak) { font(1, 7.5); ink(C.ink); pdf.text(v.int ? String(tot[i]) : whole(tot[i]), x + bw / 2, yb - tot[i] / sc.top * h - 1.4, { align: 'center' }); }
    });
    stroke(C.axis, 0.3); pdf.line(x0, yb, M + tw, yb);
    K.y = yb + 11;
  };
  // one whole split into parts: each block carries its share, the legend its name and count
  const segBar = function(v) {
    const total = v.parts.reduce(function(a, p) { return a + p.n; }, 0);
    if (!total) return;
    room(27);
    font(1, 8.5); ink(C.ink); pdf.text(v.title, M, K.y + 3); K.y += 6;
    const live = v.parts.filter(function(p) { return p.n > 0; }), gapW = 0.6, avail = tw - gapW * (live.length - 1);
    let x = M;
    live.forEach(function(p) {
      const w = avail * p.n / total, t = _yrPct(p.n, total);
      fill(p.c); pdf.roundedRect(x, K.y, w, 8, 1, 1, 'F');
      font(1, 8); if (pdf.getTextWidth(t) + 4 < w) { ink(p.dark ? C.ink : C.white); pdf.text(t, x + 2, K.y + 5.3); }
      x += w + gapW;
    });
    K.y += 11; x = M; font(0, 8);
    v.parts.forEach(function(p) { const t = p.l + '  ' + p.n; fill(p.c); pdf.roundedRect(x, K.y - 0.2, 2.6, 2.6, 0.6, 0.6, 'F'); ink(C.sub); pdf.text(t, x + 3.9, K.y + 2.1); x += pdf.getTextWidth(t) + 10; });
    K.y += 9;
  };
  // two bars per row on one scale (nominated against actual)
  const pairs = function(v) {
    const max = Math.max.apply(null, v.rows.map(function(r) { return Math.max(r.a, r.b); }).concat([0]));
    if (!(max > 0)) return;
    room(9 + v.rows.length * 13);
    legend([[v.la, C.blueLt], [v.lb, C.blue]], 'MT');
    const lw = 20, vw = 30, bw = tw - lw - vw;
    v.rows.forEach(function(r) {
      font(1, 9); ink(C.ink); pdf.text(r.name, M, K.y + 5.9);
      [[r.a, C.blueLt], [r.b, C.blue]].forEach(function(q, i) {
        const w = Math.max(0.9, bw * q[0] / max), yy = K.y + 0.8 + i * 4.5;
        fill(q[1]); pdf.roundedRect(M + lw, yy, w, 3.5, 0.9, 0.9, 'F'); pdf.rect(M + lw, yy, Math.min(w, 0.9), 3.5, 'F');
        font(0, 8); ink(C.body); pdf.text(_mtStr(q[0]), M + lw + w + 2, yy + 2.8);
      });
      K.y += 12.5;
    });
    K.y += 3;
  };
  const table = function(s) {
    const cols = s.cols.map(function(c) { return { t: c.t, w: tw * c.w, r: (c.k === 'mt' || c.k === 'int' || c.r) && !c.bar, b: c.b, bar: c.bar, track: c.track }; });
    const head = function() {
      font(1, 6.8); ink(C.sub); let x = M;
      cols.forEach(function(c) { pdf.text(c.t.toUpperCase(), c.r ? x + c.w - 1.5 : x + 1.5, K.y + 4.2, { align: c.r ? 'right' : 'left' }); x += c.w; });
      stroke(C.navy, 0.35); pdf.line(M, K.y + 6.2, M + tw, K.y + 6.2); K.y += 6.2;
    };
    room(22); head();
    if (!s.rows.length) { pdf.setFont('helvetica', 'italic'); pdf.setFontSize(8.8); ink(C.muted); pdf.text(s.empty || 'None.', M + 1.5, K.y + 5.2); K.y += 12; return; }
    const cellText = function(ci, v) { return _repDocCell(s.cols[ci], v); };
    const barMax = cols.map(function(c, ci) { return c.bar && !c.track ? Math.max.apply(null, s.rows.map(function(r) { return parseFloat(r[ci]) || 0; }).concat([0])) : 100; });
    s.rows.forEach(function(row) {
      const cells = cols.map(function(c, ci) { font(c.b, 8.6); return c.bar ? [cellText(ci, row[ci])] : pdf.splitTextToSize(cellText(ci, row[ci]), c.w - 3); });
      const rh = 6.4 + (Math.max.apply(null, cells.map(function(l) { return l.length; })) - 1) * 3.7;
      if (room(rh + 0.5)) head();
      let x = M;
      cols.forEach(function(c, ci) {
        if (c.bar) {
          const t = cells[ci][0], f = barMax[ci] > 0 ? Math.max(0, Math.min(1, (parseFloat(t) || 0) / barMax[ci])) : 0, bx = x + 2, bw = c.w - 3.5 - 13, by = K.y + 2.2;
          if (c.track) { fill(C.track); pdf.roundedRect(bx, by, bw, 2.2, 1.1, 1.1, 'F'); }
          if (f > 0) { const w = Math.max(bw * f, 1.1), r = Math.min(1.1, w / 2); fill(C.blue); pdf.roundedRect(bx, by, w, 2.2, r, r, 'F'); }
          font(0, 8.2); ink(C.body); pdf.text(t, x + c.w - 1.5, K.y + 4.3, { align: 'right' });
        } else { font(c.b, 8.6); ink(c.b ? C.ink : C.body); pdf.text(cells[ci], c.r ? x + c.w - 1.5 : x + 1.5, K.y + 4.3, { align: c.r ? 'right' : 'left', lineHeightFactor: 1.2 }); }
        x += c.w;
      });
      stroke(C.line, 0.15); pdf.line(M, K.y + rh, M + tw, K.y + rh); K.y += rh;
    });
    if (s.totals) {
      room(8);
      fill(C.panel); pdf.rect(M, K.y, tw, 7, 'F'); stroke(C.navy, 0.35); pdf.line(M, K.y, M + tw, K.y);
      let x = M; font(1, 8.6); ink(C.navy);
      cols.forEach(function(c, ci) { const v = s.totals[ci]; if (v !== '') pdf.text(cellText(ci, v), c.r ? x + c.w - 1.5 : x + 1.5, K.y + 4.7, { align: c.r ? 'right' : 'left' }); x += c.w; });
      K.y += 7;
    }
    K.y += 4;
  };
  const note = function(text) { room(7); font(0, 7.8); ink(C.muted); const nl = pdf.splitTextToSize(text, tw); pdf.text(nl, M, K.y + 1.5); K.y += nl.length * 3.5 + 3; };
  return Object.assign(K, { ink: ink, fill: fill, stroke: stroke, font: font, room: room, fit: fit, whole: whole, heading: heading, cards: cards, cols: colsChart, seg: segBar, pairs: pairs, table: table, note: note });
}
async function _ypPdf(doc) {
  const jsPDF = await _loadJsPDF();
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const K = _ypKit(pdf, 16, 25, 19), D = doc.D, C = _YP, W = K.W, H = K.H, M = K.M, tw = K.tw, TOP = K.TOP;
  const ink = K.ink, fill = K.fill, stroke = K.stroke, font = K.font, room = K.room, fit = K.fit, whole = K.whole, heading = K.heading, cards = K.cards, table = K.table;

  // ── cover ──
  fill(C.navy); pdf.rect(0, 0, W, 186, 'F');
  const peakMonth = Math.max.apply(null, D.months.map(function(x) { return x.tot; }).concat([0]));
  if (peakMonth > 0) { fill(C.navy2); D.months.forEach(function(x, i) { const bh = 46 * x.tot / peakMonth; if (bh > 0.3) pdf.rect(118 + i * 6.4, 186 - bh, 4.6, bh, 'F'); }); }   // the year's months, as a quiet silhouette
  fill(C.blue); pdf.rect(0, 186, W, 1.8, 'F');
  font(1, 16); ink(C.white); pdf.text('FLOW', M, 28);
  font(0, 8.5); ink(C.coverSub); pdf.text('Bunker Planning System', M, 33.5);
  fill(C.blueLt); pdf.rect(M, 97, 16, 1.1, 'F');
  font(1, 9.5); ink(C.coverSub); pdf.text(D.label + '  ·  ' + (D.current ? 'YEAR TO DATE' : 'FULL YEAR'), M, 107);
  font(1, 34); ink(C.white); pdf.text('Yearly Performance', M, 125); pdf.text('Report', M, 140);
  const yrX = M + pdf.getTextWidth('Report ');
  ink(C.blueLt); pdf.text(String(D.yr), yrX, 140);
  font(0, 10.5); ink(C.coverSub); pdf.text(doc.period, M, 152);
  const hero = [['Delivered', D.total > 0 ? whole(D.total) + ' MT' : '—'], ['Deliveries recorded', String(D.n)], ['On time', D.tim.all ? _yrPct(D.tim.within + D.tim.before, D.tim.all) : '—'], ['Cargo loaded', D.load.n ? whole(D.load.v + D.load.m) + ' MT' : '—']];
  const hw = tw / hero.length;
  hero.forEach(function(t, i) {
    const x = M + i * hw;
    if (i) { stroke(C.line, 0.2); pdf.line(x - 4, 207, x - 4, 229); }
    font(1, 7.5); ink(C.sub); pdf.text(t[0].toUpperCase(), x, 211.5);
    font(1, 19); fit(t[1], hw - 8, 19, 11); ink(C.navy); pdf.text(t[1], x, 224);
  });
  stroke(C.line, 0.2); pdf.line(M, H - 25, W - M, H - 25);
  font(0, 8); ink(C.muted); pdf.text('Prepared automatically from the records held in FLOW  ·  Generated ' + D.generated, M, H - 19.5);
  pdf.addPage(); K.y = TOP;

  // ── executive summary ──
  heading('Executive summary');
  cards({ list: doc.tiles });
  if (doc.lines && doc.lines.length) {
    font(1, 9.5); ink(C.navy); pdf.text('Key findings', M, K.y + 3.4); K.y += 8;
    doc.lines.forEach(function(t) {
      font(0, 9.3); const ls = pdf.splitTextToSize(String(t), tw - 7);
      room(ls.length * 4.7 + 2.2);
      fill(C.blue); pdf.circle(M + 1.2, K.y + 1.7, 0.75, 'F');
      font(0, 9.3); ink(C.body); pdf.text(ls, M + 5, K.y + 2.8, { lineHeightFactor: 1.3 });
      K.y += ls.length * 4.7 + 2.2;
    });
    K.y += 3;
  }
  // ── the numbered sections ──
  const draw = { cards: K.cards, cols: K.cols, seg: K.seg, pairs: K.pairs };
  doc.sheets[0].sections.forEach(function(s) {
    const viz = s.viz || [], first = viz[0];
    heading(s.t, first && first.type === 'cols' ? (first.h || 44) + 48 : 40);
    viz.forEach(function(v) { draw[v.type](v); });
    if (!s.pdfNoTable) table(s);
    if (s.note) K.note(s.note);
  });
  // ── running header and footer (the cover has none) ──
  const pages = pdf.internal.getNumberOfPages();
  for (let i = 2; i <= pages; i++) {
    pdf.setPage(i);
    font(1, 8.5); ink(C.navy); pdf.text('FLOW', M, 13);
    const fx = M + pdf.getTextWidth('FLOW') + 2.5;
    font(0, 8); ink(C.muted); pdf.text('Yearly performance report ' + D.yr, fx, 13);
    pdf.text(D.label + ' · ' + (D.current ? 'Year to date' : 'Full year'), W - M, 13, { align: 'right' });
    stroke(C.line, 0.2); pdf.line(M, 16.5, W - M, 16.5); pdf.line(M, H - 12.5, W - M, H - 12.5);
    pdf.text('Generated ' + D.generated, M, H - 8); pdf.text('Page ' + i + ' of ' + pages, W - M, H - 8, { align: 'right' });
  }
  await _flowSaveOrShareBlob(pdf.output('blob'), doc.file + '.pdf');
}
// The card on Reports & Analytics: the year picker and a one-line summary of the picked year.
function _ypRefresh() {
  const sel = document.getElementById('yp-year'), out = document.getElementById('yp-summary');
  if (!sel || !out) return;
  const years = _supPeriods().years, prev = sel.value;
  sel.innerHTML = years.map(function(y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
  sel.value = years.indexOf(Number(prev)) >= 0 ? prev : String(years.indexOf(_currentFY()) >= 0 ? _currentFY() : years[0]);
  const D = _ypData(Number(sel.value));
  out.textContent = D.total > 0 || D.n
    ? D.label + ': ' + _mtStr(D.total) + ' MT delivered · ' + D.n + ' deliveries recorded' + (D.tim.all ? ' · ' + _yrPct(D.tim.within + D.tim.before, D.tim.all) + ' on time' : '') + (D.load.n ? ' · ' + _mtStr(D.load.v + D.load.m) + ' MT loaded' : '')
    : D.label + ': nothing recorded yet.';
}
async function ypDownload(kind, btn) {
  const sel = document.getElementById('yp-year'), yr = Number(sel && sel.value) || _currentFY();
  const doc = _ypDoc(yr);
  await _repDocBusy(btn, 'yearly performance report', function() { return kind === 'xlsx' ? _repDocExcel(doc) : _ypPdf(doc); });
}
