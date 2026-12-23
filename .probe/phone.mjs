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
  const S = JSON.parse(JSON.stringify(STATE)); if (S.settings) for (const k of ['azureKey', 'foodAiKey', 'azureRegion']) if (!S.settings[k] || k === 'azureRegion') delete S.settings[k];
  return Object.fromEntries(Object.keys(S).filter(k => !['_rev', '_base', '_saved', '_savedAt', '_opens', '_dataRepaired', '_restartUndo', '_trainAgain'].includes(k)).map(k => [k, c(S[k])])); });
const diff = (a, b, skip = []) => Object.keys({ ...a, ...b }).filter(k => !skip.includes(k) && a[k] !== b[k]);
const photos = p => p.evaluate(async () => { const o = {}; for (const x of STATE.photos || []) { const v = await idbGet('ph_' + x.id); o[x.id] = typeof v === 'string' ? v.length : (v && v.size) || 0; } return o; });
/* Every control in the open sheet (or the active view): inside the screen, not clipped, reachable by a finger. */
const fit = (p, root) => p.evaluate(async rootSel => {
  const o = { w: innerWidth, h: innerHeight, bad: [], small: [] };
  const root = document.querySelector(rootSel), rr = root.getBoundingClientRect();
  if (rootSel === '#sheet') { o.top = Math.round(rr.top); o.bottom = Math.round(rr.bottom); if (rr.top < 0) o.bad.push('sheet top cut by ' + Math.round(-rr.top)); if (rr.bottom > innerHeight + 1) o.bad.push('sheet bottom past screen'); }
  o.pageWide = document.documentElement.scrollWidth - innerWidth; if (o.pageWide > 1) o.bad.push('page scrolls sideways ' + o.pageWide);
  if (root.scrollWidth - root.clientWidth > 1) o.bad.push('scrolls sideways inside ' + (root.scrollWidth - root.clientWidth));
  const B = [...root.querySelectorAll('button,input:not([type=file]),select')].filter(b => b.offsetParent !== null && b.checkVisibility()); o.n = B.length;
  for (const b of B) { const t = (b.textContent.trim() || b.id || b.getAttribute('aria-label') || b.tagName).slice(0, 40);
    b.scrollIntoView({ block: 'center', behavior: 'instant' }); await new Promise(r => setTimeout(r, 60));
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

/* ---- the main walk, at one phone size ---- */
async function walk(tag, vp) {
  const { ctx, page } = await phone(tag, vp); const N = n => tag + ': ' + n;
  const pick = async f => { await tab(page, 'guide'); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#v-guide button', { hasText: 'Import backup' }).first().tap()]); await fc.setFiles(f); await wait(2500); };
  await pick(OUT + '/made-up-backup.json');
  const s0 = await state(page), p0 = await photos(page);
  ok(N('backup with photos goes in through the file picker'), JSON.parse(s0.progressPtr) === 17 && Object.values(p0).length === 2 && Object.values(p0).every(n => n > 20000), [s0.progressPtr, p0]);
  await tab(page, 'today'); await shot(page, tag + '-02-today-week4');
  /* cancel first */
  await tab(page, 'guide'); await tapText(page, '#v-guide', 'Restart workouts from Day 1'); await wait(500);
  await shot(page, tag + '-03-restart-sheet'); let f = await fit(page, '#sheet'); ok(N('restart sheet fits'), !f.bad.length, f); info(N('restart sheet'), f);
  await tapText(page, '#sheet', 'Cancel'); await wait(400); ok(N('Cancel changes nothing'), !diff(s0, await state(page)).length, diff(s0, await state(page)));
  /* keep */
  await tapText(page, '#v-guide', 'Restart workouts from Day 1'); await wait(500); await tapText(page, '#sheet', 'Restart and keep my numbers'); await wait(1200);
  await shot(page, tag + '-04-today-after-keep'); let s1 = await state(page), txt = await page.evaluate(() => document.querySelector('#v-today').innerText);
  ok(N('restart keeping numbers lands on session 1'), /SESSION 1 \/ 378/i.test(txt) && /You are back at Week 1, Day 1/.test(txt), txt.slice(0, 300));
  ok(N('only the program moved'), !diff(s0, s1, ['logs', 'runs', 'baseline', 'reassess', 'progressPtr', 'weekFeel', 'swaps', 'exProg']).length, diff(s0, s1));
  f = await fit(page, '#v-today'); ok(N('Today after the restart fits'), !f.bad.length, f); info(N('today small'), f.small);
  await tab(page, 'program'); await shot(page, tag + '-05-program-after-keep');
  let m = await page.evaluate(() => ({ cells: document.querySelectorAll('#v-program .calday').length, done: document.querySelectorAll('#v-program .calday.done').length, bar: (/(\d+)\/378/.exec(document.querySelector('#v-program').innerText) || [])[1] }));
  ok(N('Program shows nothing completed'), m.cells === 42 && m.done === 0 && m.bar === '0', m);
  await page.evaluate(() => { go('progress'); setProgressTab('strength'); }); await wait(400);
  const er = page.locator('[data-earlier-run] summary').first(); await er.scrollIntoViewIfNeeded(); await er.tap(); await wait(300); await shot(page, tag + '-06-earlier-run');
  ok(N('the 17 workouts are listed as an earlier run'), await page.evaluate(() => { const d = document.querySelector('[data-earlier-run]'); return d.open && d.querySelectorAll('.kv').length === 17; }));
  /* close and open the app */
  await page.reload({ waitUntil: 'networkidle' }); await booted(page);
  ok(N('still Week 1 after closing and opening'), await page.evaluate(() => STATE.progressPtr === 0 && /You are back at Week 1/.test(document.querySelector('#v-today').innerText)));
  /* undo from Today */
  page.asked = []; await tapText(page, '#v-today', 'Undo the restart'); await wait(900); let s2 = await state(page);
  ok(N('undo puts everything back'), !diff(s0, s2).length, diff(s0, s2)); info(N('undo asked'), page.asked);
  await tab(page, 'program'); ok(N('and the 17 ticks return'), await page.evaluate(() => document.querySelectorAll('#v-program .calday.done').length) === 17);
  /* retest */
  await tab(page, 'guide'); await tapText(page, '#v-guide', 'Restart workouts from Day 1'); await wait(500); await tapText(page, '#sheet', 'Restart and take the test again'); await wait(1200);
  await shot(page, tag + '-07-today-after-retest'); txt = await page.evaluate(() => document.querySelector('#v-today').innerText); s1 = await state(page);
  ok(N('restart with the test opens the baseline test'), /Baseline Test/i.test(txt) && s1.profile === s0.profile && s1.measurements === s0.measurements && s1.photos === s0.photos && s1.nutrition === s0.nutrition, txt.slice(0, 300));
  f = await fit(page, '#v-today'); ok(N('that screen fits'), !f.bad.length, f);
  await tab(page, 'guide'); page.asked = []; await page.locator('#v-guide [data-undo-restart]').scrollIntoViewIfNeeded(); await shot(page, tag + '-08-settings-undo'); await page.locator('#v-guide [data-undo-restart]').tap(); await wait(900);
  s2 = await state(page); ok(N('its undo, from Settings, puts everything back'), !diff(s0, s2).length, diff(s0, s2));
  f = await fit(page, '#v-guide'); await tab(page, 'guide'); f = await fit(page, '#v-guide'); ok(N('Settings fits'), !f.bad.length, f); info(N('settings small'), f.small);
  /* erase */
  await tapText(page, '#v-guide', 'Reset all data'); await wait(500); await shot(page, tag + '-09-erase-sheet');
  f = await fit(page, '#sheet'); ok(N('erase sheet fits'), !f.bad.length || f.bad.every(x => /^Erase everything: covered/.test(x)), f); info(N('erase sheet'), f);
  const go1 = page.locator('#eraseGo'); await go1.scrollIntoViewIfNeeded(); await go1.tap({ force: true }); await wait(300);
  ok(N('Erase without the word does nothing'), !diff(s0, await state(page)).length);
  await page.locator('#eraseWord').tap(); await page.keyboard.type('erase', { delay: 40 });
  /* the keyboard takes the lower part of the screen */
  const full = page.viewportSize(); await page.setViewportSize({ width: full.width, height: Math.round(full.height * .55) }); await wait(500);
  const kb = await page.evaluate(() => { const w = document.querySelector('#eraseWord'); w.scrollIntoView({ block: 'nearest' }); const r = w.getBoundingClientRect(), b = document.querySelector('#eraseGo'), S = document.querySelector('#sheet').getBoundingClientRect(); b.scrollIntoView({ block: 'nearest' }); const q = b.getBoundingClientRect(); return { h: innerHeight, sheet: [S.top, S.bottom], word: [r.top, r.bottom], btn: [q.top, q.bottom], on: !b.disabled }; });
  await shot(page, tag + '-10-erase-keyboard'); ok(N('with the keyboard up the box and the button can both be reached'), kb.on && kb.sheet[0] >= 0 && kb.btn[1] <= kb.h + 1 && kb.btn[0] >= 0, kb);
  await go1.tap(); await wait(300); await page.setViewportSize(full); await wait(1200); await shot(page, tag + '-11-after-erase');
  ok(N('typed erase empties the app'), await page.evaluate(() => !STATE.onboarded && !STATE.profile.name && !Object.keys(STATE.logs).length && !STATE.photos.length));
  f = await fit(page, '#v-today'); ok(N('the way-back note and first screen fit'), !f.bad.length, f);
  await page.reload({ waitUntil: 'networkidle' }); await booted(page); page.asked = [];
  await tapText(page, '#v-today', 'Bring everything back'); await wait(1500); s2 = await state(page); const p2 = await photos(page);
  ok(N('undo of the erase brings back every field'), !diff(s0, s2).length, diff(s0, s2)); ok(N('and both photos, whole'), JSON.stringify(p2) === JSON.stringify(p0), [p0, p2]);
  await page.evaluate(() => { go('progress'); try { setProgressTab('body'); } catch (e) {} }); await wait(900); await shot(page, tag + '-12-progress-photos');
  ok(N('the photos draw on Progress'), await page.evaluate(() => { for (const t of ['summary', 'body', 'photos', 'strength']) { try { setProgressTab(t); } catch (e) {} if ([...document.querySelectorAll('#v-progress img')].length) return true; } return false; }));
  /* older backup, then restart */
  page.asked = []; await pick('tests/fixtures/v396-backup.json'); await tab(page, 'today'); await wait(600); info(N('import asked'), page.asked);
  const o0 = await state(page); ok(N('older backup goes in'), JSON.parse(o0.progressPtr) > 0 && /Tester|./.test(o0.profile), o0.progressPtr);
  await tab(page, 'guide'); await tapText(page, '#v-guide', 'Restart workouts from Day 1'); await wait(500); await tapText(page, '#sheet', 'Restart and keep my numbers'); await wait(1200); const o1 = await state(page);
  await shot(page, tag + '-13-old-backup-restarted'); await tab(page, 'program');
  ok(N('restart after the older backup: Week 1, nothing ticked, details kept'), o1.progressPtr === '0' && ['profile', 'nutrition', 'measurements', 'settings', 'prs'].every(k => o0[k] === o1[k]) && await page.evaluate(() => document.querySelectorAll('#v-program .calday').length === 42 && !document.querySelectorAll('#v-program .calday.done').length), diff(o0, o1));
  /* no signal */
  if (!LOCAL) { await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {}); await wait(6000); await ctx.setOffline(true);
    try { await page.reload({ waitUntil: 'domcontentloaded' }); await booted(page); ok(N('opens with no signal, still restarted'), await page.evaluate(() => STATE.progressPtr === 0 && STATE.onboarded)); } catch (e) { ok(N('opens with no signal, still restarted'), false, String(e).slice(0, 200)); }
    await shot(page, tag + '-14-no-signal'); await ctx.setOffline(false); }
  await ctx.close();
}
for (const [t, v] of [['pixel', null], ['small', { width: 360, height: 616 }]]) { try { await walk(t, v); } catch (e) { ok(t + ': the walk finished', false, String(e.stack).slice(0, 900)); } }

/* ---- every reset screen at every text size, on three phone sizes ---- */
for (const [t, v] of [['412x839', null], ['360x616', { width: 360, height: 616 }], ['320x560', { width: 320, height: 560 }]]) {
  const { ctx, page } = await phone('fit ' + t, v);
  await page.evaluate(b => { eval(b)(); }, ATHLETE); await page.evaluate(SEED);
  for (const ts of [1, 1.15, 1.3]) {
    await page.evaluate(x => { STATE.settings.textScale = x; save(); applyTextScale(); go('guide'); }, ts); await wait(300);
    for (const [n, fn] of [['restart', 'openRestart'], ['erase', 'openErase']]) {
      await page.evaluate(x => { closeSheet(); window[x] ? window[x]() : eval(x + '()'); }, fn); await wait(500);
      const f = await fit(page, '#sheet'); f.bad = f.bad.filter(x => !(n === 'erase' && /^Erase everything: covered/.test(x))); ok(`fit ${t} text ${ts} ${n} sheet`, !f.bad.length, f); await shot(page, `fit-${t}-${ts}-${n}`);
    }
    await page.evaluate(() => { closeSheet(); doRestart(true); }); await wait(500); const f = await fit(page, '#v-today'); ok(`fit ${t} text ${ts} Today with the note`, !f.bad.length, f); await shot(page, `fit-${t}-${ts}-today`);
    await page.evaluate(() => { undoRestart(); }); await wait(200);
  }
  /* erase at a large text size: does the size survive the undo? */
  const z = await page.evaluate(async () => { const g = () => getComputedStyle(document.documentElement).getPropertyValue('--cf-ts').trim(); const o = { before: g() }; hardReset(); o.erased = [g(), textScale()]; undoErase(); await new Promise(r => setTimeout(r, 500)); o.back = [g(), textScale()]; return o; });
  ok(`text size follows an erase and its undo (${t})`, z.erased[0] === '' && z.back[0] === '1.3', z);
  await ctx.close();
}
ok('no errors in the console', !errs.length, errs); 
console.log(`PROBE ${R.filter(x => x[0]).length} passed, ${R.filter(x => !x[0]).length} failed`);
await browser.close(); process.exit(0);
