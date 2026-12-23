/* Suite 28 — the v548 full check.

   A walk through every tab and setup of the live v547 app, at phone and
   desktop widths, with a fresh test profile: onboarding, the baseline, a
   logged session, food, every tab, text size and a reload. What it found is
   below, one block per fix. Each check asserts on what the app DOES, with a
   guard wherever an empty result could pass on nothing.

     1  a code comment printed as text on Today ▸ Movement
     2  baseline records kept in the wrong unit (Burpee "15s", Dead Bug "45 reps")
     3  the browser restored an old scroll after a sheet closed
     4  the wizard's pickers showed the choice by colour alone
     5  the baseline rest named the original test, not the swapped move
     6  the demo photo cut off heads and feet
     7  Today's hero and its bar gave two different "done" percentages
     8  "1 food hidden — your peanut ." on Reference
     9  "whole foods" quick picks offered whey powder with Whole foods only on
    10  Program tiles read "Strength:" and "Dead" for Dead Bug
    11  the score ring and two sliders read badly to a screen reader
    12  the text-size row slid off screen when tapped
    13  Enter on a baseline result did nothing
    14  the stand-alone health check's answers showed by colour alone */
import fs from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { serve, launch, suite, seedAthlete, ROOT } from './lib/harness.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));

export default async function run() {
  const t = suite('v548 full check');
  const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await seedAthlete(page);

  /* ---- 1. no JavaScript comment lives inside a template literal ----
     Parsed, not grepped: a template literal is the one place where /* ... *\/
     is page text, and only the parser knows where those are. */
  {
    const found = [];
    let scripts = 0;
    const re = /<script>([\s\S]*?)<\/script>/g; let m;
    while ((m = re.exec(SRC))) {
      let ast;
      try { ast = acorn.parse(m[1], { ecmaVersion: 'latest', locations: true }); } catch (e) { continue; }
      scripts++;
      (function walk(node) {
        if (!node || typeof node.type !== 'string') return;
        if (node.type === 'TemplateLiteral') {
          for (const q of node.quasis) {
            const raw = q.value.raw;
            if (/\/\*\s|\s\*\/|(^|\s)\/\/\s/.test(raw)) found.push(q.loc.start.line + ': ' + raw.trim().slice(0, 80));
          }
        }
        for (const k in node) {
          if (k === 'loc') continue;
          const v = node[k];
          if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object' && v.type) walk(v);
        }
      })(ast);
    }
    t.ok('guard: the inline script parsed', scripts >= 1, scripts);
    t.eq('no comment is written inside a template literal, where it would be page text', found, []);
  }
  const shown = await page.evaluate(async () => {
    go('today'); setTodayTab('workout');
    await new Promise(r => setTimeout(r, 60));
    const v = document.querySelector('#v-today');
    return { text: v ? v.innerText : '', hasMove: /Make it up with/i.test(v ? v.innerText : '') };
  });
  t.ok('guard: the Movement card rendered', shown.hasMove, shown.text.slice(0, 200));
  t.ok('Today shows no comment markers', !/\/\*|\*\//.test(shown.text), (shown.text.match(/.{0,40}\/\*.{0,40}/) || [''])[0]);

  /* ---- 2. a baseline record keeps the unit it was measured in ---- */
  const pr = await page.evaluate(() => {
    const keep = { lims: STATE.profile.limitations, baseline: JSON.parse(JSON.stringify(STATE.baseline || {})),
      prs: JSON.parse(JSON.stringify(STATE.prs || {})), scoreHistory: (STATE.scoreHistory || []).slice() };
    STATE.prs = {}; STATE.profile.limitations = ['lowback']; STATE.baseline = null;
    const results = {};
    TESTS.forEach(x => { results[x.id] = 20; });
    const rev = TESTS.find(x => x.ex === 'revcrunch'), bike = TESTS.find(x => x.ex === 'bicycle'), stam = TESTS.find(x => x.ex === 'burpee');
    results[rev.id] = 15; results[bike.id] = 45; results[stam.id] = 15;
    assessState = { idx: TESTS.length - 1, results, reassess: null };
    const subs = assessSubs();
    let err = null;
    try { finishAssessment(); } catch (e) { err = e.message; }
    try { closeSheet(); } catch (e) {}
    const prs = JSON.parse(JSON.stringify(STATE.prs || {}));
    const units = { revTest: rev.unit, bikeTest: bike.unit, burpeeTest: stam.unit, burpeeEx: EX.burpee.unit, deadbugEx: EX.deadbug.unit };
    STATE.profile.limitations = keep.lims; STATE.baseline = keep.baseline; STATE.prs = keep.prs; STATE.scoreHistory = keep.scoreHistory;
    save();
    return { subs, prs, err, units, rev: rev.id, bike: bike.id };
  });
  /* finishAssessment() queues badge pop-ups on a timer; let them land and
     close them so no later check opens its sheet underneath one. */
  await page.evaluate(async () => {
    for (let k = 0; k < 4; k++) {
      await new Promise(r => setTimeout(r, 500));
      if (document.querySelector('#scrim.open')) closeSheet();
    }
  });
  t.ok('guard: both ab tests went to the Dead Bug for a lower back',
    !pr.err && pr.subs && pr.subs[pr.rev] === 'deadbug' && pr.subs[pr.bike] === 'deadbug', pr);
  t.ok('guard: the units really differ', pr.units.bikeTest === 'time' && pr.units.deadbugEx === 'reps'
    && pr.units.burpeeTest === 'reps' && pr.units.burpeeEx === 'time', pr.units);
  t.eq('the Dead Bug record is the 15 reps, not the 45-second hold', pr.prs.deadbug, 15, pr.prs);
  t.eq('a burpee rep count is not a Burpee time', pr.prs.burpee, undefined, pr.prs);
  t.eq('FLOOR: a test in its own unit still records', pr.prs.plank, 20, pr.prs);

  /* ---- 3. closing a sheet and changing view lands at the top ---- */
  const sc = await page.evaluate(async () => {
    const o = { mode: history.scrollRestoration };
    go('guide');
    await new Promise(r => setTimeout(r, 60));
    o.tall = document.documentElement.scrollHeight;
    window.scrollTo(0, 1500);
    await new Promise(r => setTimeout(r, 60));
    o.before = Math.round(window.scrollY);
    openSheet('<p>probe</p>');
    await new Promise(r => setTimeout(r, 120));
    closeSheet(); go('progress');
    await new Promise(r => setTimeout(r, 600));
    o.after = Math.round(window.scrollY);
    go('today');
    return o;
  });
  t.eq('the app owns scroll restoration', sc.mode, 'manual');
  t.ok('guard: the page was scrolled well down first', sc.tall > 2000 && sc.before >= 1000, sc);
  t.eq('a view opened as a sheet closes starts at the top', sc.after, 0, sc);
  t.ok('the first-run finish scrolls to the top', /obClear\(\);save\(\);render\(\);window\.scrollTo\(0,0\);/.test(SRC));

  /* ---- 4. every wizard picker says what is chosen ---- */
  const ob = await page.evaluate(async () => {
    const o = {};
    const keepGoal = STATE.profile.goal, keepAlg = (STATE.nutrition.allergens || []).slice();
    go('today'); openProfileEdit();
    await new Promise(r => setTimeout(r, 80));
    const btns = [...document.querySelectorAll(OB_PICK_SEL)];
    o.count = btns.length;
    o.agree = btns.every(b => b.getAttribute('aria-pressed') === (b.classList.contains('on') ? 'true' : 'false'));
    o.anyOn = btns.some(b => b.classList.contains('on'));
    const goals = [...document.querySelectorAll('#ob-goal button')];
    const was = goals.find(b => b.classList.contains('on'));
    const other = goals.find(b => !b.classList.contains('on'));
    other.click();
    o.otherPressed = other.getAttribute('aria-pressed');
    o.wasPressed = was ? was.getAttribute('aria-pressed') : null;
    if (was) was.click();
    const alg = document.querySelector('#ob-alg button:not(.on)');
    alg.click(); o.algOn = alg.getAttribute('aria-pressed'); alg.click(); o.algOff = alg.getAttribute('aria-pressed');
    o.health = [...document.querySelectorAll('#ob-parq button')].every(b => b.hasAttribute('aria-pressed'));
    OB_EDIT = false; OB_HOST = null; _obBefore = null; obClear();
    STATE.profile.goal = keepGoal; STATE.nutrition.allergens = keepAlg; save();
    go('today');
    return o;
  });
  t.ok('guard: the wizard rendered its pickers, some chosen', ob.count >= 40 && ob.anyOn, ob);
  t.ok('each picker button states pressed or not, matching what shows', ob.agree, ob);
  t.eq('a newly picked goal reads as pressed', ob.otherPressed, 'true', ob);
  t.eq('and the goal it replaced reads as not pressed', ob.wasPressed, 'false', ob);
  t.ok('an allergy toggles pressed on and off', ob.algOn === 'true' && ob.algOff === 'false', ob);
  t.ok('the health-check answers carry it too', ob.health, ob);

  /* ---- 5. the rest names the move that is actually next ---- */
  const rest = await page.evaluate(async () => {
    const keep = STATE.profile.limitations;
    STATE.profile.limitations = ['lowback'];
    const i = TESTS.findIndex(x => x.ex === 'revcrunch');
    assessState = { idx: i - 1, results: {}, reassess: null };
    startAssessRest(i);
    await new Promise(r => setTimeout(r, 60));
    const txt = ((document.querySelector('#sheet') || {}).textContent || '').replace(/\s+/g, ' ');
    stopAssessRest(); closeSheet();
    const j = TESTS.findIndex(x => x.ex === 'plank');
    STATE.profile.limitations = [];
    assessState = { idx: j, results: {}, reassess: null };
    startAssessRest(j);
    await new Promise(r => setTimeout(r, 60));
    const plain = ((document.querySelector('#sheet') || {}).textContent || '').replace(/\s+/g, ' ');
    stopAssessRest(); closeSheet();
    STATE.profile.limitations = keep;
    await new Promise(r => setTimeout(r, 400));
    return { txt, plain };
  });
  t.ok('a swapped test is named as the move done', /Up next/i.test(rest.txt) && /Dead Bug/.test(rest.txt), rest.txt.slice(0, 300));
  t.ok('and says what it stands in for', /in place of Reverse Crunches/i.test(rest.txt), rest.txt.slice(0, 300));
  t.ok('FLOOR: an unswapped test keeps its own name', /Up next · Forearm Plank/.test(rest.plain) && !/in place of/i.test(rest.plain), rest.plain.slice(0, 300));

  /* ---- 6. the demo photo shows the whole move ---- */
  const ph = await page.evaluate(() => {
    const i = document.createElement('img'); i.className = 'exphoto'; document.body.appendChild(i);
    const cs = getComputedStyle(i); const o = { fit: cs.objectFit, h: cs.height }; i.remove(); return o;
  });
  t.eq('the demo photo is fitted, not cropped', ph.fit, 'contain', ph);

  /* ---- 7. one "done" percentage on Today ---- */
  const pc = await page.evaluate(async () => {
    const keep = JSON.stringify(STATE.logs || {});
    const ptr = todayPtr(); const sess = buildSession(ptr);
    STATE.logs = STATE.logs || {};
    const m = sess.main[0];
    STATE.logs[ptr] = { ex: { [m.exId]: { sets: Array.from({ length: m.sets }, () => true), done: true } } };
    go('today'); setTodayTab('workout');
    await new Promise(r => setTimeout(r, 60));
    const v = document.querySelector('#v-today');
    const hero = [...v.querySelectorAll('.hp-stat')].find(x => /done/.test(x.textContent));
    const heroPct = hero ? +(hero.querySelector('b').textContent.replace('%', '')) : null;
    const line = (v.innerText.match(/\d+\/\d+ exercises · \d+\/\d+ sets · (\d+)%/) || [])[1];
    STATE.logs = JSON.parse(keep); save(); render();
    return { heroPct, barPct: line == null ? null : +line };
  });
  t.ok('guard: some work is logged', pc.barPct > 0, pc);
  t.eq('the hero and the bar agree on how much is done', pc.heroPct, pc.barPct, pc);

  /* ---- 8. the Reference filter note reads as a sentence ---- */
  const fn = await page.evaluate(async () => {
    const keep = { a: (STATE.nutrition.allergens || []).slice(), d: STATE.nutrition.diet };
    STATE.nutrition.allergens = ['peanut', 'treenut']; STATE.nutrition.diet = 'vegan'; save();
    go('ref'); setRefTab('food');
    await new Promise(r => setTimeout(r, 60));
    const note = [...document.querySelectorAll('#v-ref .note')].find(x => /Filtered for you/.test(x.textContent));
    const two = note ? note.textContent.replace(/\s+/g, ' ') : '';
    STATE.nutrition.allergens = ['peanut']; STATE.nutrition.diet = 'omnivore'; save(); render();
    await new Promise(r => setTimeout(r, 60));
    const n1 = [...document.querySelectorAll('#v-ref .note')].find(x => /Filtered for you/.test(x.textContent));
    const one = n1 ? n1.textContent.replace(/\s+/g, ' ') : '';
    STATE.nutrition.allergens = keep.a; STATE.nutrition.diet = keep.d; save(); go('today');
    return { two, one };
  });
  t.ok('two allergies and a diet are named in words', /hidden for your allergies \(peanuts, tree nuts\) and your vegan diet\./.test(fn.two), fn.two);
  t.ok('one allergy reads as one', /hidden for your allergy \(peanuts\)\./.test(fn.one), fn.one);
  t.ok('no stored key and no stray space before the full stop', !/treenut| \./.test(fn.two + fn.one), fn);

  /* ---- 9. whole-food quick picks ---- */
  const qp = await page.evaluate(async () => {
    const keep = STATE.nutrition.wholeFoodOnly;
    const chips = () => [...document.querySelectorAll('#sheet .chip')].map(b => b.textContent);
    STATE.nutrition.wholeFoodOnly = true; save();
    openQuickAdd(); await new Promise(r => setTimeout(r, 40)); const on = chips(); closeSheet(); await new Promise(r => setTimeout(r, 400));
    STATE.nutrition.wholeFoodOnly = false; save();
    openQuickAdd(); await new Promise(r => setTimeout(r, 40)); const off = chips(); closeSheet(); await new Promise(r => setTimeout(r, 400));
    if (keep === undefined) delete STATE.nutrition.wholeFoodOnly; else STATE.nutrition.wholeFoodOnly = keep; save();
    return { on, off };
  });
  t.ok('with Whole foods only on, whey is not a quick pick', qp.on.length > 5 && !qp.on.some(x => /Whey/.test(x)), qp.on);
  t.ok('FLOOR: with it off, whey is back', qp.off.some(x => /Whey/.test(x)), qp.off);

  /* ---- 10. Program tiles ---- */
  const pg = await page.evaluate(async () => {
    go('program'); await new Promise(r => setTimeout(r, 60));
    const nms = [...document.querySelectorAll('#v-program .calday .nm')].map(x => x.textContent);
    const fx = [...document.querySelectorAll('#v-program .calday .calfx')].map(x => x.textContent.replace('🎯', '').trim());
    const names = new Set(Object.values(EX).map(e => e.name));
    const cs = document.querySelector('#v-program .calday .calfx');
    const st = cs ? getComputedStyle(cs) : {};
    go('today');
    return { nms, fx, allReal: fx.length > 0 && fx.every(n => names.has(n)), ell: st.textOverflow };
  });
  t.ok('guard: the grid rendered', pg.nms.length >= 42, pg.nms.length);
  t.ok('no tile name ends in a colon', !pg.nms.some(n => /[:,]$/.test(n)), pg.nms.filter(n => /[:,]$/.test(n)));
  t.ok('the focus move is a whole movement name', pg.allReal, pg.fx.slice(0, 8));
  t.eq('and a long one is cut by the stylesheet', pg.ell, 'ellipsis', pg);

  /* ---- 11. the ring and the sliders, read aloud ---- */
  const a11 = await page.evaluate(async () => {
    const ring = ringHTML(57, 'Core Score');
    go('guide'); await new Promise(r => setTimeout(r, 60));
    const cue = document.querySelector('input[aria-label="Beep and countdown volume"]');
    const beat = document.querySelector('input[aria-label="Music volume"]');
    const o = { ringHidden: /<svg[^>]*aria-hidden="true"/.test(ring), cue: cue && cue.getAttribute('aria-valuetext'),
      beat: beat && beat.getAttribute('aria-valuetext'), cueLbl: (document.querySelector('#cvLbl') || {}).textContent };
    if (cue) { cue.value = String(CUE_VOL_DEFAULT); cue.dispatchEvent(new Event('input')); o.cueAfter = cue.getAttribute('aria-valuetext'); }
    go('today');
    return o;
  });
  t.ok('the score ring drawing is hidden; the number beside it is read', a11.ringHidden, a11);
  t.ok('the beep volume is read as the percentage shown', /^\d+%$/.test(a11.cue || '') && a11.cue === a11.cueLbl, a11);
  t.ok('and follows the slider', a11.cueAfter === '100%', a11);
  t.ok('the beat volume is read as a percentage', /^\d+%$/.test(a11.beat || ''), a11);

  /* ---- 12. the text-size row stays in view ---- */
  const ts = await page.evaluate(async () => {
    go('guide'); await new Promise(r => setTimeout(r, 60));
    const row = document.querySelector('#v-guide [data-textscale]');
    row.scrollIntoView({ block: 'end' }); await new Promise(r => setTimeout(r, 60));
    setTextScale(1.3); await new Promise(r => setTimeout(r, 300));
    const r2 = document.querySelector('#v-guide [data-textscale]').getBoundingClientRect();
    const o = { top: r2.top, bottom: r2.bottom, vh: innerHeight };
    setTextScale(1); await new Promise(r => setTimeout(r, 100));
    go('today');
    return o;
  });
  t.ok('after a bigger text size, the row tapped is still on screen', ts.top >= 0 && ts.bottom <= ts.vh, ts);

  /* ---- 13. Enter moves the baseline on ---- */
  const en = await page.evaluate(async () => {
    const keepB = JSON.parse(JSON.stringify(STATE.baseline || {}));
    assessState = { idx: 0, results: {}, reassess: null };
    renderAssessStep(); await new Promise(r => setTimeout(r, 160));
    const inp = document.querySelector('#assess-val');
    const o = { hint: inp && inp.getAttribute('enterkeyhint') };
    inp.value = '42';
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 60));
    o.stored = assessState.results[TESTS[0].id];
    o.resting = /Rest before test 2/.test((document.querySelector('#sheet') || {}).textContent || '');
    stopAssessRest(); closeSheet(); await new Promise(r => setTimeout(r, 400));
    STATE.baseline = keepB; assessState = { idx: 0, results: {}, reassess: null };
    return o;
  });
  t.eq('the result box asks the keyboard for Next', en.hint, 'next', en);
  t.ok('Enter records the result and moves on to the rest', en.stored == 42 && en.resting, en);

  /* ---- the round's housekeeping ---- */
  {
    const ver = (/const APP_VERSION='(\d+)'/.exec(SRC) || [])[1];
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    /* v549: a later round moves the version on; what this round needs is that
       it is at least 548 and that the cache moved with it. */
    t.ok('the round ships as v548 or later', +ver >= 548, ver);
    t.ok('and the offline cache moves with it', new RegExp("const CACHE = 'coreforge-v" + ver + "'").test(sw));
  }

  srv.close();
  const failed = t.finish(errors);
  await browser.close();
  return failed;
}
