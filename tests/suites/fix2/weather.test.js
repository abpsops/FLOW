/* Weather strip in the Dashboard banner — Fujairah and Khor Fakkan anchorages.
   (10 Dec 2026: "add current weather forecast of FUJ and KFK as widget in the flow", then
   "show the wind and swells in minimal format here" (banner, top right) and, of the large
   card further down, "I don't want it here … just this is fine")
   Open-Meteo, no key: forecast API (wind) + marine API (waves, swell). The harness answers
   both hosts with the real answers of 10 Dec 2026.
   • one line per anchorage: wind (kn, G gusts, direction), sea (m), swell (m, direction); one request
     per API for both places, the forecast for the grid point on the water (cell_selection=sea:
     "the wind in the FUJ anchorage is 29 knots now, why is it not showing"); the large card is gone
   • kept in this browser only: no workspace write; a fresh answer (< 30 min) is not asked again,
     a click asks at once, an old one is asked again
   • the API down: the strip stays hidden; with an earlier answer it stays, marked "could not refresh"
   • only the marine API down: wind is shown, sea and swell "—"
   • nothing is asked or stored behind the login gate
   • a trader sees it; the real Content-Security-Policy (vercel.json) lets the two hosts through
   node suites/fix2/weather.test.js [appDir] */
const path = require('path'), fs = require('fs');
if (process.argv[2]) process.env.APP_DIR = path.resolve(process.argv[2]);
const H = require(path.join(__dirname, '..', '..', 'harness', 'harness.js'));
const U = require(path.join(__dirname, '..', 'r3', 'util.js'));

let pass = 0, fail = 0;
function check(name, cond, info) {
  cond ? pass++ : fail++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || info === undefined ? '' : '  -> ' + JSON.stringify(info).slice(0, 900)));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// the 503 the suite provokes is reported by the browser as a console error: not an app error
const errs = a => U.realErrors(a).filter(e => !/Failed to load resource|503|net::ERR_FAILED/.test(e));
const hero = page => page.evaluate(() => {
  const el = document.getElementById('dash-hero-wx');
  const t = k => { const e = el.querySelector('[data-wx-hero="' + k + '"]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
  const arrow = k => (el.querySelector('[data-wx-hero="' + k + '"] .wx-arrow') || { style: {} }).style.transform || '';
  const out = { hidden: el.hidden, stale: el.classList.contains('stale'), text: el.textContent.replace(/\s+/g, ' ').trim(), title: el.title, inHero: !!el.closest('#dash-hero'),
    windArrow: arrow('FUJ-wind'), swellArrow: arrow('FUJ-swell'), cache: localStorage.getItem('flow_weather_v1') };
  ['FUJ', 'KFK'].forEach(k => ['wind', 'sea', 'swell'].forEach(f => { out[k + '-' + f] = t(k + '-' + f); }));
  return out;
});
const wait = async (page, f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) { if (await page.evaluate(f)) return true; await sleep(100); } return false; };
const filled = page => wait(page, () => !!document.querySelector('#dash-hero-wx [data-wx-hero="FUJ-wind"]') && !_wxBusy);
const idle = page => wait(page, () => !_wxBusy);

(async () => {
  const browser = await H.launch();
  const scenario = async (name, fn) => {
    if (process.env.ONLY && !name.startsWith(process.env.ONLY)) return;
    console.log('— ' + name);
    const apps = [];
    try { await fn(async (db, uid, opts) => { const a = await U.open(browser, db, uid || 'user-operator', opts); await U.helpers(a); await a.page.evaluate(() => { window.alert = () => {}; window.confirm = () => true; try { flowWelcomeGo('dashboard'); } catch (e) {} }); apps.push(a); return a; }); }
    catch (e) { check(name + ' (threw)', false, String(e && e.stack || e).split('\n').slice(0, 4).join(' | ')); }
    const e = [].concat(...apps.map(errs));
    check(name + ': no page errors', e.length === 0, e.slice(0, 3));
    for (const a of apps) await a.ctx.close();
  };
  const mkDb = () => { const db = H.createDb({ workspace: U.seedPayload(), realtime: false }); db.wxLog = []; return db; };

  await scenario('W1 the strip', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    await filled(A.page);
    const w0 = U.writes(db, 'user-operator').length;
    const h = await hero(A.page);
    const air = db.wxLog.filter(u => /\/\/api\.open-meteo\.com\/v1\/forecast/.test(u)), sea = db.wxLog.filter(u => /\/\/marine-api\.open-meteo\.com\/v1\/marine/.test(u));
    check('W1 one request per API, both anchorages in each, knots, the grid point on the water, UAE time, only the figures shown, no key', air.length === 1 && sea.length === 1 && [air[0], sea[0]].every(u => /latitude=25\.18,25\.37&longitude=56\.45,56\.43/.test(u) && /timezone=Asia%2FDubai/.test(u) && !/hourly=|forecast_hours/.test(u)) && /wind_speed_unit=kn/.test(air[0]) && /current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&/.test(air[0]) && /[?&]cell_selection=sea(&|$)/.test(air[0]) && /current=wave_height,swell_wave_height,swell_wave_direction&/.test(sea[0]) && !/apikey|key=/.test(air[0] + sea[0]), db.wxLog);
    check('W1 wind with gusts, sea and swell for both anchorages, in the banner', h.inHero && !h.hidden && !h.stale && h['FUJ-wind'] === '17 G 22 kn W' && h['FUJ-sea'] === '0.5 m' && h['FUJ-swell'] === '0.2 m ESE' && h['KFK-wind'] === '18 G 25 kn W' && h['KFK-sea'] === '0.6 m' && h['KFK-swell'] === '0.2 m ESE', h);
    check('W1 the arrows point where the wind / swell is going (wind from 281° → 101°, swell from 114° → 294°)', h.windArrow === 'rotate(101deg)' && h.swellArrow === 'rotate(294deg)', [h.windArrow, h.swellArrow]);
    check('W1 the tooltip says which time the forecast is for, what G means, that it is a model, and credits Open-Meteo', /^Forecast for 12:15 UAE · updated \d/.test(h.title) && /G = gusts/.test(h.title) && /not a measurement/.test(h.title) && /Open-Meteo\.com/.test(h.title), h.title);
    const gone = await A.page.evaluate(() => ['dash-weather-card', 'dash-weather', 'dash-weather-refresh', 'dash-weather-status'].filter(id => document.getElementById(id)).concat(Array.from(document.querySelectorAll('.wx-place,.wx-card')).map(e => e.className)));
    check('W1 the large weather card is no longer on the Dashboard (or anywhere)', gone.length === 0, gone);
    await A.page.evaluate(() => _waitForSaveIdle());
    const row = U.row(db), cached = JSON.parse(h.cache || 'null');
    check('W1 kept in this browser only (localStorage), nothing in the workspace, no write', !!cached && cached.air.FUJ.wind === 16.8 && cached.air.FUJ.gust === 22.4 && cached.sea.KFK.wave === 0.56 && U.writes(db, 'user-operator').length === w0 && !/open-meteo|wind_speed|flow_weather/.test(JSON.stringify(row.payload)), [w0, U.writes(db, 'user-operator').length]);
    const vis = await A.page.evaluate(() => { document.documentElement.setAttribute('data-skin', 'harbour'); const el = document.getElementById('dash-hero-wx'), r = el.getBoundingClientRect(), hr = document.getElementById('dash-hero').getBoundingClientRect(), tr = document.getElementById('dash-hero-title').getBoundingClientRect();
      return { shown: getComputedStyle(el).display !== 'none' && r.width > 0, inside: r.left >= hr.left && r.right <= hr.right + 1 && r.top >= hr.top, clear: r.left >= tr.right || r.top >= tr.bottom }; });
    check('W1 Harbour skin: the strip is visible inside the banner and does not cover the title', vis.shown && vis.inside && vis.clear, vis);
    await A.page.setViewportSize({ width: 390, height: 800 }); await sleep(300);
    const mob = await A.page.evaluate(() => { const r = document.getElementById('dash-hero-wx').getBoundingClientRect(), hr = document.getElementById('dash-hero').getBoundingClientRect(), br = document.querySelector('.dash-hero-actions').getBoundingClientRect();
      return { fits: r.left >= hr.left && r.right <= hr.right + 1, under: r.top >= br.bottom, w: Math.round(r.width) }; });
    check('W1 on a phone it sits under the buttons and fits the banner', mob.fits && mob.under, mob);
  });

  await scenario('W2 when it asks again', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    await filled(A.page);
    const n0 = db.wxLog.length;
    await A.page.evaluate(() => { showPage('nominations'); showPage('dashboard'); refreshDashboard(); });
    await sleep(400); await idle(A.page);
    check('W2 a fresh answer is not asked again when the Dashboard is opened or redrawn', n0 === 2 && db.wxLog.length === 2, [n0, db.wxLog.length]);
    await A.page.evaluate(() => document.getElementById('dash-hero-wx').click());
    await sleep(300); await idle(A.page);
    check('W2 a click on the strip asks both APIs at once', db.wxLog.length === 4, db.wxLog.length);
    await A.page.evaluate(() => { _wx.at = Date.now() - 31 * 60000; _wxTriedAt = 0; showPage('dashboard'); });
    await sleep(300); await idle(A.page);
    check('W2 an answer over 30 min old is asked again on the next Dashboard visit', db.wxLog.length === 6, db.wxLog.length);
    // a reload shows the kept answer at once
    db.weather = 'abort';
    await A.page.reload({ waitUntil: 'load' }); await sleep(2500); await U.helpers(A);
    await A.page.evaluate(() => { try { flowWelcomeGo('dashboard'); } catch (e) {} });
    await filled(A.page);
    const h = await hero(A.page);
    check('W2 after a reload the kept answer is shown without asking (still fresh)', h['FUJ-wind'] === '17 G 22 kn W' && !h.hidden && db.wxLog.length === 6, [h['FUJ-wind'], db.wxLog.length]);
    // an answer kept by the earlier version (more fields) still shows
    await A.page.evaluate(() => { localStorage.setItem('flow_weather_v1', JSON.stringify({ at: Date.now(), air: { FUJ: { time: '2026-12-10T09:00', temp: 24, wind: 12.2, dir: 90, gust: 20, code: 0, vis: 30000, peak: { v: 25, at: '15:00' } }, KFK: { time: '2026-12-10T09:00', wind: 14.2, dir: 270 } }, sea: { FUJ: { time: '2026-12-10T09:00', wave: 0.81, waveDir: 90, wavePeriod: 4, swell: 0.4, swellDir: 45, swellPeriod: 6 } }, seaAt: Date.now() })); _wx = null; renderWeather(); refreshWeather(false); });
    const o = await hero(A.page);
    check('W2 an answer kept by an earlier version is read: no gust figure → wind alone, no sea figures → "—"', o['FUJ-wind'] === '12 G 20 kn E' && o['FUJ-sea'] === '0.8 m' && o['FUJ-swell'] === '0.4 m NE' && o['KFK-wind'] === '14 kn W' && o['KFK-sea'] === '—' && db.wxLog.length === 6, o);
  });

  await scenario('W3 the forecast service is down', async (openT) => {
    const db = mkDb(); db.weather = 'fail';
    const A = await openT(db);
    await wait(A.page, () => _wxFailed && !_wxBusy);
    const h0 = await hero(A.page);
    check('W3 no data yet: the strip stays hidden and empty, no figures invented', h0.hidden && h0.text === '' && h0.cache === null, h0);
    const n1 = db.wxLog.length;
    await A.page.evaluate(() => { refreshDashboard(); showPage('nominations'); showPage('dashboard'); });
    await sleep(400);
    check('W3 the Dashboard does not hammer a service that is down (no new request on redraw)', db.wxLog.length === n1, [n1, db.wxLog.length]);
    db.weather = undefined;
    await A.page.evaluate(() => refreshWeather(true));
    await filled(A.page);
    const ok = await hero(A.page);
    check('W3 back up: the strip appears with the figures', !ok.hidden && ok['FUJ-wind'] === '17 G 22 kn W' && !ok.stale, ok);
    db.weather = 'fail';
    await A.page.evaluate(() => document.getElementById('dash-hero-wx').click());
    await wait(A.page, () => _wxFailed && !_wxBusy);
    const f = await hero(A.page);
    check('W3 a refresh that fails: the last figures stay, marked "could not refresh"', f['FUJ-wind'] === '17 G 22 kn W' && f.stale && /could not refresh · \d/.test(f.text), f);
    await A.page.evaluate(() => { _wx.at = Date.now() - 4 * 3600000; renderWeather(); });
    const st = await hero(A.page);
    check('W3 figures over 3 h old are marked "old forecast"', st['FUJ-wind'] === '17 G 22 kn W' && st.stale && /old forecast · \d/.test(st.text), st);
  });

  await scenario('W4 only the marine service is down', async (openT) => {
    const db = mkDb(); db.weather = 'fail-sea';
    const A = await openT(db);
    await filled(A.page);
    const b = await hero(A.page);
    check('W4 wind is shown, sea and swell are "—" (nothing invented)', b['FUJ-wind'] === '17 G 22 kn W' && b['KFK-wind'] === '18 G 25 kn W' && b['FUJ-sea'] === '—' && b['FUJ-swell'] === '—' && !b.hidden, b);
  });

  await scenario('W5 trader and the real CSP', async (openT) => {
    const db = mkDb();
    const T = await openT(db, 'user-trader');
    await filled(T.page);
    const t = await hero(T.page);
    check('W5 a trader sees the strip too', t['FUJ-wind'] === '17 G 22 kn W' && t['KFK-swell'] === '0.2 m ESE' && !t.hidden, t);
    const CSP = JSON.parse(fs.readFileSync(path.join(H.APP_DIR, 'vercel.json'), 'utf8')).headers[0].headers.find(h => h.key === 'Content-Security-Policy').value;
    const db2 = mkDb();
    const C = await openT(db2, 'user-operator', { csp: CSP });
    await C.page.evaluate(() => { window.__viol = []; document.addEventListener('securitypolicyviolation', e => window.__viol.push(e.blockedURI)); refreshWeather(true); });
    await sleep(300); await filled(C.page);
    const c = await hero(C.page), viol = await C.page.evaluate(() => window.__viol);
    check('W5 under the Content-Security-Policy of vercel.json both hosts are allowed (connect-src) and the strip fills', /connect-src[^;]*https:\/\/api\.open-meteo\.com[^;]*https:\/\/marine-api\.open-meteo\.com/.test(CSP) && c['FUJ-wind'] === '17 G 22 kn W' && c['FUJ-sea'] === '0.5 m' && viol.length === 0, [c['FUJ-wind'], c['FUJ-sea'], viol]);
  });

  await scenario('W6 behind the login gate', async () => {
    const db = mkDb();
    const G = await H.openApp(browser, db, { appDir: H.APP_DIR, uid: 'user-operator', signedOut: true });
    await sleep(800);
    const g = await G.page.evaluate(() => ({ gate: getComputedStyle(document.getElementById('operator-gate')).display, key: localStorage.getItem('flow_weather_v1') }));
    check('W6 signed out: the forecast is not asked for and nothing is stored on the device', g.gate !== 'none' && db.wxLog.length === 0 && g.key === null, [g.gate, db.wxLog.length, g.key]);
    const gh = await hero(G.page);
    check('W6 signed out: the strip is empty', gh.hidden && gh.text === '', gh);
    await G.ctx.close();
  });

  await browser.close();
  console.log(`\nweather: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
