/* Date pickers after the year changes.
   (1 Jan 2027: "in mobile my calendar in vessel nominations is not working — I can't add a date in
   actual and laycan")
   Every picker was given its earliest date as the text '2026-01-01'. flatpickr reads such a text
   with the picker's own display format ('j M Y'): it took "20" as the day and the CURRENT year, so
   from 1 January 2027 every day before 20 January 2027 was blocked (on a phone and on a computer).
   • the earliest date of every picker is 1 January 2026, whatever the year is
   • on a phone: Nominated Laycan takes a range and Actual ETA a date in the first days of January
   • the same on a computer
   • a day that cannot be picked looks it (greyed, struck through)
   node suites/fix2/date-pickers.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const H = require(path.join(__dirname, '..', '..', 'harness', 'harness.js'));
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const VESSEL = { nomUid: 'n1', name: 'ALPHA', type: 'VLSFO', qty: 500, mgo: 0, eta: '', lc: '', imo: '', area: 'FUJ-A', spec: '', agent: '', manifold: '', remarks: '', paq: 'no', bargeId: '' };
const PHONE = { viewport: { width: 390, height: 844 }, context: { hasTouch: true, isMobile: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36' } };
// the point of a day of the open calendar (by its label), and whether a tap there reaches it
const dayAt = (page, label) => page.evaluate((label) => {
  const c = document.querySelector('.flatpickr-calendar.open'); if (!c) return null;
  const d = c.querySelector('.flatpickr-day[aria-label="' + label + '"]'); if (!d) return null;
  const r = d.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
  return { x, y, onTop: document.elementFromPoint(x, y) === d, blocked: d.classList.contains('flatpickr-disabled') };
}, label);

// bring the open calendar into view, as a user does when it opens low on the screen (the page scrolls smoothly: wait for it)
const showCal = async (page) => { await page.evaluate(() => { const c = document.querySelector('.flatpickr-calendar.open'); if (c) c.scrollIntoView({ block: 'center', behavior: 'instant' }); }); await page.waitForTimeout(500); };

(async () => {
  const browser = await H.launch();
  const YEAR = new Date().getFullYear();
  // the first days of the year that is running — the days the fault blocked
  const D5 = 'January 5, ' + YEAR, D7 = 'January 7, ' + YEAR;
  for (const [tag, opts] of [['P1 phone', PHONE], ['P2 computer', {}]]) {
    const db = H.createDb({ workspace: U.seedPayload({ vessels: [VESSEL] }), realtime: false });
    const A = await U.open(browser, db, 'user-operator', opts); await U.helpers(A);
    const page = A.page, touch = !!opts.context;
    const press = async (p) => { if (touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); await page.waitForTimeout(300); };
    const id = await page.evaluate(() => { try { flowWelcomeGo('dashboard'); } catch (e) {} showPage('nominations'); return document.querySelector('.vcard[id^="vessel-"]').id.replace('vessel-', ''); });
    const toJan = () => page.evaluate((y) => { const fp = document.querySelector('.flatpickr-calendar.open') && [..._allFp()].find(f => f.isOpen); if (fp) fp.jumpToDate(new Date(y, 0, 1)); }, YEAR);
    await page.evaluate(() => { window._allFp = () => Object.values(_lcPickers).concat(Object.values(_etaPickers)); });
    // Nominated Laycan: tap the field, then two days
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), '#v' + id + '-lc'); await page.waitForTimeout(300);
    if (touch) await page.tap('#v' + id + '-lc'); else await page.click('#v' + id + '-lc');
    await page.waitForTimeout(400); await toJan(); await showCal(page);
    const lc0 = await page.evaluate((id) => { const fp = _lcPickers[id], m = fp && fp.config.minDate; return { open: !!fp && fp.isOpen, min: m ? [m.getFullYear(), m.getMonth(), m.getDate()] : null }; }, id);
    const a = await dayAt(page, D5), b = await dayAt(page, D7);
    check(tag + ': the laycan calendar opens and its earliest date is 1 January 2026 (not a day of the running year)', lc0.open && JSON.stringify(lc0.min) === '[2026,0,1]', lc0);
    check(tag + ': 5 and 7 January ' + YEAR + ' can be picked (not blocked, nothing lies over them)', a && b && !a.blocked && !b.blocked && a.onTop && b.onTop, { a, b });
    if (a && b) { await press(a); await press(await dayAt(page, D7) || b); }
    const lc = await page.evaluate((id) => document.getElementById('v' + id + '-lc').value, id);
    check(tag + ': the two taps give the laycan "5-7 Jan ' + YEAR + '"', lc === '5-7 Jan ' + YEAR, lc);
    // Actual ETA: tap the field, then a day
    await page.evaluate(() => { try { Object.values(_lcPickers).forEach(f => f.close()); } catch (e) {} });
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), '#v' + id + '-eta'); await page.waitForTimeout(300);
    if (touch) await page.tap('#v' + id + '-eta'); else await page.click('#v' + id + '-eta');
    await page.waitForTimeout(400); await toJan(); await showCal(page);
    const e0 = await page.evaluate((id) => { const fp = _etaPickers[id], m = fp && fp.config.minDate; return { open: !!fp && fp.isOpen, min: m ? [m.getFullYear(), m.getMonth(), m.getDate()] : null }; }, id);
    const e = await dayAt(page, D5);
    if (e && !e.blocked) await press(e);
    const etaV = await page.evaluate((id) => document.getElementById('v' + id + '-eta').value, id);
    check(tag + ': the ETA calendar opens (earliest date 1 January 2026) and a tap on 5 January gives the ETA', e0.open && JSON.stringify(e0.min) === '[2026,0,1]' && e && !e.blocked && e.onTop && new RegExp('^0?5 Jan ' + YEAR + ' \\d{2}:\\d{2}$').test(etaV), { e0, e, etaV });
    if (!touch) {
      // the other pickers of the app carry the same earliest date
      const others = await page.evaluate(async () => {
        const min = fp => { const m = fp && fp.config.minDate; return m ? [m.getFullYear(), m.getMonth(), m.getDate()] : null; };
        try { Object.values(_etaPickers).forEach(f => f.close()); } catch (e) {}
        showPage('reports'); openReportFromPicker(); openReportToPicker(); const r = [min(_reportFromPicker), min(_reportToPicker)]; _reportFromPicker.close(); _reportToPicker.close();
        showPage('bargetracking'); openBtrFromPicker(); openBtrToPicker(); r.push(min(_btrFromPicker), min(_btrToPicker)); _btrFromPicker.close(); _btrToPicker.close();
        return r; });
      check('P2 the report and barge tracking date pickers start on 1 January 2026 too', others.length === 4 && others.every(m => JSON.stringify(m) === '[2026,0,1]'), others);
      // a day before the earliest date is blocked — and looks it
      const look = await page.evaluate((id) => { showPage('nominations'); openLaycanPicker(id); const fp = _lcPickers[id]; fp.jumpToDate(new Date(2026, 0, 1));
        const c = fp.calendarContainer, off = c.querySelector('.flatpickr-day.flatpickr-disabled'), on = c.querySelector('.flatpickr-day:not(.flatpickr-disabled):not(.prevMonthDay):not(.nextMonthDay)');
        const cs = x => x ? { op: getComputedStyle(x).opacity, line: getComputedStyle(x).textDecorationLine, label: x.getAttribute('aria-label') } : null; const r = { off: cs(off), on: cs(on) }; fp.close(); return r; }, id);
      check('P2 a day before 1 January 2026 is blocked and shown greyed and struck through; a day that can be picked is not', look.off && /December \d+, 2025/.test(look.off.label) && Number(look.off.op) < 0.5 && look.off.line === 'line-through' && look.on && look.on.op === '1' && look.on.line === 'none', look);
    }
    const errs = U.realErrors(A);
    check(tag + ': no page errors', errs.length === 0, errs.slice(0, 3));
    await A.ctx.close();
  }
  await browser.close();
  console.log(`\ndate-pickers: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
