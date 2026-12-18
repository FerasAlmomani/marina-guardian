// A simple, transparent "swim index", like the UV index on a weather card.
// It is indicative only: it does not account for bacteria, algal toxins,
// currents or local advisories.

const scorers = {
  temperature: { weight: 0.35, fn: (t) => (t < 10 ? 0.1 : t < 16 ? 0.35 : t < 20 ? 0.65 : t <= 30 ? 1 : t <= 33 ? 0.7 : 0.4) },
  dissolvedOxygen: { weight: 0.25, fn: (o) => (o >= 6 ? 1 : o >= 5 ? 0.8 : o >= 4 ? 0.5 : o >= 2 ? 0.25 : 0) },
  turbidity: { weight: 0.25, fn: (n) => (n <= 5 ? 1 : n <= 15 ? 0.8 : n <= 40 ? 0.55 : n <= 100 ? 0.3 : 0.1) },
  ph: { weight: 0.15, fn: (p) => (p >= 6.5 && p <= 8.5 ? 1 : p >= 6 && p <= 9 ? 0.6 : 0.2) },
};

export function swimIndex(metrics, { special } = {}) {
  if (special === 'hypersaline') {
    return { score: null, label: 'Float only', tone: 'warn', detail: 'Hypersaline: float face-up for 15–20 minutes at most and keep the water out of your eyes and mouth.' };
  }
  let total = 0;
  let weights = 0;
  const parts = [];
  for (const [key, { weight, fn }] of Object.entries(scorers)) {
    const v = metrics[key]?.value;
    if (!Number.isFinite(v)) continue;
    const s = fn(v);
    total += s * weight;
    weights += weight;
    parts.push({ key, score: s });
  }
  if (!weights) return { score: null, label: 'No data', tone: 'muted', detail: '' };
  const score = Math.round((total / weights) * 100) / 10;
  const tone = score >= 8 ? 'great' : score >= 6.5 ? 'good' : score >= 5 ? 'fair' : 'poor';
  const label = { great: 'Excellent', good: 'Good', fair: 'Fair', poor: 'Poor' }[tone];
  const worst = parts.sort((a, b) => a.score - b.score)[0];
  const why = {
    temperature: 'water temperature',
    dissolvedOxygen: 'dissolved oxygen',
    turbidity: 'clarity',
    ph: 'pH',
  }[worst.key];
  const detail = worst.score < 0.6 ? `Held back mostly by ${why}.` : 'All measured conditions look comfortable.';
  return { score, label, tone, detail };
}
