/* ══════════════════════════════════════════════════════
   LOADING OPERATIONS — schedule terminal loadings, auto-estimate
   duration from a configurable MT/hour rate per grade plus editable
   pre-/post-loading ops buffers, and surface every loading on the
   dashboard calendar, dashboard activity feed, and Supply Timeline.
   ════════════════════════════════════════════════════ */

let _loadingEditingId = null; // non-null while the form is editing an existing record
let _loadingEditingSeen = null; // that record's updatedAt when the form was filled (a colleague's change since then is announced)
// A loading changed on THIS device outside the form (linked, unlinked, BL edited, undone):
// stamped, and the form — if it is editing that record — follows instead of calling it a colleague's.
function _touchLoading(rec) {
  rec.updatedAt = Date.now();
  if (_loadingEditingId === rec.id) { _loadingEditingSeen = rec.updatedAt; _ldRefreshDealSelect(rec.dealId || ''); _ldRefreshSplit(_loadingDeal2(rec) || false); }
}
let _dealEditingSeen = null; // the edited deal's updatedAt when the deal form was filled
function _touchDeal(d) {
  d.updatedAt = Date.now();
  if (_dealEditingId === d.id) _dealEditingSeen = d.updatedAt;
}

function _loadingRateFor(grade) {
  return (grade === 'LSMGO' ? _loadingConfig.rateLSMGO : _loadingConfig.rateVLSFO) || 1;
}

// Pumping time only (product transfer) — hours as a float.
function computeLoadingDurationHours(qty, grade) {
  const rate = _loadingRateFor(grade);
  if (!qty || qty <= 0 || !rate || rate <= 0) return 0;
  return qty / rate;
}

function _formatDurationHours(hrs) {
  if (!hrs || hrs <= 0) return '—';
  // Round to whole minutes FIRST — rounding only the fraction could yield "1h 60m".
  const total = Math.round(hrs * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h <= 0) return m + 'm';
  if (m <= 0) return h + 'h';
  return h + 'h ' + m + 'm';
}

function updateLoadingConfig() {
  const v = parseFloat(document.getElementById('ld-rate-vlsfo')?.value) || _loadingConfig.rateVLSFO;
  const m = parseFloat(document.getElementById('ld-rate-lsmgo')?.value) || _loadingConfig.rateLSMGO;
  _loadingConfig = { rateVLSFO: v, rateLSMGO: m };
  saveLoadingRecords();
  _recalcLoadingEstimate();
  renderLoadingList();
}

// Live estimate shown in the form as the operator types — does not
// touch any saved record until Add/Update Loading is pressed.
/* ── Barge transfers (self cargo discharge, barge to barge) ──
   A record with kind:'transfer': fromBarge discharges `qty` of `grade` into
   barge. It lives with the loadings (same list, calendar, sync) but is not a
   loading: in the stock forecast it counts as loaded on the receiving barge at its
   end and as given by the discharging barge at its start (both ROBs are set by hand once Done),
   links to no deal, and has no BL. Both barges are busy for its window: it
   counts as an Unavailable block for each of them (planner, Availability
   Check, Free Windows, conflict warnings — see _transferBlocksForBarge).
   Duration = quantity ÷ the transfer rate (VLSFO 400 MT/h, LSMGO the giving
   barge's MGO rate) + 4h pre / post ops. */
function _isTransfer(r) { return !!r && r.kind === 'transfer'; }
function _ldKind() { const el = document.getElementById('ld-kind'); return el && el.value === 'transfer' ? 'transfer' : 'loading'; }
// Barge to barge goes faster than to a ship: VLSFO at 400 MT/h, and 4h of
// pre / post ops in all (hook-up, hose, paperwork) instead of the 6h hose-up
// of a vessel supply. LSMGO keeps the giving barge's own MGO rate.
const XFER_RATE_VLSFO = 400;
const XFER_OPS_HRS = 4;
function _xferRate(fromBargeName, grade) {
  const b = (typeof getBarges === 'function' ? getBarges() : (_bargeConfig || [])).find(function(x) { return x.name === fromBargeName; });
  if (!b) return 0;
  if (grade === 'BOTH') return (Number(b.mtph) || 0) > 0 ? XFER_RATE_VLSFO : 0; // needs both rates
  return grade === 'LSMGO' ? (Number(b.mtph) || 0) : XFER_RATE_VLSFO;
}
function _xferHoseHrs() { return XFER_OPS_HRS; }
// grade 'BOTH': VLSFO `qty` and LSMGO `qtyM` pumped at the same time (two
// hoses) — the longer of the two pumping times + the ops hours once.
function _xferDuration(fromBargeName, grade, qty, qtyM) {
  if (grade === 'BOTH') {
    const rv = _xferRate(fromBargeName, 'VLSFO'), rm = _xferRate(fromBargeName, 'LSMGO');
    const pv = rv > 0 && qty > 0 ? qty / rv : 0, pm = rm > 0 && qtyM > 0 ? qtyM / rm : 0;
    const pump = rv > 0 && rm > 0 ? Math.max(pv, pm) : 0;
    return { rate: rv && rm ? rv : 0, rateV: rv, rateM: rm, pumpV: pv, pumpM: pm, pump: pump, hose: _xferHoseHrs(), total: pump > 0 ? pump + _xferHoseHrs() : 0 };
  }
  const rate = _xferRate(fromBargeName, grade);
  const pump = rate > 0 && qty > 0 ? qty / rate : 0;
  return { rate: rate, pump: pump, hose: _xferHoseHrs(), total: pump > 0 ? pump + _xferHoseHrs() : 0 };
}
// A transfer's quantities per grade: {v, m} (grade 'BOTH' carries both: qty = VLSFO, qtyM = LSMGO).
function _xferQtys(r) {
  const q = Number(r && r.qty) || 0;
  if (r && r.grade === 'BOTH') return { v: q, m: Number(r.qtyM) || 0 };
  return r && r.grade === 'LSMGO' ? { v: 0, m: q } : { v: q, m: 0 };
}
function _xferGradeLbl(r) { return r && r.grade === 'BOTH' ? 'VLSFO + LSMGO' : ((r && r.grade) || 'VLSFO'); }
// "VLSFO 2,000 + LSMGO 300" / "VLSFO 1,500" (no unit)
function _xferGradeQtyTxt(r) {
  const x = _xferQtys(r);
  if (r && r.grade === 'BOTH') return 'VLSFO ' + x.v.toLocaleString() + ' + LSMGO ' + x.m.toLocaleString();
  return ((r && r.grade === 'LSMGO') ? 'LSMGO ' : 'VLSFO ') + (Number(r && r.qty) || 0).toLocaleString();
}
// Grade "Both" is for a transfer only; with it the LSMGO quantity box shows.
function _ldGradeUi() {
  const xfer = _ldKind() === 'transfer';
  const sel = document.getElementById('ld-grade');
  const both = sel ? Array.from(sel.options).find(function(o) { return o.value === 'BOTH'; }) : null;
  if (both) { both.hidden = !xfer; both.disabled = !xfer; }
  if (sel && !xfer && sel.value === 'BOTH') sel.value = 'VLSFO';
  const isBoth = !!(sel && sel.value === 'BOTH');
  const f = document.getElementById('ld-qty-m-field');
  if (f) f.style.display = isBoth ? '' : 'none';
  const ql = document.getElementById('ld-qty-label');
  if (ql) ql.textContent = isBoth ? 'VLSFO Quantity (MT)' : 'Quantity (MT)';
}
// Show the fields of the chosen type (terminal loading / barge transfer).
function _ldKindChanged() {
  const xfer = _ldKind() === 'transfer';
  document.querySelectorAll('#loading-form-card .ld-xfer-only').forEach(function(el) { el.style.display = xfer ? '' : 'none'; });
  document.querySelectorAll('#loading-form-card .ld-load-only').forEach(function(el) { el.style.display = xfer ? 'none' : ''; });
  const lbl = document.getElementById('ld-barge-label');
  if (lbl) lbl.innerHTML = xfer ? 'To barge <span style="font-weight:400;color:var(--muted)">— receives</span>' : 'Barge';
  const sl = document.getElementById('ld-start-date-label');
  if (sl) sl.textContent = xfer ? 'Transfer Start Date' : 'Loading Start Date';
  const lb = document.getElementById('loading-submit-btn-label');
  if (lb) lb.textContent = _loadingEditingId ? (xfer ? 'Update Transfer' : 'Update Loading') : (xfer ? 'Add Transfer' : 'Add Loading');
  _populateLoadingBargeSelect();
  _ldGradeUi();
  _recalcLoadingEstimate();
}
// Barges that can't be the other side: giving and receiving must differ.
function _ldSyncFromBarge() {
  const from = document.getElementById('ld-from-barge'), to = document.getElementById('ld-barge');
  if (!from || !to) return;
  if (from.value && from.value === to.value) {
    const other = Array.from(to.options).map(function(o) { return o.value; }).find(function(v) { return v !== from.value; });
    if (other) to.value = other;
  }
}

function _recalcLoadingEstimate() {
  const qty = parseFloat(document.getElementById('ld-qty')?.value) || 0;
  const grade = document.getElementById('ld-grade')?.value || 'VLSFO';
  const startDateStr = document.getElementById('ld-start-date')?.value;
  const startTimeStr = document.getElementById('ld-start-time')?.value || '08:00';
  const xfer = _ldKind() === 'transfer';
  const preOps = xfer ? 0 : (parseFloat(document.getElementById('ld-pre-ops')?.value) || 0);
  const postOps = xfer ? 0 : (parseFloat(document.getElementById('ld-post-ops')?.value) || 0);

  const qtyM = parseFloat(document.getElementById('ld-qty-m')?.value) || 0;
  const xd = xfer ? _xferDuration((document.getElementById('ld-from-barge') || {}).value, grade, qty, qtyM) : null;
  const pumpHrs = xfer ? xd.pump : computeLoadingDurationHours(qty, grade);
  const totalHrs = xfer ? xd.total : preOps + pumpHrs + postOps;
  // Time-frame start: completion = frame END + the operation (worst case).
  const win = _ldStartWin();
  const winHrs = win ? _etaFrameHrs(win) : 0;
  const hintEl = document.getElementById('ld-start-win-hint');
  if (hintEl) hintEl.textContent = win ? 'Starts ' + _etaFrameTxt(win) + ' — completion shown for a start at ' + pad(_etaFrame(win).to % 24) + ':00 (latest)' : '';

  const pumpEl = document.getElementById('ld-pump-duration-display');
  const durEl = document.getElementById('ld-duration-display');
  const compEl = document.getElementById('ld-completion-display');
  if (pumpEl) pumpEl.value = pumpHrs > 0
    ? (xfer && grade === 'BOTH'
      ? _formatDurationHours(pumpHrs) + ' — both at once (VLSFO ' + _formatDurationHours(xd.pumpV) + ' at ' + xd.rateV + ' · LSMGO ' + _formatDurationHours(xd.pumpM) + ' at ' + xd.rateM + ' MT/h)'
      : _formatDurationHours(pumpHrs) + (xfer ? ' at ' + xd.rate + ' MT/h' : ''))
    : (xfer && qty > 0 && !xd.rate ? 'No pump rate for this grade on the giving barge' : '—');
  if (durEl) durEl.value = totalHrs > 0 ? _formatDurationHours(totalHrs) + (xfer ? ' (incl. pre/post ops ' + _formatDurationHours(xd.hose) + ')' : '') : '—';

  if (compEl) {
    if (totalHrs > 0 && startDateStr) {
      const start = new Date(startDateStr + 'T' + startTimeStr + ':00');
      if (!isNaN(start)) {
        const end = new Date(start.getTime() + (winHrs + totalHrs) * 3600000);
        compEl.value = (winHrs ? 'Latest ' : '') + end.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
          + ' ' + end.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
      } else {
        compEl.value = '—';
      }
    } else {
      compEl.value = '—';
    }
  }
}

// Single entry point for the form's primary button — routes to add or
// update depending on whether we're currently editing a record.
function submitLoadingForm() {
  if (_loadingEditingId) updateLoadingRecord(_loadingEditingId);
  else addLoadingRecord();
}

// Native <input type="time"> renders 12h/24h based on the DEVICE's OS
// locale, not the page's lang attribute — Chrome ignores lang="en-GB" for
// the picker UI. A plain text field with digit-masking sidesteps that
// entirely: it's always 24h, and typing raw digits like "2300" auto-formats
// to "23:00" as you type, which is exactly what a native time input can't
// reliably do across devices.
function _maskTime24Input(el) {
  const digits = el.value.replace(/[^\d]/g, '').slice(0, 4);
  el.value = digits.length > 2 ? digits.slice(0, 2) + ':' + digits.slice(2) : digits;
}
function _validateTime24Input(el) {
  const digits = el.value.replace(/[^\d]/g, '');
  let hh = 8, mm = 0;
  if (digits.length === 3) { hh = parseInt(digits[0], 10); mm = parseInt(digits.slice(1), 10); }
  else if (digits.length === 4) { hh = parseInt(digits.slice(0, 2), 10); mm = parseInt(digits.slice(2), 10); }
  else if (digits.length <= 2 && digits.length > 0) { hh = parseInt(digits, 10); mm = 0; }
  hh = Math.min(23, Math.max(0, hh || 0));
  mm = Math.min(59, Math.max(0, mm || 0));
  el.value = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  _recalcLoadingEstimate();
}

// Local-calendar YYYY-MM-DD / HH:MM — toISOString() is UTC, which shifted
// the date a day back for anyone east of UTC (e.g. Dubai before 04:00).
function _localDateInputStr(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function _localTimeInputStr(d) {
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

// ── Loading start given as a time frame (AM / PM …) — see ETA_TIME_FRAMES ──
function _ldEnsureWinOptions() {
  const sel = document.getElementById('ld-start-win');
  if (sel && !sel.options.length) sel.innerHTML = _etaFrameOptionsHTML('AM');
  return sel;
}
// Form → frame code ('' = exact start time).
function _ldStartWin() {
  const chk = document.getElementById('ld-start-win-chk'), sel = document.getElementById('ld-start-win');
  return (chk && chk.checked && sel && _etaFrame(sel.value)) ? sel.value : '';
}
// Put the form into frame mode for `code` ('' = exact time).
function _ldSetStartWin(code) {
  const chk = document.getElementById('ld-start-win-chk'), sel = _ldEnsureWinOptions(), tm = document.getElementById('ld-start-time');
  if (!chk || !sel) return;
  const f = _etaFrame(code);
  chk.checked = !!f;
  sel.hidden = !f;
  if (f) sel.value = f.code;
  if (tm) { tm.disabled = !!f; if (f) tm.value = pad(f.from) + ':00'; }
  _recalcLoadingEstimate();
}
function _ldToggleStartWin() {
  const chk = document.getElementById('ld-start-win-chk'), sel = _ldEnsureWinOptions(), tm = document.getElementById('ld-start-time');
  if (!chk || !sel) return;
  // Ticking picks the frame that holds the time already typed.
  const h = tm ? parseInt(String(tm.value).slice(0, 2), 10) : NaN;
  _ldSetStartWin(chk.checked ? (isNaN(h) ? 'AM' : _etaFrameForHour(h)) : '');
}
function _ldStartWinChanged() { const sel = document.getElementById('ld-start-win'); if (sel) _ldSetStartWin(sel.value); }

// "Start after supply" (a transfer): the upcoming supplies of its two barges, in time order.
// Picked: the start is right after that supply (filled in, not typed) and follows it on every
// Generate Schedule (_xferPlaceAll); the supplies after it on either barge wait for it.
function _ldAfterKey(a) { return a ? (a.nomUid ? 'n:' + a.nomUid : 'v:' + String(a.name || '')) : ''; }
function _ldAfterJobOptions(selected) {
  const sel = document.getElementById('ld-after-job'); if (!sel) return;
  const keep = selected !== undefined ? selected : (sel._jobs && sel._jobs[sel.value]) || null;
  const from = ((document.getElementById('ld-from-barge') || {}).value || ''), to = ((document.getElementById('ld-barge') || {}).value || '');
  const now = Date.now();
  const jobs = (_lastSched || []).filter(function(j) {
    return j && (j.bargeLabel === from || j.bargeLabel === to) && new Date(j.etc).getTime() > now && !(typeof _isScheduleItemCompleted === 'function' && _isScheduleItemCompleted(j));
  }).sort(function(a, b) { return new Date(a.bargeStart) - new Date(b.bargeStart); });
  const map = {};
  let html = '<option value="">— at the date and time typed</option>';
  jobs.forEach(function(j) {
    const a = { nomUid: j.nomUid || '', name: j.name }, k = _ldAfterKey(a);
    if (map[k]) return;
    map[k] = a;
    html += '<option value="' + esc(k) + '">' + esc(j.name + ' · ' + j.bargeLabel + ' · ETC ' + fmt24(new Date(j.etc))) + '</option>';
  });
  const kk = _ldAfterKey(keep);
  if (keep && !map[kk]) { map[kk] = keep; html += '<option value="' + esc(kk) + '">' + esc(keep.name + ' — no longer in the schedule (keeps its time)') + '</option>'; }
  sel.innerHTML = html; sel._jobs = map; sel.value = kk && map[kk] ? kk : '';
  _ldAfterJobChanged(true);
}
function _ldAfterJob() { const sel = document.getElementById('ld-after-job'); return sel && sel.value && sel._jobs ? sel._jobs[sel.value] || null : null; }
// When the transfer starts after the supply picked: its ETC (+ refuel) + contingency + travel.
function _ldAfterJobStart(a) {
  const j = _xferAnchorJob(a, (_lastSched || []).filter(function(x) { return !(typeof _isScheduleItemCompleted === 'function' && _isScheduleItemCompleted(x)); }));
  if (!j) return null;
  const e0 = new Date(j.refuelSlot && j.refuelSlot.rfEnd ? j.refuelSlot.rfEnd : j.etc).getTime();
  return isFinite(e0) ? new Date(e0 + (_contingencyHrs() + ((_calcParams && _calcParams.travelHrs) || 0)) * 3600000) : null;
}
function _ldAfterJobChanged(quiet) {
  const a = _ldKind() === 'transfer' ? _ldAfterJob() : null, st = a ? _ldAfterJobStart(a) : null;
  const d = document.getElementById('ld-start-date'), t = document.getElementById('ld-start-time'), w = document.getElementById('ld-start-win-chk');
  if (st) { if (w && w.checked) _ldSetStartWin(''); if (d) d.value = _localDateInputStr(st); if (t) t.value = _localTimeInputStr(st); }
  [d, t, w].forEach(function(el) { if (el) el.disabled = !!st; });
  if (!quiet) _recalcLoadingEstimate();
}

// "Other (third party)…" in the Barge list: the box for its name shows.
function _ldOtherBargeUi() {
  const sel = document.getElementById('ld-barge'), inp = document.getElementById('ld-barge-other');
  if (!inp) return;
  const on = !!(sel && sel.value === '__other');
  inp.style.display = on ? '' : 'none';
}
// A Loading onto a third-party barge: shown as "<name> (3rd party)"; it never
// counts on our barges (schedule, stock, timelines), only on its deal and terminal.
function _ldBargeLabel(r) { const n = _resolveRecordBargeName(r); return r && r.thirdParty ? n + ' (3rd party)' : n; }
function _ld3pTag(r) { return r && r.thirdParty ? '<span class="ld-3p" title="Third-party barge — not one of ours: it does not affect our barges\' schedule or stock">3rd party</span>' : ''; }
// Other Loadings at the same terminal in the same window, where one of the two is a third-party barge.
function _terminalClashes(rec, excludeId) {
  if (!rec || _isTransfer(rec) || !rec.terminal) return [];
  const key = function(s) { return String(s || '').trim().toLowerCase().replace(/\s+/g, ' '); };
  const s = new Date(rec.startAt), e = new Date(rec.endAt);
  const hits = (_loadingRecords || []).filter(function(r) {
    return r && r.id !== excludeId && r.id !== rec.id && !r.deletedAt && !r.completed && !_isTransfer(r)
      && (rec.thirdParty || r.thirdParty) && key(r.terminal) === key(rec.terminal) && s < new Date(r.endAt) && e > new Date(r.startAt);
  });
  const lines = hits.map(function(r) { return '• ' + _ldBargeLabel(r) + ' — ' + (r.grade || '') + ' ' + (Number(r.qty) || 0).toLocaleString() + ' MT (' + fmt24(new Date(r.startAt)) + ' → ' + fmt24(new Date(r.endAt)) + ')'; });
  lines.terminal = hits.length ? String(hits[0].terminal).trim() : ''; // as it was booked
  return lines;
}
// Before saving a Loading / transfer: our barges' commitments (not for a third-party
// barge) and the terminal booked by a third-party barge at the same time.
function _confirmLoadingSave(rec, excludeId) {
  const t = _terminalClashes(rec, excludeId);
  const tMsg = t.length ? '⚠ ' + (t.terminal || rec.terminal) + ' is already booked during this window:\n\n' + t.join('\n') : '';
  if (rec.thirdParty) return !tMsg || confirm(tMsg + '\n\nSave this Loading anyway?');
  return _confirmLoadingConflicts(rec.barge, rec.startAt, rec.endAt, excludeId, rec.fromBarge, tMsg);
}

function _readLoadingForm() {
  let barge = (document.getElementById('ld-barge')?.value || '').trim();
  let thirdParty = false;
  const terminal = (document.getElementById('ld-terminal')?.value || '').trim();
  const grade = document.getElementById('ld-grade')?.value || 'VLSFO';
  const qty = parseFloat(document.getElementById('ld-qty')?.value) || 0;
  const startDateStr = document.getElementById('ld-start-date')?.value;
  const startTimeStr = document.getElementById('ld-start-time')?.value || '08:00';
  const preOps = parseFloat(document.getElementById('ld-pre-ops')?.value) || 0;
  const postOps = parseFloat(document.getElementById('ld-post-ops')?.value) || 0;
  const endOverride = document.getElementById('ld-end-date-override')?.value;
  const surveyor = (document.getElementById('ld-surveyor')?.value || '').trim();
  const notes = (document.getElementById('ld-notes')?.value || '').trim();
  const xfer = _ldKind() === 'transfer';
  // A transfer has no deal (the Deal field is hidden for it, whatever it still holds).
  let dealId = xfer ? '' : (document.getElementById('ld-deal')?.value || '');
  const deal = dealId ? _dealById(dealId) : null;
  if (!deal) dealId = ''; // a removed deal
  else if ((deal.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO') !== grade) { alert('The deal "' + (deal.supplier || '') + '" is for ' + (deal.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO') + ' — pick a ' + grade + ' deal, or "No deal".'); return null; }

  if (barge === '__other') {
    if (xfer) { alert('A barge transfer is between our own barges.'); return null; }
    const nm = ((document.getElementById('ld-barge-other') || {}).value || '').trim().replace(/\s+/g, ' ');
    if (!nm) { alert('Type the name of the third-party barge.'); return null; }
    const own = _fleetNow().find(function(b) { return String(b.name || '').trim().toLowerCase() === nm.toLowerCase(); });
    if (own) barge = own.name; else { barge = nm; thirdParty = true; } // one of ours typed: it is ours
  }
  const fromBarge = xfer ? ((document.getElementById('ld-from-barge') || {}).value || '').trim() : '';
  if (xfer) {
    if (!fromBarge || !barge) { alert('Choose the barge that discharges and the barge that receives.'); return null; }
    if (fromBarge === barge) { alert('A transfer needs two different barges.'); return null; }
  } else if (!terminal) { alert('Enter a terminal.'); return null; }
  if (!qty || qty <= 0) { alert('Enter a quantity greater than 0.'); return null; }
  // Split over two deals: the first gives `first` MT, the second the rest.
  let deal2 = null;
  const d2id = dealId ? (document.getElementById('ld-deal2')?.value || '') : '';
  const d2 = d2id && d2id !== dealId ? _dealById(d2id) : null;
  if (d2) {
    if (_dealGrade(d2) !== grade) { alert('The second deal is for ' + _dealGrade(d2) + ' — pick a ' + grade + ' deal, or "No".'); return null; }
    const first = parseFloat(document.getElementById('ld-deal-first')?.value);
    if (isNaN(first) || first < 0 || first > qty) { alert('Enter how much of the ' + qty.toLocaleString() + ' MT comes from the first deal (0 to ' + qty.toLocaleString() + ').'); return null; }
    if (first === 0) dealId = d2.id;                              // nothing from the first deal: it all lifts from the second
    else if (first < qty) deal2 = { id: d2.id, first: first };    // (first = the whole quantity: not split)
  }
  const qtyM = parseFloat(document.getElementById('ld-qty-m')?.value) || 0;
  if (xfer && grade === 'BOTH' && !(qtyM > 0)) { alert('Grade "Both": enter the LSMGO quantity too (or choose VLSFO / LSMGO only).'); return null; }
  if (!startDateStr) { alert('Select a ' + (xfer ? 'transfer' : 'loading') + ' start date.'); return null; }
  if (xfer && !_xferRate(fromBarge, grade)) { alert(fromBarge + ' has no ' + (grade === 'VLSFO' ? 'VLSFO' : 'MGO') + ' pump rate — set it on Barge Fleet first.'); return null; }

  const afterJob = xfer ? _ldAfterJob() : null, afterAt = afterJob ? _ldAfterJobStart(afterJob) : null;
  const startWin = afterAt ? '' : _ldStartWin();
  const start = afterAt || new Date(startDateStr + 'T' + (startWin ? pad(_etaFrame(startWin).from) + ':00' : startTimeStr) + ':00');
  if (isNaN(start)) { alert('That start date/time isn\'t valid.'); return null; }

  const xd = xfer ? _xferDuration(fromBarge, grade, qty, qtyM) : null;
  const pumpHrs = xfer ? xd.pump : computeLoadingDurationHours(qty, grade);
  const totalHrs = xfer ? xd.total : preOps + pumpHrs + postOps;
  // Time-frame start (AM / PM …): start = frame start; the barge stays
  // committed until frame END + the whole operation (worst case).
  const estimatedEnd = new Date(start.getTime() + ((startWin ? _etaFrameHrs(startWin) : 0) + totalHrs) * 3600000);
  const end = endOverride ? new Date(endOverride + 'T23:59:59') : estimatedEnd;
  if (xfer) {
    return Object.assign({
      kind: 'transfer', fromBarge: fromBarge, barge: barge, terminal: '', grade: grade, qty: qty, ...(grade === 'BOTH' ? { qtyM: qtyM } : {}),
      startAt: start.toISOString(), endAt: end.toISOString(), reqStartAt: start.toISOString(),
      preOpsHours: 0, pumpHours: pumpHrs, postOpsHours: 0, hoseHours: xd.hose, estimatedHours: totalHrs,
      endOverridden: !!endOverride, surveyor: surveyor, notes: notes,
    }, startWin ? { startWin: startWin } : {}, afterJob ? { afterJob: { nomUid: afterJob.nomUid || '', name: afterJob.name } } : {});
  }

  return Object.assign({
    barge, terminal, grade, qty,
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    preOpsHours: preOps,
    pumpHours: pumpHrs,
    postOpsHours: postOps,
    estimatedHours: totalHrs,
    endOverridden: !!endOverride,
    surveyor,
    notes,
  }, startWin ? { startWin } : {}, dealId ? { dealId } : {}, deal2 ? { deal2 } : {}, thirdParty ? { thirdParty: true } : {});
}

function _clearLoadingForm() {
  if (typeof _rlClearPrefillNote === 'function') _rlClearPrefillNote();
  ['ld-terminal','ld-qty','ld-qty-m','ld-notes','ld-end-date-override','ld-surveyor'].forEach(function(id) {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  const dl = document.getElementById('ld-deal');
  if (dl) { delete dl.dataset.manual; delete dl.dataset.own; dl.value = ''; }
  const bo = document.getElementById('ld-barge-other'); if (bo) bo.value = '';
  const aj = document.getElementById('ld-after-job'); if (aj) { aj.value = ''; _ldAfterJobChanged(true); }
  _ldRefreshSplit(null);
  _ldRefreshDealSelect();
}

// ── Loading vs. vessel-supply / other-loading conflict check ──────────
// Reuses the exact same overlap math (_doesJobConflict) already trusted
// for vessel-to-vessel barge scheduling, so a Loading gets checked
// against that barge's live vessel supply commitments the same way. This
// warns rather than blocks — sometimes an overlap is known/intentional
// (e.g. loading finishing right as supply starts) — but it's never
// silent anymore.
// The two barges of a transfer, either direction ("FNSA 10|FNSA 11").
function _xferPair(r) { return [String(r.fromBarge || ''), String(_resolveRecordBargeName(r) || '')].sort().join('|'); }
// pairKey (a transfer being checked): another transfer between the same two barges
// is no conflict — they lie alongside and can transfer both ways at once.
function _checkLoadingConflict(bargeName, startAt, endAt, excludeLoadingId, pairKey) {
  // (a transfer's own window shows up as a block on both its barges — the
  // record loop below reports it once, so blocks made from transfers are skipped)
  const conflicts = [];
  if (!bargeName) return conflicts;
  const b = (_bargeConfig || []).find(function(x) { return x.name === bargeName; });
  const travelHrs = (_calcParams && _calcParams.travelHrs) || 0;
  const jobStart = new Date(startAt);
  const jobEnd = new Date(endAt);

  // Against that barge's active vessel supply commitments
  if (b) {
    _getBargeTimeline(b.id, b.name).forEach(function(op) {
      if (op.transferId) return;
      if (_doesJobConflict(jobStart, jobEnd, op, travelHrs, 0)) {
        conflicts.push(op.isBlock ? `Barge unavailable — ${op.reason || 'blocked'} (${fmt24(op.start)} → ${fmt24(op.etc)})`
                                  : `Vessel ${op.vessel} (supply ${fmt24(op.start)} → ${fmt24(op.etc)})`);
      }
    });
  }

  // Against that barge's OTHER loadings (direct window overlap, no travel
  // buffer needed since both events are on the same barge already)
  (_loadingRecords || []).forEach(function(r) {
    if (r.id === excludeLoadingId) return;
    if (r.deletedAt) return;
    if (r.completed) return;
    if (r.barge !== bargeName && !(_isTransfer(r) && r.fromBarge === bargeName)) return;
    if (pairKey && _isTransfer(r) && _xferPair(r) === pairKey) return;
    const rStart = new Date(r.startAt), rEnd = new Date(r.endAt);
    if (jobStart < rEnd && jobEnd > rStart) {
      conflicts.push(_isTransfer(r) ? `Barge transfer ${r.fromBarge} → ${r.barge} (${fmt24(rStart)} → ${fmt24(rEnd)})` : `Loading at ${r.terminal} (${fmt24(rStart)} → ${fmt24(rEnd)})`);
    }
  });

  return conflicts;
}

function _confirmLoadingConflicts(bargeName, startAt, endAt, excludeLoadingId, fromBarge, extraMsg) {
  // A transfer occupies both barges: each is checked.
  const names = fromBarge ? [fromBarge, bargeName] : [bargeName];
  const pairKey = fromBarge ? [String(fromBarge), String(bargeName)].sort().join('|') : '';
  const parts = names.map(function(n) { return { n: n, c: _checkLoadingConflict(n, startAt, endAt, excludeLoadingId, pairKey) }; }).filter(function(x) { return x.c.length; });
  if (!parts.length && !extraMsg) return true;
  return confirm(
    parts.map(function(x) { return `⚠ ${x.n} is already committed during this window:\n\n` + x.c.map(c => '• ' + c).join('\n'); }).concat(extraMsg ? [extraMsg] : []).join('\n\n') +
    `\n\nSave this ${fromBarge ? 'transfer' : 'Loading'} anyway?`
  );
}

/* ─── Barge transfers go after the vessel supplies; Loadings of the
   discharging barge go after the transfer ───
   A transfer that has not started is placed in the first gap at or after the
   start asked for (reqStartAt) where both its barges are free — after the
   supplies of the current schedule, Unavailable blocks, earlier transfers and
   the Loadings of the barge that RECEIVES (placeTransfers). The barge that
   DISCHARGES has to give the fuel first to have room to load, and the barge
   that RECEIVES loads after it too: a Loading on either barge asked for at or
   after the transfer's own start moves to right after the transfer (+ travel)
   if it would start before the transfer ends, keeping its length; once
   nothing is in its way any more it goes back to the start asked for
   (reqStartAt). A Loading asked for earlier than the transfer keeps its
   place and the transfer waits for it. Saved start/end move with
   them, so the calendar, timelines, Free Windows and the other devices all
   see the same times. `records` is not changed: the placed list is returned.
   Returns { records, moves: [{id, kind, from, to, barge, start, end, req}] }. */
// The start a Loading was asked for (ms; never before now for one not started).
function _ldReqMs(r) {
  const st = new Date(r.startAt).getTime(), now = Date.now();
  if (!(st > now)) return st;
  return r.reqStartAt ? Math.max(new Date(r.reqStartAt).getTime(), now) : st;
}
function _xferPlaceAll(records, sched, barges) {
  const H = 3600000, now = Date.now();
  const recs = records || [];
  const live = function(r) { return r && !r.deletedAt && !r.completed; };
  const todo = recs.filter(function(r) { return _isTransfer(r) && live(r) && new Date(r.startAt).getTime() > now; });
  const loads = recs.filter(function(r) { return live(r) && !_isTransfer(r) && new Date(r.startAt).getTime() > now; });
  if (!todo.length && !loads.some(function(r) { return r.reqStartAt; })) return { records: recs, moves: [] };
  const bl = barges || _bargeConfig || [];
  const tr = ((_calcParams && _calcParams.travelHrs) || 0) * H;
  const jobs = (sched || []).filter(function(j) { return j && !(typeof _isScheduleItemCompleted === 'function' && _isScheduleItemCompleted(j)); });
  // a transfer's length follows the transfer rate and ops hours of today (a
  // record saved with older figures is brought up to date; a hand-set end stays)
  const calc = {};
  todo.forEach(function(r) {
    if (r.endOverridden) return;
    const xd = _xferDuration(r.fromBarge || '', r.grade, Number(r.qty) || 0, Number(r.qtyM) || 0);
    if (xd.total > 0) calc[r.id] = { pump: xd.pump, hose: xd.hose, total: xd.total, frame: r.startWin && typeof _etaFrameHrs === 'function' ? _etaFrameHrs(r.startWin) : 0 };
  });
  const cont = _contingencyHrs() * H;
  // "Start after supply": right after that supply (its ETC + contingency + travel, the gap used for
  // every job); the supply done or gone from the schedule: the transfer keeps the time it has
  const fixedOf = function(r) {
    if (!r.afterJob) return null;
    const j = _xferAnchorJob(r.afterJob, jobs);
    if (!j) return new Date(r.startAt).getTime();
    const e0 = new Date(j.refuelSlot && j.refuelSlot.rfEnd ? j.refuelSlot.rfEnd : j.etc).getTime();
    return isFinite(e0) ? e0 + cont + tr : new Date(r.startAt).getTime();
  };
  const transfers = todo.map(function(r) {
    const st = new Date(r.startAt).getTime(), en = new Date(r.endAt).getTime();
    const req = new Date(r.reqStartAt || r.startAt).getTime();
    const c = calc[r.id], fx = fixedOf(r);
    return { id: r.id, from: r.fromBarge || '', to: _resolveRecordBargeName(r), req: new Date(fx != null ? fx : Math.max(req, now)), fixedStart: fx, durMs: c ? Math.round((c.frame + c.total) * H) : en - st };
  }).filter(function(t) { return isFinite(t.req.getTime()) && t.durMs > 0; })
    .sort(function(a, b) { return (a.req - b.req) || String(a.id).localeCompare(String(b.id)); });
  const busyFor = function(name) {
    const b = bl.find(function(x) { return x.name === name; });
    const out = _blocksForBarge(b ? b.id : null, name).map(function(bk) { return { s: new Date(bk.start), e: new Date(bk.end) }; });
    recs.forEach(function(r) {
      if (!live(r)) return;
      if (_isTransfer(r)) { // one already under way stays where it is
        if (new Date(r.startAt).getTime() <= now && (r.fromBarge === name || _resolveRecordBargeName(r) === name)) out.push({ s: new Date(r.startAt), e: new Date(r.endAt), kind: 'xfer', pair: _xferPair(r) });
      } else if (_resolveRecordBargeName(r) === name) {
        // where the Loading sits in this pass (it may itself move for a transfer)
        const at = loadPos[r.id];
        out.push({ s: at ? at.start : new Date(r.startAt), e: at ? at.end : new Date(r.endAt), kind: 'loading', req: _ldReqMs(r) });
      }
    });
    return out.filter(function(x) { return x.e.getTime() > now && x.e > x.s; });
  };
  // Transfers and Loadings depend on each other (a moved Loading can hold back a
  // transfer that RECEIVES on that barge): placed again until nothing moves.
  let loadPos = {}, placed = [], loadAt = {};
  for (let pass = 0; pass < 6; pass++) {
    placed = transfers.length ? placeTransfers({ transfers: transfers, sched: jobs, busyFor: busyFor,
      travelHrs: (_calcParams && _calcParams.travelHrs) || 0, contHrs: _contingencyHrs() }).map(exactEnd) : [];
    loadAt = placeLoads(placed);
    const same = Object.keys(loadAt).every(function(k) { return loadPos[k] && loadPos[k].start.getTime() === loadAt[k].start.getTime(); });
    loadPos = loadAt;
    if (same && pass > 0) break;
  }
  const byId = {}; placed.forEach(function(p) { byId[p.id] = p; });
  // A start time frame ("PM" = 12:00–18:00) gives the latest end: frame + duration.
  // Moved, the record starts at an exact time, so the frame comes off its length.
  function frameMs(r) { return r && r.startWin && typeof _etaFrameHrs === 'function' ? _etaFrameHrs(r.startWin) * H : 0; }
  function exactEnd(p) {
    const r = recs.find(function(x) { return x && x.id === p.id; }), f = frameMs(r);
    if (!f || p.start.getTime() === new Date(r.startAt).getTime() || p.end - p.start <= f) return p;
    return Object.assign({}, p, { end: new Date(p.end.getTime() - f) });
  }
  function placeLoads(placedNow) {
  // every transfer that keeps a discharging barge busy: placed now, or under way
  const xferWins = placedNow.map(function(p) { const t = transfers.find(function(x) { return x.id === p.id; }); return { from: t.from, to: t.to, req: t.req.getTime(), s: p.start.getTime(), e: p.end.getTime() }; })
    .concat(recs.filter(function(r) { return _isTransfer(r) && live(r) && new Date(r.startAt).getTime() <= now; })
      .map(function(r) { const st = new Date(r.startAt).getTime(); return { from: r.fromBarge || '', to: _resolveRecordBargeName(r), req: st, s: st, e: new Date(r.endAt).getTime() }; }));
  const loadAt = {};
  loads.forEach(function(r) {
    const st = new Date(r.startAt).getTime();
    let dur = new Date(r.endAt).getTime() - st;
    if (!(dur > 0)) return;
    // A Loading moved for a transfer is as long as its operation (+ its start frame,
    // while it still has one); a hand-set end stays. Mends one moved before the frame
    // came off (its frame mark gone, its length still frame + operation).
    const est = Number(r.estimatedHours) || 0;
    if (r.reqStartAt && !r.endOverridden && est > 0) {
      const exact = Math.round(est * H) + frameMs(r);
      if (Math.abs(exact - dur) > 60000) dur = exact;
    }
    const name = _resolveRecordBargeName(r);
    let s = r.reqStartAt ? Math.max(new Date(r.reqStartAt).getTime(), now) : st;
    const lReq = _ldReqMs(r);
    for (let guard = 0; guard < 100; guard++) {
      // a transfer on this barge (either side) asked for at or before this Loading: done first
      const hit = xferWins.filter(function(x) { return (x.from === name || x.to === name) && x.req <= lReq && s < x.e + tr; });
      if (!hit.length) break;
      s = Math.max.apply(null, hit.map(function(x) { return x.e + tr; }));
    }
    const f = s !== st && dur > frameMs(r) ? frameMs(r) : 0;
    if (isFinite(s)) loadAt[r.id] = { start: new Date(s), end: new Date(s + dur - f) };
  });
  return loadAt;
  }
  const moves = [];
  const out = recs.map(function(r) {
    const p = r && (byId[r.id] || loadAt[r.id]);
    if (!p) return r;
    const sIso = p.start.toISOString(), eIso = p.end.toISOString();
    const c = calc[r.id];
    const figs = c && (r.pumpHours !== c.pump || r.hoseHours !== c.hose || r.estimatedHours !== c.total) ? { pumpHours: c.pump, hoseHours: c.hose, estimatedHours: c.total } : null;
    if (r.startAt === sIso && r.endAt === eIso && !figs) return r;
    if (r.startAt === sIso) return Object.assign({}, r, { endAt: eIso, updatedAt: Date.now() }, figs || {}); // only its length changed
    if (r.afterJob && _isTransfer(r)) { // follows its supply: that is where it was asked for, not a move
      const nx = Object.assign({}, r, { startAt: sIso, endAt: eIso, reqStartAt: sIso, updatedAt: Date.now() }, figs || {});
      delete nx.startWin; return nx;
    }
    const next = Object.assign({}, r, { startAt: sIso, endAt: eIso, reqStartAt: r.reqStartAt || r.startAt, updatedAt: Date.now() }, figs || {});
    delete next.startWin; // a moved transfer / Loading starts at an exact time
    moves.push({ id: r.id, kind: _isTransfer(r) ? 'transfer' : 'loading', from: r.fromBarge || '', to: _resolveRecordBargeName(r), barge: _resolveRecordBargeName(r),
      start: p.start, end: p.end, req: new Date(next.reqStartAt), back: sIso === new Date(next.reqStartAt).toISOString() });
    return next;
  });
  return { records: out, moves: moves };
}
// After Generate schedule: place the transfers after the supplies just planned
// (and the discharging barges' Loadings after them) and keep the moves (the
// schedule's own save sends them to the cloud).
function _xferApplyPlacement(sched, barges) {
  if (typeof isTrader === 'function' && isTrader()) return []; // a trader can't save Loadings
  const res = _xferPlaceAll(_loadingRecords, sched, barges);
  // a record only made shorter / longer (same start) is no move, but is saved all the same
  if (!res.records.some(function(r, i) { return r !== _loadingRecords[i]; })) return [];
  res.records.forEach(function(r, i) { _loadingRecords[i] = r; });
  if (typeof _saveLoadingToLocal === 'function') _saveLoadingToLocal();
  return res.moves;
}
// "15h (11h pumping at 400 MT/h + 4h ops)" — a transfer's window and what it is made of.
function _xferDurationText(r) {
  const hrs = (new Date(r.endAt) - new Date(r.startAt)) / 3600000;
  if (!(hrs > 0)) return '—';
  const pump = Number(r.pumpHours) || 0, ops = Number(r.hoseHours) || 0;
  if (r.grade === 'BOTH') return _formatDurationHours(hrs) + (pump > 0 ? ' (' + _formatDurationHours(pump) + ' pumping, both grades at once' + (ops > 0 ? ' + ' + _formatDurationHours(ops) + ' ops' : '') + ')' : '');
  const rate = pump > 0 ? Math.round((Number(r.qty) || 0) / pump) : 0;
  return _formatDurationHours(hrs) + (pump > 0 ? ' (' + _formatDurationHours(pump) + ' pumping' + (rate ? ' at ' + rate + ' MT/h' : '') + (ops > 0 ? ' + ' + _formatDurationHours(ops) + ' ops' : '') + ')' : '');
}
// "Moved after the vessel supplies — asked for 22 Nov 2026 06:00" (transfer) /
// "Moved after the barge transfer — asked for …" (Loading); '' when it starts as asked.
// "Start after supply": the supply a transfer was asked to follow, in the schedule given
// (by nomination, else by name); null once it is done or gone.
function _xferAnchorJob(a, sched) {
  if (!a) return null;
  const nm = String(a.name || '').trim().toUpperCase();
  return (sched || []).find(function(j) { return j && a.nomUid && j.nomUid === a.nomUid; })
    || (sched || []).find(function(j) { return j && !a.nomUid && nm && String(j.name || '').trim().toUpperCase() === nm; }) || null;
}
// Transfers still ahead that follow a chosen supply (they hold the supplies after them back).
function _xferAnchoredIds() {
  const now = Date.now();
  return (_loadingRecords || []).filter(function(r) { return r && _isTransfer(r) && r.afterJob && !r.deletedAt && !r.completed && new Date(r.startAt).getTime() > now; }).map(function(r) { return r.id; });
}
function _xferAfterNote(r) { return r && _isTransfer(r) && r.afterJob && r.afterJob.name ? 'Starts after ' + r.afterJob.name + '\'s supply' : ''; }
function _xferMovedNote(r) {
  if (r && r.afterJob && _isTransfer(r) && !r.completed) return _xferAfterNote(r);
  if (!r || !r.reqStartAt || r.completed) return '';
  const req = new Date(r.reqStartAt), st = new Date(r.startAt);
  if (isNaN(req.getTime()) || isNaN(st.getTime()) || st.getTime() === req.getTime()) return '';
  return (_isTransfer(r) ? 'Moved after the vessel supplies' : 'Moved after the barge transfer') + ' — asked for ' + fmt24(req);
}
function _xferMovesToast(moves) {
  if (!moves || !moves.length || typeof showToast !== 'function') return;
  const x = moves.filter(function(m) { return m.kind !== 'loading'; }), l = moves.filter(function(m) { return m.kind === 'loading'; });
  const parts = [];
  if (x.length) parts.push('Supplies first: ' + x.map(function(m) { return 'transfer ' + m.from + ' → ' + m.to + ' moved to ' + fmt24(m.start) + ' – ' + fmt24(m.end); }).join('; '));
  if (l.length) parts.push('Transfer first: ' + l.map(function(m) { return 'Loading on ' + m.barge + (m.back ? ' back at ' : ' moved to ') + fmt24(m.start) + ' – ' + fmt24(m.end); }).join('; '));
  showToast(parts.join('. ') + '.', 'info', 10000);
}

function addLoadingRecord() {
  let data = _readLoadingForm();
  if (!data) return;
  const rec0 = Object.assign({ id: 'ld_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7) }, data, { updatedAt: Date.now() });
  // A transfer goes after the vessel supplies, the barges' Loadings after the
  // transfer: checked and saved at the place it gets.
  const placed = _xferPlaceAll((_loadingRecords || []).concat([rec0]), _lastSched, _bargeConfig);
  const rec = placed.records[placed.records.length - 1];
  // checked against the others where they end up (a Loading moved after this transfer is not in its way)
  const before = _loadingRecords.slice();
  placed.records.slice(0, -1).forEach(function(r, i) { _loadingRecords[i] = r; });
  if (!_confirmLoadingSave(rec, null)) { before.forEach(function(r, i) { _loadingRecords[i] = r; }); return; }
  _xferMovesToast(placed.moves);
  _loadingRecords.push(rec);
  saveLoadingRecords();
  _clearLoadingForm();
  _recalcLoadingEstimate();
  renderLoadingList();
  _refreshLoadingConsumers();
}

function editLoadingRecord(id) {
  const rec = (_loadingRecords || []).find(function(r) { return r.id === id; });
  if (!rec) return;
  _loadingEditingId = id;
  _loadingEditingSeen = rec.updatedAt || null;

  // a transfer / Loading moved for another job opens with the start that was asked for
  const start = new Date(rec.reqStartAt && !rec.completed ? rec.reqStartAt : rec.startAt);
  const kindEl = document.getElementById('ld-kind');
  if (kindEl) { kindEl.value = _isTransfer(rec) ? 'transfer' : 'loading'; _ldKindChanged(); }
  _populateLoadingBargeSelect();
  const bargeSel = document.getElementById('ld-barge');
  if (bargeSel && rec.barge) bargeSel.value = rec.thirdParty ? '__other' : rec.barge;
  const boEl = document.getElementById('ld-barge-other'); if (boEl) boEl.value = rec.thirdParty ? rec.barge : '';
  _ldOtherBargeUi();
  const fromSel = document.getElementById('ld-from-barge');
  if (fromSel && rec.fromBarge) fromSel.value = rec.fromBarge;
  _ldAfterJobOptions(rec.afterJob || null);
  document.getElementById('ld-terminal').value = rec.terminal || '';
  document.getElementById('ld-grade').value = rec.grade || 'VLSFO';
  document.getElementById('ld-qty').value = rec.qty || '';
  const qmEl = document.getElementById('ld-qty-m'); if (qmEl) qmEl.value = rec.grade === 'BOTH' ? (rec.qtyM || '') : '';
  _ldGradeUi();
  document.getElementById('ld-start-date').value = _localDateInputStr(start);
  document.getElementById('ld-start-time').value = _localTimeInputStr(start);
  _ldSetStartWin(rec.startWin || '');
  _ldAfterJobChanged(true); // after a supply: its start is filled in, not typed
  // A transfer has no ops hours: the hidden fields keep the defaults, so switching it to a loading starts from them.
  document.getElementById('ld-pre-ops').value = (!_isTransfer(rec) && rec.preOpsHours != null ? rec.preOpsHours : 2.5);
  document.getElementById('ld-post-ops').value = (!_isTransfer(rec) && rec.postOpsHours != null ? rec.postOpsHours : 3.5);
  document.getElementById('ld-end-date-override').value = rec.endOverridden ? _localDateInputStr(new Date(rec.endAt)) : '';
  document.getElementById('ld-surveyor').value = rec.surveyor || '';
  document.getElementById('ld-notes').value = rec.notes || '';
  _ldRefreshDealSelect(rec.dealId || '');
  _ldRefreshSplit(_loadingDeal2(rec) || false);

  document.getElementById('loading-submit-btn-label').textContent = _isTransfer(rec) ? 'Update Transfer' : 'Update Loading';
  document.getElementById('loading-cancel-edit-btn').style.display = '';
  _recalcLoadingEstimate();

  const card = document.getElementById('loading-form-card');
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateLoadingRecord(id) {
  const data = _readLoadingForm();
  if (!data) return;
  const idx = (_loadingRecords || []).findIndex(function(r) { return r.id === id; });
  if (idx === -1) { cancelLoadingEdit(); return; }

  // The form's fields replace the record's; everything else the record carries
  // (Completed + its BL figure set on another device meanwhile, a tombstone…)
  // is kept. Fields the form left out on purpose are cleared.
  let next = Object.assign({}, _loadingRecords[idx], data, { id: id, updatedAt: Date.now() });
  if (!data.startWin) delete next.startWin;
  if (!data.dealId) delete next.dealId;
  if (!data.deal2) delete next.deal2;
  if (!data.thirdParty) delete next.thirdParty;
  if (!data.afterJob) delete next.afterJob;
  if (!_isTransfer(data)) { delete next.kind; delete next.fromBarge; delete next.hoseHours; delete next.reqStartAt; }
  if (data.grade !== 'BOTH') delete next.qtyM;
  else { delete next.blQty; delete next.blAt; delete next.blDate; } // a transfer has no BL
  // A transfer goes after the vessel supplies, a Loading of a discharging barge
  // after its transfer (the start typed is the earliest it may start).
  const list = _loadingRecords.slice(); list[idx] = next;
  const placed = _xferPlaceAll(list, _lastSched, _bargeConfig);
  next = placed.records[idx];
  const before = _loadingRecords.slice();
  placed.records.forEach(function(r, i) { _loadingRecords[i] = r; });
  if (!_confirmLoadingSave(next, id)) { before.forEach(function(r, i) { _loadingRecords[i] = r; }); return; }
  _xferMovesToast(placed.moves);
  saveLoadingRecords();
  cancelLoadingEdit();
  renderLoadingList();
  _refreshLoadingConsumers();
}

function cancelLoadingEdit() {
  _loadingEditingId = null;
  _clearLoadingForm();
  document.getElementById('ld-pre-ops').value = 2.5;
  document.getElementById('ld-post-ops').value = 3.5;
  _ldSetStartWin('');
  document.getElementById('loading-submit-btn-label').textContent = _ldKind() === 'transfer' ? 'Add Transfer' : 'Add Loading';
  document.getElementById('loading-cancel-edit-btn').style.display = 'none';
  _recalcLoadingEstimate();
}

function deleteLoadingRecord(id) {
  const rec0 = (_loadingRecords || []).find(function(r) { return r.id === id; });
  // A completed loading is a lifting counted on its deal (and a done transfer is history):
  // it is not removed from here — Undo Done first if it really was never done.
  if (rec0 && rec0.completed) { alert('This one is completed — it counts in the lifted quantity of its deal, so it is not removed here.\n\nIf it was marked Done by mistake, use Undo first.'); return; }
  if (!confirm('Remove this loading from the schedule?\n\n(It goes to "Removed loadings" at the bottom of this page, where you can restore it.)')) return;
  // Soft-delete (tombstone), not a physical removal from the array. The
  // sync merge in applyState() for loading records is additive-only — it
  // can only ever ADD or UPDATE an entry, it has no way to know "this id
  // is gone on purpose" versus "this device just hasn't synced it yet".
  // A physically-removed record looks identical to the second case to
  // that merge, so it gets silently resurrected the next time an older
  // local cache or a remote copy that still has it gets merged back in —
  // which is exactly what was being reported. Marking it deleted instead
  // means the deletion itself is a real, timestamped fact that travels
  // through the same merge (newer updatedAt wins) instead of an absence
  // the merge can't represent at all.
  const rec = (_loadingRecords || []).find(function(r) { return r.id === id; });
  if (!rec) return;
  rec.deletedAt = Date.now();
  rec.updatedAt = Date.now();
  saveLoadingRecords();
  if (_loadingEditingId === id) cancelLoadingEdit();
  renderLoadingList();
  _refreshLoadingConsumers();
}

// Marks a loading as complete — this removes it from the calendar and
// Supply Timeline ("what's still happening" views), but it now still
// appears in the dashboard Operational Activity feed as a completed
// entry (see renderDashActivity) instead of disappearing silently. The
// record itself isn't deleted; it stays visible (greyed, tagged Done)
// in the Loading page's own list, with an Undo option in case it was
// marked by mistake.
function markLoadingRecordDone(id, blQty, blDate) {
  const rec = (_loadingRecords || []).find(function(r) { return r.id === id; });
  if (!rec) return;
  rec.completed = true;
  rec.completedAt = Date.now();
  if (blQty != null && blQty !== '' && !isNaN(Number(blQty))) { rec.blQty = Number(blQty); rec.blAt = Date.now(); }
  if (blDate && /^\d{4}-\d{2}-\d{2}$/.test(blDate)) rec.blDate = blDate; // the BL's own date (YYYY-MM-DD)
  rec.updatedAt = Date.now(); // so the merge knows this is the newer copy
  saveLoadingRecords();
  if (_loadingEditingId === id) cancelLoadingEdit();
  renderLoadingList();
  _refreshLoadingConsumers();
}

function undoLoadingRecordDone(id) {
  const rec = (_loadingRecords || []).find(function(r) { return r.id === id; });
  if (!rec) return;
  rec.completed = false;
  delete rec.completedAt;
  _touchLoading(rec);
  saveLoadingRecords();
  renderLoadingList();
  _refreshLoadingConsumers();
}

// Everywhere else in the app that shows loadings — calendar, Supply
// Timeline, and the dashboard Operational Activity feed — refreshed
// together so a change never goes stale on the other pages.
function _refreshLoadingConsumers() {
  if (typeof renderWeekCalendar === 'function') renderWeekCalendar(_calWeekOffset || 0);
  if (typeof renderTimelineLoadingStrip === 'function') renderTimelineLoadingStrip();
  if (typeof refreshDashboard === 'function' && document.getElementById('page-dashboard')?.classList.contains('active')) refreshDashboard();
  if (typeof _rlRefreshIfShown === 'function') _rlRefreshIfShown(); // forecast + reload alerts
  if (typeof _refreshDealsIfShown === 'function') _refreshDealsIfShown(); if (typeof _refreshInventoryIfShown === 'function') _refreshInventoryIfShown(); // deal balances
}

function _refreshLoadingTerminalDatalist() {
  const dl = document.getElementById('ld-terminal-list');
  if (!dl) return;
  const known = Array.from(new Set((_loadingRecords || []).filter(function(r) { return !r.deletedAt; }).map(function(r) { return r.terminal; }).filter(Boolean)));
  dl.innerHTML = known.map(function(t) { return '<option value="' + t.replace(/"/g,'&quot;') + '">'; }).join('');
}

