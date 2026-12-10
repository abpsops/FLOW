/* ─── WEATHER (Dashboard) — wind, sea and visibility at the two anchorages ───
   (10 Dec 2026: "add current weather forecast of FUJ and KFK as widget")
   Open-Meteo, no key: the forecast API (wind, gusts, visibility, sky, temperature) and the
   marine API (waves, swell), both for the two anchorage positions in one request each.
   Model data for planning — not a measurement, not a go / no-go.
   Nothing goes into the workspace: the last answer is kept in this browser only
   (localStorage), so the card is filled at once and still shows something offline.
   Asked again when the Dashboard is opened and the answer is over 30 min old. */
const _WX_PLACES = [
  { key: 'FUJ', name: 'Fujairah', sub: 'Anchorage', lat: 25.18, lon: 56.45 },
  { key: 'KFK', name: 'Khor Fakkan', sub: 'Anchorage', lat: 25.37, lon: 56.43 },
];
const _WX_KEY = 'flow_weather_v1', _WX_FRESH_MS = 30 * 60000, _WX_OLD_MS = 3 * 3600000, _WX_TIMEOUT_MS = 15000;
let _wx = null, _wxBusy = false, _wxFailed = false, _wxTriedAt = 0;

function _wxUrl(kind) {
  const lat = _WX_PLACES.map(function(p) { return p.lat; }).join(','), lon = _WX_PLACES.map(function(p) { return p.lon; }).join(',');
  const tail = '&timezone=Asia%2FDubai&forecast_hours=24';
  if (kind === 'sea') return 'https://marine-api.open-meteo.com/v1/marine?latitude=' + lat + '&longitude=' + lon +
    '&current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_direction,swell_wave_period&hourly=wave_height' + tail;
  return 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon +
    '&current=temperature_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m,weather_code,visibility&hourly=wind_gusts_10m&wind_speed_unit=kn' + tail;
}
function _wxNum(x) { return typeof x === 'number' && isFinite(x) ? x : null; }
// the highest value of an hourly series and its hour ('15:00')
function _wxPeak(h, field) {
  if (!h || !Array.isArray(h[field]) || !Array.isArray(h.time)) return null;
  let best = null;
  h[field].forEach(function(v, i) { v = _wxNum(v); if (v != null && (!best || v > best.v)) best = { v: v, at: String(h.time[i] || '').slice(11, 16) }; });
  return best;
}
// one answer of either API → per place (the API answers a list in the order asked; one place alone: an object)
function _wxParse(kind, json) {
  const list = Array.isArray(json) ? json : [json], out = {};
  _WX_PLACES.forEach(function(p, i) {
    const r = list[i]; if (!r || typeof r !== 'object' || !r.current) return;
    const c = r.current;
    out[p.key] = kind === 'sea'
      ? { time: String(c.time || ''), wave: _wxNum(c.wave_height), waveDir: _wxNum(c.wave_direction), wavePeriod: _wxNum(c.wave_period), swell: _wxNum(c.swell_wave_height), swellDir: _wxNum(c.swell_wave_direction), swellPeriod: _wxNum(c.swell_wave_period), peak: _wxPeak(r.hourly, 'wave_height') }
      : { time: String(c.time || ''), temp: _wxNum(c.temperature_2m), wind: _wxNum(c.wind_speed_10m), dir: _wxNum(c.wind_direction_10m), gust: _wxNum(c.wind_gusts_10m), code: _wxNum(c.weather_code), vis: _wxNum(c.visibility), peak: _wxPeak(r.hourly, 'wind_gusts_10m') };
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
// Ask both APIs. force: also when the last answer is still fresh (the Refresh button).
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
// WMO weather code → words + a symbol (night: 18:00–06:00 UAE time)
function _wxSky(code, time) {
  const hr = Number(String(time || '').slice(11, 13)), night = isFinite(hr) && String(time || '').length >= 13 && (hr >= 18 || hr < 6);
  if (code == null) return { txt: '', icon: '' };
  if (code === 0) return { txt: 'Clear', icon: night ? '🌙' : '☀️' };
  if (code === 1) return { txt: 'Mainly clear', icon: night ? '🌙' : '🌤️' };
  if (code === 2) return { txt: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { txt: 'Overcast', icon: '☁️' };
  if (code === 45 || code === 48) return { txt: 'Fog', icon: '🌫️' };
  if (code >= 51 && code <= 57) return { txt: 'Drizzle', icon: '🌦️' };
  if (code >= 61 && code <= 67) return { txt: 'Rain', icon: '🌧️' };
  if (code >= 71 && code <= 77) return { txt: 'Snow', icon: '🌨️' };
  if (code >= 80 && code <= 82) return { txt: 'Rain showers', icon: '🌧️' };
  if (code >= 95) return { txt: 'Thunderstorm', icon: '⛈️' };
  return { txt: 'Cloudy', icon: '☁️' };
}
function _wxFix(x, d) { return x == null ? '—' : (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); }
// an arrow pointing where the wind / the waves are going (the figure given is where they come FROM)
function _wxArrow(deg) {
  if (deg == null) return '';
  return '<svg class="wx-arrow" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style="transform:rotate(' + ((Math.round(deg) + 180) % 360) + 'deg)"><path d="M12 3l6 9h-4v9h-4v-9H6z" fill="currentColor"/></svg>';
}
function _wxPlaceHtml(p) {
  const a = (_wx.air || {})[p.key], s = (_wx.sea || {})[p.key];
  if (!a) return '<div class="wx-place" data-wx="' + p.key + '"><div class="wx-place-head"><div><div class="wx-name">' + esc(p.name) + '</div><div class="wx-sub">' + esc(p.sub) + '</div></div></div><div class="wx-empty">No forecast for this position.</div></div>';
  const sky = _wxSky(a.code, a.time);
  const visNm = a.vis == null ? null : a.vis / 1852, visKm = a.vis == null ? null : a.vis / 1000;
  const stat = function(cls, label, main, unit, note, key) {
    return '<div class="wx-stat ' + cls + '"><div class="wx-stat-l">' + label + '</div><div class="wx-stat-v" data-wx="' + p.key + '-' + key + '">' + main + (unit ? ' <span class="wx-unit">' + unit + '</span>' : '') + '</div><div class="wx-stat-n">' + note + '</div></div>';
  };
  const peaks = [];
  if (a.peak) peaks.push('gusts up to <b>' + _wxFix(a.peak.v, 0) + ' kn</b>' + (a.peak.at ? ' (' + esc(a.peak.at) + ')' : ''));
  if (s && s.peak) peaks.push('waves up to <b>' + _wxFix(s.peak.v, 1) + ' m</b>' + (s.peak.at ? ' (' + esc(s.peak.at) + ')' : ''));
  return '<div class="wx-place" data-wx="' + p.key + '">' +
    '<div class="wx-place-head"><div><div class="wx-name">' + esc(p.name) + '</div><div class="wx-sub">' + esc(p.sub) + (sky.txt ? ' · ' + sky.txt : '') + '</div></div>' +
      '<div class="wx-now"><span class="wx-icon" aria-hidden="true">' + sky.icon + '</span><span class="wx-temp" data-wx="' + p.key + '-temp">' + _wxFix(a.temp, 0) + '°C</span></div></div>' +
    '<div class="wx-stats">' +
      stat('wind', 'Wind', _wxArrow(a.dir) + _wxFix(a.wind, 0), 'kn', (a.dir != null ? 'from ' + _wxCompass(a.dir) + ' · ' : '') + 'gusts <b>' + _wxFix(a.gust, 0) + ' kn</b>', 'wind') +
      (s ? stat('sea', 'Waves', _wxArrow(s.waveDir) + _wxFix(s.wave, 1), 'm', (s.wavePeriod != null ? _wxFix(s.wavePeriod, 0) + ' s' : '') + (s.swell != null ? (s.wavePeriod != null ? ' · ' : '') + 'swell ' + _wxFix(s.swell, 1) + ' m' + (s.swellDir != null ? ' from ' + _wxCompass(s.swellDir) : '') : ''), 'wave')
         : stat('sea', 'Waves', '—', '', 'sea state not available', 'wave')) +
      stat('vis', 'Visibility', _wxFix(visNm, 1), 'NM', visKm == null ? '' : _wxFix(visKm, visKm < 10 ? 1 : 0) + ' km', 'vis') +
    '</div>' +
    (peaks.length ? '<div class="wx-next">Next 24 h: ' + peaks.join(' · ') + '</div>' : '') +
  '</div>';
}
// The same figures in short form, top right of the Dashboard banner: wind, sea (all waves) and swell per anchorage.
function renderWeatherHero() {
  const el = document.getElementById('dash-hero-wx'); if (!el) return;
  if (!_wx || !_wx.air) { el.hidden = true; el.innerHTML = ''; return; }
  const old = Date.now() - _wx.at > _WX_OLD_MS, stale = old || _wxFailed;
  const cell = function(key, html) { return '<span class="hwx-c" data-wx-hero="' + key + '">' + html + '</span>'; };
  let h = '<span class="hwx-h"></span><span class="hwx-h">Wind</span><span class="hwx-h">Sea</span><span class="hwx-h">Swell</span>';
  _WX_PLACES.forEach(function(p) {
    const a = _wx.air[p.key], s = (_wx.sea || {})[p.key];
    h += '<span class="hwx-p">' + esc(p.key) + '</span>' +
      cell(p.key + '-wind', a ? _wxArrow(a.dir) + _wxFix(a.wind, 0) + ' kn' + (a.dir != null ? ' <i>' + _wxCompass(a.dir) + '</i>' : '') : '—') +
      cell(p.key + '-sea', s && s.wave != null ? _wxFix(s.wave, 1) + ' m' : '—') +
      cell(p.key + '-swell', s && s.swell != null ? _wxArrow(s.swellDir) + _wxFix(s.swell, 1) + ' m' + (s.swellDir != null ? ' <i>' + _wxCompass(s.swellDir) + '</i>' : '') : '—');
  });
  const first = (_wx.air[_WX_PLACES[0].key] || {}).time || '';
  if (stale) h += '<span class="hwx-old">' + (old ? 'old forecast' : 'could not refresh') + ' · ' + fmt24(new Date(_wx.at)) + '</span>';
  el.innerHTML = h;
  el.title = (first ? 'Forecast for ' + first.slice(11, 16) + ' UAE · ' : '') + 'updated ' + fmt24(new Date(_wx.at)) + ' · Open-Meteo — click for the weather card';
  el.classList.toggle('stale', stale);
  el.hidden = false;
}
function renderWeather() {
  renderWeatherHero();
  const el = document.getElementById('dash-weather'); if (!el) return;
  const st = document.getElementById('dash-weather-status'), btn = document.getElementById('dash-weather-refresh');
  if (btn) { btn.disabled = _wxBusy; btn.textContent = _wxBusy ? 'Updating…' : 'Refresh'; }
  if (!_wx) {
    el.innerHTML = '<div class="wx-empty">' + (_wxBusy ? 'Loading the forecast…' : (_wxFailed ? 'The forecast could not be loaded — check the connection, then Refresh.' : 'Loading the forecast…')) + '</div>';
    if (st) { st.textContent = ''; st.className = 'wx-status'; }
    return;
  }
  el.innerHTML = _WX_PLACES.map(_wxPlaceHtml).join('');
  if (st) {
    const age = Date.now() - _wx.at, old = age > _WX_OLD_MS;
    const first = (_wx.air[_WX_PLACES[0].key] || {}).time || '';
    st.textContent = (first ? 'Forecast for ' + first.slice(11, 16) + ' UAE · ' : '') + 'updated ' + fmt24(new Date(_wx.at)) +
      (_wxFailed ? ' · could not refresh' + (old ? ' — this is old' : '') : (old ? ' · old' : ''));
    st.className = 'wx-status' + ((_wxFailed || old) ? ' warn' : '');
  }
}
