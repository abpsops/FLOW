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
async function _repDocPdf(doc) {
  const jsPDF = await _loadJsPDF();
  const pdf = new jsPDF({ orientation: doc.landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const k = _repPdfKit(pdf), tw = k.tw;
  k.band(doc.title, doc.sub);
  if (doc.tiles && doc.tiles.length) k.tiles(doc.tiles);
  if (doc.lines && doc.lines.length) {
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5);
    doc.lines.forEach(function(t) {
      const ls = pdf.splitTextToSize(String(t), tw - 6);
      k.room(ls.length * 4.6 + 1.5);
      k.fill(_REP.azure); pdf.rect(k.M, k.y + 0.6, 1.4, 1.4, 'F');
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); k.ink(_REP.ink); pdf.text(ls, k.M + 4, k.y + 2.3, { lineHeightFactor: 1.25 });
      k.y += ls.length * 4.6 + 1.2;
    });
    k.y += 4;
  }
  doc.sheets.forEach(function(sh) {
    sh.sections.forEach(function(s) {
      const cols = s.cols.map(function(c) { return { t: c.t, w: tw * c.w, r: c.k === 'mt' || c.k === 'int' || c.r ? 1 : 0, b: c.b ? 1 : 0, g: c.g ? 1 : 0 }; });
      const txt = function(row) { return row.map(function(v, i) { return _repDocCell(s.cols[i], v); }); };
      k.table(s.t, s.c, s.lt, cols, s.rows.map(txt), s.empty || 'None.', s.totals ? s.totals.map(function(v, i) { return v === '' ? '' : _repDocCell(s.cols[i], v); }) : null);
      if (s.note) { k.y -= 3; k.room(8); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); k.ink(_REP.amber); const nl = pdf.splitTextToSize(s.note, tw); pdf.text(nl, k.M, k.y + 3); k.y += nl.length * 3.6 + 5; }
    });
  });
  k.footer(doc.footer);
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
      if (s.note) k.merge(s.note, { size: 9, color: { argb: _repArgb(_REP.amber) } });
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
  { t: '#', w: 0.022, x: 5 }, { t: 'Supply date', w: 0.078, x: 13 }, { t: 'Vessel', w: 0.115, x: 28, b: 1, wrap: 1 }, { t: 'Port', w: 0.046, x: 9 }, { t: 'Barge', w: 0.058, x: 13 },
  { t: 'VLSFO nom.', w: 0.072, x: 13, k: 'mt' }, { t: 'VLSFO actual', w: 0.08, x: 14, k: 'mt', b: 1 }, { t: 'LSMGO nom.', w: 0.074, x: 13, k: 'mt' }, { t: 'LSMGO actual', w: 0.082, x: 14, k: 'mt', b: 1 },
  { t: 'BDN VLSFO', w: 0.074, x: 16 }, { t: 'BDN LSMGO', w: 0.074, x: 16 }, { t: 'Deal done', w: 0.066, x: 13 }, { t: 'Agent', w: 0.065, x: 20, wrap: 1 }, { t: 'Remarks', w: 0.094, x: 36, wrap: 1 },
];
function _supRow(r, i) {
  const nom = function(v) { const n = Number(v); return v === null || v === undefined || v === '' || !(n > 0) ? null : n; };
  const actV = _recActQty(r, 'v'), actM = _recActQty(r, 'm'), deal = typeof _recDealDate === 'function' ? _recDealDate(r) : '';
  return [i + 1, _bdnSupplyDay(r, 'v'), (r.vessel || r.name || '—') + (r.sts ? ' (STS)' : ''), _supPort(r), _resolveRecordBargeName(r),
    nom(r.vlsfoNom), actV > 0 ? actV : null, nom(r.mgoNom), actM > 0 ? actM : null,
    String(r.bdnV || '').trim(), String(r.bdnM || '').trim(), deal ? _dealDateStr(deal) : '', _supAgent(r), String(r.notes || '').trim()];
}
function _supSection(title, recs, c, lt, totalLabel) {
  let v = 0, m = 0;
  recs.forEach(function(r) { v += _recActQty(r, 'v'); m += _recActQty(r, 'm'); });
  return { t: title, c: c, lt: lt, cols: _SUP_COLS, rows: recs.map(_supRow), empty: 'No completed supply.', v: v, m: m, n: recs.length,
    totals: ['', '', totalLabel || 'Total', '', '', '', _yrR3(v), '', _yrR3(m), '', '', '', '', ''] };
}
function _supTiles(n, v, m) {
  return [{ l: 'Supplies', v: String(n), c: _REP.azure, lt: _REP.azureLt }, { l: 'VLSFO MT', v: _mtStr(v), c: _REP.fuelV, lt: _REP.fuelVLt },
    { l: 'LSMGO MT', v: _mtStr(m), c: _REP.fuelM, lt: _REP.fuelMLt }, { l: 'Total MT', v: _mtStr(v + m), c: _REP.green, lt: _REP.greenLt }];
}
// One month: ym = 'YYYY-MM'.
function _supMonthDoc(ym) {
  const yr = Number(ym.slice(0, 4)), mon = Number(ym.slice(5, 7)) - 1, label = _YR_MONTHS[mon] + ' ' + yr;
  const s = _supSection('Supplies — ' + label, _supRecsOf(yr, mon), _REP.azure, _REP.azureLt);
  return { title: 'Supply records — ' + label, sub: 'Completed supplies · Generated ' + fmt24(new Date()).replace(/\s{2,}/, ' '), file: 'FLOW_Supplies_' + ym, footer: 'FLOW · Supply records · ' + label,
    landscape: true, tiles: _supTiles(s.n, s.v, s.m), count: s.n, sheets: [{ name: 'Supplies ' + MO[mon] + ' ' + yr, sections: [s] }] };
}
// One year, month by month, with a summary. The summary's quantities are the Bunker Quantity
// series (historical months included), so the year total is the one FLOW shows everywhere.
function _supYearDoc(yr) {
  const series = getMonthlyQuantitySeries(yr), seed = FY_SEED_BY_YEAR[yr];
  const palette = [[_REP.azure, _REP.azureLt], [_REP.purple, _REP.purpleLt], [_REP.green, _REP.greenLt]];
  const secs = [], sum = [];
  let n = 0, anySeed = false;
  series.forEach(function(q, m) {
    const recs = _supRecsOf(yr, m), isSeed = !q.live;
    if (isSeed) anySeed = true;
    if (!recs.length && !(q.fo + q.mgo > 0)) return; // a month with nothing
    sum.push([_YR_MONTHS[m] + (isSeed ? ' *' : ''), recs.length || (isSeed ? null : 0), q.fo, q.mgo, q.fo + q.mgo]);
    n += recs.length;
    if (recs.length) { const p = palette[secs.length % palette.length]; secs.push(_supSection(_YR_MONTHS[m] + ' ' + yr + (isSeed ? ' *' : ''), recs, p[0], p[1], 'Total ' + _YR_MONTHS[m])); }
  });
  const tv = series.reduce(function(a, q) { return a + q.fo; }, 0), tm = series.reduce(function(a, q) { return a + q.mgo; }, 0);
  const summary = { t: 'Summary — ' + yr, c: _REP.navy, lt: _REP.zebra, note: anySeed && seed ? _YR_SEED_NOTE : '',
    cols: [{ t: 'Month', w: 0.3, x: 18, b: 1 }, { t: 'Supplies', w: 0.16, x: 11, k: 'int' }, { t: 'VLSFO', w: 0.18, x: 16, k: 'mt' }, { t: 'LSMGO', w: 0.18, x: 16, k: 'mt' }, { t: 'Total', w: 0.18, x: 16, k: 'mt', b: 1 }],
    rows: sum, empty: 'No supply in ' + yr + '.', totals: ['Total ' + yr, n, _yrR3(tv), _yrR3(tm), _yrR3(tv + tm)] };
  return { title: 'Supply records — ' + yr, sub: 'Completed supplies, month by month · Generated ' + fmt24(new Date()).replace(/\s{2,}/, ' '), file: 'FLOW_Supplies_' + yr, footer: 'FLOW · Supply records · ' + yr,
    landscape: true, tiles: _supTiles(n, tv, tm), count: sum.length,
    sheets: [{ name: 'Summary ' + yr, sections: [summary] }, { name: 'Supplies ' + yr, sections: secs.length ? secs : [_supSection('Supplies — ' + yr, [], _REP.azure, _REP.azureLt)] }] };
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
  const perMon = series.map(function() { return 0; });
  recs.forEach(function(r) { perMon[_parseDateLocal(r.supplyDate).getMonth()]++; });
  D.months = series.map(function(q, m) { return { m: m, name: _YR_MONTHS[m], v: q.fo, mg: q.mgo, tot: q.fo + q.mgo, n: perMon[m], seed: !q.live }; });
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
function _ypDoc(yr) {
  const D = _ypData(yr), P = _REP;
  const qCols = function(first) { return [{ t: first, w: 0.31, x: 26, b: 1, wrap: 1 }, { t: 'Deliveries', w: 0.13, x: 12, k: 'int' }, { t: 'VLSFO', w: 0.16, x: 15, k: 'mt' }, { t: 'LSMGO', w: 0.15, x: 15, k: 'mt' }, { t: 'Total', w: 0.16, x: 15, k: 'mt', b: 1 }, { t: 'Share', w: 0.09, x: 9, r: 1 }]; };
  const recTot = D.recV + D.recM;
  const qRows = function(list, max) { return list.slice(0, max || list.length).map(function(g) { return [g.key, g.n, g.v, g.m, g.v + g.m, _yrPct(g.v + g.m, recTot)]; }); };
  const qTot = function(list) { return ['Total', list.reduce(function(a, g) { return a + g.n; }, 0), _yrR3(list.reduce(function(a, g) { return a + g.v; }, 0)), _yrR3(list.reduce(function(a, g) { return a + g.m; }, 0)), _yrR3(list.reduce(function(a, g) { return a + g.v + g.m; }, 0)), '']; };
  const S = [];
  S.push({ t: '1. Quantity delivered, month by month', c: P.navy, lt: P.zebra, note: D.anySeed ? _YR_SEED_NOTE.replace('; supplies are listed where FLOW has them', '') : '',
    cols: [{ t: 'Month', w: 0.24, x: 16, b: 1 }, { t: 'Deliveries', w: 0.14, x: 12, k: 'int' }, { t: 'VLSFO', w: 0.17, x: 15, k: 'mt' }, { t: 'LSMGO', w: 0.16, x: 15, k: 'mt' }, { t: 'Total', w: 0.17, x: 15, k: 'mt', b: 1 }, { t: 'Share', w: 0.12, x: 9, r: 1 }],
    rows: D.months.filter(function(x) { return x.tot > 0 || x.n; }).map(function(x) { return [x.name + (x.seed ? ' *' : ''), x.n || (x.seed ? null : 0), x.v, x.mg, x.tot, _yrPct(x.tot, D.total)]; }),
    empty: 'No supply in ' + yr + '.', totals: ['Total ' + yr, D.n, _yrR3(D.totalV), _yrR3(D.totalM), _yrR3(D.total), ''] });
  S.push({ t: '2. Deliveries', c: P.azure, lt: P.azureLt, cols: [{ t: 'Measure', w: 0.5, x: 34, b: 1 }, { t: 'Value', w: 0.5, x: 24, wrap: 1 }],
    rows: [['Deliveries recorded one by one', String(D.n)], ['Average per delivery', D.n ? _mtStr(D.avg) + ' MT' : '—'],
      ['Largest delivery', D.largest ? (D.largest.vessel || D.largest.name || '—') + ' — ' + _mtStr(_recActQty(D.largest, 'v') + _recActQty(D.largest, 'm')) + ' MT on ' + _bdnSupplyDay(D.largest, 'v') : '—'],
      ['VLSFO only / LSMGO only / both grades', D.mix.v + ' / ' + D.mix.m + ' / ' + D.mix.both], ['Ship-to-ship supplies', String(D.sts)],
      ['Different vessels supplied', String(D.vessels.length)], ['Vessels supplied more than once', String(D.repeat)]], empty: 'None.' });
  S.push({ t: '3. By port', c: P.purple, lt: P.purpleLt, cols: qCols('Port'), rows: qRows(D.ports), totals: D.ports.length ? qTot(D.ports) : null, empty: 'No delivery recorded.' });
  S.push({ t: '4. By anchorage', c: P.purple, lt: P.purpleLt, cols: qCols('Anchorage'), rows: qRows(D.areas), totals: D.areas.length ? qTot(D.areas) : null, empty: 'No delivery recorded.' });
  S.push({ t: '5. By barge', c: P.green, lt: P.greenLt, cols: qCols('Barge'), rows: qRows(D.barges), totals: D.barges.length ? qTot(D.barges) : null, empty: 'No delivery recorded.' });
  S.push({ t: '6. Laycan performance and disputes (Delivery Log)', c: P.amber, lt: P.amberLt,
    cols: [{ t: 'Month', w: 0.24, x: 16, b: 1 }, { t: 'Within laycan', w: 0.15, x: 13, k: 'int' }, { t: 'Before laycan', w: 0.15, x: 13, k: 'int' }, { t: 'After laycan', w: 0.15, x: 13, k: 'int' }, { t: 'On time', w: 0.15, x: 11, r: 1, b: 1 }, { t: 'Disputes', w: 0.16, x: 11, k: 'int' }],
    rows: D.timing.map(function(x) { return [x.name, x.within, x.before, x.after, _yrPct(x.within + x.before, x.all), x.disputes]; }), empty: 'Nothing in the Delivery Log for ' + yr + '.',
    totals: D.timing.length ? ['Total ' + yr, D.tim.within, D.tim.before, D.tim.after, _yrPct(D.tim.within + D.tim.before, D.tim.all), D.tim.disputes] : null });
  S.push({ t: '7. Nominated and actual quantity', c: P.azure, lt: P.azureLt,
    cols: [{ t: 'Grade', w: 0.16, x: 12, g: 1 }, { t: 'Deliveries', w: 0.14, x: 12, k: 'int' }, { t: 'Nominated', w: 0.19, x: 15, k: 'mt' }, { t: 'Actual', w: 0.19, x: 15, k: 'mt', b: 1 }, { t: 'Difference', w: 0.18, x: 15, k: 'mt' }, { t: 'Actual / nom.', w: 0.14, x: 12, r: 1 }],
    rows: D.nomAct.filter(function(x) { return x.n; }).map(function(x) { return [x.grade, x.n, x.nom, x.act, _yrR3(x.act - x.nom), _yrPct(x.act, x.nom)]; }), empty: 'No delivery with a nominated quantity.' });
  S.push({ t: '8. Vessels — the ten largest receivers', c: P.navy, lt: P.zebra, cols: qCols('Vessel'), rows: qRows(D.vessels, 10), empty: 'No delivery recorded.',
    note: D.vessels.length > 10 ? (D.vessels.length - 10) + ' more vessel' + (D.vessels.length - 10 === 1 ? '' : 's') + ' not shown.' : '' });
  S.push({ t: '9. Agents', c: P.purple, lt: P.purpleLt, cols: qCols('Agent'), rows: qRows(D.agents, 10), empty: 'No agent is recorded on the deliveries of ' + yr + '.',
    note: D.noAgent && D.n ? D.noAgent + ' of ' + D.n + ' deliveries have no agent recorded.' : '' });
  const lCols = function(first) { return [{ t: first, w: 0.4, x: 28, b: 1, wrap: 1 }, { t: 'Liftings', w: 0.12, x: 11, k: 'int' }, { t: 'VLSFO', w: 0.16, x: 15, k: 'mt' }, { t: 'LSMGO', w: 0.16, x: 15, k: 'mt' }, { t: 'Total', w: 0.16, x: 15, k: 'mt', b: 1 }]; };
  const lRows = function(list) { return list.map(function(g) { return [g.key || g.name, g.n, g.v, g.m, g.v + g.m]; }); };
  const lTot = ['Total', D.load.n, _yrR3(D.load.v), _yrR3(D.load.m), _yrR3(D.load.v + D.load.m)];
  S.push({ t: '10. Cargo loaded, month by month', c: P.green, lt: P.greenLt, cols: lCols('Month'), rows: lRows(D.loadMonths), totals: D.load.n ? lTot : null, empty: 'No completed loading in ' + yr + '.' });
  S.push({ t: '11. Cargo loaded, by supplier', c: P.green, lt: P.greenLt, cols: lCols('Supplier'), rows: lRows(D.loadSup), totals: D.load.n ? lTot : null, empty: 'No completed loading in ' + yr + '.' });
  S.push({ t: '12. Cargo loaded, by terminal', c: P.green, lt: P.greenLt, cols: lCols('Terminal'), rows: lRows(D.loadTerm), totals: D.load.n ? lTot : null, empty: 'No completed loading in ' + yr + '.' });
  S.push({ t: '13. Loading deals of ' + yr, c: P.amber, lt: P.amberLt,
    cols: [{ t: 'Supplier', w: 0.24, x: 24, b: 1, wrap: 1 }, { t: 'Ref / month', w: 0.18, x: 18, wrap: 1 }, { t: 'Grade', w: 0.1, x: 10, g: 1 }, { t: 'Bought', w: 0.13, x: 14, k: 'mt' }, { t: 'Lifted', w: 0.13, x: 14, k: 'mt' }, { t: 'Left to lift', w: 0.13, x: 14, k: 'mt', b: 1 }, { t: 'Status', w: 0.09, x: 10 }],
    rows: D.deals.map(function(d) { return [d.supplier, [d.ref, d.month].filter(Boolean).join(' · '), d.grade, d.bought, d.lifted, d.left, d.status]; }), empty: 'No loading deal dated ' + yr + '.',
    totals: D.deals.length ? ['Total', '', '', _yrR3(D.deals.reduce(function(a, d) { return a + d.bought; }, 0)), _yrR3(D.deals.reduce(function(a, d) { return a + d.lifted; }, 0)), _yrR3(D.deals.reduce(function(a, d) { return a + d.left; }, 0)), ''] : null });
  S.push({ t: '14. How complete the records are', c: P.red, lt: P.redLt,
    cols: [{ t: 'Detail', w: 0.4, x: 26, b: 1 }, { t: 'Deliveries without it', w: 0.3, x: 20, k: 'int' }, { t: 'Complete', w: 0.3, x: 12, r: 1 }],
    rows: D.n ? D.complete.map(function(x) { return [x[0], x[1], _yrPct(D.n - x[1], D.n)]; }) : [], empty: 'No delivery recorded.' });
  const period = D.current ? '1 January to ' + new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + ' (year to date)' : 'January to December ' + yr;
  return { D: D, title: 'Yearly performance report — ' + yr, sub: D.label + ' · ' + period + ' · Generated ' + D.generated, file: 'FLOW_Yearly_Performance_' + yr, footer: 'FLOW · Yearly performance report · ' + yr,
    tiles: [{ l: 'Total MT', v: _mtStr(D.total), c: P.green, lt: P.greenLt }, { l: 'VLSFO MT', v: _mtStr(D.totalV), c: P.fuelV, lt: P.fuelVLt }, { l: 'LSMGO MT', v: _mtStr(D.totalM), c: P.fuelM, lt: P.fuelMLt },
      { l: 'Deliveries', v: String(D.n), c: P.azure, lt: P.azureLt }, { l: 'On time', v: D.tim.all ? _yrPct(D.tim.within + D.tim.before, D.tim.all) : '—', c: P.amber, lt: P.amberLt }],
    lines: _ypHighlights(D), sheets: [{ name: 'Performance ' + yr, sections: S }] };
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
  await _repDocBusy(btn, 'yearly performance report', function() { return kind === 'xlsx' ? _repDocExcel(doc) : _repDocPdf(doc); });
}
