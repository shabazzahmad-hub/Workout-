/* Suite 29 — the v549 "10X" round.

   Four moves, one block each, and every check asserts on what the app DOES
   with a guard wherever an empty result could pass on nothing.

     A  the progression rule, read straight out of the shipped source and run
        in Node as a truth table (so its mutants can be seeded in seconds)
     B  progression through the real commit path: a measured step up, no step
        off an unmeasured set, low readiness, a miss streak, Keep, Undo, and
        the boot repair of every new field
     C  the coach between sets: the player's per-set count and the rest line
     D  the weekly review: improved and stalled point the right way
     E  loaded lifts: no step up off a stale lift
     F  progress photo thumbnails
     G  the service worker: Range requests against the real bytes, the media
        cache surviving a version change with no download, a foreign cache
        left alone, a changed picture pruned */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as acorn from 'acorn';
import { chromium } from 'playwright';
import { serve, launch, suite, seedAthlete, ROOT } from './lib/harness.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));

/* Pull named top-level declarations out of a script, exactly as shipped. */
function pick(src, names) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest' });
  const want = new Set(names), out = [];
  for (const n of ast.body) {
    if (n.type === 'FunctionDeclaration' && want.has(n.id.name)) { out.push(src.slice(n.start, n.end)); want.delete(n.id.name); }
    if (n.type === 'VariableDeclaration' && n.declarations.some(d => d.id.name && want.has(d.id.name))) {
      out.push(src.slice(n.start, n.end)); n.declarations.forEach(d => want.delete(d.id.name));
    }
  }
  if (want.size) throw new Error('not found in source: ' + [...want].join(', '));
  return out.join('\n');
}
function inlineScript(html) {
  let best = '';
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) if (m[1].length > best.length) best = m[1];
  return best;
}

export default async function run() {
  const t = suite('v549 the 10X round');
  const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const JS = inlineScript(SRC);
  const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

  /* ======================= A. the rule, as a truth table ======================= */
  {
    const ctx = vm.createContext({});
    vm.runInContext(pick(JS, ['localISO', 'isDateISO', 'isoDiffDays', 'EXADAPT_MIN', 'PROG_STEP', 'progressStep']), ctx);
    const step = (hist, c) => vm.runInContext('progressStep(' + JSON.stringify(hist) + ',' + JSON.stringify(c) + ')', ctx);
    const T = '2026-12-20', D3 = '2026-12-17', D30 = '2026-11-20', D12 = '2026-12-08';
    const ok = { today: T, safe: false, easing: false, readinessLow: false, cur: 1 };
    const hit = (date, n = 3, target = 12) => ({ date, target, sets: n, measured: Array(n).fill(target), feel: 'right' });
    const short = (date, target = 12) => ({ date, target, sets: 3, measured: [8, 7, 7], feel: 'right' });

    t.eq('A1 every set hit twice, close together, today → one step up', step([hit(D3), hit(T)], ok).d, 1);
    t.eq('A2 an unknown safety answer holds (safe undefined)', step([hit(D3), hit(T)], { ...ok, safe: undefined }).d, 0);
    t.eq('A3 safe mode holds', step([hit(D3), hit(T)], { ...ok, safe: true }).d, 0);
    t.eq('A4 low readiness holds', step([hit(D3), hit(T)], { ...ok, readinessLow: true }).d, 0);
    t.eq('A5 an eased session holds', step([hit(D3), hit(T)], { ...ok, easing: true }).d, 0);
    t.eq('A6 a long gap between the two sessions holds', step([hit(D12), hit(T)], ok).d, 0);
    t.eq('A7 one measured session is not enough', step([hit(T)], ok).d, 0);
    t.eq('A8 a session rated hard holds', step([hit(D3), { ...hit(T), feel: 'hard' }], ok).d, 0);
    t.eq('A9 a step up inside the last week holds', step([hit(D3), hit(T)], { ...ok, lastUp: '2026-12-16' }).d, 0);
    t.eq('A10 a "keep my number" hold blocks a step up', step([hit(D3), hit(T)], { ...ok, hold: '2026-12-25' }).d, 0);
    t.eq('A11 at the top of the band holds', step([hit(D3), hit(T)], { ...ok, cur: 1.25 }).d, 0);
    t.eq('A12 one set missed holds', step([hit(D3), { ...hit(T), measured: [12, 12, 11] }], ok).d, 0);
    t.eq('A13 fewer measured sets than asked is not "every set"', step([hit(D3), { ...hit(T), measured: [12, 12] }], ok).d, 0);
    t.eq('A14 history from a month ago does not count', step([hit(D30), hit(T)], ok).d, 0);
    t.eq('A15 the step only moves on the day it is earned', step([hit(D3), hit('2026-12-19')], ok).d, 0);
    /* Direction: two short sessions out of three, the latest among them. */
    t.eq('A16 two short sessions, the latest short → one step DOWN', step([short(D3), short(T)], ok).d, -1);
    t.eq('A17 short, short, then a clean one → no step down', step([short('2026-12-15'), short(D3), hit(T)], ok).d, 0);
    t.eq('A18 a step down does not wait for readiness or safety', step([short(D3), short(T)], { today: T }).d, -1);
    t.eq('A19 at the bottom of the band holds', step([short(D3), short(T)], { ...ok, cur: 0.85 }).d, 0);
    t.eq('A20 corrupt history holds', step([{ date: 'x', target: 'y', measured: 'z' }, null, hit(T)], ok).d, 0);
    t.eq('A21 no history holds', step([], ok).d, 0);
    t.eq('A23 misses older than two weeks do not step a movement down', step([short(D30), short(T)], ok).d, 0);
    t.eq('A24 an unknown easing answer holds (easing undefined)', step([hit(D3), hit(T)], { ...ok, easing: undefined }).d, 0);
    t.ok('A22 every answer carries a reason', typeof step([hit(D3), hit(T)], ok).why === 'string' && step([hit(D3), hit(T)], ok).why.length > 5);
    t.eq('guard: the step size is five percent', vm.runInContext('PROG_STEP', ctx), 0.05);
  }

  /* The cue and focus templates are double-quoted, so the stop-for-pain lint
     in check-syntax.mjs (which scans double-quoted strings) reads every one. */
  {
    const ctx = vm.createContext({});
    vm.runInContext(pick(JS, ['REST_CUES', 'REVIEW_FOCUS', 'STORE_KEY']), ctx);
    const lines = [...Object.values(vm.runInContext('REST_CUES', ctx)), ...Object.values(vm.runInContext('REVIEW_FOCUS', ctx))];
    t.ok('guard: the cue and focus tables were read', lines.length >= 10, lines.length);
    const unscanned = lines.filter(l => !JS.includes(JSON.stringify(l)));
    t.eq('every cue and focus line is a double-quoted string the lint scans', unscanned, []);
    t.eq('no cue or focus line mentions pain', lines.filter(l => /pain|hurt/i.test(l)), []);
    /* v550: the focus sits under the heading "Next week's focus", so no line
       may point at the week that has just been reviewed. */
    const focus = Object.values(vm.runInContext('REVIEW_FOCUS', ctx));
    t.eq('no focus line says "this week" under the next-week heading', focus.filter(l => /\bthis week\b/i.test(l)), []);
    t.ok('the consistency focus names next week', /\bnext week\b/i.test(vm.runInContext('REVIEW_FOCUS.consistency', ctx)), vm.runInContext('REVIEW_FOCUS.consistency', ctx));
  }

  /* The round's housekeeping. */
  {
    const ver = (/const APP_VERSION='(\d+)'/.exec(SRC) || [])[1];
    t.ok('the round ships as v549 or later', +ver >= 549, ver);
    t.ok('and the offline cache moves with it', new RegExp("const CACHE = 'coreforge-v" + ver + "'").test(SW));
  }

  /* ======================= G0. Range parsing, in Node ======================= */
  {
    const ctx = vm.createContext({ Response });
    vm.runInContext(pick(SW, ['parseRange', 'rangeResponse']), ctx);
    const bytes = fs.readFileSync(path.join(ROOT, 'ex-kbswing.mp4'));
    const size = bytes.length;
    const mk = () => new Response(bytes, { headers: { 'content-type': 'video/mp4' } });
    const ask = async h => { ctx.__r = mk(); ctx.__h = h;
      const r = await vm.runInContext('rangeResponse(__r, __h)', ctx);
      return { status: r.status, cr: r.headers.get('content-range'), len: r.headers.get('content-length'),
        ar: r.headers.get('accept-ranges'), body: Buffer.from(await r.arrayBuffer()) }; };
    let r = await ask('bytes=0-1');
    t.ok('G0.1 bytes=0-1 (the iOS probe) → 206 with exactly the first two bytes',
      r.status === 206 && r.cr === `bytes 0-1/${size}` && r.body.equals(bytes.subarray(0, 2)) && r.ar === 'bytes', { status: r.status, cr: r.cr });
    r = await ask('bytes=100-199');
    t.ok('G0.2 bytes=100-199 → those hundred bytes', r.status === 206 && r.len === '100' && r.body.equals(bytes.subarray(100, 200)), r.cr);
    r = await ask('bytes=-500');
    t.ok('G0.3 bytes=-500 → the last five hundred', r.status === 206 && r.body.equals(bytes.subarray(size - 500)) && r.cr === `bytes ${size - 500}-${size - 1}/${size}`, r.cr);
    r = await ask('bytes=1000-');
    t.ok('G0.4 bytes=1000- → to the end', r.status === 206 && r.body.equals(bytes.subarray(1000)), r.cr);
    r = await ask(`bytes=0-${size + 5000}`);
    t.ok('G0.5 an end past the file is clipped to the file', r.status === 206 && r.body.equals(bytes), r.cr);
    r = await ask(`bytes=${size}-`);
    t.ok('G0.6 a start past the end → 416 naming the size', r.status === 416 && r.cr === `bytes */${size}`, r);
    r = await ask('bytes=0-1,5-9');
    t.ok('G0.7 a multi-range it cannot read → the whole file as a 200', r.status === 200 && r.body.equals(bytes), r.status);
    r = await ask('bytes=200-100');
    t.ok('G0.8 an end before the start is unreadable → the whole file as a 200', r.status === 200 && r.body.equals(bytes), r.status);
    r = await ask('bytes=-');
    t.ok('G0.9 a range with neither end → the whole file as a 200', r.status === 200 && r.body.equals(bytes), r.status);
  }

  /* ======================= B–F. the app ======================= */
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await seedAthlete(page);

  /* B1: a measured step up, through the real commit. */
  const up = await page.evaluate(() => {
    STATE.readiness = {}; STATE.exAdapt = {}; STATE.exProg = {}; delete STATE.comeback;
    const p = STATE.progressPtr, sess = buildSession(p), items = [...sess.main, sess.finisher].filter(Boolean);
    const m = sess.main[0];
    const d3 = isoPlusDays(todayISO(), -3);
    STATE.logs[5000] = { date: d3, completedAt: d3, done: true, feel: 'right',
      items: [{ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: 45 }],
      ex: { [m.exId]: { sets: Array(m.sets).fill(true), done: true, counts: Array(m.sets).fill(m.target) } } };
    const log = ensureLog();
    items.forEach(it => { log.ex[it.exId] = { sets: Array(it.sets).fill(true), done: true, counts: Array(it.sets).fill(it.target), actual: it.target }; });
    const before = exAdaptFor(m.exId);
    const guard = { safe: safeMode(), deload: deloadOn(sess.pos), readiness: readinessMult(), comeback: comebackEaseActive() };
    commitSession('right');
    const rec = STATE.exProg[m.exId] || null;
    const html = exCardHTML(m, { ex: {} });
    return { exId: m.exId, before, after: exAdaptFor(m.exId), rec, guard, badge: /data-act="keep"/.test(html) && /Stepped up/.test(html) };
  });
  t.eq('guard: B1 runs with safe mode off, no deload, no comeback ease and neutral readiness', up.guard, { safe: false, deload: false, readiness: 1, comeback: false });
  t.ok('B1 two fully-measured sessions step the movement up 5%', Math.abs(up.after - up.before * 1.05) < 1e-6, up);
  t.ok('B1 and the step is recorded with its reason and the number it came from',
    up.rec && up.rec.d === 1 && up.rec.from === up.before && up.rec.to === up.after && /every set/i.test(up.rec.why), up.rec);
  t.ok('B1 Today\'s card shows the step and the Keep button', up.badge, up);

  /* B2: Keep my old number puts it back and holds it. */
  const kept = await page.evaluate(id => {
    keepOldNumber(id);
    const r = STATE.exProg[id];
    return { v: exAdaptFor(id), r, today: todayISO(), badge: /Stepped up/.test(progBadgeHTML(id)) };
  }, up.exId);
  t.ok('B2 Keep restores the number it came from', Math.abs(kept.v - up.before) < 1e-9, kept);
  t.ok('B2 and holds that movement for a week', kept.r && kept.r.d === 0 && isFinite(new Date(kept.r.hold)) && kept.r.hold > kept.today, kept.r);
  t.eq('B2 and the badge is gone', kept.badge, false);

  /* B3: Undo of the session puts both maps back. */
  const undone = await page.evaluate(() => {
    STATE.readiness = {}; STATE.exAdapt = {}; STATE.exProg = {}; delete STATE.comeback; STATE.logs = {}; STATE.progressPtr = 0;
    const sess = buildSession(0), items = [...sess.main, sess.finisher].filter(Boolean), m = sess.main[0];
    const d3 = isoPlusDays(todayISO(), -3);
    STATE.logs[5000] = { date: d3, completedAt: d3, done: true, feel: 'right',
      items: [{ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: 45 }],
      ex: { [m.exId]: { sets: Array(m.sets).fill(true), done: true, counts: Array(m.sets).fill(m.target) } } };
    const log = ensureLog();
    items.forEach(it => { log.ex[it.exId] = { sets: Array(it.sets).fill(true), done: true, counts: Array(it.sets).fill(it.target) }; });
    commitSession('right');
    const stepped = exAdaptFor(m.exId);
    undoSession();
    return { stepped, after: exAdaptFor(m.exId), rec: STATE.exProg[m.exId] || null };
  });
  t.ok('guard: B3 the commit stepped up', undone.stepped > 1, undone);
  t.ok('B3 undoing the session takes the step back', undone.after === 1 && undone.rec === null, undone);

  /* B4: the same session with NOTHING measured — the target fallback — moves nothing. */
  const unmeasured = await page.evaluate(() => {
    STATE.readiness = {}; STATE.exAdapt = {}; STATE.exProg = {}; delete STATE.comeback; STATE.logs = {}; STATE.progressPtr = 0;
    const sess = buildSession(0), items = [...sess.main, sess.finisher].filter(Boolean), m = sess.main[0];
    const d3 = isoPlusDays(todayISO(), -3);
    /* actual = target with no counts and no typed mark is exactly what the
       player writes when it counted nothing. */
    STATE.logs[5000] = { date: d3, completedAt: d3, done: true, feel: 'easy',
      items: [{ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: 45 }],
      ex: { [m.exId]: { sets: Array(m.sets).fill(true), done: true, actual: m.target } } };
    const log = ensureLog();
    items.forEach(it => { log.ex[it.exId] = { sets: Array(it.sets).fill(true), done: true, actual: it.target }; });
    commitSession('easy');
    return { v: exAdaptFor(m.exId), rec: STATE.exProg[m.exId] || null, setsDone: STATE.logs[0].setsDone };
  });
  t.ok('guard: B4 the session really was committed with its sets done', unmeasured.setsDone > 0, unmeasured);
  t.ok('B4 sets nobody measured never step a movement up', unmeasured.v === 1 && unmeasured.rec === null, unmeasured);

  /* B5: low readiness today holds the step. */
  const lowR = await page.evaluate(() => {
    STATE.exAdapt = {}; STATE.exProg = {}; STATE.logs = {}; STATE.progressPtr = 0; delete STATE.comeback;
    STATE.readiness = { [todayISO()]: { score: 30, sleep: 1, sore: 1, energy: 1 } };
    const sess = buildSession(0), items = [...sess.main, sess.finisher].filter(Boolean), m = sess.main[0];
    const d3 = isoPlusDays(todayISO(), -3);
    STATE.logs[5000] = { date: d3, completedAt: d3, done: true, feel: 'right',
      items: [{ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: 45 }],
      ex: { [m.exId]: { sets: Array(m.sets).fill(true), done: true, counts: Array(m.sets).fill(m.target) } } };
    const log = ensureLog();
    const today = buildSession(0);
    [...today.main, today.finisher].filter(Boolean).forEach(it => { log.ex[it.exId] = { sets: Array(it.sets).fill(true), done: true, counts: Array(it.sets).fill(it.target) }; });
    /* The target the readiness-eased session asked for is lower; the history
       is written against the full one, so every set "hit" either way. */
    const mult = readinessMult();
    commitSession('right');
    const out = { v: exAdaptFor(m.exId), mult };
    STATE.readiness = {};
    return out;
  });
  t.ok('guard: B5 readiness really was low', lowR.mult < 1, lowR);
  t.eq('B5 a low readiness day never steps a movement up', lowR.v, 1);

  /* B6: a miss streak steps DOWN. */
  const down = await page.evaluate(() => {
    STATE.readiness = {}; STATE.exAdapt = {}; STATE.exProg = {}; delete STATE.comeback; STATE.logs = {}; STATE.progressPtr = 0;
    const sess = buildSession(0), items = [...sess.main, sess.finisher].filter(Boolean), m = sess.main[0];
    const d3 = isoPlusDays(todayISO(), -3);
    const low = Math.max(0, Math.floor(m.target * 0.6));
    STATE.logs[5000] = { date: d3, completedAt: d3, done: true, feel: 'hard',
      items: [{ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: 45 }],
      ex: { [m.exId]: { sets: Array(m.sets).fill(true), done: true, counts: Array(m.sets).fill(low) } } };
    const log = ensureLog();
    items.forEach(it => { log.ex[it.exId] = { sets: Array(it.sets).fill(true), done: true, counts: Array(it.sets).fill(it.exId === m.exId ? low : it.target) }; });
    commitSession('hard');
    return { v: exAdaptFor(m.exId), rec: STATE.exProg[m.exId] || null };
  });
  t.ok('B6 two short sessions in a row step the movement DOWN, not up', Math.abs(down.v - 0.95) < 1e-6 && down.rec && down.rec.d === -1, down);

  /* B7: the boot repair of every new field. */
  const repaired = await page.evaluate(() => {
    STATE.exProg = { pushup: { d: 5, at: '2026-12-01' }, nosuchmove: { d: 1, at: '2026-12-01' },
      plank: { d: 1, why: 7, at: '2026-12-01', from: 9, to: 1.05, key: -3, hold: 'soon', kept: true, extra: 'x' } };
    STATE.logs = { 7: { date: '2026-12-01', done: true, ex: { pushup: { sets: [true], counts: [5, 'x', -1, 1e9] }, plank: { counts: 'abc', typed: 'yes' } } } };
    normalizeState();
    return { prog: STATE.exProg, ex: STATE.logs[7].ex };
  });
  t.eq('B7 a record with an impossible direction is dropped', 'pushup' in repaired.prog, false);
  t.eq('B7 a record for a movement that does not exist is dropped', 'nosuchmove' in repaired.prog, false);
  t.eq('B7 a good record keeps only fields in shape', repaired.prog.plank, { d: 1, why: '', at: '2026-12-01', to: 1.05 });
  t.eq('B7 per-set counts keep the measurements and blank the rest', repaired.ex.pushup.counts, [5, null, null, null]);
  t.eq('B7 counts that are not a list are dropped, and so is a junk typed mark', [repaired.ex.plank.counts, repaired.ex.plank.typed], [undefined, undefined]);

  /* C: the player stores the count of each set it measured, and the rest line
     speaks to it. */
  const coach = await page.evaluate(async () => {
    STATE.readiness = {}; STATE.exAdapt = {}; STATE.exProg = {}; delete STATE.comeback; STATE.logs = {}; STATE.progressPtr = 0;
    STATE.settings.voice = false;
    openPlayer(); await new Promise(r => setTimeout(r, 200));
    let guard = { open: !!PLAYER };
    /* the first movement with a rep target worth counting */
    const i = PLAYER.items.findIndex(m => m.unit === 'reps' && m.target >= 6 && m.sets >= 2);
    guard.i = i;
    if (i < 0) { playerQuit && playerQuit(); return { guard }; }
    PLAYER.i = i; PLAYER.s = 0; plClear(); plEnterWork();
    const m = PLAYER.items[i];
    PLAYER.phase = 'work'; PLAYER.repN = m.target - 3;
    plAfterSet();
    const st = (STATE.logs[STATE.progressPtr] || { ex: {} }).ex[m.exId] || {};
    const line = (document.querySelector('#plCoach') || {}).textContent || '';
    /* a set marked from GET READY measured nothing */
    plClear(); plEnterReady(false); PLAYER.phase = 'ready';
    plAfterSet();
    const st2 = (STATE.logs[STATE.progressPtr] || { ex: {} }).ex[m.exId] || {};
    const out = { guard, target: m.target, counts: st.counts ? st.counts.slice() : null, counts2: st2.counts ? st2.counts.slice() : null, line, phase: PLAYER.phase };
    try { playerQuit(); } catch (e) {}
    try { closeSheet(); } catch (e) {}
    return out;
  });
  t.ok('guard: C the player opened on a counted movement', coach.guard && coach.guard.open && coach.guard.i >= 0, coach);
  t.eq('C the player keeps the count of the set it measured', coach.counts && coach.counts[0], coach.target - 3);
  t.ok('C the rest screen names the short set', /You got \d+ of \d+/.test(coach.line), coach.line);
  t.ok('C a set marked from GET READY leaves its slot unmeasured', coach.counts2 && coach.counts2[1] == null, coach.counts2);

  const cues = await page.evaluate(() => {
    STATE.logs = {}; STATE.progressPtr = 0;
    const id = 'pushup';
    const d3 = isoPlusDays(todayISO(), -3);
    STATE.logs[4000] = { date: d3, completedAt: d3, done: true, feel: 'right',
      items: [{ exId: id, sets: 3, target: 12, unit: 'reps', rest: 45 }],
      ex: { [id]: { sets: [true, true, true], done: true, counts: [12, 12, 9] } } };
    const r = { fade: restCueFor(id, { nth: 0 }), form: restCueFor(id, { nth: 1 }),
      short: restCueFor(id, { nth: 0, justDone: { n: 8, t: 12, unit: 'reps' } }),
      hit: restCueFor(id, { nth: 0, justDone: { n: 12, t: 12, unit: 'reps' } }),
      none: restCueFor('nosuchmove', {}), cues: EX[id].cues };
    STATE.logs[4000].ex[id].counts = [12, 12, 12];
    r.match = restCueFor(id, { nth: 0 });
    delete STATE.logs[4000];
    return r;
  });
  t.ok('C a fading last session is named, with its numbers', /12, 12, 9/.test(cues.fade) && /slower/.test(cues.fade), cues.fade);
  t.ok('C an even last session is offered to match', /Last time: 12, 12, 12/.test(cues.match), cues.match);
  t.ok('C odd rests give a form cue from the movement itself', cues.cues.some(c => cues.form.includes(c.replace(/\.$/, ''))), cues.form);
  t.ok('C a short set outranks history', /You got 8 of 12/.test(cues.short), cues.short);
  t.ok('C a set that hit its target is not called short', !/You got/.test(cues.hit), cues.hit);
  t.eq('C an unknown movement falls back to the plain line', cues.none, 'Breathe. Shake it out.');

  /* D: the weekly review points the right way. */
  const rev = await page.evaluate(() => {
    STATE.logs = {}; STATE.exProg = {}; STATE.readiness = {};
    STATE.profile.days = [1];
    const T = todayISO(), d = n => isoPlusDays(T, -n);
    const L = (key, date, id, target, counts) => { STATE.logs[key] = STATE.logs[key] || { date, completedAt: date, done: true, feel: 'right', items: [], ex: {} };
      STATE.logs[key].items.push({ exId: id, sets: counts.length, target, unit: EX[id].unit, rest: 45 });
      STATE.logs[key].ex[id] = { sets: counts.map(() => true), done: true, counts }; };
    L(100, d(20), 'pushup', 10, [10, 10, 10]);      // before the window: best 10
    L(101, d(2), 'pushup', 12, [12, 12, 12]);       // this week: 12 → improved
    L(100, d(20), 'squat', 20, [20, 20, 20]);
    L(101, d(2), 'squat', 20, [11, 10, 10]);        // short twice → stalled
    L(102, d(1), 'squat', 20, [12, 11, 10]);
    const R = weekReview(T);
    const sheet = (() => { STATE.settings.voice = false; weeklyRecap();
      const s = document.querySelector('#sheet'); const txt = s ? s.innerText : ''; closeSheet(); return txt; })();
    return { improved: R.improved.map(x => x.exId), stalled: R.stalled.map(x => x.exId), focusKey: R.focusKey, focus: R.focus,
      sessions: R.sessions, planned: R.planned, sheet, seen: reviewSeenThisWeek() };
  });
  t.eq('guard: D the window saw the two sessions inside it', rev.sessions, 2);
  t.ok('D a movement whose measured best went up is listed as improved', rev.improved.includes('pushup') && !rev.stalled.includes('pushup'), rev);
  t.ok('D a movement short twice is listed as stalled, not improved', rev.stalled.includes('squat') && !rev.improved.includes('squat'), rev);
  t.ok('D with the planned sessions done, the focus is the stalled move', rev.focusKey === 'stalled' && /Squat/i.test(rev.focus), rev.focus);
  /* The section labels are upper-cased by CSS, and innerText reports the
     rendered case — so the match ignores case. */
  t.ok('D the review sheet shows all three parts', /Improved/i.test(rev.sheet) && /Stalled/i.test(rev.sheet) && /Next week/i.test(rev.sheet), rev.sheet.slice(0, 400));
  t.eq('D opening it marks this week as seen', rev.seen, true);
  const rev2 = await page.evaluate(() => { STATE.profile.days = [1, 2, 4, 5, 6]; const R = weekReview(todayISO()); return { k: R.focusKey, f: R.focus }; });
  t.ok('D too few sessions makes consistency the focus, ahead of everything else', rev2.k === 'consistency' && /5 sessions next week/.test(rev2.f), rev2);

  /* E: no step up off a stale lift. */
  const lift = await page.evaluate(() => {
    const id = Object.keys(EX).find(k => !Object.keys(LADDERS).some(l => LADDERS[l].includes(k)) && EX[k].equip && EX[k].equip.length && EX[k].unit === 'reps');
    STATE.readiness = {};
    const ceil = progressionCeiling(id);
    STATE.liftLog = [{ exId: id, date: isoPlusDays(todayISO(), -30), loadKg: 20, reps: ceil, rir: 3 }];
    const stale = { ...loadProgression(id, { cycle: 0, week: 1 }), stale: liftStale(lastLift(id)) };
    STATE.liftLog = [{ exId: id, date: isoPlusDays(todayISO(), -3), loadKg: 20, reps: ceil, rir: 3 }];
    const fresh = loadProgression(id, { cycle: 0, week: 1 });
    STATE.liftLog = [];
    return { id, stale, fresh };
  });
  t.ok('guard: E a loaded movement was found and a recent lift earns a step', !!lift.id && lift.fresh.climbing === true, lift);
  t.ok('E a lift more than two weeks old repeats its load', lift.stale.climbing === false && lift.stale.stale === true && lift.stale.nextLoadKg === 20, lift.stale);

  /* F: thumbnails. */
  const thumbs = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200;
    const g = c.getContext('2d'); g.fillStyle = '#3a7'; g.fillRect(0, 0, 900, 1200); g.fillStyle = '#fff'; g.fillRect(100, 100, 300, 300);
    const full = c.toDataURL('image/jpeg', 0.9);
    const id = '2026-12-01-front-0-0-1';
    await idbPut('ph_' + id, full);
    STATE.photos = [{ id, date: '2026-12-01', pose: 'front' }];
    go('progress'); try { setProgressTab && setProgressTab('body'); } catch (e) {}
    renderProgress();
    await hydratePhotos();
    await new Promise(r => setTimeout(r, 400));
    const img = document.querySelector('#v-progress img.ph-img[data-thumb="1"][data-pid="' + id + '"]');
    const w = img ? await new Promise(r => { if (img.complete && img.naturalWidth) r(img.naturalHeight); else img.onload = () => r(img.naturalHeight); setTimeout(() => r(-1), 3000); }) : -2;
    const stored = await idbGet('pht_' + id);
    STATE.photos = [];
    await prunePhotoBlobs([]);
    await new Promise(r => setTimeout(r, 200));
    const after = await idbGet('pht_' + id);
    return { w, stored: typeof stored === 'string' && stored.length < full.length, after: after == null };
  });
  t.ok('F the grid tile shows a small copy, not the full picture', thumbs.w > 0 && thumbs.w <= 360, thumbs);
  t.ok('F the small copy is stored for next time', thumbs.stored, thumbs);
  t.ok('F and is removed with its photo', thumbs.after, thumbs);

  const failedApp = t.finish(errors);
  await browser.close();

  /* ======================= G. the service worker ======================= */
  const g = suite('v549 media cache and Range');
  const base = `http://127.0.0.1:${port}/`;
  const ctx = await chromium.launchPersistentContext('', { serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });
  const pg = ctx.pages()[0] || await ctx.newPage();
  await pg.goto(base, { waitUntil: 'domcontentloaded' });
  await pg.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const w = reg.active;
    if (w && w.state !== 'activated') await new Promise(r => { w.addEventListener('statechange', () => w.state === 'activated' && r()); setTimeout(r, 15000); });
  });
  await pg.reload({ waitUntil: 'domcontentloaded' });   // controlled from here on
  const topUp = () => pg.evaluate(() => new Promise(resolve => {
    const h = ev => { const d = ev.data || {}; if (d.type === 'cf-precache' && (d.phase === 'complete' || d.phase === 'error')) {
      navigator.serviceWorker.removeEventListener('message', h); resolve(d); } };
    navigator.serviceWorker.addEventListener('message', h);
    navigator.serviceWorker.controller.postMessage({ type: 'cf-topup', force: true });
    setTimeout(() => resolve({ phase: 'timeout' }), 120000);
  }));
  const done1 = await topUp();
  g.eq('G1 the first top-up completes', done1.phase, 'complete');

  const state1 = await pg.evaluate(async () => {
    const keys = await caches.keys();
    const media = await caches.open('coreforge-media-1');
    const mk = await media.keys();
    const ver = keys.find(k => /^coreforge-v\d+$/.test(k));
    const vk = ver ? (await (await caches.open(ver)).keys()).map(r => new URL(r.url).pathname) : [];
    const one = await media.match('./ex-pushup.jpg');
    return { keys, media: mk.length, verMedia: vk.filter(p => /\.(jpg|png|mp4|woff2)$/.test(p)), rev: one && one.headers.get('x-cf-rev') };
  });
  const revMap = JSON.parse(/const MEDIA_REV = (\{[\s\S]*?\});/.exec(SW)[1]);
  g.ok('G1 the pictures, video and font are all in the media cache', state1.media === Object.keys(revMap).length, { media: state1.media, listed: Object.keys(revMap).length });
  g.eq('G1 and none of them in the version cache', state1.verMedia, []);
  g.eq('G1 each stored copy carries its listed hash', state1.rev, revMap['ex-pushup.jpg']);

  /* G2: Range through the worker, against the real bytes. */
  const mp4 = fs.readFileSync(path.join(ROOT, 'ex-kbswing.mp4'));
  const rng = await pg.evaluate(async () => {
    const get = async h => { const r = await fetch('./ex-kbswing.mp4', { headers: { Range: h } });
      return { s: r.status, cr: r.headers.get('content-range'), b: Array.from(new Uint8Array(await r.arrayBuffer())).slice(0, 4), n: Number(r.headers.get('content-length')) }; };
    const a = await get('bytes=0-1'), b = await get('bytes=100-199');
    /* and a MISS: the worker fetches the whole file, keeps it, then slices */
    await (await caches.open('coreforge-media-1')).delete('./ex-kbswing.mp4');
    const c = await get('bytes=0-1');
    const kept = await (await caches.open('coreforge-media-1')).match('./ex-kbswing.mp4');
    return { a, b, c, keptStatus: kept && kept.status, keptLen: kept ? (await kept.arrayBuffer()).byteLength : 0 };
  });
  g.ok('G2 a Range request through the worker is a 206 with the right bytes',
    rng.a.s === 206 && rng.a.cr === `bytes 0-1/${mp4.length}` && rng.a.b[0] === mp4[0] && rng.a.b[1] === mp4[1], rng.a);
  g.ok('G2 a middle range too', rng.b.s === 206 && rng.b.n === 100 && rng.b.b[0] === mp4[100], rng.b);
  g.ok('G2 on a miss it still answers 206', rng.c.s === 206 && rng.c.cr === `bytes 0-1/${mp4.length}`, rng.c);
  g.ok('G2 and keeps the WHOLE file, never the slice', rng.keptStatus === 200 && rng.keptLen === mp4.length, rng);

  /* G3: a version change. The old version's pictures sit in an older CoreForge
     cache, a foreign app's cache sits beside it, and one picture there has the
     wrong bytes. Nothing correct may be downloaded again. */
  const before = { pushup: srv.hits('/ex-pushup.jpg'), squat: srv.hits('/ex-squat.jpg'), plank: srv.hits('/ex-plank.jpg') };
  await pg.evaluate(async () => {
    const media = await caches.open('coreforge-media-1');
    const old = await caches.open('coreforge-v1');
    for (const f of ['./ex-pushup.jpg', './ex-plank.jpg']) { const r = await media.match(f); await old.put(f, new Response(await r.arrayBuffer(), { headers: { 'content-type': 'image/jpeg' } })); await media.delete(f); }
    await old.put('./ex-squat.jpg', new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }));
    await media.delete('./ex-squat.jpg');
    const foreign = await caches.open('otherapp-v1');
    await foreign.put('./ex-plank.jpg', new Response('not ours'));
  });
  const done2 = await topUp();
  const state2 = await pg.evaluate(async () => {
    const media = await caches.open('coreforge-media-1');
    const rev = async f => { const r = await media.match(f); return r ? r.headers.get('x-cf-rev') : null; };
    return { keys: await caches.keys(), pushup: await rev('./ex-pushup.jpg'), plank: await rev('./ex-plank.jpg'), squat: await rev('./ex-squat.jpg'),
      foreign: await (await (await caches.open('otherapp-v1')).match('./ex-plank.jpg')).text() };
  });
  const after = { pushup: srv.hits('/ex-pushup.jpg'), squat: srv.hits('/ex-squat.jpg'), plank: srv.hits('/ex-plank.jpg') };
  g.eq('G3 the top-up after a version change completes', done2.phase, 'complete');
  g.ok('G3 pictures from the old version move across with their hash', state2.pushup === revMap['ex-pushup.jpg'] && state2.plank === revMap['ex-plank.jpg'], state2);
  g.eq('G3 and are NOT downloaded again', [after.pushup - before.pushup, after.plank - before.plank], [0, 0]);
  g.ok('G3 a picture whose old bytes do not match is fetched fresh', state2.squat === revMap['ex-squat.jpg'] && after.squat - before.squat === 1, { state2, before, after });
  g.ok('G3 the old CoreForge cache is gone once drained', !state2.keys.includes('coreforge-v1'), state2.keys);
  g.ok('G3 a foreign app\'s cache is untouched', state2.keys.includes('otherapp-v1') && state2.foreign === 'not ours', state2);

  /* G4: a stored copy whose hash is no longer listed is replaced. */
  const before4 = srv.hits('/ex-lsit.jpg');
  await pg.evaluate(async () => {
    const media = await caches.open('coreforge-media-1');
    await media.put('./ex-lsit.jpg', new Response(new Uint8Array([9, 9]), { headers: { 'content-type': 'image/jpeg', 'x-cf-rev': 'stale0000000' } }));
  });
  await topUp();
  const lsit = await pg.evaluate(async () => { const r = await (await caches.open('coreforge-media-1')).match('./ex-lsit.jpg'); return r ? r.headers.get('x-cf-rev') : null; });
  g.ok('G4 a copy with a hash no longer listed is pruned and fetched again', lsit === revMap['ex-lsit.jpg'] && srv.hits('/ex-lsit.jpg') - before4 === 1, { lsit, hits: srv.hits('/ex-lsit.jpg') - before4 });

  /* G5: activation keeps an older cache that still holds pictures (for the
     drain) and deletes one that holds nothing worth keeping. The app page
     asks for a top-up on every controller change, and that top-up drains the
     cache this is trying to observe — the first run of this block failed on
     exactly that. So the app page closes, and the activation is driven from a
     page that runs none of the app's code. */
  await pg.close();
  const pg2 = await ctx.newPage();
  await pg2.goto(base + 'privacy.html', { waitUntil: 'domcontentloaded' });
  const act = await pg2.evaluate(async () => {
    const withMedia = await caches.open('coreforge-v2');
    await withMedia.put('./ex-plank.jpg', new Response('x'));
    await caches.open('coreforge-v3');
    const reg = await navigator.serviceWorker.register('./sw.js?probe=29');
    const w = reg.installing || reg.waiting || reg.active;
    if (w && w.state !== 'activated') await new Promise(r => { const h = () => { if (w.state === 'activated') r(); }; w.addEventListener('statechange', h); setTimeout(r, 15000); });
    await new Promise(r => setTimeout(r, 600));
    return (await caches.keys()).sort();
  });
  g.ok('G5 an older cache with pictures in it waits for the drain', act.includes('coreforge-v2'), act);
  g.ok('G5 an older cache with none is deleted at once', !act.includes('coreforge-v3'), act);
  g.ok('G5 the media cache survives the activation', act.includes('coreforge-media-1'), act);

  const failedSw = g.finish();
  await ctx.close();
  srv.close();
  return failedApp + failedSw;
}
