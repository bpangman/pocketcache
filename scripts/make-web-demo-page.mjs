// scripts/make-web-demo-page.mjs
//
// Makes the web demo's entry page from the app's built entry page, so both
// pages load the very same bundle:
//   node scripts/make-web-demo-page.mjs <built index.html> <out file>
// Used by .github/workflows/deploy.yml and scripts/stage-local.sh.
//
// The page differs from /demo/index.html in exactly these ways:
//   - <html> carries data-pc-page="web-demo"  (src/walkthrough/switch.js and
//     landing/assets/gate.js both read it: "this is the web demo page")
//   - the wall tag names the web demo door (data-door="web-demo")
//   - every address that was relative to /demo/ points at /demo/ by full path
//   - no home-screen manifest (its start address is the phone demo)
//   - its own tab title
//
// TWO KINDS OF CHANGE, ON PURPOSE
//   - The mark and the wall tag decide which door guards the page and whether
//     the app runs as the web demo. Each must match exactly once, and the
//     checks at the bottom must pass, or this stops the deploy: no web demo
//     page ships with the wrong door or no mark.
//   - The title, the icons and the manifest are cosmetic. They are matched by
//     shape, not by exact text, so a harmless edit to the title or an icon
//     line in the root index.html can never stop a release of the real app.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const [src, out] = process.argv.slice(2);
if (!src || !out) {
  console.error('usage: node scripts/make-web-demo-page.mjs <built index.html> <out file>');
  process.exit(2);
}
let html = readFileSync(src, 'utf8');
const stop = message => { console.error(`make-web-demo-page: ${message}`); process.exit(1); };
const count = re => (html.match(re) || []).length;

// 1. THE MARK (must match once).
if (count(/<html\b[^>]*>/g) !== 1) stop(`expected exactly one <html> tag in ${src}`);
if (/data-pc-page=/.test(html)) stop('the built page already carries a data-pc-page mark');
html = html.replace(/<html\b([^>]*)>/, (_, attrs) => `<html${attrs} data-pc-page="web-demo">`);

// 2. THE WALL TAG (must match once, exact text).
const DEMO_TAG = '<script src="/assets/gate.js" data-door="demo"></script>';
if (html.split(DEMO_TAG).length - 1 !== 1) stop(`expected exactly one "${DEMO_TAG}" in ${src}`);
html = html.replace(DEMO_TAG, () => '<script src="/assets/gate.js" data-door="web-demo"></script>');

// 3. Cosmetic, by shape. None of these can stop the deploy by itself.
html = html.replace(/^[ \t]*<link\b[^>]*\brel="manifest"[^>]*>[ \t]*\r?\n/gm, '');
html = html.replace(/\b(src|href)="\.\/([^"]*)"/g, (_, attr, rest) => `${attr}="/demo/${rest}"`);
if (count(/<title>[^<]*<\/title>/g) === 1) html = html.replace(/<title>[^<]*<\/title>/, '<title>PocketCache - Web demo</title>');
else console.warn('make-web-demo-page: no single <title> found - the tab title was left as built');

// 4. Checks on the result (each one stops the deploy).
if (count(/<html\b[^>]*\bdata-pc-page="web-demo"[^>]*>/g) !== 1) stop('the mark is not on the <html> tag');
if (/\brel="manifest"/.test(html)) stop('a manifest link is still in the page');
// Nothing relative may be left: this page is not served from /demo/.
const relative = html.match(/\b(?:src|href)="(?!\/|https?:|data:|#)[^"]*"/g);
if (relative) stop(`relative address left in the page: ${relative.join(', ')}`);
// The wall tag must still be the first thing in <head>, and the only wall tag.
if (!/<head>\s*<script src="\/assets\/gate\.js" data-door="web-demo"><\/script>/.test(html)) stop('the wall tag is not first in <head>');
if (count(/<script\b[^>]*gate\.js[^>]*>/g) !== 1) stop('expected exactly one wall tag in the page');
if (!/<script type="module"[^>]* src="\/demo\/assets\/[^"]+\.js"><\/script>/.test(html)) stop('the app bundle tag was not found');

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`web demo page -> ${out}`);
