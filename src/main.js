import './style.css';
import { fetchLive, salinityFromConductance } from './usgs.js';
import { swimIndex } from './swim.js';
import { formatCoord, formatDistance, getPosition, haversineKm } from './geo.js';

const BASE = import.meta.env.BASE_URL;
const $ = (s, el = document) => el.querySelector(s);

const state = {
  locations: [],
  byId: new Map(),
  selected: null,
  filter: 'all',
  units: localStorage.getItem('mg-units') || 'C',
  theme: document.documentElement.dataset.theme || 'dark',
  globe: null,
  user: null,
};

const METRICS = [
  { key: 'temperature', label: 'Temperature', unit: '°C', icon: 'thermo', range: [0, 35], digits: 1 },
  { key: 'dissolvedOxygen', label: 'Dissolved oxygen', unit: 'mg/L', icon: 'bubble', range: [0, 12], digits: 1, good: (v) => v >= 5 },
  { key: 'salinity', label: 'Salinity', unit: 'PSU', icon: 'salt', range: [0, 42], digits: 1 },
  { key: 'ph', label: 'pH', unit: '', icon: 'ph', range: [5, 10], digits: 2 },
  { key: 'turbidity', label: 'Turbidity', unit: 'NTU', icon: 'eye', range: [0, 100], digits: 1, invert: true },
];

const IUCN = {
  CR: 'Critically Endangered',
  EN: 'Endangered',
  VU: 'Vulnerable',
  NT: 'Near Threatened',
  LC: 'Least Concern',
  DD: 'Data Deficient',
};

init();

async function init() {
  applyThemeButton();
  $('#btn-units').textContent = `°${state.units}`;
  $('#btn-units').setAttribute('aria-label', `°${state.units}: switch temperature units`);

  let data;
  try {
    const res = await fetch(`${BASE}data/locations.json`);
    data = await res.json();
  } catch {
    toast('Could not load the water data. Please refresh.');
    return;
  }
  state.locations = data.locations;
  data.locations.forEach((l) => state.byId.set(l.id, l));

  renderList();
  $('#menu-count').textContent = data.locations.length;
  $('#btn-list').setAttribute('aria-label', `Show list of ${data.locations.length} waters`);

  bindUI();
  const fromHash = decodeURIComponent(location.hash.slice(1));
  if (fromHash && state.byId.has(fromHash)) select(fromHash, { from: 'hash' });

  // three.js + globe.gl are the heavy part (~580 kB gzip). Load them only after
  // the page has finished loading and the main thread is idle, so the list,
  // search and details panel are usable straight away.
  // The WebGL probe itself is not free, so it also waits for idle time.
  whenIdle(() => {
    const gl = probeWebGL();
    if (!gl.ok) {
      $('#globe-fallback').hidden = false;
      $('#globe-poster')?.remove();
    } else if (gl.software) {
      // Without a GPU a constantly animating globe makes the whole page sluggish,
      // so keep the static poster and let people opt in.
      const b = $('#globe-start');
      b.hidden = false;
      b.addEventListener('click', () => {
        b.hidden = true;
        startGlobe();
      });
    } else startGlobe();
  });

  if (window.matchMedia('(pointer: coarse)').matches) $('#hint').textContent = 'Drag to rotate · pinch to zoom · tap a red marker';
  setTimeout(() => $('#hint')?.classList.add('is-hidden'), 7000);
}

async function startGlobe() {
  try {
    const { createGlobe } = await import('./globe.js');
    state.globe = createGlobe($('#globe'), {
      locations: state.locations,
      onSelect: select,
      theme: state.theme,
      onReady: () => {
        // Give the textures a couple of frames to upload, then cross-fade from the poster.
        setTimeout(() => document.body.classList.add('globe-ready'), 250);
        setTimeout(() => $('#globe-poster')?.remove(), 1600);
      },
    });
    if (state.selected) state.globe.select(state.selected);
    if (state.user) state.globe.setUser(state.user);
  } catch (e) {
    console.error(e);
    $('#globe-fallback').hidden = false;
    $('#globe-poster')?.remove();
  }
}

// Run fn once: on the first user interaction, or shortly after the page has
// loaded and the main thread is idle, whichever comes first.
function whenIdle(fn) {
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => window.removeEventListener(t, go));
    fn();
  };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => window.addEventListener(t, go, { once: true, passive: true }));
  const later = () => setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 2000 }) : go()), 1500);
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}

/* ---------------- List & filters ---------------- */

function matchesFilter(l) {
  switch (state.filter) {
    case 'nerrs':
      return !!l.nerrs;
    case 'live':
      return !!l.usgs;
    case 'cr':
      return l.species.some((s) => s.iucn === 'CR');
    default:
      return true;
  }
}

function renderList() {
  const list = $('#water-list');
  const items = state.locations.filter(matchesFilter);
  $('#count').textContent = `(${items.length})`;
  list.innerHTML = items
    .map((l) => {
      const worst = worstStatus(l);
      return `<li><button class="water-item${state.selected?.id === l.id ? ' is-active' : ''}" data-id="${l.id}" ${
        state.selected?.id === l.id ? 'aria-current="true"' : ''
      }>
        <span class="wi-dot" aria-hidden="true"></span>
        <span class="wi-main"><strong>${esc(l.name)}</strong><small>${esc(l.region)} · ${esc(l.type)}</small></span>
        <span class="wi-tags">
          ${l.usgs ? '<span class="tag tag-live" title="Live USGS data">LIVE</span>' : ''}
          ${worst ? `<span class="tag tag-${worst.toLowerCase()}" title="Most threatened species: ${IUCN[worst]}">${worst}</span>` : ''}
        </span>
      </button></li>`;
    })
    .join('');
}

function worstStatus(l) {
  const order = ['CR', 'EN', 'VU', 'NT'];
  for (const o of order) if (l.species.some((s) => s.iucn === o)) return o;
  return null;
}

/* ---------------- Selection & panel ---------------- */

function select(id, { from } = {}) {
  const loc = state.byId.get(id);
  if (!loc) return;
  state.selected = loc;
  if (from !== 'hash') history.replaceState(null, '', `#${id}`);
  state.globe?.select(loc);
  renderList();
  renderPanel(loc);
  document.body.classList.add('has-panel');
  closeSidebarMobile();
  $('#hint')?.classList.add('is-hidden');
  if (loc.usgs) loadLive(loc);
}

function closePanel() {
  state.selected = null;
  state.lastRender = null;
  $('#panel').hidden = true;
  document.body.classList.remove('has-panel');
  history.replaceState(null, '', location.pathname + location.search);
  state.globe?.select(null);
  state.globe?.resetView();
  renderList();
}

function metricsFor(loc, live) {
  const out = {};
  const ref = loc.reference || {};
  for (const m of METRICS) {
    if (Number.isFinite(ref[m.key])) out[m.key] = { value: ref[m.key], source: 'reference' };
  }
  if (live?.values) {
    const v = live.values;
    const map = { temperature: v.temperature, dissolvedOxygen: v.dissolvedOxygen, ph: v.ph, turbidity: v.turbidity };
    for (const [k, val] of Object.entries(map)) if (val) out[k] = { value: val.value, source: 'live', time: val.time };
    if (v.salinity) out.salinity = { value: v.salinity.value, source: 'live', time: v.salinity.time };
    else if (v.conductance) {
      const s = salinityFromConductance(v.conductance.value);
      if (s !== null) out.salinity = { value: s, source: 'live', derived: true, time: v.conductance.time, conductance: v.conductance.value };
    }
  }
  return out;
}

function renderPanel(loc, live = null, liveState = loc.usgs ? 'loading' : 'none') {
  const sameLoc = state.lastRender?.loc === loc;
  state.lastRender = { loc, live, liveState };
  const panel = $('#panel');
  const body = $('#panel-body');
  const prevScroll = body.scrollTop;
  const metrics = metricsFor(loc, live);
  const idx = swimIndex(metrics, { special: loc.special });
  const liveCount = Object.values(metrics).filter((m) => m.source === 'live').length;
  const temp = metrics.temperature;

  body.innerHTML = `
    <header class="hero tone-${idx.tone}">
      <div class="hero-top">
        <p class="eyebrow">${esc(loc.type)}${loc.nerrs ? ' · NOAA Estuarine Research Reserve' : ''}</p>
        <h2 id="panel-title">${esc(loc.name)}</h2>
        <p class="hero-region">${esc(loc.region)} · <span class="mono">${formatCoord(loc.lat, loc.lng)}</span></p>
      </div>
      <div class="hero-main">
        <button type="button" class="hero-temp" data-action="units" aria-label="Water temperature ${temp ? fmtTemp(temp.value) + state.units : 'unknown'}. Tap to switch units.">
          <span class="big">${temp ? fmtTemp(temp.value) : '–'}</span>
          <span class="hero-temp-label">water ${temp ? sourceBadge(temp) : ''}</span>
        </button>
        <div class="gauge" role="img" aria-label="Swim index ${idx.score ?? idx.label}">
          ${gaugeSVG(idx.score)}
          <div class="gauge-text"><strong>${idx.score ?? '—'}</strong><span>${esc(idx.label)}</span></div>
        </div>
      </div>
      <p class="hero-detail">${esc(idx.detail)} <span class="muted">The swim index is a guide built from the values below. It does not measure bacteria or algal toxins.</span></p>
      <div class="live-status ${liveState}">${liveStatusHTML(loc, live, liveState, liveCount)}</div>
    </header>

    <p class="summary">${esc(loc.summary)}</p>

    <section class="card" aria-labelledby="wq-h">
      <h3 id="wq-h">${icon('drop')} Water quality</h3>
      <div class="metrics">
        ${METRICS.map((m) => metricTile(m, metrics[m.key], loc)).join('')}
      </div>
      <p class="fine">${loc.reference?.season ? `Reference values: typical ${esc(loc.reference.season)}.` : ''} Live readings older than 72 hours are ignored.</p>
    </section>

    <section class="card" aria-labelledby="sp-h">
      <h3 id="sp-h">${icon('fish')} Endangered &amp; threatened life here</h3>
      <ul class="species">
        ${loc.species.map(speciesCard).join('')}
      </ul>
    </section>

    <section class="card" aria-labelledby="rec-h">
      <h3 id="rec-h">${icon('swim')} Enjoy it respectfully</h3>
      <ul class="tips">
        ${loc.recreation.map((t) => `<li>${icon('check')}<span>${esc(t)}</span></li>`).join('')}
      </ul>
      <p class="fine">General rule from NOAA's <a href="https://www.fisheries.noaa.gov/topic/marine-life-viewing-guidelines" target="_blank" rel="noopener">marine-life viewing guidelines</a>: stay at least 100 yards from whales and 50 yards from dolphins, seals and sea turtles, never feed wildlife, and leave if an animal changes its behaviour.</p>
    </section>

    ${
      loc.origin
        ? `<section class="card origin" aria-labelledby="or-h">
      <h3 id="or-h">${icon('route')} Where your water comes from</h3>
      <h4>${esc(loc.origin.title)}</h4>
      <p>${esc(loc.origin.text)}</p>
      <button class="link-btn" type="button" data-action="replay-path">${icon('play')} Replay the path on the globe</button>
    </section>`
        : ''
    }

    ${
      loc.nerrs
        ? `<section class="card nerrs" aria-labelledby="ne-h">
      <h3 id="ne-h">${icon('shield')} Research reserve</h3>
      <p><strong>${esc(loc.nerrs)}</strong>${loc.swmp ? `. System-Wide Monitoring Program station <span class="mono">${esc(loc.swmp)}</span>, with long-term data available from the <a href="https://cdmo.baruch.sc.edu/" target="_blank" rel="noopener">NERRS Centralized Data Management Office</a>.` : '.'}</p>
    </section>`
        : ''
    }

    <section class="card sources" aria-labelledby="src-h">
      <h3 id="src-h">${icon('book')} Sources</h3>
      <ul>
        ${loc.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join('')}
      </ul>
    </section>
  `;
  panel.hidden = false;
  panel.setAttribute('aria-labelledby', 'panel-title');
  body.scrollTop = sameLoc ? prevScroll : 0;
}

function liveStatusHTML(loc, live, liveState, liveCount) {
  if (liveState === 'none') return `${icon('book')} Showing <strong>reference</strong> values. No real-time public station is linked here yet.`;
  if (liveState === 'loading') return `<span class="spinner" aria-hidden="true"></span> Fetching live readings from USGS station <span class="mono">${esc(loc.usgs.site)}</span>…`;
  if (liveState === 'error')
    return `${icon('alert')} The USGS feed did not respond, so <strong>reference</strong> values are shown. <button class="link-btn" data-action="retry">Retry</button>`;
  const newest = Math.max(...Object.values(live.values).map((v) => v.time));
  if (!liveCount)
    return `${icon('alert')} USGS station <span class="mono">${esc(loc.usgs.site)}</span> has no readings from the last 72 hours, so <strong>reference</strong> values are shown.`;
  return `<span class="pulse" aria-hidden="true"></span> <strong>${liveCount} live reading${liveCount > 1 ? 's' : ''}</strong>, updated ${timeAgo(newest)} from <a href="https://waterdata.usgs.gov/monitoring-location/${esc(loc.usgs.site)}/" target="_blank" rel="noopener">USGS ${esc(loc.usgs.site)}</a>: ${esc(loc.usgs.label)}. <span class="muted">${esc(loc.usgs.note || '')}</span>`;
}

async function loadLive(loc) {
  renderPanel(loc, null, 'loading');
  try {
    const live = await fetchLive(loc.usgs.site);
    if (state.selected !== loc) return;
    renderPanel(loc, live, 'ok');
  } catch (e) {
    console.warn('USGS fetch failed', e);
    if (state.selected !== loc) return;
    renderPanel(loc, null, 'error');
  }
}

function metricTile(m, val, loc) {
  if (!val) {
    return `<div class="metric is-empty"><div class="m-head">${icon(m.icon)}<span>${m.label}</span></div><div class="m-val">–</div><div class="m-src">not available</div></div>`;
  }
  let display;
  let unit = m.unit;
  if (m.key === 'temperature') {
    display = state.units === 'F' ? (val.value * 9) / 5 + 32 : val.value;
    unit = `°${state.units}`;
  } else display = val.value;
  if (m.key === 'salinity' && loc.special === 'hypersaline' && val.source === 'reference') unit = 'g/L';
  if (m.key === 'turbidity' && val.source === 'live') unit = 'FNU';
  const pct = Math.max(0, Math.min(1, (val.value - m.range[0]) / (m.range[1] - m.range[0])));
  const digits = display >= 100 ? 0 : m.digits;
  return `<div class="metric">
    <div class="m-head">${icon(m.icon)}<span>${m.label}</span></div>
    <div class="m-val">${Number(display).toFixed(digits)}<small>${unit}</small></div>
    <div class="m-bar"><span style="width:${(pct * 100).toFixed(0)}%"></span></div>
    <div class="m-src">${sourceBadge(val)}${val.derived ? ` <span class="muted" title="Derived from specific conductance (${Math.round(val.conductance)} µS/cm) with the PSS-78 equation">from ${Math.round(val.conductance).toLocaleString()} µS/cm</span>` : ''}</div>
  </div>`;
}

function sourceBadge(val) {
  if (val.source === 'live') return `<span class="badge badge-live" title="Measured ${new Date(val.time).toLocaleString()}">LIVE</span>`;
  return '<span class="badge badge-ref" title="Typical value from published monitoring data">REFERENCE</span>';
}

function speciesCard(s) {
  const img = s.image
    ? `<a class="sp-img" href="${esc(s.imageCredit || s.wikiUrl || '#')}" target="_blank" rel="noopener" title="Photo: Wikimedia Commons (open for author &amp; licence)"><img src="${esc(s.image)}" alt="${esc(s.common)}" width="92" height="92" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></a>`
    : `<div class="sp-img sp-img-empty" aria-hidden="true">${icon('fish')}</div>`;
  return `<li class="sp">
    ${img}
    <div class="sp-body">
      <div class="sp-title">
        <strong>${s.wikiUrl ? `<a href="${esc(s.wikiUrl)}" target="_blank" rel="noopener">${esc(s.common)}</a>` : esc(s.common)}</strong>
        <em>${esc(s.scientific)}</em>
      </div>
      <div class="sp-tags">
        ${s.iucn ? `<span class="tag tag-${s.iucn.toLowerCase()}" title="IUCN Red List">IUCN · ${IUCN[s.iucn]}</span>` : ''}
        ${s.esa ? `<span class="tag tag-esa" title="US Endangered Species Act">US ESA · ${esc(s.esa)}</span>` : ''}
      </div>
      <p>${esc(s.note)}</p>
      <p class="sp-help"><strong>How to help:</strong> ${esc(s.help)}</p>
    </div>
  </li>`;
}

/* ---------------- Search ---------------- */

function searchIndex(q) {
  q = q.trim().toLowerCase();
  if (!q) return [];
  const results = [];
  for (const l of state.locations) {
    const hay = [l.name, l.region, l.type, l.nerrs || ''].join(' ').toLowerCase();
    if (hay.includes(q)) {
      results.push({ loc: l, hint: `${l.region} · ${l.type}`, score: l.name.toLowerCase().startsWith(q) ? 0 : 1 });
      continue;
    }
    const sp = l.species.find((s) => s.common.toLowerCase().includes(q) || s.scientific.toLowerCase().includes(q));
    if (sp) results.push({ loc: l, hint: `${sp.common} lives here`, score: 2 });
  }
  return results.sort((a, b) => a.score - b.score).slice(0, 8);
}

function bindSearch() {
  const input = $('#search');
  const box = $('#search-results');
  let active = -1;
  let results = [];
  const close = () => {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    active = -1;
  };
  const paint = () => {
    box.innerHTML = results.length
      ? results
          .map(
            (r, i) =>
              `<li role="option" id="sr-${i}" aria-selected="${i === active}" data-id="${r.loc.id}" class="${i === active ? 'is-active' : ''}"><strong>${esc(r.loc.name)}</strong><small>${esc(r.hint)}</small></li>`,
          )
          .join('')
      : `<li class="empty">No matches. Try “turtle”, “Florida” or “sturgeon”.</li>`;
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (active >= 0) input.setAttribute('aria-activedescendant', `sr-${active}`);
    else input.removeAttribute('aria-activedescendant');
  };
  input.addEventListener('input', () => {
    results = searchIndex(input.value);
    active = results.length ? 0 : -1;
    if (!input.value.trim()) return close();
    paint();
  });
  input.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') {
      active = Math.min(results.length - 1, active + 1);
      paint();
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      active = Math.max(0, active - 1);
      paint();
      e.preventDefault();
    } else if (e.key === 'Enter' && results[active]) {
      select(results[active].loc.id);
      input.value = '';
      close();
      input.blur();
    } else if (e.key === 'Escape') close();
  });
  box.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    e.preventDefault();
    select(li.dataset.id);
    input.value = '';
    close();
    input.blur();
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
}

/* ---------------- Near me ---------------- */

async function nearMe() {
  const btn = $('#btn-near');
  btn.classList.add('is-busy');
  try {
    const pos = await getPosition();
    state.user = pos;
    state.globe?.setUser(pos);
    const ranked = state.locations
      .map((l) => ({ l, d: haversineKm(pos, l) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
    const box = $('#near-results');
    box.innerHTML = `<div class="near-head"><h3>${icon('pin')} Nearest to you</h3><button class="link-btn" data-action="clear-near">Clear</button></div>
      <ol>${ranked
        .map(
          ({ l, d }) =>
            `<li><button class="near-item" data-id="${l.id}"><span>${esc(l.name)}</span><span class="muted">${formatDistance(d)}</span></button></li>`,
        )
        .join('')}</ol>`;
    box.hidden = false;
    openSidebarMobile();
    state.globe?.flyTo(pos.lat, pos.lng, 2.0);
    toast(`Closest: ${ranked[0].l.name}, ${formatDistance(ranked[0].d)} away`);
  } catch (e) {
    toast(e.message || 'Could not get your location.');
  } finally {
    btn.classList.remove('is-busy');
  }
}

/* ---------------- UI bindings ---------------- */

function bindUI() {
  bindSearch();

  $('#water-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) select(b.dataset.id);
  });
  $('#near-results').addEventListener('click', (e) => {
    const b = e.target.closest('[data-id]');
    if (b) return select(b.dataset.id);
    if (e.target.closest('[data-action="clear-near"]')) {
      $('#near-results').hidden = true;
      state.globe?.setUser(null);
    }
  });
  document.querySelectorAll('.chip').forEach((c) =>
    c.addEventListener('click', () => {
      state.filter = c.dataset.filter;
      document.querySelectorAll('.chip').forEach((x) => {
        x.classList.toggle('is-active', x === c);
        x.setAttribute('aria-pressed', String(x === c));
      });
      renderList();
    }),
  );

  $('#panel-close').addEventListener('click', closePanel);
  $('#panel-body').addEventListener('click', (e) => {
    const a = e.target.closest('[data-action]');
    if (!a) return;
    if (a.dataset.action === 'retry' && state.selected) loadLive(state.selected);
    if (a.dataset.action === 'units') $('#btn-units').click();
    if (a.dataset.action === 'replay-path' && state.selected) state.globe?.select(state.selected);
  });

  $('#btn-near').addEventListener('click', nearMe);
  $('#btn-theme').addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;
    localStorage.setItem('mg-theme', state.theme);
    state.globe?.setTheme(state.theme);
    applyThemeButton();
  });
  $('#btn-units').addEventListener('click', () => {
    state.units = state.units === 'C' ? 'F' : 'C';
    localStorage.setItem('mg-units', state.units);
    $('#btn-units').textContent = `°${state.units}`;
    $('#btn-units').setAttribute('aria-label', `°${state.units}: switch temperature units`);
    if (state.selected) {
      const r = state.lastRender;
      if (r && r.loc === state.selected) renderPanel(r.loc, r.live, r.liveState);
    }
  });
  const about = $('#about');
  $('#btn-about').addEventListener('click', () => about.showModal());
  about.addEventListener('click', (e) => {
    if (e.target === about) about.close();
  });
  $('#sheet-backdrop').addEventListener('click', closeSidebarMobile);
  $('#btn-list').addEventListener('click', () => {
    document.body.classList.contains('show-sidebar') ? closeSidebarMobile() : openSidebarMobile();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('show-sidebar')) return closeSidebarMobile();
    if (e.key === 'Escape' && !about.open && state.selected && document.activeElement?.id !== 'search') closePanel();
    if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
      e.preventDefault();
      $('#search').focus();
    }
  });
  window.addEventListener('hashchange', () => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (id && id !== state.selected?.id && state.byId.has(id)) select(id, { from: 'hash' });
  });
  $('.brand').addEventListener('click', (e) => {
    e.preventDefault();
    if (state.selected) closePanel();
    else state.globe?.resetView();
  });
}

function openSidebarMobile() {
  document.body.classList.add('show-sidebar');
  $('#btn-list').setAttribute('aria-expanded', 'true');
  $('#btn-list').setAttribute('aria-label', `Hide list of ${state.locations.length} waters`);
  $('#sheet-backdrop').hidden = false;
}
function closeSidebarMobile() {
  document.body.classList.remove('show-sidebar');
  $('#btn-list').setAttribute('aria-expanded', 'false');
  $('#btn-list').setAttribute('aria-label', `Show list of ${state.locations.length} waters`);
  $('#sheet-backdrop').hidden = true;
}

function applyThemeButton() {
  const t = document.documentElement.dataset.theme;
  $('#btn-theme').setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]').setAttribute('content', t === 'dark' ? '#050b18' : '#eaf4ff');
}

/* ---------------- helpers ---------------- */

/* ---------------- helpers ---------------- */

function probeWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { ok: false };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true, software: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) };
  } catch {
    return { ok: false };
  }
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 4200);
}

function fmtTemp(c) {
  const v = state.units === 'F' ? (c * 9) / 5 + 32 : c;
  return `${Math.round(v)}°`;
}

function timeAgo(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

function gaugeSVG(score) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const arc = c * 0.75;
  const val = score == null ? 0 : (score / 10) * arc;
  return `<svg viewBox="0 0 84 84" aria-hidden="true">
    <circle cx="42" cy="42" r="${r}" class="g-track" stroke-dasharray="${arc} ${c}" transform="rotate(135 42 42)" />
    <circle cx="42" cy="42" r="${r}" class="g-val" stroke-dasharray="${val} ${c}" transform="rotate(135 42 42)" />
  </svg>`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const ICONS = {
  thermo: '<path d="M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0Z"/><path d="M12 10v6"/>',
  bubble: '<circle cx="9" cy="14" r="5"/><circle cx="17" cy="7" r="3"/><circle cx="18" cy="16" r="1.6"/>',
  salt: '<path d="M7 9h10l-1 11H8L7 9Z"/><path d="M8 9a4 4 0 0 1 8 0"/><path d="M11 13h.01M13 15h.01M11 17h.01"/>',
  ph: '<path d="M5 19V5h4a3 3 0 0 1 0 6H5"/><path d="M14 5v14M14 12h5M19 5v14"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  drop: '<path d="M12 3s7 7.5 7 12a7 7 0 0 1-14 0c0-4.5 7-12 7-12Z"/>',
  fish: '<path d="M3 12s4-6 11-6c4 0 7 6 7 6s-3 6-7 6c-7 0-11-6-11-6Z"/><path d="M3 12 1 8v8l2-4Z"/><circle cx="16.5" cy="11" r="1"/>',
  swim: '<circle cx="17" cy="6" r="2"/><path d="m3 13 5-4 4 3 3-2"/><path d="M2 18c2 0 2-1.5 4-1.5S8 18 10 18s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  play: '<path d="M7 5v14l11-7L7 5Z"/>',
  alert: '<path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17v.5"/>',
  pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="9" r="2.5"/>',
};
function icon(name) {
  return `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}
