/* Suite 34 — v557: two schemes that recolour the surfaces, Olive & Brass and
   Black & Red.

     A  the four older schemes paint exactly what they painted before, measured
        against the values written down here, and a look leaves nothing behind
     B  the choice: Settings, storage, a relaunch, a backup, a restart, an undo
        of an erase, the phone's status bar, and the validator
     C  every word on every main screen, pop-up and player phase can be read, in
        both looks, at Standard and at Large text
     D  an error, a warning and a delete never look like the accent
     E  the picker fits the narrowest phone */
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, suite, seedAthlete, waitForBoot, ROOT } from './lib/harness.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
const LOOKS = ['olive', 'blackred'];
/* The camouflage three (v573) go through every part but C, which is suite 38's. */
const CAMO = ['camowinter', 'camodesert', 'camojungle'], ALL = [...LOOKS, ...CAMO];
const NAME = { olive: 'Olive & Brass', blackred: 'Black & Red', camowinter: 'Winter Warfare', camodesert: 'Desert Warfare', camojungle: 'Jungle Warfare' };

/* A made-up athlete with enough behind them that every chart, note and badge
   has something to draw. */
export const SEED = `(() => {
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
  STATE.profile.name = 'Sam Palette'; STATE.profile.goalWaist = 84; STATE.logs = {};
  for (let p = 0; p < 17; p++) {
    const s = buildSession(p), items = [...s.main, s.finisher], ex = {};
    items.forEach(m => { ex[m.exId] = { sets: Array(m.sets).fill(true), done: true }; });
    STATE.logs[p] = { date: day(40 - p), completedAt: day(20 - p), ex, done: true, feel: 'right', setsDone: items.reduce((a, m) => a + m.sets, 0),
      items: items.map(m => ({ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: m.rest })) };
  }
  STATE.progressPtr = 17; STATE.prs = { pushup: 20, plank: 90 };
  STATE.measurements = [70, 60, 50, 40, 30, 20, 10].map((n, i) => ({ date: day(n), waist: 96 - i, weight: 88 - i / 2 }));
  STATE.nutrition.days = { [todayISO()]: { food: [{ name: 'Rice', kcal: 900, p: 20 }, { name: 'Chicken', kcal: 2600, p: 90 }], water: 3, habits: {} } };
  normalizeState(); save(); render();
})()`;

/* Runs in the page. Every visible run of text under root, its colour laid over
   everything painted behind it, and the worst ratio over the stops when what is
   behind is a gradient. Text over a photograph is left out: suite 16 measures
   those pixels. Colours are resolved by painting them, so color-mix() and
   color(srgb …) are read the way the screen shows them. */
export const SWEEP = `window.__sweep = (rootSel) => {
  /* A view fades in; what is measured is where it ends up. */
  document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} });
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true }), memo = new Map();
  const rgba = c => { if (memo.has(c)) return memo.get(c);
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
    const d = cx.getImageData(0, 0, 1, 1).data, v = [d[0], d[1], d[2], d[3] / 255]; memo.set(c, v); return v; };
  const over = (a, b, k = 1) => { const t = a[3] * k; return [0, 1, 2].map(i => a[i] * t + b[i] * (1 - t)).concat(1); };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const COL = /(?:rgba?|hsla?|color|oklab|oklch|lab|lch)\\([^()]*\\)|#[0-9a-f]{3,8}/gi;
  const PHOTO = '.herophoto,.pl-ring,.emblem,.splash,.daypick .x';
  const seen = new Map(), out = [], loose = []; let n = 0;
  const w = document.createTreeWalker(document.querySelector(rootSel), NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const s = w.currentNode.data.trim(), el = w.currentNode.parentElement;
    if (!/[A-Za-z0-9]/.test(s) || !el || el.closest('script,style,option,.sr-only,' + PHOTO)) continue;
    if (el.closest(':disabled,[aria-disabled="true"],[style*="opacity:0.32"],[style*="opacity:.32"]')) continue;   // switched off, or a badge not earned yet: faded on purpose in every scheme
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || !r.height || cs.visibility !== 'visible' || !el.checkVisibility({ checkOpacity: true })) continue;
    n++;
    /* From the element up to the page: paint the stack back to front. */
    const chain = []; for (let e = el; e; e = e.parentElement) chain.unshift(e);
    let backs = [[255, 255, 255, 1]], fade = 1, photo = false, camo = false;
    for (const e of chain) {
      const c = e === el ? cs : getComputedStyle(e);
      const flat = rgba(c.backgroundColor); backs = backs.map(b => over(flat, b));
      if (flat[3] > .99) { fade = 1; photo = camo = false; }
      fade *= +c.opacity;
      if (c.backgroundImage !== 'none') {
        let img = c.backgroundImage;
        /* A camouflage tile is not a photograph: its tones are written in it, so
           the word is measured against every one of them (v573). */
        const tile = img.match(/url\\("data:image\\/svg[^"]*"\\)/);
        if (tile) { backs = [...new Set(decodeURIComponent(tile[0]).match(/#[0-9a-f]{6}/gi))].map(rgba); camo = true; img = img.replace(tile[0], ''); }
        if (/url\\(/.test(img)) { photo = true; continue; }
        const stops = (img.match(COL) || []).map(rgba);
        if (stops.length && stops.every(x => x[3] > .69)) camo = false;
        /* A radial glow behind a whole screen is a tint, and fades to nothing. */
        const next = []; for (const st of stops) for (const b of backs) next.push(over(st, b));
        backs = next.length ? next.slice(0, 48) : backs;
        if (stops.length && stops.every(x => x[3] > .99)) photo = false;
      }
    }
    if (photo) continue;
    if (camo) loose.push(s.slice(0, 50) + ' | ' + el.tagName + '.' + String(el.className.baseVal ?? el.className) + ' < ' + el.parentElement.tagName + '.' + String(el.parentElement.className.baseVal ?? el.parentElement.className) + '#' + el.parentElement.id);
    const svg = el instanceof SVGElement, fg = rgba(svg ? cs.fill : cs.color);
    const worst = Math.min(...backs.map(b => ratio(over(fg, b, fade), b)));
    const px = parseFloat(cs.fontSize), big = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if (worst < (big ? 3 : 4.5) - .005) {
      const key = el.tagName + '.' + String(el.className.baseVal ?? el.className) + '|' + cs.color;
      if (!seen.has(key)) { seen.set(key, 1); out.push({ r: +worst.toFixed(2), t: s.slice(0, 40), el: key, st: (el.getAttribute('style') || '').slice(0, 90) }); }
    }
  }
  /* And nothing on it is still painted in the old navy. */
  const NAVY = ['7, 16, 29', '11, 20, 36', '16, 27, 46', '23, 36, 58', '32, 48, 74', '20, 27, 38', '51, 65, 84', '11, 47, 60', '44, 52, 32', '93, 224, 183'];
  const old = [];
  for (const el of document.querySelector(rootSel).querySelectorAll('*')) {
    if (!el.checkVisibility({ checkOpacity: true }) || !el.getBoundingClientRect().width) continue;
    const c = getComputedStyle(el), p = [c.backgroundColor, c.backgroundImage, c.borderTopWidth === '0px' ? '' : c.borderTopColor, c.color].join(' ');
    const hit = NAVY.find(x => new RegExp('rgba?[(]' + x + '[,)]').test(p)); if (hit) old.push(el.tagName + '.' + String(el.className.baseVal ?? el.className) + ' ' + hit);
  }
  return { n, out, old: [...new Set(old)], loose };
};`;

/* Everything an athlete can be looking at. [name, root, open, close] */
export const SCREENS = `window.__screens = [
  ...['brief', 'warmup', 'workout', 'cooldown'].map(k => ['Today ' + k, '#main', () => { go('today'); setTodayTab(k); }]),
  ['Today on day one', '#main', () => { go('today'); setTodayTab('workout'); STATE.progressPtr = 0; render(); }, () => { STATE.progressPtr = 17; render(); }],
  ['Program', '#main', () => go('program')], ['Fuel', '#main', () => go('fuel')],
  ...['summary', 'body', 'strength', 'awards'].map(k => ['Progress ' + k, '#main', () => { go('progress'); setProgressTab(k); }]),
  ...['food', 'moves'].map(k => ['Reference ' + k, '#main', () => { go('ref'); setRefTab(k); }]),
  ['Settings', '#main', () => go('guide')], ['top bar', '.topbar', () => go('today')], ['bottom bar', '.nav', () => go('today')],
  ...Object.entries({ 'exercise info': () => openExerciseInfo('pushup'), 'swap': () => openSwapSheet(buildSession(17).main[0].exId),
    readiness: openReadiness, restart: openRestart, erase: openErase, 'hiit list': openHiitChooser, 'quick list': openQuickList, ruck: openRuck, grip: openGrip,
    skipping: openSkipping, mobility: openMobility, builder: openBuilder, brief: openBrief, 'rest day': openRestSheet, coaches: openCoachVoices, 'hear the coaches': openCast, tdee: openTDEE,
    standards: openStandards, 'food search': openFoodSearch, 'quick add': () => openQuickAdd(), grocery: openGrocery, report: openReport, 'session detail': () => openSessionDetail(3),
    clearance: openClearance, 'force test': openForcePrep, endurance: openEndurance, combat: openCombat, special: openSpecial, 'exercise timer': () => openExerciseTimer(buildSession(17).main[0].exId),
  }).map(([k, f]) => ['pop-up ' + k, '#sheet', () => { go('today'); f(); }, () => closeSheet()]),
  ['Quick workout', '#main', () => { openQuick(QUICKIES[0].id); }, () => go('today')],
  ['player ready', '#player', () => { openPlayer(); plEnterReady(false); }],
  ['player work', '#player', () => { plClear(); plEnterWork(); }],
  ['player rest', '#player', () => { plClear(); plEnterRest(45, 'set'); }, () => { playerClose(); }],
  ['intervals', '#hiit', () => { startHiit(Object.keys(HIIT_FORMATS)[0]); }, () => { hiitQuit(); }],
];`;

/* What each of the four older schemes painted before this round (v555). */
const OLD = {
  base: { '--bg': '#07101d', '--bg2': '#0b1424', '--card': '#101b2e', '--card2': '#17243a', '--card3': '#20304a', '--line': 'rgba(255,255,255,.11)', '--line2': 'rgba(255,255,255,.2)',
    '--ink': '#f7f9fc', '--muted': '#9ba8bd', '--dim': '#6c7c92', '--violet': '#70a7ff', '--teal': '#70a7ff', '--blue': '#70a7ff', '--green': '#55d98c', '--pink': '#ff6b7b', '--gold': '#f5c85d',
    '--brandInk': '#03140f', '--red': '', '--st-mid': '', '--st-lvl': '', '--mark': '', '--bgrgb': '' },
  mint: ['#5de0b7', '#8becd0', '#2db996', '#03140f', 'rgba(93,224,183,.13)'],
  ember: ['#ff5a1f', '#ffa23d', '#e0450f', '#140600', 'rgba(255,90,31,.13)'],
  ion: ['#c9f24e', '#e6ff9b', '#a8cc32', '#0f1400', 'rgba(201,242,78,.12)'],
  ice: ['#4fa8ff', '#8fd4ff', '#2b7ed6', '#00101f', 'rgba(79,168,255,.13)'],
};
const ACC = ['--fire', '--fire-l', '--fire-d', '--accInk', '--accSoft'];

export default async function run() {
  const t = suite('v557 two new color schemes');
  const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await page.evaluate(() => { window.confirm = () => true; });
  await seedAthlete(page); await page.evaluate(SEED);

  /* ===================== A. the older four are untouched ===================== */
  const paint = () => page.evaluate(([props, acc]) => {
    const cs = getComputedStyle(document.documentElement), g = p => cs.getPropertyValue(p).trim();
    const el = c => { const d = document.createElement('div'); d.className = c; document.body.appendChild(d); const s = getComputedStyle(d), o = [s.backgroundImage, s.backgroundColor, s.color, s.borderColor].join(' '); d.remove(); return o; };
    return { base: Object.fromEntries(props.map(p => [p, g(p)])), acc: acc.map(g), look: document.documentElement.getAttribute('data-look'), style: document.documentElement.getAttribute('style') || '',
      bar: document.querySelector('meta[name="theme-color"]').content,
      parts: ['hero anterior', 'hero rest', 'note fire', 'note warn', 'btn primary', 'logo', 'pill', 'chip on', 'tag chest', 'ex-check'].map(el) };
  }, [Object.keys(OLD.base), ACC]);
  t.eq('the picker offers nine schemes, the older four first', await page.evaluate(() => Object.keys(THEMES)), ['mint', 'ember', 'ion', 'ice', ...ALL]);
  const first = {};
  for (const k of ['mint', 'ember', 'ion', 'ice']) {
    await page.evaluate(k => setTheme(k), k); first[k] = await paint();
    t.eq(k + ' paints the same surfaces as before', first[k].base, OLD.base);
    t.eq(k + ' paints the same accent as before', first[k].acc, OLD[k]);
    t.eq(k + ' is not a look, and the status bar is the usual navy', [first[k].look, first[k].bar], [null, '#0b1020']);
  }
  for (const L of ALL) {
    await page.evaluate(k => setTheme(k), L); const on = await paint();
    t.ok(L + ': guard, it changes the backgrounds, the cards and the text', ['--bg', '--bg2', '--card', '--card2', '--ink', '--gold', '--pink'].every(p => on.base[p] !== OLD.base[p]), on.base);
    t.eq(L + ': the status bar matches its background', on.bar, on.base['--bg'], on);
    for (const k of ['mint', 'ember', 'ion', 'ice']) {
      await page.evaluate(([a, b]) => { setTheme(a); setTheme(b); }, [L, k]);
      t.eq(L + ' leaves nothing behind when ' + k + ' is chosen', await paint(), first[k]);
    }
  }

  /* ===================== B. the choice ===================== */
  for (const L of ALL) {
    await page.evaluate(() => { setTheme('mint'); go('guide'); });
    const tap = await page.evaluate(L => {
      const b = [...document.querySelectorAll('#v-guide .themechip')].find(x => x.textContent === THEMES[L].name); if (!b) return null;
      b.click(); const now = [...document.querySelectorAll('#v-guide .themechip')].filter(x => (x.getAttribute('onclick') || '').includes('setTheme'));
      return { look: document.documentElement.getAttribute('data-look'), saved: STATE.settings.theme, on: now.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.textContent) };
    }, L);
    t.eq(L + ': a tap in Settings turns it on and marks it', tap, { look: L, saved: L, on: [NAME[L]] });
    await wait(400);
    await page.reload({ waitUntil: 'domcontentloaded' }); await waitForBoot(page);
    await page.evaluate(() => { window.confirm = () => true; });
    t.eq(L + ': it is still on after a relaunch', await page.evaluate(() => [STATE.settings.theme, document.documentElement.getAttribute('data-look')]), [L, L]);
    const kept = await page.evaluate(async () => {
      const nap = n => new Promise(r => setTimeout(r, n)), o = {}, at = () => [STATE.settings.theme, document.documentElement.getAttribute('data-look')];
      normalizeState(); o.repair = at();
      doRestart(true); await nap(200); o.restart = at();
      hardReset(); await nap(200); o.erased = at();
      return o; });
    t.eq(L + ': the boot repair and a restart keep it', [kept.repair, kept.restart], [[L, L], [L, L]]);
    t.eq(L + ': an erase goes back to Mint, surfaces and all', kept.erased, ['mint', null]);
    await seedAthlete(page); await page.evaluate(SEED);
    const back = await page.evaluate(async L => { setTheme(L); const raw = JSON.stringify(STATE);
      openErase(); await new Promise(r => setTimeout(r, 100));
      const i = document.querySelector('#sheet input'); i.value = 'ERASE'; i.dispatchEvent(new Event('input', { bubbles: true }));
      eraseConfirmed(); await new Promise(r => setTimeout(r, 300)); const mid = document.documentElement.getAttribute('data-look');
      undoErase(); await new Promise(r => setTimeout(r, 300)); return [mid, STATE.settings.theme, document.documentElement.getAttribute('data-look')]; }, L);
    t.eq(L + ': undoing an erase brings it back on the screen', back, [null, L, L]);
    await seedAthlete(page); await page.evaluate(SEED);
  }
  const val = await page.evaluate(() => {
    const oe = console.error, seen = []; console.error = (...a) => seen.push(a.join(' ')); const o = {};
    try { validateData(); o.clean = seen.length;
      const keep = THEMES.olive.bar; delete THEMES.olive.bar; seen.length = 0; validateData(); o.bar = seen.join(' ').includes('THEMES.olive: a look needs "bar"'); THEMES.olive.bar = keep;
      THEMES.zz = Object.assign({}, THEMES.olive); seen.length = 0; validateData(); o.block = seen.join(' ').includes('THEMES.zz: a look with no'); delete THEMES.zz;
    } finally { console.error = oe; } return o; });
  t.eq('the validator is clean, and complains about a look with no bar or no block', val, { clean: 0, bar: true, block: true });

  /* ===================== C. every word can be read ===================== */
  await page.evaluate(SWEEP); await page.evaluate(SCREENS);
  /* GUARD: the probe itself. Black on black must fail and the page's own text
     must be measured, or a clean sweep is a sweep of nothing. */
  const g = await page.evaluate(() => { setTheme('blackred'); go('guide'); const d = document.createElement('p'); d.id = 'probe34'; d.innerHTML = '<b style="color:#111">dark one</b><b style="color:#c4202c">deep red</b><b style="color:#fff">fine</b>';
    document.querySelector('#main .view.active').appendChild(d); const r = __sweep('#probe34'); d.remove(); setTheme('mint'); const m = __sweep('#main').old.length; setTheme('blackred'); return { n: r.n, bad: r.out.map(x => x.t), mintIsSeen: m > 5 }; });
  t.eq('guard: the sweep catches black on black and deep red on black, and passes white', g, { n: 3, bad: ['dark one', 'deep red'], mintIsSeen: true });
  for (const L of LOOKS) for (const scale of [1, 1.15]) {
    const res = await page.evaluate(async ([L, scale]) => {
      const nap = n => new Promise(r => setTimeout(r, n)), bad = [], none = [], broke = [], navy = []; let words = 0;
      setTheme(L); STATE.settings.textScale = scale; applyTextScale();
      for (const [name, root, open, close] of __screens) {
        try { open(); await nap(120); if (root === '#sheet') await nap(330);
          const r = __sweep(root); words += r.n; if (!r.n) none.push(name);
          r.old.forEach(x => navy.push(name + ': ' + x));
          r.out.forEach(x => bad.push(name + ': ' + x.r + ' "' + x.t + '" ' + x.el + ' ' + x.st)); } catch (e) { broke.push(name + ': ' + e.message); }
        try { if (close) { close(); await nap(root === '#main' ? 60 : 450); } } catch (e) { broke.push(name + ' close: ' + e.message); }
      }
      STATE.settings.textScale = 1; applyTextScale(); return { bad: [...new Set(bad)], none, broke, navy, words, screens: __screens.length };
    }, [L, scale]);
    if (process.env.PROBE) console.log('SWEEP', L, scale, JSON.stringify(res, null, 1));
    t.eq(L + ' at ' + scale + ': guard, every screen opened and had words on it', [res.broke, res.none, res.words > 1500], [[], [], true], res);
    t.eq(L + ' at ' + scale + ': every word is readable', res.bad, []);
    t.eq(L + ' at ' + scale + ': and nothing is still painted in the navy or the mint', res.navy, []);
  }

  /* ===================== D. a status never looks like the accent ===================== */
  const hues = await page.evaluate(LOOKS => {
    const lab = c => { const d = document.createElement('i'); d.style.color = c; document.body.appendChild(d); const m = getComputedStyle(d).color.match(/[\d.]+/g).map(Number); d.remove();
      const r = m.slice(0, 3).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), f = t => t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
      const x = f((.4124 * r[0] + .3576 * r[1] + .1805 * r[2]) / .9505), y = f(.2126 * r[0] + .7152 * r[1] + .0722 * r[2]), z = f((.0193 * r[0] + .1192 * r[1] + .9505 * r[2]) / 1.089);
      return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
    const gap = (a, b) => Math.round(Math.hypot(...lab(a).map((v, i) => v - lab(b)[i])));
    const o = {}; for (const L of LOOKS) { setTheme(L); const A = ['var(--fire)', 'var(--fire-l)'], S = ['var(--pink)', 'var(--red,#ff6b6b)', 'var(--gold)', 'var(--green)', 'var(--st-mid)'];
      o[L] = { accent: Object.fromEntries(S.map(s => [s, Math.min(...A.map(a => gap(a, s)))])), warnVsError: gap('var(--gold)', 'var(--pink)') };
      go('guide'); const del = [...document.querySelectorAll('#v-guide button')].find(b => /openErase/.test(b.getAttribute('onclick') || '')), pri = document.createElement('button'); pri.className = 'btn primary'; document.body.appendChild(pri);
      o[L].del = gap(getComputedStyle(del).color, 'var(--fire)'); o[L].filled = getComputedStyle(del).backgroundImage !== getComputedStyle(pri).backgroundImage; pri.remove(); }
    setTheme('ember'); const em = getComputedStyle(document.documentElement).getPropertyValue('--fire'); setTheme('blackred'); o.ember = gap(em, 'var(--fire)'); return o; }, ALL);
  for (const L of ALL) {
    t.ok(L + ': an error, a warning, a success and a middling score each stand apart from the accent', Object.values(hues[L].accent).every(v => v >= 25), hues[L]);
    t.ok(L + ': a warning stands apart from an error, and delete from the accent', hues[L].warnVsError >= 25 && hues[L].del >= 25 && hues[L].filled, hues[L]);
  }
  t.ok('the red is not Ember\'s orange', hues.ember >= 25, hues.ember);

  /* ===================== E. the picker on a narrow phone ===================== */
  for (const w of [320, 390]) {
    await page.setViewportSize({ width: w, height: 700 });
    const f = await page.evaluate(() => { const o = []; for (const v of [1, 1.3]) { STATE.settings.textScale = v; applyTextScale(); go('guide');
      /* While the view fades in, a 40 px chip measures 39.99988 about as often as 40. */
      document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} });
      const c = [...document.querySelectorAll('#v-guide .themechip')].filter(x => (x.getAttribute('onclick') || '').includes('setTheme')).map(x => x.getBoundingClientRect());
      o.push({ v, n: c.length, out: c.filter(r => r.left < 0 || r.right > innerWidth).length, short: c.filter(r => r.height < 39.99).length }); }
      STATE.settings.textScale = 1; applyTextScale(); return o; });
    t.ok('all nine chips are on a ' + w + ' px screen and big enough to tap', f.every(x => x.n === 9 && !x.out && !x.short), f);
  }

  t.ok('the round ships as v557 or later', +(/const APP_VERSION='(\d+)'/.exec(SRC) || [])[1] >= 557);
  srv.close();
  const failed = t.finish(errors);
  await browser.close();
  return failed;
}
