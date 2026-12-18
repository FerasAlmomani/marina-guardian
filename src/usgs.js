// Live water-quality values from the USGS Water Services Instantaneous Values API.
// Docs: https://waterservices.usgs.gov/docs/instantaneous-values/
// The API is CORS-enabled, so this runs entirely in the browser with no key.

const ENDPOINT = 'https://waterservices.usgs.gov/nwis/iv/';
const PARAMS = {
  '00010': 'temperature', // water temperature, °C
  '00300': 'dissolvedOxygen', // mg/L
  '00095': 'conductance', // specific conductance, µS/cm at 25 °C
  '00480': 'salinity', // ppt
  '00400': 'ph',
  '63680': 'turbidity', // FNU
};
const MAX_AGE_HOURS = 72; // older readings are treated as stale and ignored
const CACHE_MS = 10 * 60 * 1000;
const memo = new Map();

export async function fetchLive(site, { timeoutMs = 20000 } = {}) {
  const hit = memo.get(site);
  if (hit && Date.now() - hit.fetchedAt < CACHE_MS) return hit;

  const url = `${ENDPOINT}?format=json&sites=${encodeURIComponent(site)}&parameterCd=${Object.keys(PARAMS).join(',')}&siteStatus=all`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`USGS responded ${res.status}`);
    const json = await res.json();
    const result = parse(json);
    result.fetchedAt = Date.now();
    result.site = site;
    memo.set(site, result);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

function parse(json) {
  const values = {};
  let siteName = null;
  const now = Date.now();
  for (const ts of json?.value?.timeSeries ?? []) {
    siteName ??= ts.sourceInfo?.siteName ?? null;
    const code = ts.variable?.variableCode?.[0]?.value;
    const key = PARAMS[code];
    if (!key) continue;
    const noData = ts.variable?.noDataValue;
    for (const block of ts.values ?? []) {
      const list = block.value ?? [];
      for (let i = list.length - 1; i >= 0; i--) {
        const v = Number(list[i].value);
        if (!Number.isFinite(v) || v === noData || v <= -999) continue;
        const time = new Date(list[i].dateTime).getTime();
        if (now - time > MAX_AGE_HOURS * 3600 * 1000) break;
        if (!values[key] || values[key].time < time) values[key] = { value: v, time, code };
        break;
      }
    }
  }
  return { siteName, values };
}

// Practical Salinity Scale 1978, evaluated at 25 °C because USGS specific
// conductance is already temperature-compensated to 25 °C.
export function salinityFromConductance(uScm) {
  if (!Number.isFinite(uScm) || uScm <= 0) return null;
  const R = uScm / 53087; // C(35, 25 °C, 0) = 53.087 mS/cm
  const a = [0.008, -0.1692, 25.3851, 14.0941, -7.0261, 2.7081];
  const b = [0.0005, -0.0056, -0.0066, -0.0375, 0.0636, -0.0144];
  const t = 25;
  const k = 0.0162;
  let s = 0;
  let ds = 0;
  for (let i = 0; i < 6; i++) {
    const p = Math.pow(R, i / 2);
    s += a[i] * p;
    ds += b[i] * p;
  }
  s += ((t - 15) / (1 + k * (t - 15))) * ds;
  return Math.max(0, s);
}
