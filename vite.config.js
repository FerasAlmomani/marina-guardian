import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { aboutHTML, staticSummaryHTML } from './src/content.js';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));

// Pre-renders the About text and a crawlable summary of every location into
// index.html, so the main content does not depend on JavaScript.
function staticContent() {
  return {
    name: 'marina-static-content',
    transformIndexHtml(html) {
      const { locations } = read('./public/data/locations.json');
      const { sources } = read('./public/data/sources.json');
      return html.replace('<!--ABOUT-->', aboutHTML(locations, sources)).replace('<!--SUMMARY-->', staticSummaryHTML(locations));
    },
  };
}

// Inlines the (small) stylesheet into index.html so it doesn't block rendering.
function inlineCss() {
  return {
    name: 'marina-inline-css',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        for (const [file, chunk] of Object.entries(ctx.bundle)) {
          if (!file.endsWith('.css') || chunk.type !== 'asset') continue;
          const re = new RegExp(`<link[^>]+href="[^"]*${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`);
          if (re.test(html)) {
            html = html.replace(re, () => `<style>${chunk.source}</style>`);
            delete ctx.bundle[file];
          }
        }
        return html;
      },
    },
  };
}

// Served from https://<user>.github.io/marina-guardian/ on GitHub Pages.
export default defineConfig({
  base: '/marina-guardian/',
  plugins: [staticContent(), inlineCss()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2200,
    modulePreload: { polyfill: false },
  },
});
