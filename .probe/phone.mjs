/* TEMPORARY: walks the published app as an emulated Android phone. Removed before merge. */
import fs from 'node:fs';
import { chromium, devices } from 'playwright';
const { serve } = await import('../tests/lib/harness.mjs');
const LOCAL = process.env.PROBE === 'local';
let URL0 = 'https://shabazzahmad-hub.github.io/Workout-/';
if (LOCAL) { const { port } = await serve(); URL0 = `http://127.0.0.1:${port}/`; }
const OUT = 'probe-out'; fs.mkdirSync(OUT, { recursive: true });
const R = []; const wait = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, c, d) => { R.push([!!c, n]); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  ' + JSON.stringify(d ?? '').slice(0, 700))); };
const info = (n, d) => console.log('INFO ' + n + ' ' + JSON.stringify(d));
const src = fs.readFileSync('tests/30-round553.test.mjs', 'utf8');
const SEED = /const SEED = `([\s\S]*?)`;\nconst KEPT/.exec(src)[1].replace(/data:image\/jpeg;base64,(AAAA|BBBB)/g, (m, k) => m); // photos are replaced below
const ATHLETE = /export const ATHLETE = `([\s\S]*?)`;/.exec(fs.readFileSync('tests/lib/harness.mjs', 'utf8'))[1];

const browser = await chromium.launch();
const errs = [];
async function phone(name, vp) {
  const d = devices['Pixel 7'];
  const ctx = await browser.newContext({ ...d, ...(vp ? { viewport: vp, screen: vp } : {}), locale: 'en-CA', timezoneId: 'America/Edmonton', acceptDownloads: true });
  const page = await ctx.newPage(); page.asked = []; page.answer = true;
  page.on('dialog', async x => { page.asked.push(x.message()); page.answer ? await x.accept() : await x.dismiss(); });
  page.on('pageerror', e => errs.push(name + ': ' + String(e).slice(0, 300)));
  page.on('console', m => { if (m.type() === 'error') errs.push(name + ' console: ' + m.text().slice(0, 300)); });
  await page.goto(URL0, { waitUntil: 'networkidle' }); await booted(page);
  return { ctx, page };
}
const booted = p => p.waitForFunction(() => { const v = document.querySelector('.view.active'), s = document.getElementById('splash'); return v && v.innerHTML.length > 400 && (!s || s.classList.contains('hide')); }, null, { timeout: 20000 });
const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 55, scale: 'css' });
const state = p => p.evaluate(() => { const c = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x);
  return Object.fromEntries(Object.keys(STATE).filter(k => !['_rev', '_base', '_saved', '_savedAt', '_opens', '_dataRepaired', '_restartUndo', '_trainAgain'].includes(k)).map(k => [k, c(STATE[k])])); });
const diff = (a, b, skip = []) => Object.keys({ ...a, ...b }).filter(k => !skip.includes(k) && a[k] !== b[k]);
const photos = p => p.evaluate(async () => { const o = {}; for (const x of STATE.photos || []) { const v = await idbGet('ph_' + x.id); o[x.id] = typeof v === 'string' ? v.length : (v && v.size) || 0; } return o; });
/* Every control in the open sheet (or the active view): inside the screen, not clipped, reachable by a finger. */
const fit = (p, root) => p.evaluate(async rootSel => {
  const o = { w: innerWidth, h: innerHeight, bad: [], small: [] };
  const root = document.querySelector(rootSel), rr = root.getBoundingClientRect();
  if (rootSel === '#sheet') { o.top = Math.round(rr.top); o.bottom = Math.round(rr.bottom); if (rr.top < 0) o.bad.push('sheet top cut by ' + Math.round(-rr.top)); if (rr.bottom > innerHeight + 1) o.bad.push('sheet bottom past screen'); }
  o.pageWide = document.documentElement.scrollWidth - innerWidth; if (o.pageWide > 1) o.bad.push('page scrolls sideways ' + o.pageWide);
  if (root.scrollWidth - root.clientWidth > 1) o.bad.push('scrolls sideways inside ' + (root.scrollWidth - root.clientWidth));
  const B = [...root.querySelectorAll('button,input:not([type=file]),select')].filter(b => b.offsetParent !== null); o.n = B.length;
  for (const b of B) { const t = (b.textContent.trim() || b.id || b.getAttribute('aria-label') || b.tagName).slice(0, 40);
    b.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(r => requestAnimationFrame(r));
    const r = b.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (r.left < -1 || r.right > innerWidth + 1) o.bad.push(t + ': off the side ' + Math.round(r.left) + '..' + Math.round(r.right));
    if (b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).overflowX !== 'visible') o.bad.push(t + ': text cut');
    const e = document.elementFromPoint(cx, cy); if (!e || !(e === b || b.contains(e))) o.bad.push(t + ': covered by ' + (e ? e.tagName + '.' + e.className : 'nothing'));
    if (r.height < 40) o.small.push(t + ' ' + Math.round(r.height)); }
  root.scrollTop = 0; if (rootSel !== '#sheet') scrollTo(0, 0);
  if (rootSel === '#sheet') { const h = root.querySelector('h3').getBoundingClientRect(); o.title = Math.round(h.top); if (h.top < 0) o.bad.push('title off the top by ' + Math.round(-h.top)); }
  return o;
}, root);
const tapText = async (p, root, re) => { const b = p.locator(root + ' button', { hasText: re }).first(); await b.scrollIntoViewIfNeeded(); await b.tap(); };
const tab = async (p, t) => { await p.evaluate(x => go(x), t); await wait(350); };

/* ---- the made-up athlete, made on one phone and saved as a backup through the app's own button ---- */
const A = await phone('maker');
info('version', await A.page.evaluate(() => APP_VERSION));
info('ua', await A.page.evaluate(() => [navigator.userAgent, navigator.maxTouchPoints, innerWidth, innerHeight, devicePixelRatio]));
await shot(A.page, '01-first-open');
await A.page.evaluate(b => { eval(b)(); }, ATHLETE); await A.page.evaluate(SEED);
await A.page.evaluate(async () => { STATE.baseline.date = localISO(new Date(Date.now() - 41 * 864e5)); let i = 0; for (const x of STATE.photos) { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d'); g.fillStyle = i ? '#345' : '#543'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#fff'; g.font = '80px sans-serif'; g.fillText('made-up photo ' + (++i), 90, 600); for (let k = 0; k < 4000; k++) { g.fillStyle = `hsl(${k * 7},60%,50%)`; g.fillRect((k * 97) % 900, (k * 53) % 1200, 14, 14); } await idbPut('ph_' + x.id, c.toDataURL('image/jpeg', .85)); } save(); });
await tab(A.page, 'guide');
const [dl] = await Promise.all([A.page.waitForEvent('download', { timeout: 20000 }), A.page.locator('#v-guide button', { hasText: 'Download backup' }).first().tap()]);
await dl.saveAs(OUT + '/made-up-backup.json'); info('backup', [dl.suggestedFilename(), fs.statSync(OUT + '/made-up-backup.json').size]);
await A.ctx.close();


const { ctx, page } = await phone('diffs'); 
const pick = async f => { await tab(page, 'guide'); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#v-guide button', { hasText: 'Import backup' }).first().tap()]); await fc.setFiles(f); await wait(2500); };
const vals = (a, b) => { const o = {}; const deep = (x, y, path) => { if (JSON.stringify(x) === JSON.stringify(y)) return; if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) deep(x[k], y[k], path + '.' + k); } else o[path] = [x === undefined ? 'absent' : x, y === undefined ? 'absent' : y]; }; for (const k of diff(a, b)) deep(a[k] && JSON.parse(a[k]), b[k] && JSON.parse(b[k]), k); return o; };
await pick(OUT + '/made-up-backup.json'); const s0 = await state(page);
info('settings at start', s0.settings);
await tab(page, 'guide'); await wait(1500);
info('depth', await page.evaluate(async () => { const g = () => document.querySelector('#v-guide input[aria-label="Coach voice depth"]'); const b = g(); b.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(r => requestAnimationFrame(r)); const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { connected: b.isConnected, same: b === g(), r: [r.left, r.top, r.width, r.height], e: e && e.outerHTML.slice(0, 200) }; }));
info('settings after opening Settings', vals(s0, await state(page)));
await page.evaluate(() => { hardReset(); }); await wait(500); await page.evaluate(() => { undoErase(); }); await wait(1500);
info('erase undo diff', vals(s0, await state(page)));
await pick('tests/fixtures/v396-backup.json'); const o0 = await state(page); await tab(page, 'today'); await wait(500); const o00 = await state(page); info('today after import, no restart', vals(o0, o00));
await page.evaluate(() => { doRestart(true); }); await wait(1200); const v = vals(o00, await state(page)); for (const k of Object.keys(v)) if (/^(logs|runs)/.test(k)) delete v[k]; info('old backup restart diff', v);
await ctx.close();
ok('no errors in the console', !errs.length, errs); 
console.log(`PROBE ${R.filter(x => x[0]).length} passed, ${R.filter(x => !x[0]).length} failed`);
await browser.close(); process.exit(0);
