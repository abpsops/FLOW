/* Calling Instructions PDF — laid out as Word lays out the GPS templates.
   (8 Dec 2026: "the logo in CI should be in the corner and the address well aligned, and I need
   the same text format and design as the Word format")
   • the letterhead logo — a picture pushed right with a long run of spaces — sits at the right
     margin; the address lines (right-aligned) end at the right margin
   • the template's own fonts: FLOW's app font (harbour skin) no longer replaces them, and a
     paragraph that names no style gets the default style's font (Normal = Century), as in Word
   • line spacing as Word: "single" = the font's own line height (9 pt Century → 10.8 pt lines),
     an empty line is as tall as its paragraph mark, "at least 12 pt" = 12 pt (not size + 12 pt),
     a run of only spaces in a bigger font does not make its line taller
   • Tahoma (Windows only) is drawn with its look-alike at Tahoma's widths
   node suites/fix2/calling-pdf-word.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const U = require('../r3/util.js');
const H = U.H;
const JSZip = require('jszip');

let pass = 0, fail = 0;
function check(name, cond, info) {
  if (cond) pass++; else fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const S9 = '<w:sz w:val="18"/><w:szCs w:val="18"/>';
const BLUE = '<w:color w:val="365F91"/>';
const run = (t, rpr) => `<w:r><w:rPr>${rpr || ''}</w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`;
const para = (ppr, runs, mark) => `<w:p><w:pPr>${ppr || ''}<w:rPr>${mark || ''}</w:rPr></w:pPr>${runs || ''}</w:p>`;
const LOGO = `<w:r><w:rPr>${S9}</w:rPr><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1565564" cy="1205345"/><wp:docPr id="1" name="Picture 1"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Picture 1"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1565564" cy="1205345"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
const LONG = 'Kindly advise us vessels ETA and after give FIRM notices basis 96/72/48/36/24/12 HRS to our common mail id at operations and the name of the local agent, the purpose of call and the duration of stay.';
const TAHOMA = 'Vessels to drop anchor only at allocated anchorage area and not to drop anchor at prohibited area or passing through prohibited areas may cause heavy fines as per port regulation.';
const BODY =
  para('<w:ind w:left="720" w:firstLine="720"/>', run(' '.repeat(131), BLUE + S9) + LOGO + run(' '.repeat(93), BLUE + S9), BLUE + S9) +
  ['Gulf Petrol Supplies LLC (Bunkers)', '(A Fujairah National Group Company)', 'P.O. Box 121, Fujairah, U.A.E'].map(t => para('<w:ind w:left="6480"/><w:jc w:val="right"/>', run(t, BLUE + S9), BLUE + S9)).join('') +
  para('', '', S9) +                                                                        // EMPTY9
  para('<w:jc w:val="both"/>', run('LONG9 ' + LONG, BLUE + S9), S9) +                       // LONG9 (no rFonts → Normal = Century)
  para('<w:spacing w:line="240" w:lineRule="atLeast"/><w:jc w:val="both"/>', run(' ', BLUE + S9), S9) + // ATLEAST
  para('<w:jc w:val="both"/>', run('TAHOMA ' + TAHOMA, '<w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma"/><w:color w:val="C00000"/>' + S9), S9) +
  para('<w:jc w:val="both"/>', run('SPACE12 We will be supplying bunkers', BLUE + S9) + run(' ', '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/>') + run('to your vessel.', BLUE + S9), S9);
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="200" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Century" w:eastAsia="Calibri" w:hAnsi="Century" w:cs="Times New Roman"/><w:color w:val="000000"/></w:rPr></w:style></w:styles>`;
// a 4×3 PNG (red) for the logo
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEklEQVR4nGP4z8CAB+GVZGQAAOs9B/l4BrHCAAAAAElFTkSuQmCC', 'base64');
async function templateB64() {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdSt" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>');
  z.file('word/styles.xml', STYLES);
  z.file('word/media/image1.png', PNG);
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${BODY}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return (await z.generateAsync({ type: 'nodebuffer' })).toString('base64');
}

(async () => {
  const browser = await H.launch();
  const db = H.createDb({ workspace: U.seedPayload({}), realtime: false }); db.cdnLog = [];
  const A = await U.open(browser, db, 'user-operator');
  try {
    await U.helpers(A);
    const b64 = await templateB64();
    const r = await A.page.evaluate(async (b64) => {
      try { flowWelcomeGo('dashboard'); } catch (e) {}
      const docx = await _ciLoadDocxPreview();
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-100000px;top:0;background:#fff'; document.body.appendChild(box);
      const pages = await _ciLayoutDocx(docx, _base64ToAb(b64), box);
      const art = pages[0].querySelector('article'), ar = art.getBoundingClientRect();
      const cs = getComputedStyle(art), right = ar.right - (parseFloat(cs.paddingRight) || 0);
      const ps = [...art.querySelectorAll(':scope > p')];
      const byText = t => ps.find(p => (p.textContent || '').includes(t));
      const pt = px => +(px * 0.75).toFixed(2);
      const h = p => pt(p.getBoundingClientRect().height);
      const font = el => String(getComputedStyle(el).fontFamily).split(',')[0].replace(/["']/g, '').trim();
      const img = art.querySelector('img'), ir = img.getBoundingClientRect();
      const addr = ['Gulf Petrol Supplies LLC (Bunkers)', '(A Fujairah National Group Company)', 'P.O. Box 121, Fujairah, U.A.E'].map(t => { const sp = [...byText(t).querySelectorAll('span')].find(s => s.textContent.includes(t)); const rr = sp.getClientRects(); return { right: rr[rr.length - 1].right, font: font(sp) }; });
      const long9 = byText('LONG9'), sp9 = [...long9.querySelectorAll('span')].find(s => /LONG9/.test(s.textContent));
      const lines9 = [...new Set([...sp9.getClientRects()].map(x => Math.round(x.top)))].length;
      const empty9 = ps[ps.indexOf(byText('P.O. Box')) + 1];
      const atl = ps[ps.indexOf(long9) + 1];
      const tah = byText('TAHOMA'), tsp = [...tah.querySelectorAll('span')].find(s => /TAHOMA/.test(s.textContent));
      const tLines = [...new Set([...tsp.getClientRects()].map(x => Math.round(x.top)))].length;
      const c = document.createElement('canvas').getContext('2d'); c.font = '12px Tahoma';
      const tahomaW = c.measureText('Vessels to drop anchor only at allocated anchorage area').width;
      const sp12 = byText('SPACE12');
      const faces = [...document.fonts].filter(f => /tahoma/i.test(f.family)).map(f => f.sizeAdjust + ' ' + f.status);
      const out = { skin: document.documentElement.getAttribute('data-skin'), imgRight: ir.right, right, imgAlone: !/\S/.test(ps[0].textContent), logoTop: pt(ir.top - ar.top),
        addr, long9: { h: h(long9), lines: lines9, font: font(sp9), pFont: font(long9) }, empty9: { h: h(empty9), txt: empty9.textContent }, atl: { h: h(atl) },
        tah: { h: h(tah), lines: tLines, font: font(tsp) }, tahomaW, faces, sp12: h(sp12) };
      box.remove();
      const pdf = await _ciDocxToPdfBlob(new Blob([_base64ToAb(b64)])); const txt = await pdf.text();
      out.pdfPages = (txt.match(/\/Type \/Page\b(?!s)/g) || []).length; out.creator = (/\/Creator \(([^)]*)\)/.exec(txt) || [])[1] || '';
      return out;
    }, b64);
    check('(the harbour skin is on, as for the users)', r.skin === 'harbour', r.skin);
    check('the letterhead logo (a picture pushed right with spaces) ends at the right margin, on a line of its own', Math.abs(r.imgRight - r.right) <= 1.5 && r.imgAlone, { imgRight: r.imgRight, right: r.right });
    check('the address lines are right-aligned to the right margin, in Century (the template\'s Normal style)', r.addr.every(a => Math.abs(a.right - r.right) <= 1.5 && a.font === 'Century'), { addr: r.addr, right: r.right });
    check('a paragraph naming no style is in the default style\'s font (Century) — not FLOW\'s app font, not the document default (Calibri)', r.long9.font === 'Century' && r.long9.pFont === 'Century', r.long9);
    check('9 pt Century lines are 10.8 pt apart, as in Word (not 9 pt, not 12 pt)', r.long9.lines >= 2 && Math.abs(r.long9.h - 10.8 * r.long9.lines) < 0.3, r.long9);
    check('an empty line with a 9 pt paragraph mark is 10.8 pt tall (not the style\'s 11 pt size)', r.empty9.txt === '' && Math.abs(r.empty9.h - 10.8) < 0.3, r.empty9);
    check('"at least 12 pt" line spacing gives a 12 pt line (not 9 + 12 = 21 pt)', Math.abs(r.atl.h - 12) < 0.3, r.atl);
    check('a run of only spaces in a 12 pt font does not make its 9 pt line taller', Math.abs(r.sp12 - 10.8) < 0.3, r.sp12);
    check('Tahoma is drawn with its look-alike at Tahoma\'s widths (Open Sans at 95.1%), Tahoma line spacing (1.207×)', r.tah.font === 'Tahoma' && r.faces.length >= 1 && r.faces.every(f => /^95\.1% loaded/.test(f)) && Math.abs(r.tahomaW - 297.2) < 6 /* Tahoma 297.2 px; Chromium builds shape a little differently (CI: 293); plain Open Sans would be ~312, DejaVu ~339 */ && Math.abs(r.tah.h - 9 * 1.207 * r.tah.lines) < 0.4 && (db.cdnLog || []).some(u => /open-sans-latin-400-normal\.woff2/.test(u)), { tah: r.tah, w: r.tahomaW, faces: r.faces });
    check('the PDF: one A4 page, made by PDF maker r6', r.pdfPages === 1 && /PDF r6/.test(r.creator), { pages: r.pdfPages, creator: r.creator });
    const errs = U.realErrors(A);
    check('no page errors', errs.length === 0, errs.slice(0, 3));
  } catch (e) { check('threw', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
  await A.ctx.close();
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
