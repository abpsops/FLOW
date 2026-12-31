/* ─── INVENTORY (Planning) — sold and unsold stock ─────────────────────
   Per grade (VLSFO, LSMGO):
     Total stock = ROB on the barges (live) + what is left to lift on OPEN deals (a scheduled
                   loading is part of what is left on its deal until it is marked Completed)
     Sold        = every nomination not yet supplied, a quantity range at its maximum,
                   a supply ON HOLD included
     Unsold      = Total stock − Sold
   What was already supplied is not taken: it is out of the ROB already. Barge buffers are not
   deducted. Read-only: it changes no data.
   A loading is entered twice: Mark Completed (its BL leaves the deal) and the Reload / ROB update
   on the barge (it enters the ROB). Between the two entries its fuel would be missing from the
   total, or counted twice, so it is put right on a line of its own (_invLoadingGaps). */
const _INV_GRADES = [{ key: 'VLSFO', label: 'VLSFO', c: 'var(--fuel-v)', bg: 'var(--fuel-v-lt)', bd: 'var(--fuel-v-bd)' }, { key: 'LSMGO', label: 'LSMGO', c: 'var(--fuel-m)', bg: 'var(--fuel-m-lt)', bd: 'var(--fuel-m-bd)' }];
// the nominations still to supply, read from the cards (a supplied one is left out)
function _invNominations() {
  const out = [];
  document.querySelectorAll('.vcard[id^="vessel-"]').forEach(function(c) {
    const id = c.id.replace('vessel-', '');
    const val = function(s) { const el = document.getElementById('v' + id + '-' + s); return el ? el.value : ''; };
    const name = String(val('name')).trim().replace(/\s+/g, ' ');
    if (!name) return;
    const type = val('type') || 'VLSFO';
    const vq = type === 'MGO' ? null : _cardQty(id, 'vlsfo');
    const mq = type === 'VLSFO' ? null : _cardQty(id, 'mgo');
    const nomUid = c.dataset.nomUid || '';
    const etaTxt = val('eta');
    let eta = null; try { eta = etaTxt ? parseDT(etaTxt) : null; } catch (e) {}
    if (typeof _isScheduleItemCompleted === 'function' && _isScheduleItemCompleted({ name: name, nomUid: nomUid || null, eta: eta })) return;
    const bid = val('barge');
    const barge = _invBarges().find(function(b) { return String(b.id) === String(bid); });
    const q = function(x) { return x ? { qty: Number(x.qty) || 0, min: x.min != null ? Number(x.min) : null, max: x.max != null ? Number(x.max) : null } : { qty: 0, min: null, max: null }; };
    const row = { cardId: id, nomUid: nomUid, name: name, type: type, etaTxt: etaTxt, eta: eta, lc: val('lc'), barge: barge ? barge.name : '', VLSFO: q(vq), LSMGO: q(mq), hold: typeof _holdOk === 'function' ? _holdOk(c._hold) : null };
    if (row.VLSFO.qty > 0 || row.LSMGO.qty > 0) out.push(row);
  });
  const t = function(r) { return r.eta instanceof Date && !isNaN(r.eta.getTime()) ? r.eta.getTime() : Infinity; };
  return out.sort(function(a, b) { return t(a) - t(b) || a.name.localeCompare(b.name); });
}
// the barges as the Live ROB panel knows them; before a schedule was generated in this session
// that list is still empty, so the Barge Fleet cards are read instead (nothing is stored)
function _invBarges() {
  if (_bargeConfig && _bargeConfig.length) return _bargeConfig;
  try { return typeof getBarges === 'function' ? getBarges() : []; } catch (e) { return []; }
}
// Is a loading that started at s0 already in the barge's ROB? Yes once a reload of that grade
// was recorded, or the ROB was updated, after it started (the stock forecast's rule,
// _pendingLoadingNotCounted).
function _invRobHasLoading(bid, gk, s0) {
  const ts = function(x) { const n = typeof x === 'number' ? x : new Date(x).getTime(); return isNaN(n) ? -1 : n; };
  if ((_bargeReloads || []).some(function(rl) { return rl && rl.kind !== 'correction' && String(rl.bargeId) === String(bid) && Number(rl[gk]) > 0 && ts(rl.at) >= s0; })) return true;
  const fin = (_manualROB || {})[bid + '_final'];
  return Math.max(typeof _robMeasuredAt === 'function' ? _robMeasuredAt(bid, gk) : -1, fin ? ts(fin.editedAt) : -1) >= s0;
}
// Has a loading that is NOT marked Completed been loaded all the same? Yes when a reload of that
// grade was recorded on the barge after it started. A ROB typed in afterwards says so only when
// it was typed after the loading's planned end AND the barge holds at least half of the loading:
// a barge with 243 MT on board has not taken a 4,850 MT loading — that loading slipped, it is
// still to come and stays in the stock on its deal.
function _invLoadingInRob(b, gk, s0, e, qty) {
  const ts = function(x) { const n = typeof x === 'number' ? x : new Date(x).getTime(); return isNaN(n) ? -1 : n; };
  if ((_bargeReloads || []).some(function(rl) { return rl && rl.kind !== 'correction' && String(rl.bargeId) === String(b.id) && Number(rl[gk]) > 0 && ts(rl.at) >= s0; })) return true;
  const fin = (_manualROB || {})[b.id + '_final'];
  const typedAt = Math.max(typeof _robMeasuredAt === 'function' ? _robMeasuredAt(b.id, gk) : -1, fin ? ts(fin.editedAt) : -1);
  return typedAt >= e && Math.max(Number(b.typed && b.typed[gk]) || 0, Number(b[gk === 'm' ? 'LSMGO' : 'VLSFO']) || 0) >= qty / 2;
}
// Loadings whose two entries do not agree yet:
//   transit — marked Completed (off the deal), the ROB not updated since (within 48 h: older, the ROB is trusted)
//   inRob   — loaded (_invLoadingInRob) but not marked Completed (still on its open deal)
//   due     — its planned time has passed, not loaded and not marked Completed: still to load, nothing is taken off
function _invLoadingGaps(barges, openDealIds) {
  const now = Date.now(), mk = function() { return { transit: 0, transitList: [], inRob: 0, inRobList: [], due: 0, dueList: [] }; }, out = { VLSFO: mk(), LSMGO: mk() };
  const day = function(t) { try { return new Date(t).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }); } catch (x) { return ''; } };
  (_loadingRecords || []).forEach(function(r) {
    if (!r || r.deletedAt || r.kind === 'transfer') return;
    const k = r.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO', gk = k === 'LSMGO' ? 'm' : 'v';
    const name = typeof _resolveRecordBargeName === 'function' ? _resolveRecordBargeName(r) : r.barge;
    const b = barges.find(function(x) { return x.name === name; });
    let e = new Date(r.endAt).getTime(), s0 = new Date(r.startAt).getTime();
    if (isNaN(e)) return; if (isNaN(s0)) s0 = e;
    if (!b || e > now) return;
    const has = _invRobHasLoading(b.id, gk, s0);
    if (r.completed) {
      const q = _loadingLifted(r);
      if (!has && q > 0 && now - e <= 48 * 3600000) { out[k].transit += q; out[k].transitList.push(b.name + ' ' + _mtStr(q)); }
    } else if (r.dealId) {
      // its share on each deal still open (a loading can lift from two deals)
      const q = _loadingDealParts(r).reduce(function(a, p) { return a + (openDealIds.indexOf(p.dealId) >= 0 ? p.qty : 0); }, 0);
      if (!(q > 0)) return;
      if (_invLoadingInRob(b, gk, s0, e, Number(r.qty) || 0)) { out[k].inRob += q; out[k].inRobList.push(b.name + ' ' + _mtStr(q)); }
      else { out[k].due += q; out[k].dueList.push(b.name + ' ' + _mtStr(q) + ' MT (planned ' + day(e) + ')'); }
    }
  });
  return out;
}
// every figure of the page: { at, noms, barges, deals, grades: { VLSFO: { rob, dealLeft, scheduled, total, sold, soldMin, soldCount, holdQty, unsold }, LSMGO: {…} } }
function _invData() {
  const barges = _invBarges().map(function(b) {
    let l = {}; try { l = computeLiveROB(b.id, b.name, b.vrob, b.mrob, null) || {}; } catch (e) {}
    return { id: b.id, name: b.name, VLSFO: Number(l.v) || 0, LSMGO: Number(l.m) || 0, typed: { v: Number(b.vrob) || 0, m: Number(b.mrob) || 0 } };
  });
  // a supplier's purchases of one grade count together (as on Loading Deals): a purchase lifted past
  // its quantity shows a minus figure, taken off that supplier's other purchase in the total
  const shared = {}, dealNet = typeof _dealsLeftNet === 'function' ? _dealsLeftNet() : null;
  (typeof _dealSupplierGroups === 'function' ? _dealSupplierGroups() : []).forEach(function(g) { if (g.deals.length > 1) g.deals.forEach(function(d) { shared[d.id] = 1; }); });
  const deals = (typeof _dealsOpen === 'function' ? _dealsOpen() : []).map(function(d) {
    const st = _dealStats(d);
    return { id: d.id, grade: d.grade === 'LSMGO' ? 'LSMGO' : 'VLSFO', supplier: d.supplier || '', ref: d.ref || '', terminal: d.terminal || '', date: d.date || '',
      bought: st.bought, lifted: st.lifted, liftings: st.liftings, left: shared[d.id] ? st.remaining : Math.max(0, st.remaining), over: Math.max(0, -st.remaining), scheduled: st.committed };
  });
  const noms = _invNominations();
  const gaps = _invLoadingGaps(barges, deals.map(function(d) { return d.id; }));
  const grades = {};
  _INV_GRADES.forEach(function(g) {
    const k = g.key, sum = function(list, f) { return list.reduce(function(a, x) { return a + (Number(f(x)) || 0); }, 0); };
    const gd = deals.filter(function(d) { return d.grade === k; }), gn = noms.filter(function(n) { return n[k].qty > 0; });
    const o = { rob: sum(barges, function(b) { return b[k]; }), dealLeft: dealNet ? dealNet[k] : sum(gd, function(d) { return d.left; }), scheduled: sum(gd, function(d) { return d.scheduled; }),
      sold: sum(gn, function(n) { return n[k].qty; }), soldMin: sum(gn, function(n) { return n[k].min != null ? n[k].min : n[k].qty; }), soldCount: gn.length,
      holdQty: sum(gn.filter(function(n) { return n.hold; }), function(n) { return n[k].qty; }), holdCount: gn.filter(function(n) { return n.hold; }).length, deals: gd.length };
    o.transit = gaps[k].transit; o.transitList = gaps[k].transitList; o.inRob = gaps[k].inRob; o.inRobList = gaps[k].inRobList; o.due = gaps[k].due; o.dueList = gaps[k].dueList;
    o.total = o.rob + o.dealLeft + o.transit - o.inRob;
    o.unsold = o.total - o.sold;
    grades[k] = o;
  });
  return { at: new Date(), barges: barges, deals: deals, noms: noms, grades: grades };
}
function _invMt(x) { return esc(_mtStr(x)); }
function _invSummaryHtml(g, d) {
  const o = d.grades[g.key], over = o.unsold < 0;
  const robParts = d.barges.map(function(b) { return esc(b.name) + ' ' + _invMt(b[g.key]); }).join(' + ');
  const line = function(sign, label, val, note, cls) {
    return '<tr class="' + (cls || '') + '"><td class="inv-sign">' + (sign ? '<span class="inv-op ' + ({ '+': 'plus', '−': 'minus', '=': 'eq' }[sign] || '') + '">' + sign + '</span>' : '') + '</td><td>' + label + (note ? '<div class="inv-note">' + note + '</div>' : '') + '</td><td class="n">' + val + '</td></tr>';
  };
  const range = o.soldMin < o.sold ? 'ranges at their maximum (at the minimums: ' + _invMt(o.soldMin) + ' sold, ' + _invMt(o.total - o.soldMin) + ' unsold)' : '';
  const hold = o.holdCount ? o.holdCount + ' on hold (' + _invMt(o.holdQty) + ' MT) included' : '';
  // how much of the stock is sold: the bar (amber = sold, green = unsold; all red when oversold)
  const soldPct = o.total > 0 ? o.sold / o.total * 100 : (o.sold > 0 ? 100 : 0), barPct = Math.min(100, Math.max(0, soldPct));
  const pc = function(x) { return (Math.round(x * 10) / 10).toLocaleString('en-US') + '%'; };
  const bar = (o.total > 0 || o.sold > 0)
    ? '<div class="inv-bar' + (over ? ' bad' : '') + '" data-inv="' + g.key + '-bar" data-sold-pct="' + (Math.round(soldPct * 10) / 10) + '"><span class="inv-bar-sold" style="width:' + barPct.toFixed(2) + '%"></span><span class="inv-bar-free" style="width:' + (100 - barPct).toFixed(2) + '%"></span></div>' +
      '<div class="inv-legend"><span><i class="inv-dot sold"></i>Sold ' + pc(soldPct) + ' of stock</span><span><i class="inv-dot ' + (over ? 'short' : 'free') + '"></i>' + (over ? 'Short ' + pc(soldPct - 100) : 'Unsold ' + pc(100 - soldPct)) + '</span></div>'
    : '';
  return '<div class="card inv-card' + (over ? ' is-over' : '') + '" data-inv-grade="' + g.key + '" style="--g:' + g.c + ';--g-lt:' + g.bg + ';--g-bd:' + g.bd + '">' +
    '<div class="inv-card-head"><span class="inv-grade">' + g.label + '</span><span class="inv-status ' + (over ? 'bad' : 'ok') + '">' + (over ? 'OVERSOLD' : (o.unsold > 0 ? 'STOCK FREE' : 'FULLY SOLD')) + '</span></div>' +
    '<div class="inv-kpis">' +
      '<div class="inv-kpi inv-kpi-total"><div class="inv-kpi-l">Total stock</div><div class="inv-kpi-v" data-inv="' + g.key + '-total">' + _invMt(o.total) + '</div><div class="inv-kpi-u">MT</div></div>' +
      '<div class="inv-kpi inv-kpi-sold"><div class="inv-kpi-l">Sold</div><div class="inv-kpi-v" data-inv="' + g.key + '-sold">' + _invMt(o.sold) + '</div><div class="inv-kpi-u">MT · ' + o.soldCount + ' nomination' + (o.soldCount !== 1 ? 's' : '') + '</div></div>' +
      '<div class="inv-kpi inv-kpi-main' + (over ? ' bad' : '') + '"><div class="inv-kpi-l">' + (over ? 'Oversold' : 'Unsold') + '</div><div class="inv-kpi-v" data-inv="' + g.key + '-unsold">' + _invMt(over ? -o.unsold : o.unsold) + '</div><div class="inv-kpi-u">MT' + (over ? ' short' : ' free to sell') + '</div></div>' +
    '</div>' + bar +
    '<table class="inv-calc"><tbody>' +
      line('', 'ROB on the barges', _invMt(o.rob), robParts || 'no barge', '') +
      line('+', 'Left on open deals', _invMt(o.dealLeft), o.deals + ' open deal' + (o.deals !== 1 ? 's' : '') + ': bought − lifted (BL)' + (o.scheduled > 0 ? ' · ' + _invMt(o.scheduled) + ' MT of it is scheduled to load' : '') +
        (o.due > 0 ? '<div class="inv-due" data-inv="' + g.key + '-due">Scheduled loading not marked Completed: ' + esc(o.dueList.join(' + ')) + ' — counted as still to load, so it is in this figure.</div>' : ''), '') +
      (o.transit > 0 ? line('+', 'Loaded, not yet in the ROB', _invMt(o.transit), esc(o.transitList.join(' + ')) + ' — marked Completed; the reload is not recorded on the barge yet', 'inv-gap') : '') +
      (o.inRob > 0 ? line('−', 'Already in the ROB', _invMt(o.inRob), esc(o.inRobList.join(' + ')) + ' — loaded and in the barge ROB, but not marked Completed, so its deal still counts it. Mark it Completed (Loading) and this line goes', 'inv-gap') : '') +
      line('=', '<b>Total stock</b>', '<b>' + _invMt(o.total) + '</b>', '', 'inv-sum') +
      line('−', 'Sold — nominations to supply', _invMt(o.sold), [o.soldCount + ' nomination' + (o.soldCount !== 1 ? 's' : ''), range, hold].filter(Boolean).join(' · '), '') +
      line('=', '<b>' + (over ? 'Oversold (short)' : 'Unsold') + '</b>', '<b data-inv="' + g.key + '-unsold-calc">' + _invMt(o.unsold) + '</b>', '', 'inv-sum inv-res' + (over ? ' bad' : '')) +
    '</tbody></table>' +
    (over ? '<div class="deal-warn bad">More ' + g.label + ' is sold than there is in stock: ' + _invMt(-o.unsold) + ' MT short. A new deal is needed, or a nomination has to wait.</div>' : '') +
  '</div>';
}
function _invNomQty(n, k) {
  const q = n[k];
  if (!(q.qty > 0)) return '<span class="inv-dim">—</span>';
  return _invMt(q.qty) + (q.min != null && q.min < q.qty ? '<div class="inv-note">range ' + esc(_fmtQtyRange(q.min, q.max != null ? q.max : q.qty)) + '</div>' : '');
}
function renderInventory() {
  const el = document.getElementById('inv-body');
  if (!el) return;
  const d = _invData();
  const tot = function(list, f) { return list.reduce(function(a, x) { return a + (Number(f(x)) || 0); }, 0); };
  let h = '<div class="inv-grid">' + _INV_GRADES.map(function(g) { return _invSummaryHtml(g, d); }).join('') + '</div>';
  // 1. ROB on the barges
  h += '<div class="card inv-detail inv-d-rob"><div class="inv-h"><span class="inv-num">1</span>ROB on the barges <span class="inv-hs">live ROB — opening figure less the supplies saved since</span></div>' +
    (d.barges.length ? '<div class="deal-tbl-wrap"><table class="deal-tbl" id="inv-rob-tbl"><thead><tr><th>Barge</th><th class="n inv-v">VLSFO MT</th><th class="n inv-m">LSMGO MT</th></tr></thead><tbody>' +
      d.barges.map(function(b) { return '<tr><td>' + esc(b.name) + '</td><td class="n inv-v">' + _invMt(b.VLSFO) + '</td><td class="n inv-m">' + _invMt(b.LSMGO) + '</td></tr>'; }).join('') +
      '<tr class="inv-total"><td>Total</td><td class="n inv-v">' + _invMt(d.grades.VLSFO.rob) + '</td><td class="n inv-m">' + _invMt(d.grades.LSMGO.rob) + '</td></tr></tbody></table></div>'
      : '<div class="inv-empty">No barge is set up (Barge Fleet).</div>') + '</div>';
  // 2. Left on open deals
  h += '<div class="card inv-detail inv-d-deal"><div class="inv-h"><span class="inv-num">2</span>Left on open deals <span class="inv-hs">quantity bought less what was lifted (BL quantity); closed deals are not counted</span></div>' +
    (d.deals.length ? '<div class="deal-tbl-wrap"><table class="deal-tbl" id="inv-deal-tbl"><thead><tr><th>Deal</th><th>Grade</th><th class="n">Bought MT</th><th class="n">Lifted MT</th><th class="n">Left MT</th><th class="n">Scheduled to load MT</th></tr></thead><tbody>' +
      d.deals.map(function(x) {
        return '<tr><td>' + esc(x.supplier || 'Deal') + (x.ref ? ' <span class="inv-dim">' + esc(x.ref) + '</span>' : '') + (x.terminal ? '<div class="inv-note">' + esc(x.terminal) + '</div>' : '') + '</td><td><span class="inv-chip ' + (x.grade === 'LSMGO' ? 'm' : 'v') + '">' + x.grade + '</span></td><td class="n">' + _invMt(x.bought) + '</td><td class="n">' + _invMt(x.lifted) + '<div class="inv-note">' + x.liftings + ' lifting' + (x.liftings !== 1 ? 's' : '') + '</div></td><td class="n"><b>' + _invMt(x.left) + '</b>' + (x.over > 0 ? '<div class="inv-note bad">' + _invMt(x.over) + ' over</div>' : '') + '</td><td class="n">' + (x.scheduled > 0 ? _invMt(x.scheduled) : '<span class="inv-dim">—</span>') + '</td></tr>';
      }).join('') +
      '<tr class="inv-total"><td colspan="4">Total left — VLSFO ' + _invMt(d.grades.VLSFO.dealLeft) + ' MT · LSMGO ' + _invMt(d.grades.LSMGO.dealLeft) + ' MT</td><td class="n"></td><td class="n"></td></tr></tbody></table></div>'
      : '<div class="inv-empty">No open deal (Loading Deals).</div>') + '</div>';
  // 3. Sold — nominations to supply
  h += '<div class="card inv-detail inv-d-sold"><div class="inv-h"><span class="inv-num">3</span>Sold — nominations to supply <span class="inv-hs">every nomination not yet supplied; a range counts at its maximum; ON HOLD counts</span></div>' +
    (d.noms.length ? '<div class="deal-tbl-wrap"><table class="deal-tbl" id="inv-nom-tbl"><thead><tr><th>#</th><th>Vessel</th><th>ETA</th><th>Barge</th><th class="n inv-v">VLSFO MT</th><th class="n inv-m">LSMGO MT</th></tr></thead><tbody>' +
      d.noms.map(function(n, i) {
        return '<tr data-nu="' + esc(n.nomUid) + '"' + (n.hold ? ' class="inv-hold"' : '') + '><td>' + (i + 1) + '</td><td>' + esc(n.name) + (n.hold ? ' <span class="inv-hold-tag">ON HOLD</span>' + (n.hold.reason ? '<div class="inv-note">' + esc(n.hold.reason) + '</div>' : '') : '') + '</td><td>' + (n.etaTxt ? esc(n.etaTxt) : (n.lc ? 'Laycan ' + esc(n.lc) : '<span class="inv-dim">—</span>')) + '</td><td>' + (n.barge ? esc(n.barge) : '<span class="inv-dim">Auto</span>') + '</td><td class="n inv-v">' + _invNomQty(n, 'VLSFO') + '</td><td class="n inv-m">' + _invNomQty(n, 'LSMGO') + '</td></tr>';
      }).join('') +
      '<tr class="inv-total"><td colspan="4">Total sold</td><td class="n inv-v">' + _invMt(d.grades.VLSFO.sold) + '</td><td class="n inv-m">' + _invMt(d.grades.LSMGO.sold) + '</td></tr></tbody></table></div>'
      : '<div class="inv-empty">No nomination is waiting to be supplied — everything in stock is unsold.</div>') + '</div>';
  h += '<div class="inv-foot">Worked out ' + esc(fmt24(d.at)) + ' from the live ROB, Loading Deals and Vessel Nominations. What was already supplied is not taken off again — it has left the ROB. A scheduled loading is in the stock: it is part of what is left on its deal until it is marked Completed, then it is in the ROB. Barge buffers are not deducted.</div>';
  el.innerHTML = h;
}
/* ── Download (PDF / Excel) — the page's figures as a document, in the report look ──
   The same _invData() the page shows, worked out at the moment of the download: the stock
   position per grade, then the three lists behind it. Nothing is stored. */
function _invDoc() {
  const d = _invData(), V = d.grades.VLSFO, L = d.grades.LSMGO, c = _YP.navy, lt = _YP.panel;
  const when = fmt24(d.at).replace(/\s{2,}/, ' ');
  const pc = function(o) { return o.total > 0 ? (Math.round(o.sold / o.total * 1000) / 10).toLocaleString('en-US') + '% of the stock is sold' : (o.sold > 0 ? 'sold with no stock' : 'no stock'); };
  const tile = function(name, o) {
    return [{ l: name + ' total stock MT', v: _mtStr(o.total), n: 'ROB ' + _mtStr(o.rob) + ' + deals ' + _mtStr(o.dealLeft) },
      { l: name + (o.unsold < 0 ? ' oversold MT' : ' unsold MT'), v: _mtStr(Math.abs(o.unsold)), n: pc(o) }];
  };
  // the calculation, one line per step (a line that is nil for both grades is left out)
  const calc = [['ROB on the barges', V.rob, L.rob], ['+ Left on open deals', V.dealLeft, L.dealLeft]];
  if (V.transit > 0 || L.transit > 0) calc.push(['+ Loaded, not yet in the ROB', V.transit, L.transit]);
  if (V.inRob > 0 || L.inRob > 0) calc.push(['- Already in the ROB (still on its deal)', V.inRob, L.inRob]);
  calc.push(['= Total stock', V.total, L.total], ['- Sold: nominations to supply', V.sold, L.sold]);
  const notes = [];
  _INV_GRADES.forEach(function(g) {
    const o = d.grades[g.key];
    if (o.unsold < 0) notes.push(g.label + ' is oversold: ' + _mtStr(-o.unsold) + ' MT short.');
    if (o.soldMin < o.sold) notes.push(g.label + ' ranges are counted at their maximum (at the minimums: ' + _mtStr(o.soldMin) + ' sold, ' + _mtStr(o.total - o.soldMin) + ' unsold).');
    if (o.due > 0) notes.push(g.label + ' scheduled loading not marked Completed: ' + o.dueList.join(' + ') + '; it is counted as still to load, within what is left on the deals.');
    if (o.holdCount) notes.push(g.label + ': ' + o.holdCount + ' nomination' + (o.holdCount !== 1 ? 's' : '') + ' on hold (' + _mtStr(o.holdQty) + ' MT) included in sold.');
  });
  const mtCols = [{ t: 'VLSFO', w: 0.21, x: 16, k: 'mt' }, { t: 'LSMGO', w: 0.21, x: 16, k: 'mt' }];
  const position = { t: 'Stock position', c: c, lt: lt, cols: [{ t: 'Calculation', w: 0.58, x: 44, b: 1 }].concat(mtCols), rows: calc, empty: 'No figure.',
    totals: ['= Unsold' + (V.unsold < 0 || L.unsold < 0 ? ' (a minus figure is oversold)' : ''), _yrR3(V.unsold), _yrR3(L.unsold)],
    note: notes.concat(['Sold is every nomination not yet supplied. What was already supplied is not taken off again: it has left the ROB.']).join(' ') };
  const rob = { t: '1. ROB on the barges', c: c, lt: lt, cols: [{ t: 'Barge', w: 0.58, x: 44, b: 1 }].concat(mtCols),
    rows: d.barges.map(function(b) { return [b.name, b.VLSFO, b.LSMGO]; }), empty: 'No barge is set up (Barge Fleet).', totals: ['Total', _yrR3(V.rob), _yrR3(L.rob)] };
  const deals = { t: '2. Left on open deals', c: c, lt: lt,
    cols: [{ t: 'Supplier', w: 0.18, x: 24, b: 1, wrap: 1 }, { t: 'Ref', w: 0.17, x: 18, wrap: 1 }, { t: 'Terminal', w: 0.15, x: 18, wrap: 1 }, { t: 'Grade', w: 0.08, x: 10 },
      { t: 'Bought', w: 0.1, x: 14, k: 'mt' }, { t: 'Lifted', w: 0.11, x: 14, k: 'mt' }, { t: 'Left', w: 0.11, x: 14, k: 'mt', b: 1 }, { t: 'To load', w: 0.1, x: 14, k: 'mt' }],
    rows: d.deals.slice().sort(function(a, b) { return (a.grade === b.grade ? 0 : (a.grade === 'VLSFO' ? -1 : 1)); }).map(function(x) { return [x.supplier || 'Deal', x.ref, x.terminal, x.grade, x.bought, x.lifted, x.left, x.scheduled]; }),
    empty: 'No open deal (Loading Deals).',
    note: d.deals.length ? 'Total left: VLSFO ' + _mtStr(V.dealLeft) + ' MT · LSMGO ' + _mtStr(L.dealLeft) + ' MT. Left is the quantity bought less what was lifted (BL quantity); "To load" is the part of it already scheduled to load. Closed deals are not counted.' : '' };
  const remark = function(n) {
    const out = [];
    if (n.hold) out.push('ON HOLD' + (n.hold.reason ? ': ' + n.hold.reason : ''));
    _INV_GRADES.forEach(function(g) { const q = n[g.key]; if (q.qty > 0 && q.min != null && q.min < q.qty) out.push(g.label + ' range ' + _fmtQtyRange(q.min, q.max != null ? q.max : q.qty)); });
    return out.join(' · ');
  };
  const sold = { t: '3. Sold: nominations to supply', c: c, lt: lt,
    cols: [{ t: '#', w: 0.04, x: 5 }, { t: 'Vessel', w: 0.22, x: 28, b: 1, wrap: 1 }, { t: 'ETA', w: 0.16, x: 18 }, { t: 'Barge', w: 0.1, x: 13 }, { t: 'VLSFO', w: 0.1, x: 14, k: 'mt' }, { t: 'LSMGO', w: 0.1, x: 14, k: 'mt' }, { t: 'Remarks', w: 0.28, x: 36, wrap: 1 }],
    rows: d.noms.map(function(n, i) { return [i + 1, n.name, n.etaTxt || '', n.barge || '', n.VLSFO.qty > 0 ? n.VLSFO.qty : null, n.LSMGO.qty > 0 ? n.LSMGO.qty : null, remark(n)]; }),
    empty: 'No nomination is waiting to be supplied: everything in stock is unsold.', totals: ['', 'Total sold', '', '', _yrR3(V.sold), _yrR3(L.sold), ''] };
  return { title: 'Inventory — sold and unsold stock', sub: 'As at ' + when + ' · live ROB, Loading Deals and Vessel Nominations', file: 'FLOW_Inventory_' + _localDateInputStr(d.at), footer: 'FLOW · Inventory · ' + when,
    landscape: false, tiles: tile('VLSFO', V).concat(tile('LSMGO', L)), sheets: [{ name: 'Inventory', sections: [position, rob, deals, sold] }] };
}
async function invDownload(kind, btn) {
  let doc; try { doc = _invDoc(); } catch (e) { alert('Could not work out the inventory: ' + ((e && e.message) || e)); return; }
  await _repDocBusy(btn, 'inventory download', function() { return kind === 'pdf' ? _repDocPdf(doc) : _repDocExcel(doc); });
}
function _refreshInventoryIfShown() { if (_currentPage === 'inventory') renderInventory(); }
