/* Test harness for FLOW's single-file index.html.

   const H = require('../../harness/harness.js');
   const db = H.createDb({ roles: { 'user-operator': 'operator', 'user-trader': 'trader' } });
   const browser = await H.launch();
   const app = await H.openApp(browser, db, { appDir: H.APP_DIR, uid: 'user-operator' });
   // app.page is a Playwright Page, app.errors collects uncaught page errors + console.error text
   ...
   await browser.close();

   - H.APP_DIR is the app under test: $APP_DIR, else the repository root
     (the folder that holds index.html, two levels above this file).
   - The real Supabase is never contacted: window.supabase is replaced by
     mock-supabase.js, whose calls land in `db` (shared by every page/context
     opened with the same db, so you can simulate two operators at once).
   - db.tables.abps_workspace is a Map id -> row ({id, payload, version, updated_at}).
   - RLS is emulated: only role 'operator' may insert/update/delete abps_workspace;
     traders write only via rpc('trader_update_vessels').
   - CDN libraries are served from the exact-version npm packages installed in
     tests/node_modules (see CDN_MAP); Google Fonts are stubbed; any other
     external request is blocked and reported in app.errors.
   - Service workers are blocked. The app is served from https://flow.test/.
   - Chromium: Playwright's own build (PLAYWRIGHT_BROWSERS_PATH is honoured by
     Playwright itself); set CHROMIUM_PATH to use a specific executable instead.
   - Realtime: every write that changes an abps_workspace row (insert/upsert/
     update/delete/rpc) is turned into a postgres_changes event
     {eventType, schema, table, commit_timestamp, new:{id,version,updated_at}, old:{id,...}}
     and delivered to every OTHER open page's subscribed channel handlers.
     db.realtime = false turns delivery off (the subscription still reports
     SUBSCRIBED — like a project whose table isn't in the publication);
     db.realtimeEcho = true also delivers to the page that made the write (as
     real Supabase does). db.realtimeLog records every delivery batch.
*/
const fs = require('fs');
const path = require('path');

// Playwright from tests/node_modules; fall back to a global install if absent.
function loadPlaywright() {
  try { return require('playwright'); } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e;
    let root = '';
    try { root = require('child_process').execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) {}
    if (root && fs.existsSync(path.join(root, 'playwright'))) return require(path.join(root, 'playwright'));
    throw new Error('playwright not found — run `npm ci` in tests/ first');
  }
}
const { chromium } = loadPlaywright();

const APP_DIR = path.resolve(process.env.APP_DIR || path.join(__dirname, '..', '..'));

// Folder of an installed npm package (works even when its "exports" hides package.json).
function pkgDir(name) {
  for (const base of require.resolve.paths(name) || []) {
    const d = path.join(base, name);
    if (fs.existsSync(path.join(d, 'package.json'))) return d;
  }
  throw new Error(`npm package "${name}" is not installed — run \`npm ci\` in tests/`);
}
const vendor = (pkg, file) => () => path.join(pkgDir(pkg), file);

// CDN URL (as written in index.html) -> local file. Versions in tests/package.json
// must match the ones pinned in index.html.
const CDN_MAP = [
  [/supabase-js@[^/]+\/dist\/umd\/supabase\.js/, () => path.join(__dirname, 'mock-supabase.js')],
  [/xlsx\/0\.18\.5\/xlsx\.full\.min\.js/, vendor('xlsx', 'dist/xlsx.full.min.js')],
  [/flatpickr\/4\.6\.13\/flatpickr\.min\.css/, vendor('flatpickr', 'dist/flatpickr.min.css')],
  [/flatpickr\/4\.6\.13\/flatpickr\.min\.js/, vendor('flatpickr', 'dist/flatpickr.min.js')],
  [/mammoth\/1\.6\.0\/mammoth\.browser\.min\.js/, vendor('mammoth', 'mammoth.browser.min.js')],
  [/Chart\.js\/4\.4\.0\/chart\.umd\.min\.js/, vendor('chart.js', 'dist/chart.umd.js')],
  [/html2canvas\/1\.4\.1\/html2canvas\.min\.js/, vendor('html2canvas', 'dist/html2canvas.min.js')],
  [/jspdf\/2\.5\.1\/jspdf\.umd\.min\.js/, vendor('jspdf', 'dist/jspdf.umd.min.js')],
  [/exceljs\/4\.4\.0\/exceljs\.min\.js/, vendor('exceljs', 'dist/exceljs.min.js')],
  [/chartjs-plugin-datalabels\/2\.2\.0\/chartjs-plugin-datalabels\.min\.js/, vendor('chartjs-plugin-datalabels', 'dist/chartjs-plugin-datalabels.min.js')],
  [/jszip\/3\.10\.1\/jszip\.min\.js/, vendor('jszip', 'dist/jszip.min.js')],
  [/docx-preview@0\.3\.7\/dist\/docx-preview\.min\.js/, vendor('docx-preview', 'dist/docx-preview.min.js')],
  // Calling Instructions PDF: look-alikes for Office fonts the device lacks
  [/century-schoolbook-l@1\.0\.0\/fonts\/(CenturySchL-[A-Za-z]+\.woff2)$/, (m) => path.join(pkgDir('century-schoolbook-l'), 'fonts', m[1])],
  [/@fontsource\/carlito@5\.3\.0\/files\/(carlito-latin-[\w-]+\.woff2)$/, (m) => path.join(pkgDir('@fontsource/carlito'), 'files', m[1])],
  [/@fontsource\/open-sans@5\.3\.1\/files\/(open-sans-latin-[\w-]+\.woff2)$/, (m) => path.join(pkgDir('@fontsource/open-sans'), 'files', m[1])],
  [/@emailjs\/browser@[^/]+\/dist\/email\.min\.js/, vendor('@emailjs/browser', 'dist/email.min.js')],
  // Import nomination OCR (lazy-loaded): library, worker, WebAssembly core, English model.
  [/tesseract\.js@6\.0\.1\/dist\/tesseract\.min\.js/, vendor('tesseract.js', 'dist/tesseract.min.js')],
  [/tesseract\.js@6\.0\.1\/dist\/worker\.min\.js/, vendor('tesseract.js', 'dist/worker.min.js')],
  [/tesseract\.js-core@6\.0\.0\/(tesseract-core[\w-]*\.(?:wasm\.js|js|wasm))$/, (m) => path.join(pkgDir('tesseract.js-core'), m[1])],
  [/@tesseract\.js-data\/eng@1\.0\.0\/4\.0\.0_best_int\/eng\.traineddata\.gz$/, vendor('@tesseract.js-data/eng', '4.0.0_best_int/eng.traineddata.gz')],
];

function createDb(opts) {
  opts = opts || {};
  const db = {
    roles: Object.assign({ 'user-operator': 'operator', 'user-operator2': 'operator', 'user-trader': 'trader' }, opts.roles || {}),
    tables: { abps_workspace: new Map(), user_roles: new Map() },
    log: [],
    // Set to a function(op) returning {data,error} to intercept any op (e.g. simulate failures).
    intercept: null,
    // Mirrors supabase_role_setup.sql's read policy. 'authenticated' = using(true); 'role' = role not null.
    readPolicy: opts.readPolicy || 'role',
    // Mirror the SQL's protection of operator-owned vessel fields in trader_update_vessels (opt-in).
    protectTraderFields: !!opts.protectTraderFields,
    realtime: opts.realtime !== false,
    realtimeEcho: !!opts.realtimeEcho,
    realtimeLog: [],
    pages: [],   // open pages (filled by openApp) — realtime delivery targets
  };
  if (opts.workspace) db.tables.abps_workspace.set('main', { id: 'main', payload: opts.workspace, version: opts.workspace.version || 1, updated_at: new Date().toISOString() });
  return db;
}

function matches(row, filters) {
  return filters.every(([kind, col, val]) => {
    if (kind === 'eq') return row[col] === val || String(row[col]) === String(val);
    if (kind === 'neq') return row[col] !== val;
    if (kind === 'in') return val.includes(row[col]);
    return true;
  });
}

function handle(db, op) {
  db.log.push(op);
  if (db.intercept) { const r = db.intercept(op); if (r) return r; }
  const role = db.roles[op.uid] || null;
  const rls = { data: null, error: { message: 'new row violates row-level security policy', code: '42501' } };
  if (op.action === 'rpc') {
    if (op.name === 'trader_update_vessels') {
      if (!role) return { data: null, error: { message: 'Not authorized: this account has no assigned role' } };
      const row = db.tables.abps_workspace.get('main');
      if (!row) return { data: null, error: { message: 'Workspace row not found' } };
      const a = op.args || {};
      if (a.expected_version != null && Number(row.version) !== Number(a.expected_version)) {
        return { data: null, error: { message: 'version_conflict', code: 'P0001' } };
      }
      row.payload = JSON.parse(JSON.stringify(row.payload));
      row.payload.state = row.payload.state || {};
      // Opt-in (db.protectTraderFields = true): mirror supabase_role_setup.sql's
      // per-nomUid merge that keeps operator-owned fields on existing vessels.
      if (db.protectTraderFields) {
        const PROT = ['bargeId', 'refuelChk', 'rfv', 'rfm', 'rfvr', 'rfmr'];
        const old = (row.payload.state.vessels || []);
        row.payload.state.vessels = (a.new_vessels || []).map(nv => {
          const ov = nv && nv.nomUid ? old.find(o => o && o.nomUid === nv.nomUid) : null;
          if (!ov) return nv;
          const out = Object.assign({}, nv); PROT.forEach(k => { delete out[k]; if (k in ov) out[k] = ov[k]; });
          return out;
        });
      } else row.payload.state.vessels = a.new_vessels || [];
      row.payload.version = a.new_version;
      row.version = a.new_version;
      row.updated_at = new Date().toISOString();
      return { data: null, error: null };
    }
    if (op.name === 'log_nomination_email') {
      // Mirrors supabase_role_setup.sql section 4b: set/clear ONE key of an email-log row.
      // Set db.noEmailLogRpc = true to emulate the SQL not having been re-run yet (PGRST202).
      if (db.noEmailLogRpc) return { data: null, error: { message: 'Could not find the function public.log_nomination_email(entry, log_id, nom_uid) in the schema cache', code: 'PGRST202' } };
      if (!role) return { data: null, error: { message: 'Not authorized: this account has no assigned role', code: 'P0001' } };
      const a = op.args || {};
      if (!['nomination_email_log', 'nomination_cancel_email_log'].includes(a.log_id)) return { data: null, error: { message: 'Invalid log id', code: 'P0001' } };
      if (!a.nom_uid) return { data: null, error: { message: 'Invalid nomination id', code: 'P0001' } };
      const t = db.tables.abps_workspace;
      const row = t.get(a.log_id) || { id: a.log_id, payload: {} };
      const payload = Object.assign({}, row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload) ? row.payload : {});
      if (a.entry == null) delete payload[a.nom_uid]; else payload[a.nom_uid] = clone(a.entry);
      t.set(a.log_id, Object.assign({}, row, { payload, version: Date.now(), updated_at: new Date().toISOString() }));
      return { data: null, error: null };
    }
    return { data: null, error: { message: 'unknown rpc ' + op.name } };
  }
  if (op.table === 'user_roles') {
    if (op.action !== 'select') return rls;
    const r = role ? { role, user_id: op.uid } : null;
    const rows = r && matches(r, op.filters) ? [r] : [];
    return shape(op, rows);
  }
  const t = db.tables[op.table] || (db.tables[op.table] = new Map());
  if (op.action === 'select') {
    if (db.readPolicy === 'role' && !role) return shape(op, []);
    return shape(op, [...t.values()].filter(r => matches(r, op.filters)).map(clone));
  }
  if (op.table === 'abps_workspace' && role !== 'operator') return rls;
  if (op.action === 'upsert' || op.action === 'insert') {
    const rows = Array.isArray(op.rows) ? op.rows : [op.rows];
    for (const r of rows) {
      if (op.action === 'insert' && t.has(r.id)) return { data: null, error: { message: 'duplicate key value violates unique constraint', code: '23505' } };
      t.set(r.id, Object.assign({}, op.action === 'upsert' ? t.get(r.id) : {}, clone(r)));
    }
    return { data: op.returning ? rows.map(clone) : null, error: null };
  }
  if (op.action === 'update') {
    const hit = [...t.values()].filter(r => matches(r, op.filters));
    hit.forEach(r => Object.assign(r, clone(op.values)));
    return { data: op.returning ? hit.map(clone) : null, error: null, count: hit.length };
  }
  if (op.action === 'delete') {
    const hit = [...t.values()].filter(r => matches(r, op.filters));
    hit.forEach(r => t.delete(r.id));
    return { data: op.returning ? hit.map(clone) : null, error: null };
  }
  return { data: null, error: { message: 'unsupported op' } };
}
// Snapshot of abps_workspace row identities, to diff into realtime events.
function wsSnapshot(db) {
  const m = new Map();
  for (const [id, r] of db.tables.abps_workspace) m.set(id, { ref: r, version: r.version, updated_at: r.updated_at, payload: r.payload });
  return m;
}
function wsEvents(before, db) {
  const out = [], ts = new Date().toISOString();
  const after = db.tables.abps_workspace;
  for (const [id, r] of after) {
    const b = before.get(id);
    const pub = { id, version: r.version, updated_at: r.updated_at };
    if (!b) out.push({ eventType: 'INSERT', schema: 'public', table: 'abps_workspace', commit_timestamp: ts, new: pub, old: {} });
    else if (b.ref !== r || b.version !== r.version || b.updated_at !== r.updated_at || b.payload !== r.payload) {
      out.push({ eventType: 'UPDATE', schema: 'public', table: 'abps_workspace', commit_timestamp: ts, new: pub, old: { id } });
    }
  }
  for (const id of before.keys()) if (!after.has(id)) out.push({ eventType: 'DELETE', schema: 'public', table: 'abps_workspace', commit_timestamp: ts, new: {}, old: { id } });
  return out;
}
// handle() + realtime fan-out to the other open pages (never awaited, so the
// writer gets its response first, as with the real server).
function handleAndBroadcast(db, op, originPage) {
  const writes = op.action !== 'select' && (op.table === 'abps_workspace' || op.action === 'rpc');
  const before = writes ? wsSnapshot(db) : null;
  const res = handle(db, op);
  if (before && db.realtime) {
    const events = wsEvents(before, db);
    if (events.length) {
      const targets = db.pages.filter(p => db.realtimeEcho || p.page !== originPage);
      db.realtimeLog.push({ at: Date.now(), from: op.uid, events, to: targets.map(p => p.uid) });
      setTimeout(() => {
        for (const t of targets) {
          if (t.page.isClosed()) continue;
          t.page.evaluate(ev => window.__mockRealtimeDeliver && window.__mockRealtimeDeliver(ev), events).catch(() => {});
        }
      }, 5);
    }
  }
  return res;
}
function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
function shape(op, rows) {
  if (op.single === 'maybe') return { data: rows[0] || null, error: null };
  if (op.single === 'one') return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } };
  return { data: rows, error: null };
}

async function launch() {
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
}

/* The answers of the two Open-Meteo APIs for the two anchorages (Fujairah, Khor Fakkan), as
   received on 10 Dec 2026 (24 hourly values instead of the 6 asked then). kind: 'air' | 'sea'. */
function weatherFixture(kind, url) {
  const hours = Array.from({ length: 24 }, (_, i) => { const d = 10 + Math.floor((10 + i) / 24), h = (10 + i) % 24; return '2026-12-' + d + 'T' + String(h).padStart(2, '0') + ':00'; });
  const ramp = (from, to, peakAt) => hours.map((_, i) => Math.round((from + (to - from) * (1 - Math.abs(i - peakAt) / 24)) * 100) / 100);
  const base = (lat, lon, extra) => Object.assign({ latitude: lat, longitude: lon, generationtime_ms: 0.1, utc_offset_seconds: 14400, timezone: 'Asia/Dubai', timezone_abbreviation: 'GMT+4', elevation: 0 }, extra);
  if (kind === 'sea') {
    const units = { time: 'iso8601', interval: 'seconds', wave_height: 'm', wave_direction: '°', wave_period: 's', swell_wave_height: 'm', swell_wave_direction: '°', swell_wave_period: 's' };
    const one = (lat, lon, c, peak, extra) => base(lat, lon, Object.assign({ current_units: units, current: Object.assign({ time: '2026-12-10T10:30', interval: 900 }, c), hourly_units: { time: 'iso8601', wave_height: 'm' }, hourly: { time: hours, wave_height: ramp(0.5, peak, 8) } }, extra));
    return [
      one(25.208336, 56.458344, { wave_height: 0.54, wave_direction: 270, wave_period: 3.6, swell_wave_height: 0.22, swell_wave_direction: 114, swell_wave_period: 5.2 }, 0.9),
      one(25.375, 56.458344, { wave_height: 0.56, wave_direction: 268, wave_period: 3.55, swell_wave_height: 0.22, swell_wave_direction: 116, swell_wave_period: 5.15 }, 1.2, { location_id: 1 }),
    ];
  }
  const units = { time: 'iso8601', interval: 'seconds', temperature_2m: '°C', wind_speed_10m: 'kn', wind_direction_10m: '°', wind_gusts_10m: 'kn', weather_code: 'wmo code', visibility: 'm' };
  const one = (lat, lon, c, peak, extra) => base(lat, lon, Object.assign({ current_units: units, current: Object.assign({ time: '2026-12-10T10:30', interval: 900 }, c), hourly_units: { time: 'iso8601', wind_gusts_10m: 'kn' }, hourly: { time: hours, wind_gusts_10m: ramp(22, peak, 5) } }, extra));
  // cell_selection=sea: the grid point on the water at the anchorage (the answers of 10 Dec 2026 12:15 UAE);
  // without it the service answers for a point on shore, about 0.1° further west
  if (/[?&]cell_selection=sea(&|$)/.test(url || '')) return [
    one(25.178228, 56.444767, { time: '2026-12-10T12:15', wind_speed_10m: 16.8, wind_direction_10m: 281, wind_gusts_10m: 22.4 }, 27.4),
    one(25.341145, 56.43062, { time: '2026-12-10T12:15', wind_speed_10m: 18.0, wind_direction_10m: 280, wind_gusts_10m: 24.7 }, 30.1, { location_id: 1 }),
  ];
  return [
    one(25.167046, 56.35093, { temperature_2m: 24.0, wind_speed_10m: 15.6, wind_direction_10m: 272, wind_gusts_10m: 23.9, weather_code: 0, visibility: 32480 }, 27.4),
    one(25.433947, 56.330856, { temperature_2m: 24.8, wind_speed_10m: 16.4, wind_direction_10m: 280, wind_gusts_10m: 27.0, weather_code: 3, visibility: 32880 }, 30.1, { location_id: 1 }),
  ];
}

/* opts: appDir (default H.APP_DIR), uid ('user-operator'), signedOut (false),
   localStorage ({key: value} seeded before load), viewport, timezoneId ('Asia/Dubai'),
   offline (false), csp (Content-Security-Policy header value for index.html),
   beforeLoad (async (ctx, page) => {} run before the app is loaded) */
async function openApp(browser, db, opts) {
  opts = Object.assign({}, opts || {});
  opts.appDir = opts.appDir || APP_DIR;
  // opts.context: extra context options (a phone: { hasTouch: true, isMobile: true, … })
  const ctx = await browser.newContext(Object.assign({
    serviceWorkers: 'block',
    viewport: opts.viewport || { width: 1400, height: 900 },
    timezoneId: opts.timezoneId || 'Asia/Dubai',
    acceptDownloads: true,
  }, opts.context || {}));
  const errors = [];
  let page = null;
  // opts.now (Date or ms): the page's clock starts at that moment and runs on from there —
  // for what must keep working in the years to come. Only "now" moves: timers are untouched.
  if (opts.now != null) {
    await ctx.addInitScript((t) => {
      const Real = Date, off = t - Real.now();
      class FlowDate extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); } static now() { return Real.now() + off; } }
      window.Date = FlowDate;
    }, +new Date(opts.now));
  }
  await ctx.exposeFunction('__mockDb', (s) => JSON.stringify(handleAndBroadcast(db, JSON.parse(s), page)));
  const uid = opts.uid || 'user-operator';
  const ls = opts.localStorage || {};
  await ctx.addInitScript(([uid, signedOut, ls]) => {
    window.__mockUid = uid; window.__mockSignedOut = signedOut;
    try { if (!sessionStorage.getItem('__seeded')) { for (const k in ls) localStorage.setItem(k, ls[k]); sessionStorage.setItem('__seeded', '1'); } } catch (e) {}
  }, [uid, !!opts.signedOut, ls]);
  await ctx.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith('https://flow.test/')) {
      let p = decodeURIComponent(new URL(url).pathname);
      if (p === '/' || !path.extname(p)) p = '/index.html';
      const f = path.join(opts.appDir, p);
      if (fs.existsSync(f)) {
        if (p === '/index.html') {
          // supabase-js is replaced by a mock, so its SRI hash can never match: drop
          // integrity on that one tag only (other CDN files are the real npm bytes).
          const html = fs.readFileSync(f, 'utf8').replace(/(<script[^>]*supabase-js@[^>]*?)\s+integrity="[^"]*"/, '$1');
          const headers = { 'content-type': 'text/html; charset=utf-8' };
          if (opts.csp) headers['content-security-policy'] = opts.csp;
          return route.fulfill({ status: 200, body: html, headers });
        }
        return route.fulfill({ path: f });
      }
      return route.fulfill({ status: 404, body: 'not found' });
    }
    for (const [re, fileOf] of CDN_MAP) {
      const m = url.match(re);
      if (m) {
        const file = fileOf(m);
        const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.woff2') ? 'font/woff2' : file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.gz') ? 'application/gzip' : 'application/javascript';
        if (db.cdnLog) db.cdnLog.push(url);
        return route.fulfill({ path: file, headers: { 'access-control-allow-origin': '*', 'content-type': type } });
      }
    }
    if (/fonts\.(googleapis|gstatic)\.com/.test(url)) return route.fulfill({ status: 200, body: '', headers: { 'content-type': 'text/css' } });
    // Open-Meteo (the weather strip in the Dashboard banner): a fixed answer in the real shape, so every suite is
    // deterministic and offline. db.weather: 'fail' (HTTP 503), 'abort' (connection dropped),
    // 'fail-sea' (only the marine API fails) or a function (kind, url) → body; db.wxLog collects the URLs.
    const wx = url.match(/^https:\/\/(api|marine-api)\.open-meteo\.com\//);
    if (wx) {
      const kind = wx[1] === 'api' ? 'air' : 'sea', mode = db.weather;
      if (db.wxLog) db.wxLog.push(url);
      const hdr = { 'access-control-allow-origin': '*', 'content-type': 'application/json; charset=utf-8' };
      if (mode === 'abort') return route.abort();
      if (mode === 'fail' || (mode === 'fail-sea' && kind === 'sea')) return route.fulfill({ status: 503, body: '{"error":true,"reason":"unavailable"}', headers: hdr });
      return route.fulfill({ status: 200, body: JSON.stringify(typeof mode === 'function' ? mode(kind, url) : weatherFixture(kind, url)), headers: hdr });
    }
    if (/^(data|blob):/.test(url)) return route.continue();
    if (opts.allowUnknown) return route.continue();
    errors.push('BLOCKED external request: ' + url);
    return route.abort();
  });
  page = await ctx.newPage();
  // opts.beforeLoad(ctx, page): e.g. page.clock.setSystemTime(...) to fake the date
  if (opts.beforeLoad) await opts.beforeLoad(ctx, page);
  const entry = { page, uid };
  if (db.pages) { db.pages.push(entry); page.on('close', () => { const i = db.pages.indexOf(entry); if (i !== -1) db.pages.splice(i, 1); }); }
  page.on('pageerror', e => errors.push('pageerror: ' + (e.stack || e.message)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  page.on('dialog', d => { (opts.onDialog || (dd => dd.accept()))(d); });
  // Navigation trail: CI has (rarely) lost a page mid-test ("Execution context was
  // destroyed"). Every page records what could have caused a navigation (reload paths,
  // beforeunload, navigation requests, crashes); a failure carries that trail, so it names
  // its cause. Reproduced under load: no navigation at all, same document — see below.
  const trail = [];
  let loaded = false, origin0 = '';
  const t0 = Date.now(), stamp = () => '+' + ((Date.now() - t0) / 1000).toFixed(1) + 's ';
  page.on('framenavigated', f => { if (loaded && f === page.mainFrame()) trail.push(stamp() + 'navigated ' + f.url().slice(0, 120)); });
  page.on('request', r => { if (loaded && r.isNavigationRequest()) trail.push(stamp() + 'navigation request ' + r.url().slice(0, 120)); });
  page.on('crash', () => trail.push(stamp() + 'page crashed'));
  page.on('console', m => { if (/^NAVTRAIL /.test(m.text())) trail.push(stamp() + m.text().slice(9, 400)); });
  const evaluate = page.evaluate.bind(page);
  page.evaluate = async function() {
    try { return await evaluate.apply(null, arguments); }
    catch (e) {
      if (e && /Execution context was destroyed|Target closed|has been closed/.test(String(e.message))) {
        await new Promise(r => setTimeout(r, 600)); // the navigation / console events arrive just after the context dies
        // Under heavy CPU load Chromium has (rarely) dropped the page's script context with NO
        // navigation: same document (performance.timeOrigin unchanged), nothing in the trail. The
        // app did nothing — retry that step once, and say so. A real navigation still fails.
        let now = '';
        try { now = String(await evaluate(() => performance.timeOrigin)); } catch (x) {}
        if (/Execution context was destroyed/.test(String(e.message)) && origin0 && now === origin0 && !trail.length) {
          console.log('[harness] page.evaluate lost its context without any navigation (same document) — retried once');
          return await evaluate.apply(null, arguments);
        }
        const t = ' | page trail: ' + (JSON.stringify(trail.slice(-12)) || '[]') + ' | document ' + (now === origin0 ? 'same' : 'replaced (' + origin0 + ' → ' + (now || '?') + ')');
        e.message += t;
        if (typeof e.stack === 'string') { const nl = e.stack.indexOf('\n'); e.stack = (nl === -1 ? e.stack : e.stack.slice(0, nl)) + t + (nl === -1 ? '' : e.stack.slice(nl)); } // tests print the stack
      }
      throw e;
    }
  };
  await page.goto('https://flow.test/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(opts.settleMs == null ? 2500 : opts.settleMs);
  loaded = true;
  try { origin0 = String(await evaluate(() => performance.timeOrigin)); } catch (e) {}
  try {
    await evaluate(() => {
      ['_buildReload', '_buildOffer', 'operatorLogout', 'wipeSupabaseWorkspace', 'nuclearClear'].forEach(n => { const o = window[n]; if (typeof o === 'function') window[n] = function() { console.log('NAVTRAIL called ' + n + ' ' + (new Error().stack || '').split('\n').slice(2, 6).join(' | ')); return o.apply(this, arguments); }; });
      window.addEventListener('beforeunload', () => { let br = ''; try { br = sessionStorage.getItem('flow_build_reload') || ''; } catch (e) {} console.log('NAVTRAIL beforeunload' + (br ? ' build-reload=' + br : '')); });
    });
  } catch (e) { /* diagnostics only */ }
  return { ctx, page, errors, trail };
}

module.exports = { APP_DIR, CDN_MAP, createDb, handle, handleAndBroadcast, launch, openApp, weatherFixture };
