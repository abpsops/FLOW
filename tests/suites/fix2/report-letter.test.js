/* Monthly Report (Excel + PDF): the letter top and the signature bottom.
   (1 Dec 2026: "instead of FLOW supply report … like the first screenshot on the top and in the bottom, and KFK the fourth one")
   • FUJ Only → Date : 01ST DECEMBER 2026 / To, The Harbour Master, Port of Fujairah /
     BUNKER SUPPLY AT FUJAIRAH OFFSHORE ANCHORAGE / <MONTH> YEAR <yyyy>
   • KFK Only and All Ports → MONTHLY BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11 /
     Please find below the Bunkering Report of our Barges – MT FNSA 10 & FNSA 11 for the Month of NOV 2026: -
   • below the table: Total (orange), then Signature / Name: ALTAF SIDDIQUI / Title: OPERATION MANAGER
   • the PDF: landscape A4 on the GPS Bunkers letterhead — the logo on the first page, the footer band
     (full width) on the last; up to 30 supplies on one page, more: 22 on the first, then 30 a page
   • the archive PDF keeps the FLOW layout
   node suites/fix2/report-letter.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const U = require('../r3/util.js');
const H = U.H;

let pass = 0, fail = 0;
function check(name, cond, info) {
  if (cond) pass++; else fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const T1 = U.thisMonthIso(300), T2 = U.thisMonthIso(200);
const R1 = { id: 'r1', checklistUid: 'c1', vessel: 'VITORIA', areaCode: 'FUJ-A', area: 'FUJ A', dateStr: 'x', supplyDate: T1, vlsfoAct: 697.5, mgoAct: 120, bdnV: 'BDN-1', bdnM: 'BDN-2', bdnDateV: '2026-10-30', bdnDateM: '2026-10-31', barge: 'FNSA 10', supplied: true, savedAt: T1 };
const R2 = { id: 'r2', checklistUid: 'c2', vessel: 'TIGER', areaCode: 'KFK-B', area: 'KFK B', dateStr: 'x', supplyDate: T2, vlsfoAct: 950, mgoAct: 0, bdnV: 'K/9', bdnM: '', bdnDateV: '2026-10-29', barge: 'FNSA 11', supplied: true, savedAt: T2 };
const BARGES = [
  { id: 1, name: 'FNSA 10', vrob: 3000, mrob: 300, vcap: 5000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 },
  { id: 2, name: 'FNSA 11', vrob: 3000, mrob: 300, vcap: 5000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 },
];
const seed = () => { const s = U.seedPayload({ vessels: [] }); s.state.barges = JSON.parse(JSON.stringify(BARGES)); s.state.bakedSupplyIds = {}; s.records = [R1, R2]; return s; };

(async () => {
  const browser = await H.launch();
  const db = H.createDb({ workspace: seed(), realtime: false });
  const A = await U.open(browser, db, 'user-operator'); await U.helpers(A);
  await A.page.evaluate(() => { window.__dialogs = []; window.alert = m => window.__dialogs.push('alert:' + m); try { flowWelcomeGo('dashboard'); } catch (e) {} });
  const xl = port => A.page.evaluate(async port => {
    const d = _parseDateLocal(_savedSupplies[0].supplyDate);
    showPage('reports'); try { openMonthlyReport(); } catch (e) {}
    setReportMode('month'); setReportPort(port);
    document.getElementById('report-month').value = String(d.getMonth()); document.getElementById('report-year').value = String(d.getFullYear());
    let got = null, name = ''; const orig = _flowSaveOrShareBlob; _flowSaveOrShareBlob = async (b, n) => { got = b; name = n; };
    try { await downloadMonthlyReport(null); } finally { _flowSaveOrShareBlob = orig; }
    const wb = new (await _loadExcelJS()).Workbook(); await wb.xlsx.load(await got.arrayBuffer());
    const ws = wb.getWorksheet('Supply Report'); const rows = {};
    ws.eachRow((r, n) => { rows[n] = r.values.slice(1).map(v => v == null ? '' : v.richText ? v.richText.map(x => x.text).join('') : String(v)).filter((v, i, a) => v && v !== a[i - 1]).join(' | '); }); // merged cells repeat their value
    const head = Object.keys(rows).find(n => rows[n].startsWith('S.No.'));
    const tot = Object.keys(rows).find(n => /^Total/.test(rows[n]));
    const totFill = ws.getRow(Number(tot)).getCell(2).fill;
    return { name, rows, head: Number(head), tot: Number(tot), totFill: totFill && totFill.fgColor && totFill.fgColor.argb, frozen: ws.views[0] && ws.views[0].ySplit,
      today: _rptOrdinalDate(new Date()), MONTH: _RPT_MONTHS_FULL[d.getMonth()], Mon: MO[d.getMonth()].toUpperCase(), yr: d.getFullYear(), dialogs: window.__dialogs.slice() };
  }, port);
  const pdf = port => A.page.evaluate(async port => {
    setReportPort(port);
    let html = ''; const orig = _flowExportReportPDF; _flowExportReportPDF = async h => { html = h; };
    try { await downloadMonthlyReportPDF(null); } finally { _flowExportReportPDF = orig; }
    const box = document.createElement('div'); box.innerHTML = html; document.body.appendChild(box);
    const out = { letter: (box.querySelector('.rpt-letter') || {}).innerText || '', sign: (box.querySelector('.rpt-sign') || {}).innerText || '', rows: [...box.querySelectorAll('tbody tr')].map(tr => tr.innerText.replace(/\s+/g, ' ').trim()), flow: /FLOW — Monthly Supply Report|FLOW — Bunker Planning System/.test(html),
      totBg: getComputedStyle(box.querySelector('tr.tot td')).backgroundColor };
    box.remove(); return out;
  }, port);
  const before = (rows, n) => Object.keys(rows).filter(k => Number(k) < n).map(k => rows[k]);
  const after = (rows, n) => Object.keys(rows).filter(k => Number(k) > n).map(k => rows[k]);

  // FUJ — to the Harbour Master
  const f = await xl('FUJ');
  check('L1 FUJ Excel: Date (01ST DECEMBER 2026 style), To, / The Harbour Master / Port of Fujairah, the anchorage title and <MONTH> YEAR <yyyy> above the table',
    JSON.stringify(before(f.rows, f.head)) === JSON.stringify(['Date : ' + f.today, 'To,', 'The  Harbour Master', 'Port of Fujairah', 'BUNKER SUPPLY AT  FUJAIRAH OFFSHORE ANCHORAGE', f.MONTH + ' YEAR ' + f.yr]) && f.head === 9 && f.frozen === 9, f);
  check('L1 FUJ Excel: FUJ supplies only; no "FLOW Supply Report"', f.rows[10] && /VITORIA/.test(f.rows[10]) && !Object.values(f.rows).some(r => /TIGER|FLOW Supply Report|Generated/.test(r)), f.rows);
  check('L1 FUJ Excel: Total row in orange, then Signature / Name / Title', f.tot === 11 && /^Total \| 697\.5 \| 120$/.test(f.rows[f.tot]) && f.totFill === 'FFF8CBAD' && JSON.stringify(after(f.rows, f.tot)) === JSON.stringify(['Signature :', 'Name : | ALTAF  SIDDIQUI', 'Title   : | OPERATION MANAGER']), { tot: f.rows[f.tot], fill: f.totFill, after: after(f.rows, f.tot) });
  // KFK
  const k = await xl('KFK');
  check('L2 KFK Excel: MONTHLY BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11 and the sentence for the month above the table',
    JSON.stringify(before(k.rows, k.head)) === JSON.stringify(['MONTHLY BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11', 'Please find below the Bunkering Report of our Barges – MT FNSA 10 & FNSA 11 for the Month of ' + k.Mon + ' ' + k.yr + ': -']) && k.head === 6, k);
  check('L2 KFK Excel: KFK supplies only, Total, signature', /TIGER/.test(k.rows[7]) && !Object.values(k.rows).some(r => /VITORIA/.test(r)) && /^Total \| 950 \| 0$/.test(k.rows[k.tot]) && after(k.rows, k.tot).length === 3, k.rows);
  // All ports
  const a = await xl('ALL');
  check('L3 All Ports Excel: the KFK-style top, both ports\' supplies', /^MONTHLY BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11$/.test(a.rows[2]) && a.head === 6 && /VITORIA/.test(a.rows[7]) && /TIGER/.test(a.rows[8]) && /^Total \| 1647\.5 \| 120$/.test(a.rows[a.tot]), a.rows);
  // PDF
  const pf = await pdf('FUJ'), pk = await pdf('KFK');
  check('L4 FUJ PDF: the Harbour Master top, Total in orange, the signature; no FLOW title or footer',
    /Date : \d\d(ST|ND|RD|TH) [A-Z]+ \d{4}/.test(pf.letter) && /To,\s+The\s+Harbour Master\s+Port of Fujairah/.test(pf.letter) && /BUNKER SUPPLY AT\s+FUJAIRAH OFFSHORE ANCHORAGE/.test(pf.letter) && /[A-Z]+ YEAR \d{4}/.test(pf.letter)
      && /^Total 697\.5 MT 120 MT$/.test(pf.rows[pf.rows.length - 1]) && / Fujairah Anchorage$/.test(pf.rows[0]) && !/FUJ A/.test(pf.rows[0]) && pf.totBg === 'rgb(248, 203, 173)' && /Signature :\s+Name :\s+ALTAF\s+SIDDIQUI\s+Title\s+:\s+OPERATION MANAGER/.test(pf.sign) && !pf.flow, pf);
  check('L4 the Port column has the anchorage name only (KFK B → Khor Fakkan Berth)', / Khor Fakkan Berth$/.test(pk.rows[0]) && !/KFK B/.test(pk.rows[0]), pk.rows);
  check('L4 KFK PDF: the monthly bunkering report top', /MONTHLY BUNKERING REPORT OF MT FNSA 10 & MT FNSA 11\s+Please find below the Bunkering Report of our Barges – MT FNSA 10 & FNSA 11 for the Month of [A-Z]{3} \d{4}: -/.test(pk.letter) && /ALTAF/.test(pk.sign) && !pk.flow, pk);
  const misc = await A.page.evaluate(() => ({
    ord: [2, 1, 3, 11, 12, 13, 21, 22, 23, 31].map(n => _rptOrdinalDate(new Date(2026, 9, n))),
    arch: /FLOW — Monthly Supply Report/.test(_flowReportPDFHTML({ rows: [{ vessel: 'X', dateStr: 'd', v: 1, m: 0, barge: 'B', port: 'P' }], totV: 1, totM: 0, badge: 'b', metaLines: [] })),
  }));
  check('L5 the date reads 02ND / 01ST / 03RD / 11TH / 12TH / 13TH / 21ST / 22ND / 23RD / 31ST OCTOBER 2026', JSON.stringify(misc.ord) === JSON.stringify(['02ND', '01ST', '03RD', '11TH', '12TH', '13TH', '21ST', '22ND', '23RD', '31ST'].map(s => s + ' OCTOBER 2026')), misc.ord);
  check('L5 the archive PDF keeps the FLOW layout', misc.arch);
  // The PDF itself: landscape A4 on the GPS Bunkers letterhead, page after page
  const many = seed(); many.records = Array.from({ length: 36 }, (_, i) => Object.assign({}, R1, { id: 'm' + i, checklistUid: 'cm' + i, vessel: 'VESSEL ' + i, supplyDate: T1, savedAt: T1 }));
  const db2 = H.createDb({ workspace: many, realtime: false });
  const B = await U.open(browser, db2, 'user-operator'); await U.helpers(B);
  const pdfB64 = await B.page.evaluate(async () => {
    try { flowWelcomeGo('dashboard'); } catch (e) {}
    const d = _parseDateLocal(_savedSupplies[0].supplyDate);
    showPage('reports'); try { openMonthlyReport(); } catch (e) {} setReportMode('month'); setReportPort('FUJ');
    document.getElementById('report-month').value = String(d.getMonth()); document.getElementById('report-year').value = String(d.getFullYear());
    let got = null; const o = _flowSaveOrShareBlob; _flowSaveOrShareBlob = async (bl, n) => { got = { bl, n }; return true; };
    try { await downloadMonthlyReportPDF(null); } finally { _flowSaveOrShareBlob = o; }
    const u = new Uint8Array(await got.bl.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return { name: got.n, b64: btoa(s), logo: _GPS_LETTERHEAD.logo.src.length > 20000 && _GPS_LETTERHEAD.footer.left.src.length > 20000 && _GPS_LETTERHEAD.footer.right.src.length > 20000 && _GPS_LETTERHEAD.footer.logo.src.length > 2000 };
  });
  const pdfTxt = Buffer.from(pdfB64.b64, 'base64').toString('latin1');
  const pages = (pdfTxt.match(/\/Type \/Page\b(?!s)/g) || []).length;
  const land = (pdfTxt.match(/\/MediaBox \[0 0 841\.8\d* 595\.27\d*\]/g) || []).length;
  const imgs = (pdfTxt.match(/\/Subtype \/Image/g) || []).length;
  check('L6 the Monthly Report PDF is landscape A4: 36 supplies on 2 pages (22 + 14)', /^FLOW_Report_[A-Z][a-z]{2}_\d{4}_FUJ\.pdf$/.test(pdfB64.name) && pages === 2 && land === pages && imgs >= pages && pdfB64.logo, { name: pdfB64.name, pages, land, imgs, logo: pdfB64.logo });
  const lay = await B.page.evaluate(() => {
    const mk = n => Array.from({ length: n }, (_, i) => ({ vessel: 'V' + (i + 1), v: 100, m: 0, bdnV: 'B', bdnDateV: { text: 'd' }, bdnDateM: { text: '' }, barge: 'FNSA 10', port: 'FUJ A' }));
    const L = _rptLetter({ mode: 'month', mon: 10, yr: 2026 }, 'FUJ', []);
    const pagesOf = n => _flowLetterheadPagesHTML({ rows: mk(n), totV: n * 100, totM: 0, letter: L, sign: _RPT_SIGN }).map(h => {
      const b = document.createElement('div'); b.innerHTML = h;
      return { rows: b.querySelectorAll('tbody tr:not(.tot)').length, first: b.querySelector('tbody tr td') ? b.querySelector('tbody tr td').textContent : '', logo: !!b.querySelector('img[src="' + _GPS_LETTERHEAD.logo.src + '"]'), footer: !!b.querySelector('.rpt-footer'), letter: !!b.querySelector('.rpt-letter'), total: !!b.querySelector('tr.tot'), sign: !!b.querySelector('.rpt-sign'), head: !!b.querySelector('thead') };
    });
    return { chunks: [1, 29, 30, 31, 52, 53, 75].map(n => _lhChunks(n).join('+')), p30: pagesOf(30), p36: pagesOf(36), p75: pagesOf(75) };
  });
  check('L7 up to 30 supplies on one page; more: the first page ends after the 22nd, the next pages take 30 each', JSON.stringify(lay.chunks) === JSON.stringify(['1', '29', '30', '22+9', '22+30', '22+30+1', '22+30+23']), lay.chunks);
  const one = lay.p30[0];
  check('L7 30 supplies: one page with the logo, the letter, the 30 rows, the Total, the signature and the footer band', lay.p30.length === 1 && one.rows === 30 && one.logo && one.letter && one.total && one.sign && one.footer, lay.p30);
  const p = lay.p75;
  check('L7 75 supplies: logo + letter on the first page only, footer + Total + signature on the last only, the 23rd starts page 2, header row on every page',
    p.length === 3 && p[0].logo && p[0].letter && !p[0].footer && !p[0].total && p[0].rows === 22 && !p[1].logo && !p[1].footer && p[1].first === '23' && p[1].rows === 30 && !p[2].logo && p[2].footer && p[2].total && p[2].sign && p[2].rows === 23 && p.every(x => x.head), p);
  // the page itself (7 Dec 2026): logo alone at the top left, the letter under it, room to sign,
  // a smaller footer, and 30 rows + all of it inside one landscape page, for FUJ and KFK
  const fit = await B.page.evaluate(async () => {
    const mk = n => Array.from({ length: n }, (_, i) => ({ vessel: 'CMA CGM WADI DUKA ' + i, v: 100, m: 12, bdnV: 'FN/100', bdnM: 'FN/M/1', bdnDateV: { text: '01 Nov 2026' }, bdnDateM: { text: '01 Nov 2026' }, barge: 'FNSA 10', port: 'FUJ A' }));
    const out = {};
    for (const port of ['FUJ', 'KFK']) {
      const L = _rptLetter({ mode: 'month', mon: 10, yr: 2026 }, port, []);
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:1123px'; document.body.appendChild(box);
      box.innerHTML = _flowLetterheadPagesHTML({ rows: mk(30), totV: 1, totM: 1, letter: L, sign: _RPT_SIGN })[0];
      await Promise.all([...box.querySelectorAll('img')].map(im => im.complete ? 0 : new Promise(r => im.onload = r)));
      const pg = box.querySelector('.lhp'); pg.style.height = 'auto';
      const R = el => el.getBoundingClientRect(), logo = R(box.querySelector('.rpt-logo')), table = R(box.querySelector('table'));
      const firstText = [...box.querySelectorAll('.rpt-letter div')].filter(d => /To,|MONTHLY BUNKERING/.test(d.textContent) && !d.querySelector('div')).map(R)[0];
      const sign = box.querySelector('.rpt-sign > div'), foot = R(box.querySelector('.rpt-footer')), fimgs = [...box.querySelectorAll('.rpt-footer img')].map(R);
      out[port] = { height: R(pg).height, logoLeft: Math.round(logo.left - R(pg).left), letterBelowLogo: firstText && firstText.top >= logo.bottom - 1, tableBelow: table.top >= logo.bottom, signRoom: R(sign).height, footH: foot.height, footW: foot.width, footLeft: Math.round(fimgs[0].left - R(pg).left), footRight: Math.round(R(pg).right - fimgs[2].right), footImgs: fimgs.length, sameH: fimgs.every(r => Math.abs(r.height - foot.height) < 1) };
      box.remove();
    }
    return out;
  });
  check('L8 one page holds 30 rows with the letter, Total, signature and footer (FUJ and KFK)', fit.FUJ.height <= 794 && fit.KFK.height <= 794, fit);
  check('L8 the logo alone at the top left; "To, / The Harbour Master" (KFK: the title) under it; room to sign; a smaller footer', ['FUJ', 'KFK'].every(k => fit[k].logoLeft === 24 && fit[k].letterBelowLogo && fit[k].tableBelow && fit[k].signRoom >= 36 && fit[k].footH <= 70), fit);
  check('L9 the footer band fills the page width (English block at the left edge, Arabic block at the right edge, the round logo between), thin, nothing stretched', ['FUJ', 'KFK'].every(k => fit[k].footImgs === 3 && fit[k].footLeft === 24 && fit[k].footRight === 24 && fit[k].footW >= 1070 && fit[k].sameH), fit);
  const errsB = U.realErrors(B);
  await B.ctx.close();
  const errs = U.realErrors(A).concat(errsB);
  check('no page errors', errs.length === 0, errs.slice(0, 3));
  await A.ctx.close(); await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
