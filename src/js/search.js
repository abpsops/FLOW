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
    return { type: 'BDN', label: h.bdn + ' — ' + (h.rec.vessel || '—'), sub: (h.g === 'v' ? 'VLSFO' : 'LSMGO') + ' · ' + _bdnSupplyDay(h.rec), action: function() { openBdnDetails(h.rec, h.g); } };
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
function _bdnSupplyDay(r) {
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
    imo: nom.imo || '', mmsi: nom.mmsi || '', dealDate: nom.dealDate ? _dealDateStr(nom.dealDate) : '', nomRemarks: nom.remarks || '',
    grades: [grade('v', 'V', 'VLSFO', r.vlsfoNom, r.bdnV, r.bdnDateV), grade('m', 'M', 'LSMGO', r.mgoNom, r.bdnM, r.bdnDateM)].filter(Boolean),
    supplied: _bdnSupplyDay(r) + (r.supplied === false ? ' (not completed)' : ''), barge: _resolveRecordBargeName(r),
    laycanStatus: log.laycan, dispute: log.dispute, remarks: String(r.notes || '').trim() || log.disputeNote,
    archived: !!r._fromArchive,
  };
}
function openBdnDetails(rec, g) {
  const modal = document.getElementById('bdn-modal'), body = document.getElementById('bdn-body');
  if (!modal || !body || !rec) return;
  const d = _bdnDetails(rec, g === 'm' ? 'm' : 'v');
  document.getElementById('bdn-title').textContent = 'BDN No. ' + (d.bdn || '—');
  document.getElementById('bdn-sub').textContent = d.gradeName + ' · ' + d.vessel + (d.archived ? ' · archived record' : '');
  const kv = function(label, value, cls) { return value ? '<div class="bdn-kv' + (cls ? ' ' + cls : '') + '"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>' : ''; };
  const nomRows = kv('Added to FLOW', d.nomAdded) + kv('ETA', d.eta) + kv('Laycan', d.laycan) + kv('Port', d.port) + kv('Agent', d.agent) + kv('Spec', d.spec) +
    kv('IMO', d.imo) + kv('MMSI', d.imo ? '' : d.mmsi) + kv('Deal done date', d.dealDate);
  body.innerHTML =
    '<div class="bdn-head"><div class="bdn-vessel">' + esc(d.vessel) + (d.sts ? ' <span class="bdn-tag">STS</span>' : '') + '</div>' +
      '<div class="bdn-chip bdn-chip-' + (g === 'm' ? 'm' : 'v') + '">' + esc(d.gradeName) + ' BDN ' + esc(d.bdn || '—') + '</div></div>' +
    '<div class="bdn-sec">Nomination</div>' +
    '<div class="bdn-grid" id="bdn-nom">' + (nomRows || '<div class="bdn-none">No nomination details are kept for this delivery.</div>') + '</div>' +
    (d.nomRemarks ? '<div class="bdn-note" id="bdn-nom-remarks"><span>Nomination remarks</span>' + esc(d.nomRemarks) + '</div>' : '') +
    (!d.nomFrom && nomRows ? '<div class="bdn-hint">ETA, laycan and agent are kept with deliveries saved from now on; this one was saved earlier and its nomination card is no longer in FLOW.</div>' : '') +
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
function closeBdnDetails() { const m = document.getElementById('bdn-modal'); if (m) m.style.display = 'none'; }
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

