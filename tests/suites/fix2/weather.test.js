/* Weather card on the Dashboard — Fujairah and Khor Fakkan anchorages.
   (10 Dec 2026: "add current weather forecast of FUJ and KFK as widget in the flow")
   Open-Meteo, no key: forecast API (wind, gusts, visibility, sky, temperature) + marine API
   (waves, swell). The harness answers both hosts with the real answers of 10 Dec 2026.
   • two tiles with wind (kn, direction, gusts), waves (m, period, swell), visibility (NM / km),
     temperature and sky, and the next-24-h peaks; one request per API for both places
   • kept in this browser only: no workspace write; a fresh answer (< 30 min) is not asked again,
     Refresh asks at once, an old one is asked again
   • the API down: a message with no data; with an earlier answer it stays, marked "could not refresh"
   • only the marine API down: wind is shown, waves "not available"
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
const view = page => page.evaluate(() => {
  const t = k => { const e = document.querySelector('[data-wx="' + k + '"]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
  const place = k => { const e = document.querySelector('.wx-place[data-wx="' + k + '"]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  return { fuj: place('FUJ'), kfk: place('KFK'), wind: t('FUJ-wind'), wave: t('FUJ-wave'), vis: t('FUJ-vis'), temp: t('FUJ-temp'), kWind: t('KFK-wind'), kWave: t('KFK-wave'),
    status: document.getElementById('dash-weather-status').textContent, warn: document.getElementById('dash-weather-status').classList.contains('warn'),
    empty: (document.querySelector('#dash-weather .wx-empty') || {}).textContent || '', btn: document.getElementById('dash-weather-refresh').textContent,
    arrow: (document.querySelector('.wx-place[data-wx="FUJ"] .wx-stat.wind .wx-arrow') || { style: {} }).style.transform || '',
    foot: Array.from(document.querySelectorAll('#dash-weather-card .wx-foot a')).map(a => a.href + '|' + a.target + '|' + a.rel), cache: localStorage.getItem('flow_weather_v1') };
});
// the short strip in the Dashboard banner (shown under the Harbour skin; filled in both)
const hero = page => page.evaluate(() => {
  const el = document.getElementById('dash-hero-wx');
  const t = k => { const e = el.querySelector('[data-wx-hero="' + k + '"]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
  const out = { hidden: el.hidden, stale: el.classList.contains('stale'), text: el.textContent.replace(/\s+/g, ' ').trim(), title: el.title, inHero: !!el.closest('#dash-hero'),
    arrow: (el.querySelector('[data-wx-hero="FUJ-swell"] .wx-arrow') || { style: {} }).style.transform || '' };
  ['FUJ', 'KFK'].forEach(k => ['wind', 'sea', 'swell'].forEach(f => { out[k + '-' + f] = t(k + '-' + f); }));
  return out;
});
const wait = async (page, f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 6000)) { if (await page.evaluate(f)) return true; await sleep(100); } return false; };
const filled = page => wait(page, () => !!document.querySelector('.wx-place[data-wx="FUJ"] .wx-stat') && !_wxBusy);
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

  await scenario('W1 the card', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    await filled(A.page);
    const w0 = U.writes(db, 'user-operator').length;
    const s = await view(A.page);
    const air = db.wxLog.filter(u => /\/\/api\.open-meteo\.com\/v1\/forecast/.test(u)), sea = db.wxLog.filter(u => /\/\/marine-api\.open-meteo\.com\/v1\/marine/.test(u));
    check('W1 one request per API, both anchorages in each, knots, UAE time, 24 hours', air.length === 1 && sea.length === 1 && [air[0], sea[0]].every(u => /latitude=25\.18,25\.37&longitude=56\.45,56\.43/.test(u) && /timezone=Asia%2FDubai/.test(u) && /forecast_hours=24/.test(u)) && /wind_speed_unit=kn/.test(air[0]) && /current=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,visibility/.test(air[0]) && /current=wave_height,wave_direction,wave_period,swell_wave_height/.test(sea[0]) && !/apikey|key=/.test(air[0] + sea[0]), db.wxLog);
    check('W1 Fujairah: wind 16 kn from W with gusts 24 kn, the arrow points downwind (272° → 92°)', /^16 kn$/.test(s.wind) && /Wind\s*16 kn\s*from W · gusts 24 kn/.test(s.fuj) && s.arrow === 'rotate(92deg)', [s.wind, s.fuj, s.arrow]);
    check('W1 Fujairah: waves 0.5 m, 4 s, swell 0.2 m from ESE', /^0\.5 m$/.test(s.wave) && /Waves\s*0\.5 m\s*4 s · swell 0\.2 m from ESE/.test(s.fuj), [s.wave, s.fuj]);
    check('W1 Fujairah: visibility 17.5 NM (32 km), 24°C, Clear', /^17\.5 NM$/.test(s.vis) && /Visibility\s*17\.5 NM\s*32 km/.test(s.fuj) && s.temp === '24°C' && /Fujairah\s*Anchorage · Clear/.test(s.fuj), [s.vis, s.temp, s.fuj]);
    check('W1 Fujairah: next 24 h — gusts up to 27 kn (15:00), waves up to 0.9 m (18:00)', /Next 24 h: gusts up to 27 kn \(15:00\) · waves up to 0\.9 m \(18:00\)/.test(s.fuj), s.fuj);
    check('W1 Khor Fakkan: its own figures (16 kn from W, gusts 27 kn, 0.6 m, Overcast, gusts up to 30 kn, waves up to 1.2 m)', /^16 kn$/.test(s.kWind) && /from W · gusts 27 kn/.test(s.kfk) && /^0\.6 m$/.test(s.kWave) && /Khor Fakkan\s*Anchorage · Overcast/.test(s.kfk) && /gusts up to 30 kn \(15:00\) · waves up to 1\.2 m \(18:00\)/.test(s.kfk), s.kfk);
    check('W1 the status says which time the forecast is for and when it was updated; no warning', /^Forecast for 10:30 UAE · updated \d/.test(s.status) && !s.warn && s.btn === 'Refresh', [s.status, s.warn, s.btn]);
    check('W1 credit and official source: links to Open-Meteo and NCM, opened in a new tab', s.foot.length === 2 && /^https:\/\/open-meteo\.com\/\|_blank\|noopener noreferrer$/.test(s.foot[0]) && /^https:\/\/www\.ncm\.ae\/\|_blank\|noopener noreferrer$/.test(s.foot[1]), s.foot);
    await A.page.evaluate(() => _waitForSaveIdle());
    const row = U.row(db), cached = JSON.parse(s.cache || 'null');
    check('W1 kept in this browser only (localStorage), nothing in the workspace, no write', !!cached && cached.air.FUJ.wind === 15.6 && cached.sea.KFK.wave === 0.56 && U.writes(db, 'user-operator').length === w0 && !/open-meteo|wind_speed|flow_weather/.test(JSON.stringify(row.payload)), [w0, U.writes(db, 'user-operator').length]);
  });

  await scenario('W2 when it asks again', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    await filled(A.page);
    const n0 = db.wxLog.length;
    await A.page.evaluate(() => { showPage('nominations'); showPage('dashboard'); refreshDashboard(); });
    await sleep(400); await idle(A.page);
    check('W2 a fresh answer is not asked again when the Dashboard is opened or redrawn', n0 === 2 && db.wxLog.length === 2, [n0, db.wxLog.length]);
    await A.page.evaluate(() => document.getElementById('dash-weather-refresh').click());
    await sleep(300); await idle(A.page);
    check('W2 Refresh asks both APIs at once', db.wxLog.length === 4, db.wxLog.length);
    await A.page.evaluate(() => { _wx.at = Date.now() - 31 * 60000; _wxTriedAt = 0; showPage('dashboard'); });
    await sleep(300); await idle(A.page);
    check('W2 an answer over 30 min old is asked again on the next Dashboard visit', db.wxLog.length === 6, db.wxLog.length);
    // a reload shows the kept answer at once
    db.weather = 'abort';
    await A.page.reload({ waitUntil: 'load' }); await sleep(2500); await U.helpers(A);
    await A.page.evaluate(() => { try { flowWelcomeGo('dashboard'); } catch (e) {} });
    await filled(A.page);
    const s = await view(A.page);
    check('W2 after a reload the kept answer is shown without asking (still fresh)', /^16 kn$/.test(s.wind) && db.wxLog.length === 6, [s.wind, db.wxLog.length]);
  });

  await scenario('W3 the forecast service is down', async (openT) => {
    const db = mkDb(); db.weather = 'fail';
    const A = await openT(db);
    await wait(A.page, () => _wxFailed && !_wxBusy);
    const s = await view(A.page);
    const h0 = await hero(A.page);
    check('W3 no data yet: the banner strip stays hidden and empty', h0.hidden && h0.text === '', h0);
    check('W3 no data yet: a plain message, no tiles, no figures invented', /could not be loaded/.test(s.empty) && !s.fuj && s.wind === null, s);
    const n1 = db.wxLog.length;
    await A.page.evaluate(() => { refreshDashboard(); showPage('nominations'); showPage('dashboard'); });
    await sleep(400);
    check('W3 the Dashboard does not hammer a service that is down (no new request on redraw)', db.wxLog.length === n1, [n1, db.wxLog.length]);
    db.weather = undefined;
    await A.page.evaluate(() => document.getElementById('dash-weather-refresh').click());
    await filled(A.page);
    const ok = await view(A.page);
    check('W3 back up: Refresh fills the card', /^16 kn$/.test(ok.wind) && !ok.warn, [ok.wind, ok.status]);
    db.weather = 'fail';
    await A.page.evaluate(() => { _wx.at = Date.now() - 4 * 3600000; _wxTriedAt = 0; document.getElementById('dash-weather-refresh').click(); });
    await wait(A.page, () => _wxFailed && !_wxBusy);
    const st = await view(A.page);
    check('W3 down again with an earlier answer: the figures stay, marked "could not refresh — this is old"', /^16 kn$/.test(st.wind) && /could not refresh — this is old/.test(st.status) && st.warn, [st.wind, st.status]);
  });

  await scenario('W4 only the marine service is down', async (openT) => {
    const db = mkDb(); db.weather = 'fail-sea';
    const A = await openT(db);
    await filled(A.page);
    const s = await view(A.page);
    check('W4 wind, visibility and temperature are shown; waves say "sea state not available"', /^16 kn$/.test(s.wind) && /^17\.5 NM$/.test(s.vis) && s.wave === '—' && /sea state not available/.test(s.fuj) && /Next 24 h: gusts up to 27 kn \(15:00\)$/.test(s.fuj), s.fuj);
  });

  await scenario('W5 trader and the real CSP', async (openT) => {
    const db = mkDb();
    const T = await openT(db, 'user-trader');
    await filled(T.page);
    const t = await view(T.page);
    check('W5 a trader sees the weather card too', /^16 kn$/.test(t.wind) && /Khor Fakkan/.test(t.kfk), t.wind);
    const CSP = JSON.parse(fs.readFileSync(path.join(H.APP_DIR, 'vercel.json'), 'utf8')).headers[0].headers.find(h => h.key === 'Content-Security-Policy').value;
    const db2 = mkDb();
    const C = await openT(db2, 'user-operator', { csp: CSP });
    await C.page.evaluate(() => { window.__viol = []; document.addEventListener('securitypolicyviolation', e => window.__viol.push(e.blockedURI)); refreshWeather(true); });
    await sleep(300); await filled(C.page);
    const c = await view(C.page), viol = await C.page.evaluate(() => window.__viol);
    check('W5 under the Content-Security-Policy of vercel.json both hosts are allowed (connect-src) and the card fills', /connect-src[^;]*https:\/\/api\.open-meteo\.com[^;]*https:\/\/marine-api\.open-meteo\.com/.test(CSP) && /^16 kn$/.test(c.wind) && /^0\.5 m$/.test(c.wave) && viol.length === 0, [c.wind, c.wave, viol]);
  });

  await scenario('W7 the short strip in the Dashboard banner', async (openT) => {
    const db = mkDb();
    const A = await openT(db);
    await filled(A.page);
    const h = await hero(A.page);
    check('W7 wind, sea and swell for both anchorages, in the banner', h.inHero && !h.hidden && !h.stale && h['FUJ-wind'] === '16 kn W' && h['FUJ-sea'] === '0.5 m' && h['FUJ-swell'] === '0.2 m ESE' && h['KFK-wind'] === '16 kn W' && h['KFK-sea'] === '0.6 m' && h['KFK-swell'] === '0.2 m ESE', h);
    check('W7 the swell arrow points where the swell is going (from 114° → 294°); the forecast time and source are in the tooltip', h.arrow === 'rotate(294deg)' && /Forecast for \d\d:\d\d UAE/.test(h.title) && /Open-Meteo/.test(h.title), [h.arrow, h.title]);
    const vis = await A.page.evaluate(() => { document.documentElement.setAttribute('data-skin', 'harbour'); const el = document.getElementById('dash-hero-wx'), r = el.getBoundingClientRect(), hr = document.getElementById('dash-hero').getBoundingClientRect(), tr = document.getElementById('dash-hero-title').getBoundingClientRect();
      return { shown: getComputedStyle(el).display !== 'none' && r.width > 0, inside: r.left >= hr.left && r.right <= hr.right + 1 && r.top >= hr.top, clear: r.left >= tr.right || r.top >= tr.bottom }; });
    check('W7 Harbour skin: the strip is visible inside the banner and does not cover the title', vis.shown && vis.inside && vis.clear, vis);
    await A.page.setViewportSize({ width: 390, height: 800 }); await sleep(300);
    const mob = await A.page.evaluate(() => { const r = document.getElementById('dash-hero-wx').getBoundingClientRect(), hr = document.getElementById('dash-hero').getBoundingClientRect(), br = document.querySelector('.dash-hero-actions').getBoundingClientRect();
      return { fits: r.left >= hr.left && r.right <= hr.right + 1, under: r.top >= br.bottom, w: Math.round(r.width) }; });
    check('W7 on a phone it sits under the buttons and fits the banner', mob.fits && mob.under, mob);
    await A.page.setViewportSize({ width: 1280, height: 800 });
    await A.page.evaluate(() => document.getElementById('dash-hero-wx').click());
    await sleep(900);
    const seen = await A.page.evaluate(() => { const r = document.getElementById('dash-weather-card').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; });
    check('W7 a click brings the full weather card into view', seen, seen);
    // only the marine service down → wind stays, sea and swell show a dash
    const db2 = mkDb(); db2.weather = 'fail-sea';
    const B = await openT(db2);
    await filled(B.page);
    const b = await hero(B.page);
    check('W7 marine service down: wind is shown, sea and swell are "—" (nothing invented)', b['FUJ-wind'] === '16 kn W' && b['FUJ-sea'] === '—' && b['FUJ-swell'] === '—' && !b.hidden, b);
    // a refresh that fails keeps the last figures, marked
    db.weather = 'fail';
    await A.page.evaluate(() => refreshWeather(true));
    await wait(A.page, () => _wxFailed && !_wxBusy);
    const f = await hero(A.page);
    check('W7 refresh failed: the last figures stay, marked "could not refresh"', f['FUJ-wind'] === '16 kn W' && f.stale && /could not refresh/.test(f.text), f);
  });

  await scenario('W6 behind the login gate', async () => {
    const db = mkDb();
    const G = await H.openApp(browser, db, { appDir: H.APP_DIR, uid: 'user-operator', signedOut: true });
    await sleep(800);
    const g = await G.page.evaluate(() => ({ gate: getComputedStyle(document.getElementById('operator-gate')).display, key: localStorage.getItem('flow_weather_v1') }));
    check('W6 signed out: the forecast is not asked for and nothing is stored on the device', g.gate !== 'none' && db.wxLog.length === 0 && g.key === null, [g.gate, db.wxLog.length, g.key]);
    const gh = await hero(G.page);
    check('W6 signed out: the banner strip is empty', gh.hidden && gh.text === '', gh);
    await G.ctx.close();
  });

  await browser.close();
  console.log(`\nweather: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
