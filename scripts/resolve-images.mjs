// Fills in species photo URLs (hosted on upload.wikimedia.org) from the
// Wikipedia REST summary endpoint, so the app never hot-guesses file names.
// Usage: node scripts/resolve-images.mjs [--force]
import { readFile, writeFile } from 'node:fs/promises';

const FILE = new URL('../public/data/locations.json', import.meta.url);
const data = JSON.parse(await readFile(FILE, 'utf8'));
const cache = new Map();

async function summary(title) {
  if (cache.has(title)) return cache.get(title);
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`;
  let json = null;
  for (let attempt = 0; attempt < 4 && !json; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 4000 * attempt));
    const res = await fetch(url, { headers: { 'User-Agent': 'marina-guardian-data-script/1.0' } });
    if (res.ok) json = await res.json();
    else if (res.status === 404) break;
  }
  await new Promise((r) => setTimeout(r, 1200));
  cache.set(title, json);
  return json;
}

let missing = 0;
for (const loc of data.locations) {
  for (const sp of loc.species) {
    if (sp.image && !process.argv.includes('--force')) continue;
    const s = await summary(sp.wiki);
    if (!s) { console.warn('No page for', sp.wiki); missing++; continue; }
    sp.wikiUrl = s.content_urls?.desktop?.page ?? null;
    if (s.thumbnail?.source) {
      // Normalise to the upload.wikimedia.org host and a standard 330px thumbnail.
      const src = s.thumbnail.source.split('?')[0].replace('://thumb.wikimedia.org/', '://upload.wikimedia.org/');
      sp.image = src;
      const file = src.match(/\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)\//);
      sp.imageCredit = file ? `https://commons.wikimedia.org/wiki/File:${file[1]}` : sp.wikiUrl;
    } else {
      console.warn('No image for', sp.wiki); missing++;
    }
  }
}
await writeFile(FILE, JSON.stringify(data, null, 2) + '\n');
console.log(`Done. ${missing} species without an image.`);
