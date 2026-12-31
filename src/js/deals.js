/* ══════════════════════════════════════════════════════
   LOADING DEALS — bulk purchases (e.g. 40,000 MT) lifted a few thousand MT
   at a time. A loading record names the deal it lifts from (dealId); once it
   is marked Completed the quantity on its BL (blQty) is what the deal loses.
   Scheduled (uncompleted) loadings count as committed against the balance.
   A loading too big for what its deal has left can take the rest from a second
   deal of the same supplier (deal2: { id, first } — the first deal gives up to
   `first` MT, the second the rest).
   Deals live in the workspace payload (loadingDeals, merged by id) and in
   the same local store as the loading records.
   ══════════════════════════════════════════════════════ */
let _dealEditingId = null;
function _dealById(id, withDeleted) { return (_loadingDeals || []).find(function(d) { return d && d.id === id && (withDeleted || !d.deletedAt); }) || null; }
function _dealLabel(d) {
  if (!d) return '';
  const dm = _dealMonth(d), shown = d.date && String(d.date).slice(0, 7) === dm; // the month is said when the date does not already say it
  return [d.supplier || 'Deal', d.ref ? d.ref : '', (Number(d.qty) || 0).toLocaleString() + ' MT ' + (d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO'), d.date ? _dealDateStr(d.date) : '', dm && !shown ? _dealMonthStr(dm) : ''].filter(Boolean).join(' · ');
}
// The month the deal was done: as entered (YYYY-MM), else the month of the deal date.
function _dealMonth(d) {
  if (d && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(d.month || ''))) return d.month;
  return d && /^\d{4}-(0[1-9]|1[0-2])/.test(String(d.date || '')) ? String(d.date).slice(0, 7) : '';
}
// "Dec 2026" / "December 2026" (always three letters when short — a locale's "Sept" is not used)
function _dealMonthStr(ym, long) {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(ym || ''));
  if (!m) return '';
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], n = names[Number(m[2]) - 1];
  return (long ? n : n.slice(0, 3)) + ' ' + m[1];
}
function _dealGrade(d) { return d && d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO'; }
// One supplier however its name is typed on different deals ("ARAMCO" / "Aramco ").
function _dealSupplierKey(d) { return String((d && d.supplier) || '').replace(/\s+/g, ' ').trim().toUpperCase(); }
// Short name of a deal next to another of the same supplier: reference, else its month, else its date.
function _dealShort(d) {
  if (!d) return '';
  return [String(d.supplier || '').replace(/\s+/g, ' ').trim() || 'Deal', d.ref || _dealMonthStr(_dealMonth(d)) || (d.date ? _dealDateStr(d.date) : '')].filter(Boolean).join(' · ');
}
function _dealDateStr(ymd) {
  const d = new Date(String(ymd) + 'T00:00:00');
  return isNaN(d.getTime()) ? String(ymd) : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
// Tonnes as on the BL: up to 3 decimals, never rounded away (4,412.5 stays 4,412.5).
function _mtStr(x) { return (Math.round((Number(x) || 0) * 1000) / 1000 || 0).toLocaleString('en-US', { maximumFractionDigits: 3 }); } // || 0: never "-0"
// Excel number format for a tonnage: decimals only when there are some ('#,##0.###' leaves "4,000." on whole numbers).
function _xlMt(v) { return Number(v) % 1 ? '#,##0.###' : '#,##0'; }
// What a completed loading lifted: the BL quantity, or the planned quantity until a BL figure is entered.
function _loadingLifted(r) { return r.blQty != null && r.blQty !== '' && !isNaN(Number(r.blQty)) ? Number(r.blQty) : (Number(r.qty) || 0); }
// The second deal of a split loading (null when it has none, or that deal is gone).
function _loadingDeal2(r) {
  const x = r && r.dealId && r.deal2;
  return x && x.id && x.id !== r.dealId && _dealById(x.id, true) && !_dealById(x.id, true).deletedAt ? x : null;
}
// What a loading takes from each deal: [{ dealId, qty }] — the BL quantity once completed
// (the planned quantity before, or with planned = true). A split loading gives its first
// deal up to deal2.first MT and its second deal the rest.
function _loadingDealParts(r, planned) {
  if (!r || !r.dealId) return [];
  const total = r.completed && !planned ? _loadingLifted(r) : (Number(r.qty) || 0);
  const x = _loadingDeal2(r);
  if (!x) return [{ dealId: r.dealId, qty: total }];
  const first = Math.max(0, Math.min(total, Number(x.first) || 0));
  return [{ dealId: r.dealId, qty: first }, { dealId: x.id, qty: Math.round((total - first) * 1000) / 1000 }];
}
function _loadingDealPart(r, dealId, planned) {
  const p = _loadingDealParts(r, planned).find(function(x) { return x.dealId === dealId; });
  return p ? p.qty : 0;
}
// "Deal: …" of a loading — both deals with their share when it is split.
function _loadingDealTxt(r) {
  const parts = _loadingDealParts(r);
  if (parts.length < 2) return _dealById(r.dealId) ? _dealLabel(_dealById(r.dealId)) : '';
  return parts.map(function(p) { return _dealShort(_dealById(p.dealId, true)) + ' ' + _mtStr(p.qty) + ' MT'; }).join(' + ');
}
// The loading no longer lifts from that deal: the other deal of a split takes all of it.
function _loadingDropDeal(r, dealId) {
  if (r.dealId === dealId) { const x = _loadingDeal2(r); if (x) r.dealId = x.id; else delete r.dealId; delete r.deal2; }
  else if (r.deal2 && r.deal2.id === dealId) delete r.deal2;
}
// A lifting's BL date: the date entered (YYYY-MM-DD), else the day it was marked
// Completed (older records), else the loading's end. {ymd, entered}.
function _loadingBlDate(r) {
  if (r && /^\d{4}-\d{2}-\d{2}$/.test(String(r.blDate || ''))) return { ymd: r.blDate, entered: true };
  const t = new Date(r && (r.completedAt || r.endAt || r.startAt) || '');
  return { ymd: isNaN(t.getTime()) ? '' : _localDateInputStr(t), entered: false };
}
// The deal's liftings in BL-date order with the quantity left after each, and its scheduled loadings.
function _dealLiftingRows(d) {
  const st = _dealStats(d);
  let left = st.bought;
  const lifted = st.loadings.filter(function(r) { return r.completed; }).map(function(r) {
    const bd = _loadingBlDate(r);
    return { rec: r, blDate: bd.ymd, blDateEntered: bd.entered, qty: _loadingDealPart(r, d.id), planned: _loadingDealPart(r, d.id, true), split: _dealSplitNote(r, d.id), blEntered: r.blQty != null && r.blQty !== '' && !isNaN(Number(r.blQty)) };
  }).sort(function(a, b) { return String(a.blDate).localeCompare(String(b.blDate)) || ((a.rec.completedAt || 0) - (b.rec.completedAt || 0)); });
  lifted.forEach(function(x) { left -= x.qty; x.leftAfter = left; });
  const scheduled = st.loadings.filter(function(r) { return !r.completed; });
  return { st: st, lifted: lifted, scheduled: scheduled };
}
// A split lifting seen from one of its deals: what the other deal gave. '' when not split.
function _dealSplitNote(r, dealId) {
  const parts = _loadingDealParts(r);
  if (parts.length < 2) return '';
  const o = parts.find(function(p) { return p.dealId !== dealId; });
  return 'Split loading — ' + _mtStr(o.qty) + ' MT from ' + _dealShort(_dealById(o.dealId, true));
}
function _dealLoadings(dealId) {
  return (_loadingRecords || []).filter(function(r) { return r && !r.deletedAt && r.kind !== 'transfer' && (r.dealId === dealId || (_loadingDeal2(r) || {}).id === dealId); })
    .sort(function(a, b) { return new Date(a.startAt) - new Date(b.startAt); });
}
function _dealStats(d) {
  const ls = _dealLoadings(d.id);
  let lifted = 0, committed = 0, liftings = 0;
  ls.forEach(function(r) { if (r.completed) { lifted += _loadingDealPart(r, d.id); liftings++; } else committed += _loadingDealPart(r, d.id); });
  lifted = Math.round(lifted * 1000) / 1000; committed = Math.round(committed * 1000) / 1000;
  const bought = Number(d.qty) || 0;
  // to the kilogram, so 2,269.582 − 1,769.582 − 500 is 0 and not a hair under it
  const r3 = function(x) { return Math.round(x * 1000) / 1000 || 0; };
  return { loadings: ls, bought: bought, lifted: lifted, liftings: liftings, committed: committed, remaining: r3(bought - lifted), available: r3(bought - lifted - committed) };
}
// Open deals of a grade, oldest first.
function _dealsOpen(grade) {
  return (_loadingDeals || []).filter(function(d) { return d && !d.deletedAt && d.status !== 'closed' && (!grade || (d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO') === grade); })
    .sort(function(a, b) { return String(a.date || '').localeCompare(String(b.date || '')) || ((a.createdAt || 0) - (b.createdAt || 0)); });
}
// The deal a new loading lifts from: an open deal of that grade at that terminal that can
// take it (alone, or with the same supplier's other deal), else the oldest such deal, else
// one with quantity available, else any open deal of the grade (the page shows the shortfall).
function _autoDealFor(grade, terminal, qty) {
  const open = _dealsOpen(grade);
  if (!open.length) return null;
  const t = String(terminal || '').trim().toLowerCase();
  const q = Number(qty) || 0;
  const byTerminal = function(pool) { return (t && pool.find(function(d) { return String(d.terminal || '').trim().toLowerCase() === t; })) || pool[0]; };
  // Deals with room for the whole loading first, then any with quantity free, then any open deal.
  // A deal can take the loading when it has room for all of it — or when it has something left
  // and the same supplier's other open deal covers the rest (the form splits the loading over
  // the two, so the older deal is finished first).
  const free = function(d) { return _dealStats(d).available; };
  const withOther = function(d) { const a = free(d); return a > 0 && a < q && open.some(function(o) { return o.id !== d.id && _dealSupplierKey(o) === _dealSupplierKey(d) && free(o) >= q - a; }); };
  const fits = q > 0 ? open.filter(function(d) { return free(d) >= q || withOther(d); }) : [];
  if (fits.length) return byTerminal(fits);
  const avail = open.filter(function(d) { return _dealStats(d).available > 0; });
  return byTerminal(avail.length ? avail : open);
}
// The Deal dropdown on the Loading form: open deals of the chosen grade, the
// matching one pre-selected unless the user picked one (or "No deal") themselves.
function _ldRefreshDealSelect(preferId, reason) {
  const sel = document.getElementById('ld-deal');
  if (!sel) return;
  const grade = document.getElementById('ld-grade')?.value || 'VLSFO';
  const terminal = document.getElementById('ld-terminal')?.value || '';
  const qty = parseFloat(document.getElementById('ld-qty')?.value) || 0;
  const open = _dealsOpen(grade);
  const cur = preferId !== undefined ? preferId : sel.value;
  // A record's own deal (remembered while it is being edited) is still offered
  // when closed or of another grade, so an edit never unlinks it silently.
  if (preferId !== undefined) { if (preferId) sel.dataset.own = preferId; else delete sel.dataset.own; }
  const ownId = preferId !== undefined ? preferId : sel.dataset.own;
  const own = ownId && !open.some(function(d) { return d.id === ownId; }) ? _dealById(ownId) : null;
  const list = own ? open.concat([own]) : open;
  sel.innerHTML = '<option value="">No deal — not deducted from a bulk purchase</option>' + list.map(function(d) {
    const st = _dealStats(d), g = d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
    const note = g !== grade ? g + ' deal — not for this loading' : d.status === 'closed' ? 'closed deal' : _mtStr(st.available) + ' MT available';
    return '<option value="' + esc(d.id) + '">' + esc(_dealLabel(d)) + ' — ' + esc(note) + '</option>';
  }).join('');
  const valid = function(id) { return !!id && list.some(function(d) { return d.id === id; }); };
  const ownOtherGrade = !!own && (own.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO') !== grade; // the record's own deal is for the other grade
  const ownFits = valid(ownId) && !ownOtherGrade;                                            // its own deal (open or closed) fits this grade
  const manual = sel.dataset.manual; // '1' a hand pick (or the record's own deal), 'none' "No deal" by hand, 'gone' "No deal" after a pick vanished
  let want = '';
  if (preferId !== undefined) { want = valid(preferId) ? preferId : ''; sel.dataset.manual = want ? '1' : 'none'; } // the record's own deal (or none): kept
  else if (manual === 'none' || (manual === 'gone' && reason !== 'grade')) want = '';               // "No deal" (by hand, or after a vanished pick): kept
  else if (manual === '1' && valid(cur) && !(cur === ownId && ownOtherGrade)) want = cur;           // the user's own pick: kept while it fits this grade
  else if (ownFits && (!manual || manual === 'gone' || reason === 'grade')) want = ownId;            // back on the record's own grade: its own deal
  else if (reason === 'grade' || !manual || manual === 'gone') { delete sel.dataset.manual; const a = _autoDealFor(grade, terminal, qty); want = a ? a.id : ''; } // the operator changed the grade, or never picked: (re-)picked
  else {
    // The deal picked (or the record's own) was removed or closed meanwhile:
    // not silently another one — "No deal", and the operator is told.
    sel.dataset.manual = 'gone';
    if (typeof showToast === 'function') showToast('The deal this loading was to lift from is no longer available — it is not linked to a deal now. Pick one if needed.', 'warning', 7000);
  }
  // An automatic pick moved by a colleague's change (the deal closed / removed): said, not silent.
  if (reason === 'pull' && cur && want !== cur && !manual && typeof showToast === 'function') {
    const to = want ? _dealById(want) : null;
    showToast('The deal for this loading changed' + (to ? ' to ' + (to.supplier || '') : ' to "No deal"') + ' — the one shown before is no longer available.', 'info', 6000);
  }
  sel.value = want;
  sel.disabled = !list.length && !want;
  _ldRefreshSplit();
}
/* The second deal of the Loading form ("Rest from"): offered when the supplier of the deal
   picked has another open deal of the grade. While the operator has not set it, it is picked
   when the loading is bigger than what the first deal has free — the first deal gives what
   it has, the second the rest.
   own: undefined = refresh · null = back to automatic (form cleared, first deal changed by
   hand) · false = the record edited is not split (kept so) · { id, first } = its split. */
function _ldRefreshSplit(own) {
  const wrap = document.getElementById('ld-split'), sel2 = document.getElementById('ld-deal2'), fEl = document.getElementById('ld-deal-first');
  if (!wrap || !sel2 || !fEl) return;
  let want = sel2.value;
  if (own !== undefined) {
    if (own) { sel2.dataset.manual = '1'; sel2.dataset.own = own.id; want = own.id; fEl.value = own.first; }
    else { delete sel2.dataset.own; if (own === false) sel2.dataset.manual = '1'; else delete sel2.dataset.manual; want = ''; fEl.value = ''; }
  }
  const p = _dealById((document.getElementById('ld-deal') || {}).value || '');
  const qty = parseFloat((document.getElementById('ld-qty') || {}).value) || 0;
  const firstWrap = document.getElementById('ld-deal-first-wrap'), msg = document.getElementById('ld-split-msg');
  const hide = function() { wrap.hidden = true; sel2.innerHTML = '<option value="">No</option>'; sel2.value = ''; if (firstWrap) firstWrap.style.display = 'none'; if (msg) msg.textContent = ''; };
  if (!p || (typeof _ldKind === 'function' && _ldKind() === 'transfer')) { hide(); return; }
  const grade = _dealGrade(p);
  const editing = _loadingEditingId ? (_loadingRecords || []).find(function(r) { return r && r.id === _loadingEditingId; }) : null;
  // free to plan, this loading's own share (while it is being edited) not counted against it
  const free = function(d) { return _dealStats(d).available + (editing && !editing.completed ? _loadingDealPart(editing, d.id) : 0); };
  let list = _dealsOpen(grade).filter(function(d) { return d.id !== p.id && _dealSupplierKey(d) === _dealSupplierKey(p); });
  const ownD = sel2.dataset.own && sel2.dataset.own !== p.id ? _dealById(sel2.dataset.own) : null;
  if (ownD && _dealGrade(ownD) === grade && !list.some(function(d) { return d.id === ownD.id; })) list = list.concat([ownD]);
  if (!list.length) { hide(); return; }
  const pFree = free(p), r3 = function(x) { return Math.round(x * 1000) / 1000; };
  if (sel2.dataset.manual !== '1') {
    want = '';
    if (qty > 0 && pFree > 0 && pFree < qty) {
      const room = list.filter(function(d) { return d.status !== 'closed' && free(d) > 0; });
      const c = room.find(function(d) { return free(d) >= qty - pFree; }) || room.slice().sort(function(a, b) { return free(b) - free(a); })[0];
      if (c) { want = c.id; fEl.value = String(r3(pFree)); }
    }
    if (!want) fEl.value = '';
  }
  sel2.innerHTML = '<option value="">No — all from the deal above</option>' + list.map(function(d) {
    return '<option value="' + esc(d.id) + '">' + esc(_dealLabel(d)) + ' — ' + esc(d.status === 'closed' ? 'closed deal' : _mtStr(free(d)) + ' MT available') + '</option>';
  }).join('');
  sel2.value = list.some(function(d) { return d.id === want; }) ? want : '';
  wrap.hidden = false;
  const d2 = sel2.value ? _dealById(sel2.value) : null;
  if (firstWrap) firstWrap.style.display = d2 ? '' : 'none';
  if (!msg) return;
  if (!d2) { msg.className = 'ld-split-msg' + (qty > 0 && pFree < qty ? ' warn' : ''); msg.textContent = qty > 0 && pFree < qty ? 'The deal above has ' + _mtStr(Math.max(0, pFree)) + ' MT free for this ' + _mtStr(qty) + ' MT loading — the rest can come from this supplier\'s other deal.' : ''; return; }
  const first = parseFloat(fEl.value), ok = !isNaN(first) && first >= 0 && first <= qty;
  const rest = ok ? r3(qty - first) : 0, short = ok && (first > pFree || rest > free(d2));
  msg.className = 'ld-split-msg' + (!ok || short ? ' warn' : '');
  msg.textContent = !ok ? 'Enter how much of the ' + _mtStr(qty) + ' MT comes from the deal above.'
    : _mtStr(first) + ' MT from ' + _dealShort(p) + ' + ' + _mtStr(rest) + ' MT from ' + _dealShort(d2) + (short ? ' — more than ' + (first > pFree ? 'the first' : 'the second') + ' deal has free.' : '.');
}
// "Rest from" picked by hand: the first deal gives what it has free, unless a figure is already there.
function _ldSplitPicked() {
  const sel2 = document.getElementById('ld-deal2'), fEl = document.getElementById('ld-deal-first');
  if (!sel2 || !fEl) return;
  sel2.dataset.manual = '1';
  if (sel2.value && fEl.value === '') {
    const p = _dealById((document.getElementById('ld-deal') || {}).value || ''), qty = parseFloat((document.getElementById('ld-qty') || {}).value) || 0;
    const editing = _loadingEditingId ? (_loadingRecords || []).find(function(r) { return r && r.id === _loadingEditingId; }) : null;
    if (p) fEl.value = String(Math.round(Math.max(0, Math.min(qty, _dealStats(p).available + (editing && !editing.completed ? _loadingDealPart(editing, p.id) : 0))) * 1000) / 1000);
  }
  _ldRefreshSplit();
}

/* Completing a loading asks for the quantity on the BL — that is what the deal loses. */
let _blModal = null;
function completeLoadingPrompt(id, opts) {
  const rec = (_loadingRecords || []).find(function(r) { return r && r.id === id; });
  if (!rec || rec.deletedAt) { showToast('That loading is no longer in the list.', 'warning'); return; }
  if (rec.completed) { showToast('That loading is already marked Completed.', 'warning'); _refreshLoadingConsumers(); return; }
  // A barge transfer has no BL and no deal — it just completes. ROB stays as the
  // operator updates it by hand on Barge Fleet (for both barges).
  if (_isTransfer(rec)) {
    markLoadingRecordDone(rec.id);
    showToast('Transfer marked done — update ROB for ' + (rec.fromBarge || 'the giving barge') + ' and ' + _resolveRecordBargeName(rec) + ' on Barge Fleet.', 'success');
    return;
  }
  _openBlModal(rec, 'complete', opts || {});
}
function editLoadingBl(id) {
  const rec = (_loadingRecords || []).find(function(r) { return r && r.id === id; });
  if (!rec || rec.deletedAt) return;
  _openBlModal(rec, 'edit', {});
}
function _openBlModal(rec, mode, opts) {
  const m = document.getElementById('bl-modal');
  if (!m) { if (mode === 'complete') markLoadingRecordDone(rec.id); return; }
  _blModal = { id: rec.id, mode: mode, opts: opts, returnFocus: document.activeElement };
  const grade = rec.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
  document.getElementById('bl-title').textContent = mode === 'complete' ? 'Mark loading Completed' : 'BL date and quantity';
  document.getElementById('bl-sub').textContent = (rec.terminal || 'Terminal') + ' · ' + (_ldBargeLabel(rec) || 'barge') + ' · planned ' + _mtStr(rec.qty) + ' MT ' + grade + ' · ' + fmt24(new Date(rec.startAt));
  document.getElementById('bl-confirm-btn').textContent = mode === 'complete' ? 'Mark Completed' : 'Save';
  const q = document.getElementById('bl-qty');
  q.value = rec.blQty != null && rec.blQty !== '' ? rec.blQty : (Number(rec.qty) || '');
  // BL date: as entered before, else the loading's end day (today if it ends later).
  const bd = document.getElementById('bl-date');
  if (bd) {
    let v = /^\d{4}-\d{2}-\d{2}$/.test(String(rec.blDate || '')) ? rec.blDate : '';
    if (!v) { const end = new Date(rec.endAt), now = new Date(); v = _localDateInputStr(!isNaN(end.getTime()) && end < now ? end : now); }
    bd.value = v;
  }
  // A loading split over two deals: how much of the BL the first deal gives (it is filled
  // first — up to what was planned from it and what it has left), the second gives the rest.
  const fw = document.getElementById('bl-first-wrap'), fi = document.getElementById('bl-first'), x = _loadingDeal2(rec);
  if (fw && fi) {
    fw.style.display = x ? '' : 'none';
    fi.value = '';
    if (x) {
      const d1 = _dealById(rec.dealId, true), lbl = document.getElementById('bl-first-label');
      if (lbl) lbl.textContent = 'Of which from ' + _dealShort(d1) + ' (MT)';
      fi.dataset.auto = rec.completed ? '' : '1';
      fi.value = rec.completed ? _loadingDealPart(rec, rec.dealId) : _blFirstDefault(rec, Number(q.value) || 0);
    }
  }
  _blPreview();
  m.style.display = 'flex';
  setTimeout(function() { try { q.focus(); q.select(); } catch (e) {} }, 30);
}
// The first deal's share of a BL quantity: what was planned from it, not more than it has left.
function _blFirstDefault(rec, q) {
  const x = _loadingDeal2(rec), d1 = _dealById(rec.dealId, true);
  if (!x || !d1) return q;
  const left = _dealStats(d1).remaining + (rec.completed ? _loadingDealPart(rec, d1.id) : 0);
  return Math.round(Math.max(0, Math.min(q, Number(x.first) || 0, left)) * 1000) / 1000;
}
function _blPreview(fromQty) {
  const el = document.getElementById('bl-deal');
  if (!el || !_blModal) return;
  const rec = (_loadingRecords || []).find(function(r) { return r && r.id === _blModal.id; });
  if (!rec) return;
  const grade = rec.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
  const q = parseFloat(document.getElementById('bl-qty').value);
  const x2 = _loadingDeal2(rec), fi = document.getElementById('bl-first');
  if (x2 && fi) {
    // the BL figure typed: the first deal's share follows it until the operator sets the share
    if (fromQty && fi.dataset.auto === '1') fi.value = _blFirstDefault(rec, isNaN(q) ? 0 : q);
    const d1 = _dealById(rec.dealId, true), d2 = _dealById(x2.id, true), qq = isNaN(q) ? 0 : q;
    const f = parseFloat(fi.value), first = isNaN(f) ? 0 : Math.max(0, Math.min(qq, f)), rest = Math.round((qq - first) * 1000) / 1000;
    const line = function(d, take) {
      const before = _dealStats(d).remaining + (rec.completed ? _loadingDealPart(rec, d.id) : 0), after = Math.round((before - take) * 1000) / 1000;
      return '<b>' + esc(_dealShort(d)) + '</b> gives ' + esc(_mtStr(take)) + ' MT — left to lift ' + esc(_mtStr(before)) + ' → <b>' + esc(_mtStr(after)) + ' MT</b>' +
        (after < 0 ? ' <span style="color:var(--red);font-weight:700">— more than the deal has left</span>' : '');
    };
    el.innerHTML = 'Split over two deals<br>' + line(d1, first) + '<br>' + line(d2, rest);
    return;
  }
  const d = rec.dealId ? _dealById(rec.dealId) : null;
  if (!d || d.deletedAt) {
    el.innerHTML = 'Not linked to a deal — nothing is deducted from a bulk purchase.' + (_dealsOpen(grade).length ? ' Link it on the <b>Loading Deals</b> page.' : '');
    return;
  }
  const st = _dealStats(d);
  // Balance without this loading's own current contribution, then with the figure typed.
  const own = rec.completed ? _loadingLifted(rec) : 0;
  const before = st.remaining + own, after = before - (isNaN(q) ? 0 : q);
  el.innerHTML = 'Deal <b>' + esc(_dealLabel(d)) + '</b><br>Left to lift: ' + esc(_mtStr(before)) + ' MT → <b>' + esc(_mtStr(after)) + ' MT</b> after this BL' +
    (after < 0 ? ' <span style="color:var(--red);font-weight:700">— more than the deal has left</span>' : '');
}
function closeBlModal() {
  const was = _blModal;
  _blModal = null;
  const m = document.getElementById('bl-modal');
  if (m) m.style.display = 'none';
  try { if (was && was.returnFocus && was.returnFocus.focus && document.contains(was.returnFocus)) was.returnFocus.focus(); } catch (e) {}
}
// Escape closes; Tab stays inside the dialog (wherever focus went).
document.addEventListener('keydown', function(e) { if (_blModal) _blModalKeys(e); });
function _blModalKeys(e) {
  if (!_blModal) return;
  if (e.key === 'Escape') { e.preventDefault(); closeBlModal(); return; }
  if (e.key !== 'Tab') return;
  const m = document.getElementById('bl-modal');
  const items = Array.from(m.querySelectorAll('input, button')).filter(function(x) { return !x.disabled && x.offsetParent !== null; });
  if (!items.length) return;
  const i = items.indexOf(document.activeElement);
  let next = e.shiftKey ? i - 1 : i + 1;
  if (i === -1) next = 0;
  if (next >= items.length) next = 0;
  if (next < 0) next = items.length - 1;
  e.preventDefault();
  items[next].focus();
}
function blConfirm() {
  if (!_blModal) return;
  const q = parseFloat(document.getElementById('bl-qty').value);
  if (isNaN(q) || q < 0) { alert('Enter the quantity loaded per BL (0 or more).'); return; }
  const bdEl = document.getElementById('bl-date'), blDate = bdEl ? String(bdEl.value || '') : '';
  if (bdEl && !/^\d{4}-\d{2}-\d{2}$/.test(blDate)) { alert('Enter the BL date.'); return; }
  const m = _blModal;
  const rec0 = (_loadingRecords || []).find(function(r) { return r && r.id === m.id; });
  const fi = document.getElementById('bl-first'), split = rec0 && !rec0.deletedAt ? _loadingDeal2(rec0) : null;
  let first = null;
  if (split && fi) {
    first = parseFloat(fi.value);
    if (isNaN(first) || first < 0 || first > q) { alert('Enter how much of the ' + _mtStr(q) + ' MT comes from the first deal (0 to ' + _mtStr(q) + ').'); return; }
  }
  closeBlModal();
  const rec = rec0;
  if (!rec || rec.deletedAt) { showToast('That loading is no longer in the list.', 'warning'); return; }
  const grade = rec.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
  const setSplit = function() { if (first != null && _loadingDeal2(rec)) rec.deal2 = { id: rec.deal2.id, first: first }; };
  if (m.mode === 'complete') {
    if (rec.completed) { showToast('That loading is already marked Completed' + (rec.blQty != null ? ' (BL ' + _mtStr(rec.blQty) + ' MT)' : '') + '.', 'warning'); _refreshLoadingConsumers(); return; }
    setSplit();
    markLoadingRecordDone(rec.id, q, blDate); // saves, re-renders the list, forecast and deals
    const d = rec.dealId ? _dealById(rec.dealId) : null;
    const dealTxt = _loadingDealParts(rec).length > 1
      ? ' ' + _loadingDealParts(rec).map(function(p) { const dd = _dealById(p.dealId, true); return _dealShort(dd) + ': ' + _mtStr(_dealStats(dd).remaining) + ' MT left to lift'; }).join(' · ') + '.'
      : d ? ' Deal ' + (d.supplier || '') + ': ' + _mtStr(_dealStats(d).remaining) + ' MT left to lift.' : '';
    if (m.opts && m.opts.fromForecast) showToast('Loading at ' + (rec.terminal || 'the terminal') + ' marked Completed (BL ' + _mtStr(q) + ' MT ' + grade + ').' + dealTxt + ' Now record the reload in the barge\'s ROB so the stock shows.', 'success', 8000);
    else showToast('Loading at ' + (rec.terminal || 'the terminal') + ' marked Completed — BL ' + _mtStr(q) + ' MT ' + grade + '.' + dealTxt, 'success', 6000);
  } else {
    rec.blQty = q; rec.blAt = Date.now(); if (blDate) rec.blDate = blDate; setSplit(); _touchLoading(rec);
    saveLoadingRecords();
    renderLoadingList();
    _refreshLoadingConsumers();
  }
}

/* ── Loading Deals page ── */
/* ── Additional quantities ─────────────────────────────────────────────
   A deal can be topped up as often as needed: d.adds = [{ id, qty, date, note, at }].
   d.qty stays the TOTAL bought (the first purchase + every addition), so every figure,
   report and older version of the app reads the right total without knowing about adds. */
function _dealAdds(d) { return Array.isArray(d && d.adds) ? d.adds.filter(function(a) { return a && Number(a.qty) > 0; }) : []; }
function _dealAddsTotal(d) { return Math.round(_dealAdds(d).reduce(function(a, x) { return a + Number(x.qty); }, 0) * 1000) / 1000; }
// the first purchase: the total less what was added later
function _dealBaseQty(d) { return Math.max(0, Math.round(((Number(d && d.qty) || 0) - _dealAddsTotal(d)) * 1000) / 1000); }
// What a deal is short of for its scheduled loadings (and anything lifted past it). A supplier's
// purchases of one grade count together; the addition then goes on the newest of them.
function _dealShortfall(d) {
  if (!d || d.deletedAt || d.status === 'closed') return null;
  const key = _dealSupplierKey(d) + '|' + _dealGrade(d);
  const g = _dealSupplierGroups().find(function(x) { return _dealSupplierKey(x.deals[0]) + '|' + x.grade === key; });
  const avail = g ? g.available : _dealStats(d).available, target = g ? g.deals[g.deals.length - 1] : d;
  return avail < 0 ? { qty: Math.round(-avail * 1000) / 1000, deal: target } : null;
}
function _dealShortBtn(sf, label) {
  return ' <button class="btn btn-primary btn-sm deal-add-missing" onclick="dealAddQtyPrompt(\'' + escJs(sf.deal.id) + '\', ' + sf.qty + ')" title="Opens Add quantity with this figure filled in">' + esc(label || ('Add the missing ' + _mtStr(sf.qty) + ' MT to the deal')) + '</button>';
}
let _dqModal = null;
function dealAddQtyPrompt(id, suggest) {
  if (isTrader()) return;
  const d = _dealById(id), m = document.getElementById('dq-modal');
  if (!d || !m) return;
  if (d.status === 'closed') { showToast('That deal is closed — reopen it to add quantity.', 'warning'); return; }
  _dqModal = { id: id, returnFocus: document.activeElement };
  document.getElementById('dq-sub').textContent = _dealLabel(d);
  const q = document.getElementById('dq-qty');
  q.value = Number(suggest) > 0 ? Math.round(Number(suggest) * 1000) / 1000 : '';
  document.getElementById('dq-date').value = _localDateInputStr(new Date());
  document.getElementById('dq-note').value = '';
  dqPreview();
  m.style.display = 'flex';
  setTimeout(function() { try { q.focus(); q.select(); } catch (e) {} }, 30);
}
function dqPreview() {
  const el = document.getElementById('dq-preview'), d = _dqModal ? _dealById(_dqModal.id) : null;
  if (!el || !d) return;
  const st = _dealStats(d), q = parseFloat(document.getElementById('dq-qty').value);
  const ok = !isNaN(q) && q > 0, add = ok ? q : 0;
  el.innerHTML = 'Bought <b>' + esc(_mtStr(st.bought)) + '</b>' + (ok ? ' → <b>' + esc(_mtStr(st.bought + add)) + '</b>' : '') + ' MT · left to lift <b>' + esc(_mtStr(st.remaining)) + '</b>' + (ok ? ' → <b>' + esc(_mtStr(st.remaining + add)) + '</b>' : '') +
    ' MT · free to plan <b>' + esc(_mtStr(st.available)) + '</b>' + (ok ? ' → <b>' + esc(_mtStr(st.available + add)) + '</b>' : '') + ' MT';
}
function closeDqModal() {
  const was = _dqModal; _dqModal = null;
  const m = document.getElementById('dq-modal'); if (m) m.style.display = 'none';
  try { if (was && was.returnFocus && was.returnFocus.focus && document.contains(was.returnFocus)) was.returnFocus.focus(); } catch (e) {}
}
document.addEventListener('keydown', function(e) { if (_dqModal && e.key === 'Escape') { e.preventDefault(); closeDqModal(); } });
function dqConfirm() {
  if (!_dqModal || isTrader()) return;
  const d = _dealById(_dqModal.id);
  if (!d) { showToast('That deal was removed meanwhile — nothing was added.', 'warning', 6000); closeDqModal(); renderDeals(); return; }
  const q = Math.round(parseFloat(document.getElementById('dq-qty').value) * 1000) / 1000;
  if (isNaN(q) || q <= 0) { alert('Enter the additional quantity (MT), greater than 0.'); return; }
  const date = document.getElementById('dq-date').value || _localDateInputStr(new Date());
  const note = (document.getElementById('dq-note').value || '').trim();
  const adds = _dealAdds(d).slice();
  adds.push({ id: 'add_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), qty: q, date: date, note: note, at: Date.now() });
  d.adds = adds; d.qty = Math.round(((Number(d.qty) || 0) + q) * 1000) / 1000; _touchDeal(d);
  saveLoadingDeals();
  closeDqModal();
  renderDeals(); renderLoadingList(); _ldRefreshDealSelect();
  if (typeof _refreshInventoryIfShown === 'function') _refreshInventoryIfShown();
  showToast(_mtStr(q) + ' MT added to ' + _dealShort(d) + ' — bought is now ' + _mtStr(d.qty) + ' MT.', 'success');
}
function dealRemoveAdd(dealId, addId) {
  if (isTrader()) return;
  const d = _dealById(dealId); if (!d) return;
  const a = _dealAdds(d).find(function(x) { return x.id === addId; });
  if (!a) return;
  if (!confirm('Remove the additional ' + _mtStr(a.qty) + ' MT' + (a.date ? ' of ' + _dealDateStr(a.date) : '') + ' from this deal? Bought goes back to ' + _mtStr((Number(d.qty) || 0) - Number(a.qty)) + ' MT.')) return;
  d.adds = _dealAdds(d).filter(function(x) { return x.id !== addId; });
  d.qty = Math.max(0, Math.round(((Number(d.qty) || 0) - Number(a.qty)) * 1000) / 1000); _touchDeal(d);
  saveLoadingDeals(); renderDeals(); renderLoadingList(); _ldRefreshDealSelect();
  if (typeof _refreshInventoryIfShown === 'function') _refreshInventoryIfShown();
}
function saveLoadingDeals() { return saveLoadingRecords(); } // same local store + the shared workspace
function _refreshDealsIfShown() { if (_currentPage === 'deals') renderDeals(); }
function dealToggleForm(show) {
  const card = document.getElementById('deal-form-card');
  if (!card) return;
  const open = show !== undefined ? show : card.style.display === 'none';
  card.style.display = open ? '' : 'none';
  if (!open && document.activeElement && card.contains(document.activeElement)) { try { document.activeElement.blur(); } catch (e) {} }
  if (open) {
    if (!_dealEditingId) {
      const dt = document.getElementById('dl-date');
      if (dt && !dt.value) dt.value = _localDateInputStr(new Date());
      _dealMonthFollow();
      document.getElementById('deal-form-title').textContent = 'New Deal';
      document.getElementById('deal-submit-label').textContent = 'Add Deal';
    }
    try { document.getElementById('dl-supplier').focus(); } catch (e) {}
  }
}
// The deal done month follows the deal date until it is set by hand.
function _dealMonthFollow() {
  const dt = document.getElementById('dl-date'), mEl = document.getElementById('dl-month');
  if (dt && mEl && mEl.dataset.manual !== '1' && /^\d{4}-\d{2}/.test(dt.value || '')) mEl.value = dt.value.slice(0, 7);
}
function _readDealForm() {
  const supplier = (document.getElementById('dl-supplier')?.value || '').trim();
  const terminal = (document.getElementById('dl-terminal')?.value || '').trim();
  const grade = document.getElementById('dl-grade')?.value === 'LSMGO' ? 'LSMGO' : 'VLSFO';
  const qty = parseFloat(document.getElementById('dl-qty')?.value);
  const date = document.getElementById('dl-date')?.value || '';
  const ref = (document.getElementById('dl-ref')?.value || '').trim();
  const notes = (document.getElementById('dl-notes')?.value || '').trim();
  const month = (document.getElementById('dl-month')?.value || '').trim();
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) { alert('Enter the deal done month as YYYY-MM (e.g. 2026-12), or leave it empty to use the month of the deal date.'); return null; }
  if (!supplier) { alert('Enter the supplier.'); return null; }
  if (isNaN(qty) || qty <= 0) { alert('Enter the quantity bought (MT), greater than 0.'); return null; }
  return { supplier: supplier, terminal: terminal, grade: grade, qty: qty, date: date, ref: ref, notes: notes, month: month || (date ? date.slice(0, 7) : '') };
}
function _clearDealForm() {
  const mEl = document.getElementById('dl-month'); if (mEl) delete mEl.dataset.manual;
  ['dl-supplier', 'dl-terminal', 'dl-qty', 'dl-ref', 'dl-notes', 'dl-date', 'dl-month'].forEach(function(id) { const el = document.getElementById(id); if (el) el.value = ''; });
  const g = document.getElementById('dl-grade'); if (g) g.value = 'VLSFO';
}
function dealSubmit() {
  const data = _readDealForm();
  if (!data) return;
  const wasEdit = !!_dealEditingId;
  if (!Array.isArray(_loadingDeals)) _loadingDeals = [];
  if (_dealEditingId) {
    const d = _dealById(_dealEditingId);
    if (!d) { showToast('That deal was removed meanwhile — your changes were not saved.', 'warning', 6000); dealCancelEdit(); renderDeals(); return; }
    if (d) {
      const oldGrade = d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
      const linked = oldGrade !== data.grade ? _dealLoadings(d.id) : [];
      if (linked.length && !confirm(linked.length + ' ' + oldGrade + ' loading(s) lift from this deal. Change it to ' + data.grade + ' and unlink them?')) return;
      linked.forEach(function(r) { _loadingDropDeal(r, d.id); _touchLoading(r); });
      data.qty = Math.round((data.qty + _dealAddsTotal(d)) * 1000) / 1000; // the form holds the first purchase
      Object.assign(d, data); _touchDeal(d);
    }
  } else {
    _loadingDeals.push(Object.assign({ id: 'deal_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7), status: 'open', createdAt: Date.now(), updatedAt: Date.now() }, data));
  }
  saveLoadingDeals();
  dealCancelEdit();
  renderDeals();
  _ldRefreshDealSelect();
  showToast(wasEdit ? 'Deal updated.' : 'Deal added — loadings of this grade now lift from it.', 'success');
}
function dealEdit(id) {
  const d = _dealById(id);
  if (!d) return;
  _dealEditingId = id;
  _dealEditingSeen = d.updatedAt || null;
  document.getElementById('dl-supplier').value = d.supplier || '';
  document.getElementById('dl-terminal').value = d.terminal || '';
  document.getElementById('dl-grade').value = d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
  document.getElementById('dl-qty').value = (_dealAdds(d).length ? _dealBaseQty(d) : d.qty) || '';
  document.getElementById('dl-date').value = d.date || '';
  const mEl = document.getElementById('dl-month');
  if (mEl) { mEl.value = _dealMonth(d); if (d.month && d.date && String(d.date).slice(0, 7) !== d.month) mEl.dataset.manual = '1'; else delete mEl.dataset.manual; }
  document.getElementById('dl-ref').value = d.ref || '';
  document.getElementById('dl-notes').value = d.notes || '';
  document.getElementById('deal-form-title').textContent = 'Edit Deal';
  document.getElementById('deal-submit-label').textContent = 'Update Deal';
  dealToggleForm(true);
  const card = document.getElementById('deal-form-card');
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function dealCancelEdit() {
  _dealEditingId = null;
  _clearDealForm();
  dealToggleForm(false);
}
function dealClose(id) {
  const d = _dealById(id); if (!d) return;
  const st = _dealStats(d);
  if (st.committed > 0 && !confirm(_mtStr(st.committed) + ' MT of scheduled loadings still lift from this deal. Close it anyway?')) return;
  d.status = 'closed'; d.closedAt = Date.now(); _touchDeal(d);
  saveLoadingDeals(); renderDeals(); _ldRefreshDealSelect();
}
function dealReopen(id) {
  const d = _dealById(id); if (!d) return;
  d.status = 'open'; delete d.closedAt; _touchDeal(d);
  saveLoadingDeals(); renderDeals(); _ldRefreshDealSelect();
}
function dealDelete(id) {
  const d = _dealById(id); if (!d) return;
  const ls = _dealLoadings(id);
  if (!confirm('Remove the deal "' + (d.supplier || '') + '"?' + (ls.length ? '\n\n' + ls.length + ' loading(s) lift from it — they stay, unlinked from this deal.' : ''))) return;
  ls.forEach(function(r) { _loadingDropDeal(r, id); _touchLoading(r); });
  d.deletedAt = Date.now(); d.updatedAt = Date.now();
  saveLoadingDeals(); renderDeals(); renderLoadingList(); _ldRefreshDealSelect();
}
function dealLinkLoading(dealId, loadingId) {
  if (!loadingId) return;
  const rec = (_loadingRecords || []).find(function(r) { return r && r.id === loadingId; });
  const d = _dealById(dealId);
  if (!rec || !d) return;
  rec.dealId = dealId; delete rec.deal2; _touchLoading(rec);
  saveLoadingRecords(); renderDeals(); renderLoadingList();
}
// Unlinks a loading from the deal whose card the × is on (the other deal of a split takes all of it).
function dealUnlinkLoading(loadingId, dealId) {
  const rec = (_loadingRecords || []).find(function(r) { return r && r.id === loadingId; });
  if (!rec) return;
  if (dealId) _loadingDropDeal(rec, dealId); else { delete rec.dealId; delete rec.deal2; }
  _touchLoading(rec);
  saveLoadingRecords(); renderDeals(); renderLoadingList();
}
function _dealCardHtml(d, operator, inGroup) {
  const st = _dealStats(d);
  const grade = d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
  const gc = grade === 'LSMGO' ? 'var(--fuel-m)' : 'var(--fuel-v)', gbg = grade === 'LSMGO' ? 'var(--fuel-m-lt)' : 'var(--fuel-v-lt)';
  const closed = d.status === 'closed';
  const pct = function(x) { return st.bought > 0 ? Math.max(0, Math.min(100, x / st.bought * 100)) : 0; };
  const liftedPct = pct(st.lifted), commPct = Math.min(100 - liftedPct, pct(st.committed));
  let warn = '';
  if (st.remaining <= 0 && inGroup) warn = '<div class="deal-warn">This purchase is fully lifted' + (st.remaining < 0 ? ' — ' + esc(_mtStr(-st.remaining)) + ' MT more than its ' + esc(_mtStr(st.bought)) + ' MT, counted against the other purchase in the total above' : '') + '.</div>';
  else if (st.remaining <= 0) warn = '<div class="deal-warn bad">Exhausted — the whole deal has been lifted' + (st.remaining < 0 ? ' (' + _mtStr(-st.remaining) + ' MT over the quantity bought)' : '') + '.</div>';
  else if (st.available < 0) warn = '<div class="deal-warn">Scheduled loadings exceed what is left by <b>' + esc(_mtStr(-st.available)) + ' MT</b> — a loading will come up short, or a new deal is needed.</div>';
  // one tap to top the deal up by what is missing (a purchase inside a combined card: offered on that card)
  const sf = operator && !closed && !inGroup ? _dealShortfall(d) : null;
  if (sf && warn) warn = warn.replace(/<\/div>$/, _dealShortBtn(sf) + '</div>');
  const adds = _dealAdds(d), addsTot = _dealAddsTotal(d);
  const addsHtml = adds.length ? '<div class="deal-adds"><span class="deal-adds-l">Additional quantities</span>' + adds.map(function(a) {
    return '<span class="deal-add" data-add-id="' + esc(a.id) + '"><b>+' + esc(_mtStr(a.qty)) + ' MT</b>' + (a.date ? ' · ' + esc(_dealDateStr(a.date)) : '') + (a.note ? ' · ' + esc(a.note) : '') +
      (operator && !closed ? '<button class="deal-add-x" onclick="dealRemoveAdd(\'' + escJs(d.id) + '\', \'' + escJs(a.id) + '\')" title="Remove this additional quantity" aria-label="Remove this additional quantity">×</button>' : '') + '</span>';
  }).join('') + '</div>' : '';
  const ldMap = _bargeColorMap();
  const lr = _dealLiftingRows(d);
  const liftById = {}; lr.lifted.forEach(function(x) { liftById[x.rec.id] = x; });
  // Liftings in BL-date order (with what is left after each), then the scheduled ones.
  const rows = lr.lifted.map(function(x) { return x.rec; }).concat(lr.scheduled).map(function(r) {
    const lx = liftById[r.id];
    const when = r.completed ? fmt24(new Date(r.completedAt || r.endAt)) : fmt24(new Date(r.startAt));
    const act = operator ? '<td class="deal-act">' +
      (r.completed ? '<button class="btn btn-secondary btn-sm" onclick="editLoadingBl(\'' + escJs(r.id) + '\')" title="BL date and quantity">BL</button> ' : '<button class="btn btn-primary btn-sm" onclick="completeLoadingPrompt(\'' + escJs(r.id) + '\')" title="Mark Completed — asks for the BL quantity">Done</button> ') +
      '<button class="btn btn-secondary btn-sm" onclick="dealUnlinkLoading(\'' + escJs(r.id) + '\', \'' + escJs(d.id) + '\')" title="Unlink from this deal">×</button></td>' : '';
    const note = _dealSplitNote(r, d.id), splitTag = note ? ' <span class="ld-chip deal-split" title="' + esc(note) + '">SPLIT</span>' : '';
    return '<tr class="' + (r.completed ? 'done' : '') + '"><td>' + (lx ? esc(_dealDateStr(lx.blDate)) + (lx.blDateEntered ? '' : ' <span title="No BL date entered — the day it was marked Completed" style="color:var(--amber)">*</span>') : esc(when)) + '</td><td>' + _bargePill(_resolveRecordBargeName(r), ldMap) + _ld3pTag(r) + '</td><td>' + esc(r.terminal || '—') + '</td>' +
      '<td class="n">' + esc(_mtStr(_loadingDealPart(r, d.id, true))) + '</td><td class="n">' + (r.completed ? '<b>' + esc(_mtStr(_loadingDealPart(r, d.id))) + '</b>' + (r.blQty == null ? ' <span title="No BL figure entered — the planned quantity is used" style="color:var(--amber)">*</span>' : '') : '—') + '</td>' +
      '<td class="n">' + (lx ? esc(_mtStr(lx.leftAfter)) : '—') + '</td>' +
      '<td>' + (r.completed ? '<span class="ld-chip" style="background:var(--green-lt);color:var(--green)">LIFTED</span>' : '<span class="ld-chip" style="background:var(--amber-lt);color:var(--amber)">SCHEDULED</span>') + splitTag + '</td>' + act + '</tr>';
  });
  const linked = {}; (_loadingRecords || []).forEach(function(r) { if (r && r.dealId) linked[r.id] = 1; });
  const linkable = operator && !closed ? (_loadingRecords || []).filter(function(r) { return r && !r.deletedAt && r.kind !== 'transfer' && (!r.dealId || !_dealById(r.dealId)) && (r.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO') === grade; })
    .sort(function(a, b) { return new Date(b.startAt) - new Date(a.startAt); }) : [];
  const linkSel = linkable.length ? '<select onchange="dealLinkLoading(\'' + escJs(d.id) + '\', this.value)" aria-label="Link a loading to this deal"><option value="">Link a loading of ' + esc(grade) + '…</option>' +
    linkable.map(function(r) { return '<option value="' + esc(r.id) + '">' + esc(fmt24(new Date(r.startAt)) + ' · ' + (_ldBargeLabel(r) || '') + ' · ' + (r.terminal || '') + ' · ' + _mtStr(r.completed && r.blQty != null ? r.blQty : r.qty) + ' MT' + (r.completed ? ' (lifted)' : '')) + '</option>'; }).join('') + '</select>' : '';
  const actions = operator ? (closed
    ? '<button class="btn btn-secondary btn-sm" onclick="dealReopen(\'' + escJs(d.id) + '\')">Reopen</button>'
    : '<button class="btn btn-secondary btn-sm deal-add-btn" onclick="dealAddQtyPrompt(\'' + escJs(d.id) + '\')" title="Bought more on this deal? Add the extra quantity — as often as needed">+ Add quantity</button><button class="btn btn-secondary btn-sm" onclick="dealEdit(\'' + escJs(d.id) + '\')">Edit</button><button class="btn btn-secondary btn-sm" onclick="dealClose(\'' + escJs(d.id) + '\')" title="No more loadings lift from it; the history stays">Close deal</button>') +
    '<button class="btn btn-secondary btn-sm" onclick="dealDelete(\'' + escJs(d.id) + '\')" title="Remove">Remove</button>' : '';
  // inside a supplier's combined card a purchase is named by the bulk quantity bought
  return '<div class="card deal-card' + (closed ? ' deal-closed' : '') + (inGroup ? ' deal-sub' : '') + '" data-deal-id="' + esc(d.id) + '">' +
    '<div class="deal-head"><span class="deal-name">' + (inGroup ? '<span class="deal-sub-l">Bulk purchase</span>' + esc(_mtStr(st.bought)) + ' MT' : esc(d.supplier || 'Deal')) + '</span>' +
      (inGroup ? '' : '<span class="deal-pill" style="background:' + gbg + ';color:' + gc + '">' + esc(grade) + '</span>') +
      (_dealMonth(d) ? '<span class="deal-pill deal-month" title="Deal done month">' + esc(_dealMonthStr(_dealMonth(d)).toUpperCase()) + '</span>' : '') +
      (closed ? '<span class="deal-pill" style="background:var(--surface2);color:var(--sub)">CLOSED</span>' : '') +
      '<span class="deal-meta">' + esc([d.ref ? 'Ref ' + d.ref : '', d.date ? _dealDateStr(d.date) : '', d.terminal ? 'Lifted at ' + d.terminal : ''].filter(Boolean).join(' · ')) + '</span>' +
      (d.notes ? '<span class="deal-meta">— ' + esc(d.notes) + '</span>' : '') + '</div>' +
    warn +
    '<div class="deal-nums">' +
      '<div class="deal-num"><div class="deal-num-l">Bought</div><div class="deal-num-v">' + esc(_mtStr(st.bought)) + '</div><div class="deal-num-d">MT' + (adds.length ? ' · ' + esc(_mtStr(_dealBaseQty(d))) + ' + ' + esc(_mtStr(addsTot)) + ' added' : '') + '</div></div>' +
      '<div class="deal-num"><div class="deal-num-l">Lifted</div><div class="deal-num-v">' + esc(_mtStr(st.lifted)) + '</div><div class="deal-num-d">' + st.liftings + ' loading' + (st.liftings === 1 ? '' : 's') + ' · per BL</div></div>' +
      '<div class="deal-num"><div class="deal-num-l">Left to lift</div><div class="deal-num-v ' + (st.remaining <= 0 ? 'bad' : 'good') + '">' + esc(_mtStr(st.remaining)) + '</div><div class="deal-num-d">bought − lifted</div></div>' +
      '<div class="deal-num"><div class="deal-num-l">Scheduled</div><div class="deal-num-v' + (st.committed ? ' warn' : '') + '">' + esc(_mtStr(st.committed)) + '</div><div class="deal-num-d">loadings not yet completed</div></div>' +
      '<div class="deal-num"><div class="deal-num-l">Free to plan</div><div class="deal-num-v ' + (st.available < 0 ? 'bad' : '') + '">' + esc(_mtStr(st.available)) + '</div><div class="deal-num-d">left − scheduled</div></div>' +
    '</div>' +
    '<div class="deal-bar" title="' + esc(Math.round(liftedPct) + '% lifted, ' + Math.round(commPct) + '% scheduled') + '"><i class="lifted' + (grade === 'LSMGO' ? ' m' : '') + '" style="width:' + liftedPct.toFixed(1) + '%"></i><i class="committed" style="width:' + commPct.toFixed(1) + '%"></i></div>' +
    addsHtml +
    (rows.length ? '<div class="deal-tbl-wrap"><table class="deal-tbl"><thead><tr><th>BL date / planned</th><th>Barge</th><th>Terminal</th><th class="n">Planned MT</th><th class="n">BL qty MT</th><th class="n">Left after MT</th><th>Status</th>' + (operator ? '<th class="deal-act"></th>' : '') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>'
      : '<div class="deal-meta">No loading lifts from this deal yet — schedule one on the Loading page (it links automatically) or link an existing one below.</div>') +
    '<div class="deal-foot">' + linkSel + '<span style="flex:1"></span>' +
      '<button class="btn btn-secondary btn-sm deal-xls" onclick="dealExportLiftingExcel(\'' + escJs(d.id) + '\', this)" title="Lifting report: BL date, BL quantity and what is left after each lifting">⬇ Excel</button>' +
      '<button class="btn btn-secondary btn-sm deal-pdf" onclick="dealExportLiftingPdf(\'' + escJs(d.id) + '\', this)" title="Lifting report as PDF">⬇ PDF</button>' +
      actions + '</div>' +
  '</div>';
}
/* ── Lifting report (Excel / PDF): the deal, each lifting with its BL date,
   BL quantity and what was left after it, then the loadings still scheduled. ── */
function _dealReportData(id) {
  const d = _dealById(id, true);
  if (!d) return null;
  const lr = _dealLiftingRows(d), st = lr.st;
  const grade = d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO';
  const head = [
    ['Supplier', d.supplier || ''], ['Reference', d.ref || '—'], ['Grade', grade], ['Terminal', d.terminal || '—'],
    ['Deal date', d.date ? _dealDateStr(d.date) : '—'], ['Deal done month', _dealMonthStr(_dealMonth(d), true) || '—'], ['Status', d.status === 'closed' ? 'Closed' : 'Open'],
  ];
  if (_dealAdds(d).length) head.push(['Additional quantities', _mtStr(_dealBaseQty(d)) + ' MT bought first; ' + _dealAdds(d).map(function(a) { return '+' + _mtStr(a.qty) + ' MT' + (a.date ? ' on ' + _dealDateStr(a.date) : ''); }).join(', ')]);
  const sums = [['Bought', st.bought], ['Lifted', st.lifted], ['Left to lift', st.remaining], ['Scheduled', st.committed], ['Free to plan', st.available]];
  // a loading split over two deals shows its share of this deal, and says where the rest came from
  const lifted = lr.lifted.map(function(x, i) {
    const r = x.rec;
    return { n: i + 1, blDate: _dealDateStr(x.blDate) + (x.blDateEntered ? '' : ' *'), barge: _ldBargeLabel(r) || '', terminal: r.terminal || '',
      planned: x.planned, bl: x.qty, blMark: x.blEntered ? '' : ' *', left: x.leftAfter, remark: x.split };
  });
  const scheduled = lr.scheduled.map(function(r) {
    return { when: fmt24(new Date(r.startAt)), barge: _ldBargeLabel(r) || '', terminal: r.terminal || '', planned: _loadingDealPart(r, d.id), remark: _dealSplitNote(r, d.id) };
  });
  const anyStar = lr.lifted.some(function(x) { return !x.blDateEntered || !x.blEntered; });
  const anySplit = lifted.concat(scheduled).some(function(x) { return !!x.remark; });
  const safe = String((d.supplier || 'Deal') + (d.ref ? ' ' + d.ref : '') + (d.date ? ' ' + d.date : '')).replace(/[^\w.\- ]+/g, '_').trim();
  return { d: d, st: st, grade: grade, head: head, sums: sums, lifted: lifted, scheduled: scheduled, anyStar: anyStar, anySplit: anySplit, file: 'FLOW_Lifting_Report_' + safe.replace(/\s+/g, '_'), generated: fmt24(new Date()) };
}
async function _dealExportBusy(btn, fn) {
  const label = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = 'Preparing…'; }
  await new Promise(function(r) { setTimeout(r, 0); });
  try { await fn(); }
  catch (err) { alert('Could not create the lifting report: ' + ((err && err.message) || err)); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
}
async function dealExportLiftingExcel(id, btn) {
  const R = _dealReportData(id);
  if (!R) { showToast('That deal is no longer in the list.', 'warning'); return; }
  await _dealExportBusy(btn, async function() {
    const ExcelJS = await _loadExcelJS();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Lifting report');
    ws.columns = [{ width: 6 }, { width: 16 }, { width: 14 }, { width: 24 }, { width: 14 }, { width: 14 }, { width: 16 }].concat(R.anySplit ? [{ width: 44 }] : []);
    const k = _repXlKit(ws, R.anySplit ? 8 : 7), gc = _repGradeColor(R.grade);
    k.band('Lifting report — ' + (R.d.supplier || 'Deal') + ' · ' + R.grade, 'Generated ' + R.generated);
    // the deal (left) and its figures (right), side by side
    const sumLook = { 'Bought': [_REP.azure, _REP.azureLt], 'Lifted': [_REP.green, _REP.greenLt], 'Left to lift': [gc, R.grade === 'LSMGO' ? _REP.fuelMLt : _REP.fuelVLt], 'Scheduled': [_REP.amber, _REP.amberLt], 'Free to plan': [_REP.purple, _REP.purpleLt] };
    const top = k.r;
    R.head.forEach(function(h, i) {
      const r = top + i, a = ws.getCell('A' + r), c = ws.getCell('C' + r);
      ws.mergeCells('A' + r + ':B' + r); ws.mergeCells('C' + r + ':D' + r);
      a.value = h[0]; a.font = { bold: true, color: { argb: _repArgb(_REP.sub) } }; a.fill = k.fill(_REP.zebra); a.border = k.border;
      c.value = h[1]; c.border = k.border; c.font = h[0] === 'Grade' ? { bold: true, color: { argb: _repArgb(gc) } } : { color: { argb: _repArgb(_REP.ink) } };
    });
    R.sums.forEach(function(sm, i) {
      const r = top + i, look = sumLook[sm[0]], a = ws.getCell('E' + r), c = ws.getCell('G' + r);
      ws.mergeCells('E' + r + ':F' + r);
      a.value = sm[0] + ' (MT)'; a.font = { bold: true, color: { argb: _repArgb(look[0]) } }; a.fill = k.fill(look[1]); a.border = k.border;
      c.value = Math.round(sm[1] * 1000) / 1000; c.numFmt = _xlMt(c.value); c.border = k.border; c.fill = k.fill(look[1]);
      c.font = { bold: true, color: { argb: _repArgb(sm[1] < 0 ? _REP.red : _REP.ink) } };
    });
    k.r = top + Math.max(R.head.length, R.sums.length) + 1;
    const extra = function(x) { return R.anySplit ? [x.remark || ''] : []; };
    k.caption('Liftings', _REP.green, _REP.greenLt);
    k.header(['#', 'BL date', 'Barge', 'Terminal', 'Planned (MT)', 'BL qty (MT)', 'Left after (MT)'].concat(R.anySplit ? ['Remarks'] : []), _REP.green);
    if (!R.lifted.length) k.empty('No lifting yet.');
    R.lifted.forEach(function(x) {
      const row = k.line([x.n, x.blDate, x.barge, x.terminal, x.planned, x.bl, x.left].concat(extra(x)), 4);
      if (x.blMark) { const c = row.getCell(6); c.numFmt = _xlMt(c.value) + '" *"'; c.font = { color: { argb: _repArgb(_REP.amber) } }; }
      row.getCell(7).font = { bold: true, color: { argb: _repArgb(x.left < 0 ? _REP.red : _REP.ink) } };
    });
    if (R.lifted.length) k.line(['', '', '', 'Total lifted', '', Math.round(R.lifted.reduce(function(a, x) { return a + x.bl; }, 0) * 1000) / 1000, R.lifted[R.lifted.length - 1].left].concat(R.anySplit ? [''] : []), 4, { bold: true, bg: _REP.greenLt });
    k.gap();
    k.caption('Scheduled loadings', _REP.amber, _REP.amberLt);
    k.header(['#', 'Planned start', 'Barge', 'Terminal', 'Planned (MT)', '', ''].concat(R.anySplit ? ['Remarks'] : []), _REP.amber);
    if (!R.scheduled.length) k.empty('None.');
    R.scheduled.forEach(function(x, i) { k.line([i + 1, x.when, x.barge, x.terminal, x.planned, '', ''].concat(extra(x)), 4); });
    if (R.anyStar) k.star();
    const buf = await wb.xlsx.writeBuffer();
    await _flowSaveOrShareBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), R.file + '.xlsx');
  });
}
async function dealExportLiftingPdf(id, btn) {
  const R = _dealReportData(id);
  if (!R) { showToast('That deal is no longer in the list.', 'warning'); return; }
  await _dealExportBusy(btn, async function() {
    const jsPDF = await _loadJsPDF();
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const k = _repPdfKit(pdf), tw = k.tw, fmt = function(n) { return _mtStr(n); };
    const gc = _repGradeColor(R.grade), glt = R.grade === 'LSMGO' ? _REP.fuelMLt : _REP.fuelVLt, st = R.st;
    k.band('Lifting report — ' + (R.d.supplier || 'Deal') + ' · ' + R.grade, 'Generated ' + R.generated);
    k.tiles([
      { l: 'Bought MT', v: fmt(st.bought), c: _REP.azure, lt: _REP.azureLt },
      { l: 'Lifted MT', v: fmt(st.lifted), c: _REP.green, lt: _REP.greenLt },
      { l: 'Left to lift MT', v: fmt(st.remaining), c: st.remaining < 0 ? _REP.red : gc, lt: st.remaining < 0 ? _REP.redLt : glt },
      { l: 'Scheduled MT', v: fmt(st.committed), c: _REP.amber, lt: _REP.amberLt },
      { l: 'Free to plan MT', v: fmt(st.available), c: st.available < 0 ? _REP.red : _REP.purple, lt: st.available < 0 ? _REP.redLt : _REP.purpleLt },
    ]);
    if (st.bought > 0) k.bar([{ l: 'Lifted', f: Math.max(0, st.lifted) / st.bought, c: _REP.green }, { l: 'Scheduled', f: Math.max(0, st.committed) / st.bought, c: _REP.amber }]);
    k.details(R.head.map(function(h) { return h[0] === 'Grade' ? [h[0], h[1], gc] : h; }));
    const rem = R.anySplit ? 0.24 : 0, sc = 1 - rem; // room for Remarks when a loading is split over two deals
    k.table('Liftings', _REP.green, _REP.greenLt,
      [{ t: '#', w: tw * 0.06 * sc }, { t: 'BL date', w: tw * 0.16 * sc }, { t: 'Barge', w: tw * 0.13 * sc }, { t: 'Terminal', w: tw * 0.23 * sc }, { t: 'Planned MT', w: tw * 0.13 * sc, r: 1 }, { t: 'BL qty MT', w: tw * 0.14 * sc, r: 1 }, { t: 'Left after MT', w: tw * 0.15 * sc, r: 1, b: 1 }].concat(rem ? [{ t: 'Remarks', w: tw * rem }] : []),
      R.lifted.map(function(x) { return [x.n, x.blDate, x.barge, x.terminal, fmt(x.planned), fmt(x.bl) + x.blMark, fmt(x.left)].concat(rem ? [x.remark || ''] : []); }),
      'No lifting yet.',
      R.lifted.length ? ['', '', '', 'Total lifted', '', fmt(R.lifted.reduce(function(a, x) { return a + x.bl; }, 0)), fmt(R.lifted[R.lifted.length - 1].left)].concat(rem ? [''] : []) : null);
    k.table('Scheduled loadings', _REP.amber, _REP.amberLt,
      [{ t: '#', w: tw * 0.06 * sc }, { t: 'Planned start', w: tw * 0.24 * sc }, { t: 'Barge', w: tw * 0.15 * sc }, { t: 'Terminal', w: tw * 0.35 * sc }, { t: 'Planned MT', w: tw * 0.2 * sc, r: 1 }].concat(rem ? [{ t: 'Remarks', w: tw * rem }] : []),
      R.scheduled.map(function(x, i) { return [i + 1, x.when, x.barge, x.terminal, fmt(x.planned)].concat(rem ? [x.remark || ''] : []); }), 'None.');
    if (R.anyStar) k.star();
    k.footer('FLOW · Lifting report · ' + (R.d.supplier || 'Deal') + (R.d.ref ? ' · ' + R.d.ref : ''));
    await _flowSaveOrShareBlob(pdf.output('blob'), R.file + '.pdf');
  });
}

/* ── Supplier totals: every open deal of a supplier and grade added up — what is
   still to lift from that supplier, however many deals it is spread over. ── */
function _dealSupplierGroups() {
  const map = {}, r3 = function(x) { return Math.round(x * 1000) / 1000; };
  _dealsOpen(null).forEach(function(d) {
    const grade = _dealGrade(d), key = _dealSupplierKey(d) + '|' + grade, st = _dealStats(d);
    const g = map[key] || (map[key] = { supplier: String(d.supplier || 'Deal').replace(/\s+/g, ' ').trim(), grade: grade, deals: [], months: [], bought: 0, lifted: 0, remaining: 0, committed: 0, available: 0 });
    g.deals.push(d); const m = _dealMonth(d); if (m && g.months.indexOf(m) < 0) g.months.push(m);
    g.bought += st.bought; g.lifted += st.lifted; g.remaining += st.remaining; g.committed += st.committed; g.available += st.available;
  });
  return Object.values(map).map(function(g) {
    ['bought', 'lifted', 'remaining', 'committed', 'available'].forEach(function(k) { g[k] = r3(g[k]) || 0; });
    g.months.sort();
    return g;
  }).sort(function(a, b) { return a.supplier.localeCompare(b.supplier) || a.grade.localeCompare(b.grade); });
}
// What is left to lift on the open deals, per grade — a supplier's purchases of a grade counted
// together, so a purchase lifted past its quantity takes the excess off that supplier's other one.
function _dealsLeftNet() {
  const out = { VLSFO: 0, LSMGO: 0 };
  _dealSupplierGroups().forEach(function(g) { out[g.grade] += Math.max(0, g.remaining); });
  out.VLSFO = Math.round(out.VLSFO * 1000) / 1000; out.LSMGO = Math.round(out.LSMGO * 1000) / 1000;
  return out;
}
function _dealSupplierHtml() {
  const gs = _dealSupplierGroups();
  if (!gs.length) return '';
  const n = function(x, cls) { return '<td class="n ' + (cls || '') + '">' + esc(_mtStr(x)) + '</td>'; };
  return '<div class="card deal-sup" id="deal-sup"><div class="deal-sup-title">Supplier totals <span>all open deals of a supplier added up</span></div>' +
    '<div class="deal-tbl-wrap"><table class="deal-tbl deal-sup-tbl"><thead><tr><th>Supplier</th><th>Grade</th><th>Deals</th><th>Deal done month</th><th class="n">Bought MT</th><th class="n">Lifted MT</th><th class="n">Left to lift MT</th><th class="n">Scheduled MT</th><th class="n">Free to plan MT</th></tr></thead><tbody>' +
    gs.map(function(g) {
      const gc = g.grade === 'LSMGO' ? 'var(--fuel-m)' : 'var(--fuel-v)', gbg = g.grade === 'LSMGO' ? 'var(--fuel-m-lt)' : 'var(--fuel-v-lt)';
      return '<tr data-sup="' + esc(_dealSupplierKey(g.deals[0]) + '|' + g.grade) + '"><td><b>' + esc(g.supplier) + '</b></td>' +
        '<td><span class="deal-pill" style="background:' + gbg + ';color:' + gc + '">' + g.grade + '</span></td>' +
        '<td>' + g.deals.length + '</td><td>' + (g.months.length ? esc(g.months.map(function(m) { return _dealMonthStr(m); }).join(', ')) : '—') + '</td>' +
        n(g.bought) + n(g.lifted) + n(g.remaining, 'deal-sup-left' + (g.remaining <= 0 ? ' bad' : '')) + n(g.committed, g.committed ? 'warn' : '') + n(g.available, g.available < 0 ? 'bad' : '') + '</tr>';
    }).join('') + '</tbody></table></div></div>';
}

/* A supplier with more than one open purchase of a grade is shown as ONE deal: the quantities of
   its purchases added up on top (bought, lifted, left to lift, scheduled, free to plan), and each
   purchase inside it under the bulk quantity bought, with its own liftings and buttons. */
function _dealGroupHtml(g, operator) {
  const gc = g.grade === 'LSMGO' ? 'var(--fuel-m)' : 'var(--fuel-v)', gbg = g.grade === 'LSMGO' ? 'var(--fuel-m-lt)' : 'var(--fuel-v-lt)';
  const pct = function(x) { return g.bought > 0 ? Math.max(0, Math.min(100, x / g.bought * 100)) : 0; };
  const liftedPct = pct(g.lifted), commPct = Math.min(100 - liftedPct, pct(g.committed));
  const liftings = g.deals.reduce(function(a, d) { return a + _dealStats(d).liftings; }, 0);
  let warn = '';
  if (g.remaining <= 0) warn = '<div class="deal-warn bad">Exhausted — everything bought from ' + esc(g.supplier) + ' has been lifted' + (g.remaining < 0 ? ' (' + esc(_mtStr(-g.remaining)) + ' MT over)' : '') + '.</div>';
  else if (g.available < 0) warn = '<div class="deal-warn">Scheduled loadings exceed what is left by <b>' + esc(_mtStr(-g.available)) + ' MT</b> — a loading will come up short, or a new deal is needed.</div>';
  const sf = operator ? _dealShortfall(g.deals[0]) : null;
  if (sf && warn) warn = warn.replace(/<\/div>$/, _dealShortBtn(sf) + '</div>');
  const parts = g.deals.map(function(d) { const st = _dealStats(d), m = _dealMonth(d); return '<b>' + esc(_mtStr(st.bought)) + ' MT</b>' + (m ? ' (' + esc(_dealMonthStr(m)) + ')' : '') + ' — ' + esc(_mtStr(st.remaining)) + ' left'; });
  return '<div class="card deal-group" data-deal-group="' + esc(_dealSupplierKey(g.deals[0]) + '|' + g.grade) + '" style="--g:' + gc + '">' +
    '<div class="deal-head"><span class="deal-name">' + esc(g.supplier) + '</span>' +
      '<span class="deal-pill" style="background:' + gbg + ';color:' + gc + '">' + g.grade + '</span>' +
      '<span class="deal-pill deal-group-n">' + g.deals.length + ' PURCHASES · ONE DEAL</span>' +
      '<span class="deal-meta deal-group-parts">' + parts.join(' &nbsp;+&nbsp; ') + '</span></div>' +
    warn +
    '<div class="deal-nums">' +
      '<div class="deal-num"><div class="deal-num-l">Bought</div><div class="deal-num-v">' + esc(_mtStr(g.bought)) + '</div><div class="deal-num-d">MT · ' + g.deals.map(function(d) { return esc(_mtStr(Number(d.qty) || 0)); }).join(' + ') + '</div></div>' +
      '<div class="deal-num"><div class="deal-num-l">Lifted</div><div class="deal-num-v">' + esc(_mtStr(g.lifted)) + '</div><div class="deal-num-d">' + liftings + ' loading' + (liftings === 1 ? '' : 's') + ' · per BL</div></div>' +
      '<div class="deal-num deal-group-left"><div class="deal-num-l">Left to lift — combined</div><div class="deal-num-v ' + (g.remaining <= 0 ? 'bad' : 'good') + '" data-group-left>' + esc(_mtStr(g.remaining)) + '</div><div class="deal-num-d">' + g.deals.map(function(d) { return esc(_mtStr(_dealStats(d).remaining)); }).join(' + ') + '</div></div>' +
      '<div class="deal-num"><div class="deal-num-l">Scheduled</div><div class="deal-num-v' + (g.committed ? ' warn' : '') + '">' + esc(_mtStr(g.committed)) + '</div><div class="deal-num-d">loadings not yet completed</div></div>' +
      '<div class="deal-num"><div class="deal-num-l">Free to plan</div><div class="deal-num-v ' + (g.available < 0 ? 'bad' : '') + '">' + esc(_mtStr(g.available)) + '</div><div class="deal-num-d">left − scheduled</div></div>' +
    '</div>' +
    '<div class="deal-bar" title="' + esc(Math.round(liftedPct) + '% lifted, ' + Math.round(commPct) + '% scheduled') + '"><i class="lifted' + (g.grade === 'LSMGO' ? ' m' : '') + '" style="width:' + liftedPct.toFixed(1) + '%"></i><i class="committed" style="width:' + commPct.toFixed(1) + '%"></i></div>' +
    g.deals.map(function(d) { return _dealCardHtml(d, operator, true); }).join('') +
  '</div>';
}
function renderDeals() {
  const host = document.getElementById('deal-list');
  if (!host) return;
  const operator = !isTrader();
  const all = (_loadingDeals || []).filter(function(d) { return d && !d.deletedAt; });
  const open = _dealsOpen(null), closed = all.filter(function(d) { return d.status === 'closed'; }).sort(function(a, b) { return (b.closedAt || 0) - (a.closedAt || 0); });
  const net = _dealsLeftNet(), remV = net.VLSFO, remM = net.LSMGO;
  let comm = 0;
  open.forEach(function(d) { comm += _dealStats(d).committed; });
  const setTxt = function(id, v) { const e = document.getElementById(id); if (e) e.textContent = v; };
  setTxt('deal-kpi-open', String(open.length)); setTxt('deal-kpi-v', _mtStr(remV)); setTxt('deal-kpi-m', _mtStr(remM)); setTxt('deal-kpi-committed', _mtStr(comm));
  const nb = document.getElementById('deal-new-btn'); if (nb) nb.style.display = operator ? '' : 'none';
  if (!all.length) {
    host.innerHTML = '<div class="deal-empty">No deals yet. Add the bulk quantity you bought — every loading of that grade is then deducted from it, by the quantity on its BL once completed.</div>';
    return;
  }
  // open deals in their order; a supplier's purchases of one grade come together, as one card, at the place of the oldest
  const groups = _dealSupplierGroups(), gOf = {}, done = {};
  groups.forEach(function(g) { if (g.deals.length > 1) g.deals.forEach(function(d) { gOf[d.id] = g; }); });
  const openHtml = open.map(function(d) {
    const g = gOf[d.id];
    if (!g) return _dealCardHtml(d, operator);
    const k = _dealSupplierKey(d) + '|' + g.grade;
    if (done[k]) return ''; done[k] = 1;
    return _dealGroupHtml(g, operator);
  }).join('');
  host.innerHTML = _dealSupplierHtml() + (open.length ? openHtml : '<div class="deal-empty">No open deal — new loadings are not deducted from a bulk purchase.</div>') +
    (closed.length ? '<div class="deal-sec">Closed deals</div>' + closed.map(function(d) { return _dealCardHtml(d, operator); }).join('') : '');
  _ldRepRefresh();
}

function renderLoadingList() {
  const el = document.getElementById('loading-list');
  if (!el) return;

  // Active loadings first (chronological), completed ones after — so the
  // list stays focused on what's still happening, while completed records
  // remain visible (not deleted) further down for reference.
  const sorted = (_loadingRecords || []).filter(function(r) { return !r.deletedAt; }).sort(function(a, b) {
    if (!!a.completed !== !!b.completed) return a.completed ? 1 : -1;
    return new Date(a.startAt) - new Date(b.startAt);
  });

  if (!sorted.length) {
    el.innerHTML = '<div style="font-size:12px;color:var(--muted);padding:16px;background:var(--surface);box-shadow:var(--sh-in-xs);border-radius:var(--radius);text-align:center">No loadings scheduled yet — add one above.</div>';
  } else {
    const ldMap = _bargeColorMap();
    el.innerHTML = sorted.map(function(r) {
      const start = new Date(r.startAt), end = new Date(r.endAt);
      const gradeColor = r.grade === 'LSMGO' ? 'var(--fuel-m)' : 'var(--fuel-v)';
      const gradeColorBg = r.grade === 'LSMGO' ? 'var(--fuel-m-lt)' : 'var(--fuel-v-lt)';
      const fmtD = function(d) { return d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}) + ' ' + d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false}); };
      const preTag = r.preOpsHours ? ('Pre ' + _formatDurationHours(r.preOpsHours)) : '';
      const postTag = r.postOpsHours ? ('Post ' + _formatDurationHours(r.postOpsHours)) : '';
      const xfer = _isTransfer(r);
      const durLine = r.endOverridden
        ? 'Manual end date'
        : xfer ? ['Pump ' + _formatDurationHours(r.pumpHours), r.hoseHours ? 'Hose ' + _formatDurationHours(r.hoseHours) : '', (r.startWin && _etaFrame(r.startWin) ? 'Start frame ' + _formatDurationHours(_etaFrameHrs(r.startWin)) + ' — latest end' : '')].filter(Boolean).join(' · ')
        : ['Pump ' + _formatDurationHours(r.pumpHours), preTag, postTag, (r.startWin && _etaFrame(r.startWin) ? 'Start frame ' + _formatDurationHours(_etaFrameHrs(r.startWin)) + ' — latest end' : '')].filter(Boolean).join(' · ');
      // Time-frame start: "16 Oct 2026 AM (06:00–12:00)".
      const startTxt = (r.startWin && _etaFrame(r.startWin)) ? _fmtEtaWin(start, r.startWin) : fmtD(start);
      const doneStyle = r.completed ? 'opacity:.55' : '';
      const actionBtns = r.completed
        ? (xfer ? '' : '<button class="btn btn-secondary btn-sm" onclick="editLoadingBl(\'' + escJs(r.id) + '\')" title="Quantity loaded per BL">BL</button>')
          + '<button class="btn btn-secondary btn-sm" onclick="undoLoadingRecordDone(\'' + escJs(r.id) + '\')" title="Undo — put back on the calendar">'
            + '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>'
          + '</button>'
          // no Remove on a completed loading: it is a lifting counted on its deal (Undo Done first)
        : '<button class="btn btn-primary btn-sm" onclick="completeLoadingPrompt(\'' + escJs(r.id) + '\')" title="' + (xfer ? 'Mark the transfer as done — removes it from the calendar and timeline; update both barges\' ROB on Barge Fleet' : 'Mark as done — asks for the quantity loaded per BL; removes it from the calendar and timeline') + '">'
            + '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Done'
          + '</button>'
          + '<button class="btn btn-secondary btn-sm" onclick="editLoadingRecord(\'' + escJs(r.id) + '\')" title="Edit">'
            + '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>'
          + '</button>'
          + '<button class="btn btn-secondary btn-sm" onclick="deleteLoadingRecord(\'' + escJs(r.id) + '\')" title="Remove">'
            + '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
          + '</button>';
      if (xfer) {
        return '<div class="card ld-row-transfer" style="padding:12px 16px;margin-bottom:8px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;border-left:3px solid var(--xfer);' + doneStyle + '">'
          + '<span style="font-size:9.5px;font-weight:700;padding:3px 9px;border-radius:4px;background:var(--xfer);color:#fff;font-family:\'DM Mono\',monospace;letter-spacing:.04em">TRANSFER</span>'
          + '<span style="font-size:9.5px;font-weight:700;padding:3px 9px;border-radius:4px;background:' + gradeColorBg + ';color:' + gradeColor + ';font-family:\'DM Mono\',monospace;letter-spacing:.04em">' + esc(_xferGradeLbl(r)) + '</span>'
          + _bargePill(r.fromBarge || '', ldMap) + '<span style="color:var(--xfer);font-weight:700">→</span>' + _bargePill(_resolveRecordBargeName(r), ldMap)
          + (r.completed ? '<span style="font-size:9.5px;font-weight:700;padding:3px 9px;border-radius:4px;background:var(--green-lt);color:var(--green);font-family:\'DM Mono\',monospace;letter-spacing:.04em">DONE</span>' : '')
          + '<div style="flex:1;min-width:160px">'
            + '<div style="font-size:13px;font-weight:700;color:var(--xfer);' + (r.completed ? 'text-decoration:line-through' : '') + '">Barge transfer — ' + esc(r.fromBarge || '') + ' → ' + esc(_resolveRecordBargeName(r)) + '</div>'
            + '<div style="font-size:11px;color:var(--sub);margin-top:1px">' + (r.grade === 'BOTH' ? esc(_xferGradeQtyTxt(r)) : (Number(r.qty) || 0).toLocaleString()) + ' MT' + (r.notes ? ' · ' + esc(r.notes) : '') + '</div>'
            + (r.surveyor ? '<div style="font-size:10.5px;color:var(--muted);margin-top:1px">Surveyor: ' + esc(r.surveyor) + '</div>' : '')
            + (_xferMovedNote(r) ? '<div class="ld-xfer-moved" style="font-size:10.5px;color:var(--xfer);margin-top:1px">' + esc(_xferMovedNote(r)) + '</div>' : '')
          + '</div>'
          + '<div style="font-size:11.5px;color:var(--ink);text-align:right;min-width:170px">'
            + '<div class="ld-when">' + startTxt + ' → ' + fmtD(end) + '</div>'
            + '<div style="color:var(--muted);margin-top:1px">' + durLine + '</div>'
          + '</div>'
          + '<div style="display:flex;gap:6px">' + actionBtns + '</div>'
        + '</div>';
      }
      return '<div class="card" style="padding:12px 16px;margin-bottom:8px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;' + doneStyle + '">'
        + '<span style="font-size:9.5px;font-weight:700;padding:3px 9px;border-radius:4px;background:' + gradeColorBg + ';color:' + gradeColor + ';font-family:\'DM Mono\',monospace;letter-spacing:.04em">' + esc(r.grade) + '</span>'
        + _bargePill(_resolveRecordBargeName(r), ldMap) + _ld3pTag(r)
        + (r.completed ? '<span style="font-size:9.5px;font-weight:700;padding:3px 9px;border-radius:4px;background:var(--green-lt);color:var(--green);font-family:\'DM Mono\',monospace;letter-spacing:.04em">DONE</span>' : '')
        + '<div style="flex:1;min-width:160px">'
          + '<div style="font-size:13px;font-weight:700;color:var(--ink);' + (r.completed ? 'text-decoration:line-through' : '') + '">' + esc(r.terminal || '—') + '</div>'
          + '<div style="font-size:11px;color:var(--sub);margin-top:1px">' + (Number(r.qty) || 0).toLocaleString() + ' MT' + (r.completed && r.blQty != null ? ' planned · <b>BL ' + Number(r.blQty).toLocaleString() + ' MT</b>' + (r.blDate ? ' · BL date ' + esc(_dealDateStr(r.blDate)) : '') : '') + (r.notes ? ' · ' + esc(r.notes) : '') + '</div>'
          + (r.dealId ? '<div class="ld-deal-line" style="font-size:10.5px;color:var(--muted);margin-top:1px">Deal: ' + (_dealById(r.dealId) ? esc(_loadingDealTxt(r)) : 'removed — link it again on the Loading Deals page') + '</div>' : '')
          + (function() { const sfl = !r.completed && r.dealId && !isTrader() ? _dealShortfall(_dealById(r.dealId)) : null; return sfl ? '<div class="ld-deal-short" style="font-size:10.5px;color:var(--amber);font-weight:600;margin-top:3px">The deal is ' + esc(_mtStr(sfl.qty)) + ' MT short for its scheduled loadings.' + _dealShortBtn(sfl) + '</div>' : ''; })()
          + (_xferMovedNote(r) ? '<div class="ld-moved" style="font-size:10.5px;color:var(--xfer);margin-top:1px">' + esc(_xferMovedNote(r)) + '</div>' : '')
          + (r.surveyor ? '<div style="font-size:10.5px;color:var(--muted);margin-top:1px;display:flex;align-items:center;gap:4px"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>Surveyor: ' + esc(r.surveyor) + '</div>' : '')
        + '</div>'
        + '<div style="font-size:11.5px;color:var(--ink);text-align:right;min-width:170px">'
          + '<div class="ld-when">' + startTxt + ' → ' + fmtD(end) + '</div>'
          + '<div style="color:var(--muted);margin-top:1px">' + durLine + '</div>'
        + '</div>'
        + '<div style="display:flex;gap:6px">'
        + actionBtns
        + '</div>'
      + '</div>';
    }).join('');
  }

  // KPIs — scoped to ACTIVE loadings only; a completed one is no longer
  // "upcoming" regardless of what its original date said.
  // Barge transfers are not terminal loadings — they stay out of these figures.
  const active = sorted.filter(function(r) { return !r.completed && !_isTransfer(r); });
  const now = new Date();
  const in7 = new Date(now.getTime() + 7 * 86400000);
  const totalV = active.filter(function(r) { return r.grade === 'VLSFO'; }).reduce(function(s, r) { return s + r.qty; }, 0);
  const totalM = active.filter(function(r) { return r.grade === 'LSMGO'; }).reduce(function(s, r) { return s + r.qty; }, 0);
  const upcoming = active.filter(function(r) { const d = new Date(r.startAt); return d >= now && d <= in7; }).length;
  const avgHrs = active.length ? (active.reduce(function(s, r) { return s + (r.estimatedHours || 0); }, 0) / active.length) : 0;

  const setTxt = function(id, val) { const e = document.getElementById(id); if (e) e.textContent = val; };
  setTxt('ld-kpi-total', String(active.length));
  setTxt('ld-kpi-upcoming', String(upcoming));
  setTxt('ld-kpi-vlsfo', totalV.toLocaleString());
  setTxt('ld-kpi-lsmgo', totalM.toLocaleString());
  setTxt('ld-kpi-avgdur', avgHrs > 0 ? avgHrs.toFixed(1) : '0');

  _refreshLoadingTerminalDatalist();
  _ldRepRefresh();
  _renderRemovedLoadings();
}

/* Removed loadings (the last 90 days, newest first) with Restore — a removal
   is a tombstone, so the record comes back exactly as it was. */
function _renderRemovedLoadings() {
  const el = document.getElementById('ld-removed');
  if (!el) return;
  const since = Date.now() - 90 * 86400000;
  const list = (_loadingRecords || []).filter(function(r) { return r && r.deletedAt && Number(r.deletedAt) >= since; })
    .sort(function(a, b) { return Number(b.deletedAt) - Number(a.deletedAt); }).slice(0, 60);
  if (!list.length) { el.innerHTML = ''; return; }
  const op = !(typeof isTrader === 'function' && isTrader());
  const wasOpen = !!(el.querySelector('details') || {}).open;
  el.innerHTML = '<details class="ld-removed"' + (wasOpen ? ' open' : '') + '><summary>Removed loadings (' + list.length + ') — restore one put back by mistake</summary>' +
    list.map(function(r) {
      const st = new Date(r.startAt);
      const what = _isTransfer(r) ? 'Barge transfer ' + (r.fromBarge || '') + ' → ' + _resolveRecordBargeName(r) : (r.terminal || 'Terminal') + ' · ' + _ldBargeLabel(r);
      const deal = r.dealId && typeof _dealById === 'function' && _dealById(r.dealId) ? ' · deal ' + _dealLabel(_dealById(r.dealId)) : '';
      return '<div class="ld-removed-row" data-ld-id="' + esc(r.id) + '">' +
        '<span class="ld-removed-what"><b>' + (_isTransfer(r) ? esc(_xferGradeQtyTxt(r)) : esc(r.grade || '') + ' ' + (Number(r.qty) || 0).toLocaleString()) + ' MT</b> · ' + esc(what) + esc(deal) +
        (r.completed ? ' · <span class="ld-removed-done">Done' + (r.blQty != null ? ', BL ' + esc(Number(r.blQty).toLocaleString()) + ' MT' : '') + '</span>' : '') + '</span>' +
        '<span class="ld-removed-when">' + (isNaN(st.getTime()) ? '' : esc(fmt24(st))) + ' · removed ' + esc(fmt24(new Date(Number(r.deletedAt)))) + '</span>' +
        (op ? '<button type="button" class="btn btn-secondary btn-sm" onclick="restoreLoadingRecord(\'' + escJs(r.id) + '\')">↩ Restore</button>' : '') +
      '</div>';
    }).join('') + '</details>';
}
function restoreLoadingRecord(id) {
  if (typeof isTrader === 'function' && isTrader()) return;
  const idx = (_loadingRecords || []).findIndex(function(r) { return r && r.id === id; });
  if (idx === -1 || !_loadingRecords[idx].deletedAt) return;
  const next = Object.assign({}, _loadingRecords[idx], { updatedAt: Date.now() });
  delete next.deletedAt;
  _loadingRecords[idx] = next;
  saveLoadingRecords();
  renderLoadingList();
  _refreshLoadingConsumers();
  if (typeof showToast === 'function') showToast('Restored: ' + (_isTransfer(next) ? _xferGradeQtyTxt(next) : (next.grade || '') + ' ' + (Number(next.qty) || 0).toLocaleString()) + ' MT ' + (_isTransfer(next) ? 'barge transfer' : 'loading at ' + (next.terminal || 'terminal')) + '.', 'success');
}

function renderLoadingPage() {
  const vEl = document.getElementById('ld-rate-vlsfo');
  const mEl = document.getElementById('ld-rate-lsmgo');
  if (vEl) vEl.value = _loadingConfig.rateVLSFO;
  if (mEl) mEl.value = _loadingConfig.rateLSMGO;
  if (!_loadingEditingId && !document.getElementById('ld-start-date').value) {
    document.getElementById('ld-start-date').value = _localDateInputStr(new Date());
  }
  _populateLoadingBargeSelect();
  _ldRefreshDealSelect();
  _recalcLoadingEstimate();
  renderLoadingList();
}

