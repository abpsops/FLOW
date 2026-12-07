/* ─── Checklist for Bunker Supply (one per supply) ───
   From a saved record (this month or an archived month): tick YES / NO for each of the
   ten documents, then download it as a PDF (A4 portrait) or print it (the printer
   dialog opens after the preview). The sheet: the ten documents, the vessel, its BDN
   number(s) and barge, "Prepared by". Ticks and the name are kept on this device. */
const _BC_DOCS = ['STATEMENT OF FACT', 'MASTER DECLARATION FOR NEXT PORT OF CALL', 'ULLAGE REPORT (BEFORE)', 'ULLAGE REPORT (AFTER)',
  'BUNKER DELIVERY NOTE', 'TANK MEASUREMENT FORM', 'BUNKER FEED BACK', 'POST-BUNKERING  CHECKLIST', 'PRE-BUNKERING SAFETY CHECKLIST', 'PRE -BUNKERING  CHECKLIST'];
let _bcCur = null; // { rec, ticks: ['yes'|'no'|''] }
function _bcStore(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }
function _bcRecord(src, id) {
  if (src === 'live') return (_savedSupplies || []).find(function(r) { return r.id === id; }) || null;
  const p = String(src).split('|'), a = _archives && _archives[p[0]] && _archives[p[0]][p[1]];
  return _isLiveArchive(a) ? a.records.find(function(r) { return r.id === id; }) || null : null;
}
function _bcBdn(r) { return [r.bdnV, r.bdnM].map(function(x) { return String(x || '').trim(); }).filter(Boolean).join(' & '); }
function openBunkerChecklist(src, id) {
  const r = _bcRecord(src, id);
  if (!r) { alert('That record is no longer there.'); return; }
  let ticks = null;
  try { ticks = JSON.parse(_bcStore('flow_bc_ticks_' + r.id) || 'null'); } catch (e) {}
  _bcCur = { rec: r, ticks: Array.isArray(ticks) && ticks.length === _BC_DOCS.length ? ticks : _BC_DOCS.map(function() { return ''; }) };
  let m = document.getElementById('bc-modal');
  if (!m) { m = document.createElement('div'); m.id = 'bc-modal'; m.className = 'bc-modal'; document.body.appendChild(m); m.addEventListener('click', function(e) { if (e.target === m) closeBunkerChecklist(); }); }
  const vessel = r.vessel || r.name || '';
  m.innerHTML = '<div class="bc-box" role="dialog" aria-label="Checklist for Bunker Supply">'
    + '<div class="bc-head"><div><div class="bc-title">Checklist for Bunker Supply</div><div class="bc-sub">' + esc(vessel) + ' · BDN ' + esc(_bcBdn(r) || '—') + ' · ' + esc(r.barge || r.bargeLabel || '—') + '</div></div>'
    + '<button class="bc-x" onclick="closeBunkerChecklist()" aria-label="Close">✕</button></div>'
    + '<div class="bc-body"><table class="bc-ticks"><thead><tr><th></th><th>Document</th><th>YES</th><th>NO</th></tr></thead><tbody>'
    + _BC_DOCS.map(function(d, i) {
      return '<tr><td>' + (i + 1) + '</td><td>' + esc(d) + '</td>'
        + ['yes', 'no'].map(function(v) { return '<td><input type="radio" name="bc-' + i + '" value="' + v + '" aria-label="' + esc(d) + ' ' + v.toUpperCase() + '"' + (_bcCur.ticks[i] === v ? ' checked' : '') + ' onchange="_bcTick(' + i + ',\'' + v + '\')"></td>'; }).join('') + '</tr>';
    }).join('')
    + '</tbody></table>'
    + '<div class="bc-row"><button class="btn btn-secondary btn-sm" onclick="_bcAll(\'yes\')">All YES</button><button class="btn btn-secondary btn-sm" onclick="_bcAll(\'\')">Clear</button>'
    + '<label class="bc-prep">Prepared by <input type="text" id="bc-prepared" maxlength="40" value="' + esc(_bcStore('flow_bc_prepared') || '') + '" placeholder="Your name" oninput="_bcPrepared(this.value)"></label></div>'
    + '<div class="bc-preview-wrap"><div id="bc-preview"></div></div></div>'
    + '<div class="bc-foot"><button class="btn btn-secondary btn-sm" onclick="closeBunkerChecklist()">Close</button>'
    + '<button class="btn btn-secondary btn-sm" id="bc-print-btn" onclick="printBunkerChecklist()">🖨 Print</button>'
    + '<button class="btn btn-primary btn-sm" id="bc-pdf-btn" onclick="downloadBunkerChecklistPDF(this)">⬇ Download PDF</button></div></div>';
  m.style.display = 'flex';
  _bcRenderPreview();
}
function closeBunkerChecklist() { const m = document.getElementById('bc-modal'); if (m) m.style.display = 'none'; _bcCur = null; }
function _bcTick(i, v) { if (!_bcCur) return; _bcCur.ticks[i] = v; _bcStore('flow_bc_ticks_' + _bcCur.rec.id, JSON.stringify(_bcCur.ticks)); _bcRenderPreview(); }
function _bcAll(v) {
  if (!_bcCur) return;
  _bcCur.ticks = _BC_DOCS.map(function() { return v; });
  document.querySelectorAll('#bc-modal .bc-ticks input[type=radio]').forEach(function(x) { x.checked = !!v && x.value === v; });
  _bcStore('flow_bc_ticks_' + _bcCur.rec.id, JSON.stringify(_bcCur.ticks)); _bcRenderPreview();
}
function _bcPrepared(v) { _bcStore('flow_bc_prepared', String(v || '').trim()); _bcRenderPreview(); }
// The sheet itself: A4 portrait, laid out like the paper form.
function _bcSheetHTML(r, ticks, prepared) {
  const vessel = (r.vessel || r.name || '').toUpperCase(), bdn = _bcBdn(r), barge = r.barge || r.bargeLabel || '';
  const tick = function(on) { return on ? '<span class="bcs-tick">✔</span>' : ''; };
  return '<div class="bcs-page">'
    + '<div class="bcs-title">CHECKLIST FOR BUNKER SUPPLY:</div>'
    + '<table class="bcs-tbl"><colgroup><col style="width:8.5%"><col style="width:52%"><col style="width:13%"><col style="width:26.5%"></colgroup>'
    + '<tr class="bcs-hd"><td></td><td></td><td class="c">YES</td><td class="c">NO</td></tr>'
    + _BC_DOCS.map(function(d, i) { return '<tr><td class="c n">' + (i + 1) + '</td><td>' + esc(d) + '</td><td class="c">' + tick(ticks[i] === 'yes') + '</td><td class="c">' + tick(ticks[i] === 'no') + '</td></tr>'; }).join('')
    + '<tr class="bcs-info"><td></td><td>VESSEL NAME :</td><td colspan="2" class="v">' + esc(vessel) + '</td></tr>'
    + '<tr class="bcs-info"><td></td><td>BDN NO :</td><td colspan="2" class="v">' + esc(bdn) + '</td></tr>'
    + '<tr class="bcs-info"><td></td><td>BARGE NAME</td><td colspan="2" class="v">' + esc(barge) + '</td></tr>'
    + '</table>'
    + '<div class="bcs-prep">Prepared by : ' + esc(String(prepared || '').toUpperCase()) + '</div>'
    + '</div>';
}
const _BC_CSS = '.bcs-page{width:794px;height:1123px;box-sizing:border-box;padding:110px 70px 60px;background:#fff;color:#000;font-family:"Comic Sans MS","Comic Neue","Chalkboard SE",cursive,sans-serif}'
  + '.bcs-title{font-size:23px;font-weight:700;text-decoration:underline;margin:0 0 26px 10px;letter-spacing:.01em}'
  + '.bcs-tbl{width:100%;border-collapse:collapse;border:2.5px solid #000;font-size:13px;table-layout:fixed}'
  + '.bcs-tbl td{border:1px solid #000;padding:5px 6px;vertical-align:bottom;height:26px;line-height:1.35}'
  + '.bcs-tbl td.c{text-align:center}.bcs-tbl tr.bcs-hd td{font-size:12px;font-family:Calibri,Carlito,Arial,sans-serif;height:22px}'
  + '.bcs-tbl tr.bcs-info td{height:28px}.bcs-tbl td.v{font-family:Calibri,Carlito,Arial,sans-serif;font-weight:700;color:#1F3864;font-size:15px}'
  + '.bcs-tick{font-family:"Segoe UI Symbol","DejaVu Sans",Arial,sans-serif;font-size:17px;font-weight:700}'
  + '.bcs-prep{margin-top:70px;font-family:Calibri,Carlito,Arial,sans-serif;font-weight:700;font-size:15px}';
function _bcRenderPreview() {
  const el = document.getElementById('bc-preview'); if (!el || !_bcCur) return;
  el.innerHTML = '<style>' + _BC_CSS + '</style>' + _bcSheetHTML(_bcCur.rec, _bcCur.ticks, _bcStore('flow_bc_prepared') || '');
}
function _bcFileName(r) { return 'Bunker_Checklist_' + String(r.vessel || r.name || 'vessel').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') + '.pdf'; }
async function downloadBunkerChecklistPDF(btnEl) {
  if (!_bcCur) return;
  const r = _bcCur.rec, orig = btnEl ? btnEl.innerHTML : '';
  if (btnEl) { btnEl.disabled = true; btnEl.innerHTML = 'Preparing…'; }
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-99999px;top:0;width:794px;background:#fff';
  box.innerHTML = '<style>' + _BC_CSS + '</style>' + _bcSheetHTML(r, _bcCur.ticks, _bcStore('flow_bc_prepared') || '');
  document.body.appendChild(box);
  try {
    const html2canvasFn = await _loadHtml2Canvas(), jsPDF = await _loadJsPDF();
    const canvas = await html2canvasFn(box.querySelector('.bcs-page'), { backgroundColor: '#ffffff', scale: 2.5, useCORS: true, logging: false, width: 794, height: 1123 });
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pdf.internal.pageSize.getWidth(), pdf.internal.pageSize.getHeight());
    await _flowSaveOrShareBlob(pdf.output('blob'), _bcFileName(r));
  } catch (e) {
    alert('Could not generate the PDF: ' + e.message);
  } finally {
    box.remove();
    if (btnEl) { btnEl.disabled = false; btnEl.innerHTML = orig; }
  }
}
// Print: the sheet alone, on A4 portrait, then the printer dialog.
function printBunkerChecklist() {
  if (!_bcCur) return;
  const c = document.getElementById('print-only-container'); if (!c) return;
  c.innerHTML = '<style>' + _BC_CSS + '</style>' + _bcSheetHTML(_bcCur.rec, _bcCur.ticks, _bcStore('flow_bc_prepared') || '');
  let pg = document.getElementById('bc-print-page');
  if (!pg) { pg = document.createElement('style'); pg.id = 'bc-print-page'; document.head.appendChild(pg); }
  pg.textContent = '@media print{@page{size:A4 portrait;margin:0}#print-only-container .bcs-page{width:210mm;height:296mm;padding:29mm 18mm 16mm}}';
  c.style.display = 'block';
  const done = function() { c.style.display = 'none'; c.innerHTML = ''; pg.textContent = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(function() { try { window.print(); } catch (e) {} setTimeout(function() { if (c.style.display !== 'none' && !window.matchMedia('print').matches) done(); }, 1500); }, 80);
}
