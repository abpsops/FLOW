/* ══════════════════════════════════════════════════════
   MONTHLY LOADING REPORT — what was loaded in a month, from whom, on which
   dates (Loading Deals page → Monthly loading report → ⬇ Excel / ⬇ PDF).
   • counts completed loadings whose BL date falls in the month, at the BL
     quantity (planned quantity until a BL figure is entered — marked *)
   • supplier = the linked Loading Deal's supplier; a loading with no deal is
     grouped under its terminal, marked "(no deal)"
   • barge transfers are not supplier liftings and are left out
   • loadings of the month not yet completed are listed separately at the end
   Both reports of the Loading Deals page (this one and the per-deal lifting
   report) are drawn with the same kit below: one palette, a title band,
   coloured tiles and a coloured table per section.
   ══════════════════════════════════════════════════════ */
function _ldRepMonthNow() { return _localDateInputStr(new Date()).slice(0, 7); }
function _ldRepMonthLabel(ym) {
  const d = new Date(ym + '-01T00:00:00');
  return isNaN(d.getTime()) ? ym : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}
function _ldRepSupplier(r) {
  const d = r.dealId ? _dealById(r.dealId, true) : null;
  const clean = function(s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
  if (d && clean(d.supplier)) {
    // a loading split over two deals names both
    const ds = _loadingDealParts(r).map(function(p) { return _dealById(p.dealId, true); }).filter(Boolean);
    const uniq = function(a) { return a.filter(function(x, i) { return x && a.indexOf(x) === i; }); };
    return { name: clean(d.supplier), ref: uniq(ds.map(function(x) { return x.ref || ''; })).join(' + '), month: uniq(ds.map(function(x) { return _dealMonthStr(_dealMonth(x)); })).join(' + '), deal: true };
  }
  return { name: (clean(r.terminal) || 'Unknown terminal') + ' (no deal)', ref: '', month: '', deal: false };
}
// The month's report data. ym = 'YYYY-MM'.
function _ldMonthReportData(ym) {
  const recs = (_loadingRecords || []).filter(function(r) { return r && !r.deletedAt && !_isTransfer(r); });
  const lifted = recs.filter(function(r) { return r.completed; }).map(function(r) {
    const bd = _loadingBlDate(r), sp = _ldRepSupplier(r);
    const blEntered = r.blQty != null && r.blQty !== '' && !isNaN(Number(r.blQty));
    return { rec: r, ymd: bd.ymd, dateEntered: bd.entered, supplier: sp.name, ref: sp.ref, dealMonth: sp.month, terminal: r.terminal || '', barge: _ldBargeLabel(r) || '',
      grade: r.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO', planned: Number(r.qty) || 0, qty: _loadingLifted(r), blEntered: blEntered };
  }).filter(function(x) { return String(x.ymd).slice(0, 7) === ym; })
    .sort(function(a, b) { return String(a.ymd).localeCompare(String(b.ymd)) || ((a.rec.completedAt || 0) - (b.rec.completedAt || 0)); });
  // one group per supplier however its name is typed on different deals ("ARAMCO" / "Aramco"); first spelling shown
  const add = function(map, key, x, label) {
    const g = map[key] || (map[key] = { key: label || key, liftings: 0, v: 0, m: 0 });
    g.liftings++; if (x.grade === 'LSMGO') g.m += x.qty; else g.v += x.qty;
  };
  const sup = {}, day = {};
  lifted.forEach(function(x) { add(sup, x.supplier.toUpperCase(), x, x.supplier); add(day, x.ymd, x); });
  const total = function(g) { return g.v + g.m; };
  const bySupplier = Object.values(sup).sort(function(a, b) { return total(b) - total(a) || a.key.localeCompare(b.key); });
  const byDate = Object.values(day).sort(function(a, b) { return a.key.localeCompare(b.key); });
  const tot = { liftings: lifted.length, v: 0, m: 0 };
  lifted.forEach(function(x) { if (x.grade === 'LSMGO') tot.m += x.qty; else tot.v += x.qty; });
  // not yet completed: listed in the month it will count in once done (its end day, as _loadingBlDate does)
  const scheduled = recs.filter(function(r) { return !r.completed && String(_loadingBlDate(r).ymd).slice(0, 7) === ym; })
    .sort(function(a, b) { return new Date(a.startAt) - new Date(b.startAt); })
    .map(function(r) { return { when: _ldStartTxt(r), supplier: _ldRepSupplier(r).name, terminal: r.terminal || '', barge: _ldBargeLabel(r) || '', grade: r.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO', planned: Number(r.qty) || 0 }; });
  return { ym: ym, label: _ldRepMonthLabel(ym), lifted: lifted, bySupplier: bySupplier, byDate: byDate, tot: tot, scheduled: scheduled,
    anyStar: lifted.some(function(x) { return !x.dateEntered || !x.blEntered; }), file: 'FLOW_Loading_Report_' + ym, generated: fmt24(new Date()) };
}
function _ldRepMonth() {
  const el = document.getElementById('ld-rep-month');
  const v = el ? String(el.value || '').trim() : '';
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null;
}
// The one-line summary under the month picker.
function _ldRepRefresh() {
  const el = document.getElementById('ld-rep-month'), out = document.getElementById('ld-rep-summary');
  if (!el || !out) return;
  if (!el.value) el.value = _ldRepMonthNow();
  const ym = _ldRepMonth();
  if (!ym) { out.textContent = 'Pick a month.'; return; }
  const R = _ldMonthReportData(ym);
  out.textContent = R.tot.liftings
    ? R.label + ': ' + R.tot.liftings + ' lifting' + (R.tot.liftings === 1 ? '' : 's') + ' · VLSFO ' + _mtStr(R.tot.v) + ' MT · LSMGO ' + _mtStr(R.tot.m) + ' MT · ' + R.bySupplier.length + ' supplier' + (R.bySupplier.length === 1 ? '' : 's') + (R.scheduled.length ? ' · ' + R.scheduled.length + ' still scheduled' : '')
    : R.label + ': no completed loading yet' + (R.scheduled.length ? ' · ' + R.scheduled.length + ' scheduled' : '') + '.';
}
function _ldRepData() {
  const ym = _ldRepMonth();
  if (!ym) { alert('Pick a month for the loading report.'); return null; }
  return _ldMonthReportData(ym);
}
async function _ldRepBusy(btn, fn) {
  const label = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = 'Preparing…'; }
  await new Promise(function(r) { setTimeout(r, 0); });
  try { await fn(); }
  catch (err) { alert('Could not create the loading report: ' + ((err && err.message) || err)); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
}
/* ── The look of the reports ── */
const _REP = {
  navy: [11, 37, 69], ink: [16, 31, 49], sub: [71, 97, 125], muted: [120, 145, 168], line: [216, 224, 232], zebra: [245, 248, 252], white: [255, 255, 255],
  azure: [14, 122, 155], azureLt: [230, 243, 247], green: [20, 122, 88], greenLt: [226, 242, 235], amber: [184, 121, 15], amberLt: [250, 242, 227],
  purple: [91, 79, 191], purpleLt: [236, 234, 250], red: [174, 58, 46], redLt: [250, 234, 232],
  fuelV: [44, 95, 168], fuelVLt: [232, 239, 249], fuelM: [190, 97, 24], fuelMLt: [250, 238, 225],
};
const _REP_STAR = '* Provisional: BL date or BL quantity not yet entered.';
function _repArgb(c) { return 'FF' + c.map(function(x) { return ('0' + x.toString(16)).slice(-2); }).join('').toUpperCase(); }
function _repGradeColor(g) { return g === 'LSMGO' ? _REP.fuelM : g === 'VLSFO' ? _REP.fuelV : null; }

// Excel: title band, section captions, coloured headers, zebra rows. k.r is the next row.
function _repXlKit(ws, ncols) {
  const L = String.fromCharCode(64 + ncols);
  const thin = { style: 'thin', color: { argb: _repArgb(_REP.line) } }, border = { top: thin, bottom: thin, left: thin, right: thin };
  const fill = function(c) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: _repArgb(c) } }; };
  const k = { r: 1, border: border, fill: fill };
  ws.views = [{ showGridLines: false }];
  ws.pageSetup = { orientation: ncols > 8 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }; // prints one page wide (A4)
  k.merge = function(text, font, bg, height) {
    ws.mergeCells('A' + k.r + ':' + L + k.r);
    const c = ws.getCell('A' + k.r); c.value = text; c.font = font; c.alignment = { vertical: 'middle', indent: 1 };
    if (bg) c.fill = fill(bg);
    if (height) ws.getRow(k.r).height = height;
    k.r++; return c;
  };
  k.band = function(title, sub) {
    k.merge(title, { bold: true, size: 15, color: { argb: 'FFFFFFFF' } }, _REP.navy, 30);
    k.merge(sub, { size: 9, color: { argb: 'FFC4D5E6' } }, _REP.navy, 18);
    ws.mergeCells('A' + k.r + ':' + L + k.r); ws.getCell('A' + k.r).fill = fill(_REP.azure); ws.getRow(k.r).height = 4; k.r += 2;
  };
  k.caption = function(text, c, lt) { k.merge(text, { bold: true, size: 11, color: { argb: _repArgb(c) } }, lt, 20); };
  k.header = function(cells, c) {
    const row = ws.getRow(k.r);
    cells.forEach(function(h, i) { const x = row.getCell(i + 1); x.value = h; x.font = { bold: true, color: { argb: 'FFFFFFFF' } }; x.fill = fill(c); x.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; x.border = border; });
    row.height = 24; k.r++;
  };
  k.zebra = 0;
  // o: { bold, bg (a fill for the whole row — a total), plain (no zebra) }
  k.line = function(vals, numFrom, o) {
    o = o || {};
    const row = ws.getRow(k.r++), bg = o.bg || (!o.plain && k.zebra++ % 2 ? _REP.zebra : null);
    vals.forEach(function(v, i) {
      const c = row.getCell(i + 1); c.value = v; c.border = border;
      if (i >= numFrom && typeof v === 'number') { c.numFmt = _xlMt(v); c.alignment = { horizontal: 'right' }; }
      else if (i === 0) c.alignment = { horizontal: 'center' };
      const gc = typeof v === 'string' ? _repGradeColor(v) : null;
      c.font = gc ? { bold: true, color: { argb: _repArgb(gc) } } : { bold: !!o.bold, color: { argb: _repArgb(_REP.ink) } };
      if (bg) c.fill = fill(bg);
    });
    return row;
  };
  k.empty = function(text) { k.merge(text, { italic: true, color: { argb: _repArgb(_REP.muted) } }); };
  k.gap = function() { k.r++; k.zebra = 0; };
  k.star = function() { k.r++; k.merge(_REP_STAR, { size: 9, color: { argb: _repArgb(_REP.amber) } }); };
  return k;
}

// PDF: the same look. k.y is where the next block starts.
function _repPdfKit(pdf) {
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 14, tw = W - 2 * M;
  const ink = function(c) { pdf.setTextColor(c[0], c[1], c[2]); }, fill = function(c) { pdf.setFillColor(c[0], c[1], c[2]); };
  const k = { W: W, H: H, M: M, tw: tw, y: M, ink: ink, fill: fill };
  k.room = function(h) { if (k.y + h > H - 14) { pdf.addPage(); k.y = M; return true; } return false; };
  k.band = function(title, sub) {
    fill(_REP.navy); pdf.rect(0, 0, W, 26, 'F'); fill(_REP.azure); pdf.rect(0, 26, W, 1.5, 'F');
    pdf.setFont('helvetica', 'bold'); let fs = 16; pdf.setFontSize(fs);
    while (fs > 10 && pdf.getTextWidth(title) > tw) { fs -= 0.5; pdf.setFontSize(fs); }
    ink(_REP.white); pdf.text(title, M, 12, { maxWidth: tw });
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); ink([196, 213, 230]); pdf.text(sub, M, 19.5, { maxWidth: tw });
    k.y = 34;
  };
  // list: [{ l: label, v: value, c: colour, lt: light colour }]
  k.tiles = function(list) {
    const gap = 2.5, bw = (tw - gap * (list.length - 1)) / list.length;
    list.forEach(function(t, i) {
      const x = M + i * (bw + gap);
      fill(t.lt); pdf.rect(x, k.y, bw, 17, 'F'); fill(t.c); pdf.rect(x, k.y, bw, 1.3, 'F');
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); ink(t.c); pdf.text(String(t.l).toUpperCase(), x + 3, k.y + 6.4);
      let fs = 12.5; pdf.setFontSize(fs);
      while (fs > 8 && pdf.getTextWidth(String(t.v)) > bw - 6) { fs -= 0.5; pdf.setFontSize(fs); }
      ink(_REP.ink); pdf.text(String(t.v), x + 3, k.y + 13.4);
    });
    k.y += 22;
  };
  // pairs: [[label, value, colour?]] in two columns on a light panel
  k.details = function(pairs) {
    const rowsN = Math.ceil(pairs.length / 2), h = rowsN * 6 + 4, half = tw / 2;
    fill(_REP.zebra); pdf.rect(M, k.y, tw, h, 'F');
    pairs.forEach(function(p, i) {
      const x = M + 4 + (i % 2) * half, yy = k.y + 6.2 + Math.floor(i / 2) * 6;
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5); ink(_REP.sub); pdf.text(String(p[0]), x, yy);
      pdf.setFont('helvetica', p[2] ? 'bold' : 'normal'); pdf.setFontSize(9.5); ink(p[2] || _REP.ink); pdf.text(String(p[1]), x + 33, yy, { maxWidth: half - 40 });
    });
    k.y += h + 5;
  };
  // parts: [{ l: label, f: share 0..1, c: colour }] on a grey track, with a legend under it
  k.bar = function(parts) {
    fill(_REP.line); pdf.rect(M, k.y, tw, 3, 'F');
    let x = M;
    parts.forEach(function(p) { const w = Math.max(0, Math.min(M + tw - x, tw * p.f)); if (w > 0) { fill(p.c); pdf.rect(x, k.y, w, 3, 'F'); x += w; } });
    k.y += 5.5; x = M;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5);
    parts.forEach(function(p) {
      const t = p.l + ' ' + Math.round(Math.max(0, p.f) * 100) + '%';
      fill(p.c); pdf.rect(x, k.y, 2.2, 2.2, 'F'); ink(_REP.sub); pdf.text(t, x + 3.4, k.y + 2); x += pdf.getTextWidth(t) + 9;
    });
    k.y += 7;
  };
  // cols: [{ t: title, w: width, r: right-aligned, b: bold, g: grade column }] · totals: one cell per column ('' = none)
  k.table = function(caption, c, lt, cols, rows, emptyText, totals) {
    k.room(24);
    fill(c); pdf.rect(M, k.y + 0.6, 1.6, 4.6, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); ink(_REP.navy); pdf.text(caption, M + 4, k.y + 4.4); k.y += 7.5;
    const drawHead = function() {
      fill(c); pdf.rect(M, k.y, tw, 7, 'F');
      pdf.setFontSize(8.5); pdf.setFont('helvetica', 'bold'); ink(_REP.white);
      let x = M; cols.forEach(function(col) { pdf.text(col.t, col.r ? x + col.w - 1.5 : x + 1.5, k.y + 4.8, { align: col.r ? 'right' : 'left' }); x += col.w; });
      k.y += 7;
    };
    drawHead();
    if (!rows.length) { pdf.setFont('helvetica', 'italic'); pdf.setFontSize(9); ink(_REP.muted); pdf.text(emptyText, M + 1.5, k.y + 5); k.y += 11; return; }
    rows.forEach(function(row, ri) {
      // long names wrap: the row is as tall as its tallest cell, so nothing prints over the next row
      pdf.setFontSize(8.8);
      const cells = cols.map(function(col, ci) { pdf.setFont('helvetica', col.b || col.g ? 'bold' : 'normal'); return pdf.splitTextToSize(String(row[ci]), col.w - 3); });
      const rh = 6.5 + (Math.max.apply(null, cells.map(function(l) { return l.length; })) - 1) * 3.8;
      if (k.room(rh + 1)) drawHead();
      if (ri % 2) { fill(_REP.zebra); pdf.rect(M, k.y, tw, rh, 'F'); }
      let x = M;
      cols.forEach(function(col, ci) {
        pdf.setFont('helvetica', col.b || col.g ? 'bold' : 'normal');
        ink((col.g && _repGradeColor(String(row[ci]))) || _REP.ink);
        pdf.text(cells[ci], col.r ? x + col.w - 1.5 : x + 1.5, k.y + 4.5, { align: col.r ? 'right' : 'left', lineHeightFactor: 1.2 }); x += col.w;
      });
      k.y += rh;
    });
    if (totals) {
      k.room(8); fill(lt); pdf.rect(M, k.y, tw, 7, 'F');
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); ink(c);
      let x = M; cols.forEach(function(col, ci) { if (totals[ci] !== '') pdf.text(String(totals[ci]), col.r ? x + col.w - 1.5 : x + 1.5, k.y + 4.8, { align: col.r ? 'right' : 'left' }); x += col.w; });
      k.y += 7;
    }
    k.y += 6;
  };
  k.star = function() { k.room(8); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); ink(_REP.amber); pdf.text(_REP_STAR, M, k.y + 3, { maxWidth: tw }); k.y += 6; };
  k.footer = function(text) {
    const pages = pdf.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      pdf.setPage(i); pdf.setDrawColor(_REP.line[0], _REP.line[1], _REP.line[2]); pdf.setLineWidth(0.2); pdf.line(M, H - 10, W - M, H - 10);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); ink(_REP.muted);
      pdf.text(text, M, H - 6); pdf.text('Page ' + i + ' of ' + pages, W - M, H - 6, { align: 'right' });
    }
  };
  return k;
}

async function loadingMonthReportExcel(btn) {
  const R = _ldRepData();
  if (!R) return;
  await _ldRepBusy(btn, async function() {
    const ExcelJS = await _loadExcelJS();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Loading report');
    ws.columns = [{ width: 6 }, { width: 30 }, { width: 28 }, { width: 16 }, { width: 16 }, { width: 24 }, { width: 14 }, { width: 10 }, { width: 14 }, { width: 14 }];
    const k = _repXlKit(ws, 10);
    const r3 = function(n) { return Math.round((Number(n) || 0) * 1000) / 1000; };
    const tot = function(label) { return ['', label, R.tot.liftings, r3(R.tot.v), r3(R.tot.m), r3(R.tot.v + R.tot.m)]; };
    k.band('Monthly loading report — ' + R.label, 'Generated ' + R.generated);
    k.caption('Total', _REP.navy, _REP.zebra);
    k.header(['', 'Month', 'Liftings', 'VLSFO (MT)', 'LSMGO (MT)', 'Total (MT)'], _REP.navy);
    k.line(tot(R.label), 2, { bold: true, plain: true });
    k.gap();
    k.caption('By supplier', _REP.azure, _REP.azureLt);
    k.header(['#', 'Supplier', 'Liftings', 'VLSFO (MT)', 'LSMGO (MT)', 'Total (MT)'], _REP.azure);
    if (!R.bySupplier.length) k.empty('No completed loading in ' + R.label + '.');
    R.bySupplier.forEach(function(g, i) { k.line([i + 1, g.key, g.liftings, r3(g.v), r3(g.m), r3(g.v + g.m)], 2); });
    if (R.bySupplier.length) k.line(tot('Total'), 2, { bold: true, bg: _REP.azureLt });
    k.gap();
    k.caption('By BL date', _REP.purple, _REP.purpleLt);
    k.header(['#', 'Date', 'Liftings', 'VLSFO (MT)', 'LSMGO (MT)', 'Total (MT)'], _REP.purple);
    if (!R.byDate.length) k.empty('None.');
    R.byDate.forEach(function(g, i) { k.line([i + 1, _dealDateStr(g.key), g.liftings, r3(g.v), r3(g.m), r3(g.v + g.m)], 2); });
    if (R.byDate.length) k.line(tot('Total'), 2, { bold: true, bg: _REP.purpleLt });
    k.gap();
    k.caption('Liftings', _REP.green, _REP.greenLt);
    k.header(['#', 'BL date', 'Supplier', 'Deal ref', 'Deal month', 'Terminal', 'Barge', 'Grade', 'Planned (MT)', 'BL qty (MT)'], _REP.green);
    if (!R.lifted.length) k.empty('None.');
    R.lifted.forEach(function(x, i) {
      const row = k.line([i + 1, _dealDateStr(x.ymd) + (x.dateEntered ? '' : ' *'), x.supplier, x.ref || '—', x.dealMonth || '—', x.terminal, x.barge, x.grade, r3(x.planned), r3(x.qty)], 8);
      const c = row.getCell(10); c.font = { bold: true, color: { argb: _repArgb(x.blEntered ? _REP.ink : _REP.amber) } };
      if (!x.blEntered) c.numFmt = _xlMt(c.value) + '" *"';
    });
    if (R.lifted.length) k.line(['', '', 'Total', '', '', '', '', '', '', r3(R.tot.v + R.tot.m)], 8, { bold: true, bg: _REP.greenLt });
    k.gap();
    k.caption('Scheduled loadings — ' + R.label, _REP.amber, _REP.amberLt);
    k.header(['#', 'Planned start', 'Supplier', '', '', 'Terminal', 'Barge', 'Grade', 'Planned (MT)', ''], _REP.amber);
    if (!R.scheduled.length) k.empty('None.');
    R.scheduled.forEach(function(x, i) { k.line([i + 1, x.when, x.supplier, '', '', x.terminal, x.barge, x.grade, r3(x.planned), ''], 8); });
    if (R.anyStar) k.star();
    const buf = await wb.xlsx.writeBuffer();
    await _flowSaveOrShareBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), R.file + '.xlsx');
  });
}

async function loadingMonthReportPdf(btn) {
  const R = _ldRepData();
  if (!R) return;
  await _ldRepBusy(btn, async function() {
    const jsPDF = await _loadJsPDF();
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const k = _repPdfKit(pdf), tw = k.tw, fmt = function(n) { return _mtStr(n); };
    k.band('Monthly loading report — ' + R.label, 'Generated ' + R.generated);
    k.tiles([
      { l: 'Liftings', v: String(R.tot.liftings), c: _REP.azure, lt: _REP.azureLt },
      { l: 'VLSFO MT', v: fmt(R.tot.v), c: _REP.fuelV, lt: _REP.fuelVLt },
      { l: 'LSMGO MT', v: fmt(R.tot.m), c: _REP.fuelM, lt: _REP.fuelMLt },
      { l: 'Total MT', v: fmt(R.tot.v + R.tot.m), c: _REP.green, lt: _REP.greenLt },
    ]);
    const sumCols = function(first) { return [{ t: '#', w: tw * 0.06 }, { t: first, w: tw * 0.38 }, { t: 'Liftings', w: tw * 0.11, r: 1 }, { t: 'VLSFO MT', w: tw * 0.15, r: 1 }, { t: 'LSMGO MT', w: tw * 0.15, r: 1 }, { t: 'Total MT', w: tw * 0.15, r: 1, b: 1 }]; };
    const totRow = ['', 'Total', String(R.tot.liftings), fmt(R.tot.v), fmt(R.tot.m), fmt(R.tot.v + R.tot.m)];
    k.table('By supplier', _REP.azure, _REP.azureLt, sumCols('Supplier'), R.bySupplier.map(function(g, i) { return [i + 1, g.key, g.liftings, fmt(g.v), fmt(g.m), fmt(g.v + g.m)]; }), 'No completed loading in ' + R.label + '.', R.bySupplier.length ? totRow : null);
    k.table('By BL date', _REP.purple, _REP.purpleLt, sumCols('Date'), R.byDate.map(function(g, i) { return [i + 1, _dealDateStr(g.key), g.liftings, fmt(g.v), fmt(g.m), fmt(g.v + g.m)]; }), 'None.', R.byDate.length ? totRow : null);
    k.table('Liftings', _REP.green, _REP.greenLt,
      [{ t: '#', w: tw * 0.05 }, { t: 'BL date', w: tw * 0.13 }, { t: 'Supplier', w: tw * 0.19 }, { t: 'Deal month', w: tw * 0.11 }, { t: 'Terminal', w: tw * 0.15 }, { t: 'Barge', w: tw * 0.1 }, { t: 'Grade', w: tw * 0.08, g: 1 }, { t: 'Planned MT', w: tw * 0.09, r: 1 }, { t: 'BL qty MT', w: tw * 0.1, r: 1, b: 1 }],
      R.lifted.map(function(x, i) { return [i + 1, _dealDateStr(x.ymd) + (x.dateEntered ? '' : ' *'), x.supplier + (x.ref ? ' · ' + x.ref : ''), x.dealMonth || '—', x.terminal, x.barge, x.grade, fmt(x.planned), fmt(x.qty) + (x.blEntered ? '' : ' *')]; }),
      'None.', R.lifted.length ? ['', '', 'Total', '', '', '', '', '', fmt(R.tot.v + R.tot.m)] : null);
    k.table('Scheduled loadings — ' + R.label, _REP.amber, _REP.amberLt,
      [{ t: '#', w: tw * 0.05 }, { t: 'Planned start', w: tw * 0.2 }, { t: 'Supplier', w: tw * 0.25 }, { t: 'Terminal', w: tw * 0.18 }, { t: 'Barge', w: tw * 0.11 }, { t: 'Grade', w: tw * 0.09, g: 1 }, { t: 'Planned MT', w: tw * 0.12, r: 1 }],
      R.scheduled.map(function(x, i) { return [i + 1, x.when, x.supplier, x.terminal, x.barge, x.grade, fmt(x.planned)]; }), 'None.');
    if (R.anyStar) k.star();
    k.footer('FLOW · Monthly loading report · ' + R.label);
    await _flowSaveOrShareBlob(pdf.output('blob'), R.file + '.pdf');
  });
}
