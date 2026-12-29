/* ── GLOBAL SEARCH (vessel name / BDN No.) ─────────────────────────
   Searches across the three places a vessel name lives — live
   Nomination cards (DOM inputs), the generated Schedule (_lastSched),
   and Saved Records (_savedSupplies) — and lets the operator jump
   straight to it instead of hunting through pages/sidebar tabs by hand.
   It also finds a delivery by its BDN number (see BDN SEARCH below). */
function _globalSearchClose() {
  const box = document.getElementById('global-search-results');
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
}

function _globalSearchRun(qRaw) {
  const q = (qRaw || '').trim().toLowerCase();
  const box = document.getElementById('global-search-results');
  if (!box) return;
  if (!q) { _globalSearchClose(); return; }

  const results = [];

  // 1) Live nomination cards — read straight from the DOM inputs so this
  // always reflects exactly what's on screen, including unsaved edits.
  // A query of 3+ digits also finds a nomination by its IMO / MMSI.
  const qDigits = /^[\d\s.\-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  document.querySelectorAll('.vcard').forEach(function(card) {
    const nameInput = card.querySelector('input[id$="-name"]');
    const name = nameInput ? nameInput.value.trim() : '';
    const cardId = card.id.replace('vessel-', '');
    if (name && name.toLowerCase().includes(q)) {
      results.push({ type: 'Nomination', label: name, sub: 'Vessel Nominations', action: function() { _globalSearchGoNomination(cardId); } });
    } else if (qDigits.length >= 3 && /^vessel-/.test(card.id)) {
      const ids = _cardIds(cardId), imo = _vidNorm(ids.imo), mmsi = _vidNorm(ids.mmsi);
      const hit = (imo && imo.includes(qDigits)) ? 'IMO ' + imo : ((mmsi && mmsi.includes(qDigits)) ? 'MMSI ' + mmsi : '');
      if (hit) results.push({ type: 'Nomination', label: name || '(unnamed vessel)', sub: hit + ' · Vessel Nominations', action: function() { _globalSearchGoNomination(cardId); } });
    }
  });

  // 2) Generated schedule
  (typeof _lastSched !== 'undefined' ? _lastSched : []).forEach(function(item) {
    if (item.name && item.name.toLowerCase().includes(q)) {
      const etaStr = (item.eta instanceof Date && !isNaN(item.eta)) ? (item.etaWin ? _fmtEtaWinShort(item.eta, item.etaWin) : fmtShort(item.eta)) : '';
      results.push({ type: 'Schedule', label: item.name, sub: etaStr ? ('ETA ' + etaStr) : 'Bunker Schedule', action: function() { _globalSearchGoSchedule(item.sno); } });
    }
  });

  // 3) Saved supply records
  (typeof _savedSupplies !== 'undefined' ? _savedSupplies : []).forEach(function(rec) {
    if (rec.vessel && rec.vessel.toLowerCase().includes(q)) {
      results.push({ type: 'Record', label: rec.vessel, sub: rec.dateStr || 'Saved Record', action: function() { _globalSearchGoRecords(); } });
    }
  });

  // 4) BDN numbers — saved and archived deliveries. A query with a digit in it is most
  // likely a BDN number, so those hits come first; clicking one opens the BDN details.
  const bdnHits = _bdnSearch(qRaw).slice(0, 12).map(function(h) {
    return { type: 'BDN', label: h.bdn + ' — ' + (h.rec.vessel || '—'), sub: (h.g === 'v' ? 'VLSFO' : 'LSMGO') + ' · ' + _bdnSupplyDay(h.rec, h.g), action: function() { openBdnDetails(h.rec, h.g); } };
  });
  if (/\d/.test(q)) Array.prototype.unshift.apply(results, bdnHits); else Array.prototype.push.apply(results, bdnHits);

  if (!results.length) {
    box.innerHTML = '<div style="padding:14px 16px;font-size:12.5px;color:var(--muted)">No vessel or BDN No. matching "' + esc(qRaw) + '"</div>';
    box.style.display = 'block';
    return;
  }

  const badgeColor = { Nomination: 'var(--azure)', Schedule: 'var(--teal)', Record: 'var(--amber)', BDN: 'var(--purple, #5B4FBF)' };
  box.innerHTML = results.slice(0, 25).map(function(r, i) {
    return '<div class="gs-result" data-idx="' + i + '" style="display:flex;align-items:center;gap:10px;padding:9px 14px;cursor:pointer;font-size:12.5px;border-bottom:1px solid rgba(13,27,42,.05)" onmouseover="this.style.background=\'var(--surface)\'" onmouseout="this.style.background=\'\'">' +
      '<span style="font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#fff;background:' + (badgeColor[r.type] || 'var(--muted)') + ';border-radius:5px;padding:2px 7px;flex-shrink:0">' + esc(r.type) + '</span>' +
      '<span style="flex:1;font-weight:600;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(r.label) + '</span>' +
      '<span style="color:var(--muted);font-size:11px;white-space:nowrap">' + esc(r.sub) + '</span>' +
      '</div>';
  }).join('');
  box.style.display = 'block';

  Array.prototype.forEach.call(box.querySelectorAll('.gs-result'), function(el, i) {
    el.addEventListener('click', function() {
      results[i].action();
      _globalSearchClose();
      const input = document.getElementById('global-search-input');
      if (input) { input.value = ''; input.blur(); }
    });
  });
}

/* ── BDN SEARCH ────────────────────────────────────────────────────
   Typing a BDN number in the top-bar search finds the delivery it belongs to — among the
   saved supply records and the archived ones — and opens a panel with everything known
   about it: vessel, when the nomination was added, the nomination's details, nominated and
   actual quantities, BDN numbers and dates of both grades, and the remarks.
   Numbers are compared without spaces, dashes, slashes or letter case ("abp-1024/26" finds
   "ABP 1024 / 26"); two characters are enough to start. */
function _bdnNorm(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
// The day the delivery was supplied. The BDN is dated on the day of supply, so the BDN date
// is the supply date: of the grade that was searched for, else of the other grade. Only a
// delivery with no BDN date at all falls back to the record's own (scheduled) date.
function _bdnSupplyDay(r, g) {
  const ymd = r ? (_bdnYmd(g === 'm' ? r.bdnDateM : r.bdnDateV) || _bdnYmd(g === 'm' ? r.bdnDateV : r.bdnDateM)) : '';
  if (ymd) return _dealDateStr(ymd);
  const d = r && r.supplyDate ? _parseDateLocal(r.supplyDate) : null;
  if (d && !isNaN(d.getTime()) && !r._noRealDate) return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  return (r && r.dateStr) ? String(r.dateStr).replace(/\s+\d{1,2}:\d{2}.*$/, '') : '—';
}
// [{ rec, g: 'v' | 'm', bdn, exact }] — exact matches first, then the most recent delivery.
function _bdnSearch(qRaw) {
  const q = _bdnNorm(qRaw);
  if (q.length < 2) return [];
  const recs = typeof _getAllReportRecords === 'function' ? _getAllReportRecords() : (typeof _savedSupplies !== 'undefined' ? _savedSupplies : []);
  const hits = [];
  recs.forEach(function(r) {
    if (!r) return;
    [['v', r.bdnV], ['m', r.bdnM]].forEach(function(x) {
      const n = _bdnNorm(x[1]);
      if (n && n.indexOf(q) !== -1) hits.push({ rec: r, g: x[0], bdn: String(x[1]).trim(), exact: n === q });
    });
  });
  const t = function(r) { const d = r.supplyDate ? _parseDateLocal(r.supplyDate) : null; return d && !isNaN(d.getTime()) ? d.getTime() : 0; };
  return hits.sort(function(a, b) { return (b.exact - a.exact) || (t(b.rec) - t(a.rec)); });
}
// The delivery's laycan status and dispute, from the Delivery Log.
function _bdnLogStatus(r) {
  const out = { laycan: '', dispute: false, disputeNote: '' };
  const same = function(e) { return e && ((r.checklistUid && e.checklistUid === r.checklistUid) || (r.id && e.id === r.id)); };
  Object.keys(typeof _deliveryLog !== 'undefined' && _deliveryLog ? _deliveryLog : {}).forEach(function(k) {
    const m = _deliveryLog[k]; if (!m) return;
    if (_dlLive(m.delayed).some(same)) out.laycan = 'After laycan';
    else if (!out.laycan && _dlLive(m.timely).some(same)) out.laycan = _dlLive(m.timely).find(same).isEarly ? 'Before laycan' : 'Within laycan';
    const d = _dlLive(m.disputes).find(function(e) { return same(e) && _dlIsDispute(e); });
    if (d) { out.dispute = true; out.disputeNote = String(d.remarks || '').trim(); }
  });
  return out;
}
/* Everything the BDN panel shows for one delivery record, as plain values.
   Nomination details come from what was kept with the record when the supply was saved
   (record.nom); a delivery saved before that was kept takes them from its nomination card
   while the card is still in FLOW (nomFrom says which: 'record' | 'card' | ''). */
function _bdnDetails(r, g) {
  const cl = (typeof _checklistRecords !== 'undefined' && r.checklistUid && _checklistRecords[r.checklistUid]) || null;
  const kept = _isPlainObj(r.nom) && Object.keys(r.nom).length ? r.nom : null;
  const card = kept ? null : (typeof _nomSnapshot === 'function' ? _nomSnapshot(r.nomUid) : null);
  const nom = kept || card || {};
  const added = typeof _nomAddedAt === 'function' ? _nomAddedAt(r.nomUid) : null;
  const nomTxt = function(G, raw) {
    if (raw === null || raw === undefined || raw === '') return '';
    const range = cl ? _nomRange(cl, G) : null;
    return (range ? _fmtQtyRange(range.min, range.max) : fmtMT(raw)) + ' MT';
  };
  const grade = function(key, G, name, nomRaw, bdn, bdnDate) {
    const act = _recActQty(r, key), no = String(bdn || '').trim(), nomQty = nomTxt(G, nomRaw);
    if (!nomQty && !(act > 0) && !no) return null; // this grade was not part of the delivery
    return { key: key, name: name, nominated: nomQty || '—', actual: r.supplied === false ? '—' : fmtMT(act) + ' MT', bdn: no || '—', bdnDate: _bdnYmd(bdnDate) ? _dealDateStr(_bdnYmd(bdnDate)) : '—', match: key === g };
  };
  const log = _bdnLogStatus(r);
  const area = String(r.area || '').trim() || (r.areaCode ? ((AREA_OPTIONS.find(function(o) { return o.value === r.areaCode; }) || {}).label || r.areaCode) : '');
  return {
    bdn: String((g === 'm' ? r.bdnM : r.bdnV) || '').trim(), gradeName: g === 'm' ? 'LSMGO' : 'VLSFO',
    vessel: r.vessel || r.name || '—', sts: !!(typeof _stsOf === 'function' ? _stsOf(_stsLookup(), r) : r.sts),
    nomAdded: added ? fmt24(added).replace(/\s{2,}/, ', ') : '', nomFrom: kept ? 'record' : (card ? 'card' : ''),
    eta: nom.eta || '', laycan: nom.lc || '', port: area, agent: nom.agent || r.agent || '', spec: nom.spec || r.spec || '',
    imo: nom.imo || '', mmsi: nom.mmsi || '', dealDate: _recDealDate(r) ? _dealDateStr(_recDealDate(r)) : '', nomRemarks: nom.remarks || '',
    grades: [grade('v', 'V', 'VLSFO', r.vlsfoNom, r.bdnV, r.bdnDateV), grade('m', 'M', 'LSMGO', r.mgoNom, r.bdnM, r.bdnDateM)].filter(Boolean),
    supplied: _bdnSupplyDay(r, g) + (r.supplied === false ? ' (not completed)' : ''), barge: _resolveRecordBargeName(r),
    laycanStatus: log.laycan, dispute: log.dispute, remarks: String(r.notes || '').trim() || log.disputeNote,
    archived: !!r._fromArchive,
  };
}
let _bdnCur = null; // the delivery the panel shows: { rec, g } — Print / Download PDF read it afresh
function openBdnDetails(rec, g) {
  const modal = document.getElementById('bdn-modal'), body = document.getElementById('bdn-body');
  if (!modal || !body || !rec) return;
  _bdnCur = { rec: rec, g: g === 'm' ? 'm' : 'v' };
  const d = _bdnDetails(rec, g === 'm' ? 'm' : 'v');
  document.getElementById('bdn-title').textContent = 'BDN No. ' + (d.bdn || '—');
  document.getElementById('bdn-sub').textContent = d.gradeName + ' · ' + d.vessel + (d.archived ? ' · archived record' : '');
  const kv = function(label, value, cls) { return value ? '<div class="bdn-kv' + (cls ? ' ' + cls : '') + '"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>' : ''; };
  const nomRows = kv('Added to FLOW', d.nomAdded) + kv('Deal done date', d.dealDate || '—') + kv('ETA', d.eta) + kv('Laycan', d.laycan) + kv('Port', d.port) + kv('Agent', d.agent) + kv('Spec', d.spec) +
    kv('IMO', d.imo) + kv('MMSI', d.imo ? '' : d.mmsi);
  body.innerHTML =
    '<div class="bdn-head"><div class="bdn-vessel">' + esc(d.vessel) + (d.sts ? ' <span class="bdn-tag">STS</span>' : '') + '</div>' +
      '<div class="bdn-chip bdn-chip-' + (g === 'm' ? 'm' : 'v') + '">' + esc(d.gradeName) + ' BDN ' + esc(d.bdn || '—') + '</div></div>' +
    '<div class="bdn-sec">Nomination</div>' +
    '<div class="bdn-grid" id="bdn-nom">' + (nomRows || '<div class="bdn-none">No nomination details are kept for this delivery.</div>') + '</div>' +
    (d.nomRemarks ? '<div class="bdn-note" id="bdn-nom-remarks"><span>Nomination remarks</span>' + esc(d.nomRemarks) + '</div>' : '') +
    (!d.nomFrom && nomRows ? '<div class="bdn-hint">ETA, laycan and agent are kept with deliveries saved from now on; this one was saved earlier and its nomination card is no longer in FLOW.</div>' : '') +
    (!d.dealDate && !d.archived ? '<div class="bdn-hint" id="bdn-deal-hint">No deal done date is entered for this delivery — add it in Saved Records › Edit.</div>' : '') +
    '<div class="bdn-sec">Quantities and BDN</div>' +
    '<table class="bdn-tbl" id="bdn-qty"><thead><tr><th>Grade</th><th>Nominated</th><th>Actual</th><th>BDN No.</th><th>BDN date</th></tr></thead><tbody>' +
      d.grades.map(function(x) { return '<tr class="' + (x.match ? 'bdn-hit' : '') + '"><td><span class="bdn-dot bdn-dot-' + x.key + '"></span>' + esc(x.name) + '</td><td>' + esc(x.nominated) + '</td><td><strong>' + esc(x.actual) + '</strong></td><td>' + esc(x.bdn) + '</td><td>' + esc(x.bdnDate) + '</td></tr>'; }).join('') +
    '</tbody></table>' +
    '<div class="bdn-sec">Delivery</div>' +
    '<div class="bdn-grid" id="bdn-del">' + kv('Supplied', d.supplied) + kv('Barge', d.barge) + kv('Laycan status', d.laycanStatus, d.laycanStatus === 'Within laycan' ? 'ok' : 'warn') + kv('Dispute', d.dispute ? 'Yes' : '', 'warn') + '</div>' +
    '<div class="bdn-sec">Remarks</div>' +
    '<div class="bdn-note" id="bdn-remarks">' + (d.remarks ? esc(d.remarks) : '<em>No remarks.</em>') + '</div>';
  const go = document.getElementById('bdn-go-btn');
  if (go) { go.textContent = d.archived ? 'Open Archives' : 'Open Saved Records'; go.onclick = function() { closeBdnDetails(); showPage(d.archived ? 'archives' : 'records'); }; }
  modal.style.display = 'flex';
  const cb = document.getElementById('bdn-close-btn'); if (cb) cb.focus();
}
function closeBdnDetails() { const m = document.getElementById('bdn-modal'); if (m) m.style.display = 'none'; _bdnCur = null; }

/* The BDN details on paper — Print (the printer dialog) and Download PDF carry the same
   sections as the panel: nomination, quantities and BDN, delivery, remarks. */
function _bdnSheet() {
  if (!_bdnCur) return null;
  const d = _bdnDetails(_bdnCur.rec, _bdnCur.g), now = new Date();
  const nomination = [['Added to FLOW', d.nomAdded], ['Deal done date', d.dealDate || '—'], ['ETA', d.eta], ['Laycan', d.laycan], ['Port', d.port], ['Agent', d.agent], ['Spec', d.spec],
    ['IMO', d.imo], ['MMSI', d.imo ? '' : d.mmsi]].filter(function(x) { return x[1]; });
  const delivery = [['Supplied', d.supplied], ['Barge', d.barge], ['Laycan status', d.laycanStatus], ['Dispute', d.dispute ? 'Yes' : '']].filter(function(x) { return x[1]; });
  return { d: d, nomination: nomination, delivery: delivery, generated: fmt24(now).replace(/\s{2,}/, ' '),
    file: 'BDN_' + (String(d.bdn || 'details').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'details') + '_' + (String(d.vessel).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'vessel') };
}
const _BDN_PRINT_CSS = '#print-only-container .bdnp{font-family:"DM Sans",Arial,sans-serif;color:#0F1E30;font-size:10.5pt}' +
  '#print-only-container .bdnp-band{background:#0B2545;color:#fff;padding:12pt 14pt;border-bottom:3pt solid #0E7A9B;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '#print-only-container .bdnp-band h1{font-size:17pt;margin:0 0 3pt;font-weight:700}#print-only-container .bdnp-band p{margin:0;font-size:9pt;opacity:.85}' +
  '#print-only-container .bdnp h2{font-size:8.5pt;letter-spacing:.1em;text-transform:uppercase;color:#435872;border-bottom:1pt solid #D8E0E8;padding-bottom:3pt;margin:14pt 0 6pt}' +
  '#print-only-container .bdnp table{width:100%;border-collapse:collapse}' +
  '#print-only-container .bdnp-kv td{padding:3.5pt 6pt 3.5pt 0;vertical-align:top;width:32%}#print-only-container .bdnp-kv td.l{width:18%;color:#47617D;font-weight:700;font-size:9pt}' +
  '#print-only-container .bdnp-q th{background:#0E7A9B;color:#fff;text-align:left;padding:5pt 6pt;font-size:9pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '#print-only-container .bdnp-q td{padding:6pt;border-bottom:1pt solid #D8E0E8}#print-only-container .bdnp-q tr.hit td{background:#F5F8FC;font-weight:700;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '#print-only-container .bdnp-note{background:#F5F8FC;padding:7pt 9pt;white-space:pre-wrap;overflow-wrap:anywhere;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
  '#print-only-container .bdnp-foot{margin-top:16pt;border-top:1pt solid #D8E0E8;padding-top:5pt;font-size:8pt;color:#7891A8}';
function _bdnPrintHTML(S) {
  const d = S.d;
  const kv = function(list) { // two label / value pairs per line
    let h = '<table class="bdnp-kv">';
    for (let i = 0; i < list.length; i += 2) h += '<tr><td class="l">' + esc(list[i][0]) + '</td><td>' + esc(list[i][1]) + '</td>' + (list[i + 1] ? '<td class="l">' + esc(list[i + 1][0]) + '</td><td>' + esc(list[i + 1][1]) + '</td>' : '<td class="l"></td><td></td>') + '</tr>';
    return h + '</table>';
  };
  return '<div class="bdnp"><div class="bdnp-band"><h1>BDN No. ' + esc(d.bdn || '—') + ' — ' + esc(d.vessel) + (d.sts ? ' (STS)' : '') + '</h1><p>' + esc(d.gradeName) + (d.archived ? ' · archived record' : '') + ' · Generated ' + esc(S.generated) + '</p></div>' +
    '<h2>Nomination</h2>' + (S.nomination.length ? kv(S.nomination) : '<p>No nomination details are kept for this delivery.</p>') +
    (d.nomRemarks ? '<h2>Nomination remarks</h2><div class="bdnp-note">' + esc(d.nomRemarks) + '</div>' : '') +
    '<h2>Quantities and BDN</h2><table class="bdnp-q"><thead><tr><th>Grade</th><th>Nominated</th><th>Actual</th><th>BDN No.</th><th>BDN date</th></tr></thead><tbody>' +
      d.grades.map(function(x) { return '<tr class="' + (x.match ? 'hit' : '') + '"><td>' + esc(x.name) + '</td><td>' + esc(x.nominated) + '</td><td>' + esc(x.actual) + '</td><td>' + esc(x.bdn) + '</td><td>' + esc(x.bdnDate) + '</td></tr>'; }).join('') + '</tbody></table>' +
    '<h2>Delivery</h2>' + kv(S.delivery) +
    '<h2>Remarks</h2><div class="bdnp-note">' + (d.remarks ? esc(d.remarks) : 'No remarks.') + '</div>' +
    '<div class="bdnp-foot">FLOW · BDN ' + esc(d.bdn || '—') + ' · ' + esc(d.vessel) + '</div></div>';
}
// Print: the sheet alone, on A4 portrait, then the printer dialog (as the Bunker Checklist prints).
function bdnPrint() {
  const S = _bdnSheet(), c = document.getElementById('print-only-container');
  if (!S || !c) return;
  c.innerHTML = '<style>' + _BDN_PRINT_CSS + '</style>' + _bdnPrintHTML(S);
  let pg = document.getElementById('bdn-print-page');
  if (!pg) { pg = document.createElement('style'); pg.id = 'bdn-print-page'; document.head.appendChild(pg); }
  pg.textContent = '@media print{@page{size:A4 portrait;margin:12mm}html,body,#print-only-container{background:#fff!important}}'; // white paper, whatever the theme
  c.style.display = 'block';
  const done = function() { c.style.display = 'none'; c.innerHTML = ''; pg.textContent = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(function() { try { window.print(); } catch (e) {} setTimeout(function() { if (c.style.display !== 'none' && !window.matchMedia('print').matches) done(); }, 1500); }, 80);
}
// Download PDF: A4 portrait in the look of the other reports (title band, tiles, coloured table).
async function bdnDownloadPdf(btn) {
  const S = _bdnSheet();
  if (!S) return;
  const label = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = 'Preparing…'; }
  try {
    const d = S.d, jsPDF = await _loadJsPDF();
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const k = _repPdfKit(pdf), M = k.M, tw = k.tw;
    const caption = function(text, c) {
      k.room(16); k.fill(c); pdf.rect(M, k.y + 0.6, 1.6, 4.6, 'F');
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); k.ink(_REP.navy); pdf.text(text, M + 4, k.y + 4.4); k.y += 7.5;
    };
    // label / value pairs, two to a line on a light panel; a long value wraps and the line grows with it
    const pairs = function(list) {
      const half = tw / 2, vw = half - 40;
      for (let i = 0; i < list.length; i += 2) {
        const row = [list[i], list[i + 1]].filter(Boolean);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5);
        const lines = row.map(function(p) { return pdf.splitTextToSize(String(p[1]), vw); });
        const h = 6 + (Math.max.apply(null, lines.map(function(l) { return l.length; })) - 1) * 4.2;
        k.room(h); k.fill(_REP.zebra); pdf.rect(M, k.y, tw, h, 'F');
        row.forEach(function(p, j) {
          const x = M + 4 + j * half;
          pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8.5); k.ink(_REP.sub); pdf.text(String(p[0]), x, k.y + 4.2);
          pdf.setFont('helvetica', p[2] ? 'bold' : 'normal'); pdf.setFontSize(9.5); k.ink(p[2] || _REP.ink); pdf.text(lines[j], x + 33, k.y + 4.2, { lineHeightFactor: 1.2 });
        });
        k.y += h;
      }
      k.y += 5;
    };
    const note = function(text, italic) {
      pdf.setFont('helvetica', italic ? 'italic' : 'normal'); pdf.setFontSize(9.5);
      pdf.splitTextToSize(String(text), tw - 8).forEach(function(line, i, all) {
        k.room(5.2); k.fill(_REP.zebra); pdf.rect(M, k.y, tw, 5.2 + (i === all.length - 1 ? 1.5 : 0), 'F');
        pdf.setFont('helvetica', italic ? 'italic' : 'normal'); pdf.setFontSize(9.5); k.ink(italic ? _REP.muted : _REP.ink); pdf.text(line, M + 4, k.y + 4.2); k.y += 5.2;
      });
      k.y += 6.5;
    };
    k.band('BDN No. ' + (d.bdn || '—') + ' — ' + d.vessel + (d.sts ? ' (STS)' : ''), d.gradeName + (d.archived ? ' · archived record' : '') + ' · Generated ' + S.generated);
    const tiles = [];
    d.grades.forEach(function(x) {
      const c = x.key === 'm' ? _REP.fuelM : _REP.fuelV, lt = x.key === 'm' ? _REP.fuelMLt : _REP.fuelVLt;
      tiles.push({ l: x.name + ' nominated', v: x.nominated, c: c, lt: lt }, { l: x.name + ' actual', v: x.actual, c: _REP.green, lt: _REP.greenLt });
    });
    if (tiles.length) k.tiles(tiles);
    caption('Nomination', _REP.azure);
    if (S.nomination.length) pairs(S.nomination); else note('No nomination details are kept for this delivery.', true);
    if (d.nomRemarks) { caption('Nomination remarks', _REP.azure); note(d.nomRemarks); }
    k.table('Quantities and BDN', _REP.purple, _REP.purpleLt,
      [{ t: 'Grade', w: tw * 0.16, g: 1 }, { t: 'Nominated', w: tw * 0.2 }, { t: 'Actual', w: tw * 0.2, b: 1 }, { t: 'BDN No.', w: tw * 0.26 }, { t: 'BDN date', w: tw * 0.18 }],
      d.grades.map(function(x) { return [x.name, x.nominated, x.actual, x.bdn, x.bdnDate]; }), 'No quantities.');
    caption('Delivery', _REP.green);
    pairs(S.delivery.map(function(p) { return p[0] === 'Dispute' || (p[0] === 'Laycan status' && p[1] !== 'Within laycan') ? [p[0], p[1], _REP.amber] : (p[0] === 'Laycan status' ? [p[0], p[1], _REP.green] : p); }));
    caption('Remarks', _REP.amber);
    note(d.remarks || 'No remarks.', !d.remarks);
    k.footer('FLOW · BDN ' + (d.bdn || '—') + ' · ' + d.vessel);
    await _flowSaveOrShareBlob(pdf.output('blob'), S.file + '.pdf');
  } catch (err) {
    alert('Could not create the PDF: ' + ((err && err.message) || err));
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = label; }
  }
}
document.addEventListener('keydown', function(e) {
  const m = document.getElementById('bdn-modal');
  if (e.key === 'Escape' && m && m.style.display === 'flex') closeBdnDetails();
});

function _globalSearchHighlight(el) {
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const prevOutline = el.style.outline, prevOffset = el.style.outlineOffset;
  el.style.outline = '3px solid var(--azure)';
  el.style.outlineOffset = '3px';
  setTimeout(function() { el.style.outline = prevOutline; el.style.outlineOffset = prevOffset; }, 2200);
}

function _globalSearchGoNomination(cardId) {
  showPage('nominations');
  setTimeout(function() { _globalSearchHighlight(document.getElementById('vessel-' + cardId)); }, 60);
}

function _globalSearchGoSchedule(sno) {
  showPage('schedule');
  // The Bunker Message modal is the existing, meaningful "jump to this
  // vessel" surface for a scheduled entry — full detail in one click,
  // rather than trying to scroll a re-rendered table to a bare row.
  setTimeout(function() { if (typeof openBunkerMsgModal === 'function') openBunkerMsgModal(sno); }, 60);
}

function _globalSearchGoRecords() {
  showPage('records');
}

document.addEventListener('click', function(e) {
  const wrap = document.getElementById('global-search-wrap');
  if (wrap && !wrap.contains(e.target)) _globalSearchClose();
});
function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
}

