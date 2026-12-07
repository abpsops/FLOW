/* Saved Records: past months, and the Checklist for Bunker Supply of each supply.
   (7 Dec 2026: "check last month's saved records as well, and a PDF download button for the
   checklist for bunker supply for each vessel, with their BDN and barge name" + print)
   • a Month list: this month's records, then each archived month (newest first); an archived
     month is view only (no Edit / Delete), with the Checklist button
   • Checklist: tick YES / NO for the 10 documents (All YES / Clear), "Prepared by" typed once
     and remembered; the sheet shows the vessel, its BDN number(s) "10501 & 10502" and barge
   • Download PDF (A4 portrait) and Print (the sheet alone, A4 portrait, printer dialog)
   node suites/fix2/bunker-checklist.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const H = require(path.join(__dirname, '..', '..', 'harness', 'harness.js'));
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const MO = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const T1 = U.thisMonthIso(300);
const R1 = { id: 'r1', checklistUid: 'c1', vessel: 'KASHIMASAN', areaCode: 'FUJ-A', area: 'FUJ A', dateStr: '05 Dec 2026 08:00', supplyDate: T1, vlsfoAct: 697.5, mgoAct: 120, bdnV: '10501', bdnM: '10502', barge: 'FNSA 11', supplied: true, savedAt: T1 };
// last month (Dubai time), archived
const nowD = new Date(Date.now() + 4 * 3600000), lm = new Date(Date.UTC(nowD.getUTCFullYear(), nowD.getUTCMonth() - 1, 12, 6));
const LY = String(lm.getUTCFullYear()), LMON = MO[lm.getUTCMonth()];
const A1 = { id: 'a1', checklistUid: 'ca1', vessel: 'GREEN SARITA', areaCode: 'FUJ-A', area: 'FUJ A', dateStr: '12 ' + LMON + ' ' + LY + ' 10:00', supplyDate: lm.toISOString(), vlsfoAct: 1847.486, mgoAct: 0, bdnV: '10527', bdnM: '', barge: 'FNSA 11', supplied: true, savedAt: lm.toISOString() };
const seed = () => { const s = U.seedPayload({ vessels: [] }); s.state.bakedSupplyIds = {}; s.records = [R1]; s.state.archives = { [LY]: { [LMON]: { records: [A1], archivedAt: new Date().toISOString(), month: lm.getUTCMonth(), year: Number(LY) } } }; return s; };

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid) => { const a = await U.open(browser, db, uid || 'user-operator'); await U.helpers(a); await a.page.evaluate(() => { window.alert = () => {}; window.confirm = () => true; try { flowWelcomeGo('records'); } catch (e) {} showPage('records'); renderSavedRecords(); try { localStorage.removeItem('flow_bc_prepared'); } catch (e) {} }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const errs = [].concat(...apps.map(a => U.realErrors(a)));
    check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  const sheet = page => page.evaluate(() => {
    const p = document.querySelector('#bc-preview .bcs-page'); if (!p) return null;
    const rows = [...p.querySelectorAll('tr')].map(tr => [...tr.children].map(td => td.textContent.trim()));
    return { title: p.querySelector('.bcs-title').textContent, rows, prep: p.querySelector('.bcs-prep').textContent };
  });

  await scenario('C1 months', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    const r = await A.page.evaluate(() => {
      const opts = [...document.querySelectorAll('#sr-month option')].map(o => o.textContent);
      const live = { rows: [...document.querySelectorAll('#saved-records-list .saved-record-row')].map(x => x.textContent.replace(/\s+/g, ' ')), btns: [...document.querySelectorAll('#saved-records-list .saved-record-row button')].map(b => b.textContent.trim()), note: document.getElementById('sr-archived-note').hidden };
      const sel = document.getElementById('sr-month'); sel.value = sel.options[1].value; sel.dispatchEvent(new Event('change'));
      const arch = { rows: [...document.querySelectorAll('#saved-records-list .saved-record-row')].map(x => x.textContent.replace(/\s+/g, ' ')), btns: [...document.querySelectorAll('#saved-records-list .saved-record-row button')].map(b => b.textContent.trim()), noteShown: !document.getElementById('sr-archived-note').hidden };
      renderSavedRecords(); const kept = document.getElementById('sr-month').value;
      return { opts, live, arch, kept, archKey: sel.options[1].value };
    });
    check('C1 the Month list: this month, then the archived month with its count', r.opts.length === 2 && /^This month/.test(r.opts[0]) && r.opts[1] === LMON + ' ' + LY + ' — archived (1)', r.opts);
    check('C1 this month: the record with Checklist, Edit and Delete', r.live.rows.length === 1 && /KASHIMASAN/.test(r.live.rows[0]) && JSON.stringify(r.live.btns) === JSON.stringify(['📋 Checklist', 'Edit', 'Delete']) && r.live.note, r.live);
    check('C1 last month (archived): its record, view only (Checklist, no Edit / Delete), said so', r.arch.rows.length === 1 && /GREEN SARITA/.test(r.arch.rows[0]) && /BDN No\.: VLSFO 10527/.test(r.arch.rows[0]) && JSON.stringify(r.arch.btns) === JSON.stringify(['📋 Checklist']) && r.arch.noteShown, r.arch);
    check('C1 the month picked stays picked when the list is drawn again', r.kept === r.archKey, r);
  });

  await scenario('C2 the checklist', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    await A.page.evaluate(() => document.querySelector('#saved-records-list .sr-bc-btn').click());
    const s0 = await sheet(A.page);
    check('C2 the sheet: title, the 10 documents, YES / NO, vessel, "BDN NO : 10501 & 10502", barge', s0 && s0.title === 'CHECKLIST FOR BUNKER SUPPLY:' && s0.rows.length === 14 && JSON.stringify(s0.rows[0]) === JSON.stringify(['', '', 'YES', 'NO']) && JSON.stringify(s0.rows[1]) === JSON.stringify(['1', 'STATEMENT OF FACT', '', '']) && s0.rows[10][1] === 'PRE -BUNKERING  CHECKLIST'
      && JSON.stringify(s0.rows[11]) === JSON.stringify(['', 'VESSEL NAME :', 'KASHIMASAN']) && JSON.stringify(s0.rows[12]) === JSON.stringify(['', 'BDN NO :', '10501 & 10502']) && JSON.stringify(s0.rows[13]) === JSON.stringify(['', 'BARGE NAME', 'FNSA 11']), s0);
    await A.page.evaluate(() => {
      _bcAll('yes');
      const no = document.querySelector('#bc-modal input[name="bc-5"][value="no"]'); no.checked = true; no.dispatchEvent(new Event('change'));
      const p = document.getElementById('bc-prepared'); p.value = 'Jameel'; p.dispatchEvent(new Event('input'));
    });
    const s1 = await sheet(A.page);
    const ticks = s1.rows.slice(1, 11).map(r => (r[2] ? 'Y' : '') + (r[3] ? 'N' : '')).join('');
    check('C2 ticked in FLOW: the sheet shows them (All YES, then document 6 NO); "Prepared by : JAMEEL"', ticks === 'YYYYYNYYYY' && s1.prep === 'Prepared by : JAMEEL', { ticks, prep: s1.prep });
    const s2 = await A.page.evaluate(() => { closeBunkerChecklist(); document.querySelector('#saved-records-list .sr-bc-btn').click(); return { prep: document.getElementById('bc-prepared').value, no6: document.querySelector('#bc-modal input[name="bc-5"][value="no"]').checked }; });
    check('C2 opened again: the ticks and the name are kept (this device)', s2.prep === 'Jameel' && s2.no6, s2);
    // PDF
    const pdf = await A.page.evaluate(async () => {
      let got = null; const o = _flowSaveOrShareBlob; _flowSaveOrShareBlob = async (bl, n) => { got = { bl, n }; return true; };
      try { await downloadBunkerChecklistPDF(document.getElementById('bc-pdf-btn')); } finally { _flowSaveOrShareBlob = o; }
      const t = await got.bl.text(); return { name: got.n, portrait: /\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/.test(t), pages: (t.match(/\/Type \/Page\b(?!s)/g) || []).length };
    });
    check('C2 Download PDF: Bunker_Checklist_KASHIMASAN.pdf, one A4 portrait page', pdf.name === 'Bunker_Checklist_KASHIMASAN.pdf' && pdf.portrait && pdf.pages === 1, pdf);
    // Print
    const pr = await A.page.evaluate(async () => {
      let at = null; window.print = () => { const c = document.getElementById('print-only-container'); at = { shown: c.style.display, sheet: !!c.querySelector('.bcs-page'), vessel: (c.querySelector('.bcs-tbl tr.bcs-info td.v') || {}).textContent, portrait: /size:A4 portrait/.test(document.getElementById('bc-print-page').textContent) }; };
      printBunkerChecklist(); await new Promise(r => setTimeout(r, 200));
      window.dispatchEvent(new Event('afterprint'));
      const c = document.getElementById('print-only-container');
      return { at, after: { shown: c.style.display, empty: c.innerHTML === '', page: document.getElementById('bc-print-page').textContent } };
    });
    check('C2 Print: the sheet alone goes to the printer on A4 portrait; afterwards the page is back as it was', pr.at && pr.at.shown === 'block' && pr.at.sheet && pr.at.vessel === 'KASHIMASAN' && pr.at.portrait && pr.after.shown === 'none' && pr.after.empty && pr.after.page === '', pr);
  });

  await scenario('C3 an archived supply', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    await A.page.evaluate(() => { const sel = document.getElementById('sr-month'); sel.value = sel.options[1].value; sel.dispatchEvent(new Event('change')); document.querySelector('#saved-records-list .sr-bc-btn').click(); });
    const s = await sheet(A.page);
    check('C3 the checklist of last month\'s supply: its vessel, its one BDN, its barge', s && s.rows[11][2] === 'GREEN SARITA' && s.rows[12][2] === '10527' && s.rows[13][2] === 'FNSA 11', s && s.rows.slice(11));
  });

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
