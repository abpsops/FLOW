/* Supply ON HOLD.
   (8 Dec 2026: "a button on each nomination to hold the supply; in the calendar it changes colour to
   red, and held nominations show in Operational Activity")
   • "⏸ Hold" on a nomination card asks for a reason (optional; Cancel = not held); the card turns
     red with "ON HOLD — reason (since …)", the button becomes "▶ Release"
   • the supply keeps its place in the schedule (times unchanged); its calendar ticket is red with
     ON HOLD and the reason; the schedule table shows ON HOLD
   • listed first in the dashboard's Operational Activity (red), clicking it opens the card
   • saved with the nomination (other devices, after a reload, after Generate Schedule);
     Release takes it all back; a trader has no Hold button that works
   node suites/fix2/supply-hold.test.js [appDir] */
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
const vessel = (nomUid, name, h, qty) => ({ nomUid, name, imo: '', area: 'FUJ-A', type: 'VLSFO', qty, mgo: 0, spec: 'ISO 8217:2010', agent: 'AG', manifold: 'VESSEL MANIFOLD', remarks: '', lc: '', eta: eta(h), paq: 'no', bargeId: '', refuelChk: false, rfv: 0, rfm: 0, rfvr: 750, rfmr: 275 });
const seed = () => U.seedPayload({ vessels: [vessel('n1', 'ALPHA', 6, 500), vessel('n2', 'BRAVO', 20, 700)] });

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid) => { const a = await U.open(browser, db, uid || 'user-operator'); await U.helpers(a); await a.page.evaluate(() => { window.__answer = 'awaiting payment'; window.__confirms = []; window.alert = () => {}; window.confirm = m => { window.__confirms.push(m); return true; }; window.prompt = () => window.__answer; try { flowWelcomeGo('dashboard'); } catch (e) {} }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const errs = [].concat(...apps.map(a => U.realErrors(a)));
    check(name + ': no page errors', errs.length === 0, errs.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  const state = page => page.evaluate(() => {
    const card = n => [...document.querySelectorAll('.vcard[id^="vessel-"]')].find(c => c.dataset.nomUid === n);
    const c1 = card('n1'), id = c1.id.replace('vessel-', '');
    showPage('dashboard'); try { renderWeekCalendar(0); renderWeekCalendar(_calWeekOffset || 0); } catch (e) {} try { refreshDashboard(); } catch (e) {}
    const tickets = [...document.querySelectorAll('.cal-vcard')].map(t => ({ nu: t.getAttribute('data-nu'), hold: t.classList.contains('is-hold'), txt: t.textContent.replace(/\s+/g, ' '), title: t.getAttribute('title') }));
    const act = [...document.querySelectorAll('#dash-activity-feed .activity-item')].map(x => ({ hold: x.classList.contains('is-hold'), txt: x.textContent.replace(/\s+/g, ' ').trim() }));
    const sched = (_lastSched || []).map(j => ({ name: j.name, start: new Date(j.bargeStart).getTime(), onHold: !!j.onHold }));
    const voy = [...document.querySelectorAll('.voy-tbl tbody tr')].map(r => r.textContent.replace(/\s+/g, ' '));
    return { cardHeld: c1.classList.contains('is-held'), btn: document.getElementById('v' + id + '-hold-btn').textContent, note: document.getElementById('v' + id + '-holdnote').hidden ? '' : document.getElementById('v' + id + '-holdnote').textContent,
      tickets, act, sched, voy, id };
  });
  const generate = page => page.evaluate(async () => { showPage('schedule'); calculate(); await new Promise(r => setTimeout(r, 300)); await _waitForSaveIdle(); });
  const hold = (page, answer) => page.evaluate(async a => { window.__answer = a; const c = [...document.querySelectorAll('.vcard[id^="vessel-"]')].find(x => x.dataset.nomUid === 'n1'); toggleHold(c.id.replace('vessel-', '')); await new Promise(r => setTimeout(r, 200)); await _waitForSaveIdle(); }, answer);
  const cloudHold = db => ((U.row(db).payload.state.vessels || []).find(v => v.nomUid === 'n1') || {}).hold || null;

  await scenario('H1 hold and release', async (openT) => {
    const db = H.createDb({ workspace: seed(), realtime: false });
    const A = await openT(db);
    await generate(A.page);
    const s0 = await state(A.page);
    check('H1 (not held: "⏸ Hold", no red anywhere)', s0.btn === '⏸ Hold' && !s0.cardHeld && !s0.tickets.some(t => t.hold) && !s0.act.some(a => a.hold), s0);
    await hold(A.page, null);
    check('H1 Hold, then Cancel at the reason: nothing held', !(await state(A.page)).cardHeld && !cloudHold(db));
    await hold(A.page, 'awaiting payment');
    const s1 = await state(A.page);
    check('H1 the card turns red: "ON HOLD — awaiting payment (since …)", button "▶ Release"', s1.cardHeld && s1.btn === '▶ Release' && /^ON HOLD — awaiting payment \(since /.test(s1.note), s1);
    const tk = s1.tickets.find(t => t.nu === 'n1'), other = s1.tickets.find(t => t.nu === 'n2');
    check('H1 its calendar ticket is red with ON HOLD and the reason; the other vessel\'s is not', tk && tk.hold && /ON HOLD/.test(tk.txt) && /awaiting payment/.test(tk.txt) && /ON HOLD — awaiting payment/.test(tk.title) && other && !other.hold, { tk, other });
    check('H1 first in Operational Activity, red: "Supply ON HOLD — ALPHA", the reason, ETA, since when', s1.act[0] && s1.act[0].hold && /^Supply ON HOLD — ALPHA/.test(s1.act[0].txt) && /awaiting payment · ETA .* · held since /.test(s1.act[0].txt), s1.act.slice(0, 2));
    check('H1 the supply keeps its place in the schedule (same start), marked ON HOLD in the table', s1.sched.find(j => j.name === 'ALPHA').start === s0.sched.find(j => j.name === 'ALPHA').start, { s0: s0.sched, s1: s1.sched });
    check('H1 saved with the nomination', cloudHold(db) && cloudHold(db).reason === 'awaiting payment' && cloudHold(db).at > 0, cloudHold(db));
    await generate(A.page);
    const s2 = await state(A.page);
    check('H1 Generate Schedule: still held, same start, the table shows ON HOLD', s2.cardHeld && s2.sched.find(j => j.name === 'ALPHA').onHold && s2.sched.find(j => j.name === 'ALPHA').start === s0.sched.find(j => j.name === 'ALPHA').start && s2.voy.some(r => /ALPHA/.test(r) && /ON HOLD/.test(r)) && !s2.voy.some(r => /BRAVO/.test(r) && /ON HOLD/.test(r)), { sched: s2.sched, voy: s2.voy });
    const go = await A.page.evaluate(async () => { showPage('dashboard'); refreshDashboard(); document.querySelector('#dash-activity-feed .activity-item.is-hold').click(); await new Promise(r => setTimeout(r, 100)); return _currentPage; });
    check('H1 clicking it in Operational Activity opens the nominations', go === 'nominations', go);
    const B = await openT(db, 'user-operator2');
    const b = await state(B.page);
    check('H1 another device sees it held (card, Operational Activity)', b.cardHeld && /awaiting payment/.test(b.note) && b.act[0] && b.act[0].hold, b);
    await hold(A.page);
    const s3 = await state(A.page);
    check('H1 Release (asked first): the card, the calendar and Operational Activity are back to normal; not saved as held', /Release ALPHA from hold\?/.test(await A.page.evaluate(() => window.__confirms.slice(-1)[0])) && !s3.cardHeld && s3.btn === '⏸ Hold' && !s3.tickets.some(t => t.hold) && !s3.act.some(a => a.hold) && !cloudHold(db), s3);
  });

  await scenario('H2 trader', async (openT) => {
    const s = seed(); s.state.vessels[0].hold = { at: NOW - HR, reason: 'awaiting payment' };
    const db = H.createDb({ workspace: s, realtime: false });
    const T = await openT(db, 'user-trader');
    const t = await state(T.page);
    await T.page.evaluate(() => toggleHold(document.querySelector('.vcard[id^="vessel-"]').id.replace('vessel-', '')));
    check('H2 a trader sees it held, but Hold / Release does nothing', t.cardHeld && t.act[0] && t.act[0].hold && cloudHold(db) && cloudHold(db).reason === 'awaiting payment' && (await state(T.page)).cardHeld, t);
  });

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
