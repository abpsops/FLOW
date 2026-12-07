/* ─── DOWNLOAD ANALYTICS REPORT ─── */
// Lazy-loads the datalabels plugin (draws exact numbers directly on each
// bar/point) — only needed for the high-quality Analytics export, not the
// normal in-app charts, so it's not loaded on every page view.
async function _loadChartDataLabels() {
  if (typeof ChartDataLabels !== 'undefined') return ChartDataLabels;
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/chartjs-plugin-datalabels/2.2.0/chartjs-plugin-datalabels.min.js';
    s.onload = () => resolve(ChartDataLabels);
    s.onerror = () => reject(new Error('Could not load the chart labels plugin. Check your internet connection.'));
    document.head.appendChild(s);
  });
}

async function downloadAnalyticsReport() {
  const btn = document.querySelector('button[onclick="downloadAnalyticsReport()"]');
  const origLabel = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = 'Preparing high-res charts…'; }
  try {
    await new Promise(r => setTimeout(r, 0));

    // Live + archived completed records (same source as Monthly Report), so
    // "All time" really is all time and matches the report totals.
    const recs = _getAllReportRecords().filter(r => r.supplied);
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});

    // Totals are actual delivered quantities over every completed record,
    // live and archived (_getAllReportRecords) — the export previously
    // counted live records only while labelling the period "All time".
    let totalV = 0, totalM = 0;
    recs.forEach(r => {
      totalV += _recActQty(r, 'v');
      totalM += _recActQty(r, 'm');
    });
    const ops = recs.length;
    const avgV = ops ? (totalV/ops) : 0;

  // Maps each canvas's DOM id to the key it's actually stored under in
  // _chartInstances (inconsistent historically — most use a short name,
  // the newer Bunker Quantity chart uses its full canvas id).
  const chartMap = [
    { canvasId: 'chart-monthly-trend',         instKey: 'monthly-trend',              title: 'Monthly Supply Trend (VLSFO & LSMGO)' },
    { canvasId: 'chart-fuel-mix',               instKey: 'fuel-mix',                   title: 'Barge Performance — Supplied per Grade' },
    { canvasId: 'chart-vessel-vol',             instKey: 'vessel-vol',                 title: 'Top Vessels by Volume (VLSFO + LSMGO)' },
    { canvasId: 'chart-supply-freq',            instKey: 'supply-freq',                title: 'Top Ports by Vessel Count' },
    { canvasId: 'chart-monthly-qty-analytics',  instKey: 'chart-monthly-qty-analytics',title: 'Bunker Quantity — ' + _fySelectedLabel() }
  ];

  let chartsHtml = '';
  let ChartDataLabelsPlugin = null;
  try {
    ChartDataLabelsPlugin = await _loadChartDataLabels();
  } catch (e) {
    console.warn('Datalabels plugin failed to load — export will still work, just without printed numbers:', e.message);
  }
  // IMPORTANT: never call Chart.register(ChartDataLabelsPlugin) here — that
  // registers it GLOBALLY, silently turning on permanent number-overlays
  // on every chart in the whole app (including ones this function never
  // touches, like the dashboard donuts). Instead it's passed directly into
  // each TEMPORARY chart's own `plugins:` array below, scoping it to only
  // that one export-only chart instance.

  for (const { canvasId, instKey, title } of chartMap) {
    const liveChart = _chartInstances[instKey];
    if (!liveChart) continue;

    // Build a completely separate, detached, high-resolution chart from a
    // clone of the live chart's data — the live chart itself is NEVER
    // touched, so there's no restore step needed and no risk of leaving it
    // broken (which is what happened when this used to mutate it in place).
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = 1800;
    tempCanvas.height = 900;
    let tempChart = null;
    try {
      const clonedData = JSON.parse(JSON.stringify(liveChart.data));
      const isLine = liveChart.config.type === 'line';
      const isDonut = liveChart.config.type === 'doughnut' || liveChart.config.type === 'pie';

      tempChart = new Chart(tempCanvas, {
        type: liveChart.config.type,
        data: clonedData,
        plugins: ChartDataLabelsPlugin ? [ChartDataLabelsPlugin] : [],
        options: {
          responsive: false, animation: false, devicePixelRatio: 1, // canvas is already explicitly high-res
          plugins: {
            legend: { display: true, position: 'top', labels: { font: { size: 20, family: 'DM Sans' }, boxWidth: 20, padding: 20, color: '#1a2332' } },
            datalabels: !ChartDataLabelsPlugin ? { display: false } : (isDonut ? {
              color: '#1a2332', font: { size: 18, family: 'DM Mono, monospace', weight: '700' },
              formatter: (value) => value ? fmtMT(value) : ''
            } : {
              color: isLine ? (ctx => ctx.datasetIndex === 0 ? 'rgba(37,99,235,1)' : 'rgba(249,115,22,1)') : '#1a2332',
              anchor: 'end', align: isLine ? 'top' : 'end', offset: 6,
              font: { size: 16, family: 'DM Mono, monospace', weight: '700' },
              formatter: (value) => (typeof value === 'number' && value !== 0) ? fmtMT(value) : ''
            })
          },
          scales: isDonut ? undefined : {
            x: { grid: { display: false }, ticks: { font: { size: 16, family: 'DM Mono' }, color: '#1a2332' } },
            y: { grid: { color: '#E0E0E0' }, ticks: { font: { size: 16, family: 'DM Mono' }, color: '#1a2332', callback: v => fmtMT(v) + ' MT' } }
          }
        }
      });

      const img = tempCanvas.toDataURL('image/png', 1.0);
      chartsHtml += `
        <div style="margin-bottom:32px;page-break-inside:avoid">
          <div style="font-size:11px;font-weight:700;color:var(--ink);text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px;border-left:3px solid #1565C0;padding-left:8px">${title}</div>
          <img src="${img}" style="width:100%;max-width:900px;border:1px solid #E0E0E0;border-radius:6px" />
        </div>`;
    } catch (e) {
      console.warn(`Could not render high-res export for "${title}":`, e.message);
    } finally {
      if (tempChart) tempChart.destroy(); // temp chart + detached canvas are discarded either way — nothing here ever touched the live chart
    }
  }

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
  <title>FLOW Analytics Report — ${dateStr}</title>
  <style>
    body{font-family:'DM Sans',Arial,sans-serif;margin:0;padding:32px 48px;color:#0F1E30;background:#fff}
    .header{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:18px;border-bottom:2px solid #0F1E30;margin-bottom:24px}
    .logo{font-size:22px;font-weight:800;letter-spacing:.05em;color:#0F1E30}
    .logo span{color:#2C5FA8}
    .meta{font-size:11px;color:#555;text-align:right;line-height:1.7}
    .kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px}
    .kpi{background:#F5F8FF;border:1px solid #C8D8F0;border-radius:8px;padding:14px 16px}
    .kpi-label{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#555;display:block;margin-bottom:4px}
    .kpi-value{font-size:20px;font-weight:800;color:#2C5FA8;display:block;font-family:monospace}
    .kpi-sub{font-size:9px;color:#888;margin-top:2px}
    .section-title{font-size:14px;font-weight:700;color:#0F1E30;margin:28px 0 16px;border-bottom:1px solid #E0E0E0;padding-bottom:6px}
    @media print{.kpi-grid{break-inside:avoid}}
  </style>
  </head><body>
  <div class="header">
    <div><div class="logo">FLOW <span>Analytics</span></div><div style="font-size:11px;color:#555;margin-top:4px">Bunker Planning System</div></div>
    <div class="meta">Generated: ${now.toLocaleString()}<br>Records: ${ops}<br>Period: All time</div>
  </div>
  <div class="kpi-grid">
    <div class="kpi"><span class="kpi-label">Total VLSFO Delivered</span><span class="kpi-value">${fmtMT(totalV)} MT</span><div class="kpi-sub">All completed records (live + archived)</div></div>
    <div class="kpi"><span class="kpi-label">Total LSMGO Delivered</span><span class="kpi-value">${fmtMT(totalM)} MT</span><div class="kpi-sub">All completed records (live + archived)</div></div>
    <div class="kpi"><span class="kpi-label">Supply Operations</span><span class="kpi-value">${ops}</span><div class="kpi-sub">Completed deliveries</div></div>
    <div class="kpi"><span class="kpi-label">Avg per Delivery</span><span class="kpi-value">${fmtMT(avgV)} MT</span><div class="kpi-sub">VLSFO average</div></div>
  </div>
  <div class="section-title">Performance Charts</div>
  ${chartsHtml || '<p style="color:#888;font-size:12px">No chart data available. Open Analytics page first to generate charts.</p>'}
  </body></html>`;

  const blob = new Blob([html], {type:'text/html'});
  await _flowSaveOrShareBlob(blob, `FLOW_Analytics_${now.toISOString().slice(0,10)}.html`);
  } catch (e) {
    console.error('Analytics download failed:', e);
    alert('Could not generate the analytics report: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = origLabel; }
  }
}
function downloadChecklist() {
  try {
    if (typeof XLSX === 'undefined') { alert('The Excel export library has not finished loading yet — wait a moment and try again.'); return; }
    const records = Object.values(_checklistRecords || {}).sort(_clDateSort);
    if (!records.length) { alert('No checklist records. Generate the schedule first.'); return; }
    const WB = XLSX.utils.book_new(), ws = {};
    const S = {hdr:{font:{bold:true,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb:'0D1B2A'}},alignment:{horizontal:'center'}}};
    const hdrs = ['S.No.','Vessel','Date of Supply','Barge','Nom. VLSFO (MT)','Actual VLSFO (MT)','BDN No. (VLSFO)','Nom. MGO (MT)','Actual MGO (MT)','BDN No. (LSMGO)','Supplied?','Locked?','Notes'];
    hdrs.forEach((h,c) => ws[XLSX.utils.encode_cell({r:0,c})] = {v:h,t:'s',s:S.hdr});
    records.forEach((rec,i) => {
      const actV = rec.actV !== '' ? parseFloat(rec.actV)||0 : '';
      const actM = rec.actM !== '' ? parseFloat(rec.actM)||0 : '';
      [i+1, rec.vessel, rec.supplyDate ? fmt24(rec.supplyDate) : '—', rec.bargeLabel||'',
       (rec.nomV===null||rec.nomV===undefined)?'':(_nomRange(rec,'V')?_nomQtyTxt(rec,'V',rec.nomV):rec.nomV), actV, rec.bdnV||'',
       (rec.nomM===null||rec.nomM===undefined)?'':(_nomRange(rec,'M')?_nomQtyTxt(rec,'M',rec.nomM):rec.nomM), actM, rec.bdnM||'',
       rec.lockedAt?'YES':'PENDING', rec.lockedAt?'LOCKED':'', rec.notes||'']
        .forEach((v,c) => ws[XLSX.utils.encode_cell({r:i+1,c})] = {v,t:typeof v==='number'?'n':'s'});
    });
    ws['!ref'] = XLSX.utils.encode_range({s:{r:0,c:0},e:{r:records.length,c:12}});
    ws['!cols'] = [{wch:6},{wch:22},{wch:22},{wch:16},{wch:16},{wch:16},{wch:16},{wch:14},{wch:14},{wch:16},{wch:12},{wch:10},{wch:25}];
    XLSX.utils.book_append_sheet(WB, ws, 'Checklist');
    _flowSaveOrShareBlob(new Blob([XLSX.write(WB,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'FLOW_Checklist.xlsx');
  } catch (e) {
    alert('Could not download the checklist: ' + e.message);
  }
}

/* ─── MONTHLY REPORT ─── */
let _reportMode = 'month';
// Date-field example placeholders ("01 Jan 2026") follow the current year.
function _setYearPlaceholders() {
  const y = new Date().getFullYear();
  [['report-from', '01 Jan '], ['report-to', '31 Jan '], ['btr-from', '01 Jan '], ['btr-to', '31 Jan ']].forEach(function(p) {
    const el = document.getElementById(p[0]);
    if (el) el.placeholder = p[1] + y;
  });
}
document.addEventListener('DOMContentLoaded', _setYearPlaceholders);
function openMonthlyReport() {
  if (!_lastSched.length && !_savedSupplies.length) { alert('Run schedule or save some records first.'); return; }
  const now = new Date();
  document.getElementById('report-month').value = now.getMonth();
  document.getElementById('report-year').value  = Math.max(2026, now.getFullYear());
  _setYearPlaceholders();
  setReportMode('month');
  setReportPort('ALL');
  renderMonthlyPreview();
  document.getElementById('monthly-modal').style.display = 'flex';
}
function closeMonthlyReport() {
  document.getElementById('monthly-modal').style.display = 'none';
  _reportPort = 'ALL'; // the FUJ / KFK choice belongs to this window only
}
let _reportPort = 'ALL';
function setReportPort(port) {
  _reportPort = port;
  ['all','fuj','kfk'].forEach(function(p){
    var btn = document.getElementById('report-port-'+p);
    if (!btn) return;
    var active = p.toUpperCase() === port;
    btn.style.background = active ? 'var(--azure)' : 'var(--surface)';
    btn.style.color = active ? '#fff' : 'var(--sub)';
  });
  renderMonthlyPreview();
}
/* The Monthly Report window's FUJ / KFK choice applies to that report (preview,
   downloads, Archive Month) only — callers pass it explicitly. Everything else
   (dashboard, Reports page, Bunker Quantity charts, auto-archive) counts every
   port: the choice used to stay set after closing the window and silently
   filter the dashboard's Distributed chart and the Reports page too. */
function _rowMatchesReportPort(r, port) {
  port = port || 'ALL';
  if (port === 'ALL') return true;
  var areaKey = r.areaCode || r.area || '';
  const _rpMap = { 'FUJ-A':'FUJ', 'FUJ-B':'FUJ', 'KFK-A':'KFK', 'KFK-B':'KFK' };
  var rowPort = _rpMap[areaKey] || _rpMap[Object.keys(_rpMap).find(k => areaKey.includes(k)) || ''];
  if (!rowPort) rowPort = areaKey.includes('KFK') ? 'KFK' : areaKey.includes('FUJ') ? 'FUJ' : null;
  return rowPort === port;
}
function setReportMode(mode) {
  _reportMode = mode;
  document.getElementById('report-mode-month').style.display = mode==='month' ? '' : 'none';
  document.getElementById('report-mode-range').style.display = mode==='range' ? '' : 'none';
  document.getElementById('mode-month-btn').style.background = mode==='month' ? 'var(--azure)' : 'var(--surface)';
  document.getElementById('mode-month-btn').style.color = mode==='month' ? '#fff' : 'var(--sub)';
  document.getElementById('mode-range-btn').style.background = mode==='range' ? 'var(--azure)' : 'var(--surface)';
  document.getElementById('mode-range-btn').style.color = mode==='range' ? '#fff' : 'var(--sub)';
  renderMonthlyPreview();
}
function renderMonthlyPreview() {
  const prev = document.getElementById('monthly-preview'); if (!prev) return;
  let rows, rangeLabel;
  if (_reportMode === 'range') {
    const fromVal = document.getElementById('report-from')?.value, toVal = document.getElementById('report-to')?.value;
    const fromD = fromVal ? parseDT(fromVal) : null, toD = toVal ? parseDT(toVal) : null;
    if (!fromD || !toD) { prev.innerHTML = '<div style="font-size:13px;color:var(--muted);padding:8px 0">Select a From and To date to view the range.</div>'; return; }
    const toEnd = new Date(toD.getFullYear(), toD.getMonth(), toD.getDate(), 23, 59, 59);
    rows = getRowsByRange(fromD, toEnd, _reportPort);
    rangeLabel = `${fmtShort(fromD)} ${fromD.getFullYear()} – ${fmtShort(toD)} ${toD.getFullYear()}`;
  } else {
    const mon = parseInt(document.getElementById('report-month').value), yr = parseInt(document.getElementById('report-year').value);
    rows = getMonthlyRows(mon, yr, _reportPort);
    rangeLabel = `${MO[mon]} ${yr}`;
  }
  if (_reportPort !== 'ALL') rangeLabel += ` — ${_reportPort}`;
  if (!rows.length) { prev.innerHTML = `<div style="font-size:12px;color:var(--muted);padding:10px 14px;background:var(--surface);border-radius:8px;border:none;box-shadow:var(--sh-in-xs)">No <strong>completed and saved</strong> supply records found for ${rangeLabel}.<br><span style="font-size:11px">Only supplies marked as  Completed and saved via the checklist appear in Monthly Reports.</span></div>`; return; }
  const totV = rows.reduce((a,r)=>a+(r.vQ||0),0), totM = rows.reduce((a,r)=>a+(r.mQ||0),0);
  const rpMap = _bargeColorMap();
  prev.innerHTML = `<div style="font-size:12px;color:var(--sub);margin-bottom:8px">${rows.length} record${rows.length>1?'s':''} — <strong>${rangeLabel}</strong></div>
  <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr style="background:var(--ink-solid);color:#fff"><th style="padding:6px 8px;text-align:left">Vessel</th><th style="padding:6px 8px;text-align:right">VLSFO</th><th style="padding:6px 8px;text-align:left">BDN (VLSFO)</th><th style="padding:6px 8px;text-align:left">BDN date</th><th style="padding:6px 8px;text-align:right">MGO</th><th style="padding:6px 8px;text-align:left">BDN (LSMGO)</th><th style="padding:6px 8px;text-align:left">BDN date</th><th style="padding:6px 8px;text-align:left">Barge</th></tr></thead>
  <tbody>${rows.map(r=>`<tr style="border-bottom:.5px solid var(--border2)"><td style="padding:6px 8px;font-weight:500">${esc(r.name)}</td><td style="padding:6px 8px;text-align:right;font-family:DM Mono,monospace">${r.vQ>0?fmtMT(r.vQ):'—'}</td><td style="padding:6px 8px;font-family:DM Mono,monospace">${esc(r.bdnV||'—')}</td><td class="rp-bdn-date" style="padding:6px 8px;font-family:DM Mono,monospace;white-space:nowrap">${esc(_rptBdnDate(r, 'v').text)}</td><td style="padding:6px 8px;text-align:right;font-family:DM Mono,monospace">${r.mQ>0?fmtMT(r.mQ):'—'}</td><td style="padding:6px 8px;font-family:DM Mono,monospace">${esc(r.bdnM||'—')}</td><td class="rp-bdn-date" style="padding:6px 8px;font-family:DM Mono,monospace;white-space:nowrap">${esc(_rptBdnDate(r, 'm').text)}</td><td style="padding:6px 8px">${_bargeDot(r.bargeLabel, rpMap)}${esc(r.bargeLabel||'—')}</td></tr>`).join('')}
  <tr style="background:var(--bg);font-weight:700"><td style="padding:6px 8px">TOTAL</td><td style="padding:6px 8px;text-align:right;font-family:DM Mono,monospace">${fmtMT(totV)} MT</td><td style="padding:6px 8px"></td><td style="padding:6px 8px"></td><td style="padding:6px 8px;text-align:right;font-family:DM Mono,monospace">${fmtMT(totM)} MT</td><td style="padding:6px 8px"></td><td style="padding:6px 8px"></td><td style="padding:6px 8px"></td></tr>
  </tbody></table>${rows.some(r => _rptBdnDate(r, 'v').star || _rptBdnDate(r, 'm').star) ? `<div style="font-size:11px;color:var(--amber);margin-top:6px">${esc(_RPT_BDN_NOTE)}</div>` : ''}`;
}
setTimeout(() => {
  const rm = document.getElementById('report-month'), ry = document.getElementById('report-year');
  if (rm) rm.addEventListener('change', renderMonthlyPreview);
  if (ry) ry.addEventListener('input', renderMonthlyPreview);
}, 100);
function _getAllReportRecords() {
  // Combine live saved supplies + archived records for Monthly Report visibility
  const base = _savedSupplies || [];
  const archRows = [];
  if (typeof _archives !== 'undefined') {
    _liveArchiveEntries().forEach(({ arch }) => { // skips deleted-archive tombstones
          arch.records.forEach(r => {
            archRows.push(Object.assign({}, r, {
              vessel: r.vessel || r.name || 'Unknown',
              vlsfoAct: _recActQty(r, 'v'),
              mgoAct:   _recActQty(r, 'm'),
              supplyDate: r.supplyDate || r.date || (arch.month != null && arch.year != null ? new Date(arch.year, arch.month, 1).toISOString() : arch.archivedAt) || '',
              _noRealDate: !(r.supplyDate || r.date), // older archives kept only the shown date (dateStr)
              supplied: true,
              _fromArchive: true
            }));
          });
    });
  }
  const liveIds = new Set(base.map(r => r.id).filter(Boolean));
  // The same delivery live and archived (_sameDelivery): the live record wins over the
  // archived copy (even after its quantities were edited, which changes the fuzzy key below).
  const liveByCl = new Map();
  base.forEach(r => { if (r && r.checklistUid) { if (!liveByCl.has(r.checklistUid)) liveByCl.set(r.checklistUid, []); liveByCl.get(r.checklistUid).push(r); } });
  // Safety net for the same delivery present BOTH live and archived without
  // a matching id: drop the archived copy when its fuzzy key equals a live
  // record's. Two live records (or two archived ones) are never collapsed —
  // that silently dropped genuine split / repeat deliveries from reports.
  const liveKeys = new Set(base.map(r => _recordDedupeKey(r)));
  const supIds = _supersededIds(base.concat(archRows)); // copies a re-saved / edited record replaced
  // Two archived copies of one delivery that the archive keeps (rows without nomUids are never
  // deleted on a match, and one record can be archived in two months): count the newest.
  const archHidden = new Set(), archByCl = new Map();
  archRows.forEach(r => { if (r.checklistUid) { if (!archByCl.has(r.checklistUid)) archByCl.set(r.checklistUid, []); archByCl.get(r.checklistUid).push(r); } });
  archByCl.forEach(list => {
    if (list.length < 2) return;
    const t = r => Date.parse(r.savedAt || '') || 0, kept = [];
    list.slice().sort((a, b) => t(b) - t(a)).forEach(r => { if (kept.some(k => (k.id && k.id === r.id) || _sameDelivery(k, r))) archHidden.add(r); else kept.push(r); });
  });
  const combined = [...base, ...archRows.filter(r => {
    if (archHidden.has(r)) return false;
    if (r.id && liveIds.has(r.id)) return false;
    if (r.id && supIds.has(r.id)) return false;
    if (r.checklistUid && liveByCl.has(r.checklistUid) && liveByCl.get(r.checklistUid).some(l => _sameDelivery(l, r))) return false;
    const key = _recordDedupeKey(r);
    return !(key.replace(/\|/g, '') && liveKeys.has(key));
  })];
  return combined;
}
function getRowsByRange(fromD, toD, port) {
  return _getAllReportRecords().filter(r => {
    if (!r.supplyDate) return false;
    const d = _parseDateLocal(r.supplyDate);
    return d >= fromD && d <= toD && r.supplied === true && _rowMatchesReportPort(r, port);
  }).sort((a,b) => _parseDateLocal(a.supplyDate) - _parseDateLocal(b.supplyDate))
    // Only supplied rows reach here, so report the ACTUAL quantity (0 is a
    // real actual) — never fall back to the nominated figure.
    .map(r => ({name:r.vessel||r.name, dateStr:r.dateStr||(r.supplyDate?_parseDateLocal(r.supplyDate).toLocaleDateString():'—'), vQ:_recActQty(r,'v'), mQ:_recActQty(r,'m'), bdnV:r.bdnV||'', bdnM:r.bdnM||'', bdnDateV:_bdnYmd(r.bdnDateV), bdnDateM:_bdnYmd(r.bdnDateM), supplyDay:_rptSupplyDay(r), bargeLabel:r.barge||r.bargeLabel, fromSaved:true, fromArchive:!!r._fromArchive, spec:r.spec, agent:r.agent, notes:r.notes, area:r.area, areaCode:r.areaCode}));
}
function getMonthlyRows(mon, yr, port) {
  return _getAllReportRecords().filter(r => {
    if (!r.supplyDate) return false;
    const d = _parseDateLocal(r.supplyDate);
    return d.getMonth() === mon && d.getFullYear() === yr && r.supplied === true && _rowMatchesReportPort(r, port);
  }).sort((a,b) => _parseDateLocal(a.supplyDate) - _parseDateLocal(b.supplyDate))
    .map(r => ({name:r.vessel||r.name, dateStr:r.dateStr||(r.supplyDate?_parseDateLocal(r.supplyDate).toLocaleDateString():'—'), vQ:_recActQty(r,'v'), mQ:_recActQty(r,'m'), bdnV:r.bdnV||'', bdnM:r.bdnM||'', bdnDateV:_bdnYmd(r.bdnDateV), bdnDateM:_bdnYmd(r.bdnDateM), supplyDay:_rptSupplyDay(r), bargeLabel:r.barge||r.bargeLabel, fromSaved:true, fromArchive:!!r._fromArchive, spec:r.spec, agent:r.agent, notes:r.notes, area:r.area, areaCode:r.areaCode}));
}
// BDN date shown in the Monthly Report for one grade: the date entered on the BDN, else the
// supply day (date only; no "*" or note on the report any more, 7 Dec 2026) — nothing for a
// grade that was not supplied.
const _RPT_BDN_NOTE = '* BDN date not entered yet — the supply date is shown.';
function _rptBdnDate(r, g) {
  const ymd = g === 'v' ? r.bdnDateV : r.bdnDateM, qty = g === 'v' ? r.vQ : r.mQ, no = g === 'v' ? r.bdnV : r.bdnM;
  if (!(qty > 0) && !no) return { text: '', star: false }; // that grade was not supplied
  if (ymd) return { text: _dealDateStr(ymd), star: false };
  return r.supplyDay ? { text: _dealDateStr(r.supplyDay), star: false } : { text: '—', star: false };
}
// The Port column of the Monthly Report PDF: the anchorage's name only ("Fujairah Anchorage",
// not "FUJ A — Fujairah Anchorage").
function _rptPortName(area, code) {
  const norm = s => String(s || '').trim().replace(/[\s_-]+/g, ' ').toUpperCase();
  const o = AREA_OPTIONS.find(x => x.value === code) || AREA_OPTIONS.find(x => [x.value, x.label, x.short].some(v => norm(v) === norm(area)))
    || AREA_OPTIONS.find(x => norm(area).startsWith(norm(x.short) + ' ') || norm(area) === norm(x.short));
  if (o) return o.label.split(' — ').slice(1).join(' — ') || o.label;
  const t = String(area || code || '').trim();
  return t.indexOf(' — ') !== -1 ? t.split(' — ').slice(1).join(' — ') : t;
}
// The supply day (YYYY-MM-DD, no time) of a report record: from its supply date, or — for an
// older archived row that kept only the shown date — from that date.
function _rptSupplyDay(r) {
  if (r._noRealDate) { const d = r.dateStr ? parseDT(r.dateStr) : null; return d && !isNaN(d) ? _localDateInputStr(d) : ''; }
  return r.supplyDate ? _localDateInputStr(_parseDateLocal(r.supplyDate)) : '';
}
/* The Monthly Report's letter top and signature bottom (Excel and PDF).
   FUJ Only → to the Harbour Master, Port of Fujairah ("BUNKER SUPPLY AT FUJAIRAH
   OFFSHORE ANCHORAGE / NOVEMBER YEAR 2026"); KFK Only and All Ports → "MONTHLY
   BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11 … for the Month of NOV 2026: -".
   Below the total: Signature / Name / Title. */
const _RPT_MONTHS_FULL = ['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'];
const _RPT_SIGN = { name: 'ALTAF  SIDDIQUI', title: 'OPERATION MANAGER' };
function _rptOrdinalDate(d) { // "01ST DECEMBER 2026"
  const n = d.getDate(), t = n % 100;
  const suf = (t >= 11 && t <= 13) ? 'TH' : ({ 1: 'ST', 2: 'ND', 3: 'RD' })[n % 10] || 'TH';
  return String(n).padStart(2, '0') + suf + ' ' + _RPT_MONTHS_FULL[d.getMonth()] + ' ' + d.getFullYear();
}
function _rptLetter(period, port, rows) {
  const up = d => String(d.getDate()).padStart(2, '0') + ' ' + MO[d.getMonth()].toUpperCase() + ' ' + d.getFullYear();
  // the barges on Barge Fleet (all of them: "our barges"), else those in the report
  let fleet = [];
  try { fleet = typeof getBarges === 'function' ? getBarges() : []; } catch (e) {}
  if (!fleet.length && typeof _bargeConfig !== 'undefined' && _bargeConfig) fleet = _bargeConfig;
  const names = [...new Set(fleet.map(b => String(b.name || '').trim()).filter(Boolean))];
  const barges = names.length ? names : [...new Set(rows.map(r => r.bargeLabel).filter(Boolean))];
  const mt = n => /^M\.?\s*T\b/i.test(n) ? n : 'MT ' + n;
  if (port === 'FUJ') return {
    kind: 'hm', date: 'Date : ' + _rptOrdinalDate(new Date()), to: ['To,', 'The  Harbour Master', 'Port of Fujairah'],
    title: 'BUNKER SUPPLY AT  FUJAIRAH OFFSHORE ANCHORAGE',
    period: period.mode === 'month' ? _RPT_MONTHS_FULL[period.mon] + ' YEAR ' + period.yr : up(period.from) + ' TO ' + up(period.to),
  };
  return {
    kind: 'kfk', titleLead: 'MONTHLY BUNKERING REPORT OF ', titleBarges: barges.map(mt).join(' & '),
    title: 'MONTHLY BUNKERING REPORT OF ' + barges.map(mt).join(' & '),
    intro: 'Please find below the Bunkering Report of our Barges – ' + barges.map((n, i) => i ? n : mt(n)).join(' & ')
      + (period.mode === 'month' ? ' for the Month of ' + MO[period.mon].toUpperCase() + ' ' + period.yr : ' for ' + up(period.from) + ' to ' + up(period.to)) + ': -',
  };
}

async function downloadMonthlyReport(btnEl) {
  let rows, rangeLabel, period;
  if (_reportMode==='range') {
    const fromVal=document.getElementById('report-from')?.value,toVal=document.getElementById('report-to')?.value;
    const fromD=fromVal?parseDT(fromVal):null,toD=toVal?parseDT(toVal):null;
    if(!fromD||!toD){alert('Select a From and To date.');return;}
    const toEnd=new Date(toD.getFullYear(),toD.getMonth(),toD.getDate(),23,59,59);
    rows=getRowsByRange(fromD,toEnd,_reportPort);rangeLabel=`${fmtShort(fromD)}-${fmtShort(toD)}_${toD.getFullYear()}`;
    period={mode:'range',from:fromD,to:toD};
  } else {
    const mon=parseInt(document.getElementById('report-month').value),yr=parseInt(document.getElementById('report-year').value);
    rows=getMonthlyRows(mon,yr,_reportPort);rangeLabel=`${MO[mon]}_${yr}`;
    period={mode:'month',mon,yr};
  }
  if (_reportPort !== 'ALL') rangeLabel += `_${_reportPort}`;
  if (!rows.length){alert('No supplies in selected period.');return;}
  const L = _rptLetter(period, _reportPort, rows);

  const origLabel = btnEl ? btnEl.innerHTML : '';
  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = 'Preparing…'; }
  await new Promise(r => setTimeout(r, 0));

  try {
    const ExcelJS = await _loadExcelJS();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Supply Report', { pageSetup: { orientation:'landscape', fitToPage:true, fitToWidth:1, fitToHeight:0, paperSize:9 } });
    ws.columns = [{width:6},{width:24},{width:15},{width:18},{width:19},{width:15},{width:18},{width:19},{width:16}];

    // The letter top: to the Harbour Master (FUJ) or the barges' monthly report (KFK / all ports)
    let H;
    if (L.kind === 'hm') {
      ws.mergeCells('G1:I1');
      Object.assign(ws.getCell('G1'), { value: L.date });
      ws.getCell('G1').font = { bold:true, size:11, name:'Calibri' };
      L.to.forEach((t, i) => { const c = ws.getCell('A' + (2 + i)); ws.mergeCells('A' + (2 + i) + ':C' + (2 + i)); c.value = t; c.font = { bold:true, size:11, name:'Calibri' }; });
      [[6, L.title], [7, L.period]].forEach(([n, t]) => { ws.mergeCells('A' + n + ':I' + n); const c = ws.getCell('A' + n); c.value = t; c.font = { bold:true, size:12, name:'Times New Roman' }; c.alignment = { horizontal:'center', vertical:'middle' }; ws.getRow(n).height = 18; });
      H = 9;
    } else {
      ws.mergeCells('A2:I2');
      const t = ws.getCell('A2');
      const tf = { size:16, name:'Cambria', color:{argb:'FF1F3864'} };
      t.value = { richText: [{ text: L.titleLead, font: tf }, { text: L.titleBarges, font: Object.assign({ bold:true }, tf) }] };
      t.font = tf;
      t.alignment = { horizontal:'center', vertical:'middle' };
      t.border = { top:{ style:'thin', color:{argb:'FF7F7F7F'} }, bottom:{ style:'thin', color:{argb:'FF7F7F7F'} } };
      ws.getRow(2).height = 30;
      ws.mergeCells('A4:I4');
      const s = ws.getCell('A4');
      s.value = L.intro;
      s.font = { bold:true, size:11, name:'Calibri' };
      s.alignment = { horizontal:'center', vertical:'middle', wrapText:true };
      ws.getRow(4).height = 18;
      H = 6;
    }

    const thinBorder = { style:'thin', color:{argb:'FFD8E0E8'} };
    const border = { top:thinBorder, bottom:thinBorder, left:thinBorder, right:thinBorder };

    // Header row
    const headers = ['S.No.','Vessel Name','VLSFO Qty (MT)','BDN No. (VLSFO)','BDN Date (VLSFO)','MGO Qty (MT)','BDN No. (LSMGO)','BDN Date (LSMGO)','Barge'];
    const VQ = 2, MQ = 5; // quantity columns (0-based)
    const headerRow = ws.getRow(H);
    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i+1);
      cell.value = h;
      cell.font = { bold:true, color:{argb:'FFFFFFFF'} };
      cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb: i===VQ ? 'FF2F6FED' : i===MQ ? 'FFFF7A1A' : 'FF0D1B2A'} };
      cell.alignment = { horizontal:'center', vertical:'middle' };
      cell.border = border;
    });
    headerRow.height = 20;

    // Data rows
    let anyStar = false;
    rows.forEach((r, i) => {
      const row = ws.getRow(H+1+i);
      const alt = i % 2 === 1;
      const dv = _rptBdnDate(r, 'v'), dm = _rptBdnDate(r, 'm');
      if (dv.star || dm.star) anyStar = true;
      const vals = [i+1, r.name, r.vQ||0, r.bdnV||'', dv.text, r.mQ||0, r.bdnM||'', dm.text, r.bargeLabel||''];
      vals.forEach((v, c) => {
        const cell = row.getCell(c+1);
        cell.value = v;
        cell.border = border;
        cell.alignment = { vertical:'middle', horizontal: c===VQ||c===MQ ? 'right' : 'left' };
        if (c === VQ || c === MQ) cell.numFmt = '#,##0.000';
        if (c === VQ) { cell.font = { color:{argb:'FF1D4ED8'}, bold:true }; cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb: alt?'FFE6EFFD':'FFEFF5FF'} }; }
        else if (c === MQ) { cell.font = { color:{argb:'FFC2570A'}, bold:true }; cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb: alt?'FFFDEEDD':'FFFFF6EC'} }; }
        else if (alt) { cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb:'FFF8FAFC'} }; }
      });
    });

    // Total row: orange band, as on the Harbour Master sheet
    const TR = H + 1 + rows.length;
    const totRow = ws.getRow(TR);
    const totV = rows.reduce((a,r)=>a+(r.vQ||0),0), totM = rows.reduce((a,r)=>a+(r.mQ||0),0);
    const totVals = ['', 'Total', totV, '', '', totM, '', '', ''];
    const blk = { style:'thin', color:{argb:'FF000000'} };
    totVals.forEach((v, c) => {
      const cell = totRow.getCell(c+1);
      cell.value = v;
      cell.font = { bold:true, color:{argb:'FF000000'} };
      cell.fill = { type:'pattern', pattern:'solid', fgColor:{argb: c===VQ || c===MQ ? 'FFF4B183' : 'FFF8CBAD'} };
      cell.alignment = { vertical:'middle', horizontal: c===VQ||c===MQ ? 'right' : c===1 ? 'center' : 'left' };
      if (c===VQ || c===MQ) cell.numFmt = '#,##0.000';
      cell.border = { top:blk, bottom:blk, left:blk, right:blk };
    });
    totRow.height = 18;

    let nr = TR + 2;
    if (anyStar) { const n = ws.getCell('A' + nr); ws.mergeCells('A' + nr + ':I' + nr); n.value = _RPT_BDN_NOTE; n.font = { size:9, color:{argb:'FFB8790F'} }; nr++; }
    // Signature / Name / Title
    nr += 2;
    [['Signature :', ''], ['Name :', _RPT_SIGN.name], ['Title   :', _RPT_SIGN.title]].forEach(([k, v], i) => {
      const a = ws.getCell('A' + (nr + i)); ws.mergeCells('A' + (nr + i) + ':B' + (nr + i)); a.value = k; a.font = { bold:true, size:11, name:'Calibri' };
      const b = ws.getCell('C' + (nr + i)); ws.mergeCells('C' + (nr + i) + ':E' + (nr + i)); b.value = v; b.font = { bold:true, size:11, name:'Calibri' };
      if (i === 0) { ws.getRow(nr).height = 42; a.alignment = { vertical:'top' }; } // room to sign
    });
    ws.views = [{ state:'frozen', ySplit:H }];

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    await _flowSaveOrShareBlob(blob, `FLOW_Report_${rangeLabel}.xlsx`);
  } catch (err) {
    alert('Could not generate the Excel file: ' + err.message);
  } finally {
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = origLabel; }
  }
}

async function downloadMonthlyReportPDF(btnEl) {
  let rows, rangeLabel, badge, period;
  if (_reportMode==='range') {
    const fromVal=document.getElementById('report-from')?.value,toVal=document.getElementById('report-to')?.value;
    const fromD=fromVal?parseDT(fromVal):null,toD=toVal?parseDT(toVal):null;
    if(!fromD||!toD){alert('Select a From and To date.');return;}
    const toEnd=new Date(toD.getFullYear(),toD.getMonth(),toD.getDate(),23,59,59);
    rows=getRowsByRange(fromD,toEnd,_reportPort);
    rangeLabel=`${fmtShort(fromD)}-${fmtShort(toD)}_${toD.getFullYear()}`;
    badge=`${fmtShort(fromD)} ${fromD.getFullYear()} – ${fmtShort(toD)} ${toD.getFullYear()}`;
    period={mode:'range',from:fromD,to:toD};
  } else {
    const mon=parseInt(document.getElementById('report-month').value),yr=parseInt(document.getElementById('report-year').value);
    rows=getMonthlyRows(mon,yr,_reportPort);
    rangeLabel=`${MO[mon]}_${yr}`;
    badge=`${MO[mon]} ${yr}`;
    period={mode:'month',mon,yr};
  }
  if (_reportPort !== 'ALL') { rangeLabel += `_${_reportPort}`; badge += ` · ${_reportPort}`; }
  if (!rows.length){alert('No supplies in selected period.');return;}
  const pdfRows = rows.map(r => ({ vessel:r.name, dateStr:r.dateStr, v:r.vQ||0, m:r.mQ||0, bdnV:r.bdnV||'', bdnM:r.bdnM||'', bdnDateV:_rptBdnDate(r, 'v'), bdnDateM:_rptBdnDate(r, 'm'), barge:r.bargeLabel, port:_rptPortName(r.area, r.areaCode) }));
  const totV = rows.reduce((a,r)=>a+(r.vQ||0),0), totM = rows.reduce((a,r)=>a+(r.mQ||0),0);
  const letter = _rptLetter(period, _reportPort, rows);
  const html = _flowReportPDFHTML({
    rows: pdfRows, totV, totM, badge, bdnDates: true, letter, sign: _RPT_SIGN,
    metaLines: [['Generated', fmt24(new Date())], ['Records', rows.length]],
    footerNote: 'Monthly supply report · System-generated for operational reference only.'
  });
  // on the GPS letterhead, landscape (_flowLetterheadPagesHTML lays the pages out)
  await _flowExportReportPDF(html, `FLOW_Report_${rangeLabel}.pdf`, btnEl, { letterhead: true, data: { rows: pdfRows, totV, totM, letter, sign: _RPT_SIGN } });
}

/* ─── DOWNLOAD EXCEL ─── */
/* ── Voyage Schedule / nominations Excel ── one sheet, laid out and coloured
   like the app (ExcelJS — the plain XLSX writer drops every colour):
   navy title and header, frozen header with filters, banded rows with thin
   borders, quantities right-aligned in the grade colour, laycan status green
   (on laycan) / amber (delayed), the supply plan in blue, a totals row.
   Columns keep their old order (S.No. … Sampling / Manifold) and add Barge,
   IMO and Deal Done Date at the end. */
async function downloadExcel() {
  if (!_lastSched.length) { alert('Run the schedule first.'); return; }
  const ExcelJS = await _loadExcelJS();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Voyage Schedule', { pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
  const NAVY = 'FF0D1B2A', LINE = 'FFD8E0E8', BAND = 'FFF5F8FB', MUTED = 'FF8A9BAC';
  const thin = { style: 'thin', color: { argb: LINE } }, border = { top: thin, bottom: thin, left: thin, right: thin };
  const fill = function(argb) { return { type: 'pattern', pattern: 'solid', fgColor: { argb: argb } }; };
  const hdrs = ['S.No.', 'Vessel Name', 'Anchorage', 'FO (MT)', 'MGO (MT)', 'Spec', 'Nominated Laycan', 'Actual ETA', 'Supply Start', 'ETC', 'Supply Plan', 'Laycan Status', 'Agent', 'Sampling / Manifold', 'Barge', 'IMO', 'Deal Done Date'];
  const widths = [7, 26, 30, 12, 12, 15, 20, 24, 20, 20, 22, 14, 22, 20, 12, 11, 16];
  ws.columns = widths.map(function(w) { return { width: w }; });
  const last = String.fromCharCode(64 + hdrs.length); // Q
  let r = 1;
  ws.mergeCells('A1:' + last + '1');
  Object.assign(ws.getCell('A1'), { value: 'FLOW — Voyage Schedule & Vessel Nominations' });
  ws.getCell('A1').font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } };
  ws.getCell('A1').fill = fill(NAVY);
  ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;
  ws.mergeCells('A2:' + last + '2');
  ws.getCell('A2').value = 'Generated ' + fmt24(new Date());
  ws.getCell('A2').font = { size: 9, color: { argb: MUTED } };
  ws.getCell('A2').alignment = { horizontal: 'left', indent: 1 };
  r = 4;
  // Summary: four label / value pairs
  const totV = _lastSched.reduce(function(a, i) { return a + (i.vQ || 0); }, 0), totM = _lastSched.reduce(function(a, i) { return a + (i.mQ || 0); }, 0);
  const openV = Object.values(_bargeStates || {}).reduce(function(x, bs) { return x + (bs._openingV || 0); }, 0);
  const openM = Object.values(_bargeStates || {}).reduce(function(x, bs) { return x + (bs._openingM || 0); }, 0);
  // one line each: label in column B, figure in column C
  [['Total VLSFO Supplied', Math.round(totV)], ['Total MGO Supplied', Math.round(totM)], ['Closing VLSFO ROB', openV - Math.round(totV)], ['Closing MGO ROB', openM - Math.round(totM)]].forEach(function(p) {
    const lc = ws.getRow(r).getCell(2), vc = ws.getRow(r).getCell(3);
    lc.value = p[0]; lc.font = { size: 10, bold: true, color: { argb: 'FF4A6278' } }; lc.fill = fill('FFF2F5F9'); lc.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 }; lc.border = border;
    vc.value = p[1]; vc.numFmt = '#,##0" MT"'; vc.font = { bold: true, size: 11, color: { argb: NAVY } }; vc.fill = fill('FFF2F5F9'); vc.alignment = { horizontal: 'right', vertical: 'middle', indent: 1 }; vc.border = border;
    ws.getRow(r).height = 18; r++;
  });
  r += 1;
  // Header
  const hr = ws.getRow(r);
  hdrs.forEach(function(h, c) {
    const cell = hr.getCell(c + 1);
    cell.value = h; cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5 }; cell.fill = fill(NAVY);
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; cell.border = border;
  });
  hr.height = 30;
  const headRow = r;
  ws.views = [{ state: 'frozen', ySplit: headRow, xSplit: 2 }];
  ws.autoFilter = { from: { row: headRow, column: 1 }, to: { row: headRow, column: hdrs.length } };
  r++;
  const cardIds = {};
  document.querySelectorAll('.vcard[id^="vessel-"]').forEach(function(c) { const id = c.id.replace('vessel-', ''); cardIds[c.dataset.nomUid || ''] = _cardIds(id); });
  let sumV = 0, sumM = 0;
  _lastSched.forEach(function(item, idx) {
    // "After <vessel>" only makes sense within the same barge's sequence.
    const sameBarge = _lastSched.filter(function(x) { return (x.bargeLabel || '') === (item.bargeLabel || ''); });
    const plan = classifySeq(item, sameBarge.indexOf(item), sameBarge).label;
    const areaLabel = (AREA_OPTIONS.find(function(o) { return o.value === item.area; }) || {}).label || item.area || '—';
    const nomV = (item.nomVQ !== undefined && item.nomVQ !== null) ? item.nomVQ : item.vQ, nomM = (item.nomMQ !== undefined && item.nomMQ !== null) ? item.nomMQ : item.mQ;
    sumV += Number(nomV) || 0; sumM += Number(nomM) || 0;
    const ids = cardIds[item.nomUid || ''] || {};
    const imo = _vidNorm(ids.imo || '');
    const deal = _dealDateTxt(_dealDateForNom(item.nomUid, item.name));
    // a ranged nomination exports as text "500–600" (the planning figure is its top)
    const q = function(g, n) { return _nomRange(item, g) ? _nomQtyTxt(item, g, n) : (n ? Number(n) : '—'); };
    const vals = [item.sno, item.name, areaLabel, q('V', nomV), q('M', nomM), item.spec || '—', fmtLC(item.lc), _itemEtaTxt(item),
      fmt24(item.bargeStart), fmt24(item.etc), plan, item.isDelayed ? 'Delayed' : 'On Laycan', item.agent || '—', item.mani || '—',
      item.bargeLabel || '—', imo || '—', deal || '—'];
    const row = ws.getRow(r++);
    const band = idx % 2 ? fill(BAND) : null;
    vals.forEach(function(v, c) {
      const cell = row.getCell(c + 1);
      cell.value = v; cell.border = border;
      cell.alignment = { horizontal: [1, 12].indexOf(c) !== -1 ? 'left' : ([3, 4].indexOf(c) !== -1 ? 'right' : 'center'), vertical: 'middle', wrapText: true };
      if (band) cell.fill = band;
      if (v === '—') cell.font = { color: { argb: MUTED } };
    });
    row.getCell(2).font = { bold: true, color: { argb: NAVY } };
    [[4, 'FF1A6FD4'], [5, 'FF0E8A5F']].forEach(function(x) { const c = row.getCell(x[0]); if (typeof c.value === 'number') c.numFmt = '#,##0'; if (c.value !== '—') c.font = { bold: true, color: { argb: x[1] } }; });
    const pc = row.getCell(11); pc.fill = fill('FFEBF3FD'); pc.font = { color: { argb: 'FF1A6FD4' }, size: 10 };
    const sc = row.getCell(12);
    sc.fill = fill(item.isDelayed ? 'FFFFF5E0' : 'FFE5F5EC'); sc.font = { bold: true, color: { argb: item.isDelayed ? 'FFC97B00' : 'FF1E6E3E' } };
  });
  // Totals
  const tr = ws.getRow(r);
  tr.getCell(2).value = 'Total (' + _lastSched.length + ' vessel' + (_lastSched.length !== 1 ? 's' : '') + ')';
  tr.getCell(4).value = Math.round(sumV); tr.getCell(5).value = Math.round(sumM);
  for (let c = 1; c <= hdrs.length; c++) {
    const cell = tr.getCell(c);
    cell.fill = fill('FFE8EEF5'); cell.border = { top: { style: 'medium', color: { argb: NAVY } }, bottom: thin, left: thin, right: thin };
    cell.font = { bold: true, color: { argb: NAVY } };
    cell.alignment = { horizontal: c === 2 ? 'left' : (c === 4 || c === 5 ? 'right' : 'center'), vertical: 'middle' };
  }
  tr.getCell(4).numFmt = '#,##0'; tr.getCell(5).numFmt = '#,##0';
  tr.height = 22;
  const buf = await wb.xlsx.writeBuffer();
  await _flowSaveOrShareBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `FLOW_Schedule_${fmt24(new Date()).replace(/\s+/g, '-').replace(/:/g, '')}.xlsx`);
}


// Times below come from toLocale*String() with no timeZone, i.e. the
// browser's LOCAL time — they were wrongly labelled "UTC". Name the real zone.
function _localTzLabel(d) {
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' }).formatToParts(d || new Date()).find(x => x.type === 'timeZoneName');
    if (p && p.value) return p.value;
  } catch (e) {}
  return 'local time';
}
/* ── Download Schedule as PDF (print-to-PDF the voyage table) ── */
async function downloadBargePDF(bargeId, btnEl) {
  if (!_lastSched || !_lastSched.length) { alert('Generate the schedule first.'); return; }
  const b = _bargeConfig.find(x => x.id == bargeId);
  if (!b) return;
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}) + ' ' + now.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}) + ' ' + _localTzLabel(now);

  // Get the table for this specific barge only
  const tabEl = document.getElementById('voy-tab-' + bargeId);
  const tbl = tabEl ? tabEl.querySelector('.voy-tbl') : null;

  // Fallback: single barge - get first table in voy-barge-tabs
  const singleTbl = !tbl ? document.querySelector('#voy-barge-tabs .voy-tbl') : null;
  const targetTbl = tbl || singleTbl;

  if (!targetTbl) { alert('No schedule table found for ' + b.name + '. Generate schedule first.'); return; }

  // Only ticked rows go into the PDF — same selection the Print/Download as
  // Image actions already respect. Work on a CLONE of the table (never the
  // live DOM) so unchecked rows and the checkbox column are genuinely
  // removed from the captured HTML, not just visually hidden — the live
  // table on screen is completely untouched by this function.
  const allChecks = Array.from(targetTbl.querySelectorAll('.voy-print-chk'));
  const checkedCount = allChecks.filter(c => c.checked).length;
  if (allChecks.length && checkedCount === 0) {
    alert('No vessels selected.\nUse the Print checkboxes in the Voyage Schedule table to choose which vessels to include in the PDF.');
    return;
  }

  const tblClone = targetTbl.cloneNode(true);
  tblClone.querySelectorAll('.bg-dot').forEach(function(d) { d.remove(); }); // the barge colour is for the screen; exports stay as they were
  if (allChecks.length) {
    // Remove unchecked rows entirely from the clone
    Array.from(tblClone.querySelectorAll('.voy-print-chk')).forEach(chk => {
      if (!chk.checked) {
        const row = chk.closest('tr');
        if (row) row.remove();
      }
    });
    // Remove the checkbox column entirely (header + every remaining row)
    tblClone.querySelectorAll('tr').forEach(row => {
      const firstCell = row.querySelector('th, td');
      if (firstCell && (firstCell.querySelector('.voy-print-chk') || firstCell.querySelector('#voy-select-all'))) {
        firstCell.remove();
      }
    });
  }

  const tableHtml = tblClone.outerHTML;
  if (!tableHtml) { alert('No schedule table found for ' + b.name + '. Generate schedule first.'); return; }

  const origLabel = btnEl ? btnEl.innerHTML : '';
  if (btnEl) {
    btnEl.disabled = true;
    btnEl.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" style="animation:spin .8s linear infinite"><path d="M21 12a9 9 0 1 1-2.64-6.36"/></svg> Preparing PDF…';
  }
  // Yield so the spinner above actually paints before the heavy rendering
  // below runs (same fix as the PNG export buttons).
  await new Promise(r => setTimeout(r, 0));

  // Build the exact same styled document as before, but off-screen in THIS
  // page (not a popup window — popups get blocked, and more importantly a
  // separate window can't be captured/downloaded directly). html2canvas
  // rasterizes it, jsPDF embeds that as a real PDF page, and the file goes
  // straight to disk — no print dialog, no "now click Save as PDF" step.
  const container = document.createElement('div');
  container.style.cssText = 'position:fixed; left:-99999px; top:0; width:1600px; background:#fff;';
  container.innerHTML = `
    <div style="font-family:'Segoe UI',Arial,sans-serif; font-size:9pt; color:#0F1E30; background:#fff; padding:16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 0 8px;border-bottom:2px solid #0F1E30;margin-bottom:12px;">
        <div>
          <div style="font-size:16pt;font-weight:700;color:#0F1E30">Bunker Schedule — Voyage Plan</div>
          <div style="display:inline-block;padding:3px 12px;background:#0F1E30;color:#fff;border-radius:20px;font-size:9pt;font-weight:700;margin-top:4px">${esc(b.name)}</div>
        </div>
        <div style="text-align:right;font-size:8.5pt;color:#7891A8">
          <div><strong>Generated:</strong> ${dateStr}</div>
          <div><strong>Vessels:</strong> ${(_lastSched||[]).filter(x=>(x.bargeLabel||'')===(b.name)).length}</div>
        </div>
      </div>
      <style>
        table { width:100%; border-collapse:collapse; font-size:7.5pt; }
        thead { background:#0F1E30; }
        th { color:rgba(255,255,255,.72); padding:5px 6px; text-align:left; font-size:7pt; font-weight:700; letter-spacing:.06em; white-space:nowrap; text-transform:uppercase; }
        td { padding:5px 6px; border-bottom:0.5pt solid #E2E8F0; vertical-align:middle; }
        tr:nth-child(even) td { background:#F8FAFC; }
        .stag { font-size:6.5pt; font-weight:700; padding:1px 5px; border-radius:10px; display:inline-block; border:1px solid; }
        .st-ok { background:#DCFCE7; color:#15803D; border-color:#86EFAC; }
        .st-dl { background:#FEF3C7; color:#B45309; border-color:#F59E0B; }
        .lc-rng { font-family:monospace; font-size:7pt; font-weight:600; }
        .lc-rng.in { color:#15803D; } .lc-rng.out { color:#B45309; }
      </style>
      ${tableHtml}
      <div style="margin-top:14px;padding-top:8px;border-top:1px solid #E2E8F0;font-size:7.5pt;color:#7891A8;text-align:center">FLOW — Bunker Planning System · ${esc(b.name)} Schedule · System-generated for operational reference only.</div>
    </div>
  `;
  document.body.appendChild(container);

  try {
    const html2canvasFn = await _loadHtml2Canvas();
    const jsPDF = await _loadJsPDF();

    const canvas = await html2canvasFn(container, {
      backgroundColor: '#ffffff',
      scale: 2,
      useCORS: true,
      logging: false,
      width: container.scrollWidth,
      height: container.scrollHeight
    });

    // A3 landscape, matching the original print layout's page size.
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgRatio = canvas.height / canvas.width;
    let renderW = pageW - 16; // ~8mm margin each side, matching the original @page margin
    let renderH = renderW * imgRatio;
    if (renderH > pageH - 16) { renderH = pageH - 16; renderW = renderH / imgRatio; }
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(imgData, 'PNG', (pageW - renderW) / 2, 8, renderW, renderH);

    const blob = pdf.output('blob');
    const filename = `FLOW_${b.name.replace(/\s+/g,'_')}_Schedule_${fmt24(now).replace(/\s+/g,'-').replace(/:/g,'')}.pdf`;
    await _flowSaveOrShareBlob(blob, filename);
  } catch (err) {
    alert('Could not generate the PDF: ' + err.message);
  } finally {
    document.body.removeChild(container);
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = origLabel; }
  }
}

function downloadSchedulePDF() {
  // Redirect to first barge PDF for backwards compatibility
  if (_bargeConfig && _bargeConfig.length) downloadBargePDF(_bargeConfig[0].id);
}


function downloadExcelForBarge(bargeId) {
  if (!_lastSched.length){alert('Run schedule first.');return;}
  const b=_bargeConfig.find(x=>x.id===bargeId);if(!b)return;
  const rows=_lastSched.filter(item=>item.bargeLabel===b.name);
  if(!rows.length){alert(`No vessels assigned to ${b.name}.`);return;}
  const WB=XLSX.utils.book_new(),ws={};
  const S={hdr:{font:{bold:true,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb:'0D1B2A'}},alignment:{horizontal:'center',wrapText:true}}};
  ws[XLSX.utils.encode_cell({r:0,c:0})]={v:`Voyage Schedule — ${b.name}`,t:'s',s:{font:{bold:true,sz:13}}};
  ['S.No.','Vessel','Anchorage','FO (MT)','MGO (MT)','Spec','Nominated Laycan','Actual ETA','Supply Start','ETC','Supply Plan','Laycan Status','PAQ','Agent','Sampling/Manifold'].forEach((h,c)=>ws[XLSX.utils.encode_cell({r:2,c})]={v:h,t:'s',s:S.hdr});
  rows.forEach((item,i)=>{
    const areaLabel=AREA_OPTIONS.find(o=>o.value===item.area)?.label||item.area||'';
    const seqXl = classifySeq(item, i, rows);
    const nomV=(item.nomVQ!==undefined&&item.nomVQ!==null)?item.nomVQ:item.vQ, nomM=(item.nomMQ!==undefined&&item.nomMQ!==null)?item.nomMQ:item.mQ;
    [item.sno,item.name,areaLabel,_nomRange(item,'V')?_nomQtyTxt(item,'V',nomV):(nomV||0),_nomRange(item,'M')?_nomQtyTxt(item,'M',nomM):(nomM||0),item.spec||'',fmtLC(item.lc),_itemEtaTxt(item),fmt24(item.bargeStart),fmt24(item.etc),seqXl.label,item.isDelayed?'Delayed':'On Laycan',item.paq==='yes'?'Received':'Pending',item.agent||'',item.mani||''].forEach((v,c)=>ws[XLSX.utils.encode_cell({r:3+i,c})]={v,t:typeof v==='number'?'n':'s'});
  });
  ws['!ref']=XLSX.utils.encode_range({s:{r:0,c:0},e:{r:3+rows.length-1,c:14}});
  ws['!cols']=[{wch:6},{wch:20},{wch:14},{wch:10},{wch:10},{wch:14},{wch:18},{wch:22},{wch:22},{wch:22},{wch:20},{wch:14},{wch:10},{wch:12},{wch:22}];
  XLSX.utils.book_append_sheet(WB,ws,b.name.substring(0,30));
  _flowSaveOrShareBlob(new Blob([XLSX.write(WB,{bookType:'xlsx',type:'array'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), `FLOW_${b.name.replace(/\s+/g,'_')}_${fmt24(new Date()).replace(/\s+/g,'-').replace(/:/g,'')}.xlsx`);
}

