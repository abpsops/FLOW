/* Supply order set by hand on the schedule (No. column).
   (30 Nov 2026: "an option to number it manually so we can edit and get the email schedule accordingly")
   • clicking a vessel's No. and typing N puts it at place N; the others keep their order around it
   • the barge supplies in that order: times are recalculated (a vessel due earlier waits for it)
   • the number is saved with the nomination (cloud, another device); the No. shows it was set by hand
   • empty = back to the automatic order; ↺ Reset order clears a barge's numbers; a trader cannot change it
   node suites/fix2/supply-order.test.js [appDir] */
const path = require('path');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const H = require(path.join(__dirname, '..', '..', 'harness', 'harness.js'));
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const NOW = Date.now(), HR = 3600000;
const MO = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const at = h => Math.floor((NOW + h * HR) / 60000) * 60000;
const eta = h => { const d = new Date(at(h) + 4 * HR); const p = n => String(n).padStart(2, '0'); return `${p(d.getUTCDate())} ${MO[d.getUTCMonth()]} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
const BARGES = [
  { id: 1, name: 'FNSA 10', vrob: 6000, mrob: 300, vcap: 8000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 },
  { id: 2, name: 'FNSA 11', vrob: 6000, mrob: 400, vcap: 8000, mcap: 1000, vbuf: 200, mbuf: 50, vtph: 300, mtph: 100, vrfr: 750, mrfr: 275 },
];
const vessel = (nomUid, name, h, qty, bargeId, extra) => Object.assign({ nomUid, name, imo: '', area: 'FUJ-A', type: 'VLSFO', qty, mgo: 0, spec: 'ISO 8217:2010', agent: 'AG', manifold: 'VESSEL MANIFOLD', remarks: '', lc: '', eta: eta(h), paq: 'no', bargeId: String(bargeId), refuelChk: false, rfv: 0, rfm: 0, rfvr: 750, rfmr: 275 }, extra || {});
// FNSA 10: AL SHAHEEN +10h, JIAOLONG +30h, STI +60h; FNSA 11: VILA +20h
const SHIPS = () => [vessel('n1', 'AL SHAHEEN', 10, 300, 1), vessel('n2', 'VILA DO CONDE', 20, 500, 2), vessel('n3', 'JIAOLONG', 30, 1000, 1), vessel('n4', 'STI ESLES', 60, 380, 1)];
function seed(vessels) {
  const s = U.seedPayload({ vessels });
  s.state.barges = JSON.parse(JSON.stringify(BARGES));
  s.state.calcParams = { hoseHrs: 6, travelHrs: 1 };
  return s;
}

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid) => { const a = await U.open(browser, db, uid); await U.helpers(a); await a.page.evaluate(() => { window.__alerts = []; window.__prompt = null; window.alert = m => window.__alerts.push(String(m)); window.confirm = () => true; window.prompt = () => window.__prompt; }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const errs = [].concat(...apps.map(a => U.realErrors(a)));
    check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  const generate = page => page.evaluate(async () => { showPage('schedule'); calculate(); await new Promise(r => setTimeout(r, 300)); await _waitForSaveIdle(); });
  const state = page => page.evaluate(() => ({
    order: _lastSched.map(x => x.sno + ' ' + x.name),
    t: Object.fromEntries(_lastSched.map(x => [x.name, { start: new Date(x.bargeStart).getTime(), etc: new Date(x.etc).getTime(), manual: !!x.manualNo }])),
    rows: [...document.querySelectorAll('#voy-tab-1 tbody tr')].map(r => r.querySelector('td.sno').textContent.trim() + ' ' + r.querySelectorAll('td')[2].textContent.trim()),
    manualCells: [...document.querySelectorAll('.voy-sno.is-manual')].map(e => e.textContent.trim()),
  }));
  const setNo = (page, name, ans) => page.evaluate(async ([name, ans]) => {
    window.__prompt = ans;
    const row = [...document.querySelectorAll('.voy-tbl tbody tr')].find(r => r.textContent.includes(name));
    row.querySelector('.voy-sno').click();
    await new Promise(r => setTimeout(r, 300)); await _waitForSaveIdle();
  }, [name, ans]);
  const cloudSeq = db => Object.fromEntries((U.row(db).payload.state.vessels || []).map(v => [v.name, v.seqNo === undefined ? null : v.seqNo]));

  await scenario('S1 set the supply order by hand', async (openT) => {
    const db = H.createDb({ workspace: seed(SHIPS()), realtime: false });
    const A = await openT(db, 'user-operator');
    await generate(A.page);
    const s0 = await state(A.page);
    check('S1 (automatic order by ETA)', JSON.stringify(s0.order) === JSON.stringify(['1 AL SHAHEEN', '2 VILA DO CONDE', '3 JIAOLONG', '4 STI ESLES']) && s0.t['AL SHAHEEN'].start === at(10), s0);
    await setNo(A.page, 'JIAOLONG', '1');
    const s1 = await state(A.page);
    check('S1 JIAOLONG typed as No. 1 is No. 1; the others keep their order after it', JSON.stringify(s1.order) === JSON.stringify(['1 JIAOLONG', '2 AL SHAHEEN', '3 VILA DO CONDE', '4 STI ESLES']), s1.order);
    check('S1 FNSA 10 supplies in that order: JIAOLONG at its ETA, AL SHAHEEN (due earlier) waits for it (+ travel)', s1.t['JIAOLONG'].start === at(30) && s1.t['AL SHAHEEN'].start === s1.t['JIAOLONG'].etc + HR && s1.t['VILA DO CONDE'].start === at(20), s1.t);
    check('S1 the FNSA 10 table follows it; its No. shows it was set by hand', JSON.stringify(s1.rows) === JSON.stringify(['1 JIAOLONG', '2 AL SHAHEEN', '4 STI ESLES']) && JSON.stringify(s1.manualCells) === JSON.stringify(['1']), s1);
    check('S1 saved with the nomination', cloudSeq(db)['JIAOLONG'] === 1 && cloudSeq(db)['AL SHAHEEN'] === null, cloudSeq(db));
    await setNo(A.page, 'STI ESLES', '2');
    const s2 = await state(A.page);
    check('S1 a second one: STI ESLES typed as 2 goes to place 2', JSON.stringify(s2.order) === JSON.stringify(['1 JIAOLONG', '2 STI ESLES', '3 AL SHAHEEN', '4 VILA DO CONDE']), s2.order);
    const B = await openT(db, 'user-operator2');
    await generate(B.page);
    const b = await state(B.page);
    check('S1 another device plans the same order', JSON.stringify(b.order) === JSON.stringify(s2.order), b.order);
    await setNo(A.page, 'JIAOLONG', '');
    await setNo(A.page, 'STI ESLES', '');
    const s3 = await state(A.page);
    check('S1 empty = back to the automatic order (and no number saved)', JSON.stringify(s3.order) === JSON.stringify(s0.order) && s3.manualCells.length === 0 && cloudSeq(db)['JIAOLONG'] === null && cloudSeq(db)['STI ESLES'] === null, { order: s3.order, cloud: cloudSeq(db) });
    await setNo(A.page, 'JIAOLONG', 'abc');
    const s4 = await A.page.evaluate(() => window.__alerts.slice());
    check('S1 not a number: says so, nothing changes', s4.some(a => /Type a number/.test(a)) && cloudSeq(db)['JIAOLONG'] === null, s4);
  });

  await scenario('S4 reset the order', async (openT) => {
    const db = H.createDb({ workspace: seed(SHIPS()), realtime: false });
    const A = await openT(db, 'user-operator');
    await generate(A.page);
    const btns = () => A.page.evaluate(() => ({ b1: !!document.querySelector('#voy-tab-1 .voy-reset-order'), b2: !!document.querySelector('#voy-tab-2 .voy-reset-order') }));
    const r0 = await btns();
    check('S4 no Reset order while nothing is set by hand', !r0.b1 && !r0.b2, r0);
    await setNo(A.page, 'JIAOLONG', '1');
    await setNo(A.page, 'VILA DO CONDE', '2');
    const r1 = await btns();
    check('S4 each barge with a number set by hand shows ↺ Reset order', r1.b1 && r1.b2, r1);
    await A.page.evaluate(async () => { window.__confirms = []; window.confirm = m => { window.__confirms.push(String(m)); return true; }; document.querySelector('#voy-tab-1 .voy-reset-order').click(); await new Promise(r => setTimeout(r, 300)); await _waitForSaveIdle(); });
    const s = await state(A.page), r2 = await btns(), conf = await A.page.evaluate(() => window.__confirms.slice());
    check('S4 Reset order on FNSA 10 (asked first) puts FNSA 10 back by ETA; FNSA 11 keeps its number', /Reset the supply order of FNSA 10\?/.test(conf[0] || '') && /JIAOLONG/.test(conf[0]) && cloudSeq(db)['JIAOLONG'] === null && cloudSeq(db)['VILA DO CONDE'] === 2 && s.t['AL SHAHEEN'].start === at(10) && s.t['JIAOLONG'].start === at(30) && !r2.b1 && r2.b2, { conf, cloud: cloudSeq(db), r2, t: s.t });
    const T = await openT(db, 'user-trader');
    await generate(T.page);
    const t = await T.page.evaluate(() => document.querySelectorAll('.voy-reset-order').length);
    check('S4 a trader has no Reset order', t === 0, t);
  });

  await scenario('S2 trader', async (openT) => {
    const db = H.createDb({ workspace: seed(SHIPS().map(v => v.name === 'JIAOLONG' ? Object.assign(v, { seqNo: 1 }) : v)), realtime: false });
    const T = await openT(db, 'user-trader');
    await generate(T.page);
    const t = await state(T.page);
    const n = await T.page.evaluate(() => document.querySelectorAll('.voy-sno').length);
    check('S2 a trader sees the order set by hand but cannot change it', t.order[0] === '1 JIAOLONG' && n === 0, { order: t.order, n });
  });

  await scenario('S3 the PDF shows plain numbers', async (openT) => {
    const db = H.createDb({ workspace: seed(SHIPS().map(v => v.name === 'JIAOLONG' ? Object.assign(v, { seqNo: 1 }) : v)), realtime: false });
    const A = await openT(db, 'user-operator');
    await generate(A.page);
    const r = await A.page.evaluate(() => { const t = document.querySelector('#voy-tab-1 .voy-tbl').cloneNode(true); return [...t.querySelectorAll('tbody td.sno')].map(td => td.textContent.trim()); });
    check('S3 the No. cell carries just the number (PDF / image / email take it as text)', JSON.stringify(r) === JSON.stringify(['1', '2', '4']), r);
  });

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
