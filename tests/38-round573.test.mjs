/* Suite 38 — v573: three camouflage looks, Winter, Desert and Jungle Warfare.
   Suite 34 holds what every look must do (the choice, the storage, the status
   bar, an accent that is not a status). This one holds what is new in these:

     A  every word on every screen, pop-up and player phase can be read, against
        every tone of the pattern behind it, at Standard and Large text
     B  no word sits loose on the pattern: it has a panel under it
     C  the pattern is ours, inline, small, and tiles without a seam
     D  the two light ones tell the browser they are light
     E  the stencil face is a file the app carries, offline too
     F  the player still fits a small phone with nothing to scroll */
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, suite, seedAthlete, ROOT } from './lib/harness.mjs';
import { SEED, SWEEP, SCREENS } from './34-round557.test.mjs';

const CAMO = ['camowinter', 'camodesert', 'camojungle'];

/* Places suite 34's list does not reach: the ends of things, setup, a pause. */
const MORE = `window.__more = [
  ...Object.entries({ health: () => openHealthCheck(), 'army run': () => openArmyRun(), 'prep home': () => openPrepHome(),
    'lift log': () => openLiftLog(buildSession(17).main), box: () => openBox(), grinder: () => openGrinder(), assessment: () => openAssessment(), holds: () => openHoldTests(), ops: () => openOps(),
    amount: () => openFoodAmount(0), achievement: () => celebrateAchievements([ACHIEVEMENTS[0]]), preview: () => previewSession(18),
  }).map(([k, f]) => ['pop-up ' + k, '#sheet', () => { go('today'); f(); }, () => closeSheet()]),
  ['player paused', '#player', () => { closeSheet(); go('today'); openPlayer(); plClear(); plEnterWork(); playerToggle(); }, () => playerClose()],
  ['player finished', '#player', () => { openPlayer(); plClear(); plEnterDone(); }, () => playerClose()],
  ['intervals finished', '#hiit', () => { startHiit(Object.keys(HIIT_FORMATS)[0]); ivDone(); }, () => hiitQuit()],
  ['setup', '#main', () => { STATE.onboarded = false; render(); go('today'); document.querySelectorAll('.ob-step').forEach(e => { e.style.display = ''; }); }, () => { STATE.onboarded = true; render(); }],
];`;

export default async function run() {
  const t = suite('v573 three camouflage looks');
  const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await page.evaluate(() => { window.confirm = () => true; });
  await seedAthlete(page); await page.evaluate(SEED);
  await page.evaluate(SWEEP); await page.evaluate(SCREENS); await page.evaluate(MORE);

  /* ===================== A and B ===================== */
  /* GUARD: the probe must see the pattern, fail a mid grey on it, and call a
     bare line loose and a plated one not. */
  const g = await page.evaluate(() => { setTheme('camowinter'); go('guide'); const d = document.createElement('div'); d.id = 'probe38';
    d.innerHTML = '<b style="color:#8a949a">too faint</b><b style="color:#10171b">bare</b><b style="color:#10171b;background:var(--card)">plated</b>';
    document.querySelector('#main .view.active').appendChild(d); const r = __sweep('#probe38'); d.remove(); return { n: r.n, bad: r.out.map(x => x.t), loose: r.loose.map(x => x.split(' | ')[0]) }; });
  t.eq('guard: the sweep reads the pattern, and tells a bare line from a plated one', g, { n: 3, bad: ['too faint'], loose: ['too faint', 'bare'] });
  for (const L of CAMO) for (const scale of [1, 1.15]) {
    const res = await page.evaluate(async ([L, scale]) => {
      const nap = n => new Promise(r => setTimeout(r, n)), bad = [], none = [], broke = [], navy = [], loose = []; let words = 0;
      setTheme(L); STATE.settings.textScale = scale; applyTextScale();
      for (const [name, root, open, close] of [...__screens, ...(scale === 1 ? __more : [])]) {
        try { open(); await nap(120); if (root === '#sheet') await nap(330);
          const r = __sweep(root); words += r.n; if (!r.n) none.push(name);
          r.old.forEach(x => navy.push(name + ': ' + x)); r.loose.forEach(x => loose.push(name + ': ' + x));
          r.out.forEach(x => bad.push(name + ': ' + x.r + ' "' + x.t + '" ' + x.el + ' ' + x.st)); } catch (e) { broke.push(name + ': ' + e.message); }
        try { if (close) { close(); await nap(root === '#main' ? 60 : 450); } } catch (e) { broke.push(name + ' close: ' + e.message); }
      }
      STATE.settings.textScale = 1; applyTextScale(); return { bad: [...new Set(bad)], none, broke, navy, loose: [...new Set(loose)], words };
    }, [L, scale]);
    t.eq(L + ' at ' + scale + ': guard, every screen opened and had words on it', [res.broke, res.none, res.words > 1500], [[], [], true], res);
    t.eq(L + ' at ' + scale + ': every word is readable', res.bad, []);
    t.eq(L + ' at ' + scale + ': and nothing is still painted in the navy or the mint', res.navy, []);
    t.eq(L + ' at ' + scale + ': no word sits loose on the pattern', res.loose, []);
  }

  /* ===================== C. the pattern ===================== */
  const tiles = Object.fromEntries(['winter', 'desert', 'jungle'].map(k => [k, (new RegExp('--camo-' + k + ':url\\("data:image/svg\\+xml,([^"]+)"\\)').exec(SRC) || [])[1] || '']));
  for (const [k, v] of Object.entries(tiles)) {
    const svg = decodeURIComponent(v), tones = new Set(svg.match(/#[0-9a-f]{6}/g));
    t.ok(k + ': the pattern is drawn in the page, in three tones or more, under 16 KB', tones.size >= 3 && v.length < 16384 && /<path/.test(svg), { tones: [...tones], size: v.length });
    t.ok(k + ': and it calls for nothing from anywhere', !/href|<image|<script|<style/i.test(svg) && !/https?:/.test(svg.replace('http://www.w3.org/2000/svg', '')));
  }
  t.eq('the three patterns are three drawings', new Set(Object.values(tiles).map(v => decodeURIComponent(v).replace(/#[0-9a-f]{6}/g, ''))).size, 3);
  /* The left edge must carry on from the right one, and the top from the bottom.
     Neighbouring columns INSIDE a tile differ this much too, so that is the bar. */
  const seam = await page.evaluate(async () => { const o = {}; for (const k of ['winter', 'desert', 'jungle']) {
    const im = new Image(); im.src = getComputedStyle(document.documentElement).getPropertyValue('--camo-' + k).trim().replace(/^url\("|"\)$/g, ''); await im.decode();
    const S = im.width, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, S, S).data, at = (a, b) => d[(b * S + a) * 4 + 1];
    const col = (a, b) => { let n = 0; for (let i = 0; i < S; i++) if (Math.abs(at(a, i) - at(b, i)) > 10) n++; return n; }, row = (a, b) => { let n = 0; for (let i = 0; i < S; i++) if (Math.abs(at(i, a) - at(i, b)) > 10) n++; return n; };
    let inside = 0; for (let i = 0; i < S - 1; i++) inside = Math.max(inside, col(i, i + 1), row(i, i + 1)); o[k] = { across: col(S - 1, 0), down: row(S - 1, 0), inside, S }; } return o; });
  for (const [k, v] of Object.entries(seam)) t.ok(k + ': the tile has no seam', v.across <= v.inside + 4 && v.down <= v.inside + 4, v);

  /* ===================== D. light means light ===================== */
  const light = await page.evaluate(L => Object.fromEntries(L.map(k => { setTheme(k); const c = getComputedStyle(document.documentElement); return [k, c.colorScheme]; })), [...CAMO, 'olive', 'mint']);
  t.eq('Winter and Desert are light to the browser, and nothing else is', light, { camowinter: 'light', camodesert: 'light', camojungle: 'dark', olive: 'dark', mint: 'dark' });

  /* ===================== E. the stencil face ===================== */
  const face = await page.evaluate(async () => { const f = () => getComputedStyle(document.querySelector('.brand-name')).fontFamily, o = {};
    setTheme('mint'); o.mint = /Stencil/.test(f()); setTheme('camojungle'); o.camo = /^"Saira Stencil One"/.test(f()); await document.fonts.load('16px "Saira Stencil One"'); o.loaded = document.fonts.check('16px "Saira Stencil One"') && [...document.fonts].some(x => /Saira/.test(x.family) && x.status === 'loaded'); return o; });
  t.eq('headings turn to stencil in a camouflage look only, and the file loads', face, { mint: false, camo: true, loaded: true });
  t.ok('the stencil file is kept for offline use, and its licence ships beside it', /SHELL_MIN = \[[^\]]*'\.\/saira-stencil\.woff2'/.test(SW) && /SIL Open Font License/i.test(fs.readFileSync(path.join(ROOT, 'saira-stencil-license.txt'), 'utf8')));

  /* ===================== F. the player on a small phone ===================== */
  await page.setViewportSize({ width: 320, height: 568 });
  for (const L of CAMO) {
    const f = await page.evaluate(async L => { setTheme(L); go('today'); openPlayer(); const o = [];
      for (const f of [() => plEnterReady(false), () => plEnterWork(), () => plEnterRest(45, 'set')]) { plClear(); f(); await new Promise(r => setTimeout(r, 150)); const b = document.querySelector('#plBody'), r = document.querySelector('.pl-ring').getBoundingClientRect(); o.push({ over: b.scrollHeight - b.clientHeight, ring: Math.round(r.height), round: Math.abs(r.width - r.height) < 1 }); }
      playerClose(); return o; }, L);
    t.ok(L + ': the player fits 320 by 568 with a ring worth looking at', f.every(x => x.over <= 1 && x.ring >= 190 && x.round), f);
  }

  t.ok('the round ships as v573 or later', +(/const APP_VERSION='(\d+)'/.exec(SRC) || [])[1] >= 573);
  srv.close();
  const failed = t.finish(errors);
  await browser.close();
  return failed;
}
