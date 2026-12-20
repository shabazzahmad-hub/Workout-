/* Suite 27 — the v547 audit round.

   A five-lens review (UX and accessibility, correctness, performance, mobile
   platform, product) found the defects and gaps below. Every change in the
   round has a check here, and each check is shaped the way the rest of this
   suite is: it asserts on what the app DOES — the number, the markup, the
   stored value — through the functions the app itself calls, with a guard
   wherever an empty result could pass on nothing.

   Grouped as the round was:
     improvements — streaks, records, backup, import, lift log, Reference,
                    the player as a dialog, labels, charts, reduced motion,
                    keyboards, the install offer, the undo date, the ring's
                    poster, felt cues at the end of rest
     enhancements — repeat a meal, lift board, session notes, best streak,
                    your record on a move, keys and remotes, readiness trend,
                    finish at actual pace, the week on paper, share the
                    grocery list, media session, text size, storage readout */
import fs from 'node:fs';
import path from 'node:path';
import { serve, launch, suite, seedAthlete, ROOT } from './lib/harness.mjs';

export default async function run() {
  const t = suite('v547 audit round');
  const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const MAN = fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8');
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await seedAthlete(page);

  /* ===================== IMPROVEMENTS ===================== */

  /* ---- 1. the Fuel streak goes stale like every other streak ---- */
  const ns = await page.evaluate(() => {
    const o = {};
    const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
    const H = () => { const h = {}; HABITS.forEach(x => { h[x.k] = true; }); return h; };
    const keep = JSON.stringify(STATE.nutrition.days || {});
    STATE.nutrition.days = {};
    for (let i = 30; i < 50; i++) STATE.nutrition.days[iso(i)] = { water: 0, habits: H() };
    STATE.nutrition.days[todayISO()] = { water: 0, habits: {} };
    o.stale = nutritionStreak();
    STATE.nutrition.days = {};
    for (let i = 1; i <= 5; i++) STATE.nutrition.days[iso(i)] = { water: 0, habits: H() };
    STATE.nutrition.days[todayISO()] = { water: 0, habits: {} };
    o.fresh = nutritionStreak();
    STATE.nutrition.days[todayISO()] = { water: 0, habits: H() };
    o.withToday = nutritionStreak();
    STATE.nutrition.days = {};
    for (let i = 2; i <= 6; i++) STATE.nutrition.days[iso(i)] = { water: 0, habits: H() };
    o.oneDayMissed = nutritionStreak();
    o.grace = nutStreakGrace();
    STATE.nutrition.days = JSON.parse(keep);
    return o;
  });
  t.eq('a Fuel run that ended a month ago is not a live streak', ns.stale, 0, ns);
  t.eq('FLOOR: a run ending yesterday still counts while today is unfinished', ns.fresh, 5, ns);
  t.eq('and a finished today adds to it', ns.withToday, 6, ns);
  t.eq('one missed day since the run spends the grace, not the streak',
    ns.oneDayMissed, ns.grace >= 1 ? 5 : 0, ns);

  /* ---- 2. the training streak's "still current" test uses the schedule ---- */
  const ts = await page.evaluate(() => {
    const o = {};
    const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
    const keepDays = STATE.profile.days.slice(), keepLogs = STATE.logs, keepQ = STATE.quickLog, keepRuns = STATE.runs;
    STATE.runs = []; STATE.quickLog = {};
    STATE.logs = { 0: { done: true, completedAt: iso(11), ex: {} }, 1: { done: true, completedAt: iso(7), ex: {} }, 2: { done: true, completedAt: iso(4), ex: {} } };
    STATE.profile.days = [1, 4];
    o.tolMonThu = streakGapTol();
    o.monThu = computeStreak();
    STATE.profile.days = [1, 2, 4, 5, 6];
    o.tolFive = streakGapTol();
    o.five = computeStreak();
    /* best streak: six in a row three weeks ago, three in a row now */
    STATE.logs = {};
    let k = 0;
    for (let i = 25; i >= 20; i--) STATE.logs[k++] = { done: true, completedAt: iso(i), ex: {} };
    for (let i = 2; i >= 0; i--) STATE.logs[k++] = { done: true, completedAt: iso(i), ex: {} };
    o.cur = computeStreak();
    o.best = bestStreak();
    o.bestHTML = bestStreakHTML();
    STATE.logs = {}; o.bestEmpty = bestStreak();
    STATE.profile.days = keepDays; STATE.logs = keepLogs; STATE.quickLog = keepQ; STATE.runs = keepRuns;
    return o;
  });
  t.eq('guard: a Mon/Thu schedule really implies a four-day gap', ts.tolMonThu, 4, ts);
  t.eq('a Mon/Thu athlete four days after training still has a streak', ts.monThu, 3, ts);
  t.eq('FLOOR: a five-day athlete four days out has none, as before', ts.five, 0, ts);
  t.eq('best streak finds the longest run in the history', ts.best, 6, ts);
  t.eq('and the current run is still read separately', ts.cur, 3, ts);
  t.ok('the summary line carries the record', /data-best-streak="6"/.test(ts.bestHTML), ts.bestHTML);
  t.eq('no history, no record', ts.bestEmpty, 0, ts);

  /* ---- 3. a personal record is what was done, and an untick takes it back ---- */
  const pr = await page.evaluate(() => {
    const o = {};
    const keepLogs = JSON.stringify(STATE.logs), keepPrs = JSON.stringify(STATE.prs), keepPtr = STATE.progressPtr;
    STATE.progressPtr = 0; STATE.logs = {}; STATE.prs = {};
    const sess = buildSession(0); const m = sess.main[0], m2 = sess.main[1] || sess.main[0];
    o.target = m.target; o.sets = m.sets;
    for (let i = 0; i < m.sets; i++) markSetFromTimer(m.exId, { deferPR: true });
    o.deferredNoRecord = STATE.prs[m.exId] === undefined;
    o.done = !!(ensureLog().ex[m.exId] || {}).done;
    const st = ensureLog().ex[m.exId]; st.actual = Math.max(1, m.target - 3);
    recordPRFromActual(m.exId, m);
    o.actual = st.actual; o.recorded = STATE.prs[m.exId];
    /* the plain timer path still records, falling back to the target */
    STATE.logs = {}; STATE.prs = {};
    for (let i = 0; i < m.sets; i++) markSetFromTimer(m.exId);
    o.timerRecord = STATE.prs[m.exId];
    /* tick then untick */
    STATE.logs = {}; STATE.prs = {};
    toggleEx(m2.exId); o.ticked = STATE.prs[m2.exId];
    toggleEx(m2.exId); o.unticked = STATE.prs[m2.exId];
    toggleEx(m2.exId); STATE.prs[m2.exId] = 999; toggleEx(m2.exId);
    o.movedOnKept = STATE.prs[m2.exId];
    STATE.logs = JSON.parse(keepLogs); STATE.prs = JSON.parse(keepPrs); STATE.progressPtr = keepPtr; save(); render();
    return o;
  });
  t.ok('guard: the sets really completed the movement', pr.done, pr);
  t.ok('the player path records nothing until it has the count', pr.deferredNoRecord, pr);
  t.eq('and then records the count, not the prescription', pr.recorded, pr.actual, pr);
  t.ok('guard: the count really differed from the prescription', pr.actual !== pr.target, pr);
  t.eq('the plain timer path still records, from the target when nothing was counted', pr.timerRecord, pr.target, pr);
  t.ok('guard: ticking a movement records it', typeof pr.ticked === 'number' && pr.ticked > 0, pr);
  t.eq('unticking takes back the record the tick added', pr.unticked, undefined, pr);
  t.eq('but never a record that moved on since', pr.movedOnKept, 999, pr);
  t.ok('the player defers the record to after its count (source)',
    SRC.includes("markSetFromTimer(m.exId,{deferPR:true})") && SRC.includes('recordPRFromActual(m.exId,m)'));

  /* ---- 4. a failed backup does not silence the reminder ---- */
  const ex = await page.evaluate(async () => {
    const o = {};
    const prev = localISO(new Date(Date.now() - 40 * 86400000));
    STATE._lastExport = prev;
    const orig = window.buildBackup;
    window.buildBackup = () => Promise.reject(new Error('forced backup failure'));
    try { await exportData(); o.threw = false; } catch (e) { o.threw = String(e); }
    window.buildBackup = orig;
    o.kept = STATE._lastExport === prev;
    o.toast = (document.getElementById('toast') || {}).textContent || '';
    return o;
  });
  t.ok('exportData() does not throw when the backup cannot be made', ex.threw === false, ex);
  t.ok('and leaves the last-backup date where it was', ex.kept, ex);
  t.ok('and says so', /Could not make the backup/.test(ex.toast), ex);

  /* ---- 5. the import picker can be used twice, and refuses a giant file ---- */
  const im = await page.evaluate(async () => {
    const o = {};
    const inp = document.createElement('input'); inp.type = 'file';
    const dt = new DataTransfer(); dt.items.add(new File(['{"nope":1}'], 'x.json', { type: 'application/json' }));
    inp.files = dt.files;
    o.guardHadFile = inp.files.length === 1;
    importData({ target: inp });
    o.cleared = inp.files.length === 0 && inp.value === '';
    await new Promise(z => setTimeout(z, 300));
    o.toastBad = (document.getElementById('toast') || {}).textContent || '';
    const fake = { files: [{ size: IMPORT_MAX_BYTES + 1, name: 'huge.json' }], value: 'huge.json' };
    importData({ target: fake });
    o.hugeToast = (document.getElementById('toast') || {}).textContent || '';
    o.hugeCleared = fake.value === '';
    return o;
  });
  t.ok('guard: the picker really held a file', im.guardHadFile, im);
  t.ok('the picker is emptied, so the same file can be picked again', im.cleared, im);
  t.ok('and the wrong file is still refused by name', /Not a CoreForge backup/.test(im.toastBad), im);
  t.ok('a file far too large to be a backup is refused before it is read', /too large/.test(im.hugeToast) && im.hugeCleared, im);

  /* ---- 6. the lift log refuses impossible reps and effort scores ---- */
  const lf = await page.evaluate(() => {
    const o = {};
    const exId = Object.keys(EX)[0];
    const host = document.createElement('div'); host.id = 'zqLift';
    host.innerHTML = '<input id="lf-l-0"><input id="lf-r-0"><input id="lf-e-0">';
    document.body.appendChild(host);
    const set = (l, r, e) => { document.getElementById('lf-l-0').value = l; document.getElementById('lf-r-0').value = r; document.getElementById('lf-e-0').value = e; };
    const keep = JSON.stringify(STATE.liftLog || []), keepQ = JSON.stringify(STATE.quickLog || {});
    const before = liftLog().length;
    set('40', '9999', ''); saveLiftLog([exId]); o.reps9999 = liftLog().length - before;
    set('40', '8', '7'); saveLiftLog([exId]); o.rir7 = liftLog().length - before;
    set('40', '8', '2'); saveLiftLog([exId]); o.valid = liftLog().length - before;
    o.row = liftLog()[liftLog().length - 1];
    host.remove();
    STATE.liftLog = JSON.parse(keep); STATE.quickLog = JSON.parse(keepQ); save();
    try { closeSheet(); } catch (e) {}
    return o;
  });
  t.eq('reps of 9999 are refused, not stored', lf.reps9999, 0, lf);
  t.eq('an effort score of 7 is refused, not silently dropped', lf.rir7, 0, lf);
  t.eq('FLOOR: a real set still logs', lf.valid, 1, lf);
  t.ok('with its reps and effort', lf.row && lf.row.reps === 8 && lf.row.rir === 2, lf);

  /* ---- 7. Reference sits inside <main>, and every tab names the page ---- */
  const rf = await page.evaluate(() => {
    go('ref');
    const main = document.getElementById('main');
    const o = { inMain: !!document.querySelector('main > #v-ref'), title: document.title,
      pad: parseFloat(getComputedStyle(main).paddingBottom), padLeft: parseFloat(getComputedStyle(main).paddingLeft) };
    go('fuel'); o.fuelTitle = document.title;
    go('today'); o.todayTitle = document.title;
    return o;
  });
  t.ok('the Reference view is inside <main>', rf.inMain, rf);
  t.ok('so it has the padding that clears the bottom nav', rf.pad >= 96 && rf.padLeft >= 10, rf);
  t.ok('the page title names the tab', /^Reference/.test(rf.title) && /^Fuel/.test(rf.fuelTitle) && /^Today/.test(rf.todayTitle), rf);

  /* ---- 8. the full-screen player is a dialog to a keyboard and a screen reader ---- */
  const ov = await page.evaluate(async () => {
    const o = {};
    const pl = document.getElementById('player'), app = document.querySelector('.app');
    const b = document.createElement('button'); b.id = 'zqOpener'; b.textContent = 'open';
    document.querySelector('.view.active').appendChild(b); b.focus();
    o.guardFocus = document.activeElement === b;
    o.role = pl.getAttribute('role'); o.label = pl.getAttribute('aria-label');
    o.notModal = !pl.hasAttribute('aria-modal');
    pl.classList.add('open'); overlayA11ySync();
    o.inert = app.inert === true;
    o.focusIn = document.activeElement === pl || pl.contains(document.activeElement);
    o.live = !!document.getElementById('plLive');
    o.liveRegionsOpen = document.querySelectorAll('[aria-live],[role="status"],[role="alert"]').length;
    plAnnounce('Rest, 30 seconds.');
    await new Promise(z => setTimeout(z, 120));
    o.said = (document.getElementById('plLive') || {}).textContent || '';
    pl.classList.remove('open');
    await new Promise(z => setTimeout(z, 30));   // the observer path, with no direct call
    o.backInert = app.inert;
    o.focusBack = document.activeElement === b;
    o.liveGone = !document.getElementById('plLive');
    /* the observer alone: a class change with no direct call still syncs */
    pl.classList.add('open'); await new Promise(z => setTimeout(z, 30));
    o.observerInert = app.inert === true;
    pl.classList.remove('open'); await new Promise(z => setTimeout(z, 30));
    o.observerBack = app.inert === false;
    b.remove();
    return o;
  });
  t.ok('guard: the opener really held focus', ov.guardFocus, ov);
  t.ok('the player is a named dialog', ov.role === 'dialog' && /player/i.test(ov.label || ''), ov);
  t.ok('and NOT aria-modal, which would silence the toast it speaks through', ov.notModal, ov);
  t.ok('while it is open the app behind it is inert', ov.inert, ov);
  t.ok('and focus moves into it', ov.focusIn, ov);
  t.ok('a phase announcer exists while it is open', ov.live && ov.liveRegionsOpen >= 2, ov);
  t.ok('and says what phase the athlete is in', /Rest, 30 seconds/.test(ov.said), ov);
  t.ok('closing gives the app back', ov.backInert === false, ov);
  t.ok('and returns focus to where it was', ov.focusBack, ov);
  t.ok('and removes the announcer, so the toast is the one permanent live region', ov.liveGone, ov);
  t.ok('the observer catches a class change on its own', ov.observerInert && ov.observerBack, ov);

  /* ---- 9. every control in a .field takes its visible label as its name ---- */
  const lb = await page.evaluate(() => {
    openSheet('<div class="field"><label>Waist (cm)</label><input id="zqA"></div>'
      + '<div class="field"><label for="zqB">Linked</label><input id="zqB"></div>'
      + '<input id="zqC">');
    const o = { a: document.getElementById('zqA').getAttribute('aria-label'),
      b: document.getElementById('zqB').getAttribute('aria-label'),
      c: document.getElementById('zqC').getAttribute('aria-label') };
    ['zqA', 'zqB', 'zqC'].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
    closeSheet();
    return o;
  });
  t.eq('an unlinked label names its control', lb.a, 'Waist (cm)', lb);
  t.eq('a control that already has a label is left alone', lb.b, null, lb);
  t.eq('a control outside a field is not given an invented name', lb.c, null, lb);
  t.ok('the lift log boxes are named per movement (source)',
    /id="lf-r-\$\{i\}"[^>]*aria-label="\$\{_ve\(ex\.name\)\} reps"/.test(SRC));

  /* ---- 10. charts say what they show, and their text clears contrast ---- */
  const ch = await page.evaluate(() => {
    const h = lineChart([92, 88], ['2026-12-01', '2026-12-10'], 'var(--fire)', 'cm');
    const bad = lineChart([1, 2], [{ bad: 1 }, '<img src=x onerror=alert(1)>'], 'var(--fire)', '"kg');
    const host = document.createElement('div'); host.innerHTML = bad;
    const o = { img: /role="img"/.test(h), label: (/aria-label="([^"]*)"/.exec(h) || [])[1] || '',
      dim: /var\(--dim\)/.test(h), inj: !!host.querySelector('img[onerror]') };
    return o;
  });
  t.ok('a chart is an image with a name', ch.img && /2 entries/.test(ch.label) && /92cm/.test(ch.label) && /88cm/.test(ch.label), ch);
  t.ok('its axis text no longer uses the low-contrast colour', !ch.dim, ch);
  t.ok('and a hostile date or unit cannot inject through the name', !ch.inj, ch);

  /* ---- 11. reduced motion reaches the script ---- */
  t.ok('no scroll forces smooth motion past the reduced-motion setting (source)',
    !/behavior:'smooth'/.test(SRC) && (SRC.match(/behavior:scrollBeh\(\)/g) || []).length >= 4);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const rm = await page.evaluate(() => ({ beh: scrollBeh(), ok: motionOK(),
    ring: plRingMediaHTML({ vid: 'ex-burpee.mp4', img: 'ex-burpee.jpg' }) }));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const nm = await page.evaluate(() => ({ beh: scrollBeh(),
    ring: plRingMediaHTML({ vid: 'ex-burpee.mp4', img: 'ex-burpee.jpg' }) }));
  t.ok('with reduced motion, scrolls jump', rm.beh === 'auto' && rm.ok === false, rm);
  t.ok('and the ring shows the still, not a looping clip', !/<video/.test(rm.ring) && /<img/.test(rm.ring), rm);
  t.ok('FLOOR: otherwise scrolls are smooth', nm.beh === 'smooth', nm);
  t.ok('and the clip carries the still as its poster', /<video[^>]*poster="ex-burpee\.jpg"/.test(nm.ring), nm);

  /* ---- 12. the phone keyboard fits the field (source) ---- */
  ['p', 'c', 'f'].forEach(k => t.ok(`the ${k} macro box offers a decimal key`,
    new RegExp(`id="fa-${k}" type="number" inputmode="decimal"`).test(SRC)));
  t.ok('the food search is a search box with a search key',
    /id="fs-q" type="search" enterkeyhint="search" aria-label="Search foods"/.test(SRC));
  {
    const pw = SRC.match(/<input type="password"[^>]*>/g) || [];
    t.ok('guard: the two key fields were found', pw.length >= 2, pw.length);
    t.ok('no key field invites the password manager', pw.every(x => /autocomplete="new-password"/.test(x)), pw);
  }

  /* ---- 13. the install offer survives a re-render, and "Not now" sticks ---- */
  const ins = await page.evaluate(() => {
    const o = {};
    try { localStorage.removeItem(INSTALL_NOT_NOW_KEY); } catch (e) {}
    go('today');
    const fire = () => { const ev = new Event('beforeinstallprompt'); ev.prompt = () => {}; window.dispatchEvent(ev); };
    fire();
    o.shown = !!document.getElementById('installBanner');
    go('progress'); go('today');
    o.survives = !!document.getElementById('installBanner');
    dismissInstall(true);
    o.gone = !document.getElementById('installBanner');
    fire(); go('progress'); go('today');
    o.staysQuiet = !document.getElementById('installBanner');
    window.dispatchEvent(new Event('appinstalled'));
    o.promptCleared = deferredPrompt === null;
    try { localStorage.removeItem(INSTALL_NOT_NOW_KEY); } catch (e) {}
    dismissInstall();
    return o;
  });
  t.ok('guard: the install offer really showed', ins.shown, ins);
  t.ok('it survives a tab switch', ins.survives, ins);
  t.ok('"Not now" removes it', ins.gone, ins);
  t.ok('and keeps it away on the next offer', ins.staysQuiet, ins);
  t.ok('a finished install retires the prompt', ins.promptCleared, ins);

  /* ---- 14. "Undo last import" says when the snapshot is from ---- */
  const ui = await page.evaluate(() => {
    const o = {};
    const snap = Object.assign({}, STATE, { _savedAt: Date.now() - 40 * 86400000 });
    localStorage.setItem(PREIMPORT_KEY, JSON.stringify(snap));
    o.age = preImportAge();
    go('guide');
    const b = document.querySelector('#v-guide [data-undo-import]');
    o.btn = b ? b.textContent : '';
    localStorage.removeItem(PREIMPORT_KEY);
    o.none = preImportAge();
    go('today');
    return o;
  });
  t.ok('the snapshot age is read from the snapshot', ui.age && ui.age.days >= 39 && ui.age.days <= 41, ui);
  t.ok('and the button says it', /Undo last import · snapshot from .*days ago/.test(ui.btn), ui);
  t.eq('no snapshot, no date', ui.none, null, ui);

  /* ---- 15. the end of rest is felt, not only heard (source) ---- */
  t.ok('the 3-2-1 of rest buzzes as it beeps', /beep\(920,\.17,0\.92\);haptic\(40\);\}\n  if\(PLAYER\.remain<=0\)\{haptic\(\[120,80,120\]\)/.test(SRC));
  t.ok('and the end of a session has its own pattern', SRC.includes('haptic([200,100,200,100,400]);'));
  const hp = await page.evaluate(() => {
    const got = []; const real = navigator.vibrate;
    navigator.vibrate = x => { got.push(x); return true; };
    const was = STATE.settings.vibrate; STATE.settings.vibrate = true;
    haptic([120, 80, 120]);
    STATE.settings.vibrate = was; navigator.vibrate = real;
    return got;
  });
  t.eq('haptic() passes a pattern through', hp, [[120, 80, 120]], hp);

  /* ===================== ENHANCEMENTS ===================== */

  /* ---- 16. log yesterday's meal again ---- */
  const rp = await page.evaluate(() => {
    const o = {};
    const y = yesterdayISO();
    const keep = JSON.stringify(STATE.nutrition.days || {});
    STATE.nutrition.days = STATE.nutrition.days || {};
    STATE.nutrition.days[y] = { water: 0, habits: {}, food: [
      { name: 'Oats', kcal: 300, p: 10, c: 50, f: 6, meal: 'b', at: Date.now() - 86400000 },
      { name: 'Eggs', kcal: 210, p: 18, c: 1, f: 14, meal: 'b', at: Date.now() - 86400000 },
      { name: 'Dashboard total', kcal: 1500, p: 90, c: 150, f: 50, meal: 'b', at: Date.now() - 86400000, src: 'shot' },
      { name: 'Rice', kcal: 400, p: 8, c: 88, f: 1, meal: 'l', at: Date.now() - 86400000 },
    ] };
    nutToday().food = [];
    go('fuel');
    const chip = document.querySelector('#v-fuel [data-repeat-meal="b"]');
    o.chip = !!chip; o.chipText = chip ? chip.textContent : '';
    o.lunchChip = !!document.querySelector('#v-fuel [data-repeat-meal="l"]');
    o.added = repeatMeal(y, 'b');
    const f = nutToday().food;
    o.names = f.map(r => r.name); o.meals = f.map(r => r.meal);
    o.fresh = f.every(r => r.at > Date.now() - 60000);
    o.chipGone = !document.querySelector('#v-fuel [data-repeat-meal="b"]');
    o.undoShown = !!document.querySelector('#v-fuel [data-repeat-undo]');
    pushFoodRow('Apple', 95, 0, 25, 0, 'b');
    o.undone = undoRepeatMeal();
    o.left = nutToday().food.map(r => r.name);
    o.todayRefused = repeatMeal(todayISO(), 'b');
    nutToday().food = [];
    STATE.nutrition.days = JSON.parse(keep); save(); render();
    return o;
  });
  t.ok('Fuel offers yesterday\'s breakfast again', rp.chip && /510 kcal/.test(rp.chipText), rp);
  t.ok('and each meal on its own', rp.lunchChip, rp);
  t.eq('one tap copies the real foods, never a dashboard total', rp.names, ['Oats', 'Eggs'], rp);
  t.ok('into the same meal, as new entries', rp.meals.every(m => m === 'b') && rp.fresh, rp);
  t.ok('the chip goes once that meal is logged, and an Undo appears', rp.chipGone && rp.undoShown, rp);
  t.eq('Undo takes back exactly what the tap added', rp.undone, 2, rp);
  t.eq('and leaves a food logged since', rp.left, ['Apple'], rp);
  t.eq('today cannot be repeated onto itself', rp.todayRefused, 0, rp);

  /* ---- 17. the lift board ---- */
  const lbd = await page.evaluate(() => {
    const o = {};
    const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
    const exId = Object.keys(EX)[0];
    const keep = JSON.stringify(STATE.liftLog || []);
    STATE.liftLog = [
      { date: iso(10), exId, loadKg: 20, reps: 8, rir: 2 },
      { date: iso(3), exId, loadKg: 24, reps: 6, rir: 1 },
      { date: iso(2), exId, loadKg: 26, reps: 20, rir: 0 },
    ];
    const s = liftSummary(exId);
    o.heavy = s.heavy.loadKg; o.best = r1(s.best.v); o.bestDate = s.best.r.date; o.iso3 = iso(3);
    o.curveLen = s.curve.length;
    o.want = String(r1(loadShow(28.8)));
    go('progress'); setProgressTab('strength');
    const b = document.querySelector('#v-progress [data-lift-board]');
    o.board = !!b; o.html = b ? b.innerHTML : '';
    STATE.liftLog = []; o.empty = liftBoardHTML();
    STATE.liftLog = JSON.parse(keep); save(); setProgressTab('summary'); go('today');
    return o;
  });
  t.eq('the heaviest load is the heaviest set, at any reps', lbd.heavy, 26, lbd);
  t.eq('the estimated max comes from a set in the 1-12 range', lbd.best, 28.8, lbd);
  t.eq('and is dated to that set', lbd.bestDate, lbd.iso3, lbd);
  t.eq('a 20-rep set does not feed the estimate', lbd.curveLen, 2, lbd);
  t.ok('the Strength pane shows the board', lbd.board && lbd.html.includes(lbd.want), lbd);
  t.eq('no lifts, no board', lbd.empty, '', lbd);

  /* ---- 18. session notes ---- */
  const sn = await page.evaluate(async () => {
    const o = {};
    const keep = JSON.stringify(STATE.logs);
    STATE.logs = { 0: { done: true, completedAt: todayISO(), ex: {}, feel: 'right' } };
    o.saved = saveSessionNote(0, '<b>x</b> left knee twinge');
    o.note = STATE.logs[0].note;
    openSessionDetail(0);
    await new Promise(z => setTimeout(z, 60));
    const ta = document.getElementById('sessNote');
    o.box = ta ? ta.value : null;
    o.noTag = !document.querySelector('#sheet b') || ![...document.querySelectorAll('#sheet b')].some(b => b.textContent === 'x');
    closeSheet();
    o.marker = sessionHistoryHTML().includes('📝');
    STATE.logs[0].note = { evil: 1 }; normalizeState(); o.junk = STATE.logs[0].note;
    STATE.logs[0].note = 'a'.repeat(500); normalizeState(); o.len = STATE.logs[0].note.length;
    STATE.logs[0].note = '   '; normalizeState(); o.blank = STATE.logs[0].note;
    saveSessionNote(0, ''); o.cleared = STATE.logs[0].note;
    STATE.logs = JSON.parse(keep); save(); render();
    return o;
  });
  t.ok('a note saves on the session', sn.saved && sn.note === '<b>x</b> left knee twinge', sn);
  t.eq('the detail sheet shows it back exactly', sn.box, '<b>x</b> left knee twinge', sn);
  t.ok('as text, never as markup', sn.noTag, sn);
  t.ok('the history row marks a session with a note', sn.marker, sn);
  t.eq('a non-string note is repaired away', sn.junk, undefined, sn);
  t.eq('a long note is held to the limit', sn.len, 280, sn);
  t.eq('a blank note is absent', sn.blank, undefined, sn);
  t.eq('saving an empty note clears it', sn.cleared, undefined, sn);

  /* ---- 19. your record on a move ---- */
  const er = await page.evaluate(async () => {
    const o = {};
    const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
    const id = Object.keys(EX).find(k => EX[k].unit === 'reps');
    const keepL = JSON.stringify(STATE.logs), keepP = JSON.stringify(STATE.prs);
    STATE.logs = { 0: { done: true, completedAt: iso(2), ex: { [id]: { done: true, sets: [true] } } },
      1: { done: true, completedAt: iso(1), ex: { [id]: { done: true, sets: [true] } } } };
    STATE.prs = { [id]: 15 };
    o.html = exRecordHTML(id); o.iso1 = iso(1);
    openExerciseInfo(id);
    await new Promise(z => setTimeout(z, 60));
    o.inSheet = !!document.querySelector('#sheet [data-ex-record]');
    closeSheet();
    STATE.logs = {}; STATE.prs = {}; o.none = exRecordHTML(id);
    STATE.logs = JSON.parse(keepL); STATE.prs = JSON.parse(keepP); save();
    return o;
  });
  t.ok('the record names the best, the count and the last date',
    /15 reps/.test(er.html) && /2 times/.test(er.html) && er.html.includes(er.iso1), er);
  t.ok('and it is on the move\'s own sheet', er.inSheet, er);
  t.eq('a move never done shows nothing', er.none, '', er);

  /* ---- 20. keys and remotes ---- */
  const kb = await page.evaluate(async () => {
    const o = {};
    const key = (k, target) => (target || document).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    openSheet('<p id="zqEsc">sheet</p>');
    key('Escape');
    await new Promise(z => setTimeout(z, 60));
    o.escClosed = !document.getElementById('scrim').classList.contains('open');
    const pl = document.getElementById('player');
    const realT = window.playerToggle, realD = window.playerSetDone;
    let tog = 0, done = 0;
    window.playerToggle = () => { tog++; }; window.playerSetDone = () => { done++; };
    pl.innerHTML = '<button onclick="playerToggle()">Pause</button><button onclick="playerSetDone()">Set done</button><input id="zqKbIn">';
    pl.classList.add('open'); overlayA11ySync();
    key(' '); o.space = tog;
    key('ArrowRight'); o.right = done;
    key('PageDown'); o.pageDown = done;
    key(' ', document.getElementById('zqKbIn')); o.typing = tog;
    o.escKeepsPlayer = (key('Escape'), pl.classList.contains('open'));
    pl.classList.remove('open'); overlayA11ySync(); pl.innerHTML = '';
    window.playerToggle = realT; window.playerSetDone = realD;
    key(' '); o.closedIgnored = tog;
    return o;
  });
  t.ok('Escape closes a sheet', kb.escClosed, kb);
  t.eq('Space pauses the player', kb.space, 1, kb);
  t.eq('the right arrow and a page-turner mark the set done', [kb.right, kb.pageDown], [1, 2], kb);
  t.eq('a key typed into a field is left alone', kb.typing, 1, kb);
  t.ok('Escape never quits a session', kb.escKeepsPlayer, kb);
  t.eq('with no player open, Space does nothing', kb.closedIgnored, 1, kb);

  /* ---- 21. readiness, read back ---- */
  const rd = await page.evaluate(() => {
    const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
    const keep = JSON.stringify(STATE.readiness || {});
    STATE.readiness = { [iso(0)]: { score: 80, sleep: 100, sore: 60, energy: 80 }, [iso(2)]: { score: 40, sleep: 25, sore: 60, energy: 35 } };
    const h = readinessTrendHTML();
    STATE.readiness = { [iso(0)]: { score: 80, sleep: 100, sore: 60, energy: 80 } };
    const one = readinessTrendHTML();
    STATE.readiness = JSON.parse(keep);
    return { h, one, cells: (h.match(/<span title=/g) || []).length };
  });
  t.ok('two check-ins draw the trend', /data-readiness-trend="2"/.test(rd.h), rd.h.slice(0, 300));
  t.eq('fourteen days, one cell each', rd.cells, 14, rd.cells);
  t.ok('and it names the lowest of the three', /Energy<\/b> is your lowest/.test(rd.h), rd.h);
  t.eq('one check-in is not a trend', rd.one, '', rd.one);

  /* ---- 22. the finish date at the pace actually kept ---- */
  const ap = await page.evaluate(() => {
    const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
    const keepL = JSON.stringify(STATE.logs), keepP = STATE.progressPtr;
    STATE.progressPtr = 20; STATE.logs = {};
    for (let i = 0; i < 8; i++) STATE.logs[i] = { done: true, completedAt: iso(i + 1), ex: {} };
    STATE.logs[8] = { done: true, completedAt: iso(40), ex: {} };   // outside the window
    const a = actualPace();
    const left = SESSIONS_PER_CYCLE * TOTAL_CYCLES - 20;
    const d = new Date(); d.setDate(d.getDate() + Math.round(left / 2 * 7));
    const html = actualPaceHTML();
    STATE.logs = {}; const none = actualPace();
    STATE.logs = JSON.parse(keepL); STATE.progressPtr = keepP; save();
    return { a, want: localISO(d), left, html, none };
  });
  t.eq('the last 28 days are counted, and only them', ap.a.n, 8, ap);
  t.eq('the finish date is projected at that rate', ap.a.date, ap.want, ap);
  t.ok('and printed', /data-actualpace=/.test(ap.html) && /about 2 a week/.test(ap.html), ap.html);
  t.eq('no sessions, no projection', ap.none.date, null, ap);

  /* ---- 23. the week on paper ---- */
  const pw = await page.evaluate(async () => {
    const o = {};
    const ss = printWeekSessions();
    o.n = ss.length; o.target = weeklyTarget();
    o.names = ss.map(s => s.name);
    const h = printWeekHTML();
    o.allNamed = ss.every(s => h.includes(s.name.replace(/&/g, '&amp;')));
    o.rows = (h.match(/class="pw-row"/g) || []).length;
    go('program');
    o.btn = !![...document.querySelectorAll('#v-program button')].find(b => /Print the week/.test(b.textContent));
    openPrintWeek();
    await new Promise(z => setTimeout(z, 60));
    o.sheet = !!document.querySelector('#sheet .pw-sheet');
    const realP = window.print; let printed = 0; window.print = () => { printed++; };
    doPrintWeek(); window.print = realP;
    o.printed = printed;
    o.host = !!document.getElementById('printWeek') && document.getElementById('printWeek').parentElement === document.body;
    closeSheet();
    return o;
  });
  t.ok('guard: there are sessions ahead to print', pw.n > 0, pw);
  t.ok('a week is the athlete\'s own week, never more', pw.n <= Math.max(1, Math.min(7, pw.target)), pw);
  t.ok('every session is on the page, with its moves', pw.allNamed && pw.rows >= pw.n, pw);
  t.ok('the Program tab offers it, and the sheet previews it', pw.btn && pw.sheet, pw);
  t.ok('Print fills the print-only copy and prints', pw.printed === 1 && pw.host, pw);
  await page.emulateMedia({ media: 'print' });
  const pm = await page.evaluate(() => ({ week: getComputedStyle(document.getElementById('printWeek')).display,
    app: getComputedStyle(document.querySelector('.app')).display }));
  await page.emulateMedia({ media: 'screen' });
  const ps = await page.evaluate(() => { const o = getComputedStyle(document.getElementById('printWeek')).display; document.getElementById('printWeek').remove(); return o; });
  t.ok('on paper, only the week prints', pm.week === 'block' && pm.app === 'none', pm);
  t.eq('on screen, the print copy is hidden', ps, 'none', ps);
  t.eq('the app has no page errors after a print', errors.filter(e => /print/i.test(e)), [], errors);

  /* ---- 24. share the grocery list ---- */
  const gr = await page.evaluate(async () => {
    const o = {};
    let g;
    try { g = groceryText(); } catch (e) { return { err: String(e).slice(0, 200) }; }
    o.total = g.total; o.left = g.left.length;
    o.textOk = /^CoreForge grocery list/.test(g.text) && g.left.every(x => g.text.includes('☐ ' + x));
    let clip = null;
    const realShare = Object.getOwnPropertyDescriptor(Navigator.prototype, 'share');
    const realClip = Object.getOwnPropertyDescriptor(Navigator.prototype, 'clipboard');
    try {
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async s => { clip = s; } }, configurable: true });
      await shareGrocery();
    } finally {
      delete navigator.share; delete navigator.clipboard;
      void realShare; void realClip;
    }
    o.clip = clip; o.toast = (document.getElementById('toast') || {}).textContent || '';
    return o;
  });
  t.ok('the grocery list can be read', !gr.err, gr);
  t.ok('the list text names every unticked item', !!gr.textOk, gr);
  if (gr.left > 0) {
    t.ok('with no share sheet, the list is copied', typeof gr.clip === 'string' && gr.clip.includes('☐'), gr);
    t.ok('and it says so', /Copied/.test(gr.toast), gr);
  } else {
    t.ok('with nothing left to buy, nothing is copied and it says so', gr.clip === null && /nothing left to buy/.test(gr.toast), gr);
  }

  /* ---- 25. media session ---- */
  const ms = await page.evaluate(() => {
    const o = { has: !!navigator.mediaSession };
    if (!o.has) return o;
    mediaSessionTitle('Push-Up', 'Set 1 of 3');
    o.title = navigator.mediaSession.metadata && navigator.mediaSession.metadata.title;
    o.artist = navigator.mediaSession.metadata && navigator.mediaSession.metadata.artist;
    mediaSessionSync(null);
    o.cleared = navigator.mediaSession.metadata === null;
    return o;
  });
  if (ms.has) {
    t.ok('the lock screen names the move and the set', ms.title === 'Push-Up' && ms.artist === 'Set 1 of 3', ms);
    t.ok('and is released when the player closes', ms.cleared, ms);
  } else {
    t.ok('this browser has no media session, and the app does not need one', true);
  }

  /* ---- 26. text size ---- */
  const tz = await page.evaluate(() => {
    const o = {};
    o.default = STATE.settings.textScale;
    setTextScale(1.3);
    o.stored = STATE.settings.textScale;
    o.zoom = getComputedStyle(document.getElementById('main')).zoom;
    setTextScale(1);
    o.back = STATE.settings.textScale;
    o.zoomBack = getComputedStyle(document.getElementById('main')).zoom;
    STATE.settings.textScale = 7; normalizeState(); o.junk = STATE.settings.textScale;
    STATE.settings.textScale = 1.15; normalizeState(); o.kept = STATE.settings.textScale;
    setTextScale(1);
    go('guide');
    o.chips = document.querySelectorAll('#v-guide [data-textscale] button').length;
    o.pressed = !!document.querySelector('#v-guide [data-textscale] button[aria-pressed="true"]');
    go('today');
    return o;
  });
  t.eq('Standard is the absence of a choice', tz.default, undefined, tz);
  t.ok('Larger is stored and applied', tz.stored === 1.3 && tz.zoom === '1.3', tz);
  t.ok('Standard removes both again', tz.back === undefined && tz.zoomBack === '1', tz);
  t.eq('a junk size is repaired away', tz.junk, undefined, tz);
  t.eq('FLOOR: a real choice survives the repair', tz.kept, 1.15, tz);
  t.ok('Settings offers the three sizes and shows which is on', tz.chips === 3 && tz.pressed, tz);

  /* ---- 27. what the app is storing ---- */
  const su = await page.evaluate(() => {
    save();
    go('guide');
    const el = document.querySelector('#v-guide [data-storage-usage]');
    const o = { shown: !!el, attr: el ? +el.getAttribute('data-storage-usage') : -1,
      want: (localStorage.getItem(STORE_KEY) || '').length * 2, text: el ? el.textContent : '' };
    go('today');
    return o;
  });
  t.ok('Settings shows how much the training record takes', su.shown && /Training record/.test(su.text), su);
  t.ok('measured from the store itself', su.want > 0 && Math.abs(su.attr - su.want) / su.want < 0.05, su);

  /* ---- the round's housekeeping ---- */
  {
    const ver = (/const APP_VERSION='(\d+)'/.exec(SRC) || [])[1];
    t.ok('the round shipped as v547, and later rounds only move it forward', +ver >= 547, ver);
    t.ok('the manifest is still valid JSON', (() => { try { JSON.parse(MAN); return true; } catch (e) { return false; } })());
  }

  srv.close();
  const failed = t.finish(errors);
  await browser.close();
  return failed;
}
