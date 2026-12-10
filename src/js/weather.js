/* ─── WEATHER (Dashboard banner) — wind, sea and swell at the two anchorages ───
   (10 Dec 2026: "add current weather forecast of FUJ and KFK as widget"; then "show the wind
   and swells in minimal format" in the banner, and the large card removed: "just this is fine")
   Open-Meteo, no key: the forecast API (wind, gusts) and the marine API (waves, swell), both for the
   two anchorage positions in one request each.
   Model data for planning — not a measurement, not a go / no-go.
   Nothing goes into the workspace: the last answer is kept in this browser only
   (localStorage), so the strip is filled at once and still shows something offline.
   Asked again when the Dashboard is opened and the answer is over 30 min old. */
const _WX_PLACES = [
  { key: 'FUJ', name: 'Fujairah', lat: 25.18, lon: 56.45 },
  { key: 'KFK', name: 'Khor Fakkan', lat: 25.37, lon: 56.43 },
];
const _WX_KEY = 'flow_weather_v1', _WX_FRESH_MS = 30 * 60000, _WX_OLD_MS = 3 * 3600000, _WX_TIMEOUT_MS = 15000;
let _wx = null, _wxBusy = false, _wxFailed = false, _wxTriedAt = 0;

function _wxUrl(kind) {
  const lat = _WX_PLACES.map(function(p) { return p.lat; }).join(','), lon = _WX_PLACES.map(function(p) { return p.lon; }).join(',');
  const tail = '&timezone=Asia%2FDubai';
  if (kind === 'sea') return 'https://marine-api.open-meteo.com/v1/marine?latitude=' + lat + '&longitude=' + lon +
    '&current=wave_height,swell_wave_height,swell_wave_direction' + tail;
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
    '&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kn&cell_selection=sea' + tail;
}
// cell_selection=sea: without it the forecast API answers for a grid point on shore (about 0.1° west of the
// anchorage, by the town); with it, for the point on the water (10 Dec 2026: "the wind in the FUJ anchorage is
// 29 knots now, why is it not showing"). The marine API is on the water either way.
function _wxNum(x) { return typeof x === 'number' && isFinite(x) ? x : null; }
// one answer of either API → per place (the API answers a list in the order asked; one place alone: an object)
function _wxParse(kind, json) {
  const list = Array.isArray(json) ? json : [json], out = {};
  _WX_PLACES.forEach(function(p, i) {
    const r = list[i]; if (!r || typeof r !== 'object' || !r.current) return;
    const c = r.current;
    out[p.key] = kind === 'sea'
      ? { time: String(c.time || ''), wave: _wxNum(c.wave_height), swell: _wxNum(c.swell_wave_height), swellDir: _wxNum(c.swell_wave_direction) }
      : { time: String(c.time || ''), wind: _wxNum(c.wind_speed_10m), dir: _wxNum(c.wind_direction_10m), gust: _wxNum(c.wind_gusts_10m) };
  });
  return out;
}
function _wxCacheRead() {
  try { const o = JSON.parse(localStorage.getItem(_WX_KEY) || 'null'); return o && typeof o === 'object' && Number(o.at) > 0 && o.air && typeof o.air === 'object' ? o : null; } catch (e) { return null; }
}
async function _wxGet(kind) {
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = setTimeout(function() { try { if (ctl) ctl.abort(); } catch (e) {} }, _WX_TIMEOUT_MS);
  try {
    const res = await fetch(_wxUrl(kind), { signal: ctl ? ctl.signal : undefined, credentials: 'omit', cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const got = _wxParse(kind, await res.json());
    if (!Object.keys(got).length) throw new Error('empty answer');
    return got;
  } finally { clearTimeout(t); }
}
// Ask both APIs. force: also when the last answer is still fresh (a click on the strip).
// A call that fails (a dropped connection) is tried once more by itself 20 s later.
async function refreshWeather(force, isRetry) {
  if (!_wx) _wx = _wxCacheRead();
  renderWeather();
  if (_wxBusy) return;
  // the Dashboard is drawn behind the login gate too: nothing is asked (or stored) before sign-in
  if (typeof _abpsAppStarted !== 'undefined' && !_abpsAppStarted) return;
  if (!force && _wx && Date.now() - _wx.at < _WX_FRESH_MS) return;
  // the Dashboard redraws often: after a failure it does not ask again by itself for 5 min
  if (!force && Date.now() - _wxTriedAt < 5 * 60000) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { _wxFailed = true; renderWeather(); return; }
  _wxBusy = true; _wxTriedAt = Date.now(); renderWeather();
  let air = null, sea = null;
  try {
    const got = await Promise.all([_wxGet('air').catch(function() { return null; }), _wxGet('sea').catch(function() { return null; })]);
    air = got[0]; sea = got[1];
  } catch (e) {}
  _wxBusy = false;
  if (air) {
    // the sea state of the last answer is kept when only the marine call failed this time
    _wx = { at: Date.now(), air: air, sea: sea || (_wx && _wx.sea) || null, seaAt: sea ? Date.now() : ((_wx && _wx.seaAt) || 0) };
    _wxFailed = false;
    try { localStorage.setItem(_WX_KEY, JSON.stringify(_wx)); } catch (e) {}
  } else _wxFailed = true;
  if ((!air || !sea) && !isRetry) setTimeout(function() { if (_currentPage === 'dashboard') refreshWeather(true, true); }, 20000);
  renderWeather();
}
const _WX_COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
function _wxCompass(deg) { return deg == null ? '' : _WX_COMPASS[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16]; }
function _wxFix(x, d) { return x == null ? '—' : (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
// an arrow pointing where the wind / the waves are going (the figure given is where they come FROM)
function _wxArrow(deg) {
  if (deg == null) return '';
  return '<svg class="wx-arrow" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style="transform:rotate(' + ((Math.round(deg) + 180) % 360) + 'deg)"><path d="M12 3l6 9h-4v9h-4v-9H6z" fill="currentColor"/></svg>';
}
// Top right of the Dashboard banner: wind (average, G = gusts), sea (all waves) and swell per anchorage.
function renderWeather() {
  const el = document.getElementById('dash-hero-wx'); if (!el) return;
  el.classList.toggle('busy', _wxBusy);
  if (!_wx || !_wx.air) { el.hidden = true; el.innerHTML = ''; return; }
  const old = Date.now() - _wx.at > _WX_OLD_MS, stale = old || _wxFailed;
  const cell = function(key, html) { return '<span class="hwx-c" data-wx-hero="' + key + '">' + html + '</span>'; };
  let h = '<span class="hwx-h"></span><span class="hwx-h">Wind</span><span class="hwx-h">Sea</span><span class="hwx-h">Swell</span>';
  _WX_PLACES.forEach(function(p) {
    const a = _wx.air[p.key], s = (_wx.sea || {})[p.key];
    h += '<span class="hwx-p" title="' + esc(p.name) + ' anchorage">' + esc(p.key) + '</span>' +
      cell(p.key + '-wind', a && a.wind != null ? _wxArrow(a.dir) + _wxFix(a.wind, 0) + (a.gust != null ? ' <i class="hwx-g" title="gusts">G</i> ' + _wxFix(a.gust, 0) : '') + ' kn' + (a.dir != null ? ' <i>' + _wxCompass(a.dir) + '</i>' : '') : '—') +
      cell(p.key + '-sea', s && s.wave != null ? _wxFix(s.wave, 1) + ' m' : '—') +
      cell(p.key + '-swell', s && s.swell != null ? _wxArrow(s.swellDir) + _wxFix(s.swell, 1) + ' m' + (s.swellDir != null ? ' <i>' + _wxCompass(s.swellDir) + '</i>' : '') : '—');
  });
  const first = (_wx.air[_WX_PLACES[0].key] || {}).time || '';
  if (stale) h += '<span class="hwx-old">' + (old ? 'old forecast' : 'could not refresh') + ' · ' + fmt24(new Date(_wx.at)) + '</span>';
  el.innerHTML = h;
  el.title = (first ? 'Forecast for ' + first.slice(11, 16) + ' UAE · ' : '') + 'updated ' + fmt24(new Date(_wx.at)) +
    ' · average wind at 10 m, G = gusts · forecast model, not a measurement · weather data by Open-Meteo.com — click to refresh';
  el.classList.toggle('stale', stale);
  el.hidden = false;
}
