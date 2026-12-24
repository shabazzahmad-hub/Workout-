/* Suite 30 — v553: going back to Week 1 is not erasing the athlete.

   An athlete who wanted to start the program again tapped "Reset all data" and
   lost their profile, goals and photos. Two separate things now: a restart that
   keeps the athlete, and an erase that waits for a typed word and can be undone.

     A  restart, keeping the numbers: Today opens on Week 1 Day 1, nothing in the
        current program reads as done on ANY tab, and every kept field is
        byte-identical
     B  undo of a restart, with and without a workout done since
     C  restart and take the test again
     D  the erase: what it says, what a stray tap cannot do, the undo, the keys
     E  the copy's end: deleted for good, and swept when its time is up
     F  a phone with no room for the copy
     G  an older backup, imported and then restarted
     H  the two sheets and the note, at every text size (v555) */
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, suite, seedAthlete, waitForBoot, ROOT } from './lib/harness.mjs';

/* The athlete who reported it: 17 sessions done, a baseline, seven
   measurements, two photographs. */
const SEED = `(async () => {
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
  STATE.profile.name = 'Sam Restart'; STATE.profile.goalWaist = 84;
  STATE.runs = []; STATE.reassess = {}; STATE.swaps = {}; STATE.quickLog = {};
  delete STATE._restartUndo;
  STATE.logs = {};
  for (let p = 0; p < 17; p++) {
    const s = buildSession(p), items = [...s.main, s.finisher], ex = {};
    items.forEach(m => { ex[m.exId] = { sets: Array(m.sets).fill(true), done: true }; });
    STATE.logs[p] = { date: day(40 - p), completedAt: day(20 - p), ex, done: true, feel: 'right',
      setsDone: items.reduce((a, m) => a + m.sets, 0),
      items: items.map(m => ({ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: m.rest })) };
  }
  STATE.logs[4].note = 'left knee twinge';
  STATE.progressPtr = 17; STATE.weekFeel = { '0-1': ['right'], '0-2': ['easy'] };
  STATE.adapt = 1.06; STATE.exAdapt = { pushup: 1.1 };
  STATE.exProg = { pushup: { d: 1, why: 'Hit every set', at: day(5), key: 12, from: 1.05, to: 1.1 } };
  STATE.prs = { pushup: 20, plank: 90 };
  STATE.measurements = [70, 60, 50, 40, 30, 20, 10].map((n, i) => ({ date: day(n), waist: 96 - i, weight: 88 - i / 2 }));
  STATE.nutrition.days = { [day(1)]: { food: [{ name: 'Rice', kcal: 200, p: 4 }], water: 3, habits: {} } };
  STATE.nutrition.diet = 'vegetarian'; STATE.nutrition.allergens = ['peanut'];
  STATE.settings.theme = 'mint'; STATE.settings.repTempo = 4;
  STATE.photos = [{ id: 'pa', date: day(30), pose: 'front' }, { id: 'pb', date: day(3), pose: 'side' }];
  await idbPut('ph_pa', 'data:image/jpeg;base64,AAAA'); await idbPut('ph_pb', 'data:image/jpeg;base64,BBBB');
  normalizeState(); save(); render();
})()`;
const KEPT = ['profile', 'nutrition', 'settings', 'measurements', 'photos', 'prs', 'scoreHistory', 'achievements', 'restDays', 'liftLog', 'quickLog'];
const snap = (page, keys) => page.evaluate(ks => Object.fromEntries(ks.map(k => [k, JSON.stringify(STATE[k])])), keys);
const wait = ms => new Promise(r => setTimeout(r, ms));
const blobs = page => page.evaluate(() => idbKeys().then(k => k.map(String).filter(x => x.startsWith('ph_')).sort()));

/* Every surface that can say "done", read off the glass. */
const marks = page => page.evaluate(() => {
  const o = {};
  go('today'); setTodayTab('workout');
  const T = document.querySelector('#v-today');
  o.today = T.innerText.replace(/\s+/g, ' ');
  o.todayDone = todayDone() || todayClosed();
  o.doneSets = (/(\d+)\/\d+ sets/.exec(o.today) || [])[1];
  go('program');
  const P = document.querySelector('#v-program');
  o.cells = P.querySelectorAll('.calday').length;
  o.cellsDone = P.querySelectorAll('.calday.done').length;
  o.ticks = [...P.querySelectorAll('.calday .ico')].filter(x => x.textContent.includes('✓')).length;
  o.current = [...P.querySelectorAll('.calday')].findIndex(x => x.classList.contains('cur'));
  o.progress = (/(\d+)\/378 sessions/.exec(P.innerText) || [])[1];
  o.bar = P.querySelector('.pbar i').style.width;
  go('progress'); setProgressTab('summary');
  const G = document.querySelector('#v-progress');
  o.week = (/(\d+)\s*\/54/.exec(G.innerText) || [])[1];
  o.hmSolid = G.querySelectorAll('.hm.on:not(.prev)').length;
  o.hmEarlier = G.querySelectorAll('.hm.on.prev').length;
  o.legend = /dashed = earlier run/.test(G.innerText);
  o.lifetime = sessionsDoneCount();
  setProgressTab('strength');
  o.openRows = G.querySelectorAll('[onclick^="openSessionDetail"]').length;
  const d = G.querySelector('[data-earlier-run]');
  o.earlier = d ? d.querySelector('summary').innerText.replace(/\s+/g, ' ').trim() : '';
  o.earlierRows = d ? d.querySelectorAll('.kv').length : 0;
  o.earlierNote = !!d && d.textContent.includes('left knee twinge');
  setProgressTab('summary'); go('today');
  return o;
});

export default async function run() {
  const t = suite('v553 restart without erasing');
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await page.evaluate(() => { window.confirm = m => { (window.__asked = window.__asked || []).push(m); return true; }; });
  await seedAthlete(page);
  await page.evaluate(SEED);

  /* ===================== A. restart, keeping the numbers ===================== */
  const before = await marks(page), kept0 = await snap(page, KEPT);
  const full0 = await snap(page, ['logs', 'baseline', 'reassess', 'progressPtr', 'weekFeel', 'swaps', 'adapt', 'exAdapt', 'exProg', 'runs']);
  t.ok('guard: before the restart 17 days are ticked', before.cellsDone === 17 && before.ticks === 17 && before.progress === '17', before);
  t.ok('guard: and the calendar shows trained days', before.hmSolid === 17 && before.hmEarlier === 0, before);

  const ui = await page.evaluate(() => {
    const o = {};
    go('guide');
    const card = document.querySelector('#v-guide [data-restart-card]');
    o.card = card.innerText.replace(/\s+/g, ' ');
    const btn = [...card.querySelectorAll('button')].find(b => /Restart workouts from Day 1/.test(b.textContent));
    o.labelled = !!btn;
    const er = [...document.querySelectorAll('#v-guide button')].find(b => /openErase/.test(b.getAttribute('onclick') || ''));
    o.eraseCalls = er && er.getAttribute('onclick');
    o.sameCard = !!er && card.contains(er);
    o.apart = Math.abs(er.getBoundingClientRect().top - btn.getBoundingClientRect().top);
    btn.click();
    o.sheet = document.querySelector('#sheet').innerText.replace(/\s+/g, ' ');
    o.untouched = STATE.progressPtr;
    return o;
  });
  t.ok('Settings has a button named "Restart workouts from Day 1"', ui.labelled, ui);
  t.ok('the card says where the athlete is and what is kept', /Week 3, Day 4/.test(ui.card) && /profile, goals, food, photos and measurements are kept/.test(ui.card), ui.card);
  t.ok('the erase is in another card, a long way down', ui.sameCard === false && ui.apart > 800, ui);
  t.eq('opening the restart changes nothing', ui.untouched, 17);
  t.ok('the sheet says what starts over and what stays', /Starts over.*Week 1, Day 1.*unticked.*Stays as it is.*profile and goals.*7 body measurements and 2 progress photos.*17 past workouts/i.test(ui.sheet), ui.sheet);

  await page.click('#sheet [data-restart="keep"]');
  await wait(500);
  const landed = await page.evaluate(() => ({ tab: TAB, open: document.querySelector('#scrim').classList.contains('open'),
    text: document.querySelector('#v-today').innerText.replace(/\s+/g, ' ') }));
  t.ok('the athlete lands on Today with the sheet closed', landed.tab === 'today' && !landed.open, landed.tab);
  t.ok('Today says Week 1 and session 1 of 378', /SESSION 1 \/ 378/i.test(landed.text) && /Week 1 ·/i.test(landed.text), landed.text.slice(0, 300));
  t.ok('and says so in a sentence, with an undo beside it', /You are back at Week 1, Day 1\./.test(landed.text) && /Undo the restart/.test(landed.text), landed.text.slice(0, 300));

  const after = await marks(page);
  t.ok('Today shows nothing done', after.todayDone === false && after.doneSets === '0' && !/Session done|Workout complete/.test(after.today), after);
  t.ok('guard: the program grid really drew six weeks', after.cells === 42, after);
  t.ok('no day of the program is ticked', after.cellsDone === 0 && after.ticks === 0, after);
  t.eq('the first day is the current one', after.current, 0);
  t.ok('the program bar is back to zero', after.progress === '0' && after.bar === '0%', after);
  t.eq('Progress says week 1', after.week, '1');
  t.eq('no workout is listed as done in this run', after.openRows, 0);
  t.ok('the calendar keeps the trained days, drawn as an earlier run', after.hmSolid === 0 && after.hmEarlier === 17 && after.legend, after);
  t.ok('the 17 workouts are in the history as an earlier run', /^Earlier run · 17 workouts · ended \d{4}-\d\d-\d\d$/.test(after.earlier) && after.earlierRows === 17 && after.earlierNote, after);
  t.eq('and still count for a lifetime', after.lifetime, 17);

  const kept1 = await snap(page, KEPT);
  KEPT.forEach(k => t.eq('a restart leaves ' + k + ' exactly as it was', kept1[k], kept0[k]));
  t.eq('and every photograph', await blobs(page), ['ph_pa', 'ph_pb']);
  const eng = await page.evaluate(() => ({ adapt: STATE.adapt, ex: STATE.exAdapt.pushup, key: STATE.exProg.pushup.key,
    maxes: JSON.stringify(STATE.baseline.maxes), date: STATE.baseline.date, points: assessSeries().length, errs: validateData().length }));
  t.ok('the numbers and the tuning are carried', eng.adapt === 1.06 && eng.ex === 1.1 && eng.maxes === JSON.stringify(JSON.parse(full0.baseline).maxes), eng);
  t.ok('a pointer into the old run is not', eng.key === undefined, eng);
  t.eq('one test is one point on the strength chart, not two', eng.points, 1);
  t.eq('the validator is clean', eng.errs, 0);

  /* It has to survive a relaunch, which is where a flag would be lost. */
  await page.reload({ waitUntil: 'networkidle' }); await waitForBoot(page);
  await page.evaluate(() => { window.confirm = m => { (window.__asked = window.__asked || []).push(m); return true; }; });
  const re = await marks(page);
  t.ok('after a relaunch it is still Week 1, Day 1, nothing done', re.cellsDone === 0 && re.progress === '0' && /You are back at Week 1/.test(re.today), re);
  t.ok('and no repair was reported', await page.evaluate(() => !STATE._dataRepaired));

  /* A backup made now carries the earlier run, not this phone's undo offer. */
  const bk = await page.evaluate(async () => { const b = JSON.parse((await buildBackup()).json); return { undo: '_restartUndo' in b, runs: b.runs.length, logs: Object.keys(b.runs[0].logs).length }; });
  t.ok('a backup carries the earlier run and not the undo offer', !bk.undo && bk.runs === 1 && bk.logs === 17, bk);

  /* ===================== B. undo of a restart ===================== */
  await page.evaluate(() => { go('guide'); document.querySelector('#v-guide [data-undo-restart]').click(); });
  await wait(200);
  const full1 = await snap(page, Object.keys(full0)), und = await marks(page);
  Object.keys(full0).forEach(k => t.eq('undo puts back ' + k, full1[k], full0[k]));
  t.ok('and every tick with it', und.cellsDone === 17 && und.progress === '17' && !/You are back at Week 1/.test(und.today), und);
  t.ok('the offer is gone once used', await page.evaluate(() => { go('guide'); return !document.querySelector('[data-undo-restart]') && !restartUndo(); }));

  const since = await page.evaluate(async () => {
    doRestart(true);
    const s = buildSession(0); [...s.main, s.finisher].forEach(m => toggleEx(m.exId));
    commitSession('right'); await new Promise(r => setTimeout(r, 200)); try { closeSheet(); } catch (e) {}
    await new Promise(r => setTimeout(r, 400));
    const o = { ptr: STATE.progressPtr, note: restartNoteHTML() };
    window.__asked = []; undoRestart();
    o.asked = window.__asked[0]; o.back = STATE.progressPtr; o.runs = STATE.runs.map(r => r.sessions);
    o.life = sessionsDoneCount(); o.points = assessSeries().length;
    STATE.runs = []; save();
    return o;
  });
  t.ok('guard: a workout really was done after the restart', since.ptr === 1, since);
  t.eq('the note goes with the first workout', since.note, '');
  t.ok('the undo says what happens to it', /Week 3, Day 4/.test(since.asked) && /1 workout you have done since the restart stays in your history/.test(since.asked), since);
  t.ok('and keeps it as an earlier run', since.back === 17 && JSON.stringify(since.runs) === '[1]' && since.life === 18 && since.points === 1, since);

  const junk = await page.evaluate(() => {
    const o = {}, tryIt = v => { STATE._restartUndo = v; normalizeState(); return STATE._restartUndo === undefined; };
    o.str = tryIt('x'); o.arr = tryIt([]); o.noprev = tryIt({ at: 1, rid: 'a' }); o.ptr = tryIt({ at: 1, rid: 'a', prev: { progressPtr: 1.5 } });
    STATE.runs = [{ endedAt: todayISO(), sessions: 0, logs: {}, rid: 'zz' }];
    STATE._restartUndo = { at: Date.now() - 31 * 86400000, rid: 'zz', prev: { progressPtr: 3 } }; o.old = restartUndo();
    STATE._restartUndo.at = Date.now() - 29 * 86400000; o.live = !!restartUndo();
    delete STATE._restartUndo; STATE.runs = []; save(); return o;
  });
  t.ok('a malformed undo record is dropped at boot', junk.str && junk.arr && junk.noprev && junk.ptr, junk);
  t.ok('the offer ends after 30 days, and not before', junk.old === null && junk.live === true, junk);

  /* ===================== C. restart and take the test again ===================== */
  await page.evaluate(SEED);
  const rt = await page.evaluate(() => {
    openRestart(); document.querySelector('#sheet [data-restart="retest"]').click();
    return { base: STATE.baseline, adapt: STATE.adapt, ex: Object.keys(STATE.exAdapt).length, ptr: STATE.progressPtr,
      text: document.querySelector('#v-today').innerText.replace(/\s+/g, ' '), name: STATE.profile.name, archived: STATE.runs[0].sessions };
  });
  await wait(400);
  t.ok('taking the test again clears the numbers and opens the baseline', rt.base === null && rt.adapt === 1 && rt.ex === 0 && rt.ptr === 0 && /Baseline Test/i.test(rt.text), rt);
  t.ok('with the athlete kept, and the same undo', rt.name === 'Sam Restart' && rt.archived === 17 && /Undo the restart/.test(rt.text), rt);

  /* A later re-test lies over the baseline test by test. */
  const cb = await page.evaluate(() => {
    STATE.baseline = { date: '2026-01-01', estimated: true, level: 'Beginner', maxes: { plank: 30, push: 5, pull: 2 }, subs: { push: 'x' } };
    STATE.reassess = { 1: { date: '2026-02-01', level: 'Advanced', maxes: { plank: 90, push: 25 }, subs: { plank: 'y' } },
      2: { date: '2026-03-01', deferred: true, level: 'Beginner', maxes: { plank: 1 } } };
    return carriedBaseline();
  });
  t.ok('the newest real test wins, test by test', cb.maxes.plank === 90 && cb.maxes.push === 25 && cb.maxes.pull === 2 && cb.date === '2026-02-01' && cb.level === 'Advanced', cb);
  t.ok('each with the movement it was measured on', cb.subs.plank === 'y' && cb.subs.push === undefined, cb);
  t.ok('and a real test is not marked as an estimate or a deferral', cb.estimated === undefined && cb.deferred === undefined && cb.carried === true, cb);

  /* ===================== D. the erase ===================== */
  await page.evaluate(SEED);
  await page.evaluate(() => { STATE.settings.foodAiKey = 'GEM-SECRET'; save(); });
  const all0 = await page.evaluate(() => JSON.stringify(STATE));
  const er = await page.evaluate(() => {
    const o = {};
    go('guide'); [...document.querySelectorAll('#v-guide button')].find(b => /openErase/.test(b.getAttribute('onclick') || '')).click();
    const S = document.querySelector('#sheet'), go1 = S.querySelector('#eraseGo'), w = S.querySelector('#eraseWord');
    o.text = S.innerText.replace(/\s+/g, ' ');
    o.backup = !!S.querySelector('[onclick="shareBackup()"]') && !!S.querySelector('[onclick="exportData()"]');
    o.restart = !!S.querySelector('[onclick="openRestart()"]');
    o.disabled0 = go1.disabled;
    go1.disabled = false; go1.click();                       // the button being live is not the confirmation
    o.forced = STATE.onboarded;
    w.value = 'era'; w.dispatchEvent(new Event('input')); o.disabledPart = go1.disabled;
    w.value = ' erase '; w.dispatchEvent(new Event('input')); o.enabled = !go1.disabled;
    o.still = STATE.onboarded && STATE.progressPtr === 17;
    return o;
  });
  t.ok('the erase names what goes', /This erases.*profile and goals \(Sam Restart\).*17 workouts.*food log.*7 body measurements and 2 progress photos/i.test(er.text), er.text);
  t.ok('says the keys stay, and how long the way back lasts', /API key stays on this phone/.test(er.text) && /30 days/.test(er.text) && !/cannot be undone/i.test(er.text), er.text);
  t.ok('offers a backup, and the restart, first', er.backup && er.restart, er);
  t.ok('a stray tap cannot erase', er.disabled0 && er.forced === true && er.disabledPart, er);
  t.ok('typing the word arms it, and still erases nothing', er.enabled && er.still, er);

  await page.click('#eraseGo'); await wait(600);
  const gone = await page.evaluate(() => ({ on: STATE.onboarded, name: STATE.profile.name, logs: Object.keys(STATE.logs).length, runs: STATE.runs.length,
    ms: STATE.measurements.length, ph: STATE.photos.length, gem: STATE.settings.foodAiKey,
    text: document.querySelector('#v-today').innerText.replace(/\s+/g, ' '), raw: localStorage.getItem(ERASED_KEY) || '',
    wizard: !!document.querySelector('#v-today .ob-step'), sheet: document.querySelector('#scrim').classList.contains('open') }));
  t.ok('everything is erased', !gone.on && gone.name === '' && !gone.logs && !gone.runs && !gone.ms && !gone.ph && gone.wizard && !gone.sheet, gone.text.slice(0, 200));
  t.ok('the keys stay, and the copy does not hold them', gone.gem === 'GEM-SECRET' && gone.raw.length > 1000 && !/GEM-SECRET/.test(gone.raw), gone.raw.length);
  t.ok('the welcome screen offers the way back, with its last day', /You erased everything on/.test(gone.text) && /undo that until/.test(gone.text) && /Bring everything back/.test(gone.text) && /Delete the copy for good/.test(gone.text), gone.text.slice(0, 500));
  t.eq('the photographs wait for the undo', await blobs(page), ['ph_pa', 'ph_pb']);

  await page.reload({ waitUntil: 'networkidle' }); await waitForBoot(page);
  await page.evaluate(() => { window.confirm = m => { (window.__asked = window.__asked || []).push(m); return true; }; window.__asked = []; });
  /* Erasing the empty app again must not replace the copy that matters. */
  await page.evaluate(() => hardReset());
  await page.evaluate(() => { document.querySelector('#v-today [data-erase-undo] button').click(); });
  await wait(500);
  const back = await page.evaluate(() => ({ s: JSON.stringify(STATE), asked: window.__asked.length, copy: localStorage.getItem(ERASED_KEY), text: document.querySelector('#v-today').innerText.slice(0, 200) }));
  const A = JSON.parse(all0), B = JSON.parse(back.s), skip = ['_rev', '_base', '_saved', '_savedAt', '_opens', '_dataRepaired'];
  /* Key ORDER is not a difference: the keys are put back last, by design. */
  const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x);
  t.eq('undo brings back every field', Object.keys({ ...A, ...B }).filter(k => !skip.includes(k) && canon(A[k]) !== canon(B[k]))
    .map(k => k + ': ' + canon(A[k]).slice(0, 700) + ' -> ' + canon(B[k]).slice(0, 700)), []);
  t.ok('no repair is claimed', !B._dataRepaired);
  t.eq('and every photograph', await blobs(page), ['ph_pa', 'ph_pb']);
  t.ok('without asking an app that has nothing to lose, and leaves no copy', back.asked === 0 && back.copy === null && /TODAY/i.test(back.text), back.text);

  /* An app that has been used since says what the undo replaces. */
  await page.evaluate(() => hardReset()); await wait(200);
  await seedAthlete(page);
  const used = await page.evaluate(() => {
    const o = {}, c = window.confirm; let msg = '';
    window.confirm = m => { msg = m; return false; };
    go('guide'); const n = document.querySelector('#v-guide [data-erase-undo]'); o.offered = !!n;
    undoErase(); o.msg = msg; o.kept = STATE.profile.name; window.confirm = c; return o;
  });
  t.ok('Settings offers it too', used.offered, used);
  t.ok('it says what is replaced, and a no changes nothing', /replaces what is in the app now/.test(used.msg) && used.kept === 'Test Athlete', used);

  /* ===================== E. the end of the copy ===================== */
  await page.evaluate(async () => { STATE.photos = [{ id: 'pa', date: todayISO(), pose: 'front' }]; save(); deleteEraseCopyForGood(); });
  await wait(300);
  t.eq('deleting for good keeps a photo the app still shows, and no other', await blobs(page), ['ph_pa']);
  t.ok('and the offer is gone from the screen', await page.evaluate(() => localStorage.getItem(ERASED_KEY) === null && !document.querySelector('[data-erase-undo]')));

  await page.evaluate(() => { hardReset(); const r = localStorage.getItem(ERASED_KEY);
    localStorage.setItem(ERASED_KEY, r.replace(/^\{"at":\d+/, '{"at":' + (Date.now() - 31 * 86400000))); });
  t.ok('past its last day it is no longer offered', await page.evaluate(() => !hasEraseCopy() && eraseUndoNoteHTML() === ''));
  await wait(300);
  await page.reload({ waitUntil: 'networkidle' }); await waitForBoot(page); await wait(300);
  t.ok('and the next launch deletes it, photographs included', await page.evaluate(() => localStorage.getItem(ERASED_KEY) === null) && (await blobs(page)).length === 0);

  /* ===================== F. no room for the copy ===================== */
  await page.evaluate(() => { window.confirm = () => true; });
  await seedAthlete(page); await page.evaluate(SEED);
  const full = await page.evaluate(async () => {
    const o = {}, real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === ERASED_KEY) throw new Error('QuotaExceededError'); return real.call(this, k, v); };
    localStorage.setItem(PREIMPORT_KEY, '{"photos":[]}');
    try {
      openErase(); const q = s => document.querySelector('#sheet ' + s);
      const type = v => { q('#eraseWord').value = v; q('#eraseWord').dispatchEvent(new Event('input')); };
      type('ERASE'); q('#eraseGo').click();
      o.safe = STATE.onboarded && STATE.progressPtr === 17; o.pre = localStorage.getItem(PREIMPORT_KEY);
      o.text = q('#eraseNote').innerText; o.btn = q('#eraseGo').textContent; o.rearmed = q('#eraseGo').disabled && q('#eraseWord').value === '';
      type('ERASE'); q('#eraseGo').click(); o.gone = STATE.onboarded === false;
    } finally { Storage.prototype.setItem = real; }
    await new Promise(r => setTimeout(r, 400));
    o.note = eraseUndoNoteHTML(); return o;
  });
  t.ok('with no room for a copy nothing is erased', full.safe && full.pre === '{"photos":[]}', full);
  t.ok('and the screen says there is no way back, and asks again', /Nothing has been erased yet/.test(full.text) && /no way back/.test(full.text) && /no undo/.test(full.btn) && full.rearmed, full);
  t.ok('a second typed word goes ahead, and promises no undo', full.gone && full.note === '' && (await blobs(page)).length === 0, full);

  /* ===================== G. an older backup, then the restart ===================== */
  const old = fs.readFileSync(path.join(ROOT, 'tests/fixtures/v396-backup.json'), 'utf8');
  const g = await page.evaluate(async txt => {
    const o = {}, src = JSON.parse(txt);
    importData({ target: { files: [new File([txt], 'coreforge-backup.json')], value: '' } });
    await new Promise(r => setTimeout(r, 900));
    o.ptr = STATE.progressPtr; o.want = src.progressPtr; o.on = STATE.onboarded; o.name = STATE.profile.name === src.profile.name;
    const k = ['profile', 'nutrition', 'measurements', 'settings', 'prs'], a = k.map(x => JSON.stringify(STATE[x]));
    const done = Object.values(STATE.logs).filter(l => l && l.done).length;
    doRestart(true);
    o.same = k.every((x, i) => JSON.stringify(STATE[x]) === a[i]);
    o.after = STATE.progressPtr; o.arch = STATE.runs.reduce((n, r) => n + r.sessions, 0) === done && done > 0;
    go('program'); o.ticks = document.querySelectorAll('#v-program .calday.done').length; o.cells = document.querySelectorAll('#v-program .calday').length;
    go('today'); o.text = document.querySelector('#v-today').innerText.replace(/\s+/g, ' ').slice(0, 900); o.errs = validateData().length;
    return o;
  }, old);
  await wait(300);
  t.ok('guard: the old backup really was restored', g.on && g.name && g.ptr === g.want && g.ptr > 0, g);
  t.ok('restarting it goes to Week 1, Day 1 with nothing ticked', g.after === 0 && g.cells === 42 && g.ticks === 0 && /SESSION 1 \/ 378/i.test(g.text), g);
  t.ok('and keeps what the backup brought', g.same && g.arch && g.errs === 0, g);

  /* ===================== H. at every text size ===================== */
  /* #sheet is zoomed by the text size and so was its 92vh limit: at Larger a
     tall sheet stood 1.3 x 92% of the screen high, and its title was above the
     glass where nothing can scroll it back. */
  await page.evaluate(() => { try { closeSheet(); } catch (e) {} });
  await seedAthlete(page); await page.evaluate(SEED);
  const fit = await page.evaluate(async () => {
    const o = [], nap = n => new Promise(r => setTimeout(r, n));
    for (const v of [1, 1.15, 1.3]) {
      STATE.settings.textScale = v; applyTextScale();
      for (const [n, f] of [['restart', openRestart], ['erase', openErase]]) {
        f(); await nap(450);
        const S = document.querySelector('#sheet'), r = S.getBoundingClientRect();
        S.scrollTop = 0; const top = S.querySelector('h3').getBoundingClientRect().top;
        S.scrollTop = S.scrollHeight; const B = [...S.querySelectorAll('button')].pop().getBoundingClientRect();
        o.push({ v, n, sheet: Math.round(r.top), title: Math.round(top), share: r.height / innerHeight, tall: S.scrollHeight > S.clientHeight,
          last: B.bottom <= innerHeight && B.top > 0, side: S.scrollWidth - S.clientWidth });
        closeSheet(); await nap(350);
      }
    }
    STATE.settings.textScale = 1; applyTextScale();
    doRestart(true); await nap(300);
    const N = document.querySelector('[data-restart-note]'), b = N.querySelector('button').getBoundingClientRect(), n = N.getBoundingClientRect();
    return { o, wide: b.width / n.width };
  });
  t.ok('guard: at Larger both sheets are taller than the screen allows', fit.o.length === 6 && fit.o.filter(x => x.v === 1.3).every(x => x.tall), fit.o);
  t.eq('no text size pushes the top of a sheet off the screen', fit.o.filter(x => x.sheet < 0 || x.title < 0 || x.share > .93), []);
  t.eq('and the last button can be scrolled to, with nothing off the side', fit.o.filter(x => !x.last || x.side > 1), []);
  t.ok('the undo in the note has a line of its own', fit.wide > .8, fit.wide);

  /* ===================== I. every screen opens at its top (v567) ============ */
  /* All sheets share one scrolling box, and a hidden box keeps its place, so a
     how-to closed at its Close button left the next one open there too, with
     its photo out of view. The first check puts the old behaviour back by hand:
     if a browser ever stops keeping the place, the rest would pass on nothing. */
  const top = await page.evaluate(async () => {
    const o = {}, nap = n => new Promise(r => setTimeout(r, n));
    const S = document.querySelector('#sheet'), C = document.querySelector('#scrim');
    const end = () => { S.scrollTop = S.scrollHeight; return Math.round(S.scrollTop); };
    const photo = () => { const i = S.querySelector('img.exphoto'); return i ? i.getAttribute('src') : null; };
    openExerciseInfo('plank'); await nap(300);
    o.long = end(); C.classList.remove('open'); await nap(60); C.classList.add('open'); await nap(60); o.kept = Math.round(S.scrollTop);
    end(); closeSheet(); await nap(600);
    openExerciseInfo('longplank'); await nap(300); o.next = S.scrollTop; o.photo = photo();
    // closed and reopened before the old markup is cleared
    end(); closeSheet(); await nap(120);
    openExerciseInfo('plank'); await nap(300); o.quick = S.scrollTop; o.photo2 = photo();
    // the same how-to twice over: closed is closed, so it starts again at the top
    end(); closeSheet(); await nap(600);
    openExerciseInfo('plank'); await nap(300); o.again = S.scrollTop;
    // another screen from inside an open one
    end(); openExerciseInfo('longplank'); await nap(120); o.inside = S.scrollTop;
    // a repaint of the screen already open keeps its place
    S.scrollTop = 90; const at = Math.round(S.scrollTop); openExerciseInfo('longplank'); await nap(120);
    o.repaint = [at, Math.round(S.scrollTop)];
    closeSheet(); await nap(600);
    // and it is every sheet, not only the how-to
    openExerciseInfo('plank'); await nap(300); end(); closeSheet(); await nap(600);
    openErase(); await nap(300); o.other = S.scrollTop; closeSheet(); await nap(600);
    return o;
  });
  t.ok('guard: a how-to is taller than its sheet, and a hidden sheet keeps its place', top.long > 100 && top.kept === top.long, top);
  t.eq('the next how-to opens at its top', [top.next, top.photo], [0, 'ex-longplank.jpg']);
  t.eq('also when it is opened straight after the last one closed', [top.quick, top.photo2], [0, 'ex-plank.jpg']);
  t.eq('and the same one opened again', top.again, 0);
  t.eq('a different screen opened from inside one starts at its top', top.inside, 0);
  t.ok('while a repaint of the same screen keeps its place', top.repaint[0] > 50 && top.repaint[0] === top.repaint[1], top);
  t.eq('any other sheet opens at its top too', top.other, 0);

  /* ---- the round's housekeeping ---- */
  {
    const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const ver = (/const APP_VERSION='(\d+)'/.exec(SRC) || [])[1];
    t.ok('the round ships as v553 or later', +ver >= 553, ver);
    /* The privacy page said a reset deletes everything while a copy stayed (v558). */
    const pol = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
    const li = (/<li><b>Delete everything<\/b>([\s\S]*?)<\/li>/.exec(pol) || [])[1] || '';
    t.eq('the privacy page gives the days the undo copy really stays', (/undo copy[^.]*photos included[^.]*stays on this device for (\d+) days/.exec(li) || [])[1],
      (/const UNDO_DAYS=(\d+)/.exec(SRC) || [])[1]);
    t.ok('and names the button that removes it sooner', /Delete the copy for good/.test(li) && />Delete the copy for good<\/button>/.test(SRC), li);
    t.eq('nothing on screen calls the erase directly', (SRC.match(/onclick="hardReset\(/g) || []).length, 0);
  }

  srv.close();
  const failed = t.finish(errors);
  await browser.close();
  return failed;
}
