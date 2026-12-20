/* The v190 audit fixes.

   Every check here maps to a defect five independent reviewers found in code
   that had already passed several review rounds and a 596-check suite. They
   share a shape worth naming, because it is the shape this file exists to stop
   coming back:

     - the value is plausible, so reading the code does not catch it
     - the failure is an ABSENCE (a nudge that never fires, a button that does
       not exist, a photo that is not in the backup), so nothing throws
     - or it only bites outside the reviewer's own conditions — west of UTC,
       after 6pm, in imperial units, at two sessions a week

   Which is why several of these assert behaviour under a *specific* timezone,
   unit system or training schedule rather than the default. */
import { serve, launch, suite, seedAthlete, waitForBoot } from './lib/harness.mjs';
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { ROOT } from './lib/harness.mjs';
import { PLURAL_NOUNS } from './lib/plural-nouns.mjs';

export default async function run() {
  const t = suite('audit fixes');
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await seedAthlete(page);

  // ---- defaults that quietly reconfigure the program -----------------------
  const def = await page.evaluate(() => {
    const d = DEFAULT_STATE();
    const o = { days: d.profile.days, experience: d.profile.experience };
    o.fiveDays = d.profile.days.length === 5;
    o.hasRest = ![0, 1, 2, 3, 4, 5, 6].every(x => d.profile.days.includes(x));
    /* The measured level must win. `experience` was pre-selected as
       'Intermediate' in the wizard, and levelOf() let it promote a measured
       Beginner a whole tier: LEVEL_FACTOR 0.8 -> 1.0 is +25% on every
       unanchored target, and rungIndex starts at 1, skipping the true-novice
       rung of every ladder. */
    const realBase = STATE.baseline, realExp = STATE.profile.experience;
    STATE.baseline = { date: todayISO(), score: 20, level: 'Beginner', testCount: 8,
      maxes: { plank: 30, side: 20, hollow: 15, lower: 6, push: 9, pull: 2, squat: 18, dyn: 15 } };
    STATE.profile.experience = 'Intermediate';
    o.claimCannotPromote = levelOf(0) === 'Beginner';
    STATE.profile.experience = 'Advanced';
    o.evenAdvancedCannotPromote = levelOf(0) === 'Beginner';
    // easing yourself down is still allowed — that direction is a safety valve
    STATE.baseline.level = 'Advanced'; STATE.profile.experience = 'Intermediate';
    o.claimCanEase = levelOf(0) === 'Intermediate';
    STATE.profile.experience = 'Beginner';
    o.easesOneTierOnly = levelOf(0) === 'Intermediate';
    // and the promotion really did change the prescription, not just a label
    STATE.baseline = { date: todayISO(), score: 20, level: 'Beginner', testCount: 8,
      maxes: { plank: 30, side: 20, hollow: 15, lower: 6, push: 9, pull: 2, squat: 18, dyn: 15 } };
    o.factorBeginner = LEVEL_FACTOR['Beginner']; o.factorInter = LEVEL_FACTOR['Intermediate'];
    o.factorGap = +(o.factorInter / o.factorBeginner).toFixed(2);
    STATE.baseline = realBase; STATE.profile.experience = realExp;
    return o;
  });
  t.ok('the default training week is five days, not seven', def.fiveDays, def);
  t.ok('and it includes rest days', def.hasRest, def);
  t.eq('a beginner is the default, not an intermediate', def.experience, 'Beginner');
  t.ok('a quiz answer cannot promote a measured Beginner', def.claimCannotPromote, def);
  t.ok('not even a claim of Advanced', def.evenAdvancedCannotPromote, def);
  t.ok('but it can still ease the program down', def.claimCanEase, def);
  t.ok('by one tier at a time', def.easesOneTierOnly, def);
  t.ok('the promotion was worth 25% of every unanchored target', def.factorGap === 1.25, def);

  // ---- the comeback ease must not become the permanent state ---------------
  const cb = await page.evaluate(() => {
    const o = {};
    const gapFor = days => { STATE.profile.days = days; return comebackGap(); };
    o.fiveDay = gapFor([1, 2, 4, 5, 6]);
    o.threeDay = gapFor([1, 3, 5]);
    o.weekendOnly = gapFor([0, 6]);
    o.onceAWeek = gapFor([6]);
    /* A Saturday+Sunday athlete has a 6-day gap every single week. At a flat
       threshold of 5 the ease armed 26 times in 26 weeks — 51 of 52 sessions
       ran at sets-1 and target x0.8, and he was told "it's been 6 days" every
       Saturday. The threshold has to know his schedule. */
    o.weekendNotPunished = o.weekendOnly > 6;
    o.fiveDayUnchanged = o.fiveDay === 5;
    o.neverBelowFive = [o.fiveDay, o.threeDay, o.weekendOnly, o.onceAWeek].every(g => g >= 5);
    STATE.profile.days = [1, 2, 4, 5, 6];
    return o;
  });
  t.eq('a five-day athlete still eases after five days away', cb.fiveDay, 5);
  t.ok('a weekend-only athlete is not permanently "coming back"', cb.weekendNotPunished, cb);
  t.ok('the threshold never drops below five days', cb.neverBelowFive, cb);

  // ---- a re-test has to be reachable ---------------------------------------
  const retest = await page.evaluate(() => {
    const o = {};
    o.fnExists = typeof retestNow === 'function';
    /* Progress gained sub-tabs in v312 — this content lives on one pane,
       so select it rather than relying on which pane happens to open. */
    go('progress'); setProgressTab('strength');
    const v = document.querySelector('#v-progress');
    o.buttonOnProgress = !!v.querySelector('[onclick^="retestNow"]');
    o.saysWhatItIsFor = /newest result wins/.test(v.innerHTML);
    /* Two toasts promised this button for months while openAssessment() was
       reachable only from the two Today gates — so a test taken while ill
       scaled six weeks of training with no way to correct it. */
    o.gateIsClosed = reassessGate() === 0;
    let threw = false;
    try { assessState = null; retestNow(); o.opened = !!assessState; } catch (e) { threw = true; }
    o.opensDespiteClosedGate = !threw && o.opened;
    try { closeSheet(); } catch (e) {}
    assessState = null;
    // no date recorded must not render the string "undefined"
    const rb = STATE.baseline;
    STATE.baseline = { score: 50, level: 'Beginner', maxes: { push: 10 } };
    o.noDateSafe = latestTestDate() === null;
    /* Progress gained sub-tabs in v312 — this content lives on one pane,
       so select it rather than relying on which pane happens to open. */
    go('progress'); setProgressTab('strength');
    o.noUndefinedOnScreen = !/undefined/.test(document.querySelector('#v-progress').innerHTML);
    STATE.baseline = rb;
    return o;
  });
  t.ok('a re-test control exists', retest.fnExists && retest.buttonOnProgress, retest);
  t.ok('it explains that the newest result wins', retest.saysWhatItIsFor, retest);
  t.ok('and it works even when the block gate is closed', retest.opensDespiteClosedGate, retest);
  t.ok('a record with no date does not render as "undefined"', retest.noDateSafe && retest.noUndefinedOnScreen, retest);

  // ---- a re-test rebases per-exercise ratings too ---------------------------
  const rebase = await page.evaluate(() => {
    STATE.adapt = 1.2; STATE.exAdapt = { pushup: 1.25, dips: 0.85 };
    rebaseAdapt();
    return { adapt: STATE.adapt, exAdapt: JSON.stringify(STATE.exAdapt) };
  });
  t.eq('a re-test rebases the global multiplier', rebase.adapt, 1);
  t.eq('and the per-exercise ones, which were counting the same gain twice', rebase.exAdapt, '{}');

  // ---- deferred re-tests are not measurements -------------------------------
  const series = await page.evaluate(() => {
    const real = JSON.stringify(STATE.reassess);
    STATE.reassess = {
      1: { date: '2026-03-01', maxes: { push: 30 }, score: 60 },
      2: { date: '2026-04-01', maxes: { push: 30 }, score: 60, deferred: true },
      3: { date: '2026-05-01', maxes: { push: 40 }, score: 70 },
    };
    const s = assessSeries();
    const o = { n: s.length, dates: s.map(x => x.date) };
    o.excludesDeferred = !o.dates.includes('2026-04-01');
    o.keepsReal = o.dates.includes('2026-03-01') && o.dates.includes('2026-05-01');
    STATE.reassess = JSON.parse(real);
    return o;
  });
  t.ok('a carried-forward re-test is not plotted as a measurement', series.excludesDeferred, series);
  t.ok('real re-tests still are', series.keepsReal, series);

  // ---- two screens must not disagree about the same week -------------------
  const agree = await page.evaluate(() => {
    const o = {};
    STATE.logs = {}; STATE.quickLog = {};
    const mon = weekStartD(new Date());
    for (let i = 0; i < 3; i++) { const d = new Date(mon); d.setDate(d.getDate() + i); STATE.quickLog[localISO(d)] = 1; }
    o.week = sessionsThisWeek();
    o.heat = [...trainedDaysSet()].length;
    o.agrees = o.week === 3 && o.heat === 3;
    STATE.logs = {}; STATE.quickLog = {};
    return o;
  });
  t.ok('Quick sessions count on the weekly tile, as they already did on the heatmap', agree.agrees, agree);

  /* ---- the score comparison across a test-count change ---------------------
     Was hardcoded to the specific 5->8 transition (v178); that literal '8' is
     what this file's own history warns about — a value that is only correct
     until the NEXT test gets added, at which point 8 quietly becomes the OLD
     era instead of the current one and the "compares within era" half starts
     failing for a reason that has nothing to do with the code being wrong.
     Derived from the real TESTS.length instead, so this stays correct across
     any future change to the battery size. */
  const score = await page.evaluate(() => {
    const real = JSON.stringify(STATE.scoreHistory);
    const cur = TESTS.length, prev = cur - 1;
    STATE.scoreHistory = [{ date: '2026-01-01', score: 62, level: 'Beginner', testCount: prev },
                          { date: '2026-03-01', score: 55, level: 'Beginner', testCount: cur }];
    const oldEra = scoreDeltaHTML({ score: 55 });
    STATE.scoreHistory = [{ date: '2026-01-01', score: 50, level: 'Beginner', testCount: cur },
                          { date: '2026-03-01', score: 60, level: 'Beginner', testCount: cur }];
    const sameEra = scoreDeltaHTML({ score: 60 });
    STATE.scoreHistory = JSON.parse(real);
    return { refusesAcrossEras: /Scoring changed/.test(oldEra) && !/▼/.test(oldEra),
             comparesWithinEra: /▲/.test(sameEra) };
  });
  t.ok('scores are not compared across the test-count change', score.refusesAcrossEras, score);
  t.ok('but are compared within it', score.comparesWithinEra, score);

  // ---- the pointer stops at the end of the program -------------------------
  const end = await page.evaluate(() => {
    const real = STATE.progressPtr;
    const total = SESSIONS_PER_CYCLE * TOTAL_CYCLES;
    STATE.progressPtr = total;
    commitSession('right');
    const o = { total, after: STATE.progressPtr, held: STATE.progressPtr === total };
    STATE.progressPtr = real; save();
    return o;
  });
  t.ok('committing past the last session does not advance the pointer', end.held, end);

  // ---- type repair for the two fields that drive prescription --------------
  const repair = await page.evaluate(() => {
    const o = {};
    STATE.exAdapt = { pushup: 'oops', plank: 1.1, bad: -3, worse: Infinity };
    STATE.readiness = { '2026-01-01': 'bad', '2026-01-02': { score: 70 }, '2026-01-03': { score: 'x' } };
    normalizeState();
    o.exAdapt = JSON.stringify(STATE.exAdapt);
    o.keptGoodEx = STATE.exAdapt.plank === 1.1;
    o.droppedBadEx = !('oops' in STATE.exAdapt) && !('bad' in STATE.exAdapt) && !('worse' in STATE.exAdapt);
    o.keptGoodRdy = !!STATE.readiness['2026-01-02'];
    o.droppedBadRdy = !STATE.readiness['2026-01-01'] && !STATE.readiness['2026-01-03'];
    /* Unrepaired, a string in exAdapt gave prescribe() a NaN target that the
       render boundary never catches because nothing throws, and a string in
       readiness made readinessMult() return 0.7 — a silent 30% deload. */
    STATE.exAdapt = { pushup: 'oops' };
    const nan = prescribe ? null : null;
    normalizeState();
    o.noNaNTarget = (() => { try { const s = buildSession(0);
      return [...s.main, s.finisher].every(m => isFinite(m.target) && m.target > 0); } catch (e) { return false; } })();
    STATE.exAdapt = ['x']; normalizeState(); o.arrayRepaired = !Array.isArray(STATE.exAdapt);
    STATE.readiness = 'nope'; normalizeState(); o.stringRepaired = typeof STATE.readiness === 'object';
    STATE.exAdapt = {}; STATE.readiness = {}; save();
    return o;
  });
  t.ok('a corrupt per-exercise multiplier is dropped', repair.droppedBadEx, repair);
  t.ok('a good one survives', repair.keptGoodEx, repair);
  t.ok('a corrupt readiness record is dropped', repair.droppedBadRdy, repair);
  t.ok('a good one survives', repair.keptGoodRdy, repair);
  t.ok('no prescription comes out NaN after the repair', repair.noNaNTarget, repair);
  t.ok('an array where the object belongs is repaired', repair.arrayRepaired, repair);
  t.ok('so is a string', repair.stringRepaired, repair);

  // ---- clearing a mistyped step count clears the tick (v188 regression) ----
  const steps = await page.evaluate(() => {
    const o = {}, T = nutToday();
    delete T.steps; delete T.bikeVal; delete T.bikeUnit; T.habits = {};
    setSteps(stepTarget() + 1000);
    o.ticked = nutToday().habits.steps === true;
    setSteps(0);
    o.clearedTick = nutToday().habits.steps === false;
    o.cardAgrees = stepEquivalent() === 0;
    /* And with nothing EVER logged, a manual tick is still the athlete's
       business — plenty of days get walked without anyone counting. _stepAuto
       is what distinguishes "never logged" from "logged then cleared", so a
       reset that leaves it set is not the state this is checking. */
    delete T.steps; delete T.bikeVal; delete T._stepAuto; T.habits = { steps: true };
    syncStepHabit();
    o.manualUntouched = T.habits.steps === true;
    delete T.steps; delete T.bikeVal; T.habits = {}; save();
    return o;
  });
  t.ok('logging enough steps ticks the habit', steps.ticked, steps);
  t.ok('clearing them back to zero unticks it', steps.clearedTick, steps);
  t.ok('so the card and the tick agree', steps.cardAgrees, steps);
  t.ok('a manual tick with nothing logged is still left alone', steps.manualUntouched, steps);

  // ---- a ruck is not converted twice ----------------------------------------
  const ruck = await page.evaluate(() => {
    const o = {}, real = JSON.stringify(STATE.ruckLog || []);
    STATE.profile.unit = 'in';
    // ruck rows live in STATE.ruckLog (ACTS.ruck.logKey), not a generic map
    STATE.ruckLog = [{ date: todayISO(), mins: 45, dist: 4.8, unit: 'mi' }];
    const st = actStats('ruck');
    o.storedKm = 4.8; o.totalKm = st.dist;
    o.notDoubled = Math.abs(st.dist - 4.8) < 0.05;
    o.shownMiles = +(st.dist * 0.621371).toFixed(1);
    o.readsBackAsThree = Math.abs(o.shownMiles - 3) < 0.1;
    STATE.ruckLog = JSON.parse(real); STATE.profile.unit = 'cm';
    return o;
  });
  t.ok('a canonical km ruck is not converted again', ruck.notDoubled, ruck);
  t.ok('so a 3-mile ruck reads back as 3 miles', ruck.readsBackAsThree, ruck);

  // ---- a diet break you took must clear the banner --------------------------
  const diet = await page.evaluate(() => {
    const o = {}, P = STATE.profile;
    const realG = P.goal, realS = P._shredStart, realE = P._everDeficit, realC = P.createdAt;
    P.createdAt = '2025-11-01'; delete P._shredStart; delete P._everDeficit;
    P.goal = 'lose'; noteGoalPhase();
    o.firstSeed = P._shredStart;
    o.seedsFromInstall = P._shredStart === '2025-11-01';
    P.goal = 'maintain'; noteGoalPhase();
    o.clearedOnBreak = !P._shredStart;
    P.goal = 'lose'; noteGoalPhase();
    /* Re-seeding from createdAt meant that after taking the diet break the
       banner asked for, coming back immediately re-announced 14 unbroken weeks
       — so it could never be cleared again for the life of the install. */
    o.reseedFromToday = P._shredStart === todayISO();
    o.weeksAfterBreak = shredWeeks();
    o.bannerQuiet = !/deficit for/.test(dietBreakBanner() || '');
    P.goal = realG; P._shredStart = realS; P._everDeficit = realE; P.createdAt = realC;
    return o;
  });
  t.ok('a first deficit is dated from the install', diet.seedsFromInstall, diet);
  t.ok('leaving a deficit clears the clock', diet.clearedOnBreak, diet);
  t.ok('and returning restarts it from today, not from the install', diet.reseedFromToday, diet);
  t.eq('so the banner is quiet again', diet.weeksAfterBreak, 0);
  t.ok('and stays quiet', diet.bannerQuiet, diet);

  // ---- the goal ETA has to be able to see a stall --------------------------
  const eta = await page.evaluate(() => {
    const o = {}, real = JSON.stringify(STATE.measurements), realG = STATE.profile.goalWaist;
    STATE.profile.goalWaist = 90;
    const ms = []; const start = new Date(); start.setDate(start.getDate() - 180);
    // three good months, then three flat ones — the shape that hid a plateau
    for (let i = 0; i < 13; i++) { const d = new Date(start); d.setDate(d.getDate() + i * 7);
      ms.push({ date: localISO(d), waist: 105 - i * 0.5, weight: 88 }); }
    for (let i = 13; i < 26; i++) { const d = new Date(start); d.setDate(d.getDate() + i * 7);
      ms.push({ date: localISO(d), waist: 98.5, weight: 88 }); }
    STATE.measurements = ms;
    const html = goalETAHTML();
    o.flatDetected = /Trend is flat/.test(html);
    o.noFalseETA = !/you'll hit your goal/.test(html);
    // a genuinely moving trend still gets its date
    STATE.measurements = ms.slice(0, 13);
    o.movingGetsETA = /you'll hit your goal/.test(goalETAHTML());
    /* The thresholds are bare constants, so measuring pace in DISPLAY units made
       them 2.54x stricter in inches: the same body read "on pace" in metric and
       "pick up the pace" in imperial. */
    const ms2 = []; const s2 = new Date(); s2.setDate(s2.getDate() - 56);
    for (let i = 0; i < 9; i++) { const d = new Date(s2); d.setDate(d.getDate() + i * 7);
      ms2.push({ date: localISO(d), waist: 100 - i * 0.35, weight: 88 }); }
    STATE.measurements = ms2;
    STATE.profile.unit = 'cm'; const metric = goalETAHTML();
    STATE.profile.unit = 'in'; const imperial = goalETAHTML();
    o.metricGood = /--green/.test(metric); o.imperialGood = /--green/.test(imperial);
    o.verdictMatches = o.metricGood === o.imperialGood;
    o.imperialTwoDecimals = /~0\.\d\din\/wk/.test(imperial);
    // the quoted rate must agree with the quoted ETA
    const mm = /~([\d.]+)in\/wk[^(]*\(~(\d+) wk\)/.exec(imperial);
    if (mm) { const rate = +mm[1], wks = +mm[2];
      const toGo = (ms2[ms2.length - 1].waist - 90) / 2.54;
      o.rateAgreesWithETA = Math.abs(toGo / rate - wks) / wks < 0.15; }
    STATE.profile.unit = 'cm';
    STATE.measurements = JSON.parse(real); STATE.profile.goalWaist = realG;
    return o;
  });
  t.ok('three flat months are reported as flat', eta.flatDetected, eta);
  t.ok('and no confident date is offered on top of them', eta.noFalseETA, eta);
  t.ok('a moving trend still gets its date', eta.movingGetsETA, eta);
  t.ok('the same body gets the same verdict in either unit', eta.verdictMatches, eta);
  t.ok('inches are quoted to two decimals', eta.imperialTwoDecimals, eta);
  t.ok('and the quoted rate agrees with the quoted ETA', eta.rateAgreesWithETA, eta);

  // ---- a measurement has to be plausible, and removable --------------------
  const meas = await page.evaluate(() => {
    const o = {}, real = JSON.stringify(STATE.measurements);
    const realKcal = STATE.nutrition.kcalTarget, realW = STATE.nutrition.weightKg;
    o.rejectsFatFinger = !plausibleKg(861.8) && !plausibleWaistCm(965.2);
    o.acceptsReal = plausibleKg(86.2) && plausibleWaistCm(96.5);
    o.acceptsExtremes = plausibleKg(40) && plausibleKg(200) && plausibleWaistCm(60) && plausibleWaistCm(160);
    STATE.measurements = [{ date: '2026-01-01', waist: 96.5, weight: 88 },
                          { date: '2026-02-01', waist: 965, weight: 861 },
                          { date: '2026-03-01', waist: 94, weight: 86 }];
    o.listRenders = /2026-02-01/.test(measureListHTML());
    o.hasDelete = /removeMeasure/.test(measureListHTML());
    STATE.measurements = STATE.measurements.filter(m => m.date !== '2026-02-01');
    o.deletedGone = !STATE.measurements.some(m => m.waist > 200);
    STATE.measurements = JSON.parse(real);
    STATE.nutrition.kcalTarget = realKcal; STATE.nutrition.weightKg = realW; save();
    return o;
  });
  t.ok('a fat-fingered weight or waist is rejected', meas.rejectsFatFinger, meas);
  t.ok('a real one is accepted', meas.acceptsReal, meas);
  t.ok('and so are genuine extremes', meas.acceptsExtremes, meas);
  t.ok('logged measurements are listed', meas.listRenders, meas);
  t.ok('with a way to delete a bad row', meas.hasDelete, meas);

  // ---- a backup contains the one thing that cannot be recreated ------------
  const backup = await page.evaluate(async () => {
    const o = {};
    const px = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    STATE.photos = [{ id: 'p1', date: todayISO(), pose: 'front' }];
    await idbPut('ph_p1', px);
    // capture what exportData would write, without triggering a download
    const realBlob = window.Blob; let captured = null;
    window.Blob = function (parts, opts) { captured = parts[0]; return new realBlob(parts, opts); };
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {};
    try { await exportData(); } finally { window.Blob = realBlob; HTMLAnchorElement.prototype.click = realClick; }
    const parsed = JSON.parse(captured);
    o.carriesPhoto = !!(parsed._photoData && parsed._photoData.p1 === px);
    o.stillStripsKeys = !(parsed.settings && (parsed.settings.azureKey || parsed.settings.foodAiKey));
    // and a restore puts the bytes back where hydratePhotos() looks
    await idbDel('ph_p1');
    o.goneBeforeRestore = (await idbGet('ph_p1')) === null;
    await idbPut('ph_p1', parsed._photoData.p1);
    o.restored = (await idbGet('ph_p1')) === px;
    o.notInState = !STATE._photoData;
    STATE.photos = []; await idbDel('ph_p1'); save();
    return o;
  });
  t.ok('a backup carries the photo bytes, not just their metadata', backup.carriesPhoto, backup);
  t.ok('and still strips the API keys', backup.stillStripsKeys, backup);
  t.ok('the bytes restore to where the app looks for them', backup.restored, backup);
  t.ok('and are not left sitting in STATE', backup.notInState, backup);

  // ---- calories burned is net, and counts what was done --------------------
  const burn = await page.evaluate(() => {
    const o = {}, real = JSON.stringify(STATE.logs);
    STATE.logs = { 0: { done: true, completedAt: todayISO(),
      items: [{ exId: 'pushup', sets: 4, target: 20, unit: 'reps', rest: 60 }],
      ex: { pushup: { sets: [true, true, false, false] } } } };
    const split = totalTUTSplit();
    /* Two of four sets ticked. The minutes tile counted the PRESCRIBED four
       while the reps tile beside it counted the completed two. */
    o.countsCompletedOnly = Math.abs(split.work - (2 * 20 * 3) / 60) < 0.1;
    o.restSeparated = Math.abs(split.rest - (2 * 60) / 60) < 0.1;
    const kcal = estCalories();
    // gross 6 METs over work AND rest was ~2.4x; net must be well under that
    const gross = Math.round(6 * 3.5 * 88 / 200 * totalTUT());
    o.kcal = kcal; o.gross = gross;
    o.netIsLower = kcal < gross * 0.6;
    o.notZero = kcal > 0;
    STATE.logs = JSON.parse(real);
    return o;
  });
  t.ok('minutes count the sets actually completed', burn.countsCompletedOnly, burn);
  t.ok('rest is tracked separately from work', burn.restSeparated, burn);
  t.ok('calories burned is net, not gross-over-rest', burn.netIsLower, burn);
  t.ok('and is still a real number', burn.notZero, burn);

  // ---- the intake verdict is not drawn from a self-selected sample ---------
  const intake = await page.evaluate(() => {
    const o = {}, n = nut(), real = JSON.stringify(n.days);
    const day = (back, kcal) => { const d = new Date(); d.setDate(d.getDate() - back);
      n.days[localISO(d)] = { water: 0, habits: {}, food: kcal ? [{ name: 'x', kcal, p: 40, c: 10, f: 5, meal: 'l' }] : [] }; };
    n.kcalTarget = 2170;
    n.days = {};
    // six closed days over target, plus a barely-started today
    for (let i = 1; i <= 6; i++) day(i, 2300);
    day(0, 420);
    const html = intakeTrendHTML();
    o.avg = /2300 kcal/.test(html) || /23\d\d kcal/.test(html);
    o.notFooledByToday = !/✅/.test(html);
    o.warns = /⚠️/.test(html);
    // too few logged days: report, do not judge
    n.days = {}; day(1, 1900); day(2, 1950);
    const thin = intakeTrendHTML();
    o.withholdsVerdict = !/✅/.test(thin) && !/⚠️/.test(thin) && /not your week/.test(thin);
    n.days = JSON.parse(real);
    return o;
  });
  t.ok('a half-logged today cannot flip the verdict', intake.notFooledByToday, intake);
  t.ok('six days over target reads as over target', intake.warns, intake);
  t.ok('too few logged days reports instead of judging', intake.withholdsVerdict, intake);

  // ---- allergens: the recipe bank is now checked, not just trusted ---------
  const alg = await page.evaluate(() => {
    const o = {}, N = STATE.nutrition;
    const realD = N.diet, realA = N.allergens, realP = N.plan;
    /* Coconut is a declarable tree nut and ALG_SYN already said so, but two
       recipes carried alg:[] while serving it. dietOk() fails an UNTAGGED
       recipe closed — alg:[] is a valid array, so "wrongly tagged as containing
       nothing" walked straight through the guard. */
    N.diet = 'vegan'; N.allergens = ['treenut']; N.plan = null;
    o.coconutServed = RECIPES.filter(dietOk).filter(r =>
      /coconut/i.test((r.ing || []).join(' '))).map(r => r.id);
    // and the validator now catches it being re-introduced
    const victim = RECIPES.find(r => r.id === 'b_fruitnut');
    const keep = victim.alg; victim.alg = [];
    /* validateData() reports to console.error, and the harness counts a console
       error as a failed run — correctly. Silence it only around the deliberate
       corruption, so a REAL validation failure anywhere else still fails. */
    const realErr = console.error; console.error = () => {};
    try { o.validatorCatchesMistag = validateData().some(e => /b_fruitnut/.test(e) && /treenut/.test(e)); }
    finally { console.error = realErr; victim.alg = keep; }
    o.validatorCleanOtherwise = validateData().length === 0;
    // plant milk is not dairy, and nut butter is not dairy
    o.noPlantMilkFalsePositive = !validateData().some(e => /milk/.test(e));
    /* A stored plan must re-validate: migrateAllergens() runs at boot, derives
       tags from free text, and did not null the plan — so the allergy, the
       banner announcing it, and the violating recipes were all on screen at
       once. */
    N.allergens = []; N.plan = null;
    const before = generateMealPlan();
    o.planMade = before.meals.length > 0;
    N.allergens = ['treenut', 'dairy', 'peanut'];   // changed WITHOUT nulling the plan
    const after = currentMealPlan();
    o.planRevalidated = after.meals.every(id => { const r = recipeById(id); return r && dietOk(r); });
    N.diet = realD; N.allergens = realA; N.plan = realP;
    return o;
  });
  t.eq('no coconut recipe reaches a tree-nut allergy', alg.coconutServed, []);
  t.ok('the validator catches a re-introduced mistag', alg.validatorCatchesMistag, alg);
  t.ok('and is otherwise clean', alg.validatorCleanOtherwise, alg);
  t.ok('plant milk and nut butter are not flagged as dairy', alg.noPlantMilkFalsePositive, alg);
  t.ok('a stored plan re-validates against a changed allergy', alg.planRevalidated, alg);

  // ---- quick workouts respect the injury flags the program routes around ---
  const quick = await page.evaluate(() => {
    const o = { risky: [] };
    const real = STATE.profile.limitations;
    STATE.profile.limitations = ['lowback', 'knee'];
    const risky = k => ['lowback', 'knee'].some(j => (JOINT_RISK[j] || []).includes(k));
    QUICKIES.forEach(q => q.items.forEach(it => {
      const out = quickExId(it.exId);
      if (!EX[out] || risky(out)) o.risky.push(q.id + '/' + it.exId + '->' + out);
    }));
    o.noFlagsIsNoOp = (STATE.profile.limitations = [], QUICKIES[0].items.every(it => quickExId(it.exId) === it.exId));
    STATE.profile.limitations = real;
    return o;
  });
  t.ok('no Quick workout serves a flagged joint a risky movement', quick.risky.length === 0, quick.risky.slice(0, 6));
  t.ok('and with nothing flagged it changes nothing', quick.noFlagsIsNoOp, quick);

  // ---- the habit count, and the protein habit -------------------------------
  const hab = await page.evaluate(() => {
    const o = {}, t2 = nutToday();
    t2.habits = {}; delete t2._stepAuto; t2.food = [];
    setSteps(stepTarget() + 500);
    /* _stepAuto is bookkeeping. Written into the habits map it read as a
       completed habit: 3,000 steps against an 8,000 target showed 1/5 with
       every checkbox empty, and Perfect Day unlocked on four of five. */
    o.flagOutsideHabits = !('_stepAuto' in t2.habits) && !!t2._stepAuto;
    t2.habits = { steps: true, _stepAuto: 1 };
    o.countsDeclaredOnly = bestHabitDay() <= HABITS.length - 1 || HABITS.filter(h => t2.habits[h.k]).length === 1;
    // the diary ticks its own habit, like water and steps already do
    t2.habits = {}; t2.food = [];
    const tgt = proteinTargetG();
    logFood('x', 400, tgt + 10, 10, 5, 'l');
    o.proteinTicked = nutToday().habits.protein === true;
    nutToday().food = [{ name: 'x', kcal: 100, p: 5, c: 1, f: 1, meal: 'l' }];
    syncProteinHabit();
    o.proteinUnticked = nutToday().habits.protein === false;
    t2.habits = {}; t2.food = []; delete t2._stepAuto; delete t2.steps; save();
    return o;
  });
  t.ok('the movement bookkeeping flag is not stored among the habits', hab.flagOutsideHabits, hab);
  t.ok('logging enough protein ticks the protein habit', hab.proteinTicked, hab);
  t.ok('and dropping below the target unticks it', hab.proteinUnticked, hab);

  /* ---- Perfect Day asks for what the screen says matters (v314) ------------
     Fuel counts "Daily habits · n/4" — habitsRequired(), the calorie one being
     deliberately optional since restriction was dropped as a streak condition.
     The badge counted all five and its description said "All 5 daily habits",
     so an athlete who did everything the screen asks read 4/4 with a green
     tick on the day and never unlocked it. The badge asked for the one habit
     the app had stopped asking for.

     The DISCRIMINATING check is the one that must not fire: making the badge
     unlock on any old day satisfies every "it unlocks on the required set"
     assertion, so a day with one habit short is pinned beside it. */
  const pd = await page.evaluate(() => {
    const o = {}, d = nutToday(), badge = ACHIEVEMENTS.find(a => a.id === 'perfectday');
    const req = HABITS.filter(h => !h.optional), opt = HABITS.filter(h => h.optional);
    o.required = habitsRequired();
    o.thereIsAnOptionalOne = opt.length > 0;
    /* The description is a FUNCTION so its number comes from habitsRequired()
       rather than being restated. Reading it through achDesc() here proves the
       resolver works and NOTHING about the badge grid — a read site that forgot
       the resolver prints the function body onto the glass and this stays
       green. Calling the helper is not driving the route, so the grid itself
       is rendered and read back below. */
    o.desc = achDesc(badge);
    o.descNamesRequired = achDesc(badge).includes(String(habitsRequired()));

    STATE.nutrition.days = {}; const day = nutToday();
    // one short of the required set: must NOT unlock
    day.habits = {}; req.slice(0, -1).forEach(h => day.habits[h.k] = true);
    o.shortCount = bestHabitDay(); o.shortUnlocks = badge.check();
    // the optional habit does not make up the shortfall
    opt.forEach(h => day.habits[h.k] = true);
    o.shortPlusOptionalUnlocks = badge.check();
    // every REQUIRED habit, and nothing else: must unlock
    day.habits = {}; req.forEach(h => day.habits[h.k] = true);
    o.fullCount = bestHabitDay(); o.fullUnlocks = badge.check();
    /* And what Fuel prints for that same day, read off the rendered tab rather
       than recomputed — the two numbers disagreeing is the whole defect. */
    go('fuel'); renderFuel();
    o.fuelLine = (document.querySelector('#v-fuel').textContent
      .match(/Daily habits · (\d+)\/(\d+)/) || []).slice(1, 3);
    STATE.nutrition.days = {}; save();
    return o;
  });
  t.ok('there is an optional habit for this to be about', pd.thereIsAnOptionalOne, pd);
  t.ok('doing every required habit unlocks Perfect Day', pd.fullUnlocks, pd);
  t.eq('and the day counts as the full required set', pd.fullCount, pd.required, pd);
  t.eq('one habit short does not unlock it', pd.shortUnlocks, false, pd);
  t.eq('and the optional habit cannot make up that shortfall', pd.shortPlusOptionalUnlocks, false, pd);
  t.eq('Fuel prints the same denominator the badge asks for',
    pd.fuelLine[1], String(pd.required), pd);
  t.eq('and on a perfect day Fuel agrees the day is full', pd.fuelLine[0], String(pd.required), pd);
  t.ok('the badge description names that number rather than restating one', pd.descNamesRequired, pd);
  t.ok('and resolves to real text, not a function body', /^All \d+ daily habits/.test(pd.desc), pd);

  /* The RENDERED grid, because that is where a forgotten resolver shows. Every
     badge is read, not only the one that changed: the resolver exists so any
     future badge may carry a computed description, and a check that only looks
     at Perfect Day proves nothing about the site that renders the other forty. */
  const grid = await page.evaluate(() => {
    STATE.achievements = {};                       // locked, so the DESC renders
    go('progress'); setProgressTab('awards'); renderProgress();
    const v = document.querySelector('#v-progress');
    const cells = [...v.querySelectorAll('.card .tiny.muted')].map(e => e.textContent.trim());
    const pd = ACHIEVEMENTS.find(a => a.id === 'perfectday');
    return {
      cells: cells.length,
      badges: ACHIEVEMENTS.length,
      // a function printed instead of resolved leaves its source on the glass
      leaked: cells.filter(c => /=>|function\s*\(|habitsRequired/.test(c)),
      showsPerfectDay: cells.some(c => c === achDesc(pd)),
      // the floor: the other badges still print their own plain-string text
      showsPlainOnes: cells.filter(c => /workouts completed|training streak/.test(c)).length,
    };
  });
  /* Anchored on ACHIEVEMENTS.length, not a magic number — a bar of "> 30"
     drifts the moment a badge is added or removed and then measures nothing. */
  t.eq('the badge grid renders a line for every badge', grid.cells, grid.badges, grid);
  t.eq('no badge prints a function body instead of its description', grid.leaked, [], grid);
  t.ok('Perfect Day\'s computed description is what reaches the glass', grid.showsPerfectDay, grid);
  t.ok('and the plain-string badges still print theirs', grid.showsPlainOnes > 3, grid);

  // ---- nothing interrupts a live session ------------------------------------
  const live = await page.evaluate(() => {
    const o = {};
    /* An update toast at z-index 500 landed exactly on "Set done ✓" with no
       dismiss, and selfUpdate() could reload the page mid-set. */
    openPlayer();
    o.live = _sessionLive();
    showUpdateToast();
    o.toastSuppressed = !document.querySelector('#updToast');
    playerQuit();
    o.idleAfterQuit = !_sessionLive();
    showUpdateToast();
    o.toastShownWhenIdle = !!document.querySelector('#updToast');
    const el = document.querySelector('#updToast'); if (el) el.remove();
    return o;
  });
  t.ok('an update toast never covers a live session', live.live && live.toastSuppressed, live);
  t.ok('but is still offered once the session ends', live.idleAfterQuit && live.toastShownWhenIdle, live);

  // ---- the API key survives being saved -------------------------------------
  const key = await page.evaluate(() => {
    const o = {};
    /* _neuralCacheClear() called itself. The RangeError threw before
       saveAzureKey() reached save(), so the key worked for one session and was
       silently gone on the next launch. */
    try { _neuralCacheClear(); o.clearOk = true; } catch (e) { o.clearOk = false; }
    saveAzureKey('testkey123');
    o.persisted = JSON.parse(localStorage.getItem('coreforge.v1')).settings.azureKey === 'testkey123';
    // clearAzureKey() asks for confirmation, which headless auto-dismisses
    const realConfirm = window.confirm; window.confirm = () => true;
    try { clearAzureKey(); } finally { window.confirm = realConfirm; }
    o.cleared = !JSON.parse(localStorage.getItem('coreforge.v1')).settings.azureKey;
    return o;
  });
  t.ok('clearing the voice cache does not blow the stack', key.clearOk, key);
  t.ok('so a saved voice key actually persists', key.persisted, key);
  t.ok('and can be cleared again', key.cleared, key);

  // ---- the coaching fixes ---------------------------------------------------
  const coach = await page.evaluate(() => {
    const o = {};
    const realP = JSON.stringify(STATE.profile), realB = JSON.stringify(STATE.baseline);
    STATE.profile.experience = 'Beginner'; STATE.profile.goal = 'lose';
    STATE.profile.gear = ['bar', 'bench', 'dip'];
    STATE.baseline = { date: todayISO(), score: 22, level: 'Beginner', testCount: 8,
      maxes: { plank: 38, side: 22, hollow: 18, lower: 7, push: 11, pull: 3, squat: 20, dyn: 20 } };
    STATE.reassess = {}; STATE.adapt = 1; STATE.exAdapt = {};
    /* L-Sit (was hardness 1.6) and Bent-Knee Dragon Flag (1.7) are the two
       hardest movements in the catalogue. hardness means "fraction of your
       anchor max for one working set — higher is EASIER", both have no anchor
       so nobody calibrated them, and both got a high number. The gate written
       to stop exactly this (`h >= 1.0` for a beginner) waved them through, and
       an ungated fallback would have anyway. Driven: 40 appearances each,
       first at session 2. */
    o.hardMoves = [];
    let worst = 0, worstDesc = '';
    for (let p = 0; p < 378; p++) {
      const s2 = buildSession(p);
      [...s2.main, s2.finisher].filter(Boolean).forEach(m => {
        if (['lsit', 'dragonflag'].includes(m.exId)) o.hardMoves.push(p + ':' + m.exId);
      });
    }
    // and no working set may exceed the athlete's own tested single
    const mx = currentMaxes(0);
    for (let p = 0; p < 42; p++) {
      const s2 = buildSession(p);
      [...s2.main, s2.finisher].filter(Boolean).forEach(m => {
        const ex = EX[m.exId]; if (!ex || !ex.anchor || m.unit !== 'reps') return;
        const cap = mx[ex.anchor] * (ex.hardness || 1);
        if (cap > 0 && m.target / cap > worst) { worst = m.target / cap; worstDesc = `${m.exId} ${m.sets}x${m.target} vs ${cap.toFixed(1)}`; }
      });
    }
    o.worstRatio = +worst.toFixed(2); o.worstDesc = worstDesc;
    // Pull Day must contain a pull
    o.rowOpensOnARow = !['superman', 'swimmer'].includes(LADDERS.rowL[0]);
    o.bicepProtected = true;   // asserted via goalSlots below
    /* Owning a trainer is no longer enough to be programmed one. A bike is the
       least portable thing an athlete owns, so jumping jacks lead and the ride
       is what you opt into — CHOOSING the bike still replaces about half the
       jumping, not none and not all. */
    const jumps = (g, mode) => { STATE.profile.gear = g; STATE.nutrition.cardioMode = mode; let j = 0, b = 0;
      for (let p = 0; p < 42; p++) { const s2 = buildSession(p);
        [...s2.main, s2.finisher].filter(Boolean).forEach(m => {
          if (m.exId === 'bike') b += m.sets; else if ((EX[m.exId] || {}).region === 'cardio') j += m.sets; }); }
      return { j, b }; };
    const noBike = jumps(['bar', 'bench', 'dip'], 'jacks');
    const ownsNotChosen = jumps(['bar', 'bench', 'dip', 'bike'], 'jacks');
    const withBike = jumps(['bar', 'bench', 'dip', 'bike'], 'bike');
    o.jumpBefore = noBike.j; o.jumpAfter = withBike.j; o.bikeSets = withBike.b;
    o.bikeUnchangedWithoutTrainer = noBike.b === 0;
    o.ownsButDidNotChoose = ownsNotChosen.b === 0 && ownsNotChosen.j === noBike.j;
    o.roughlyHalf = withBike.j < noBike.j * 0.75 && withBike.j > 0;
    STATE.nutrition.cardioMode = 'jacks';
    o.phase1 = PHASE1_CYCLES;
    o.validator = validateData().length;
    STATE.profile = JSON.parse(realP); STATE.baseline = JSON.parse(realB);
    return o;
  });
  t.eq('a beginner is never handed an L-sit or a dragon flag', coach.hardMoves, []);
  t.ok('no working set exceeds the athlete\'s own tested single',
    coach.worstRatio <= 1.01, { ratio: coach.worstRatio, worst: coach.worstDesc });
  t.ok('the row ladder opens on an actual row, not a back extension', coach.rowOpensOnARow, coach);
  t.ok('owning a trainer alone does not put the bike in the programme', coach.ownsButDidNotChoose, coach);
  t.ok('an athlete who CHOOSES the bike rides instead of jumping, for about half of it', coach.roughlyHalf,
    { before: coach.jumpBefore, after: coach.jumpAfter, bike: coach.bikeSets });
  t.ok('and without a trainer nothing changes', coach.bikeUnchangedWithoutTrainer, coach);
  t.eq('full-body work starts after one block, not two', coach.phase1, 1);
  t.eq('the validator is still clean', coach.validator, 0);

  // ---- the app stops promising a six-week six-pack -------------------------
  const honest = await page.evaluate(() => {
    go('guide');
    const h = document.querySelector('#v-guide').innerHTML;
    return {
      dropped: !/substantial visible results in 6 weeks/.test(h),
      saysMonths: /6–9 months/.test(h),
      saysTapeFirst: /3–4 weeks/.test(h),
      noSpotReduction: !/flattens the waist|cinches the waist|carves the waistline/.test(document.body.innerHTML),
    };
  });
  t.ok('the six-week claim is gone', honest.dropped, honest);
  t.ok('replaced with the real timeline', honest.saysMonths, honest);
  t.ok('and what to actually watch first', honest.saysTapeFirst, honest);
  t.ok('spot-reduction language is out of the exercise copy', honest.noSpotReduction, honest);

  // ---- the handstand tells you how to get down -----------------------------
  const hs = await page.evaluate(() => ({
    noKick: !/Kick up to a handstand|Kick into a wall handstand/.test(JSON.stringify(EX.wallhandstand) + JSON.stringify(EX.hspushup)),
    hasBailout: /walk the feet back down|turn your chest/i.test(EX.wallhandstand.steps.join(' ')),
    warnsKicking: EX.wallhandstand.mistakes.some(m => /kicking up/i.test(m)),
    dipWarnsShoulder: EX.benchdip.mistakes.some(m => /below parallel/i.test(m)),
  }));
  t.ok('neither handstand entry tells you to kick up', hs.noKick, hs);
  t.ok('and one of them tells you how to come down', hs.hasBailout, hs);
  t.ok('kicking up is listed as a mistake', hs.warnsKicking, hs);
  t.ok('the bench dip warns about the depth that hurts people', hs.dipWarnsShoulder, hs);

  // ---- every ladder is now genuinely ordered, and checked ------------------
  const lad = await page.evaluate(() => {
    const o = { violations: [], unanchoredRungs: 0, total: 0 };
    Object.keys(LADDERS).forEach(l => {
      const a = LADDERS[l];
      for (let i = 0; i < a.length; i++) {
        o.total++;
        if (!(EX[a[i]] || {}).anchor) o.unanchoredRungs++;
        if (i && EX[a[i]].hardness > EX[a[i - 1]].hardness)
          o.violations.push(`${l}: ${a[i]}(${EX[a[i]].hardness}) after ${a[i-1]}(${EX[a[i-1]].hardness})`);
      }
    });
    /* The check used to require BOTH rungs to share an anchor, so every
       anchor:null rung was invisible — most of the cardio, plank, rotation and
       inverted work. Eleven ladders climbed backwards unreported, which is how
       an L-Sit rated "easier than a knee plank" survived. */
    const keep = EX.wallhandstand.hardness; EX.wallhandstand.hardness = 1.6;
    const ce = console.error; console.error = () => {};
    try { o.catchesUnanchored = validateData().some(e => /wallhandstand/.test(e)); }
    finally { console.error = ce; EX.wallhandstand.hardness = keep; }
    o.everyRungHasHardness = Object.keys(LADDERS).every(l => LADDERS[l].every(k => EX[k] && EX[k].hardness > 0));
    return o;
  });
  t.ok('no ladder gets easier as it climbs', lad.violations.length === 0, lad.violations.slice(0, 6));
  t.ok('and most rungs are unanchored, so this was the blind spot', lad.unanchoredRungs > 30, lad);
  t.ok('the validator now catches an unanchored rung going backwards', lad.catchesUnanchored, lad);
  t.ok('every rung carries a hardness', lad.everyRungHasHardness, lad);

  // ---- tight space -----------------------------------------------------------
  const space = await page.evaluate(() => {
    const o = {}, realP = JSON.stringify(STATE.profile), realB = JSON.stringify(STATE.baseline);
    STATE.baseline = { date: todayISO(), score: 40, level: 'Intermediate', testCount: 8,
      maxes: { plank: 70, side: 45, hollow: 40, lower: 14, push: 26, pull: 9, squat: 40, dyn: 45 } };
    STATE.reassess = {}; STATE.adapt = 1; STATE.exAdapt = {};
    const HUNGRY = Object.keys(SPACE_SWAP);
    const scan = () => { const hits = {};
      for (let p = 0; p < 378; p++) { const s2 = buildSession(p);
        [...s2.main, s2.finisher].filter(Boolean).forEach(m => {
          if (HUNGRY.includes(m.exId)) hits[m.exId] = (hits[m.exId] || 0) + 1; }); }
      return hits; };
    STATE.profile.tightSpace = false; o.full = scan();
    o.fullHasThem = Object.keys(o.full).length > 0;
    STATE.profile.tightSpace = true; o.tight = scan();
    o.tightHasNone = Object.keys(o.tight).length === 0;
    // the program must still be a program, not a shorter one
    const n = p => { const s2 = buildSession(p); return [...s2.main, s2.finisher].filter(Boolean).length; };
    STATE.profile.tightSpace = false; const a = [0, 40, 120, 300].map(n);
    STATE.profile.tightSpace = true; const b = [0, 40, 120, 300].map(n);
    o.sameLength = JSON.stringify(a) === JSON.stringify(b);
    // and every substitute must be a real, non-swapped exercise
    o.badTargets = Object.keys(SPACE_SWAP).filter(k => !EX[SPACE_SWAP[k]] || SPACE_SWAP[SPACE_SWAP[k]]);
    o.stillPresses = (() => { let press = 0;
      for (let p = 0; p < 84; p++) { const s2 = buildSession(p);
        [...s2.main, s2.finisher].filter(Boolean).forEach(m => {
          if ((EX[m.exId] || {}).region === 'chest' || (EX[m.exId] || {}).region === 'shoulders') press++; }); }
      return press; })();
    o.offByDefault = (STATE.profile.tightSpace = false, !tightSpace());
    STATE.profile = JSON.parse(realP); STATE.baseline = JSON.parse(realB);
    return o;
  });
  t.ok('a full room still gets the handstand and travelling work', space.fullHasThem, space.full);
  t.ok('a tight room gets none of it, across all 378 sessions', space.tightHasNone, space.tight);
  t.ok('and the sessions are the same length, not shorter', space.sameLength, space);
  t.ok('every substitute exists and is not itself swapped away', space.badTargets.length === 0, space.badTargets);
  t.ok('a tight room still gets real pressing work', space.stillPresses > 20, space);
  t.ok('the setting is off by default', space.offByDefault, space);

  // ---- what you actually did, not what you were asked -----------------------
  const actual = await page.evaluate(() => {
    const o = {};
    STATE.progressPtr = 0; STATE.logs = {}; STATE.prs = {}; STATE.adapt = 1;
    const sess = buildSession(0), m = sess.main[0];
    o.target = m.target;
    for (let i = 0; i < m.sets; i++) toggleSet(m.exId, i);
    o.asksOnLastSet = !!document.querySelector('#ac-n');
    o.prefilledWithTarget = +document.querySelector('#ac-n').value === m.target;
    document.querySelector('#ac-n').value = Math.round(m.target * 0.7);
    saveActual(m.exId);
    const st = STATE.logs[0].ex[m.exId];
    o.stored = st.actual;
    /* STATE.prs used to store m.target — the PRESCRIBED number — so the
       Personal Records card and the Strength Standards graded the athlete on
       his own prescriptions, and a gold PR badge appeared for every exercise
       completed at its highest-ever prescription, achieved or not. */
    o.prIsWhatWasDone = STATE.prs[m.exId] === st.actual && STATE.prs[m.exId] !== m.target;
    o.ratio = +actualRatio().toFixed(2);
    /* And the only thing that could push back on next week's load was one
       three-way feel chip: grind out 70% and tap "just right", and adapt still
       climbed. */
    const before = STATE.adapt;
    commitSession('easy');
    o.easyAfterShortfallStillEases = STATE.adapt < before;
    // hitting the target and calling it easy still adds load
    STATE.progressPtr = 1; STATE.adapt = 1;
    const s2 = buildSession(1), m2 = s2.main[0];
    for (let i = 0; i < m2.sets; i++) toggleSet(m2.exId, i);
    if (document.querySelector('#ac-n')) { document.querySelector('#ac-n').value = m2.target; saveActual(m2.exId); }
    const b2 = STATE.adapt; commitSession('easy');
    o.easyOnTargetStillAdds = STATE.adapt > b2;
    // skipping the question must not corrupt anything
    STATE.progressPtr = 2;
    const s3 = buildSession(2), m3 = s3.main[0];
    for (let i = 0; i < m3.sets; i++) toggleSet(m3.exId, i);
    saveActual(m3.exId, null);
    /* closeSheet() clears the markup on a 400 ms timer, so checking for the
       node synchronously tests the animation, not the behaviour. Check the
       state it was supposed to leave behind. */
    o.skipSafe = STATE.logs[2].ex[m3.exId].actualSkipped === 1
      && isFinite(STATE.prs[m3.exId] || 0) && (STATE.prs[m3.exId] || 0) > 0;
    // a corrupt actual from an import is repaired
    STATE.logs[0].ex[Object.keys(STATE.logs[0].ex)[0]].actual = 'lots';
    normalizeState();
    o.corruptRepaired = Object.values(STATE.logs[0].ex).every(x => x.actual === undefined || typeof x.actual === 'number');
    STATE.logs = {}; STATE.prs = {}; STATE.progressPtr = 0; STATE.adapt = 1; save();
    return o;
  });
  t.ok('finishing an exercise asks what you actually got', actual.asksOnLastSet, actual);
  t.ok('pre-filled with the target, so accepting is one tap', actual.prefilledWithTarget, actual);
  t.ok('a personal record is what you did, not what you were asked', actual.prIsWhatWasDone, actual);
  t.ok('falling short eases the load even if you call it easy', actual.easyAfterShortfallStillEases, actual);
  t.ok('but hitting the target and calling it easy still adds load', actual.easyOnTargetStillAdds, actual);
  t.ok('skipping the question is safe', actual.skipSafe, actual);
  t.ok('a corrupt figure from an import is repaired', actual.corruptRepaired, actual);

  // ---- sticking with it ------------------------------------------------------
  const stick = await page.evaluate(() => {
    const o = {}, n = nut();
    // the weight chart shows a trend, not the noise
    const realM = JSON.stringify(STATE.measurements);
    const base = new Date(); base.setDate(base.getDate() - 60);
    STATE.measurements = [];
    for (let i = 0; i < 20; i++) { const d = new Date(base); d.setDate(d.getDate() + i * 3);
      STATE.measurements.push({ date: localISO(d), weight: 88 - i * 0.15 + (i % 2 ? 1.1 : -1.1), waist: 96 }); }
    const html = weightChartHTML();
    o.saysAveraged = /7-day average/.test(html);
    o.showsSpotToo = /actual reading/.test(html);
    /* Assert the SMOOTHING, not the label. The first version of this checked
       only for the words "7-day average" in the markup — a static string that
       stayed true when the averaging was removed entirely. */
    /* DATED rows, because the window is days rather than readings — a bare
       array cannot say how far apart the weigh-ins were, which is the whole
       thing v498 fixed. Daily dates put seven readings in a seven-day window,
       so these three assertions are byte-identical to what they measured
       before, on the athlete the smoothing was written for. */
    const spikyV = [80, 90, 80, 90, 80, 90, 80, 90];
    const spiky = spikyV.map((v, i) => {
      const d = new Date(2026, 0, 3); d.setDate(d.getDate() + i);
      return { date: localISO(d), v };
    });
    const sm = trailingMeanDays(spiky, 7).vals;
    /* Compare the SETTLED part — once the window is full. The early points are
       averages of fewer readings by definition (sm[0] is just raw[0]), so
       including them measures the warm-up of the filter, not the filter. */
    const settled = sm.slice(6);
    o.flattensASpike = (Math.max(...settled) - Math.min(...settled))
      < (Math.max(...spikyV) - Math.min(...spikyV)) / 4;
    o.keepsTheLevel = Math.abs(sm[sm.length - 1] - 85) < 1.5;
    o.firstPointUnchanged = sm[0] === spikyV[0];
    /* And the CHART must use it. Testing trailingMeanDays() alone passed happily
       when weightChartHTML() stopped calling it — the function still existed
       and still worked. The "Now" figure is rendered from the plotted series,
       so it distinguishes the two. */
    const rawVals = STATE.measurements.map(mm => r1(weightShow(mm.weight)));
    const smVals = trailingMeanDays(
      STATE.measurements.map((mm, i) => ({ date: mm.date, v: rawVals[i] })), 7).vals;
    const rawLast = rawVals[rawVals.length - 1], smLast = smVals[smVals.length - 1];
    o.seriesDiffer = rawLast !== smLast;           // guard: otherwise the check is vacuous
    o.chartPlotsSmoothed = html.includes('Now ' + smLast) && !html.includes('Now ' + rawLast);
    STATE.measurements = JSON.parse(realM);
    /* One forgotten day used to end a 60-day streak permanently: grace was a
       single token for the whole backward walk, not an allowance per week. */
    const realD = JSON.stringify(n.days);
    n.days = {};
    for (let i = 0; i < 40; i++) { const d = new Date(); d.setDate(d.getDate() - i);
      const bad = (i === 9 || i === 25);
      n.days[localISO(d)] = { water: 0, habits: bad ? {} : { protein: 1, water: 1, sleep: 1, steps: 1 } }; }
    o.streakSurvivesTwoBadDays = nutritionStreak() > 25;
    n.days = JSON.parse(realD);
    /* drifting: opens with no training offers the short version. Seven days of
       opens, not three — the seeded athlete rests two days a week, and a
       three-day window straddles one of them on two weekdays in seven, so the
       old seed passed or failed by the day the suite happened to run. */
    const realO = STATE._opens; STATE._opens = {};
    for (let i = 0; i < 7; i++) { const d = new Date(); d.setDate(d.getDate() - i); STATE._opens[localISO(d)] = 1; }
    STATE.logs = {}; STATE.quickLog = {};
    o.driftDetected = driftingDays() >= 3 && /5-minute/.test(driftBanner());
    STATE.quickLog[todayISO()] = 1;
    o.trainingClearsIt = driftingDays() === 0 && driftBanner() === '';
    STATE.quickLog = {}; STATE._opens = realO || {};
    // and the app can say you are done
    const t2 = nutToday(); t2.habits = { protein: 1, water: 1 };
    STATE.quickLog[todayISO()] = 1;
    o.saysDone = minimumDayMet() && /that is today done/i.test(doneForTodayHTML());
    t2.habits = {}; STATE.quickLog = {};
    o.quietOtherwise = !minimumDayMet() && doneForTodayHTML() === '';
    save();
    return o;
  });
  t.ok('the weight chart plots a 7-day average', stick.saysAveraged, stick);
  t.ok('and the averaging actually flattens a spike', stick.flattensASpike, stick);
  t.ok('without shifting the level it is averaging', stick.keepsTheLevel, stick);
  t.ok('the first reading is itself, not an average of nothing', stick.firstPointUnchanged, stick);
  t.ok('the seeded data is noisy enough for this check to mean something', stick.seriesDiffer, stick);
  t.ok('and the chart plots the smoothed series, not the raw one', stick.chartPlotsSmoothed, stick);
  t.ok('and still shows today\'s real number', stick.showsSpotToo, stick);
  t.ok('two bad days in six weeks do not wipe the streak', stick.streakSurvivesTwoBadDays, stick);
  t.ok('three opens without training offers the 5-minute version', stick.driftDetected, stick);
  t.ok('and training clears it', stick.trainingClearsIt, stick);
  t.ok('the app says when the day is done', stick.saysDone, stick);
  t.ok('and stays quiet when it is not', stick.quietOtherwise, stick);

  // ---- a rest day is not a missed session (v347) ---------------------------
  /* Reported from the phone: "Wednesday is set as one of my rest days, but it
     says it has been 2 days since I trained." Both banners counted CALENDAR
     days. The app already stored the schedule (profile.days) and the logged
     rest days (STATE.restDays) and neither banner asked for either. */
  const rday = await page.evaluate(() => {
    const o = {};
    const realDays = STATE.profile.days.slice(), realLogs = STATE.logs,
          realQ = STATE.quickLog, realR = STATE.restDays, realO = STATE._opens,
          realC = STATE.comeback;
    const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };
    const dow = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getDay(); };
    const ALL = [0, 1, 2, 3, 4, 5, 6];
    /* Every case builds its own state — what the case before left behind is
       not a contract, and the weekday the suite runs on is not one either, so
       the schedule is written relative to TODAY rather than hardcoded. */
    const reset = () => { STATE.logs = {}; STATE.quickLog = {}; STATE.restDays = {};
                          STATE._opens = {}; STATE.comeback = null; };

    // the report itself: trained two days ago, yesterday was a day he picked off
    reset();
    STATE.profile.days = ALL.filter(d => d !== dow(1));
    STATE.quickLog[iso(2)] = 1;
    o.calendarGapIsTwo = daysSinceTrained() === 2;   // guard: the old number really is 2
    o.missedNothing = gapSince().missed === 0;
    o.oneRestDayInTheGap = gapSince().off === 1;
    o.silentAfterARestDay = catchUpBanner() === '';

    // floor: the same two-day gap with no rest day in it IS a missed session
    reset();
    STATE.profile.days = ALL.slice();
    STATE.quickLog[iso(2)] = 1;
    o.floorSameGapStillFires = gapSince().missed === 1 && catchUpBanner() !== '';

    // a real lay-off fires, and counts SESSIONS rather than days
    reset();
    STATE.profile.days = ALL.slice();
    STATE.quickLog[iso(3)] = 1;
    const h = catchUpBanner();
    o.missedTwo = gapSince().missed === 2;
    o.namesSessions = /2 training days since your last session/.test(h);
    o.dropsTheDayCount = !/it's been/.test(h);
    o.noRestNoteWhenNoneWereRested = !/count against you/.test(h);

    // a HAND-LOGGED rest day counts as rest even when the schedule says train
    reset();
    STATE.profile.days = ALL.slice();
    STATE.quickLog[iso(3)] = 1;
    STATE.restDays[iso(1)] = true; STATE.restDays[iso(2)] = true;
    o.loggedRestCounts = gapSince().missed === 0 && catchUpBanner() === '';

    // when rest days really were skipped, the banner names them
    reset();
    STATE.profile.days = ALL.filter(d => d !== dow(1));
    STATE.quickLog[iso(3)] = 1;
    o.restNoteMissedOne = gapSince().missed === 1;
    o.restNoteAppears = /Your 1 rest day does not count against you/.test(catchUpBanner());

    // trained today: there is nothing to welcome anybody back from
    reset();
    STATE.profile.days = ALL.slice();
    STATE.quickLog[todayISO()] = 1;
    o.quietWhenTrainedToday = gapSince().missed === 0 && catchUpBanner() === '';

    /* Drift: a rest day is transparent. It is not drift, and a rest day he
       never opened must not END the run either — the old code broke on the
       first unopened day and stopped counting at 1. */
    reset();
    STATE.profile.days = ALL.filter(d => d !== dow(1));
    for (let i = 0; i < 7; i++) if (i !== 1) STATE._opens[iso(i)] = 1;
    o.driftSkipsRestAndKeepsGoing = driftingDays() === 6;
    const h3 = driftBanner();
    o.driftStillFires = /5-minute/.test(h3);
    o.driftNamesTheCount = /6 training days here/.test(h3);

    // and training today clears it even when today itself is a rest day
    reset();
    STATE.profile.days = ALL.filter(d => d !== dow(0));
    for (let i = 0; i < 7; i++) STATE._opens[iso(i)] = 1;
    STATE.quickLog[todayISO()] = 1;
    o.trainingClearsDriftOnARestDay = driftingDays() === 0 && driftBanner() === '';

    /* A PAIN STOP IS TRANSPARENT TO DRIFT TOO. The athlete opened the app on
       that day — starting the session is how the stop happened — so `_opens`
       carries it and this banner counted it as a day "none of them trained".
       Same treatment as a logged rest day: it neither counts nor breaks. */
    reset(); STATE.runs = [];
    STATE.profile.days = ALL.slice();
    for (let i = 0; i < 7; i++) STATE._opens[iso(i)] = 1;
    o.driftAllSevenWithoutIt = driftingDays() === 7;        // guard: the day really was counted
    STATE.logs = { 5: { date: iso(1), ex: {}, done: false, stoppedForPain: iso(1) } };
    o.driftSkipsThePainStop = driftingDays() === 6;
    const h4 = driftBanner();
    o.driftStillFiresOverAPainStop = /5-minute/.test(h4);
    o.driftCountExcludesThePainStop = /6 training days here/.test(h4);
    STATE.logs = {};

    /* One reader for the schedule. An absent list means "not chosen", which is
       every day; isTrainingDay()'s own `|| []` read it as NO training days and
       silently killed the evening reminder for ever. */
    reset();
    delete STATE.profile.days;
    o.absentScheduleIsEveryDay = scheduledDays().length === 7 && isTrainingDay() === true;

    STATE.profile.days = realDays; STATE.logs = realLogs; STATE.quickLog = realQ;
    STATE.restDays = realR; STATE._opens = realO; STATE.comeback = realC;
    save();
    return o;
  });
  t.ok('guard: the calendar gap over a rest day really is two days', rday.calendarGapIsTwo, rday);
  t.ok('guard: and that gap really did contain one rest day', rday.oneRestDayInTheGap, rday);
  t.ok('a scheduled rest day is not a missed session', rday.missedNothing, rday);
  t.ok('so the welcome-back banner stays quiet the morning after one', rday.silentAfterARestDay, rday);
  t.ok('floor: the same gap with no rest day in it still fires', rday.floorSameGapStillFires, rday);
  t.ok('a real lay-off counts the sessions missed', rday.missedTwo, rday);
  t.ok('and the banner names training days, not calendar days', rday.namesSessions, rday);
  t.ok('and no longer says "it\'s been N days"', rday.dropsTheDayCount, rday);
  t.ok('a hand-logged rest day counts as rest too', rday.loggedRestCounts, rday);
  t.ok('guard: the rest-note case really did miss one session', rday.restNoteMissedOne, rday);
  t.ok('and the banner says the rest day did not count against him', rday.restNoteAppears, rday);
  t.ok('floor: with nothing rested the banner does not mention rest days', rday.noRestNoteWhenNoneWereRested, rday);
  t.ok('trained today, nothing to welcome back from', rday.quietWhenTrainedToday, rday);
  t.ok('drift skips a rest day and keeps counting past it', rday.driftSkipsRestAndKeepsGoing, rday);
  t.ok('GUARD: without a pain stop every one of the seven days is counted', rday.driftAllSevenWithoutIt, rday);
  t.ok('drift skips a pain stop and keeps counting past it (v493)', rday.driftSkipsThePainStop, rday);
  t.ok('and the drift banner still fires over one', rday.driftStillFiresOverAPainStop, rday);
  t.ok('naming a count that leaves the pain stop out', rday.driftCountExcludesThePainStop, rday);
  t.ok('floor: drift still offers the 5-minute version', rday.driftStillFires, rday);
  t.ok('and the drift banner names the count it measured', rday.driftNamesTheCount, rday);
  t.ok('training today clears drift even on a rest day', rday.trainingClearsDriftOnARestDay, rday);
  t.ok('an absent schedule means every day, not no days', rday.absentScheduleIsEveryDay, rday);

  // ---- warm-ups honour the injury flags, and rests survive a sleeping phone --
  const flow = await page.evaluate(() => {
    const o = {}, real = STATE.profile.limitations;
    STATE.profile.limitations = ['lowback'];
    /* Flow items carry a NAME, not an exId — checking `it.exId` matched nothing
       and passed whether or not the filter did anything at all. */
    const names = f => f.map(it => it.n);
    o.warmNames = names(safeFlow(WARMUP_FLOW));
    o.coolNames = names(safeFlow(COOLDOWN_FLOW));
    o.warmRisky = o.warmNames.filter(n2 => (FLOW_RISK[n2] || []).includes('lowback')).length;
    o.coolRisky = o.coolNames.filter(n2 => (FLOW_RISK[n2] || []).includes('lowback')).length;
    o.actuallyRemovedSome = o.warmNames.length < WARMUP_FLOW.length && o.coolNames.length < COOLDOWN_FLOW.length;
    o.keptTheSafeOnes = o.coolNames.includes("Child's Pose") && o.coolNames.includes('Deep Breathing');
    STATE.profile.limitations = [];
    o.unfilteredUntouched = safeFlow(WARMUP_FLOW).length === WARMUP_FLOW.length;
    STATE.profile.limitations = real;
    // a rest timer must not lose time while the phone is asleep
    openPlayer(); plEnterRest(90, 'set');
    o.hasDeadline = !!PLAYER.deadline;
    PLAYER.deadline = monoNow() + 29500;   // as if 60s passed while frozen; half a second off the boundary, where rounding cannot read 31
    plTickRest();
    o.catchesUp = PLAYER.remain <= 30;
    // +15s still works
    const b = PLAYER.remain; playerAddRest(); plTickRest();
    o.addRestWorks = PLAYER.remain > b;
    // and pausing does not let it expire
    plEnterRest(60, 'set');
    playerToggle(); PLAYER.pauseAt = monoNow() - 40000; playerToggle();
    plTickRest();
    o.pauseHoldsRest = PLAYER.remain > 15;
    playerQuit();
    return o;
  });
  t.eq('a flagged low back gets no risky warm-up move', flow.warmRisky, 0);
  t.ok('and something was actually removed', flow.actuallyRemovedSome, flow);
  t.ok('while the safe stretches stay', flow.keptTheSafeOnes, flow);
  t.eq('nor a risky cool-down move', flow.coolRisky, 0);
  t.ok('with nothing flagged the flow is untouched', flow.unfilteredUntouched, flow);
  t.ok('the rest timer is anchored to the clock', flow.hasDeadline, flow);
  t.ok('so it catches up after the phone sleeps', flow.catchesUp, flow);
  t.ok('+15s still adds time', flow.addRestWorks, flow);
  t.ok('and pausing does not let the rest expire', flow.pauseHoldsRest, flow);

  // ---- a timed WORK hold (plank, hollow, etc.) must not lose time either —
  // the same throttling fix plEnterRest/plTickRest already carry, extended to
  // plEnterWork/plTickHold, which had none of it.
  const hold = await page.evaluate(() => {
    const o = {};
    openPlayer();
    const idx = PLAYER.items.findIndex(m => m.unit === 'time');
    if (idx < 0) { playerQuit(); return { skip: true }; }
    PLAYER.i = idx; PLAYER.s = 0; plEnterWork();
    o.hasDeadline = !!PLAYER.deadline;
    o.total = PLAYER.total;
    if (o.total < 8) { playerQuit(); return { skip: true, tooShort: o.total }; }   // needs headroom below "5s left"
    // as if most of the hold passed while the phone was frozen — 5s left on the
    // clock, same shape as the existing plTickRest check two blocks up
    PLAYER.deadline = monoNow() + 4500;   // off the whole-second boundary, where rounding cannot read 6
    plTickHold();
    o.catchesUp = PLAYER.remain <= 5 && PLAYER.remain < o.total - 1;
    playerQuit();
    return o;
  });
  if (hold.skip) t.fail('no timed exercise (with enough headroom) available to drive the hold-timer check', hold);
  else {
    t.ok('the work-phase hold timer is anchored to the clock too', hold.hasDeadline, hold);
    t.ok('so a backgrounded hold catches up instead of drifting', hold.catchesUp, hold);
  }

  // ---- a 'gain' goal must not read a bulking athlete's own numbers backwards
  {
    const r = await page.evaluate(() => {
      const realProfile = JSON.stringify(STATE.profile);
      const realWeightKg = nut().weightKg;
      const o = {};
      nut().weightKg = 68;   // ~150 lb, fixed regardless of whatever the seed carries
      /* The subject here is the DIRECTION, and the figures written below are
         POUNDS. v447 made the brief speak the athlete's own unit, so on the
         seeded metric athlete "160" is spoken as 73 kilograms and this block
         failed on correct code. Pin the unit the figures are in; suite 10
         covers the metric side and the agreement between the two surfaces. */
      STATE.profile.unit = 'in';
      STATE.profile.goal = 'gain'; STATE.profile.goalWeightLb = 160;
      const missionGain = briefSegments().find(s => s.title === 'Your mission').say;
      STATE.profile.goal = 'lose'; STATE.profile.goalWeightLb = 140;
      const missionLose = briefSegments().find(s => s.title === 'Your mission').say;
      nut().weightKg = realWeightKg;
      STATE.profile = JSON.parse(realProfile);
      return {
        gainSaysUp: /up to 160/.test(missionGain),
        gainNotBackwards: !/outstanding/i.test(missionGain),
        loseSaysDown: /down to 140/.test(missionLose),
        gainNotDown: !/down to/.test(missionGain),
        loseNotUp: !/\bup to/.test(missionLose),
        missionGain, missionLose,
      };
    });
    t.ok('a gain-goal athlete below target is told to go UP toward it', r.gainSaysUp, r);
    t.ok('not congratulated for being short of a weight-GAIN goal', r.gainNotBackwards, r);
    t.ok('a lose-goal athlete above target is still told to go down (unchanged)', r.loseSaysDown, r);
    t.ok('and the two directions are never both spoken', r.gainNotDown && r.loseNotUp, r);
  }

  // ---- the weight-trend chart colors "good" relative to the actual goal direction
  {
    const r = await page.evaluate(() => {
      const realM = JSON.stringify(STATE.measurements);
      const realProfile = JSON.stringify(STATE.profile);
      const base = new Date(); base.setDate(base.getDate() - 9);
      STATE.measurements = [];
      for (let i = 0; i < 10; i++) {
        const d = new Date(base); d.setDate(d.getDate() + i);
        STATE.measurements.push({ date: localISO(d), weight: 70 + i * 0.3, waist: 90 });   // rising trend
      }
      STATE.profile.goal = 'gain';
      const htmlGain = weightChartHTML();
      STATE.profile.goal = 'lose';
      const htmlLose = weightChartHTML();
      STATE.measurements = JSON.parse(realM);
      STATE.profile = JSON.parse(realProfile);
      return {
        gainRisingIsGreen: htmlGain.includes('▲') && htmlGain.includes('color:var(--green)'),
        loseRisingIsMuted: htmlLose.includes('▲') && htmlLose.includes('color:var(--muted)') && !htmlLose.includes('color:var(--green)'),
      };
    });
    t.ok('a rising trend reads GREEN for a gain goal', r.gainRisingIsGreen, r);
    t.ok('the SAME rising trend reads muted (not green) for a lose goal', r.loseRisingIsMuted, r);
  }

  // ---- the in-app waist-goal editor enforces the same bound onboarding already does
  {
    const r = await page.evaluate(() => {
      const real = STATE.profile.goalWaist;
      const o = {};
      setWaistGoal();
      document.querySelector('#g-waist').value = '9999';
      saveWaistGoal();
      o.rejectedAbsurd = STATE.profile.goalWaist === real;
      setWaistGoal();
      document.querySelector('#g-waist').value = STATE.profile.unit === 'in' ? '34' : '86';
      saveWaistGoal();
      o.acceptedPlausible = STATE.profile.goalWaist > 0 && STATE.profile.goalWaist !== real;
      STATE.profile.goalWaist = real; save();
      return o;
    });
    t.ok('an absurd waist goal (9999) is rejected, not stored', r.rejectedAbsurd, r);
    t.ok('a plausible waist goal still saves', r.acceptedPlausible, r);
  }

  // ---- the history list no longer pays for a full buildSession() per row
  {
    const r = await page.evaluate(() => {
      // a synthetic but realistic completed log — real items, decoupled from
      // whatever the earlier blocks in this file left in STATE.logs
      const p = STATE.progressPtr;
      const built = buildSession(p);
      const items = [...built.main, built.finisher].filter(Boolean);
      const realLog = STATE.logs[p];
      STATE.logs[p] = { done: true, items, ex: {}, completedAt: todayISO(), feel: 'ok' };

      const real = buildSession; let calls = 0;
      buildSession = function (...a) { calls++; return real.apply(this, a); };
      const cheap = sessionStats(p);
      const cheapCalls = calls;
      const full = sessionStats(p, true);
      const fullCalls = calls - cheapCalls;
      buildSession = real;

      if (realLog === undefined) delete STATE.logs[p]; else STATE.logs[p] = realLog;
      return {
        cheapCalls, fullCalls,
        cheapHasNoSess: !('sess' in cheap),
        fullHasSess: !!(full.sess && typeof full.sess.week === 'number'),
        sameCounts: cheap.exDone === full.exDone && cheap.setsDone === full.setsDone && cheap.exTotal === full.exTotal,
      };
    });
    t.eq('the history-list (cheap) path does not call buildSession() at all', r.cheapCalls, 0, r);
    t.eq('the detail (full) path calls it exactly once', r.fullCalls, 1, r);
    t.ok('the cheap path omits sess entirely rather than a half-built one', r.cheapHasNoSess, r);
    t.ok('the full path still returns a real sess object', r.fullHasSess, r);
    t.ok('both paths agree on the counts that matter to the list', r.sameCounts, r);
  }

  // ---- a flagged joint gets prep ADDED to the warm-up, not just risk removed
  const jointWarm = await page.evaluate(() => {
    const o = {}, real = STATE.profile.limitations;
    const names = f => f.map(it => it.n);

    STATE.profile.limitations = ['lowback'];
    const lowback = jointAwareWarmup(WARMUP_FLOW);
    o.lowbackAdds = names(lowback).includes('Spine Stability Prep');
    o.lowbackAfterBirdDog = names(lowback).indexOf('Spine Stability Prep') === names(lowback).indexOf('Bird Dog') + 1;
    o.lowbackSurvivesSafeFlow = names(safeFlow(lowback)).includes('Spine Stability Prep');
    o.lowbackNotDuplicated = names(jointAwareWarmup(lowback)).filter(n2 => n2 === 'Spine Stability Prep').length === 1;

    STATE.profile.limitations = ['shoulder'];
    o.shoulderAdds = names(jointAwareWarmup(WARMUP_FLOW)).includes('Shoulder Activation');
    STATE.profile.limitations = ['knee'];
    o.kneeAdds = names(jointAwareWarmup(WARMUP_FLOW)).includes('Knee Prep — Glute Bridge');

    // only ONE bonus slot, same as correctiveBonus() — the first flagged joint wins
    STATE.profile.limitations = ['shoulder', 'knee'];
    const both = names(jointAwareWarmup(WARMUP_FLOW));
    o.onlyFirstJointAdded = both.includes('Shoulder Activation') && !both.includes('Knee Prep — Glute Bridge');

    STATE.profile.limitations = [];
    o.noneFlaggedUnchanged = jointAwareWarmup(WARMUP_FLOW).length === WARMUP_FLOW.length;

    STATE.profile.limitations = real;
    return o;
  });
  t.ok('a flagged low back gets real spine prep added to the warm-up', jointWarm.lowbackAdds, jointWarm);
  t.ok('placed right after Bird Dog, the same-family movement it extends', jointWarm.lowbackAfterBirdDog, jointWarm);
  t.ok('and it is not itself flagged as risky for the joint it was added for', jointWarm.lowbackSurvivesSafeFlow, jointWarm);
  t.ok('running it twice does not add it twice', jointWarm.lowbackNotDuplicated, jointWarm);
  t.ok('a flagged shoulder gets shoulder activation added', jointWarm.shoulderAdds, jointWarm);
  t.ok('a flagged knee gets glute-bridge prep added', jointWarm.kneeAdds, jointWarm);
  t.ok('two flagged joints still add only one bonus item, same as correctiveBonus()', jointWarm.onlyFirstJointAdded, jointWarm);
  t.ok('with nothing flagged the warm-up is unchanged', jointWarm.noneFlaggedUnchanged, jointWarm);

  /* ---- onboarding's "mobility" question actually tunes the flow (v251) ----
     Labelled "tunes warm-up & cool-down" in the wizard, but until now the only
     thing STATE.profile.mobility touched was a sentence of encouragement
     above the flow — a promise in the UI with no code behind it, per this
     file's own note on that exact shape of defect. mobilityFlow() is the fix;
     confirm it actually lengthens holds for 'low' and leaves 'ok'/'good'
     (and the joint-aware addition) alone, rather than just existing. */
  const mob = await page.evaluate(() => {
    const o = {}, real = STATE.profile.mobility;
    const secsOf = f => f.map(it => it.secs);
    const beforeWarm = secsOf(WARMUP_FLOW), beforeCool = secsOf(COOLDOWN_FLOW);

    STATE.profile.mobility = 'low';
    o.warmupLonger = secsOf(mobilityFlow(WARMUP_FLOW)).every((s, i) => s === Math.round(beforeWarm[i] * 1.25));
    o.cooldownLonger = secsOf(mobilityFlow(COOLDOWN_FLOW)).every((s, i) => s === Math.round(beforeCool[i] * 1.25));
    // the joint-aware addition is built AFTER onboarding's mobility answer is
    // known, so it must also be scaled — not just the fixed WARMUP_FLOW array
    STATE.profile.limitations = ['lowback'];
    const withAdd = mobilityFlow(jointAwareWarmup(WARMUP_FLOW));
    const addedItem = withAdd.find(it => it.n === 'Spine Stability Prep');
    o.jointAddAlsoScaled = !!addedItem && addedItem.secs === Math.round(30 * 1.25);
    STATE.profile.limitations = [];
    // must not mutate the shared source arrays — a later unflagged athlete
    // reading WARMUP_FLOW/COOLDOWN_FLOW directly must still see the originals
    o.sourceUntouched = secsOf(WARMUP_FLOW).every((s, i) => s === beforeWarm[i]) &&
      secsOf(COOLDOWN_FLOW).every((s, i) => s === beforeCool[i]);

    STATE.profile.mobility = 'ok';
    o.averageUnchanged = secsOf(mobilityFlow(WARMUP_FLOW)).every((s, i) => s === beforeWarm[i]);
    STATE.profile.mobility = 'good';
    o.goodUnchanged = secsOf(mobilityFlow(COOLDOWN_FLOW)).every((s, i) => s === beforeCool[i]);

    STATE.profile.mobility = real;
    return o;
  });
  t.ok('a stiff athlete (mobility: low) gets 25% longer warm-up holds', mob.warmupLonger, mob);
  t.ok('and 25% longer cool-down holds, matching the UI\'s own "hold a little longer" promise', mob.cooldownLonger, mob);
  t.ok('the joint-aware warm-up addition is scaled too, not just the fixed array', mob.jointAddAlsoScaled, mob);
  t.ok('an average-mobility athlete sees the original warm-up durations', mob.averageUnchanged, mob);
  t.ok('a very-mobile athlete sees the original cool-down durations', mob.goodUnchanged, mob);
  t.ok('scaling does not mutate the shared WARMUP_FLOW source array', mob.sourceUntouched, mob);

  // ---- the food table knows what is in it ----------------------------------
  const food = await page.evaluate(() => {
    const o = {}, N = STATE.nutrition;
    const realD = N.diet, realA = N.allergens;
    /* Every food must be LISTED, including the ones with nothing to declare.
       An absent entry is the failure that let two recipes ship coconut to a
       tree-nut allergy with alg:[] — indistinguishable from a real all-clear. */
    o.untagged = FOODS.filter(f => !Array.isArray(FOOD_ALG[f[0]])).map(f => f[0]);
    o.orphanTags = Object.keys(FOOD_ALG).filter(n => FOOD_BY_NAME[n] === undefined);
    // molluscs and crustaceans are shellfish, which is a different allergy to fish
    o.shellfishRight = ['Prawns', 'Crab meat', 'Mussels', 'Scallops', 'Squid / calamari']
      .every(n => (FOOD_ALG[n] || []).includes('shellfish') && !(FOOD_ALG[n] || []).includes('fish'));
    o.finfishRight = ['Cod', 'Salmon fillet', 'Mackerel'].every(n => (FOOD_ALG[n] || []).includes('fish'));
    o.porkNotHalal = !foodDiets(FOODS[FOOD_BY_NAME['Pork loin']]).includes('halal');
    o.beefIsHalal = foodDiets(FOODS[FOOD_BY_NAME['Sirloin steak']]).includes('halal');
    // an unlisted food fails CLOSED
    o.unlistedHidden = !foodOk(['Mystery meat', 40, 200, '100 g', 'meat', 5, 100, 'g']);
    // no combination leaks, and the days still hit the target after substitution
    const combos = [['omnivore', []], ['vegan', []], ['vegetarian', ['egg']],
      ['pescatarian', ['dairy', 'soy', 'shellfish']], ['omnivore', ['treenut', 'peanut']],
      ['vegan', ['soy', 'treenut', 'peanut', 'gluten']]];
    o.leaks = []; o.unsafeDays = []; o.worstGap = 0;
    combos.forEach(([diet, alg]) => {
      N.diet = diet; N.allergens = alg;
      FOODS.filter(foodOk).forEach(f => {
        if ((FOOD_ALG[f[0]] || []).some(a => alg.includes(a))) o.leaks.push(diet + '/' + f[0]);
        if (!foodDiets(f).includes(diet)) o.leaks.push(diet + '/diet/' + f[0]);
      });
      const days = scaledDays(), T = refTargets();
      days.forEach(d => {
        d.meals.forEach(m => m.items.forEach(x => {
          const f = FOODS[FOOD_BY_NAME[x.name]];
          if (f && !foodOk(f)) o.unsafeDays.push(diet + '/' + x.name);
        }));
        o.worstGap = Math.max(o.worstGap, Math.abs(d.p - T.p));
      });
    });
    N.diet = realD; N.allergens = realA;
    return o;
  });
  t.ok('every food is tagged, including the clean ones', food.untagged.length === 0, food.untagged);
  t.ok('no tag refers to a food that does not exist', food.orphanTags.length === 0, food.orphanTags);
  t.ok('molluscs and crustaceans are shellfish, not fish', food.shellfishRight, food);
  t.ok('and finfish are fish', food.finfishRight, food);
  t.ok('pork is not halal', food.porkNotHalal, food);
  t.ok('but beef is', food.beefIsHalal, food);
  t.ok('an unlisted food is hidden, not served', food.unlistedHidden, food);
  t.ok('no diet or allergen combination leaks a food', food.leaks.length === 0, food.leaks.slice(0, 6));
  t.ok('and the seven days never serve one either', food.unsafeDays.length === 0, food.unsafeDays.slice(0, 6));
  t.ok('every day still lands on the protein target after substitution',
    food.worstGap <= 12, { worstGap: food.worstGap });

  /* ---- an anchor is replaced by an ANCHOR -------------------------------
     Closest protein-per-calorie alone is not enough. For a vegan with soy,
     tree-nut, peanut and gluten allergies the whole meat category is unsafe,
     so the sort fell through to "anywhere" and served Spinach in place of
     Turkey mince — and in place of Salmon — because spinach's ratio (13.3 g
     per 100 kcal) sits nearer turkey's (17.2) than any pulse's (7.8).
     It cannot self-correct: spinach is cat 'veg', so the day ends with no
     anchor, scaleDay()'s `anchorP>0` test fails, and the one dial that moves
     protein is dead — the day fell further behind the harder the target got.
     Read the day the app actually builds, not a replay of the sort: a replay
     would pass whether or not scaleDay() uses it. */
  {
    const r = await page.evaluate(() => {
      const N = STATE.nutrition;
      const realD = N.diet, realA = N.allergens;
      const catsOf = day => day.meals.flatMap(m => m.items.map(x => FOODS[x.i][4]));
      const namesOf = day => day.meals.flatMap(m => m.items.map(x => x.name));
      N.diet = 'omnivore'; N.allergens = [];
      const plain = scaleDay(REF_DAYS[10], 165, 2280);
      N.diet = 'vegan'; N.allergens = ['soy', 'treenut', 'peanut', 'gluten'];
      const hard = scaleDay(REF_DAYS[10], 165, 2280);
      N.diet = realD; N.allergens = realA;
      return {
        /* Guard: the day this block reasons about must really have anchors to
           lose, or every assertion below passes on nothing. */
        plainAnchors: catsOf(plain).filter(c => REF_ANCHOR_CATS.includes(c)).length,
        hardAnchors: catsOf(hard).filter(c => REF_ANCHOR_CATS.includes(c)).length,
        hardNames: namesOf(hard),
        plainP: Math.round(plain.p), hardP: Math.round(hard.p),
      };
    });
    t.ok('guard: the day really does carry anchors for an omnivore', r.plainAnchors >= 2, r);
    t.ok('the most-substituted diet still gets a protein anchor', r.hardAnchors >= 2, r);
    t.ok('and it is not a leafy green standing in for the meat',
      !r.hardNames.includes('Spinach, cooked') || r.hardAnchors >= 2, r);
    /* The outcome, not the rule that produced it: a day with no anchor cannot
       be dialled onto its protein target at all. */
    t.ok('so the substituted day still reaches the target', Math.abs(r.hardP - 165) <= 12, r);
    t.ok('the same day for an omnivore reaches it too', Math.abs(r.plainP - 165) <= 12, r);
  }

  /* ---- today's plan is a worked day, not a random draw --------------------
     The DAY-level invariants below are unchanged and still matter: the same
     worked days feed the Reference tab and the shopping list, so they must
     still land on the athlete's real targets.

     What moved is where they are READ FROM. v245 removed the "Today's plan"
     card from Fuel at the athlete's request — they log what they actually ate,
     by photo or by hand — so the three markup assertions now run against the
     Reference tab, which is where a worked day still renders. Pointing them at
     Fuel would have made them pass on an empty tab, which is worse than
     deleting them: a check that cannot fail reads as coverage and is not. */
  const plan = await page.evaluate(() => {
    const o = {};
    go('ref'); renderRef();
    const v = document.querySelector('#v-ref').innerHTML;
    const T = refTargets(), d = todaysWorkedDay().day;
    o.usesWorkedDay = new RegExp('of the ' + REF_DAYS.length + ' days|' + REF_DAYS.length + ' days').test(v)
      && /Log this meal/.test(v);
    /* The generator picked on CALORIES alone against a library that topped out
       below the per-slot target, so it undershot every day: 1,500-1,620 kcal
       and 103-139 g protein against 1,970 and 155, then told the athlete to
       multiply every quantity by 1.3x. */
    o.hitsCalories = Math.abs(d.kcal - T.kcal) < T.kcal * 0.12;
    o.hitsProtein = Math.abs(d.p - T.p) <= 12;
    // Reference states them as "Weighed out for <p> g protein and <kcal> kcal";
    // the old 'of <n>' phrasing belonged to the removed Fuel card's own header
    o.showsBothTargets = v.includes(T.p + ' g protein') && v.includes(T.kcal + ' kcal');
    /* SCOPED TO THE WORKED DAYS, which is what this check is about. v385 put
       the recipe plan on this pane too — cookable dishes at FIXED portions,
       which legitimately carry a scale-the-portions note. The requirement here
       has always been that the WEIGHED month does not ask for multiplying, and
       a page-wide search cannot tell the two apart. */
    const _days = v.slice(v.indexOf('id="mealplan"'));
    o.noScalingBanner = _days.length > 0
      && !/Scale these portions/.test(_days) && !/multiply each quantity/i.test(_days);
    // guard: the slice really landed on the worked days
    o.scopedRight = /worked days/.test(_days);
    o.loggable = /logRefMeal/.test(v);
    // deterministic within a day, so it does not reshuffle on every render
    o.stable = todaysWorkedDay().idx === todaysWorkedDay().idx;
    return o;
  });
  t.ok('the plan is one of the seven worked days', plan.usesWorkedDay, plan);
  t.ok('it hits the calorie target', plan.hitsCalories, plan);
  t.ok('and the protein target', plan.hitsProtein, plan);
  t.ok('showing both, so neither is quietly missing', plan.showsBothTargets, plan);
  t.ok('guard: the scaling check is scoped to the worked days', plan.scopedRight, plan);
  t.ok('with no "multiply everything by 1.3" instruction', plan.noScalingBanner, plan);
  t.ok('and every meal is loggable in one tap', plan.loggable, plan);
  t.ok('the day does not reshuffle on re-render', plan.stable, plan);

  // ---- removeMeasure's onclick must survive a real click, not just a regex
  // read of the markup. A hand-wrapped onclick="removeMeasure('${_ve(x)}')"
  // LOOKS safe once _ve() escapes ' to &#39; — but the browser HTML-decodes
  // the onclick attribute before compiling it as JS, so &#39; turns back
  // into a literal ' right before the handler runs and the exploit still
  // fires. A regex over the rendered HTML string can't see that decode step
  // at all, so this drives it through a REAL DOM element and a REAL click.
  // measureListHTML() truncates the date to 10 chars (String(m.date).slice(0,10))
  // before it ever reaches the onclick, on the display path AND the argument
  // path alike — so the real attack surface is a 10-character window, and the
  // payload below is built to fit a valid breakout inside exactly that: a
  // closing quote, a closing paren, an injected statement, and a `//` comment
  // to swallow whatever the template appends after it, all within 10 chars.
  {
    const r = await page.evaluate(() => {
      const o = {};
      o.escapesQuote = _ve("it's") === 'it&#39;s';
      o.stillEscapesOthers = _ve('<&">') === '&lt;&amp;&quot;&gt;';

      const PAYLOAD = "');q=1;//x"; // exactly 10 chars — survives the slice untouched
      delete window.q;
      const real = JSON.stringify(STATE.measurements);
      STATE.measurements = [{ date: PAYLOAD, waist: 90, weight: 80 }];
      const html = measureListHTML();
      STATE.measurements = JSON.parse(real);

      const div = document.createElement('div');
      div.id = '__exploitProbe';
      div.innerHTML = html;
      document.body.appendChild(div);
      const btn = div.querySelector('button[onclick^="removeMeasure"]');
      o.foundButton = !!btn;
      const origRemove = window.removeMeasure;
      let calledWith;
      window.removeMeasure = (d) => { calledWith = d; };
      if (btn) btn.click();
      window.removeMeasure = origRemove;
      div.remove();
      o.pwned = window.q === 1;
      o.calledWith = calledWith;
      delete window.q;
      return o;
    });
    t.ok('_ve() escapes a single quote to &#39;', r.escapesQuote, r);
    t.ok('and still escapes the original &<>" set', r.stillEscapesOthers, r);
    t.ok('the delete button is found in the rendered markup', r.foundButton, r);
    t.ok('a real click on a crafted measurement date does not execute injected JS', !r.pwned, r);
    t.eq('removeMeasure is instead called with the full, unbroken date string', r.calledWith, "');q=1;//x", r);
  }

  // ---- importData()'s Object.assign(d, backup) must not hijack STATE's own
  // prototype. Checked empirically before writing this: JSON.parse WITHOUT a
  // reviver produces an own "__proto__"-named DATA property — it does NOT
  // touch the real Object.prototype at parse time, and neither does the
  // later Object.assign ever touch the GLOBAL Object.prototype. The actual
  // danger is one line later, at STATE=Object.assign(d,p): Object.assign
  // performs a genuine property SET for every source key, and a set of
  // "__proto__" DOES trigger the inherited accessor, reassigning the
  // TARGET's own [[Prototype]] to whatever object the backup supplied — so
  // STATE.someUndefinedField can start reading attacker data instead of
  // undefined. An earlier draft of this check asserted on
  // Object.prototype.polluted, which stays undefined whether the guard
  // exists or not — it passed clean on a seeded mutant that deleted the
  // guard entirely. This drives the REAL importData() through a REAL File,
  // the same way 13-feedback.test.mjs's legacy-backup check does, and reads
  // STATE's actual prototype afterwards.
  {
    const r = await page.evaluate(async () => {
      // NOT _saved as the completion signal — save(), called at the end of
      // importData() itself, unconditionally overwrites STATE._saved to
      // todayISO() on every call, so a sentinel there is wiped before the
      // polling loop's first tick ever runs. profile.name survives — it is
      // deep-merged from the backup, not stamped by save().
      const json = '{"version":1,"__proto__":{"polluted":"yes"},"profile":{"name":"__PROTOTEST__"}}';
      const file = new File([json], 'proto.json', { type: 'application/json' });
      const realConfirm = window.confirm; window.confirm = () => true;
      await new Promise(res => {
        importData({ target: { files: [file] } });
        const iv = setInterval(() => { if (STATE.profile && STATE.profile.name === '__PROTOTEST__') { clearInterval(iv); res(); } }, 60);
        setTimeout(() => { clearInterval(iv); res(); }, 3000);
      });
      window.confirm = realConfirm;
      return {
        imported: STATE.profile && STATE.profile.name === '__PROTOTEST__',
        protoIsReal: Object.getPrototypeOf(STATE) === Object.prototype,
        pollutedLeak: STATE.polluted,
      };
    });
    t.ok('guard: the crafted backup was actually imported', r.imported, r);
    t.ok('STATE keeps its real prototype after importing a backup carrying __proto__', r.protoIsReal, r);
    t.eq('and nothing leaks through a hijacked prototype chain', r.pollutedLeak, undefined, r);
  }

  // ---- _faNum() must ceiling a manually-typed food value, not just floor
  // it — every other numeric input in this file (weight, waist, lift load)
  // has a sanity ceiling; this one didn't.
  {
    const r = await page.evaluate(() => {
      const el = document.createElement('input');
      el.id = '__faTestProbe';
      document.body.appendChild(el);
      el.value = '99999999';
      const huge = _faNum('__faTestProbe');
      el.value = '-50';
      const neg = _faNum('__faTestProbe');
      el.value = '250';
      const normal = _faNum('__faTestProbe');
      el.remove();
      return { huge, neg, normal };
    });
    t.ok('an absurdly large manually-typed value is capped, not passed through raw', r.huge <= 9999, r);
    t.eq('a negative value still floors to 0', r.neg, 0, r);
    t.eq('an ordinary value passes through unchanged', r.normal, 250, r);
  }

  // ---- removeMeasure() must say so when the date it was asked to delete
  // doesn't match anything, instead of unconditionally claiming "Deleted".
  {
    const r = await page.evaluate(() => {
      const real = JSON.stringify(STATE.measurements);
      STATE.measurements = [{ date: '2020-01-01', waist: 90, weight: 80 }];
      const realConfirm = window.confirm; window.confirm = () => true;
      removeMeasure('2099-12-31');   // does not match the one entry above
      const notFoundToast = document.querySelector('#toast').textContent;
      const untouchedAfterMiss = STATE.measurements.length;
      removeMeasure('2020-01-01');   // the real one
      const deletedToast = document.querySelector('#toast').textContent;
      window.confirm = realConfirm;
      STATE.measurements = JSON.parse(real);
      return { notFoundToast, untouchedAfterMiss, deletedToast };
    });
    t.eq('deleting a non-matching date says so', r.notFoundToast, 'Not found', r);
    t.eq('and leaves the real entry untouched', r.untouchedAfterMiss, 1, r);
    t.eq('deleting the real entry still says Deleted', r.deletedToast, 'Deleted', r);
  }

  // ---- playerSwap() must not claim an unqualified "Swapped" when the part
  // that's supposed to survive leaving the player silently failed to persist.
  {
    const r = await page.evaluate(() => {
      openPlayer();
      if (!PLAYER) return { skip: true };
      PLAYER.i = 0; PLAYER.s = 0;
      const m = plCur();
      const altId = Object.keys(EX).find(k => k !== m.exId && EX[k].unit === m.unit && !EX[k].equip);
      if (!altId) { playerQuit(); return { skip: true }; }

      playerSwap(altId);
      const successToast = document.querySelector('#toast').textContent;
      const successExId = plCur().exId;

      // reset to the original exercise for a clean second attempt
      PLAYER.i = 0; PLAYER.s = 0;
      const m2 = plCur();
      const altId2 = Object.keys(EX).find(k => k !== m2.exId && EX[k].unit === m2.unit && !EX[k].equip) || altId;
      const origSetSwap = window.setSwap;
      window.setSwap = () => { throw new Error('forced'); };
      playerSwap(altId2);
      window.setSwap = origSetSwap;
      const failToast = document.querySelector('#toast').textContent;
      const failExId = plCur().exId;

      playerQuit();
      return { successToast, successExId, altId, failToast, failExId, altId2 };
    });
    if (r.skip) { t.fail('no suitable bodyweight exercise found to drive the playerSwap check', r); }
    else {
      t.eq('a normal swap changes the in-session exercise', r.successExId, r.altId, r);
      t.ok('and its toast is an unqualified "Swapped to X"', /^Swapped to /.test(r.successToast) && !/may not stick/.test(r.successToast), r.successToast);
      t.eq('the in-session swap still applies even when persistence throws', r.failExId, r.altId2, r);
      t.ok('but the toast now warns it may not survive leaving the player', /may not stick/.test(r.failToast), r.failToast);
    }
  }

  // ---- plAfterSet() must say something when a completed set fails to log,
  // instead of the athlete finding out later that the count never saved.
  /* ---- a change of MOVEMENT is not a change of strength (v320) ------------
     safeSwap() protects a flagged joint during the baseline battery, so the
     number that comes back measures a DIFFERENT exercise — and nothing
     recorded which. Measured on a wrist-flagged athlete: `stamina` is Burpees
     and resolves to marching in place. Baseline 40 on the substitute, re-test
     18 on real burpees once the wrist recovered — an athlete who genuinely
     improved, whose stamina number more than halved, with nothing on the glass
     to say the ruler had changed.

     That is exactly what TEST_PROTOCOL already exists to prevent, one variable
     down: a v1 and a v2 taken under different conditions are not the same
     measurement. `subs` is now stamped on every record and both consumers ask
     it — retestDrop() and the strength trend. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      STATE.profile.limitations = ['wrist']; save();
      o.subsWrist = assessSubs();
      STATE.profile.limitations = []; save();
      o.subsNone = assessSubs();

      const flagged = { subs: { stamina: 'march' } }, clean = { subs: {} };
      o.differentMovement = sameMovement(flagged, clean, 'stamina');
      o.sameMovement = sameMovement(clean, clean, 'stamina');
      o.untouchedTest = sameMovement(flagged, clean, 'plank');
      /* An older record has no `subs` at all — unknown, not equal. It must fail
         CLOSED, or every phone carrying a pre-v320 baseline silently claims a
         like-for-like comparison it cannot vouch for. */
      o.legacyFailsClosed = sameMovement({}, clean, 'stamina');

      /* DRIVE THE REAL WRITER. Hand-building records exercises sameMovement()
         and the trend and NOTHING about the save path — a mutant that deleted
         `subs:assessSubs()` from the record literal walked straight through
         four checks. finishAssessment() is what an athlete's last tap reaches. */
      STATE.profile.limitations = ['wrist'];
      STATE.baseline = null; STATE.reassess = {}; STATE.scoreHistory = [];
      assessState = { idx: 0, results: {}, reassess: 0 };
      TESTS.forEach(t => { assessState.results[t.id] = 20; });
      save();
      try { finishAssessment(); } catch (e) { o.finishThrew = e.message; }
      o.savedSubs = (STATE.baseline || {}).subs || null;
      o.writerStampsSubs = !!(o.savedSubs && Object.keys(o.savedSubs).length > 0);
      /* And the floor: an athlete with nothing flagged records an EMPTY map,
         not a missing one — absent has to keep meaning "before the stamp". */
      STATE.profile.limitations = [];
      STATE.baseline = null;
      assessState = { idx: 0, results: {}, reassess: 0 };
      TESTS.forEach(t => { assessState.results[t.id] = 20; });
      save();
      try { finishAssessment(); } catch (e) {}
      o.cleanSubs = (STATE.baseline || {}).subs;
      o.cleanStampsEmpty = !!(o.cleanSubs && Object.keys(o.cleanSubs).length === 0);
      try { closeSheet(); } catch (e) {}

      /* Drive the real trend: a substituted baseline, a clean re-test. */
      STATE.baseline = { date: '2026-07-01', score: 63, level: 'Beginner',
        testCount: TESTS.length, protocol: TEST_PROTOCOL,
        subs: { stamina: 'march' }, maxes: { stamina: 40, plank: 60 } };
      STATE.reassess = { 1: { date: '2026-08-15', score: 74, level: 'Intermediate',
        testCount: TESTS.length, protocol: TEST_PROTOCOL,
        subs: {}, maxes: { stamina: 18, plank: 75 } } };
      save();
      /* GUARD: `subs` has to survive assessSeries(), which builds the chart's
         points. It was dropped there on the first attempt and EVERY metric read
         as not-comparable — a marker that lives only in the stored record is
         not a record. */
      const series = assessSeries();
      o.seriesCarriesSubs = series.length >= 2 && series.every(x => x.subs !== undefined);

      strengthSel = 'stamina';
      const swapped = strengthTrendHTML();
      o.swappedSaysSo = /not comparable/.test(swapped);
      o.swappedWithholdsVerdict = !/▲|▼/.test(swapped);
      o.swappedStillPlots = /svg/i.test(swapped);
      /* THE FLOOR: a test that was NEVER substituted must still get its
         verdict. A change that simply withheld every verdict satisfies both
         assertions above and guts the feature. */
      strengthSel = 'plank';
      const plain = strengthTrendHTML();
      o.plainKeepsVerdict = /▲|▼/.test(plain);
      o.plainNoWarning = !/not comparable/.test(plain);
      return o;
    });

    t.ok('guard: a flagged wrist really does substitute a test',
      Object.keys(r.subsWrist).length > 0, r.subsWrist);
    t.eq('and nothing is substituted with no joint flagged', r.subsNone, {});
    t.eq('two records that used different movements are not the same', r.differentMovement, false, r);
    t.eq('two records that used the same movement are', r.sameMovement, true, r);
    t.eq('a test neither record substituted is the same', r.untouchedTest, true, r);
    t.eq('a record from before the stamp fails closed', r.legacyFailsClosed, false, r);
    t.ok('the real save path stamps the substitutions', r.writerStampsSubs, r);
    t.ok('and stamps an empty map when nothing was substituted', r.cleanStampsEmpty, r);
    t.ok('the substitutions survive into the chart series', r.seriesCarriesSubs, r);
    t.ok('a metric measured on two different movements says so', r.swappedSaysSo, r);
    t.ok('and withholds the up/down verdict', r.swappedWithholdsVerdict, r);
    t.ok('while still plotting both real measurements', r.swappedStillPlots, r);
    t.ok('a metric measured the same way both times keeps its verdict', r.plainKeepsVerdict, r);
    t.ok('and carries no warning', r.plainNoWarning, r);
  }

  /* ---- a substituted test is on a DIFFERENT SCALE, not just a different
     movement (v321) -----------------------------------------------------------
     v320 stopped the app COMPARING across a swap. It still PRESCRIBED from one.
     prescribe() does maxes[anchor] * frac * ex.hardness, and hardness is defined
     as a fraction of the anchor test's max — so a Dead Bug count (hardness 1.4)
     read as a Reverse Crunch max inflates every lower-anchored target by 40%.
     Measured before the fix: Dead Bug 10 -> 15, Crunch 10 -> 15, Toe Touch
     8 -> 12, Towel Door Row 8 -> 11. Flagging a joint made the app prescribe
     MORE work in the flagged region.

     THE DISCRIMINATING CHECK is not "the number changed" — it is that one body
     with one true capacity gets the SAME target whether or not it was flagged.
     Everything else here is a floor under that, because the obvious over-eager
     fix (convert every substituted value, or convert everything) satisfies the
     headline assertion and breaks a floor. */
  {
    const r = await page.evaluate(() => {
      const keep = {
        lims: STATE.profile.limitations,
        baseline: JSON.parse(JSON.stringify(STATE.baseline || {})),
        reassess: JSON.parse(JSON.stringify(STATE.reassess || {})),
      };
      const o = {};
      function targets(key, val, lims, subs, list) {
        STATE.profile.limitations = lims;
        STATE.baseline.maxes = Object.assign({}, STATE.baseline.maxes, { [key]: val });
        STATE.baseline.subs = subs;
        STATE.reassess = {};
        const out = {};
        list.forEach(k => { try { out[k] = prescribe(k, { cycle: 0, week: 1 }).target; } catch (e) { out[k] = 'ERR'; } });
        return out;
      }
      const L = ['deadbug', 'crunch', 'toetouch', 'legraise'];
      // true Reverse Crunch max 14; the same body measured on Dead Bugs (h 1.4) records ~20
      o.lowerUnflagged = targets('lower', 14, [], {}, L);
      o.lowerFlagged   = targets('lower', 20, ['lowback'], { lower: 'deadbug' }, L);
      o.lowerLegacy    = targets('lower', 20, ['lowback'], undefined, L);
      const P = ['towelrow', 'invertedrow', 'tablerow'];
      o.pullUnflagged  = targets('pull', 12, [], {}, P);
      o.pullFlagged    = targets('pull', 16, ['shoulder'], { pull: 'towelrow' }, P);

      // the conversion itself, and every guard that must NOT fire
      o.convLower   = anchorEquiv('lower', 20, { lower: 'deadbug' });      // easier sub -> DOWN
      o.convPull    = anchorEquiv('pull', 16, { pull: 'towelrow' });       // easier sub -> DOWN
      o.convPush    = anchorEquiv('push', 20, { push: 'fistpushup' });     // HARDER sub -> UP
      o.guardDyn    = anchorEquiv('dyn', 60, { dyn: 'deadbug' });          // time -> reps, other anchor
      o.guardPower  = anchorEquiv('power', 30, { power: 'squat' });        // explosive -> not
      /* The one reachable swap that shares a UNIT with its original and is
         anchored elsewhere. jumpsquat->squat happens to be hardness 1.0 both
         sides, so it cannot tell a missing anchor guard from a present one;
         burpee(0.7,time) -> squatthrust(0.95,time) can, and does. */
      o.guardStamina = anchorEquiv('stamina', 40, { stamina: 'squatthrust' });
      /* The unit guard cannot fire on today's library: validateData() enforces
         that an anchored exercise carries its anchor test's unit, so "same
         anchor" already implies "same unit". Exercise it directly, the same way
         the band guard is exercised, so a future EX edit that breaks that
         invariant does not walk straight through. */
      const ub = EX.deadbug.unit;
      EX.deadbug.unit = 'time';
      o.guardUnit = anchorEquiv('lower', 20, { lower: 'deadbug' });
      EX.deadbug.unit = ub;
      o.guardNoSub  = anchorEquiv('lower', 20, {});
      o.guardLegacy = anchorEquiv('lower', 20, undefined);
      o.guardJunkId = anchorEquiv('lower', 20, { lower: 'nosuchmove' });
      o.guardJunkV  = anchorEquiv('lower', 'abc', { lower: 'deadbug' });

      // a calibration too far apart to be a re-scale is left alone, not multiplied by 10
      const hb = EX.deadbug.hardness;
      EX.deadbug.hardness = 0.1;
      o.guardBand = anchorEquiv('lower', 20, { lower: 'deadbug' });
      EX.deadbug.hardness = hb;

      // the SCORE reads the same equivalent — it sets level, which scales the unanchored branch
      o.scoreRaw   = computeAssessment({ lower: 20 }, {}).score;
      o.scoreSwap  = computeAssessment({ lower: 20 }, { lower: 'deadbug' }).score;
      o.maxesStayRaw = computeAssessment({ lower: 20 }, { lower: 'deadbug' }).maxes.lower;

      STATE.profile.limitations = keep.lims;
      STATE.baseline = keep.baseline;
      STATE.reassess = keep.reassess;
      return o;
    });

    t.ok('guard: the un-flagged athlete really was prescribed something',
      r.lowerUnflagged.deadbug > 0 && r.pullUnflagged.towelrow > 0, r);
    t.eq('one body, one capacity: a flagged low back gets the SAME lower-ab targets',
      r.lowerFlagged, r.lowerUnflagged, r);
    t.eq('and a flagged shoulder gets the SAME pull targets',
      r.pullFlagged, r.pullUnflagged, r);
    /* THE FLOOR. A record written before the stamp existed does not know what it
       measured, so it is left exactly as it was — converting it would be
       inventing. Every phone is carrying one of these. */
    t.ok('a record from before the stamp is left untouched, not converted',
      r.lowerLegacy.deadbug > r.lowerUnflagged.deadbug, r);

    // direction: an EASIER substitute must lower the anchor, a HARDER one must raise it
    t.eq('a Dead Bug count converts DOWN to a Reverse Crunch max', r.convLower, 14, r);
    t.eq('a Towel Row count converts DOWN to an Inverted Row max', r.convPull, 12, r);
    t.eq('a Fist Push-Up count converts UP — it is the harder movement', r.convPush, 21, r);

    // the guards, each of which a blanket converter would trip
    t.eq('a substitute measured in other units is not re-scaled', r.guardDyn, 60, r);
    t.eq('a substitute anchored to another test is not re-scaled', r.guardPower, 30, r);
    t.eq('nor one that shares the unit but measures another quality', r.guardStamina, 40, r);
    t.eq('nor one whose unit no longer matches its original', r.guardUnit, 20, r);
    t.eq('a test that was not substituted is untouched', r.guardNoSub, 20, r);
    t.eq('a legacy record with no subs at all is untouched', r.guardLegacy, 20, r);
    t.eq('an unresolvable substitute id is untouched', r.guardJunkId, 20, r);
    t.eq('a junk value is untouched', r.guardJunkV, 'abc', r);
    t.eq('a hardness ratio outside the band is untouched, not multiplied', r.guardBand, 20, r);

    t.ok('guard: the two scores really are computed from the same raw input',
      typeof r.scoreRaw === 'number' && typeof r.scoreSwap === 'number', r);
    t.ok('the Core Score reads the equivalent too — it is what sets level',
      r.scoreSwap < r.scoreRaw, r);
    t.eq('but the stored max stays RAW — v320 plots the real measurement', r.maxesStayRaw, 20, r);
  }

  /* The writer has to hand the swaps to the scorer. Calling computeAssessment()
     with a subs map proves the helper works and nothing about the route: the
     mutant that drops the argument from finishAssessment() leaves every check
     above green. Drive the real save. */
  {
    const r = await page.evaluate(() => {
      const keep = {
        lims: STATE.profile.limitations,
        baseline: JSON.parse(JSON.stringify(STATE.baseline || {})),
        scoreHistory: (STATE.scoreHistory || []).slice(),
      };
      STATE.profile.limitations = ['wrist'];
      STATE.baseline = null;
      const results = {};
      TESTS.forEach(x => { results[x.id] = 20; });
      assessState = { idx: TESTS.length - 1, results, reassess: null };
      let saved = null;
      try { finishAssessment(); saved = STATE.baseline; } catch (e) { saved = { err: e.message }; }
      try { closeSheet(); } catch (e) {}
      const subs = saved && saved.subs;
      const expectSwap = computeAssessment(results, subs).score;
      const expectRaw  = computeAssessment(results, {}).score;
      STATE.profile.limitations = keep.lims;
      STATE.baseline = keep.baseline;
      STATE.scoreHistory = keep.scoreHistory;
      return { savedScore: saved && saved.score, subs, expectSwap, expectRaw };
    });
    t.ok('guard: the real save ran and stamped a substitution',
      r.subs && Object.keys(r.subs).length > 0, r);
    t.ok('guard: the swap really does change the score for this input',
      r.expectSwap !== r.expectRaw, r);
    t.eq('the real save path scores against the substituted movement',
      r.savedScore, r.expectSwap, r);
  }

  /* A personal record belongs to the movement that was PERFORMED. This block is
     the third consumer of the same defect and the one that writes a claim the
     athlete can read back: keyed on the test's nominal exercise, 20 Fist
     Push-Ups became a 20-rep PUSH-UP record, 20 Towel Door Rows a 20-rep
     INVERTED ROW, and 20 Single-Leg Dead Bugs a 20-rep BURPEE — three bests on
     three movements never done, feeding strengthLevel(). */
  {
    const r = await page.evaluate(() => {
      const keep = {
        lims: STATE.profile.limitations,
        baseline: JSON.parse(JSON.stringify(STATE.baseline || {})),
        prs: JSON.parse(JSON.stringify(STATE.prs || {})),
        scoreHistory: (STATE.scoreHistory || []).slice(),
      };
      STATE.prs = {};
      STATE.profile.limitations = ['wrist', 'shoulder'];
      STATE.baseline = null;
      const results = {}; TESTS.forEach(x => { results[x.id] = 20; });
      assessState = { idx: TESTS.length - 1, results, reassess: null };
      const subs = assessSubs();
      let err = null;
      try { finishAssessment(); } catch (e) { err = e.message; }
      try { closeSheet(); } catch (e) {}
      const prs = JSON.parse(JSON.stringify(STATE.prs || {}));
      STATE.profile.limitations = keep.lims;
      STATE.baseline = keep.baseline;
      STATE.prs = keep.prs;
      STATE.scoreHistory = keep.scoreHistory;
      return { subs, prs, err };
    });
    t.ok('guard: the battery really did substitute push, pull and stamina',
      !r.err && r.subs && r.subs.push === 'fistpushup' && r.subs.pull === 'towelrow'
      && r.subs.stamina === 'march', r);
    t.eq('a Fist Push-Up set is a Fist Push-Up record', r.prs.fistpushup, 20, r.prs);
    t.eq('and awards no Push-Up record for push-ups never done', r.prs.pushup, undefined, r.prs);
    t.eq('a Towel Door Row set is a Towel Door Row record', r.prs.towelrow, 20, r.prs);
    t.eq('and awards no Inverted Row record', r.prs.invertedrow, undefined, r.prs);
    t.eq('and awards no Burpee record for dead bugs', r.prs.burpee, undefined, r.prs);
    /* THE FLOOR. This block exists so the plank, side plank, squat and dead hang
       can be rated at all — nothing ever prescribes them as working sets. A fix
       that dropped un-substituted tests would satisfy every assertion above. */
    t.eq('a test that was NOT substituted still records its own PR', r.prs.plank, 20, r.prs);
    t.eq('and so does the squat', r.prs.squat, 20, r.prs);
    t.eq('and the side plank', r.prs.sideplank, 20, r.prs);
  }

  /* The results screen is the FOURTH consumer, and the one the athlete reads
     the second the battery ends. Before this it said "Burpees (max reps in
     60s) — 40 reps · +22 · 133% of the 30 reps benchmark · past it" to someone
     who had just done 40 Single-Leg Dead Bugs against a previous 18 that WAS a
     burpee. Named wrong, scored wrong, and congratulated on a rise that was a
     change of ruler. */
  {
    const r = await page.evaluate(() => {
      const keep = {
        lims: STATE.profile.limitations,
        baseline: JSON.parse(JSON.stringify(STATE.baseline || {})),
      };
      const prevResults = { plank:60,power:12,push:20,side:40,squat:30,hollow:35,pull:12,lower:14,dyn:50,stamina:18 };
      STATE.baseline = { date:'2026-01-01', protocol:TEST_PROTOCOL, subs:{},
        results: prevResults, maxes:{}, score:50, level:'Intermediate' };
      STATE.profile.limitations = ['wrist'];
      const subs = assessSubs();
      const results = Object.assign({}, prevResults, { stamina: 40, squat: 34 });
      assessState = { idx: TESTS.length - 1, results, reassess: 1 };
      const div = document.createElement('div');
      div.innerHTML = testBreakdownHTML(computeAssessment(results, subs));
      const rows = [...div.querySelectorAll('div[style*="border-top"]')]
        .map(x => x.textContent.replace(/\s+/g, ' ').trim());
      const find = frag => rows.find(x => x.indexOf(frag) === 0) || '';
      const out = {
        subs,
        burpeeTitled: rows.find(x => /^Burpees/.test(x)) || '',
        marchRow:  find(EX.march.name),
        fistRow:   find(EX.fistpushup.name),
        pushupRow: rows.find(x => /^Push-Ups/.test(x)) || '',
        squatRow:  find(TESTS.find(t => t.id === 'squat').name),
        rowCount:  rows.length,
      };
      STATE.profile.limitations = keep.lims;
      STATE.baseline = keep.baseline;
      return out;
    });
    t.ok('guard: the battery substituted push and stamina, and left squat alone',
      r.subs.push === 'fistpushup' && r.subs.stamina === 'march' && !r.subs.squat, r);
    t.ok('guard: every test still produced a row', r.rowCount === 10, r);
    t.ok('a swapped row is named after the movement actually performed', /Dead Bug/.test(r.marchRow), r);
    t.eq('and no row is TITLED with the movement that was not done', r.burpeeTitled, '', r);
    t.eq('nor claims a push-up that was not done', r.pushupRow, '', r);
    t.ok('and the row says it was swapped', /swapped/.test(r.marchRow), r);
    /* THE ONE THAT MATTERS. 40 against a previous 18 is +22 of nothing. */
    t.ok('a swapped test shows NO delta against a differently-measured previous run',
      !/\+22/.test(r.marchRow), r);
    /* THE FLOOR. An un-substituted test that really did improve must still be
       congratulated — a fix that withheld every delta passes the check above. */
    t.ok('while an un-swapped test that really improved keeps its delta',
      /\+4/.test(r.squatRow), r);
    t.ok('and an un-swapped row is not marked swapped', !/swapped/.test(r.squatRow), r);
    /* THREE states, and this is the one two states got wrong. burpee -> march is
       NOT re-scalable (different anchor, different unit), so the row must show
       no share at all. It used to print "133% of the 30 reps benchmark · past
       it" for 40 dead bugs — and calling that an estimate would have been
       inventing the number anchorRescale() declines to compute. */
    t.ok('an unconvertible swap shows NO benchmark share', !/%/.test(r.marchRow), r);
    t.eq('and does not congratulate the athlete for passing it', /past it/.test(r.marchRow), false, r);
    t.ok('and says why there is nothing to compare against', /No benchmark/.test(r.marchRow), r);
    /* A swap the app CAN re-scale keeps its share and says it is scaled: 20 Fist
       Push-Ups -> 21 push-up-equivalent -> 60% of the 35-rep benchmark. */
    t.ok('a re-scalable swap keeps a share', /60%/.test(r.fistRow), r);
    t.ok('and says the figure is scaled from the swap', /estimate/.test(r.fistRow), r);
    /* THE FLOOR under both: an ordinary un-swapped row keeps its plain share and
       claims nothing about a swap. */
    t.ok('an un-swapped row keeps its plain benchmark share', /85%/.test(r.squatRow), r);
    t.ok('and says nothing about scaling or missing benchmarks',
      !/estimate/.test(r.squatRow) && !/No benchmark/.test(r.squatRow), r);
  }

  /* Withholding a delta SILENTLY is the same defect in the other direction: the
     athlete reads a blank where a number used to be and has nothing to act on.
     Two reasons, two sentences — a record from before the stamp existed is not
     the same situation as a movement that genuinely changed. */
  {
    const r = await page.evaluate(() => {
      const keep = {
        lims: STATE.profile.limitations,
        baseline: JSON.parse(JSON.stringify(STATE.baseline || {})),
      };
      const prevResults = Object.fromEntries(TESTS.map(x => [x.id, 10]));
      const results = Object.fromEntries(TESTS.map(x => [x.id, 14]));
      const txt = () => {
        const d = document.createElement('div');
        d.innerHTML = testBreakdownHTML(computeAssessment(results, assessSubs()));
        return d.textContent.replace(/\s+/g, ' ');
      };
      const base = extra => Object.assign({ date: '2026-01-01', protocol: TEST_PROTOCOL,
        results: prevResults, score: 50, level: 'Intermediate' }, extra);

      STATE.profile.limitations = [];
      STATE.baseline = base({ subs: {} });
      assessState = { idx: TESTS.length - 1, results, reassess: 1 };
      const clean = txt();

      STATE.baseline = base({});                       // no stamp at all — pre-v320
      const legacy = txt();

      STATE.profile.limitations = ['wrist'];           // stamped both sides, movement changed
      STATE.baseline = base({ subs: {} });
      const swapped = txt();

      STATE.profile.limitations = keep.lims;
      STATE.baseline = keep.baseline;
      return { clean, legacy, swapped };
    });
    /* THE FLOOR: a genuine like-for-like re-test says nothing at all. A note that
       always fires is a note nobody reads. */
    t.ok('guard: a like-for-like re-test still shows its improvement', /\+4/.test(r.clean), r.clean);
    t.ok('and carries no explanation, because there is nothing to explain',
      !/No change shown on some tests/.test(r.clean), r.clean);
    t.ok('a prior with no swap stamp says the app could not check it',
      /predates the app recording which movement/.test(r.legacy), r.legacy);
    t.ok('a prior measured on a different movement says THAT instead',
      /different movement this time/.test(r.swapped), r.swapped);
    t.ok('and the two explanations are not the same sentence',
      !/predates the app recording which movement/.test(r.swapped), r.swapped);
  }

  const FORCE_EVENTS_EX = ['sbaglift', 'sbagshuttle', 'rushes', 'sbagdrag'];
  /* ---- the FORCE Evaluation prep block (v322) ------------------------------
     A published fitness standard MOVES — the US Army replaced the ACFT's event
     list mid-2025 — and this app cannot reach the internet to check. A figure
     shown with confidence that is a year stale is worse than no figure,
     because the athlete trains to it. So the screen stamps what it knows and
     when, and says whose job it is to confirm. */
  {
    const r = await page.evaluate(() => {
      const keep = {
        gear: (STATE.profile.gear || []).slice(),
        lims: STATE.profile.limitations,
        prep: JSON.parse(JSON.stringify(STATE.prep || {})),
        parq: STATE.profile.parq, parqDone: STATE.profile.parqDone,
        medCleared: STATE.profile.medCleared,
      };
      STATE.profile.gear = ['bar', 'bench', 'sandbag'];
      STATE.profile.limitations = [];
      STATE.prep = {};
      const sheet = () => (document.querySelector('#sheet') || {}).textContent.replace(/\s+/g, ' ') || '';
      const o = {};

      /* An earlier block in this file leaves the athlete un-onboarded, so Today
         renders the welcome screen and NO tiles at all. Build the state this
         block asserts on, and guard that the tile row really rendered — the
         check would otherwise pass on nothing the day someone deletes it. */
      keep.onboarded = STATE.onboarded;
      STATE.onboarded = true;
      go('today'); TODAY_TAB = 'workout'; render();
      const tv = document.querySelector('#v-today').innerHTML;
      o.altRowRendered = /openRestSheet\(\)/.test(tv);
      o.tileOnToday = /openForcePrep\(\)/.test(tv);
      /* Order matters: v246 removed these tiles from Today at the athlete's
         request as clutter and v314 brought them back BELOW the session. A
         bare "the tile is on Today" assertion passes on exactly the layout
         that was rejected. */
      o.tileAfterSession = tv.indexOf('openForcePrep()') > tv.indexOf('id="finishSession"');

      openForcePrep();
      o.saysConfirm = /Confirm these figures with your unit/.test(sheet());
      o.stampsAsOf  = sheet().indexOf(FORCE_ASOF) >= 0;
      o.saysNoInternet = /cannot check them for you/.test(sheet());
      /* SCOPED TO THE FOUR EVENT ROWS. This counted "not measured" across the
         whole sheet, and v389 added a day-90 board to the same sheet with its
         own unmeasured rows — so a page-wide count is a statement about
         whatever else happens to be on screen. The subject here is the four
         FORCE events. */
      const forceRows = () => [...document.querySelectorAll('#sheet [data-force]')];
      o.forceRowCount = forceRows().length;
      o.unmeasuredCount = forceRows().filter(el => /not measured/.test(el.textContent)).length;
      o.namesEvents = FORCE_EVENTS.every(e => sheet().indexOf(e.name) >= 0);
      /* THE CARD AND THE EXERCISE PAGE MUST DESCRIBE THE SAME TASK. The card
         read "80 kg dragged", which counts the four bags on the floor and
         drops the one on your back; EX.sbagdrag.why has always said "one bag
         on your back, four more dragged". One task, two descriptions, and the
         SCREEN carried the short one — a standard understated by a fifth is
         one an athlete trains under-loaded for.

         The total is derived from FORCE_BAG_KG x FORCE_DRAG_BAGS rather than
         restated here, so a check cannot agree with a wrong number just
         because it copied it. */
      /* THE CLASS, not the one instance. The drag was found by comparing the
         card against the exercise page; the same comparison across all four
         found two more from the same source card — the loaded shuttle told
         the athlete to RUN what the standard walks, and the rushes' steps
         described one out-and-back (40 m) under a card that says 80 m.

         Each event pins the figure its own description must carry, so a step
         list that drifts away from the card fails here. */
      o.agree = [
        ['lift',    /30/,                       /30 lifts/i],
        ['shuttle', /ten shuttles|10 shuttles/i, /10\s*[\u00d7x]\s*20 m/i],
        ['rush',    /80 m/i,                     /80 m/i],
        ['drag',    /four more dragged/i,        /4 more dragged/i]
      ].map(([id, exRe, cardRe]) => {
        const ev = FORCE_EVENTS.find(e => e.id === id) || {};
        const ex = EX[ev.ex] || {};
        const page = String(ex.why || '') + ' ' + (ex.steps || []).join(' ');
        return { id, exOk: exRe.test(page), cardOk: cardRe.test(String(ev.detail || '')) };
      });
      /* And the two the source card is explicit about: the loaded shuttle is
         WALKED, and the free leg is a light jog — not a run. */
      o.shuttlePace = (() => { const p = (EX.sbagshuttle.steps || []).join(' ');
        return { walks: /WALK the 20 m/.test(p), notRun: !/and run the 20 m/.test(p),
                 lightJog: /light jog/i.test(p) }; })();
      const drag = FORCE_EVENTS.find(e => e.id === 'drag');
      o.drag = { detail: drag ? drag.detail : null, why: (EX.sbagdrag || {}).why || '',
                 bag: FORCE_BAG_KG, bags: FORCE_DRAG_BAGS,
                 total: FORCE_BAG_KG * FORCE_DRAG_BAGS,
                 onGlass: sheet().indexOf(drag ? drag.detail : 'x') >= 0 };

      // one under the standard, one over, one pass/fail task
      setForceResultQuiet('lift', 190);
      setForceResultQuiet('rush', 60);
      setForceResultQuiet('drag', 1);
      closeSheet(); openForcePrep();
      o.verdicts = FORCE_IDS.map(id => forceVerdict(id));
      o.showsMeets = /meets it/.test(sheet());
      o.showsShort = /short/.test(sheet());
      o.stillUnmeasured = [...document.querySelectorAll('#sheet [data-force]')].filter(el => /not measured/.test(el.textContent)).length;

      // a date paces the build
      const d = new Date(); d.setDate(d.getDate() + 70);
      STATE.prep.date = d.toISOString().slice(0, 10);
      closeSheet(); openForcePrep();
      o.weeks = forceWeeksLeft();
      o.showsWeeks = /10 weeks to go/.test(sheet());

      // junk in the stored block must not reach the screen or the next backup
      STATE.prep = { results: { lift: 'abc', bogus: 5, rush: -3, drag: 1 }, date: 'soon' };
      normalizeState();
      o.repaired = JSON.parse(JSON.stringify(STATE.prep));

      // an array where the block belongs
      STATE.prep = [];
      normalizeState();
      o.arrayRepaired = !Array.isArray(STATE.prep) && typeof STATE.prep === 'object';

      // SAFETY: a flagged, uncleared health screen does not get handed
      // four maximal efforts under load
      STATE.prep = {};
      STATE.profile.parq = ['heart']; STATE.profile.parqDone = true; STATE.profile.medCleared = false;
      closeSheet();
      startForceTrain();
      o.safeModeBlocked = !(PLAYER && PLAYER.items);
      o.safeModeSheet = sheet().slice(0, 120);
      try { playerQuit(); } catch (e) {}
      closeSheet();

      // cleared: the session builds, and it builds the four real tasks
      STATE.profile.parq = []; STATE.profile.medCleared = true;
      startForceTrain();
      o.built = !!(PLAYER && PLAYER.items);
      o.builtIds = (PLAYER && PLAYER.items || []).map(i => i.exId);
      try { playerQuit(); } catch (e) {}

      /* WITH A JOINT FLAGGED. The check above runs unflagged, so safeSwap() is
         the identity there and a mutant that silently substitutes is
         EQUIVALENT — it escaped exactly that way. The whole product decision
         is that these four are NOT swapped, and only a flagged athlete can
         tell the two behaviours apart. */
      STATE.profile.limitations = ['lowback', 'wrist'];
      o.wouldSwap = FORCE_EVENTS.map(e => safeSwap(e.ex));
      startForceTrain();
      o.flaggedIds = (PLAYER && PLAYER.items || []).map(i => i.exId);
      try { playerQuit(); } catch (e) {}
      STATE.profile.limitations = [];

      // WARN, do not swap: a flagged joint names the movement and keeps it
      STATE.profile.limitations = ['lowback'];
      o.riskNames = forceRiskHTML();
      STATE.profile.limitations = [];
      o.riskClean = forceRiskHTML();

      /* NO SANDBAG. Every other path that picks a movement asks hasGearFor() —
         builderPool(), gearSwap(), weightsPool() — and this one did not, so a
         bagless athlete tapping "Train the four tasks" was handed all four,
         three of which they physically cannot do. */
      STATE.profile.gear = ['bar', 'bench'];
      closeSheet(); openForcePrep();
      o.bagSheetWarns = /You need a 20 kg sandbag/.test(sheet());
      o.bagSheetNames = /Sandbag Lift/.test(sheet());
      o.bagSheetSaysNoSubs = /a stand-in would leave you unready/.test(sheet());
      startForceTrain();
      o.baglessIds = (PLAYER && PLAYER.items || []).map(i => i.exId);
      o.baglessAllDoable = o.baglessIds.every(k => hasGearFor(k));
      try { playerQuit(); } catch (e) {}
      closeSheet();

      /* THE FLOOR: a note that always fires is a note nobody reads. With the
         bag owned there must be nothing to say at all. */
      STATE.profile.gear = ['bar', 'bench', 'sandbag'];
      o.kitNoteWithBag = forceKitHTML();
      openForcePrep();
      o.sheetWithBagQuiet = !/You need a 20 kg sandbag/.test(sheet());
      o.buttonSaysFour = /Train the four tasks/.test(sheet());
      closeSheet();

      /* The "nothing available at all" guard is unreachable on today's library
         because the rushes need no kit. Exercise it directly, the same way the
         hardness-band guard is exercised, so a future EX edit that gives them
         an equip requirement does not walk straight through. */
      const rushEquip = EX.rushes.equip;
      EX.rushes.equip = ['sandbag'];
      STATE.profile.gear = ['bar', 'bench'];
      o.availWhenNothing = forceAvailable().length;
      startForceTrain();
      o.builtWhenNothing = !!(PLAYER && PLAYER.items && PLAYER.items.length);
      o.refusalToast = (document.querySelector('#toast') || {}).textContent || '';
      try { playerQuit(); } catch (e) {}
      EX.rushes.equip = rushEquip;
      closeSheet();

      STATE.profile.gear = keep.gear; STATE.profile.limitations = keep.lims;
      STATE.prep = keep.prep;
      STATE.profile.parq = keep.parq; STATE.profile.parqDone = keep.parqDone;
      STATE.profile.medCleared = keep.medCleared;
      STATE.onboarded = keep.onboarded;
      try { closeSheet(); } catch (e) {}
      return o;
    });

    t.ok('guard: the alternate-session tile row really rendered', r.altRowRendered, r);
    t.ok('the FORCE tile is on Today', r.tileOnToday, r);
    t.ok('and it sits BELOW the session, not in front of it', r.tileAfterSession, r);
    t.ok('the sheet names every event', r.namesEvents, r);
    /* The honesty half. Without these the screen states a fitness standard as
       fact, from an app that cannot check it. */
    t.ok('it says to confirm the figures with your unit', r.saysConfirm, r);
    t.ok('and stamps when it last knew them', r.stampsAsOf, r);
    t.ok('and says it cannot check them itself', r.saysNoInternet, r);
    /* Absent is "not measured", which is a different answer from "failed" and
       must never render as one. */
    t.eq('guard: the four event rows were found to scope to', r.forceRowCount, 4, r);
    t.eq('with nothing logged, all four read as not measured', r.unmeasuredCount, 4, r);
    t.eq('a time under the standard passes', r.verdicts[0], 'pass', r);
    t.eq('a time over it is short', r.verdicts[2], 'fail', r);
    t.eq('the pass/fail drag reads its own way', r.verdicts[3], 'pass', r);
    t.eq('and an event never logged stays unmeasured', r.verdicts[1], null, r);
    t.ok('the screen shows both verdicts', r.showsMeets && r.showsShort, r);
    t.eq('and still says not measured for the one that is not', r.stillUnmeasured, 1, r);
    t.eq('a test date is counted in weeks', r.weeks, 10, r);
    t.ok('and shown', r.showsWeeks, r);
    /* Three levels of repair, because a container check is not a type repair
       and one map holds several inputs. */
    t.eq('a junk time is dropped, not zeroed', r.repaired.results.lift, undefined, r.repaired);
    t.eq('an unknown event id is dropped', r.repaired.results.bogus, undefined, r.repaired);
    t.eq('a negative time is dropped', r.repaired.results.rush, undefined, r.repaired);
    t.eq('and the good entry beside them survives', r.repaired.results.drag, 1, r.repaired);
    t.eq('a junk date is dropped', r.repaired.date, undefined, r.repaired);
    t.ok('an array where the block belongs is repaired', r.arrayRepaired, r);
    /* SAFETY, and it fails closed. These are four maximal efforts under load —
       the same call the baseline battery makes. */
    t.ok('a flagged, uncleared health screen does not get the session', r.safeModeBlocked, r);
    t.ok('and is sent to the health screen instead', r.safeModeSheet.length > 0, r);
    t.ok('floor: a cleared athlete DOES get it', r.built, r);
    t.eq('and gets the four real test events', r.builtIds,
      ['sbaglift', 'sbagshuttle', 'rushes', 'sbagdrag'], r);
    t.ok('guard: with a joint flagged, safeSwap WOULD move at least two of them',
      r.wouldSwap.filter((k, i) => k !== FORCE_EVENTS_EX[i]).length >= 2,
      { wouldSwap: r.wouldSwap });

  /* GUARD: the constants really are the pair this arithmetic rests on — one
     bag carried plus four dragged. Without this, every assertion below passes
     on whatever the constants happen to say. */
  t.eq('guard: the drag is five bags of 20 kg', [r.drag.bag, r.drag.bags].join('/'), '20/5', r.drag);
  t.eq('and the total load is derived, not restated', r.drag.total, 100, r.drag);
  t.ok('the card names the bag you CARRY, not only the ones on the floor',
    /One 20 kg bag carried/.test(r.drag.detail), r.drag);
  t.ok('and the four more that are dragged', /4 more dragged/.test(r.drag.detail), r.drag);
  t.ok('and the total the athlete actually moves',
    r.drag.detail.indexOf(String(r.drag.total) + ' kg') >= 0, r.drag);
  /* The two descriptions of one task must agree on the count. This is the
     drift that produced the defect. */
  t.ok('and the exercise page describes the same task', /four more dragged/i.test(r.drag.why), r.drag.why);
  t.ok('and that description reaches the FORCE card', r.drag.onGlass, r.drag);
  /* THE CLASS: every event's card and exercise page describe the same task. */
  t.eq('guard: all four events were compared', r.agree.length, 4, r.agree);
  t.eq('every FORCE exercise page carries its own event figure',
    r.agree.filter(a => !a.exOk).map(a => a.id).join(', '), '', r.agree);
  t.eq('and every card does too',
    r.agree.filter(a => !a.cardOk).map(a => a.id).join(', '), '', r.agree);
  /* The loaded shuttle is WALKED. The app told the athlete to run it, which is
     a different event and a heavier landing under 20 kg. */
  t.ok('the loaded shuttle is walked, not run',
    r.shuttlePace.walks && r.shuttlePace.notRun, r.shuttlePace);
  t.ok('and the free leg is a light jog', r.shuttlePace.lightJog, r.shuttlePace);
    t.eq('and it still builds the four real test events, not the substitutes',
      r.flaggedIds, ['sbaglift', 'sbagshuttle', 'rushes', 'sbagdrag'], r);
    /* WARN, do not silently swap: these are the actual test events, and
       substituting one leaves the athlete unprepared for the thing they will
       be asked to do. Same call as the custom builder. */
    t.ok('a flagged joint is named rather than swapped away', /Sandbag Lift/.test(r.riskNames), r);
    t.ok('and the warning says they are not swapped here', /not swapped here/.test(r.riskNames), r);
    t.eq('floor: an unflagged athlete sees no warning at all', r.riskClean, '', r);
    /* Gear, and it does NOT substitute — same call as the joint case. */
    t.ok('without a sandbag the sheet says so plainly', r.bagSheetWarns, r);
    t.ok('and names which tasks need it', r.bagSheetNames, r);
    t.ok('and says nothing is stood in for', r.bagSheetSaysNoSubs, r);
    t.eq('the session drops what cannot be done rather than handing it over',
      r.baglessIds, ['rushes'], r);
    t.ok('so every movement in it is one the athlete can actually perform',
      r.baglessAllDoable, r);
    /* THE FLOOR: the rushes need no kit at all, so a bagless athlete still
       gets real work rather than an empty session. */
    t.ok('and there is still something to train', r.baglessIds.length > 0, r);

    /* ---- army running (v323) ----------------------------------------------
       The FORCE Evaluation has no run in it, and running is still the aerobic
       base underneath everything else. THE TIMED RUN HAS NO PASS FIGURE BAKED
       IN, and that is the point: what you have to run depends on the trade,
       the age band and which test the unit uses, none of which this app can
       know. A number invented here is one the athlete would train to. */
    const ar = await page.evaluate(() => {
      const keep = JSON.parse(JSON.stringify(STATE.prep || {}));
      const sheet = () => (document.querySelector('#sheet') || {}).textContent.replace(/\s+/g, ' ');
      const o = {};
      STATE.prep = {};
      openArmyRun();
      o.namesEverySession = RUN_SESSIONS.every(x => sheet().indexOf(x.name) >= 0);
      o.sessionCount = RUN_SESSIONS.length;
      o.saysNoTargetBuiltIn = /No target time is built in, on purpose/.test(sheet());
      o.noVerdict = runTTVerdict();

      STATE.prep.ttTarget = 716; STATE.prep.ttBest = 700;
      o.under = runTTVerdict();
      STATE.prep.ttBest = 740;
      o.over = runTTVerdict();
      closeSheet(); openArmyRun();
      o.showsVerdict = /short/.test(sheet());
      /* THE FLOOR: a note that always fires is a note nobody reads. Once a
         target is set there is nothing to explain. */
      o.quietOnceSet = !/No target time is built in/.test(sheet());
      /* And a best with NO target is still not a verdict — measuring is not
         the same as passing. */
      delete STATE.prep.ttTarget;
      o.bestWithoutTarget = runTTVerdict();

      /* Starting a session sets the pace and hands the athlete back to Today.
         It does NOT log the run for them — a session you were offered is not a
         session you ran, the same rule the completion gate enforces. */
      STATE.prep = {}; setRunVal(0);
      startRunSession('tempo');
      o.started = { mode: cardioMode(), pace: movement().nlvl,
                    loggedForThem: runWork().min, tab: TODAY_TAB };

      // junk in the stored times must not reach the screen or the next backup
      STATE.prep = { ttBest: 'fast', ttTarget: -5, results: {} };
      normalizeState();
      o.repaired = JSON.parse(JSON.stringify(STATE.prep));
      // and a real time beside them survives
      STATE.prep = { ttBest: 700, ttTarget: 'soon', results: {} };
      normalizeState();
      o.goodSurvives = STATE.prep.ttBest;
      o.badTargetDropped = STATE.prep.ttTarget === undefined;

      STATE.prep = keep;
      try { closeSheet(); } catch (e) {}
      return o;
    });
    t.ok('guard: there is a real set of running sessions', ar.sessionCount >= 5, ar);
    t.ok('the army running sheet names every one', ar.namesEverySession, ar);
    /* The honesty half, and the reason this differs from the FORCE figures:
       there those are stamped and confirmable, here no figure exists to stamp. */
    t.ok('it says no target time is built in, and why', ar.saysNoTargetBuiltIn, ar);
    t.eq('with nothing logged there is no verdict', ar.noVerdict, null, ar);
    t.eq('and a time with no target is still not a verdict', ar.bestWithoutTarget, null, ar);
    t.eq('a time under the athlete\'s own target passes', ar.under, 'pass', ar);
    t.eq('and one over it is short', ar.over, 'short', ar);
    t.ok('the verdict reaches the screen', ar.showsVerdict, ar);
    t.ok('floor: once a target is set the explanation stops firing', ar.quietOnceSet, ar);
    /* Offered is not done. */
    t.eq('starting a session sets the run mode', ar.started.mode, 'run', ar);
    t.eq('and its pace', ar.started.pace, 'tempo', ar);
    t.eq('and sends the athlete to the tab that logs it', ar.started.tab, 'workout', ar);
    t.eq('but logs nothing on their behalf', ar.started.loggedForThem, 0, ar);
    t.eq('a junk best time is dropped, not zeroed', ar.repaired.ttBest, undefined, ar.repaired);
    t.eq('a negative target is dropped', ar.repaired.ttTarget, undefined, ar.repaired);
    t.eq('floor: a real time beside a junk one survives', ar.goodSurvives, 700, ar);
    t.ok('and only the junk one is dropped', ar.badTargetDropped, ar);

    /* ---- the endurance block (v325) ---------------------------------------
       `prep.date` was stored and counted down and NOTHING scheduled against
       it — the timelineWeeks defect verbatim. THE 10% RULE IS THE POINT:
       running volume that climbs faster than about a tenth a week is how
       people arrive at selection injured rather than fit.

       And the rule governs the CURVE, not the step back up out of a down
       week. A naive week-on-week assertion would fail on correct code and
       then get "fixed" by removing the down weeks, which is the opposite of
       what the plan needs. */
    const en = await page.evaluate(() => {
      const keep = JSON.parse(JSON.stringify(STATE.prep || {}));
      const keepDays = JSON.parse(JSON.stringify(nut().days || {}));
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
      const o = {};

      STATE.prep = {};
      o.noDate = !!enduranceWeek().noDate;
      o.noDateSaysSo = /Set your test date and this becomes a plan/.test(enduranceHTML());

      // nothing logged: it opens LOW and says the number is a floor
      STATE.prep = { date: iso(140), planFrom: iso(0) };
      const w1 = enduranceWeek();
      o.floorStart = { km: w1.km, estimated: w1.estimated, floor: PREP_FLOOR_KM };
      o.floorSaysSo = /Starting low, because nothing is logged yet/.test(enduranceHTML());

      // with real logged running it builds from what the athlete actually does
      const days = nut().days;
      for (let i = 1; i <= 21; i++) { const d = iso(-i);
        days[d] = days[d] || { water: 0, habits: {} };
        if (i % 2 === 0) { days[d].runVal = 5; days[d].runUnit = 'dist'; days[d].runLvl = 'steady'; } }
      o.trailing = Math.round(trailingRunKm() * 10) / 10;
      STATE.prep.planFrom = iso(0);
      const r1 = enduranceWeek();
      o.fromLogs = { km: r1.km, estimated: r1.estimated };

      // the ramp across eight weeks
      const weeks = [];
      /* TIME PASSING IS THE START MOVING BACK WITH ITS LOGS. This used to move
         planFrom back and leave the runs where they were, which only read as a
         climbing plan because the base was the LIVE trailing average — the
         v543 defect itself. The plan's base is the four weeks before the block
         opened, so each week re-seeds the same runs before its own planFrom. */
      const seedBefore = from => {
        Object.keys(days).forEach(k => { delete days[k].runVal; delete days[k].runUnit; delete days[k].runLvl; });
        for (let i = 1; i <= 21; i++) { const d = iso(from - i);
          days[d] = days[d] || { water: 0, habits: {} };
          if (i % 2 === 0) { days[d].runVal = 5; days[d].runUnit = 'dist'; days[d].runLvl = 'steady'; } }
      };
      for (let w = 0; w < 8; w++) { STATE.prep.planFrom = iso(-7 * w); seedBefore(-7 * w);
        const e = enduranceWeek(); weeks.push({ wk: e.wk, km: e.km, curve: e.curve, down: e.down }); }
      o.weeks = weeks;
      /* Read the app's OWN cap rather than restating it, and allow for the
         curve being rounded to one decimal for display — 18.3/16.7 reads as
         1.1038 against an exact 1.10. The allowance is the rounding, not
         slack in the rule. */
      o.cap = PREP_RAMP;
      o.curveClimb = weeks.slice(1).map((w, i) => w.curve / weeks[i].curve);
      o.curveWithinCap = weeks.slice(1).every((w, i) => w.curve <= weeks[i].curve * PREP_RAMP + 0.1);
      /* MEASURE THE PAYLOAD, NOT THE CONTAINER. `curve` is what the screen
         explains; `km` is what the athlete actually runs. A mutant that
         flattened km to the starting distance left curve climbing and walked
         through every assertion above. */
      const norm = weeks.filter(w => !w.down);
      o.kmClimbs = norm.slice(1).every((w, i) => w.km > norm[i].km);
      o.kmWithinCap = norm.slice(1).every((w, i) => w.km <= norm[i].km * Math.pow(PREP_RAMP, w.wk - norm[i].wk) + 0.1);
      o.downWeeks = weeks.filter(w => w.down).map(w => ({ wk: w.wk, km: w.km, curve: w.curve }));
      const bounce = [];
      weeks.forEach((w, i) => { if (i < 2 || !weeks[i - 1].down) return;
        bounce.push({ from: weeks[i - 2].km, to: w.km, weeksApart: 2 }); });
      o.bounce = bounce;

      STATE.prep.planFrom = iso(0);
      o.phases = [200, 80, 40, 10].map(d => { STATE.prep.date = iso(d); return prepPhase(); });
      STATE.prep.date = iso(10); const taper = enduranceWeek().km;
      STATE.prep.date = iso(140); const full = enduranceWeek().km;
      o.taperCuts = taper < full;

      /* Changing the test date must NOT restart a block already trained, and
         SETTING THE FIELD IS NOT DRIVING THE ROUTE — the stamping code lives
         in saveForceDate(), so a mutant that re-stamps on every save walked
         straight through a check that assigned STATE.prep.date by hand. */
      STATE.prep = { date: iso(140), planFrom: iso(-35) };
      const before = prepWeekNo(), stampedBefore = STATE.prep.planFrom;
      openForceDate();
      const di = document.querySelector('#fq-date');
      if (di) { di.value = iso(90); saveForceDate(); }
      try { closeSheet(); } catch (e) {}
      o.drovenSave = !!di && STATE.prep.date === iso(90);
      o.planFromKept = STATE.prep.planFrom === stampedBefore && prepWeekNo() === before;
      /* And the FLOOR: a first-ever save must stamp one, or nothing ever
         progresses past week 1. */
      STATE.prep = {};
      openForceDate();
      const di2 = document.querySelector('#fq-date');
      if (di2) { di2.value = iso(140); saveForceDate(); }
      try { closeSheet(); } catch (e) {}
      o.firstSaveStamps = typeof STATE.prep.planFrom === 'string';
      /* A record with no stamp reads as week 1 — the fail-safe direction,
         because it prescribes LESS, not more. */
      delete STATE.prep.planFrom;
      o.noStampIsWeekOne = prepWeekNo() === 1;
      STATE.prep.planFrom = 'soon';
      normalizeState();
      o.junkStampDropped = STATE.prep.planFrom === undefined;

      STATE.prep = keep; nut().days = keepDays;
      return o;
    });

    t.ok('with no test date there is no plan, and it says so', en.noDate && en.noDateSaysSo, en);
    /* PIN THE VALUE, not just "it equals its own constant" — comparing the app
       to itself passes however high the floor is raised, and guessing high is
       the failure that costs a tendon. */
    t.eq('the opening floor is a genuinely conservative number', en.floorStart.floor, 8, en);
    t.eq('with nothing logged it opens there', en.floorStart.km, 8, en);
    t.ok('and says the number is a floor, not a measurement', en.floorSaysSo, en);
    t.ok('guard: the seeded runs really are ~17 km a week',
      en.trailing > 12 && en.trailing < 22, en);
    t.eq('with runs logged it builds from what the athlete actually does',
      en.fromLogs.km, en.trailing, en);
    t.ok('and stops calling the figure an estimate', !en.fromLogs.estimated, en);
    /* THE RULE. */
    t.eq('guard: the cap is the app\'s own constant, not a number restated here',
      en.cap, 1.10, en);
    t.ok('the underlying curve never climbs faster than the cap',
      en.curveWithinCap, { curveClimb: en.curveClimb, weeks: en.weeks });
    /* And the number the athlete actually runs. */
    t.ok('the prescribed distance really climbs week on week', en.kmClimbs, en.weeks);
    t.ok('and never faster than the cap either', en.kmWithinCap, en.weeks);
    t.ok('guard: and it really does climb — a flat curve satisfies the cap trivially',
      en.curveClimb.every(x => x > 1.0), { curveClimb: en.curveClimb });
    /* Every fourth week is a real cut. A plan with no down weeks is a plan
       that ends in a deload the athlete did not choose. */
    t.ok('guard: there is at least one down week in eight', en.downWeeks.length >= 1, en);
    t.ok('a down week is a genuine cut against its own curve',
      en.downWeeks.every(w => w.km < w.curve * 0.85), en.downWeeks);
    /* And the bounce out of one is still capped against the last UNCUT week —
       a naive week-on-week assertion fails here on correct code. */
    t.ok('guard: there is a bounce out of a down week to check', en.bounce.length >= 1, en);
    t.ok('coming out of a down week is capped against the last uncut week',
      en.bounce.every(b => b.to <= b.from * Math.pow(en.cap, b.weeksApart) + 0.1), en.bounce);
    t.eq('the phases run base, build, sharpen, taper', en.phases,
      ['base', 'build', 'sharpen', 'taper'], en);
    t.ok('and the taper actually cuts volume', en.taperCuts, en);
    /* Changing the date must not restart a block already trained. */
    t.ok('guard: the save really was driven through the sheet', en.drovenSave, en);
    t.ok('changing the test date keeps the plan running from when it started', en.planFromKept, en);
    t.ok('floor: a first-ever save does stamp one', en.firstSaveStamps, en);
    t.ok('a record with no stamp reads as week one — it prescribes less, not more',
      en.noStampIsWeekOne, en);
    t.ok('and a junk stamp is dropped', en.junkStampDropped, en);

    /* ---- the plan matches its own phase notes (v330) ---------------------

       Every note in PREP_PHASE_NOTE is a specification, and three of the four
       described a plan the code did not produce. Measured over a 20-week
       block before the fix:

         build   "one tempo AND one interval session"  -> no intervals at all
         build   "on top of it, not instead of it"     -> a base run REPLACED
         sharpen "volume holds"                        -> 30.4 -> 36.8 -> 40.4
         taper   "the intensity stays"                 -> intervals dropped

       The sharpen one is the safety-relevant one: two hard sessions out of
       three, at the HIGHEST volume of the block, with the easy base run gone.
       Peak distance and peak intensity in the same three weeks. */
    const pn = await page.evaluate(() => {
      const o = {};
      const keep = JSON.parse(JSON.stringify(STATE.prep || {}));
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
      /* A top-level `const` is NOT a window property — only function
         declarations are — so `window.PREP_PATHS` reads undefined
         however healthy the app is. Reference the bare identifier. */
      o.namesExist = ['enduranceWeek', 'prepPhase', 'prepClimbWeeks'].every(n => typeof window[n] === 'function')
        && typeof PREP_PATHS === 'object' && typeof PREP_PHASE_NOTE === 'object'
        && typeof prepSessions === 'function'
        && Array.isArray(RUN_SESSIONS);
      if (!o.namesExist) return o;

      /* Walk a real 20-week block by moving planFrom back a week at a time,
         so every reading comes from the app's own phase arithmetic rather
         than from a phase name assigned by the check. */
      o.weeks = [];
      for (let w = 1; w <= 20; w++) {
        STATE.prep = { planFrom: iso(-(w - 1) * 7), date: iso((21 - w) * 7), path: 'assaulter' };
        const e = enduranceWeek();
        o.weeks.push({ wk: e.wk, left: e.left, phase: e.phase, km: e.km,
                       curve: e.curve, down: !!e.down, sess: e.sessions.slice() });
      }
      o.phasesSeen = Array.from(new Set(o.weeks.map(w => w.phase)));
      /* This block was written for the ASSAULTER plan and asserts that plan
         matches its own notes. Since v340 the default path is Operator, whose
         build phase deliberately runs no track intervals — so the path is set
         explicitly rather than inherited, and the operator plan gets its own
         note-matching block of its own. */
      o.notes = JSON.parse(JSON.stringify(PREP_PATHS.assaulter.notes));
      /* The per-path table, since v340 — the balance assertions below read
         the BUILT plan, so they hold whichever path is current. */
      o.table = JSON.parse(JSON.stringify(PREP_PATHS.assaulter.sessions));
      o.pathUnderTest = prepPath();
      /* The easy-run id, read off the app rather than restated. */
      o.easyIds = RUN_SESSIONS.filter(s => s.pace === 'easy').map(s => s.id);
      o.hardIds = RUN_SESSIONS.filter(s => s.pace === 'tempo' || s.pace === 'intervals').map(s => s.id);
      /* Minutes, so the balance can be stated in the currency that matters
         rather than in session counts. */
      o.mins = {}; RUN_SESSIONS.forEach(x => o.mins[x.id] = x.mins);
      STATE.prep = keep;
      return o;
    });

    t.ok('guard: every name this block calls exists', pn.namesExist, pn);
    /* Guard immediately, before the first line that assumes the payload
       exists. Without this the block THREW rather than naming a failed
       check, which hides which property broke. */
    if (!pn.namesExist || !Array.isArray(pn.weeks)) {
      t.ok('guard: the block collected a 20-week plan to assert on', false, pn);
    } else {
    t.ok('guard: all four phases really occur in a 20-week block',
      ['base', 'build', 'sharpen', 'taper'].every(p => pn.phasesSeen.indexOf(p) >= 0), pn.phasesSeen);
    t.ok('guard: the app declares easy and hard sessions to compare',
      pn.easyIds.length >= 1 && pn.hardIds.length >= 2, { easy: pn.easyIds, hard: pn.hardIds });

    const byPhase = p => pn.weeks.filter(w => w.phase === p);

    /* EVERY phase keeps its easy running. Roughly four fifths of endurance
       running should be easy at every level, and sharpen used to be
       two-thirds hard.

       "Has at least one easy session" is NOT the assertion — the LONG RUN is
       also pace:'easy', so deleting the short base run leaves it true. Two
       mutants escaped on exactly that. The requirement is a BALANCE: never
       more hard sessions than easy ones, and more easy minutes than hard. */
    ['base', 'build', 'sharpen', 'taper'].forEach(p => {
      const wk = byPhase(p)[0];
      const easy = wk.sess.filter(id => pn.easyIds.indexOf(id) >= 0);
      const hard = wk.sess.filter(id => pn.hardIds.indexOf(id) >= 0);
      const sum = ids => ids.reduce((a, id) => a + (pn.mins[id] || 0), 0);
      t.ok('the ' + p + ' phase never runs more hard sessions than easy ones',
        easy.length >= hard.length, { phase: p, sess: wk.sess, easy, hard });
      t.ok('and spends more minutes easy than hard in ' + p,
        sum(easy) > sum(hard), { phase: p, easyMin: sum(easy), hardMin: sum(hard) });
    });

    /* build's note names a tempo AND an interval session, and says they go on
       top rather than instead. Both halves are assertions about the plan. */
    {
      const b = byPhase('build')[0], base = byPhase('base')[0];
      t.ok('build runs the tempo session its note promises', b.sess.indexOf('tempo') >= 0, b);
      t.ok('and the interval session its note promises', b.sess.indexOf('intervals') >= 0, b);
      t.ok('and they go ON TOP — build has more sessions than base, not the same count',
        b.sess.length > base.sess.length, { base: base.sess, build: b.sess });
      /* FLOOR: the easy running the note says "stays" really is still there. */
      t.ok('and the easy running stays',
        b.sess.filter(id => pn.easyIds.indexOf(id) >= 0).length >= 1, b);
    }

    /* sharpen's note says volume HOLDS. Read the payload — the distance the
       athlete runs — across every sharpen week that is not a planned cut. */
    {
      const sh = byPhase('sharpen').filter(w => !w.down);
      t.ok('guard: there are at least two full sharpen weeks to compare', sh.length >= 2, sh);
      const first = sh[0].km;
      t.ok('volume holds across sharpen, as its note says',
        sh.every(w => Math.abs(w.km - first) <= 0.2), sh.map(w => w.wk + ':' + w.km).join(' '));
      /* …and the underlying CURVE stops climbing too, not just the shown
         number — a taper-style multiplier on a still-climbing curve would
         satisfy the line above while the plan underneath kept growing. */
      const curves = byPhase('sharpen').map(w => w.curve);
      t.ok('and the curve underneath it stops climbing as well',
        curves.every(c => Math.abs(c - curves[0]) <= 0.2), curves);
    }

    /* FLOOR: it must still CLIMB where it is supposed to. A plan that never
       climbed at all would satisfy "volume holds" perfectly. */
    {
      const early = pn.weeks.filter(w => (w.phase === 'base' || w.phase === 'build') && !w.down);
      t.ok('guard: there are early weeks to check', early.length >= 4, early.length);
      t.ok('but the volume genuinely climbs through base and build',
        early[early.length - 1].curve > early[0].curve * 1.5,
        { from: early[0].curve, to: early[early.length - 1].curve });
      /* and the plateau is a number the athlete EARNED, not a constant: it is
         where the climb reached, so a bigger starting week gives a bigger
         plateau. A hardcoded ceiling would fail this. */
      t.ok('and the plateau is where the climb reached, not a fixed ceiling',
        byPhase('sharpen')[0].curve > early[0].curve * 1.5,
        { start: early[0].curve, plateau: byPhase('sharpen')[0].curve });
    }

    /* taper: volume down from the plateau, intensity kept. */
    {
      const tp = byPhase('taper'), sh = byPhase('sharpen').filter(w => !w.down);
      t.ok('guard: there is a taper and a sharpen plateau to compare',
        tp.length >= 1 && sh.length >= 1, { tp: tp.length, sh: sh.length });
      t.ok('the taper cuts volume against the plateau it came off',
        tp.every(w => w.km < sh[0].km * 0.8), { taper: tp.map(w => w.km), plateau: sh[0].km });
      t.ok('and the intensity stays, as its note says',
        tp.every(w => w.sess.some(id => pn.hardIds.indexOf(id) >= 0)), tp.map(w => w.sess));
      /* FLOOR: "intensity stays" must not mean "nothing changed" — the taper
         is a smaller week, not the sharpen week with a different label. */
      t.ok('but the taper really is a lighter week than sharpen',
        tp[0].sess.length < sh[0].sess.length, { taper: tp[0].sess, sharpen: sh[0].sess });
    }

    /* And the notes still SAY these things. Change one and change the plan
       with it — that is the whole defect this block exists for. */
    t.ok('build’s note still promises a tempo and an interval session',
      /tempo/i.test(pn.notes.build) && /interval/i.test(pn.notes.build), pn.notes.build);
    t.ok('sharpen’s note still says volume holds', /volume holds/i.test(pn.notes.sharpen), pn.notes.sharpen);
    t.ok('taper’s note still says the intensity stays',
      /intensity stays/i.test(pn.notes.taper), pn.notes.taper);
    t.ok('and base’s note still says almost all of it is easy',
      /easy/i.test(pn.notes.base), pn.notes.base);
    }
    /* ---- constants that were declared and never read (v331) --------------

       A sweep for every ALLCAPS top-level const and how often it is READ found
       three that were never read once:

         RUN_TT_M        "the distance the time trial is run over" — while
                         "2.4 km time trial" was written out by hand in THREE
                         places. Editing the constant moved nothing; editing
                         one string left the other two disagreeing with it.
                         The five-diets shape, again.
         PREP_TAPER_DAYS "freshness in, volume out" — and WRONG: prepPhase()
                         tapers at two WEEKS, so it claimed 10 days while the
                         code did 14. A number that looks like a setting and
                         is not is the voicePitch trap.
         RUN_SESSION_IDS dead outright — runSession() already membership-tests.

       And v330's own prepClimbWeeks() had introduced a SECOND copy of the
       sharpen boundary beside prepPhase()'s. Fixing one instance is not
       fixing the class, including when the instance is your own. */
    const dc = await page.evaluate(() => {
      const o = {};
      o.namesExist = typeof runTTLabel === 'function'
        && typeof RUN_TT_M === 'number'
        && typeof PREP_TAPER_WEEKS === 'number' && typeof PREP_SHARPEN_WEEKS === 'number';
      if (!o.namesExist) return o;
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
      const keep = JSON.parse(JSON.stringify(STATE.prep || {}));

      /* The label is DERIVED, and the check reads the constant rather than
         restating "2.4 km" — asserting the literal would pass on a hardcoded
         string, which is the defect. */
      o.label = runTTLabel();
      o.wantsKm = String(RUN_TT_M / 1000);
      o.labelFromConstant = o.label.indexOf(o.wantsKm) === 0;
      /* Every surface must move with it. Rendered text, not the source. */
      o.ttSessionName = (RUN_SESSIONS.find(x => x.id === 'tt') || {}).name;
      STATE.prep = { date: iso(60), planFrom: iso(0) };
      const seen = () => document.body.innerText.replace(/\s+/g, ' ');
      try { openArmyRun(); o.onArmyCard = seen().indexOf(o.label) >= 0; } catch (e) { o.onArmyCard = 'threw'; }
      try { closeSheet(); } catch (e) {}
      try { openRunTT(); o.onEntrySheet = seen().indexOf(o.label) >= 0; } catch (e) { o.onEntrySheet = 'threw'; }
      try { closeSheet(); } catch (e) {}
      /* FLOOR: no surface still carries a hand-written distance, and each of
         the three really CALLS the derivation.

         Scan the SOURCE, because a hardcoded string that happens to match
         today's constant is indistinguishable on screen — four mutants that
         reverted the label escaped a rendered-text check. And take the
         BIGGEST inline script: the first one on this page is two characters
         long, which is the wrong-script-element trap already recorded here. */
      const src = [...document.querySelectorAll('script:not([src])')]
        .map(e => e.textContent).sort((a, b) => b.length - a.length)[0];
      o.srcIsApp = src.indexOf('function runTTLabel') >= 0;
      o.handWritten = (src.match(/2\.4 km time trial/g) || []).length;
      /* Three sites must each call it: the session row, the army card, the
         entry sheet. Counting the calls is what makes reverting ONE of them
         fail rather than only reverting all three. */
      /* Call sites only — `function runTTLabel()` matches the same pattern,
         so counting raw occurrences reads one too many. */
      o.labelCalls = (src.match(/runTTLabel\(\)/g) || []).length
        - (src.match(/function\s+runTTLabel\(\)/g) || []).length;
      /* And the derivation reads the constant rather than restating it. */
      o.labelSrc = runTTLabel.toString();
      o.labelReadsConstant = /RUN_TT_M/.test(o.labelSrc);

      /* The taper and sharpen boundaries live in exactly one place each. */
      STATE.prep = { planFrom: iso(0) };
      o.phaseAt = {};
      [200, 80, 45, 20, 15, 8].forEach(d => { STATE.prep.date = iso(d); o.phaseAt[d] = prepPhase(); });
      /* Read the boundary out of the app, then prove the phase really turns
         there — a check that restated 2 and 6 would pass on any constant. */
      const atWeeks = w => { STATE.prep.date = iso(w * 7 + 1); return prepPhase(); };
      o.taperInside = atWeeks(PREP_TAPER_WEEKS - 1);
      o.taperOutside = atWeeks(PREP_TAPER_WEEKS + 1);
      o.sharpenInside = atWeeks(PREP_SHARPEN_WEEKS - 1);
      o.sharpenOutside = atWeeks(PREP_SHARPEN_WEEKS + 1);
      /* prepClimbWeeks() must read the SAME boundary, not a second copy —
         v330 shipped one. Move the plateau and the climb must move with it. */
      o.climbSrc = prepClimbWeeks.toString();
      o.climbUsesConstant = /PREP_SHARPEN_WEEKS/.test(o.climbSrc);
      o.climbHasLiteral = /\bleft\s*-\s*6\b/.test(o.climbSrc);

      /* A top-level `const` is NOT a window property, so `typeof
         window.PREP_TAPER_DAYS === 'undefined'` is true whether or not the
         constant exists — the check passed on nothing and a mutant restoring
         it walked straight through. Scan the source for the DECLARATION. */
      o.deadGone = !/\bconst\s+RUN_SESSION_IDS\s*=/.test(src)
        && !/\bconst\s+PREP_TAPER_DAYS\s*=/.test(src);
      STATE.prep = keep;
      return o;
    });

    t.ok('guard: every name this block calls exists', dc.namesExist, dc);
    if (!dc.namesExist) {
      t.ok('guard: the block collected something to assert on', false, dc);
    } else {
      /* The label is built from the constant, on every surface. */
      t.ok('the time-trial label is derived from RUN_TT_M', dc.labelFromConstant,
        { label: dc.label, wants: dc.wantsKm });
      t.eq('and the session row uses it', dc.ttSessionName, dc.label);
      t.ok('and the army-running card shows it', dc.onArmyCard === true, dc);
      t.ok('and the entry sheet shows it', dc.onEntrySheet === true, dc);
      /* FLOOR: and nothing writes the distance out by hand any more. Three
         copies is how the five diets drifted. */
      t.ok('guard: the source scanned really is the app', dc.srcIsApp, dc);
      t.eq('no surface hardcodes the distance any more', dc.handWritten, 0);
        /* A FLOOR, NOT A FIXED COUNT. This demanded exactly three call sites, and
         v389's day-90 board added two more — both DERIVING the label, which is
         the behaviour the check exists to require. A hardcoded count fails on
         a correct change; what has to hold is that every site derives and none
         hardcodes, which the assertion above states. */
    t.ok('and every site that names it calls the derivation', dc.labelCalls >= 3,
      'call sites: ' + dc.labelCalls);
      t.ok('which itself reads the constant', dc.labelReadsConstant, dc.labelSrc);

      /* The phase boundaries are single-sourced, and really bite where the
         constants say. Restating 2 and 6 here would pass on any value. */
      t.ok('the taper starts inside PREP_TAPER_WEEKS', dc.taperInside === 'taper',
        { weeks: dc.taperInside });
      t.ok('and has not started outside it', dc.taperOutside !== 'taper',
        { weeks: dc.taperOutside });
      t.ok('sharpening starts inside PREP_SHARPEN_WEEKS', dc.sharpenInside === 'sharpen',
        { weeks: dc.sharpenInside });
      t.ok('and has not started outside it', dc.sharpenOutside !== 'sharpen',
        { weeks: dc.sharpenOutside });
      /* v330 introduced a second copy of the sharpen boundary in its own new
         function. Assert on the SOURCE, because a literal 6 and the constant
         are indistinguishable from the output while both are 6. */
      t.ok('the volume plateau reads the same boundary constant', dc.climbUsesConstant, dc.climbSrc);
      t.ok('and does not carry a second copy of the number', !dc.climbHasLiteral, dc.climbSrc);

      t.ok('and the constants that were never read are gone', dc.deadGone, dc);
    }
    /* ---- the two plans, added together (v332) ---------------------------

       Found by driving the army-prep athlete across subsystems rather than by
       reading code. The endurance plan ramps from what was logged RUNNING and
       the ruck ladder from what was logged RUCKING; each caps its own curve at
       10% a week, and each has a floor for an athlete with nothing logged IN
       THAT MODE. Neither read the other — and a rucked kilometre and a run
       kilometre are absorbed by the same tissue. Measured before the fix:

         rucks 25 km/wk, never runs -> 27.5 ruck + 8.8 run = 36.3, +45% in ONE WEEK
         runs  25 km/wk, never rucks -> 27.5 run + 5.5 ruck = 33.0, +32% in one week

       and no surface showed the combined figure at all.

       THE FIX WARNS, IT DOES NOT RESIZE, and three measured wrong turns are
       why. A flat cap cut a legal 6.7%/wk plan; a compounding one constrained
       nothing; and proportional scaling under a one-week cap suppressed the
       plan being FOLLOWED because of a plan being ignored — "is the other mode
       on its floor?" stays true forever for an athlete who never takes it up. */
    const fl = await page.evaluate(() => {
      const o = {};
      o.namesExist = ['trailingFootKm', 'footNewMode', 'fitFootKm', 'footLoadHTML',
                      'enduranceWeek', 'ruckLadderWeek'].every(n => typeof window[n] === 'function');
      if (!o.namesExist) return o;
      const keepPrep = JSON.parse(JSON.stringify(STATE.prep || {}));
      const keepDays = JSON.parse(JSON.stringify(nut().days || {}));
      const keepKg = STATE.nutrition.weightKg, keepLb = STATE.profile.ruckLb;
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
      const strip = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      STATE.nutrition.weightKg = 86; STATE.profile.ruckLb = 30;
      const n = nut();
      /* `climb` makes the logged weeks RISE, which is what an athlete
         following the plan actually does. A flat six weeks of logs while the
         plan climbs is not a legal athlete, it is one who has fallen behind —
         and the warning correctly fires on them, which is how the first
         version of this block failed on correct code. */
      const shot = (rk, rn, w, climb) => { n.days = {};
        for (let x = 0; x < 6; x++) {
          const f = climb ? Math.pow(1 / 1.10, x) : 1;   // x=0 is the most recent week
          if (rk) n.days[iso(-(x * 7 + 1))] = { water: 0, habits: {}, ruckUnit: 'dist', ruckVal: rk / f };
          if (rn) n.days[iso(-(x * 7 + 3))] = { water: 0, habits: {}, runUnit: 'dist', runVal: rn / f };
        }
        STATE.prep = { date: iso((16 - w) * 7), planFrom: iso(-w * 7) };
        const E = enduranceWeek(), L = ruckLadderWeek();
        return { logged: Math.round(((trailingRuckKm() || 0) + (trailingRunKm() || 0)) * 10) / 10,
                 ruck: L.km, run: E.km, sum: Math.round((L.km + E.km) * 10) / 10,
                 reported: E.footTotal, ruckReported: L.footTotal,
                 step: E.footStep, from: E.footFrom, big: !!E.footBig, ruckBig: !!L.footBig,
                 newMode: E.footNew, added: E.footAdded,
                 card: strip(enduranceHTML()), ruckCard: strip(ruckLadderHTML()),
                 /* …and it must be VISIBLE. strip() keeps the text of a
                    `hidden` element, so a mutant that hid the note rather
                    than deleting it walked through a text-only assertion. */
                 hiddenNote: /<[^>]*\bhidden\b[^>]*>[^<]*(together|on your feet)/.test(enduranceHTML())
                   || /<[^>]*\bhidden\b[^>]*>[^<]*(together|on your feet)/.test(ruckLadderHTML()) }; };

      /* An athlete who has actually been following the plan: both modes
         logged, and the logs RISING at the same 10% the plan uses. */
      o.balanced = shot(18.6, 12.4, 6, true);
      o.rucker   = shot(25, 0, 1);          // takes up running
      o.runner   = shot(0, 25, 1);          // takes up rucking
      o.nothing  = shot(0, 0, 1);           // a genuine beginner
      o.late     = shot(24.8, 18.2, 12, true);   // deep into a block, kept up
      /* …and the athlete who has NOT kept up is warned, which is correct:
         their legs only know what they have actually done. */
      o.behind   = shot(14, 7, 12);

      /* GUARD: the two functions read each other one level deep. A raw read
         must terminate and carry no combined figure of its own. */
      shot(25, 0, 1);
      o.rawTerminates = (() => { try { const a = enduranceWeek(true), b = ruckLadderWeek(true);
        return !!a && !!b && a.footTotal === null && b.footTotal === null; } catch (e) { return 'threw: ' + e.message; } })();
      o.warnPct = 0;

      STATE.prep = keepPrep; nut().days = keepDays;
      STATE.nutrition.weightKg = keepKg; STATE.profile.ruckLb = keepLb;
      return o;
    });

    t.ok('guard: every name this block calls exists', fl.namesExist, fl);
    if (!fl.namesExist) {
      t.ok('guard: the block collected something to assert on', false, fl);
    } else {
      t.ok('guard: reading a plan raw terminates and carries no combined figure',
        fl.rawTerminates === true, fl);

      /* NEITHER PLAN IS RESIZED. This is the whole design decision, and the
         floor that catches every version of the fix that got it wrong: the
         numbers each plan reports are its own. */
      [['balanced', 'a legal plan'], ['rucker', 'a rucker taking up running'],
       ['runner', 'a runner taking up rucking'], ['late', 'a plan deep into a block'],
       ['behind', 'an athlete behind their plan']].forEach(([k, label]) => {
        const c = fl[k];
        t.eq('the combined figure for ' + label + ' is the plain sum', c.reported, c.sum);
        t.ok('and ' + label + ' still gets real work in both modes',
          c.ruck > 0 && c.run > 0, { ruck: c.ruck, run: c.run });
      });
      /* FLOOR: a plan already inside its own rule keeps every kilometre, and
         the total is free to grow across a block. A cap held the total at
         +10% forever, which is a plateau, not a plan. */
      t.ok('a legal plan is left entirely alone', !fl.balanced.big, fl.balanced);
      t.ok('and the total grows across the block',
        fl.late.sum > fl.balanced.sum, { wk6: fl.balanced.sum, wk12: fl.late.sum });

      /* THE WARNING fires on the two introduction cases and names the step. */
      [['rucker', 'a rucker taking up running'], ['runner', 'a runner taking up rucking']].forEach(([k, label]) => {
        const c = fl[k];
        t.ok('guard: ' + label + ' really has history in one mode only', c.logged > 0, c);
        /* The precise condition: this athlete has NO history in one mode and
           real history in the other, so that mode opens at its floor. */
        t.ok('guard: ' + label + ' really has one brand-new mode',
          c.newMode === (k === 'rucker' ? 'run' : 'ruck'), c);
        t.ok(label + ' is warned that the new mode lands on top', c.big, c);
        t.ok('and the warning names how much is new', c.added > 0, c);
        t.ok('and what it is on top of', c.step !== null && c.step > 0,
          { step: c.step, from: c.from });
        t.ok('and names what it is a step up FROM', c.from !== null && c.from > 0, c);
        t.ok('and the warning reaches the sheet',
          c.card.indexOf('on your feet this week') >= 0, c.card.slice(0, 200));
        /* ONCE, NOT ONCE PER PLAN (v393). Both cards live in this one sheet —
           ruckLadderHTML() renders inside enduranceHTML() — and both read the
           same global answer from footNewMode(), which v332 made deliberate so
           they could never disagree. The consequence nobody measured is that
           they then printed the IDENTICAL sentence twice, a few lines apart.
           This used to assert presence on the ruck card as well, which is what
           pinned the duplication. The warning now sits on the card of the mode
           that is actually NEW, which is the plan its advice is about. */
        t.eq('and it is stated once in the sheet, not once per plan',
          (c.card.match(/on your feet this week/g) || []).length, 1, c.card.slice(0, 240));
        t.ok('on the card for the mode that is actually new',
          (c.newMode === 'ruck') === (c.ruckCard.indexOf('on your feet this week') >= 0),
          { newMode: c.newMode, onRuckCard: c.ruckCard.indexOf('on your feet this week') >= 0 });
      });

      /* FLOOR: a note that always fires is a note nobody reads. A legal plan
         still SHOWS the total — that is the second half of the fix — but does
         not claim anything is wrong with it. */
      t.ok('a legal plan still shows the combined distance',
        fl.balanced.card.indexOf(String(fl.balanced.sum)) >= 0, fl.balanced.card.slice(0, 200));
      t.ok('and shows it — not merely renders it hidden', !fl.balanced.hiddenNote, fl.balanced);
      /* The plain combined line is one fact about the pair, so it is stated
         once — on the running card, which renders first. */
      t.eq('and states it once, not once per plan',
        (fl.balanced.card.match(/on your feet this week/g) || []).length, 1,
        fl.balanced.card.slice(0, 240));
      /* AND ON WHICH CARD. Counting occurrences in the sheet is a statement
         about the CONTAINER; which card carries the line is the payload, and
         nothing asserted it. A mutant that swapped the test (card === 'run'
         instead of 'ruck') moved the total onto the ruck ladder and left the
         count at one, so it walked through every assertion above. The running
         card renders first, which is the whole reason it owns this line. */
      t.ok('on the running card, which renders first — not the ruck ladder',
        fl.balanced.ruckCard.indexOf('on your feet this week') < 0,
        fl.balanced.ruckCard.slice(0, 200));
      /* GUARD: the ruck card must really be rendering something, or "it is not
         on the ruck card" passes on an empty string. */
      t.ok('guard: the ruck ladder card really rendered', fl.balanced.ruckCard.length > 60,
        { len: fl.balanced.ruckCard.length });
      t.ok('but is not warned', !fl.balanced.big && fl.balanced.card.indexOf('% up on the') < 0,
        fl.balanced.card.slice(0, 200));
      t.ok('and neither is a plan deep into a block', !fl.late.big, fl.late);
      /* FLOOR: but an athlete who has NOT kept up IS warned. Their legs know
         only what they have done — the step is real for them even though the
         plan itself is legal. A warning that only ever read the plan would
         miss the one athlete it matters to. */
      t.ok('guard: the athlete behind their plan really is behind',
        fl.behind.logged < fl.behind.sum * 0.8, fl.behind);
      /* …and is NOT warned, because nothing is landing on top: both modes are
         already being done. Comparing the plan against the trailing average
         instead warned EVERY athlete from about week three, because each
         plan's curve compounds FROM that average — measured at +77% for a
         model athlete who had kept up perfectly. */
      t.ok('but is not told a mode is brand new', !fl.behind.big, fl.behind);
      /* FLOOR: a beginner has no history to step up FROM, so no warning is
         possible — and the floors stand untouched. */
      t.ok('a beginner with nothing logged keeps both floors and is not warned',
        !fl.nothing.big && fl.nothing.ruck > 0 && fl.nothing.run > 0, fl.nothing);
      /* A beginner has nothing in EITHER mode, so neither is "new on top of"
         the other — there is nothing to land on. */
      t.ok('and no mode is called brand new', fl.nothing.newMode === null, fl.nothing);

      /* Both cards report the SAME figure — one renderer, read twice. */
      t.eq('the two cards agree on the combined figure',
        fl.rucker.reported, fl.rucker.ruckReported);
    }
    /* ---- FORCE Combat, the Army standard (v333) --------------------------

       Researched at the athlete's request. The Canadian Army's soldier-first
       standard used to be the Battle Fitness Test — 13 km carrying 24.5 kg in
       2:26:20 — and FORCE COMBAT HAS REPLACED IT. That is why COMBAT_ASOF
       exists beside FORCE_ASOF: a retired standard is the most dangerous kind
       of number in a training app, because an athlete trains to it and nothing
       on screen says it stopped being the requirement.

       FORCE Combat is the SAME four events as the annual evaluation, run as
       one continuous circuit in a fixed order, in full fighting order, against
       a single clock — plus a 5 km march under 35 kg. The events are read from
       FORCE_EVENTS rather than restated, because a second copy of four times
       is a second place for them to drift.

       Cross-checked against the official manual: the app's existing 210 s,
       321 s, 51 s and pass/fail figures match it exactly. */
    const cb = await page.evaluate(() => {
      const o = {};
      o.namesExist = ['openCombat', 'openCombatLog', 'saveCombat', 'startCombatCircuit',
                      'combatVerdict', 'combatResult', 'combatOrder', 'combatMarchLb',
                      'combatMarchGap'].every(n => typeof window[n] === 'function')
        && typeof COMBAT_CIRCUIT_MAX === 'number' && Array.isArray(COMBAT_ORDER);
      if (!o.namesExist) return o;
      const keep = JSON.parse(JSON.stringify(STATE.prep || {}));
      const keepKg = STATE.nutrition.weightKg;
      const seen = () => document.body.innerText.replace(/\s+/g, ' ');

      /* The order IS the test, not a presentation choice. */
      o.order = combatOrder().map(e => e.id);
      o.orderCoversAll = o.order.length === FORCE_IDS.length
        && o.order.every(id => FORCE_IDS.indexOf(id) >= 0);
      /* …and it reads the SAME events, so the times cannot drift apart. */
      o.sameTimes = combatOrder().every(e => forceEvent(e.id) === e);

      /* Verdicts. Absent is "not measured", which is not "failed". */
      STATE.prep = {};
      o.unmeasured = { c: combatVerdict('circuit'), m: combatVerdict('march') };
      STATE.prep = { combatCircuit: COMBAT_CIRCUIT_MAX - 100, combatMarch: (COMBAT_MARCH_MIN[1] - 5) * 60 };
      o.pass = { c: combatVerdict('circuit'), m: combatVerdict('march') };
      STATE.prep = { combatCircuit: COMBAT_CIRCUIT_MAX + 100, combatMarch: (COMBAT_MARCH_MIN[1] + 10) * 60 };
      o.fail = { c: combatVerdict('circuit'), m: combatVerdict('march') };
      /* The boundary: exactly on the standard is a pass. */
      STATE.prep = { combatCircuit: COMBAT_CIRCUIT_MAX, combatMarch: COMBAT_MARCH_MIN[1] * 60 };
      o.onTheLine = { c: combatVerdict('circuit'), m: combatVerdict('march') };

      /* A backup can carry anything. */
      STATE.prep = { combatCircuit: 'fast', combatMarch: -5 };
      normalizeState();
      o.junkGone = STATE.prep.combatCircuit === undefined && STATE.prep.combatMarch === undefined;
      /* FLOOR: and a real result SURVIVES the repair. A repair that always
         wiped would satisfy the line above and destroy the measurement. */
      STATE.prep = { combatCircuit: 800, combatMarch: 3300 };
      normalizeState();
      o.realSurvives = STATE.prep.combatCircuit === 800 && STATE.prep.combatMarch === 3300;

      /* The load the app will not train anyone to, said out loud. */
      STATE.nutrition.weightKg = 86;
      o.marchLb = combatMarchLb();
      o.gap = combatMarchGap();
      STATE.prep = { date: '2026-12-01' };
      try { openCombat(); o.card = seen(); } catch (e) { o.card = 'THREW ' + e.message; }
      try { closeSheet(); } catch (e) {}
      /* FLOOR: a very heavy athlete whose own ceiling clears the standard is
         NOT warned. A note that always fires is a note nobody reads — and
         RUCK_LB_MAX would have to move for this, so it is exercised directly. */
      o.noGapWhenCeilingClears = (() => {
        const need = combatMarchLb();
        return need <= RUCK_LB_MAX ? 'unreachable' : (combatMarchGap() !== null);
      })();

      /* Carried out of the page. A top-level const is not on `window` and is
         not visible in Node either — referencing one from an assertion threw
         and the block reported "the test file itself threw" instead of naming
         a check. Same trap as PREP_PATHS two blocks up. */
      o.ffoKg = COMBAT_FFO_KG;
      o.circuitMax = COMBAT_CIRCUIT_MAX;
      o.marchWindow = COMBAT_MARCH_MIN.slice();

      STATE.prep = keep; STATE.nutrition.weightKg = keepKg;
      return o;
    });

    t.ok('guard: every name this block calls exists', cb.namesExist, cb);
    if (!cb.namesExist) {
      t.ok('guard: the block collected something to assert on', false, cb);
    } else {
      /* The order is the test. */
      t.eq('the circuit runs rushes, lift, shuttles, drag in that order',
        cb.order, ['rush', 'lift', 'shuttle', 'drag'], cb.order);
      t.ok('and covers every FORCE event, with no strays', cb.orderCoversAll, cb.order);
      /* The times are not restated — the circuit reads the same event objects
         the annual evaluation does, so they cannot drift apart. */
      t.ok('and reads the same events the annual evaluation does', cb.sameTimes, cb);

      /* Verdicts, including the boundary and the not-measured case. */
      t.ok('a result never entered is NOT a fail',
        cb.unmeasured.c === null && cb.unmeasured.m === null, cb.unmeasured);
      t.ok('inside the standard is a pass', cb.pass.c === 'pass' && cb.pass.m === 'pass', cb.pass);
      t.ok('outside it is not', cb.fail.c === 'fail' && cb.fail.m === 'fail', cb.fail);
      t.ok('and exactly on the standard is a pass',
        cb.onTheLine.c === 'pass' && cb.onTheLine.m === 'pass', cb.onTheLine);

      /* A backup can carry anything, and a real result must survive the repair. */
      t.ok('junk from an import is dropped, not read as a result', cb.junkGone, cb);
      t.ok('and a real result survives the repair', cb.realSurvives, cb);

      /* THE HONEST CONSTRAINT. 35 kg is 77 lb; the ladder stops at 60. The app
         says so rather than quietly clamping the standard, because an athlete
         training to a clamped number would not know it was not the standard. */
      t.eq('the march load is stated in pounds as well', cb.marchLb, 77);
      /* Guard IMMEDIATELY, before the first line that dereferences cb.gap.
         Two mutants — clamping the load, and never returning a gap — were
         caught by a TypeError rather than by a named check, which is still
         red but hides which property broke. */
      const gapOK = cb.gap !== null && typeof cb.gap === 'object'
        && cb.gap.need > cb.gap.ceil;
      t.ok('guard: it really is heavier than the ladder will go', gapOK, cb.gap);
      if (gapOK) {
        t.ok('and the card says the load is beyond what it will train you to',
          cb.card.indexOf('heavier than this app will train you to') >= 0, cb.card.slice(0, 200));
        t.ok('and names both numbers, not just the shortfall',
          cb.card.indexOf(String(cb.gap.need)) >= 0 && cb.card.indexOf(String(cb.gap.ceil)) >= 0, cb.gap);
      }

      /* The date stamp, for the same reason FORCE_ASOF has one — and this one
         matters more, because it replaced a standard people still train to. */
      t.ok('the figures are stamped with a date', cb.card.indexOf('as of') >= 0, cb.card.slice(0, 300));
      t.ok('and say the app cannot check them',
        cb.card.indexOf('cannot check them for you') >= 0, cb.card.slice(0, 400));
      t.ok('and name the standard it replaced',
        /Battle Fitness Test/.test(cb.card), cb.card.slice(0, 400));

      /* The circuit's whole difference from the annual evaluation is that the
         rest is gone. If the card does not say that, it is just a second copy
         of a screen the athlete already has. */
      t.ok('the card says the rest between events is what is taken away',
        /rest between events is what is taken away/.test(cb.card), cb.card.slice(0, 300));
      t.ok('and names the kit load worn for it',
        cb.card.indexOf(String(cb.ffoKg) + ' kg') >= 0, { want: cb.ffoKg, card: cb.card.slice(0, 300) });
    }
    /* ---- auditing v333 an hour after shipping it (v334) -------------------

       Two defects, both in code written the same evening, and both are
       lessons already in this file.

       THE KIT NOTE. `forceKitHTML()` returns real content and openForcePrep()
       renders it. openCombat() did not reference it at all — so an athlete
       with no sandbag saw the whole FORCE Combat standard and a "Run the
       circuit" button, with nothing saying three of the four events need kit
       they do not own. That is v322's own finding, one card over.

       THE HALF-ENFORCED WINDOW. The march card printed "In 50-60 minutes" and
       the verdict only checked the upper end, so a 20-minute entry read as a
       PASS. Five kilometres in twenty minutes is 15 km/h; under 77 lb the
       window is 5-6. A one-second circuit passed the same way. A promise in UI
       text with no code behind it. */
    const ca = await page.evaluate(() => {
      const o = {};
      o.namesExist = ['combatFloor', 'combatImplausible', 'openCombat', 'forceKitHTML']
        .every(n => typeof window[n] === 'function');
      if (!o.namesExist) return o;
      const keepPrep = JSON.parse(JSON.stringify(STATE.prep || {}));
      const keepGear = (STATE.profile.gear || []).slice();
      const txt = () => document.body.innerText.replace(/\s+/g, ' ');
      const card = () => { let t = ''; try { openCombat(); t = txt(); } catch (e) { t = 'THREW ' + e.message; }
        try { closeSheet(); } catch (e) {} return t; };

      /* The circuit floor is DERIVED from the events, not invented — so it
         moves if those standards ever do. */
      o.eventSum = FORCE_EVENTS.reduce((a, e) => a + (typeof e.max === 'number' ? e.max : 0), 0);
      o.floors = { circuit: combatFloor('circuit'), march: combatFloor('march') };
      o.marchWindowLo = COMBAT_MARCH_MIN[0];

      const imp = (k, v) => { STATE.prep = { [k === 'circuit' ? 'combatCircuit' : 'combatMarch']: v };
        return combatImplausible(k); };
      o.circuit = { one: imp('circuit', 1), half: imp('circuit', o.floors.circuit - 1),
                    onFloor: imp('circuit', o.floors.circuit),
                    real: imp('circuit', 800), slow: imp('circuit', 960) };
      o.march = { twenty: imp('march', 20 * 60), justUnder: imp('march', o.floors.march - 60),
                  onFloor: imp('march', o.floors.march),
                  real: imp('march', 55 * 60), slow: imp('march', 65 * 60) };
      /* …and an unmeasured result is not implausible either — there is no
         number to be implausible about. */
      STATE.prep = {}; o.unmeasured = { c: combatImplausible('circuit'), m: combatImplausible('march') };

      /* IMPLAUSIBLE IS NOT A FAIL. The app does not know whether arriving
         early fails the real evaluation, so it must not say that it does. */
      STATE.prep = { combatMarch: 20 * 60 };
      o.stillPasses = combatVerdict('march');

      /* The notes on the glass. */
      STATE.prep = { combatMarch: 20 * 60, combatCircuit: 60 };
      const bad = card();
      o.noteMarch = /faster than the \d+–\d+ minute window/.test(bad);
      o.noteCircuit = /faster than this circuit can be run/.test(bad);
      /* and it names the SPEED, which is what makes the number obviously
         wrong rather than merely flagged */
      o.kmh = (bad.match(/That is ([\d.]+) km\/h under (\d+) lb/) || []).slice(1);
      /* FLOOR: a note that always fires is a note nobody reads. */
      STATE.prep = { combatMarch: 55 * 60, combatCircuit: 800 };
      o.legitQuiet = !/faster than/.test(card());

      /* The kit note, both ways round. */
      STATE.profile.gear = keepGear.filter(g => g !== 'sandbag');
      o.kitWhenMissing = /tick .?Sandbag.? in Settings/i.test(card());
      STATE.profile.gear = keepGear.filter(g => g !== 'sandbag').concat('sandbag');
      o.kitQuietWhenOwned = !/tick .?Sandbag.? in Settings/i.test(card());
      /* …and it is the SAME renderer the FORCE prep card uses, so the two can
         never say different things. */
      o.sameRenderer = /forceKitHTML/.test(openCombat.toString())
        && /forceKitHTML/.test(openForcePrep.toString());

      STATE.prep = keepPrep; STATE.profile.gear = keepGear;
      return o;
    });

    t.ok('guard: every name this block calls exists', ca.namesExist, ca);
    if (!ca.namesExist) {
      t.ok('guard: the block collected something to assert on', false, ca);
    } else {
      /* The floors are derived, not invented. */
      t.ok('guard: the four events really declare timed standards', ca.eventSum > 0, ca);
      t.eq('the circuit floor is half the sum of the event standards',
        ca.floors.circuit, Math.round(ca.eventSum / 2));
      t.eq('and the march floor is the window’s own lower bound',
        ca.floors.march, ca.marchWindowLo * 60);

      /* Implausible times are flagged; real ones are not. */
      t.ok('a one-second circuit is flagged', ca.circuit.one, ca.circuit);
      t.ok('and anything under the floor', ca.circuit.half, ca.circuit);
      t.ok('but a time ON the floor is accepted', !ca.circuit.onFloor, ca.circuit);
      t.ok('and a real passing time is not flagged', !ca.circuit.real, ca.circuit);
      t.ok('nor a slow one — that is a fail, not an impossibility', !ca.circuit.slow, ca.circuit);
      t.ok('a twenty-minute loaded march is flagged', ca.march.twenty, ca.march);
      t.ok('and anything under the window', ca.march.justUnder, ca.march);
      t.ok('but a time ON the window is accepted', !ca.march.onFloor, ca.march);
      t.ok('and a real time inside it is not flagged', !ca.march.real, ca.march);
      t.ok('nor a slow one', !ca.march.slow, ca.march);
      /* FLOOR: nothing entered is not an implausible entry. */
      t.ok('and a result never entered is not flagged either',
        !ca.unmeasured.c && !ca.unmeasured.m, ca.unmeasured);

      /* The app does not claim to know something it does not. */
      t.eq('an implausible time is still not reported as a FAILURE', ca.stillPasses, 'pass');

      /* On the glass. */
      t.ok('the march note appears', ca.noteMarch, ca);
      t.ok('the circuit note appears', ca.noteCircuit, ca);
      t.ok('and the march note names the implied speed and the load',
        ca.kmh.length === 2 && +ca.kmh[0] > 10 && +ca.kmh[1] === 77, ca.kmh);
      t.ok('while a legitimate pair of results says nothing at all', ca.legitQuiet, ca);

      /* The kit note, and one renderer for it. */
      t.ok('the Combat card names the missing sandbag', ca.kitWhenMissing, ca);
      t.ok('and stays quiet once it is owned', ca.kitQuietWhenOwned, ca);
      t.ok('and both cards use the same renderer, so they cannot drift',
        ca.sameRenderer, ca);
    }
    /* ---- the Progress render cliff on old logs (v335) --------------------

       `commitSession()` stores the session's item list on the log. A log
       written BEFORE it did has to be rebuilt from the program engine to be
       counted at all — and Progress walks every session three times over:
       totalVolume(), and totalTUTSplit() twice, because totalTUT() and
       estCalories() each ask for it independently.

       Measured on a year of history (300 sessions, 365 nutrition days):

         logs carrying `items`  ->  Progress renders in   1 ms
         logs without it        ->  Progress renders in 123 ms

       allDonePairs() is 0.07 ms and one logItemsFor() is 0.15; three hundred
       of them is 37.9. It is the rebuild inside the walk — the same shape as
       the acwr() regression already recorded here.

       THE CHECK COUNTS REBUILDS, NOT MILLISECONDS. A timing assertion in CI
       is a flake waiting to happen; the number of times buildSession() is
       called is the payload and it is exact. */
    const pm = await page.evaluate(async () => {
      const o = {};
      o.namesExist = typeof logItemsFor === 'function' && typeof buildSession === 'function'
        && typeof render === 'function';
      if (!o.namesExist) return o;
      const keepLogs = STATE.logs, keepPtr = STATE.progressPtr, keepTab = (typeof PROGRESS_TAB !== 'undefined') ? PROGRESS_TAB : null;
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };

      /* Legacy logs: real ex[] data, but NO items array. */
      const mk = withItems => { STATE.logs = {};
        for (let i = 0; i < 40; i++) {
          const s = buildSession(i);
          const items = [...s.main, s.finisher].filter(Boolean);
          const l = { done: true, completedAt: iso(-Math.floor(i / 2)), sets: [1, 1, 1], vol: 1200, ex: {} };
          items.forEach(m => { l.ex[m.exId] = { sets: [1, 1, 1], actual: m.target }; });
          if (withItems) l.items = items.map(m => ({ exId: m.exId, sets: m.sets, target: m.target, unit: m.unit, rest: m.rest || 45 }));
          STATE.logs[i] = l;
        }
        STATE.progressPtr = 40; };

      /* Count rebuilds BY POINTER. Raw call counts include legitimate callers
         — today's own session is built once per paint — and switching tab
         inside the counted block triggers extra renders, which is how the
         first version of this check reported 203 for 40 sessions. DUPLICATES
         are the exact signal: the same session rebuilt twice in one paint is
         the waste, and nothing else is. */
      const countBuilds = fn => {
        const real = window.buildSession; const seen = [];
        window.buildSession = function (p) { seen.push(+p); return real.apply(this, arguments); };
        try { fn(); } finally { window.buildSession = real; }
        return { n: seen.length, distinct: new Set(seen).size, dupes: seen.length - new Set(seen).size };
      };
      mk(false); setProgressTab('summary'); go('progress');
      o.legacyRender = countBuilds(() => render());
      /* ---- AND THE SUB-TAB PATH, WHICH THIS BLOCK NEVER DROVE (v480) ------
         setProgressTab() calls renderProgress() directly, so before
         withItemsMemo() the three lifetime walks each rebuilt every legacy
         session with no memo at all. The check above drives render(), which is
         exactly why the gap survived it. Measured on 300 legacy logs:

           go('progress')             301 builds,   0 repeats,  84.5 ms
           setProgressTab('summary')  901 builds, 600 repeats, 234.0 ms
           after the fix              301 builds,   0 repeats,  76.7 ms  */
      o.legacySubtab = countBuilds(() => setProgressTab('summary'));
      o.subtabMemoDropped = _itemsMemo === null;
      /* RE-ENTRANT: the paint that OPENED the memo owns the drop. Without that
         an inner renderProgress() under render() clears the outer memo, and
         every reader after it in the same paint rebuilds from scratch. */
      _itemsMemo = new Map(); renderProgress();
      o.reentrantHeld = _itemsMemo instanceof Map; _itemsMemo = null;
      /* The same three readers with the memo dead and alive, so the saving is
         measured rather than inferred from a wall clock. */
      o.noMemo = countBuilds(() => { _itemsMemo = null; totalVolume(); totalTUT(); estCalories(); });
      o.withMemo = countBuilds(() => { _itemsMemo = new Map(); totalVolume(); totalTUT(); estCalories(); _itemsMemo = null; });
      mk(true);
      o.modernRender = countBuilds(() => render());

      /* THE FLOOR THAT MAKES IT SAFE: every number is identical whether the
         memo is live or not. A cache over lifetime totals that changed one of
         them would be far worse than a slow tab. */
      mk(false);
      _itemsMemo = null;
      const cold = { vol: JSON.stringify(totalVolume()), tut: totalTUT(), kcal: estCalories() };
      _itemsMemo = new Map();
      const warm = { vol: JSON.stringify(totalVolume()), tut: totalTUT(), kcal: estCalories() };
      _itemsMemo = null;
      o.cold = cold; o.warm = warm;
      o.identical = JSON.stringify(cold) === JSON.stringify(warm);
      /* guard: the totals are real numbers, not zeroes agreeing with zeroes */
      o.realTotals = cold.tut > 0 && cold.kcal > 0 && JSON.parse(cold.vol).sets > 0;

      /* The memo must not outlive its paint. */
      render();
      o.clearedAfterRender = _itemsMemo === null;
      /* …including when the render THROWS — the error boundary retries, and a
         memo left behind could hand a stale session to the next paint. */
      const realRT = window.renderToday;
      window.renderToday = () => { throw new Error('probe'); };
      const ce = console.error; console.error = () => {};
      try { go('today'); render(); } catch (e) {} finally { window.renderToday = realRT; console.error = ce; }
      o.clearedAfterThrow = _itemsMemo === null;

      /* Nothing a renderer calls may WRITE a memo dependency — see the
         assertions in Node for why this is the invariant the memo rests on. */
      mk(false);
      const depWrites = [];
      /* Record EVERY assignment, not only the ones that change the value. The
         invariant is that a renderer does not WRITE these — a mutant that
         assigned the value already in place escaped a change-only watcher,
         and it is the write that breaks the memo's premise, not the delta. */
      ['adapt', 'progressPtr'].forEach(k => { let v = STATE[k];
        Object.defineProperty(STATE, k, { configurable: true,
          get() { return v; },
          set(nv) { depWrites.push(k + ':=' + nv); v = nv; } }); });
      const before = { b: JSON.stringify(STATE.baseline || null),
                       l: JSON.stringify(STATE.profile.limitations || null),
                       s: JSON.stringify(STATE.swaps || null) };
      ['today', 'program', 'fuel', 'progress', 'ref', 'guide'].forEach(tab => { go(tab); render(); });
      setProgressTab('summary'); go('progress'); render();
      o.depWrites = depWrites.slice(0, 6);
      o.baselineChanged = JSON.stringify(STATE.baseline || null) !== before.b;
      o.limitationsChanged = JSON.stringify(STATE.profile.limitations || null) !== before.l;
      o.swapsChanged = JSON.stringify(STATE.swaps || null) !== before.s;
      /* guard: a watcher that never fires would report "no writes" on any
         codebase at all. Prove it can see one. */
      const seenBefore = depWrites.length;
      STATE.progressPtr = STATE.progressPtr;      // an assignment, not a change
      o.watcherWorks = depWrites.length > seenBefore;
      ['adapt', 'progressPtr'].forEach(k => { const v = STATE[k];
        delete STATE[k]; STATE[k] = v; });

      /* The fast path is untouched: a log carrying items never rebuilds. */
      mk(true);
      const pairs = allDonePairs();
      o.storedItemsReturned = pairs.length > 0 && logItemsFor(pairs[0][0], pairs[0][1]) === STATE.logs[pairs[0][0]].items;

      STATE.logs = keepLogs; STATE.progressPtr = keepPtr;
      if (keepTab !== null) setProgressTab(keepTab);
      return o;
    });

    t.ok('guard: every name this block calls exists', pm.namesExist, pm);
    if (!pm.namesExist) {
      t.ok('guard: the block collected something to assert on', false, pm);
    } else {
      /* guard: three walks over the same 40 sessions really do repeat work */
      t.eq('guard: without the memo the three readers rebuild 120 times', pm.noMemo.n, 120);
      t.eq('guard: and only 40 of those are distinct sessions', pm.noMemo.distinct, 40);
      t.eq('guard: so 80 of them are the same session built again', pm.noMemo.dupes, 80);
      /* THE PAYLOAD: with the memo, every one of those duplicates is gone. */
      t.eq('with the memo the same three readers rebuild 40 times', pm.withMemo.n, 40);
      t.eq('and no session is ever built twice', pm.withMemo.dupes, 0);
      /* …and that holds through a whole Progress render, not just the three
         readers called by hand. */
      t.eq('a Progress render builds no session twice', pm.legacyRender.dupes, 0);
      /* guard: the sub-tab paint really does walk every legacy session, or
         "no repeats" is satisfied by a paint that rebuilt nothing at all. */
      t.ok('guard: a sub-tab tap rebuilds all 40 legacy sessions',
        pm.legacySubtab.distinct >= 40, pm.legacySubtab);
      /* THE PAYLOAD: the sub-tab tap is a paint like any other. */
      t.eq('a Progress SUB-TAB tap builds no session twice', pm.legacySubtab.dupes, 0);
      t.ok('and its memo does not outlive that paint either', pm.subtabMemoDropped, pm);
      t.ok('an inner renderProgress() leaves the outer paint memo alone',
        pm.reentrantHeld, pm);
      /* FLOOR: and a log carrying its items is not rebuilt at all — the only
         session built during a modern render is today's own. */
      t.ok('a log carrying its item list is never rebuilt',
        pm.modernRender.distinct <= 1, pm.modernRender);
      t.eq('and nothing is built twice there either', pm.modernRender.dupes, 0);
      t.ok('and logItemsFor hands back the stored array itself', pm.storedItemsReturned, pm);

      /* THE FLOOR THAT MAKES A CACHE OVER LIFETIME TOTALS ACCEPTABLE. */
      t.ok('guard: the totals are real figures, not zeroes', pm.realTotals, pm.cold);
      t.ok('every lifetime figure is identical with the memo live or dead',
        pm.identical, { cold: pm.cold, warm: pm.warm });

      /* A memo that outlived its paint could hand a stale session to the next. */
      t.ok('the memo is dropped when the render finishes', pm.clearedAfterRender, pm);
      t.ok('and when the render throws', pm.clearedAfterThrow, pm);

      /* THE INVARIANT THE WHOLE MEMO RESTS ON, asserted rather than assumed.
         buildSession(p) reads adapt, the baseline, the limitations and the
         swaps. Caching it within a paint is only safe because nothing a
         renderer calls WRITES any of them — and a comment claiming an
         invariant is not the invariant, which this file has recorded three
         times. Measured across all six tabs: zero writes.

         If a future renderer ever does write one, the memo goes silently
         stale and this is what says so. */
      t.eq('no render writes anything the memo depends on', pm.depWrites, []);
      t.ok('and the baseline, limitations and swaps are untouched too',
        !pm.baselineChanged && !pm.limitationsChanged && !pm.swapsChanged, pm);
      /* guard: the watcher really would have seen a write. */
      t.ok('guard: the dependency watcher fires on a real write', pm.watcherWorks, pm);
    }






    /* ---- the ruck ladder (v326) --------------------------------------------
       v325 scheduled the running and left the rucking as a SENTENCE — "build
       the distance or the load, never both" — with nothing scheduling it. Same
       countdown-not-a-plan gap prep.date had, one variable over.

       THE RULE IS DISTANCE OR LOAD, NEVER BOTH IN THE SAME WEEK. A ruck is
       carried by the same tissue that absorbs every step, so raising two
       things at once is how a back goes. */
    const rk = await page.evaluate(() => {
      const keep = { prep: JSON.parse(JSON.stringify(STATE.prep || {})),
                     days: JSON.parse(JSON.stringify(nut().days || {})),
                     kg: STATE.nutrition.weightKg, lb: STATE.profile.ruckLb };
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
      const o = {};
      STATE.nutrition.weightKg = 86;

      STATE.prep = {};
      o.noDate = !!ruckLadderWeek().noDate;
      o.noDateRendersNothing = ruckLadderHTML() === '';

      STATE.prep = { date: iso(180), planFrom: iso(0) };
      const w1 = ruckLadderWeek();
      o.floor = { km: w1.km, lb: w1.lb, estimated: w1.estimated,
                  floorKm: PREP_RUCK_FLOOR_KM, lightestPlate: RUCK_PLATES[0] };
      o.floorSaysSo = /Starting light, because nothing is logged yet/.test(ruckLadderHTML());

      // walk sixteen weeks
      const weeks = [];
      for (let w = 0; w < 16; w++) { STATE.prep.planFrom = iso(-7 * w);
        const x = ruckLadderWeek();
        weeks.push({ wk: x.wk, km: x.curve, lb: x.lb, down: x.down, climbing: x.climbing }); }
      o.weeks = weeks;
      const both = [];
      for (let i = 1; i < weeks.length; i++) {
        if (weeks[i].km > weeks[i - 1].km + 0.05 && weeks[i].lb > weeks[i - 1].lb) both.push(weeks[i].wk); }
      o.bothClimbed = both;
      o.kmClimbed = weeks[weeks.length - 1].km > weeks[0].km;
      o.lbClimbed = weeks[weeks.length - 1].lb > weeks[0].lb;
      o.downWeeks = weeks.filter(w => w.down).length;
      /* MEASURE THE CUT, not the flag. A mutant that removed the loop's down
         branch left the flag set by a second writer and walked through a check
         that counted flags — week 4 climbed and still rendered as a rest. */
      o.downWeeksReallyCut = weeks.every((w, i) => i === 0 || !w.down || w.km <= weeks[i - 1].km + 0.05);
      o.downShown = weeks.filter(w => w.down).map(w => ({ wk: w.wk, km: w.km, prev: (weeks[w.wk - 2] || {}).km }));
      o.loadWeeks = weeks.filter(w => w.climbing === 'load').length;
      // and the distance HOLDS on a load week
      o.heldOnLoadWeek = weeks.every((w, i) => i === 0 || w.climbing !== 'load' || Math.abs(w.km - weeks[i - 1].km) < 0.06);

      /* Both ceilings are live. The bodyweight one binds for a lighter athlete
         and the plate maximum binds for a heavier one — a check at only one of
         them passes on half the code. */
      o.ceilings = [55, 70, 110].map(kg => { STATE.nutrition.weightKg = kg; return ruckLoadCeilLb(); });
      STATE.nutrition.weightKg = null;
      o.ceilNoWeight = ruckLoadCeilLb();
      STATE.nutrition.weightKg = 86;

      // with rucks logged it builds from what the athlete actually carries
      const days = nut().days;
      for (let i = 1; i <= 21; i++) { const d = iso(-i);
        days[d] = days[d] || { water: 0, habits: {} };
        if (i % 3 === 0) { days[d].ruckVal = 6; days[d].ruckUnit = 'dist'; days[d].ruckLvl = 'brisk'; } }
      STATE.profile.ruckLb = 30;
      STATE.prep.planFrom = iso(0);
      const fromLogs = ruckLadderWeek();
      o.fromLogs = { km: fromLogs.km, lb: fromLogs.lb, estimated: fromLogs.estimated };
      o.trailing = Math.round(trailingRuckKm() * 10) / 10;

      STATE.prep = keep.prep; nut().days = keep.days;
      STATE.nutrition.weightKg = keep.kg; STATE.profile.ruckLb = keep.lb;
      return o;
    });

    t.ok('with no test date there is no ruck plan', rk.noDate, rk);
    t.ok('and nothing is rendered for one', rk.noDateRendersNothing, rk);
    /* THE RULE. */
    t.eq('across sixteen weeks, distance and load never climb together',
      rk.bothClimbed, [], { bothClimbed: rk.bothClimbed, weeks: rk.weeks });
    /* THE FLOORS UNDER IT — "never both" is trivially satisfied by nothing
       ever climbing, which would be a plan that goes nowhere. */
    t.ok('the distance really does climb across the block', rk.kmClimbed, rk.weeks);
    t.ok('and so does the load', rk.lbClimbed, rk.weeks);
    t.ok('guard: there really are load weeks in sixteen', rk.loadWeeks >= 3, rk);
    t.ok('and down weeks', rk.downWeeks >= 3, rk);
    t.ok('a down week does not climb — the flag and the distance agree',
      rk.downWeeksReallyCut, rk.downShown);
    t.ok('the distance HOLDS on a week the load climbs', rk.heldOnLoadWeek, rk.weeks);
    /* Nothing logged opens light and says the number is a floor. */
    t.eq('with nothing logged it opens at the floor distance', rk.floor.km, rk.floor.floorKm, rk);
    t.eq('under the lightest plate', rk.floor.lb, rk.floor.lightestPlate, rk);
    t.eq('and the floor is a genuinely light opening', rk.floor.floorKm, 5, rk);
    t.eq('and the lightest plate really is the lightest', rk.floor.lightestPlate, 10, rk);
    t.ok('and it says the number is a floor, not a measurement', rk.floorSaysSo, rk);
    /* BOTH ceilings, because a check at one passes on half the code. */
    t.ok('a lighter athlete is capped by their bodyweight, not the plate rack',
      rk.ceilings[0] < 60 && rk.ceilings[0] > 20, rk.ceilings);
    t.eq('and a heavier one by the plate maximum', rk.ceilings[2], 60, rk.ceilings);
    t.ok('guard: the two ceilings really are different', rk.ceilings[0] !== rk.ceilings[2], rk.ceilings);
    t.eq('with no bodyweight on file it falls back to the plate maximum', rk.ceilNoWeight, 60, rk);
    /* And it reads what the athlete actually does. */
    t.ok('guard: the seeded rucks really are ~12 km a week',
      rk.trailing > 8 && rk.trailing < 20, rk);
    t.eq('with rucks logged it builds from the real distance', rk.fromLogs.km, rk.trailing, rk);
    t.eq('and from the plate they actually carry', rk.fromLogs.lb, 30, rk);
    t.ok('and stops calling it an estimate', !rk.fromLogs.estimated, rk);
    /* THE FLOOR under the note. */
    t.eq('floor: with the sandbag owned there is nothing to say', r.kitNoteWithBag, '', r);
    t.ok('and the sheet is quiet about kit', r.sheetWithBagQuiet, r);
    t.ok('and the button offers all four', r.buttonSaysFour, r);
    /* And the refusal, exercised directly because it is unreachable today. */
    t.eq('guard: with nothing available at all, nothing is available', r.availWhenNothing, 0, r);
    t.ok('a session with no performable movement is refused, not built empty',
      !r.builtWhenNothing, r);
    t.ok('and says why', /sandbag/i.test(r.refusalToast), r);
  }

  {
    const r = await page.evaluate(() => {
      openPlayer();
      if (!PLAYER) return { skip: true };
      PLAYER.i = 0; PLAYER.s = 0;
      const m = plCur();
      if (!(m.sets >= 1)) { playerQuit(); return { skip: true }; }
      PLAYER.s = m.sets - 1;   // the LAST set, so the "record actual" branch runs
      PLAYER.repN = m.target; PLAYER.total = m.target; PLAYER.remain = 0;

      plAfterSet();
      const successToast = document.querySelector('#toast').textContent;
      playerQuit();

      // fresh session for the isolated failure path
      openPlayer();
      if (!PLAYER) return { skip: true };
      PLAYER.i = 0; PLAYER.s = 0;
      const m2 = plCur();
      PLAYER.s = m2.sets - 1;
      PLAYER.repN = m2.target; PLAYER.total = m2.target; PLAYER.remain = 0;
      const orig = window.markSetFromTimer;
      window.markSetFromTimer = () => { throw new Error('forced'); };
      plAfterSet();
      window.markSetFromTimer = orig;
      const failToast = document.querySelector('#toast').textContent;
      playerQuit();

      return { successToast, failToast };
    });
    if (r.skip) { t.fail('could not drive a completable set to test plAfterSet', r); }
    else {
      t.ok('a normal completed set does not warn about a save failure', !/may not have saved/.test(r.successToast), r.successToast);
      t.ok('but a forced logging failure surfaces a toast instead of staying silent', /may not have saved/.test(r.failToast), r.failToast);
    }
  }

  // ---- the plan's LABEL respected the unit setting and its NUMBER did not --
  /* Every distance surface in this app converts through kmToShow() — the bike
     card, the ruck card, the run card's own advice line, the Progress activity
     rows. The endurance and ruck PLANS did not: they wrote the two halves of a
     figure as separate expressions, `${w.km} ${distUnit()}`, so an imperial
     athlete was shown the plan's 8 km as "8 mi".

     That is 61% more running than prescribed, in week 1, on the one plan in
     this app whose entire purpose is to cap weekly growth at 10% — the injury
     the plan exists to prevent, delivered by the plan.

     Both mechanisms are exercised, because a check at one unit passes on half
     the code: the metric athlete's figure must be UNCHANGED (a "convert
     everything" fix that also converted for them fails here), and the imperial
     athlete's must be the real converted VALUE rather than merely a different
     one. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      for (const n of ['enduranceHTML', 'ruckLadderHTML', 'enduranceWeek', 'ruckLadderWeek',
                       'distShow', 'kmToShow', 'runPaceLabel', 'runTTLabel'])
        if (typeof window[n] !== 'function') (o.absent = o.absent || []).push(n);
      if (o.absent) return o;
      STATE.profile.gear = ['ruck', 'sandbag', 'bike'];
      STATE.nutrition.weightKg = 86;
      /* A TEST DATE TWELVE WEEKS OUT, from today. This was the literal
         '2026-12-01', so on December 2, 2026 the plan correctly answered "your
         test date has passed" and every check below read an empty week — red on
         main as much as on any branch, with no app change at all (v547). A
         fixed date in a check is a check that expires. */
      STATE.prep = { date: (() => { const d = new Date(); d.setDate(d.getDate() + 84); return localISO(d); })() };
      save();
      const txt = h => { const d = document.createElement('div'); d.innerHTML = h;
        return (d.innerText || d.textContent || '').replace(/\s+/g, ' '); };
      const grab = () => ({
        runKm: enduranceWeek().km, ruckKm: ruckLadderWeek().km,
        footKm: enduranceWeek().footTotal,
        end: txt(enduranceHTML()), ruck: txt(ruckLadderHTML()),
        paceSteady: runPaceLabel('steady'), tt: runTTLabel(),
        pacesAll: RUN_PACES.map(p => runPaceLabel(p.k)),
      });
      STATE.profile.unit = 'cm'; save(); o.metric = grab();
      STATE.profile.unit = 'in'; save(); o.imp = grab();
      o.trueRunMi = Math.round(o.imp.runKm * 0.621371 * 10) / 10;
      o.trueRuckMi = Math.round(o.imp.ruckKm * 0.621371 * 10) / 10;
      o.trueFootMi = Math.round(o.imp.footKm * 0.621371 * 10) / 10;
      STATE.profile.unit = 'cm'; save();
      return o;
    });
    t.ok('guard: the plan really produced a running distance to argue about',
      !r.absent && r.imp && r.imp.runKm > 0 && r.imp.ruckKm > 0, r);
    t.ok('guard: and the two units genuinely differ for it',
      r.trueRunMi !== r.imp.runKm, r);
    // the metric athlete is untouched — the floor an over-eager fix fails
    t.ok('a metric athlete still reads the plan in kilometres',
      r.metric.end.includes(r.metric.runKm + ' km running this week'), r.metric.end.slice(0, 160));
    t.ok('and their ruck week too',
      r.metric.ruck.includes(r.metric.ruckKm + ' km this week'), r.metric.ruck.slice(0, 160));
    // the imperial athlete reads the CONVERTED figure, pinned by value
    t.ok('an imperial athlete reads the converted running distance',
      r.imp.end.includes(r.trueRunMi + ' mi running this week'), { want: r.trueRunMi, got: r.imp.end.slice(0, 160) });
    t.ok('and never the raw kilometre figure wearing a mile label',
      !r.imp.end.includes(r.imp.runKm + ' mi running this week'), r.imp.end.slice(0, 160));
    t.ok('the ruck week converts too',
      r.imp.ruck.includes(r.trueRuckMi + ' mi this week'), { want: r.trueRuckMi, got: r.imp.ruck.slice(0, 160) });
    t.ok('guard: the combined foot total is a real figure to convert',
      r.imp.footKm > 0 && r.trueFootMi !== r.imp.footKm, r);
    t.ok('and so does the combined distance on your feet',
      r.imp.end.includes('together: ' + r.trueFootMi + ' mi on your feet'),
      { want: r.trueFootMi, got: r.imp.end.slice(0, 240) });
    t.ok('never the raw kilometre total wearing a mile label',
      !r.imp.end.includes('together: ' + r.imp.footKm + ' mi on your feet'),
      r.imp.end.slice(0, 240));

    // ---- the run card's pace, which the ruck card next door already converts
    t.eq('the run pace is per kilometre for a metric athlete', r.metric.paceSteady, '6:11 /km', r);
    t.eq('and per mile for an imperial one', r.imp.paceSteady, '9:57 /mi', r);
    t.ok('and no pace ever prints a sixtieth second',
      ![...r.metric.pacesAll, ...r.imp.pacesAll].some(x => /:60\b/.test(x)),
      [r.metric.pacesAll, r.imp.pacesAll]);
    /* None of the four real paces lands on a rounded 60th second, so the carry
       cannot fire on today's table and a mutant deleting it would walk through
       the sweep above. Exercised directly instead — the same technique the
       hardness-band and anchor-unit guards use — with a synthetic pace chosen
       so 60/kmh comes to 7.996 minutes: 0.996 x 60 rounds to 60. */
    const sixty = await page.evaluate(() => {
      STATE.profile.unit = 'cm'; save();
      RUN_PACES.push({ k: '_probe60', kmh: 60 / 7.996, label: 'probe', rpe: '', cue: '', met: 9 });
      const raw = 60 / kmToShow(60 / 7.996);
      const out = { label: runPaceLabel('_probe60'), mins: raw,
                    secs: Math.round((raw - Math.floor(raw)) * 60) };
      RUN_PACES.pop();
      return out;
    });
    t.eq('guard: the synthetic pace really does round its seconds to 60', sixty.secs, 60, sixty);
    t.eq('a pace whose seconds round to 60 carries into the minute', sixty.label, '8:00 /km', sixty);

    // ---- the floor: a PUBLISHED standard keeps the unit it was published in
    /* The CAF's own test is 2.4 km, the way FORCE's sandbag is 20 kg and its
       shuttle is 20 m. Converting a named standard to "1.5 mi" would satisfy
       every assertion above and is the wrong answer — the athlete is training
       for the figure their unit will actually quote at them. */
    t.eq('the named time trial stays in its published unit for a metric athlete', r.metric.tt, '2.4 km time trial', r);
    t.eq('and for an imperial one', r.imp.tt, '2.4 km time trial', r);

    /* Sweeping the CLASS rather than the two sites that prompted the round
       found one more: Reference's bike-levels table printed a raw `km/h` with
       the unit hardcoded into the sentence. Honest — the number and the label
       agreed — but the bike CARD two screens away shows the same table in
       mi/h, and one table described in two units is the "same number, two
       labels" the Progress summary was cleaned of. */
    const ref = await page.evaluate(() => {
      const o = {};
      /* #v-ref, not #view-ref — and scoped to it, because document.body's own
         innerHTML contains the app's source. Reference has two panes since
         v314, so landing on the tab is not the same as landing on the pane. */
      const read = () => { REF_TAB = 'food'; renderRef();
        const v = document.querySelector('#v-ref');
        return v ? (v.innerText || v.textContent || '').replace(/\s+/g, ' ') : '(no view)'; };
      STATE.profile.unit = 'cm'; save(); o.metric = read();
      STATE.profile.unit = 'in'; save(); o.imp = read();
      STATE.profile.unit = 'cm'; save();
      o.fastest = BIKE_LEVELS[BIKE_LEVELS.length - 1].kmh;
      o.fastestMi = Math.round(BIKE_LEVELS[BIKE_LEVELS.length - 1].kmh * 0.621371 * 10) / 10;
      return o;
    });
    t.ok('guard: the bike-levels table really is on Reference',
      /on the road/.test(ref.metric) && /on the road/.test(ref.imp), ref.metric.slice(0, 120));
    t.ok('a metric athlete reads the bike levels in km/h',
      ref.metric.includes(ref.fastest + ' km/h on the road'), { want: ref.fastest, got: ref.metric.slice(0, 400) });
    t.ok('an imperial athlete reads them in mi/h',
      ref.imp.includes(ref.fastestMi + ' mi/h on the road'), { want: ref.fastestMi, got: ref.imp.slice(0, 400) });
    t.ok('and never the raw km/h figure wearing a mile label',
      !ref.imp.includes(ref.fastest + ' mi/h'), ref.imp.slice(0, 400));
  }

  // ---- a 16-week block is worth measuring more than once -------------------
  /* The app already recorded FORCE results; what it had no way to say is WHEN
     a result was taken relative to the block, so every re-test overwrote the
     last and the athlete could not see whether the training moved anything.

     The checkpoint is DERIVED from the date, never stored as a flag, so a
     re-render, a reload and midnight all land on the right answer. And it
     FAILS CLOSED: no test date means no block, no checkpoint and no prompt —
     which is the floor that keeps an athlete who is not running a prep block
     from seeing any change at all. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      for (const n of ['prepCheckpoint', 'prepMidISO', 'prepMidDue', 'prepMidHTML',
                       'prepCheck', 'setForceResultQuiet', 'prepMidWeeksAway'])
        if (typeof window[n] !== 'function') (o.absent = o.absent || []).push(n);
      if (o.absent) return o;
      const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
      const txt = h => { const e = document.createElement('div'); e.innerHTML = h;
        return (e.innerText || e.textContent || '').replace(/\s+/g, ' '); };
      const at = (startAgo, toTest) => { STATE.prep = { date: d(toTest), planFrom: d(-startAgo) }; save();
        return { cp: prepCheckpoint(), due: prepMidDue(), away: prepMidWeeksAway(), card: txt(prepMidHTML()) }; };

      o.early = at(28, 84);        // 4 weeks into 16
      o.atMid = at(56, 56);        // halfway
      o.past  = at(112, -1);       // the test has been and gone
      // FLOOR: no block at all
      STATE.prep = {}; save();
      o.noDate = { cp: prepCheckpoint(), mid: prepMidISO(), due: prepMidDue(), card: txt(prepMidHTML()) };
      // and a result logged with no block still records, exactly as before
      o.noBlockWrote = setForceResultQuiet('lift', 200);
      o.noBlockResult = prep().results.lift;
      o.noBlockChecks = prep().checks;

      // a real block: log three in the initial window, two better ones at the midpoint
      STATE.prep = { date: d(84), planFrom: d(-28) }; save();
      ['lift', 'shuttle', 'rush'].forEach((id, i) => setForceResultQuiet(id, [190, 300, 48][i]));
      o.initialSlot = JSON.parse(JSON.stringify((prep().checks || {}).initial || {}));
      STATE.prep.date = d(28); STATE.prep.planFrom = d(-28); save();
      o.dueBeforeLogging = prepMidDue();
      o.cardWhenDue = txt(prepMidHTML());
      ['lift', 'shuttle'].forEach((id, i) => setForceResultQuiet(id, [172, 285][i]));
      o.dueAfterLogging = prepMidDue();
      o.card = txt(prepMidHTML());
      o.latest = JSON.parse(JSON.stringify(prep().results));
      o.midSlot = JSON.parse(JSON.stringify((prep().checks || {}).mid || {}));

      // junk written straight into STATE by an import
      STATE.prep = { date: d(28), planFrom: d(-28),
        checks: { mid: { at: 'yesterday', results: { lift: 172, bogus: 5, shuttle: 'fast' } },
                  nonsense: { results: { lift: 1 } }, initial: { results: {} } } };
      normalizeState();
      o.repaired = JSON.parse(JSON.stringify(prep().checks || {}));
      /* A DATED RECORD IS HISTORY, so it renders whenever it exists — not only
         while the block happens to be past its midpoint. Pushing the test date
         out moves the midpoint and puts the athlete back in the initial
         window; the first version returned the countdown there and nothing
         else, so an assessment they had already recorded vanished from the
         card. Only the PROMPT depends on where the block is now. */
      STATE.prep = { date: d(28), planFrom: d(-28) }; save();
      setForceResultQuiet('lift', 172);
      o.beforeMove = { cp: prepCheckpoint(), card: txt(prepMidHTML()) };
      STATE.prep.date = d(112); save();               // the evaluation is rescheduled
      o.afterMove = { cp: prepCheckpoint(), card: txt(prepMidHTML()),
                      kept: JSON.parse(JSON.stringify(prep().checks || {})) };

      /* And the FINAL window, which nothing else here reached — a mutant that
         labelled every record "Midpoint" escaped until this case existed. */
      STATE.prep = { date: d(-1), planFrom: d(-113) }; save();
      setForceResultQuiet('lift', 160);
      o.final = { cp: prepCheckpoint(), card: txt(prepMidHTML()) };

      /* CALLING THE HELPER IS NOT DRIVING THE ROUTE. Every assertion above
         reads prepMidHTML() directly, so a mutant that simply stopped
         rendering it on the prep sheet walked straight through — the same
         escape v292's Convert button and v301's fill produced, and the same
         one the path picker was rewritten for one version earlier. */
      STATE.prep = { date: d(28), planFrom: d(-28) }; save();
      openForcePrep();
      const sheet = document.querySelector('#sheet');
      o.sheetShowsDue = !!(sheet && /Midpoint assessment due/.test(sheet.innerText || sheet.textContent || ''));
      try { closeSheet(); } catch (e) {}
      STATE.prep = { date: d(84), planFrom: d(-28) }; save();
      openForcePrep();
      const sheet2 = document.querySelector('#sheet');
      o.sheetShowsComing = !!(sheet2 && /Midpoint assessment in/.test(sheet2.innerText || sheet2.textContent || ''));
      try { closeSheet(); } catch (e) {}
      STATE.prep = {}; save();
      return o;
    });
    t.ok('guard: every name this block calls exists', !r.absent, r);
    if (!r.absent) {
      // the checkpoint is derived, and it fails closed
      t.eq('four weeks into a sixteen-week block is the initial window', r.early.cp, 'initial', r.early);
      t.eq('and the card says how far off the midpoint is', r.early.away, 4, r.early);
      t.ok('naming it rather than only counting', /Midpoint assessment in/.test(r.early.card), r.early.card);
      t.eq('halfway to the test date is the midpoint window', r.atMid.cp, 'mid', r.atMid);
      t.eq('and after the test date it is the final one', r.past.cp, 'final', r.past);
      // FLOOR: an athlete with no prep block sees none of this
      t.eq('with no test date there is no checkpoint at all', r.noDate.cp, null, r.noDate);
      t.eq('and no midpoint to be due', r.noDate.due, false, r.noDate);
      t.eq('and the card renders nothing', r.noDate.card, '', r.noDate);
      t.ok('a result logged outside a block still records', r.noBlockWrote === true && r.noBlockResult === 200, r);
      t.eq('and creates no checkpoint record', r.noBlockChecks, undefined, r);

      // the prompt: fires when due, stops once answered
      t.ok('at the midpoint with nothing logged the assessment is due', r.dueBeforeLogging === true, r);
      t.ok('and the card says so', /Midpoint assessment due/.test(r.cardWhenDue), r.cardWhenDue.slice(0, 160));
      t.ok('once a result is logged it stops asking', r.dueAfterLogging === false, r);
      t.ok('and a note that has stopped firing is gone from the card',
        !/Midpoint assessment due/.test(r.card), r.card.slice(0, 160));

      // the comparison is the point of the prompt
      t.ok('the initial window kept its own dated record',
        r.initialSlot.results && r.initialSlot.results.lift === 190 && !!r.initialSlot.at, r.initialSlot);
      t.ok('and the midpoint kept a separate one',
        r.midSlot.results && r.midSlot.results.lift === 172, r.midSlot);
      t.ok('a faster time reads as an improvement, not merely as a change',
        /faster/.test(r.card) && !/slower/.test(r.card), r.card.slice(0, 300));
      t.ok('and it names what the figure was before',
        /was 3:10/.test(r.card), r.card.slice(0, 300));
      /* ABSENT IS NOT ZERO and it is not a failure — the two events that were
         never re-run say so rather than reading as 0:00 or as short. */
      t.ok('an event never re-tested says so',
        /not re-tested/.test(r.card) && !/0:00/.test(r.card), r.card.slice(0, 300));
      // the existing readers are untouched
      t.ok('prep.results still holds the LATEST figure every other reader uses',
        r.latest.lift === 172 && r.latest.shuttle === 285 && r.latest.rush === 48, r.latest);

      // the repair, driven through the boot path
      /* Guard before the first line that dereferences a slot: a repair that
         wipes everything leaves `mid` undefined, and the assertions below
         would THROW rather than naming which property broke. */
      t.ok('guard: the repair left a mid slot to inspect',
        !!(r.repaired && r.repaired.mid && r.repaired.mid.results), r.repaired);
      t.eq('an unknown checkpoint key is repaired away', r.repaired.nonsense, undefined, r.repaired);
      t.eq('a checkpoint whose results are all junk is removed', r.repaired.initial, undefined, r.repaired);
      t.eq('a bad event id is dropped', ((r.repaired.mid || {}).results || {}).bogus, undefined, r.repaired);
      t.eq('a non-number result is dropped rather than zeroed',
        ((r.repaired.mid || {}).results || {}).shuttle, undefined, r.repaired);
      t.eq('a malformed date is dropped', (r.repaired.mid || {}).at, undefined, r.repaired);
      t.eq('and the real result beside them survives', ((r.repaired.mid || {}).results || {}).lift, 172, r.repaired);
      // and it is on the sheet the athlete actually opens, not only in the helper
      t.eq('guard: a result logged after the test date lands in the final window', r.final.cp, 'final', r.final);
      t.ok('and its record is labelled Final, not Midpoint',
        /Final assessment/.test(r.final.card) && !/Midpoint assessment Recorded/.test(r.final.card),
        r.final.card.slice(0, 200));
      t.eq('guard: recording at the midpoint really put the block there', r.beforeMove.cp, 'mid', r.beforeMove);
      t.eq('pushing the test date out moves the block back to its initial window',
        r.afterMove.cp, 'initial', r.afterMove);
      t.ok('the record already made survives that move',
        !!(r.afterMove.kept.mid && r.afterMove.kept.mid.results.lift === 172), r.afterMove.kept);
      t.ok('and stays on the card rather than vanishing until the new midpoint',
        /Midpoint assessment Recorded/.test(r.afterMove.card) && /2:52/.test(r.afterMove.card),
        r.afterMove.card.slice(0, 220));
      t.ok('with the countdown to the NEW midpoint above it',
        /Midpoint assessment in/.test(r.afterMove.card), r.afterMove.card.slice(0, 220));
      t.ok('the prep sheet shows the assessment when it is due', r.sheetShowsDue, r);
      t.ok('and shows how far off it is when it is not', r.sheetShowsComing, r);
    }
  }

  // ---- two training paths, and the safety rules that outrank them ---------
  /* The block already knew how to ramp running and rucking. What it could not
     express is which of the two the athlete is training FOR — load carriage or
     running speed — so the bias was accidental rather than chosen.

     THE BIAS IS THE MIX, NEVER THE VOLUME. That is the whole safety argument
     and it is what these floors pin: both paths must run the SAME weekly
     distance, take the SAME down weeks, reach the SAME load ceiling, and never
     raise distance and load in one week. A path that moved volume would be a
     way around the 10% cap, which is the one rule this plan exists to enforce.

     And the paths must genuinely DIFFER — set A, fingerprint the program, set
     B, fingerprint again, assert they are not the same. A control the athlete
     sets that changes nothing is this repo's most-repeated dead-code shape. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      for (const n of ['prepPath', 'setPrepPath', 'prepSessions', 'prepPhaseNote',
                       'enduranceWeek', 'ruckLadderWeek', 'openForcePrep'])
        if (typeof window[n] !== 'function') (o.absent = o.absent || []).push(n);
      if (typeof PREP_PATHS !== 'object') (o.absent = o.absent || []).push('PREP_PATHS');
      if (o.absent) return o;
      STATE.profile.gear = ['ruck', 'sandbag', 'bike']; STATE.nutrition.weightKg = 86;
      const ahead = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
      const back = d => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
      /* Walk a real 16-week block: the date comes closer as the plan's start
         recedes, so the phase arithmetic is the app's and not the check's. */
      const fp = path => {
        const weeks = [];
        for (let w = 1; w <= 16; w++) {
          STATE.prep = { date: ahead(112 - (w - 1) * 7), path, planFrom: back((w - 1) * 7) };
          save();
          const e = enduranceWeek(), l = ruckLadderWeek();
          weeks.push({ w, phase: e.phase, km: e.km, sess: e.sessions.slice(),
                       note: e.note, ruckKm: l.km, lb: l.lb, climb: l.climbing, down: !!l.down });
        }
        return weeks;
      };
      o.op = fp('operator');
      o.as = fp('assaulter');
      o.pathKeys = PREP_PATH_KEYS.slice();
      o.stepLb = PREP_RUCK_STEP_LB;   // the app's own step, not a number restated here
      // the default, with nothing stored
      STATE.prep = { date: ahead(112) }; save();
      o.defaultPath = prepPath();
      // junk on the way IN must not reach STATE, and must not clear a good value
      try { setPrepPath('assaulter'); } catch (e) { o.setThrew = String(e.message); }
      o.afterGood = STATE.prep.path;
      try { setPrepPath('helicopter'); } catch (e) { o.junkThrew = String(e.message); }
      o.afterJunk = STATE.prep.path;
      /* TWO GUARDS MEAN TWO CHECKS. The setter is one route; importData()
         accepts arbitrary JSON and writes STATE directly, which only ever
         meets the normalizeState() repair. A mutant deleting that repair
         escaped every assertion above, because nothing drove the boot path.
         Assert the junk is gone from STATE, not from prepPath() — that getter
         sanitises its own read and would pass either way. */
      STATE.prep = { date: ahead(112), path: 'helicopter' };
      normalizeState();
      o.repairedAway = STATE.prep.path;
      STATE.prep = { date: ahead(112), path: 'assaulter' };
      normalizeState();
      o.repairKeepsGood = STATE.prep.path;
      /* CLICK the control the athlete taps, rather than searching the markup
         for the handler's name: a button rendered with a dead onclick keeps
         the string and does nothing. Same lesson as v292's Convert button. */
      STATE.prep = { date: ahead(112) }; save();
      openForcePrep();
      const sheet = document.querySelector('#sheet');
      o.sheetNamesBoth = !!(sheet && PREP_PATH_KEYS.every(k => sheet.innerHTML.includes(PREP_PATHS[k].label)));
      const btns = [...document.querySelectorAll('#sheet .daypick button')]
        .filter(b => /Operator|Assaulter/.test(b.textContent));
      o.pickerButtons = btns.length;
      const assa = btns.find(b => /Assaulter/.test(b.textContent));
      if (assa) assa.click();
      o.afterTap = STATE.prep.path;
      /* and the sheet repaints with the new pick selected — storing a value
         nothing shows back is half a control. */
      const lit = [...document.querySelectorAll('#sheet .daypick button.on')]
        .map(b => b.textContent.trim()).filter(t => /Operator|Assaulter/.test(t));
      o.litAfterTap = lit;
      const opb = [...document.querySelectorAll('#sheet .daypick button')].find(b => /Operator/.test(b.textContent));
      if (opb) opb.click();
      o.afterSecondTap = STATE.prep.path;
      try { closeSheet(); } catch (e) {}
      STATE.prep = {}; save();
      return o;
    });
    t.ok('guard: every name this block calls exists, and both blocks were built',
      !r.absent && Array.isArray(r.op) && r.op.length === 16 && r.as.length === 16, r);
    if (!r.absent && Array.isArray(r.op)) {
      const hard = ws => ws.filter(w => w.sess.indexOf('intervals') >= 0).length;
      const totalKm = ws => Math.round(ws.reduce((a, w) => a + w.km, 0));
      const loadWeeks = ws => ws.filter(w => w.climb === 'load').length;
      const downWeeks = ws => ws.filter(w => w.down).length;
      const raisedBoth = ws => { let n = 0; for (let i = 1; i < ws.length; i++)
        if (ws[i].climb === 'load' && ws[i].ruckKm > ws[i - 1].ruckKm) n++; return n; };

      // ---- the paths genuinely differ
      t.ok('the two paths do not build the same block',
        JSON.stringify(r.op) !== JSON.stringify(r.as), null);
      t.ok('the Operator path runs fewer interval weeks than the Assaulter path',
        hard(r.op) < hard(r.as), { operator: hard(r.op), assaulter: hard(r.as) });
      t.ok('guard: and the Assaulter path really runs some',
        hard(r.as) > 0, { assaulter: hard(r.as) });
      t.ok('the Operator path reaches each plate a week sooner',
        r.op.some((w, i) => w.lb > r.as[i].lb) && !r.op.some((w, i) => w.lb < r.as[i].lb),
        { operator: r.op.map(w => w.lb).join(','), assaulter: r.as.map(w => w.lb).join(',') });

      // ---- THE FLOORS: the safety rules outrank the path
      t.eq('both paths run the same total distance — the bias is the mix, not the volume',
        totalKm(r.op), totalKm(r.as), { operator: totalKm(r.op), assaulter: totalKm(r.as) });
      t.ok('guard: and that total is a real figure, not two zeroes agreeing',
        totalKm(r.op) > 50, totalKm(r.op));
      t.eq('both paths take the same number of down weeks',
        downWeeks(r.op), downWeeks(r.as), { operator: downWeeks(r.op), assaulter: downWeeks(r.as) });
      t.ok('guard: and there really are down weeks to count', downWeeks(r.op) > 0, downWeeks(r.op));
      t.eq('both paths raise the plate the same number of times',
        loadWeeks(r.op), loadWeeks(r.as), { operator: loadWeeks(r.op), assaulter: loadWeeks(r.as) });
      t.eq('both paths end on the same plate', r.op[15].lb, r.as[15].lb, { op: r.op[15].lb, as: r.as[15].lb });
      /* SWITCHING PATH MID-BLOCK is an edge the paths themselves created, and
         the ladder recomputes rather than remembering — so an athlete who
         changes their mind sees the plate move. Measured, the two ladders are
         offset by exactly one slot, so the gap is never more than a single
         5 lb step and it closes again within two weeks. That is a bounded,
         self-correcting, conservative move and needs no note; a gap of two
         steps would be a plate dropping 10 lb with nothing on screen to
         explain it, which is why the bound is pinned rather than assumed. */
      const gap = r.op.map((w, i) => Math.abs(w.lb - r.as[i].lb));
      t.ok('switching path never moves the plate by more than one step',
        Math.max(...gap) <= r.stepLb,
        { gaps: gap.join(','), step: r.stepLb });
      t.ok('guard: and the two ladders really do diverge somewhere',
        Math.max(...gap) > 0, gap.join(','));
      t.eq('the Operator path never raises distance and load in one week', raisedBoth(r.op), 0,
        r.op.map(w => w.w + ':' + w.climb + ':' + w.ruckKm));
      t.eq('and neither does the Assaulter path', raisedBoth(r.as), 0,
        r.as.map(w => w.w + ':' + w.climb + ':' + w.ruckKm));

      // ---- every phase keeps an easy run, on BOTH paths
      ['base', 'build', 'sharpen', 'taper'].forEach(p => {
        [['operator', r.op], ['assaulter', r.as]].forEach(([name, ws]) => {
          const wk = ws.filter(w => w.phase === p);
          if (!wk.length) return;
          t.ok('the ' + name + ' ' + p + ' phase keeps its easy running',
            wk.every(w => w.sess.indexOf('base') >= 0), { phase: p, path: name, sess: wk[0].sess });
        });
      });

      // ---- a promise in UI text is a specification, on EVERY path
      /* v330 fixed exactly this and giving one path a different plan brought it
         straight back: the shared build note promised an interval session the
         Operator path deliberately does not run. Each path's note has to
         describe that path's own plan. */
      const buildOp = r.op.find(w => w.phase === 'build');
      const buildAs = r.as.find(w => w.phase === 'build');
      t.ok('guard: both paths have a build week to read', !!buildOp && !!buildAs, { buildOp, buildAs });
      if (buildOp && buildAs) {
        /* A bare /interval/ test cannot tell "runs an interval session" from
           "track intervals WAIT for the sharpen phase" — the Operator note
           says the second, and the first version of this check read it as the
           first. Pin what each note actually specifies instead. */
        t.ok('the Operator build phase runs no intervals',
          buildOp.sess.indexOf('intervals') < 0, buildOp);
        t.ok('and its note says so rather than promising them',
          /wait|not yet|later|no track/i.test(buildOp.note) && !/one interval|an interval session/i.test(buildOp.note),
          { note: buildOp.note });
        t.ok('and the Assaulter build note still promises the intervals it does run',
          /interval/i.test(buildAs.note) && buildAs.sess.indexOf('intervals') >= 0,
          { note: buildAs.note, sess: buildAs.sess });
        t.ok('the two paths are not handed the same note',
          buildOp.note !== buildAs.note, { op: buildOp.note, as: buildAs.note });
      }

      // ---- the control itself
      t.eq('with nothing chosen the path falls back to Operator', r.defaultPath, 'operator', r);
      t.eq('a real path is stored', r.afterGood, 'assaulter', r);
      t.eq('and junk never reaches STATE, nor clears the value already there',
        r.afterJunk, 'assaulter', r);
      t.eq('a path written straight into STATE by an import is repaired away on boot',
        r.repairedAway, undefined, r);
      t.eq('and a real one written the same way survives that repair',
        r.repairKeepsGood, 'assaulter', r);
      t.eq('the prep sheet offers one button per path', r.pickerButtons, r.pathKeys.length, r);
      t.ok('and names both paths', r.sheetNamesBoth, r);
      t.eq('tapping a path stores it', r.afterTap, 'assaulter', r);
      t.eq('and the sheet repaints showing only that one selected',
        JSON.stringify(r.litAfterTap), JSON.stringify(['🏃 Assaulter']), r);
      t.eq('and tapping the other switches back', r.afterSecondTap, 'operator', r);
    }
  }

  // ---- a runless week the athlete WAS logging is a measured zero ----------
  /* trailingRunKm() averaged `buckets.filter(b => b > 0)` — every runless week
     thrown away. Measured, all three of these landed on the same 20 km
     prescription: someone who ran 20 km a week for a month, someone who ran
     20 km ONCE three weeks ago and used the app daily since, and someone who
     ran 20 km once and vanished. Three weeks detrained, then 20 km climbing to
     22 — the injury the 10% rule exists to prevent, arriving through the plan.

     The distinction the app can actually make is the one it already makes
     about food: a week with NO day entries is unknown and skipped, a week the
     athlete was using the app and did not run is a measured zero. That second
     floor is the discriminating one — an athlete who runs without opening the
     app must not be punished, so a fix that simply counted every week as zero
     fails it. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      for (const n of ['trailingRunKm', 'trailingRunStats', 'enduranceWeek', 'enduranceHTML'])
        if (typeof window[n] !== 'function') (o.absent = o.absent || []).push(n);
      if (o.absent) return o;
      STATE.profile.gear = ['ruck', 'bike']; STATE.nutrition.weightKg = 86;
      STATE.prep = { date: (() => { const x = new Date(); x.setDate(x.getDate() + 84); return x.toISOString().slice(0, 10); })() };
      const iso = d => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
      /* [days ago, km run that day, was the app in use that week] */
      const run = spec => {
        STATE.nutrition.days = {};
        spec.forEach(([ago, km, used]) => {
          const d = STATE.nutrition.days[iso(ago)] = {};
          if (km > 0) { d.runUnit = 'dist'; d.runVal = km; }
          if (used) d.steps = 6000;
        });
        save();
        const el = document.createElement('div'); el.innerHTML = enduranceHTML();
        const t = (el.innerText || el.textContent || '').replace(/\s+/g, ' ');
        const w = enduranceWeek();
        return { base: trailingRunKm(), km: w.km, blank: w.blank, est: w.estimated, txt: t };
      };
      o.consistent = run([[2, 20, 1], [9, 20, 1], [16, 20, 1], [23, 20, 1]]);
      o.lapsedLogging = run([[23, 20, 1], [16, 0, 1], [9, 0, 1], [2, 0, 1]]);
      o.lapsedSilent = run([[23, 20, 1]]);
      o.totalGap = run([[95, 30, 1], [100, 30, 1]]);
      STATE.nutrition.days = {}; save();
      return o;
    });
    t.ok('guard: the three athletes really did produce plans', !r.absent &&
      r.consistent.km > 0 && r.lapsedLogging.km > 0 && r.lapsedSilent.km > 0, r);
    // the floor: a consistent runner is untouched, and told nothing
    t.eq('four weeks of steady running reads as that weekly figure', r.consistent.base, 20, r.consistent);
    t.eq('and no runless weeks are reported', r.consistent.blank, 0, r.consistent);
    t.ok('so the card says nothing about missing weeks',
      !/weeks had no runs/.test(r.consistent.txt), r.consistent.txt.slice(0, 200));
    // the finding
    t.eq('one run in four weeks, with the app in daily use, reads as the average',
      r.lapsedLogging.base, 5, r.lapsedLogging);
    t.eq('and the runless weeks are counted, not skipped', r.lapsedLogging.blank, 3, r.lapsedLogging);
    t.ok('and the card says why the figure is what it is',
      /3 of the last 4 weeks had no runs/.test(r.lapsedLogging.txt),
      r.lapsedLogging.txt.slice(r.lapsedLogging.txt.indexOf('Built from'), 240));
    // the floor that stops "count every week as zero"
    t.eq('an athlete who runs but does not open the app is not punished for it',
      r.lapsedSilent.base, 20, r.lapsedSilent);
    t.eq('their weeks read as unknown rather than as zeros', r.lapsedSilent.blank, 0, r.lapsedSilent);
    // and nothing at all in the window is still the floor, not a zero
    t.eq('nothing inside the window is unknown, not zero', r.totalGap.base, null, r.totalGap);
    t.ok('so the plan opens at its floor and says it is estimating', r.totalGap.est === true, r.totalGap);
  }

  /* And the RUCK sibling, because the two plans ask the same question of
     different data and the whole point of one shared reader is that neither
     can drift from it. A mutant reverting only the ruck half escaped every
     check above — fixing one instance is not fixing the class, and neither is
     checking one. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      if (typeof trailingRuckKm !== 'function' || typeof trailingRuckStats !== 'function')
        return { absent: true };
      const iso = d => { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
      const ruck = spec => {
        STATE.nutrition.days = {};
        spec.forEach(([ago, km, used]) => {
          const d = STATE.nutrition.days[iso(ago)] = {};
          if (km > 0) { d.ruckUnit = 'dist'; d.ruckVal = km; }
          if (used) d.steps = 6000;
        });
        save();
        return { base: trailingRuckKm(), blank: (trailingRuckStats() || {}).blank };
      };
      o.consistent = ruck([[2, 12, 1], [9, 12, 1], [16, 12, 1], [23, 12, 1]]);
      o.lapsedLogging = ruck([[23, 12, 1], [16, 0, 1], [9, 0, 1], [2, 0, 1]]);
      o.lapsedSilent = ruck([[23, 12, 1]]);
      STATE.nutrition.days = {}; save();
      return o;
    });
    t.ok('guard: the ruck reader answered at all', !r.absent && r.consistent.base > 0, r);
    t.eq('four steady weeks of rucking read as that weekly figure', r.consistent.base, 12, r.consistent);
    t.eq('one ruck in four logged weeks reads as the average', r.lapsedLogging.base, 3, r.lapsedLogging);
    t.eq('and its runless weeks are counted too', r.lapsedLogging.blank, 3, r.lapsedLogging);
    t.eq('a rucker who does not open the app is not punished either', r.lapsedSilent.base, 12, r.lapsedSilent);
  }

  // ---- a date in the PAST is not a date that was never set ----------------
  /* prepWeeksLeft() folds two different facts into one null, so the endurance
     plan told an athlete who HAD set a test date to "set your test date and
     this becomes a plan". The FORCE prep sheet has said "Your test date has
     passed" since it was written — same fact, same file, and the plan is the
     sibling that never learned it.

     Naming the wrong reason leaves the athlete nothing to act on, which is the
     same defect as blaming safety for a limit safety did not set (v309) and as
     printing a range where the answer was a unit mix-up (v289).

     The floors are what stop the fix being "say passed for everybody": no date
     at all must keep the original message, and a date still ahead must still
     produce a real plan — including one landing THIS week, so the notice
     cannot fire early. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      for (const n of ['enduranceHTML', 'prepDatePassed', 'prepDateLabel', 'openForceDate'])
        if (typeof window[n] !== 'function') (o.absent = o.absent || []).push(n);
      if (o.absent) return o;
      STATE.profile.gear = ['ruck', 'bike']; STATE.nutrition.weightKg = 86; save();
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
      const at = d => { if (d === null) delete STATE.prep; else STATE.prep = { date: iso(d) };
        save(); const el = document.createElement('div'); el.innerHTML = enduranceHTML();
        return { txt: (el.innerText || el.textContent || '').replace(/\s+/g, ' '),
                 html: el.innerHTML, passed: prepDatePassed(), label: prepDateLabel() }; };
      o.none = at(null);
      o.future = at(84);
      o.thisWeek = at(2);
      o.gone = at(-30);
      o.longGone = at(-400);
      STATE.prep = { date: iso(84) }; save();
      return o;
    });
    t.ok('guard: all three states produced a screen', !r.absent &&
      r.none.txt.length > 30 && r.future.txt.length > 30 && r.gone.txt.length > 30, r);
    // the floor: nothing set is still "set one"
    t.ok('with no test date at all the plan still asks for one',
      /Set your test date and this becomes a plan/.test(r.none.txt), r.none.txt.slice(0, 140));
    t.ok('and does not claim a date has passed', r.none.passed === false, r.none);
    /* prepDatePassed() is consulted ONLY inside the no-plan branch, so a
       version that answered "passed" for a date still ahead changes nothing a
       rendered check can see — an equivalent mutant through this renderer.
       Its contract is pinned directly instead, the same way the seconds carry
       is, so the predicate cannot quietly stop meaning what it is named. */
    t.ok('the predicate itself is false for a date still ahead',
      r.future.passed === false && r.thisWeek.passed === false, r);
    t.ok('and true only once the date is behind',
      r.gone.passed === true && r.longGone.passed === true, r);
    // the floor: a live date still builds a plan, including one landing this week
    t.ok('a date months away still builds a real week',
      /running this week/.test(r.future.txt) && !/has passed/.test(r.future.txt), r.future.txt.slice(0, 140));
    t.ok('and so does one landing in a couple of days — the notice does not fire early',
      /running this week/.test(r.thisWeek.txt) && !/has passed/.test(r.thisWeek.txt), r.thisWeek.txt.slice(0, 140));
    // the finding
    t.ok('a test date that has gone by says so',
      /Your test date has passed/.test(r.gone.txt), r.gone.txt.slice(0, 200));
    t.ok('and never tells an athlete who set one to set one',
      !/Set your test date and this becomes a plan/.test(r.gone.txt), r.gone.txt.slice(0, 200));
    t.ok('it names the date rather than only the fact',
      r.gone.label.length > 4 && r.gone.txt.includes(r.gone.label), { label: r.gone.label, got: r.gone.txt.slice(0, 200) });
    t.ok('and offers the one action that fixes it',
      /openForceDate\(\)/.test(r.gone.html), r.gone.html.slice(0, 300));
    t.ok('a date a year gone reads the same way, not as a plan',
      /Your test date has passed/.test(r.longGone.txt) && !/running this week/.test(r.longGone.txt),
      r.longGone.txt.slice(0, 160));
  }

  // ---- the run card names the athlete's own unit in prose, too -------------
  /* The sentence explaining WHY distance is the input said "per kilometre" to
     everybody. A number converted above a word that is not is half a fix. */
  {
    const r = await page.evaluate(() => {
      STATE.nutrition.cardioMode = 'run'; STATE.nutrition.weightKg = 86; save();
      const txt = () => { const d = document.createElement('div'); d.innerHTML = movementHTML();
        const s = (d.innerText || d.textContent || '').replace(/\s+/g, ' ');
        const i = s.indexOf('Running costs'); return i < 0 ? '' : s.slice(i, i + 140); };
      const o = {};
      STATE.profile.unit = 'cm'; save(); o.metric = txt();
      STATE.profile.unit = 'in'; save(); o.imp = txt();
      STATE.profile.unit = 'cm'; save();
      return o;
    });
    t.ok('guard: the sentence is on the card at all', r.metric.length > 40 && r.imp.length > 40, r);
    t.ok('a metric athlete is told the cost is per kilometre',
      /per kilometre/.test(r.metric) && !/per mile/.test(r.metric), r.metric);
    t.ok('an imperial athlete is told it is per mile',
      /per mile/.test(r.imp) && !/per kilometre/.test(r.imp), r.imp);
    t.ok('and the worked example is in their unit as well',
      /3 miles/.test(r.imp) && /5 km/.test(r.metric), r);
  }

  // ---- the time-trial sheet says what actually happened --------------------
  /* It toasted "Logged \u2705" in all three states: a Save on an untouched sheet
     where nothing was written, and a Save with both boxes cleared where two
     measured times were ERASED. Blank-means-delete is deliberate \u2014 openRunTT()
     pre-fills from what is stored, so an empty box is the athlete taking a
     value away and the only way to unset a target. The sentence was the bug.
     saveForceTimes(), the sibling sheet 340 lines below, already said
     "Nothing to save" when its writer accepted nothing. */
  {
    const r = await page.evaluate(() => {
      const o = {}, said = [], orig = window.toast;
      window.toast = m => { said.push(m); };
      const fill = (bm, bs, tm, ts) => {
        const set = (id, v) => { const e = document.querySelector('#' + id); if (e) e.value = v; };
        set('tt-bm', bm); set('tt-bs', bs); set('tt-tm', tm); set('tt-ts', ts);
      };
      const run = (bm, bs, tm, ts) => {
        openRunTT(); fill(bm, bs, tm, ts); said.length = 0; saveRunTT();
        return { toast: said[0], best: runTTBest(), target: runTTTarget() };
      };
      delete STATE.prep; save();
      o.startsEmpty = runTTBest() === null && runTTTarget() === null;
      o.empty = run('', '', '', '');
      o.real = run(11, 56, 12, 0);
      openRunTT();
      o.prefilled = (document.querySelector('#tt-bm') || {}).value;
      closeSheet();
      o.cleared = run('', '', '', '');
      run(11, 56, 12, 0);
      o.mixed = run(10, 30, '', '');
      o.loneClear = run('', '', '', '');
      window.toast = orig;
      delete STATE.prep; save();
      return o;
    });
    t.ok('guard: the sheet starts with no stored time', r.startsEmpty, r);
    t.eq('Save on an untouched sheet says nothing was saved', r.empty.toast, 'Nothing to save', r.empty);
    t.eq('and really wrote nothing', r.empty.best, null, r.empty);
    /* THE FLOOR. A toast that always said "Nothing to save" satisfies the two
       assertions above and breaks the only case that matters. */
    t.eq('a real time still says Logged', r.real.toast, 'Logged \u2705', r.real);
    t.eq('and stores the best time', r.real.best, 716, r.real);
    t.eq('and stores the target', r.real.target, 720, r.real);
    t.eq('guard: reopening the sheet pre-fills what is stored', r.prefilled, '11', r);
    t.ok('clearing both boxes says they were cleared', /cleared/i.test(r.cleared.toast || ''), r.cleared);
    t.ok('and never claims a log', !/logged/i.test(r.cleared.toast || ''), r.cleared);
    t.eq('and the erase is real', r.cleared.best, null, r.cleared);
    t.eq('a write beside a clear still reports the write', r.mixed.toast, 'Logged \u2705', r.mixed);
    t.eq('and the written value landed', r.mixed.best, 630, r.mixed);
    t.ok('a lone clear names which value went', /best time cleared/i.test(r.loneClear.toast || ''), r.loneClear);
  }

  // ---- and the same sheet's sibling, because one instance is not the class --
  /* Three savers on the prep screen share the blank-means-delete shape.
     saveForceTimes() already counted what its writer accepted; saveRunTT() and
     saveCombat() both claimed success unconditionally. Fixing one leaves the
     class alive, which is how this one was found. */
  {
    const r = await page.evaluate(() => {
      const o = {}, said = [], orig = window.toast;
      window.toast = m => { said.push(m); };
      const run = (c, m) => {
        openCombatLog();
        const set = (id, v) => { const e = document.querySelector('#' + id); if (e) e.value = v; };
        set('cb-circuit', c); set('cb-march', m);
        said.length = 0; saveCombat();
        return { toast: said[0], circuit: combatResult('circuit'), march: combatResult('march') };
      };
      delete STATE.prep; save();
      o.startsEmpty = combatResult('circuit') === null && combatResult('march') === null;
      o.empty = run('', '');
      o.real = run(880, 55);
      o.cleared = run('', '');
      run(880, 55);
      o.mixed = run(900, '');
      o.loneClear = run('', '');
      window.toast = orig;
      delete STATE.prep; save();
      return o;
    });
    t.ok('guard: the combat sheet starts with nothing logged', r.startsEmpty, r);
    t.eq('Save on an untouched combat sheet says nothing was saved', r.empty.toast, 'Nothing to save', r.empty);
    t.eq('a real result still says Saved', r.real.toast, 'Saved', r.real);
    t.eq('and stores the circuit time', r.real.circuit, 880, r.real);
    t.eq('and stores the march in seconds', r.real.march, 3300, r.real);
    t.ok('clearing both says they were cleared', /cleared/i.test(r.cleared.toast || ''), r.cleared);
    t.eq('and the erase is real', r.cleared.circuit, null, r.cleared);
    t.eq('a write beside a clear still reports the write', r.mixed.toast, 'Saved', r.mixed);
    t.ok('a lone clear names which result went', /circuit result cleared/i.test(r.loneClear.toast || ''), r.loneClear);
  }

  // ---- the morning brief speaks TODAY's session, not the queue's -----------
  /* v313 found that progressPtr advances the moment a session is committed, so
     anything saying "today" has to read todayPtr(). It fixed todayWorkoutHTML()
     and never reached briefSegments(). Measured on the day an athlete finished
     session 2: the Workout pane said "Session done" and labelled the next one
     "NEXT SESSION - NOT TODAY'S", while the brief above it SPOKE "Today is
     Obliques & Love Handles" - the session the pane had just called not
     today's. The spoken half is the one an athlete cannot double-check. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      const brief = () => briefSegments().map(s => s.say).join(' | ');
      let p = STATE.progressPtr;
      while (posOf(p).dayInWeek === 0) p++;          // seedAthlete starts at day zero
      STATE.progressPtr = p;
      delete STATE.logs[p]; delete STATE._trainAgain; save();
      o.today = buildSession(p).session.name;
      o.next = buildSession(p + 1).session.name;
      o.distinct = o.today !== o.next;
      const b0 = brief();
      o.untrained = { names: b0.includes('Today is ' + o.today),
        namesNext: b0.includes(o.next), work: /let.s get to work/.test(b0),
        prescribes: /Then the main work/.test(b0) };
      // finished today
      STATE.logs[p] = { date: todayISO(), ex: {}, feel: 'right', done: true, completedAt: todayISO() };
      STATE.progressPtr = p + 1; save();
      const b1 = brief();
      o.doneState = { ptr: todayPtr(), finished: p, queue: STATE.progressPtr, done: todayDone() };
      o.done = { saysDone: /already logged today/.test(b1),
        namesFinished: b1.includes(o.today),
        nextAsNext: /Next in the queue is /.test(b1) && b1.includes(o.next),
        neverNextAsToday: !b1.includes('Today is ' + o.next),
        dropsPrescription: !/Then the main work/.test(b1),
        signOff: /behind you/.test(b1), work: /let.s get to work/.test(b1) };
      // stopped for pain is never congratulated
      // hurtStop()'s own shape: stoppedForPain is a DATE, done is false, and
      // completedAt is never written — commitSession() is its only writer.
      STATE.logs[p] = { date: todayISO(), ex: {}, done: false, stoppedForPain: todayISO() };
      save();
      const b2 = brief();
      o.painState = { ptr: todayPtr(), done: todayDone(), pain: todayStoppedForPain() };
      o.pain = { saysStopped: /because something hurt/.test(b2),
        neverCongratulates: !/already logged today/.test(b2) };
      // clean up
      delete STATE.logs[p]; STATE.progressPtr = p; delete STATE._trainAgain; save();
      return o;
    });
    t.ok('guard: today and the next session are different workouts', r.distinct, r);
    t.ok('an ordinary day names today\u2019s session', r.untrained.names, r.untrained);
    t.ok('and never names the next one', !r.untrained.namesNext, r.untrained);
    t.ok('and still walks through the work', r.untrained.prescribes && r.untrained.work, r.untrained);
    t.eq('guard: the queue pointer really moved on', r.doneState.queue, r.doneState.finished + 1, r.doneState);
    t.eq('guard: but Today stays on the session just done', r.doneState.ptr, r.doneState.finished, r.doneState);
    t.ok('guard: and the app knows today is done', r.doneState.done, r.doneState);
    t.ok('the brief says the session is already logged', r.done.saysDone, r.done);
    t.ok('and names the one that was finished', r.done.namesFinished, r.done);
    t.ok('and labels the queue session as NEXT', r.done.nextAsNext, r.done);
    /* THE ONE THAT MATTERS. This is the sentence that was spoken wrong. */
    t.ok('and never calls the next session today\u2019s', r.done.neverNextAsToday, r.done);
    t.ok('and stops prescribing work already done', r.done.dropsPrescription, r.done);
    t.ok('and the sign-off does not say get to work', !r.done.work && r.done.signOff, r.done);
    t.ok('guard: a pain stop keeps Today on that session', r.painState.pain, r.painState);
    t.ok('a pain stop says what happened', r.pain.saysStopped, r.pain);
    t.ok('and is never congratulated', r.pain.neverCongratulates, r.pain);
  }

  // ---- and the route into it: a finished session is not an offer -----------
  /* Step 3 of the guided day is openPlayer(), which opens the QUEUE session.
     On a day already trained "Start my day" walked straight into the session
     the Workout pane labels "not today's", bypassing the priced confirm v313
     put on the direct route. Same question, one place. */
  {
    const r = await page.evaluate(() => {
      const o = {}, asked = [], orig = window.confirm;
      let p = STATE.progressPtr;
      while (posOf(p).dayInWeek === 0) p++;
      STATE.progressPtr = p; delete STATE.logs[p]; delete STATE._trainAgain; save();
      // FLOOR: an untrained day asks nothing
      window.confirm = m => { asked.push(m); return false; };
      startMyDay();
      o.untrained = { asked: asked.length, started: dayflowActive() };
      dayflowCancel(true);
      // trained today
      STATE.logs[p] = { date: todayISO(), ex: {}, feel: 'right', done: true, completedAt: todayISO() };
      STATE.progressPtr = p + 1; save();
      asked.length = 0;
      startMyDay();
      o.declined = { asked: asked.length, started: dayflowActive(), flag: trainAgainAsked(),
        wording: asked[0] || '' };
      window.confirm = m => { asked.push(m); return true; };
      startMyDay();
      o.accepted = { started: dayflowActive(), flag: trainAgainAsked(), ptr: todayPtr() };
      // and the brief then calls the new session today's
      const b = briefSegments().map(s => s.say).join(' | ');
      o.briefFollows = b.includes('Today is ' + buildSession(STATE.progressPtr).session.name);
      dayflowCancel(true); window.confirm = orig;
      delete STATE.logs[p]; STATE.progressPtr = p; delete STATE._trainAgain; save();
      return o;
    });
    /* THE FLOOR. A confirm on every Start my day turns the app's primary
       button into a two-tap chore and satisfies every assertion below. */
    t.eq('an untrained day asks nothing', r.untrained.asked, 0, r.untrained);
    t.ok('and starts the flow straight away', r.untrained.started, r.untrained);
    t.eq('a day already trained asks once', r.declined.asked, 1, r.declined);
    t.ok('and saying no starts nothing', !r.declined.started, r.declined);
    t.ok('and records no request', !r.declined.flag, r.declined);
    t.ok('the question says it starts the NEXT session', /NEXT session/.test(r.declined.wording), r.declined);
    t.ok('saying yes starts the flow', r.accepted.started, r.accepted);
    t.ok('and records the request once', r.accepted.flag, r.accepted);
    t.ok('after which the brief calls that session today\u2019s', r.briefFollows, r);
  }

  // ---- a deliberate exit from the guided day says the day ended ------------
  /* startMyDay() promises "Sarge takes it from here". Three of the four ways
     out are cancels, and two of them are a button the athlete chose - Stop on
     the warm-up, and quitting the player - yet both passed `true` and ended
     the day in silence: the athlete tapped Stop on a warm-up they had already
     done, finished their session, and no cool-down ever came with nothing on
     screen having said why. The incidental paths stay silent on purpose. */
  {
    const r = await page.evaluate(async () => {
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const o = {}, said = [], orig = window.toast;
      window.toast = m => said.push(m);
      const toWarmup = async () => {
        startMyDay(); briefStop(); dfHandoff(); closeSheet(); dayflowAdvance('brief');
        await wait(600);
      };
      const ended = () => said.some(m => /Daily flow ended/.test(m));
      // A - Stop on the warm-up
      await toWarmup(); said.length = 0;
      o.stopArmed = dayflowActive();
      flowStop(false);
      o.stop = { active: dayflowActive(), spoke: ended() };
      dayflowCancel(true); closeSheet();
      // B - quit the player mid-workout
      await toWarmup(); flowStop(true); await wait(600);
      o.quitArmed = dayflowActive() && !!PLAYER;
      said.length = 0;
      playerQuit(); await wait(150);
      o.quit = { active: dayflowActive(), spoke: ended() };
      dayflowCancel(true); closeSheet();
      // C - FLOOR: an incidental sheet dismissal stays silent
      await toWarmup(); said.length = 0;
      closeSheet();
      o.dismiss = { active: dayflowActive(), spoke: ended() };
      dayflowCancel(true); closeSheet();
      // D - FLOOR: a normal advance never says the day ended
      await toWarmup(); said.length = 0;
      flowStop(true); await wait(600);
      o.advance = { active: dayflowActive(), spoke: ended() };
      try { playerQuit(); } catch (e) {}
      dayflowCancel(true); closeSheet();
      window.toast = orig;
      return o;
    });
    t.ok('guard: the guided day really reached the warm-up', r.stopArmed, r);
    t.ok('Stop on the warm-up ends the day', !r.stop.active, r.stop);
    t.ok('and says so', r.stop.spoke, r.stop);
    t.ok('guard: the flow really reached the player', r.quitArmed, r);
    t.ok('quitting the player ends the day', !r.quit.active, r.quit);
    t.ok('and says so', r.quit.spoke, r.quit);
    /* THE FLOORS. closeSheet() fires on ANY dismissal during the flow, so a
       toast there is noise; and a normal hand-off is not an ending at all.
       A cancel that always spoke satisfies both checks above. */
    t.ok('guard: an incidental dismissal still ends the day', !r.dismiss.active, r.dismiss);
    t.ok('but says nothing', !r.dismiss.spoke, r.dismiss);
    t.ok('a normal hand-off keeps the day running', r.advance.active, r.advance);
    t.ok('and never claims the day ended', !r.advance.spoke, r.advance);
  }

  // ---- every food writer keeps the protein habit in step -------------------
  /* logRefMeal() - "Log this meal" on a Reference day - pushed its rows
     straight into nutToday().food and never called syncProteinHabit().
     Measured against a 165 g target: typing 200 g by hand ticks the habit,
     logging the app's own reference meals to 166 g does not, and it never
     heals because a renderer must not mutate. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      const reset = () => { const t = nutToday(); t.food = []; t.habits = {}; save(); };
      const state = () => ({ p: Math.round(foodTotals().p), tgt: proteinTargetG(),
        tick: !!(nutToday().habits || {}).protein, rows: (nutToday().food || []).length });
      /* The target is pinned rather than inherited, so this is a check about
         the WIRING and not about whether one reference day happens to clear
         whatever target the seeded athlete carries. */
      setProteinTarget(100);
      reset(); logFood('Big protein day', 1200, 200, 50, 30, 'l');
      o.byHand = state();
      reset();
      scaledDays()[0].meals.forEach((m, mi) => logRefMeal(0, mi));
      o.byRefMeal = state();
      renderFuel();
      o.afterRender = state();
      // FLOOR: reference meals that fall short must NOT tick it
      setProteinTarget(220);
      reset(); logRefMeal(0, 0);
      o.oneMeal = state();
      reset(); clearProteinTarget();
      return o;
    });
    t.ok('guard: logging by hand clears the protein target', r.byHand.p >= r.byHand.tgt, r.byHand);
    t.ok('and ticks the habit', r.byHand.tick, r.byHand);
    t.ok('guard: the reference meals clear it too', r.byRefMeal.p >= r.byRefMeal.tgt, r.byRefMeal);
    t.ok('guard: and really wrote rows', r.byRefMeal.rows > 1, r.byRefMeal);
    t.ok('logging them ticks the same habit', r.byRefMeal.tick, r.byRefMeal);
    t.ok('and it survives a render', r.afterRender.tick, r.afterRender);
    /* THE FLOOR. A writer that always ticked would satisfy everything above. */
    t.ok('guard: one meal alone falls short of the target', r.oneMeal.p < r.oneMeal.tgt, r.oneMeal);
    t.ok('and does not tick it', !r.oneMeal.tick, r.oneMeal);
  }

  // ---- a derived habit is a verdict against a target, and targets move ------
  /* protein, water and steps are derived from data; each was kept in step with
     its own NUMBER and never with its TARGET. Eat 165 g against a 165 g target
     (ticked), raise the target to 220, and the tick stayed on at 165/220 with
     Fuel reporting "Daily habits 1/4". The water goal moves with bodyweight,
     so logging a heavier weight after drinking the old goal did the same. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      const t0 = nutToday(); t0.food = []; t0.habits = {}; t0.water = 0; save();
      // protein, both directions
      setProteinTarget(165);
      logFood('Chicken', 900, 165, 20, 20, 'l');
      o.pHit = { tgt: proteinTargetG(), tick: !!nutToday().habits.protein };
      setProteinTarget(220);
      o.pRaised = { tgt: proteinTargetG(), eaten: Math.round(foodTotals().p),
        tick: !!nutToday().habits.protein };
      setProteinTarget(100);
      o.pLowered = { tgt: proteinTargetG(), tick: !!nutToday().habits.protein };
      clearProteinTarget();
      o.pCleared = { tgt: proteinTargetG(), tick: !!nutToday().habits.protein };
      // water, through the real route: log a heavier weight from Progress
      const t = nutToday(); t.food = []; t.habits = {}; t.water = 0;
      STATE.nutrition.weightKg = 70; save();
      const need = waterTargetCups();
      for (let i = 0; i < need; i++) logWater(1);
      o.wHit = { tgt: waterTargetCups(), cups: nutToday().water, tick: !!nutToday().habits.water };
      logMeasure();
      const wIn = document.querySelector('#m-weight');
      o.sheetOpened = !!wIn;
      if (wIn) { wIn.value = 140; saveMeasure(); }
      o.wAfter = { tgt: waterTargetCups(), cups: nutToday().water,
        tick: !!nutToday().habits.water, kg: STATE.nutrition.weightKg };
      const t2 = nutToday(); t2.food = []; t2.habits = {}; t2.water = 0; save();
      return o;
    });
    t.ok('guard: eating the target ticks the protein habit', r.pHit.tick, r.pHit);
    t.eq('guard: and raising the target really moved it', r.pRaised.tgt, 220, r.pRaised);
    t.ok('guard: the athlete is now short', r.pRaised.eaten < r.pRaised.tgt, r.pRaised);
    t.ok('raising the target un-ticks it', !r.pRaised.tick, r.pRaised);
    /* THE FLOOR, and it is what stops the fix being "always un-tick". */
    t.ok('lowering it back ticks it again', r.pLowered.tick, r.pLowered);
    t.ok('and clearing the hand-set target re-derives it', typeof r.pCleared.tick === 'boolean', r.pCleared);
    t.ok('guard: the water goal is met', r.wHit.tick && r.wHit.cups >= r.wHit.tgt, r.wHit);
    t.ok('guard: the measurement sheet opened', r.sheetOpened, r);
    t.ok('guard: a heavier weight really raised the water goal', r.wAfter.tgt > r.wHit.tgt, r);
    t.ok('and the water habit follows it down', !r.wAfter.tick, r.wAfter);
  }

  /* ---- the coach spoke a duration nobody derived (v457) ------------------
     v348 measured it and wrote the rule down: the program is a QUEUE of 378
     sessions, and how long it takes is set by how often you train. 54 weeks is
     true at SEVEN a week; the wizard's own floor is FIVE, which is 76 weeks —
     17 months, not 12. v348 fixed the Program tab and v354 fixed the header
     chip and the Full Tour badge. THE MORNING BRIEF still said "your one-year
     build", and that is the one surface the coach READS ALOUD — v315's rule:
     a spoken figure is the one an athlete cannot double-check by looking.

     v399's sweep ("every number the coach speaks is visible on the screen")
     could not see it: "one-year" is a WORD, not a digit.

     The payload is the figure that reaches the athlete, so the check drives
     briefSegments() at two real schedules and pins both values — not the app's
     own expression, which a mutant would move on both sides. */
  {
    const r = await page.evaluate(() => {
      const o = {};
      const days = STATE.profile.days, keepPtr = STATE.progressPtr;
      const seg = () => (briefSegments().find(s => /brief$/i.test(s.title)) || {}).say || '';
      /* The LAST session of the program is where the two scales are furthest
         apart, and it is the case a five-day athlete really reaches. */
      STATE.progressPtr = SESSIONS_PER_CYCLE * TOTAL_CYCLES - 1;
      /* READ THE TILE OFF THE SCREEN, never re-derive it: the subject here is
         that the spoken figure AGREES with the one the athlete can look at, and
         a check that computes the total itself passes on a tile that has drifted.
         Found by label rather than by position — v288's rule. */
      const tile = () => {
        go('progress'); setProgressTab('summary');
        const st = [...document.querySelectorAll('#v-progress .stat')]
          .find(e => /^week/i.test(((e.querySelector('.l') || {}).textContent || '').trim()));
        const txt = st ? (st.querySelector('.n') || {}).textContent || '' : '';
        const m = /(\d+)\s*\/\s*(\d+)/.exec(txt);
        return { raw: txt.trim(), n: m ? +m[1] : null, of: m ? +m[2] : null };
      };
      /* The subtitle is built inside renderProgram(), so it is READ OFF THE
         SCREEN rather than from a helper that does not exist. */
      const keepTab = TAB;
      const sub = () => { go('program'); const e = document.querySelector('#v-program .vsub'); return e ? e.textContent : ''; };
      STATE.profile.days = [0, 1, 2, 3, 4, 5, 6];
      o.sevenTarget = weeklyTarget(); o.sevenWeeks = programWeeks();
      o.seven = seg(); o.sevenTile = tile(); o.sevenSub = sub();
      STATE.profile.days = [1, 2, 4, 5, 6];
      o.fiveTarget = weeklyTarget(); o.fiveWeeks = programWeeks();
      o.five = seg(); o.fiveTile = tile(); o.fiveSub = sub();
      o.perWeekSlots = SESSIONS_PER_WEEK;
      /* How many CALENDAR days one PROGRAM week spans, at each schedule — the
         whole reason "day" was the wrong word. */
      STATE.profile.days = [1, 2, 4, 5, 6];
      o.fiveSpan = +((SESSIONS_PER_WEEK / weeklyTarget()) * 7).toFixed(1);
      STATE.profile.days = [0, 1, 2, 3, 4, 5, 6];
      o.sevenSpan = +((SESSIONS_PER_WEEK / weeklyTarget()) * 7).toFixed(1);
      STATE.profile.days = days; STATE.progressPtr = keepPtr; go(keepTab);
      return o;
    });
    /* GUARDS: the two schedules really are different programs, or every
       assertion below passes on one number printed twice. */
    t.eq('guard: seven days a week really is 54 weeks', r.sevenWeeks, 54, JSON.stringify(r));
    t.eq('guard: and five days a week really is 76', r.fiveWeeks, 76, JSON.stringify(r));
    t.ok('guard: the greeting segment was found at all', r.seven.length > 40, r.seven.slice(0, 80));
    t.eq('guard: both athletes stand on the last PROGRAM week of the plan',
      r.sevenTile.n + '/' + r.fiveTile.n, '54/54', JSON.stringify([r.sevenTile, r.fiveTile]));
    t.eq('guard: and the Progress tile really printed a total to compare against',
      r.sevenTile.of + '/' + r.fiveTile.of, '54/54', JSON.stringify([r.sevenTile, r.fiveTile]));

    /* TWO UNITS ARE BOTH CALLED "WEEK" (v468). wkNum is a POSITION IN THE PLAN
       (1..54, what the Progress tile prints); programWeeks() is a CALENDAR
       duration that depends on the schedule (54 at seven a week, 76 at five).
       The greeting held one of each, joined by "of", so a five-day athlete on
       the LAST session of the program was told "week 54 of your 76-week build"
       — twenty-two weeks that do not exist, SPOKEN.

       v457 was right that the duration must derive rather than be hand-written;
       it put the derived figure beside a program-week ordinal. So the subject
       here is now the AGREEMENT: the spoken total is the structural one, and it
       is the same figure the athlete can look at on Progress. The duration is
       still asserted to derive — on the Program tab, where it stands alone. */
    const spokeOf = s => { const m = /week\s+\d+\s+of\s+(\d+)/i.exec(s); return m ? +m[1] : null; };
    t.eq('the spoken week total is the STRUCTURAL 54 for a seven-day athlete',
      spokeOf(r.seven), r.sevenTile.of, r.seven.slice(0, 140));
    t.eq('and the same 54 for a five-day athlete — a position in the plan, not a calendar',
      spokeOf(r.five), r.fiveTile.of, r.five.slice(0, 140));
    t.ok('so the brief never speaks the five-day athlete a 76-week total',
      !/\b76\b/.test(r.five), r.five.slice(0, 140));
    /* AND THE SLOT WAS NAMED "DAY" (v469) — the same confusion one word over.
       A program week holds SESSIONS_PER_WEEK slots and the app calls them
       SESSIONS everywhere it counts them ("378 sessions" on the Program tab and
       on its own progress bar). Only this sentence called a slot a day, and a
       day is a calendar unit: measured, at the wizard's five-day floor a program
       week spans 9.8 calendar days, so "day 7" was spoken about ten days after
       "day 1" of the same week — and a week with seven days in it is a week that
       athlete does not train.

       The floor is that it still says WHICH slot: an over-eager fix that dropped
       the second coordinate leaves a position with half of itself. */
    t.eq('guard: a five-day athlete\'s PROGRAM week really is longer than a calendar one',
      r.fiveSpan > 7 && r.sevenSpan === 7, true, JSON.stringify([r.fiveSpan, r.sevenSpan]));
    t.ok('the brief names the slot as a SESSION, with the structural total',
      new RegExp('session\\s+\\d+\\s+of\\s+' + r.perWeekSlots, 'i').test(r.five), r.five.slice(0, 140));
    t.ok('and never calls a plan slot a day — that is a calendar word',
      !/\bday\s+\d+/i.test(r.five), r.five.slice(0, 140));
    t.ok('and it still says which slot within the week', /\bsession\s+\d+/i.test(r.five), r.five.slice(0, 140));

    /* THE FLOOR v457 exists for: the CALENDAR duration still derives from the
       schedule, and is never a hand-written year. It lives on the Program tab,
       so that is where it is asserted — a fix that moved the structural total
       into the subtitle would satisfy every assertion above. */
    t.ok('guard: the Program subtitle really rendered', r.sevenSub.length > 60, r.sevenSub.slice(0, 200));
    t.ok('the Program tab still tells a seven-day athlete 54 weeks',
      /about 54 weeks/.test(r.sevenSub), r.sevenSub.slice(0, 200));
    t.ok('and a five-day athlete 76 — the duration tracks the schedule',
      /about 76 weeks/.test(r.fiveSub), r.fiveSub.slice(0, 200));
    t.ok('and never claims a year to the athlete who takes seventeen months',
      !/one-year|year-long|year build/i.test(r.five + ' ' + r.fiveSub), r.five.slice(0, 140));

    /* A COUNT THAT CAN BE ONE NEEDS ITS OWN PLURAL. prescribe() gives a
       'dynamic' region movement a SINGLE timed round, and 74 of the
       programme's movements land there — so the coach READ ALOUD "Inchworm
       Walkout, 1 sets of 40 seconds" on 10 of every 54 sessions. Spoken is the
       worst place for it: v315's rule is that an athlete cannot double-check a
       spoken line by looking.

       The RATIO form is deliberately excluded — "0/3 sets" is correct English
       and a fix that touched it would be a different bug. */
    const pl = await page.evaluate((NOUNS) => {
      /* THE THIRD COPY OF THE LIST, and the narrowest of the three: 17
         nouns against the rendered sweep's 24 and the source scan's 18.
         This is the detector that reads the SPOKEN brief, which no other
         sweep can, so a noun missing here is a noun missing from the one
         surface an athlete cannot double-check by looking. */
      const BAD = new RegExp('(?<![\\/\\d])\\b1 (' + NOUNS.join('|') + ')\\b');
      const out = { spoke: [], oneSet: 0, finNot1: 0, sessions: 0, multi: '' };
      const keepPtr = STATE.progressPtr;
      for (let p = 0; p < SESSIONS_PER_CYCLE * TOTAL_CYCLES; p++) {
        const s = buildSession(p);
        if (!s || !s.main) continue;
        s.main.forEach(m => { if (m.sets === 1) out.oneSet++; });
        if (!s.finisher || s.finisher.sets !== 1) out.finNot1++;
      }
      for (let p = 0; p < SESSIONS_PER_CYCLE * TOTAL_CYCLES; p += 7) {
        STATE.progressPtr = p;
        out.sessions++;
        let segs = [];
        try { segs = briefSegments(); } catch (e) { out.threw = String(e); }
        segs.forEach(sg => {
          const say = sg.say || '';
          if (BAD.test(say)) out.spoke.push({ p, say: say.slice(0, 120) });
          if (!out.multi && / 3 sets of /.test(say)) out.multi = say.slice(0, 120);
          if (/all-out round/.test(say)) out.fin = say.slice(0, 120);
        });
      }
      STATE.progressPtr = keepPtr;
      return out;
    }, PLURAL_NOUNS);
    /* GUARDS. Without the first, "the brief never says 1 sets" is satisfied by
       a programme that never prescribes one; without the second, the block is
       reading no briefs at all. */
    t.ok('guard: the programme really does prescribe single-set movements',
      pl.oneSet > 20, JSON.stringify({ oneSet: pl.oneSet }));
    t.ok('guard: and the sweep read a real spread of briefs',
      pl.sessions > 40 && !pl.threw, JSON.stringify({ sessions: pl.sessions, threw: pl.threw }));
    t.eq('the spoken brief never says "1 sets"', pl.spoke.length, 0,
      JSON.stringify(pl.spoke.slice(0, 3)));
    /* THE FLOOR: a fix that simply dropped the s would say "3 set". */
    t.ok('and a three-set movement still keeps its plural',
      / 3 sets of /.test(pl.multi), pl.multi);
    /* The brief calls the finisher "one all-out round" — a claim with code
       behind it (finisher.sets=1) that nothing had ever pinned. */
    t.eq('guard: every finisher in the programme really is one round', pl.finNot1, 0,
      JSON.stringify({ finNot1: pl.finNot1 }));
    t.ok('so the brief may call it one all-out round', /one all-out round/.test(pl.fin || ''),
      String(pl.fin || '').slice(0, 120));

    /* TWO SITES, TWO CHECKS. The helper is one place, but a mutant reverting
       only the history row is invisible to every assertion above — and that row
       is where a partial session lands, which is exactly when the count is 1. */
    const hist = await page.evaluate(() => {
      const keep = JSON.stringify(STATE.logs);
      const s0 = buildSession(0), ex = s0.main[0].exId;
      STATE.logs = { 0: { done: true, completedAt: todayISO(), feel: 'ok',
        ex: { [ex]: { sets: [true], done: false } } } };
      const one = sessionHistoryHTML();
      STATE.logs[0].ex[ex].sets = [true, true, true];
      const three = sessionHistoryHTML();
      STATE.logs = JSON.parse(keep);
      return { one: one.replace(/<[^>]*>/g, ' '), three: three.replace(/<[^>]*>/g, ' ') };
    });
    t.ok('guard: the seeded rows really report one set and three',
      /\b1 set\b/.test(hist.one) && /\b3 sets\b/.test(hist.three),
      JSON.stringify(hist).slice(0, 200));
    t.ok('the history row says "1 set", not "1 sets"',
      !/\b1 sets\b/.test(hist.one), hist.one.slice(0, 160));

    /* THE CLASS, NOT THE TWO INSTANCES. Rendered surfaces came back clean, and
       an empty result is only worth having with ONE of every record seeded —
       the state between empty and full is where a count is 1 — and with the
       detector proven both ways. A ratio ("0/1 sets") must stay quiet. */
    const rend = await page.evaluate((NOUNS) => {
      /* "Week 1 sets your baseline volumes" is ORDINARY COPY — that "sets" is a
         VERB — and the first version of this detector reported it as a defect.
         A detector that can match ordinary app content is not measuring what you
         named, so a count used as an ORDINAL label is excluded by name. */
      /* THE SAME NOUN LIST THE SOURCE SCAN IN SUITE 23 ASKS. It used to be
         written out here and written out again there, 24 nouns against 18,
         and `points` was in this one and not that one. */
      const BAD = new RegExp('(?<![\\/\\d.])(?<!\\b(?:Week|Day|Block|Phase|Cycle|Level|Session|Round|Test|Step|Set) )\\b1 ('
        + NOUNS.join('|') + ')\\b', 'g');
      const out = { hits: [], surfaces: 0, seen: [] };
      out.sees = !!'you did 1 sets today'.match(BAD);
      out.quiet = !'0/1 sets done'.match(BAD) && !'1 set today'.match(BAD)
        && !'Week 1 sets your baseline volumes'.match(BAD);
      const keep = JSON.stringify({ l: STATE.logs, m: STATE.measurements, p: STATE.progressPtr });
      const s0 = buildSession(0), ex = s0.main[0].exId;
      STATE.progressPtr = 1;
      STATE.logs = { 0: { done: true, completedAt: todayISO(), feel: 'ok', ex: { [ex]: { sets: [true], done: false } } } };
      STATE.measurements = [{ date: todayISO(), weight: 86, waist: 96 }];
      /* A DELTA OF EXACTLY ONE POINT, which is the value that discriminates.
         This seed used to be ONE entry with no testCount — so scoreTrendHTML()
         returned early twice over (it needs two entries, scored on today's
         denominator) and the line never rendered at all. The detector above
         has always known the noun; it had nothing to read.
         A sweep is only as wide as the VALUES it seeds. */
      STATE.scoreHistory = [
        { date: '2026-01-01', score: 70, level: 'Intermediate', testCount: TESTS.length },
        { date: todayISO(),   score: 71, level: 'Intermediate', testCount: TESTS.length }];
      /* ONE move in the scratch list and ONE in a saved favourite — both live
         in a SHEET, which this sweep did not open either. */
      try { _custom = ['plank']; } catch (e) { }
      STATE.customFav = [{ name: 'One mover', items: ['plank'] }];
      STATE.holdLog = [{ date: todayISO(), id: 'plank', secs: 61, fresh: true, ex: 'plank' }];
      STATE.skipLog = [{ date: todayISO(), mins: 1, at: 0 }];
      STATE.photos = [{ id: 'p1', date: todayISO(), pose: 'front' }];
      try { normalizeState(); } catch (e) { }
      const look = (label, txt) => {
        out.surfaces++;
        out.seen.push(label);
        for (const m of (txt || '').matchAll(BAD))
          out.hits.push({ label, hit: m[0], ctx: txt.slice(Math.max(0, m.index - 60), m.index + 30).replace(/\s+/g, ' ') });
      };
      const strip = () => (document.querySelector('.view.active') || {}).innerText || '';
      ['today', 'program', 'progress', 'fuel', 'quick', 'guide', 'ref']
        .forEach(tb => { try { go(tb); look('tab:' + tb, strip()); } catch (e) { } });
      ['brief', 'warmup', 'workout', 'cooldown']
        .forEach(pn => { try { go('today'); setTodayTab(pn); look('today:' + pn, strip()); } catch (e) { } });
      ['summary', 'body', 'strength', 'awards']
        .forEach(pn => { try { go('progress'); setProgressTab(pn); const tx = strip();
          if (/since your last comparable test/.test(tx)) out.scoreLine = (tx.match(/[▲▼][^\n]{0,50}since your last comparable test/) || [''])[0];
          look('progress:' + pn, tx); } catch (e) { } });
      try { look('history', sessionHistoryHTML().replace(/<[^>]*>/g, ' ')); } catch (e) { }
      /* THE SHEETS. Every count the athlete reads on a sheet was outside this
         sweep, and the custom builder is where a one-move session lands. */
      out.sheets = 0;
      ['openSettings', 'openMealPlan', 'openForcePrep', 'openEndurance', 'openCombat',
       'openSpecial', 'openBuilder', 'openQuickAdd', 'openTDEE', 'openRestSheet',
       'openMobility', 'openStrengthStd', 'openSkipping', 'openGrip'].forEach(fn => {
        try {
          if (typeof window[fn] !== 'function') return;
          window[fn]();
          const sh = document.querySelector('#sheet');
          if (sh) { out.sheets++; look('sheet:' + fn, sh.innerText); }
          closeSheet();
        } catch (e) { }
      });
      /* THE SURFACE NO SWEEP CAN OPEN. scoreDeltaHTML() is built inside
         commitAssessment() and painted only after a completed battery, so it
         is on no tab, no pane and no sheet. It is driven directly. */
      try {
        out.retestUp   = scoreDeltaHTML({ score: 71 }).replace(/<[^>]*>/g, ' ');
        out.retestDown = scoreDeltaHTML({ score: 69 }).replace(/<[^>]*>/g, ' ');
        out.retestBig  = scoreDeltaHTML({ score: 82 }).replace(/<[^>]*>/g, ' ');
        look('sheet:scoreDeltaHTML', out.retestUp);
        look('sheet:scoreDeltaHTML', out.retestDown);
      } catch (e) { out.retestErr = String(e); }
      const k = JSON.parse(keep);
      STATE.logs = k.l; STATE.measurements = k.m; STATE.progressPtr = k.p;
      try { go('today'); } catch (e) { }
      return out;
    }, PLURAL_NOUNS);
    t.ok('guard: the plural detector sees a mismatch and ignores a ratio',
      rend.sees && rend.quiet, JSON.stringify({ sees: rend.sees, quiet: rend.quiet }));
    t.ok('guard: and it read a real spread of surfaces', rend.surfaces >= 15,
      JSON.stringify({ surfaces: rend.surfaces }));
    /* GUARDS ON THE SEEDS THEMSELVES. Without these, "no surface says 1
       <plural>" is satisfied by a sweep whose score line never rendered and
       whose builder was never opened — which is exactly how it passed. */
    t.ok('guard: the score line really rendered a delta of one point',
      /\b1 point\b/.test(rend.scoreLine || ''),
      JSON.stringify({ scoreLine: rend.scoreLine }));
    /* OPENED IS NOT READ. The first version of this guard counted the sheets
       the loop had OPENED, and a mutant that opened all fourteen and passed
       none of them to the detector satisfied it — on correct code the two
       are indistinguishable, because no sheet carries the defect any more.
       Measured: the builder and favourite fixes are caught by this sweep and
       by nothing else. Measure the payload, not the container — applied to a
       guard: the sweep records the label of every surface it really READ. */
    t.ok('guard: the sweep really opened the sheets', rend.sheets >= 8,
      JSON.stringify({ sheets: rend.sheets }));
    t.ok('guard: and really READ the builder sheet, not merely opened it',
      (rend.seen || []).indexOf('sheet:openBuilder') >= 0,
      JSON.stringify({ sheets: rend.sheets,
        read: (rend.seen || []).filter(x => x.indexOf('sheet:') === 0).length }));
    /* THE RE-TEST RESULTS SCREEN, driven rather than swept. A delta of one
       point takes the singular in both directions; twelve keeps the plural,
       so a fix that simply dropped the s is caught here. */
    t.ok('the re-test screen says "+1 point", not "+1 points"',
      /\+1 point\b/.test(rend.retestUp || '') && !/1 points/.test(rend.retestUp || ''),
      JSON.stringify(rend.retestUp));
    t.ok('and "-1 point" on the way down too',
      /1 point\b/.test(rend.retestDown || '') && !/1 points/.test(rend.retestDown || ''),
      JSON.stringify(rend.retestDown));
    t.ok('FLOOR: a twelve-point gain still says points',
      /12 points\b/.test(rend.retestBig || ''),
      JSON.stringify(rend.retestBig));
    t.eq('no rendered surface says "1 <plural>" either', rend.hits.length, 0,
      JSON.stringify(rend.hits.slice(0, 3)));

    /* THE THIRD MEMBER, and the sweep above could not see it: the grocery sheet
       was not in its list, and the seeded athlete is not on a restricted diet.
       A vegan avoiding soy, tree nuts, peanuts and gluten is an ORDINARY athlete
       (v287 measured that combination), and only lunch survives the filter — so
       the sheet read "from today's 1 meals". A sweep is only as wide as the
       surface it enumerates. */
    const groc = await page.evaluate(() => {
      /* The field is nutrition.PLAN. An earlier version of this block nulled
         `mealPlan`, which does not exist — so the cached restricted plan was
         never rebuilt and the omnivore floor read one meal too. */
      const keep = { d: STATE.nutrition.diet, a: STATE.nutrition.allergens, p: STATE.nutrition.plan };
      const read = () => { openGrocery(); const t = (document.querySelector('#sheet') || {}).innerText || ''; closeSheet(); return t; };
      STATE.nutrition.diet = 'vegan';
      STATE.nutrition.allergens = ['soy', 'treenut', 'peanut', 'gluten'];
      STATE.nutrition.plan = null;
      const count = () => currentMealPlan().meals.map(recipeById).filter(Boolean).length;
      const n1 = count();
      const one = read();
      STATE.nutrition.diet = 'omnivore'; STATE.nutrition.allergens = [];
      STATE.nutrition.plan = null;
      const n2 = count();
      const many = read();
      STATE.nutrition.diet = keep.d; STATE.nutrition.allergens = keep.a;
      STATE.nutrition.plan = keep.p;
      return { n1, n2, one: one.slice(0, 90), many: many.slice(0, 90) };
    });
    t.eq('guard: the restricted diet really leaves one meal on the plan', groc.n1, 1,
      JSON.stringify(groc));
    t.ok('guard: and an ordinary diet leaves several', groc.n2 > 1, JSON.stringify(groc));
    t.ok('the grocery sheet says "1 meal", not "1 meals"',
      /1 meal\b/.test(groc.one) && !/1 meals\b/.test(groc.one), groc.one);
    /* THE FLOOR: a fix that dropped the s would say "3 meal". */
    t.ok('and several meals keep the plural', new RegExp(groc.n2 + ' meals\\b').test(groc.many),
      groc.many);
  }

  // ---- v496: a badge is a claim about what the athlete did ----------------
  /* TWO BADGES FIRED FOR DECLINING THE THING THEY NAME. skipBaseline() writes
     a real STATE.baseline stamped estimated:true, and the check was
     !!STATE.baseline — so "Know Your Numbers - Finish the baseline assessment"
     lit up for an athlete who skipped it. skipReassess() and discardRetest()
     write a record stamped deferred:true, and the check counted KEYS — so
     "Levelled Up - Complete a re-test" lit up for a deferral.

     The app already knew, in three places: latestTestDate() and both arms of
     assessSeries() skip a deferred record, and Progress > Strength renders
     "Estimated, never tested" off the very field the badge was calling
     finished. So the Awards pane said Know Your Numbers beside a pane saying
     the athlete never tested - one tab, two answers.

     v419 fixed this badge's KEY counting (a junk key unlocked it) and never
     asked whether the RECORD was a re-test. Fixing one instance is not fixing
     the class, on the same badge.

     Neither fix un-awards: checkAchievements() only ever sets, so an athlete
     who already earned one from a skip keeps it. That is pinned below - taking
     a badge back off somebody who has been shown it is worse than the defect. */
  {
    const claim = await page.evaluate(async () => {
      history.back = () => {};
      const o = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
      const iso = d => { const x = new Date(); x.setDate(x.getDate() - d); return localISO(x); };
      checkAchievements();
      const base = JSON.stringify(STATE);
      const reset = () => { STATE = JSON.parse(base); normalizeState(); checkAchievements(); };

      o.descBaseline = ACHIEVEMENTS.find(a => a.id === 'baseline').desc;
      o.descRetest   = ACHIEVEMENTS.find(a => a.id === 'retest').desc;

      /* GUARD: the record really carries the flag the fix reads. Without this
         every assertion below is satisfied by a writer that stopped stamping. */
      reset(); STATE.baseline = null; STATE.achievements = {};
      skipBaseline();
      o.skipStamps = !!(STATE.baseline || {}).estimated;
      logWater(1);                       // any unrelated action runs the checker
      o.skipAwardsBaseline = !!STATE.achievements.baseline;
      go('progress'); setProgressTab('strength');
      o.skipScreenSaysNeverTested = /Estimated, never tested/
        .test(document.querySelector('#v-progress').innerText);

      /* FLOOR: a real baseline still awards, and the screen stops saying it. */
      reset(); STATE.achievements = {};
      STATE.baseline = { date: todayISO(), score: 62, level: 'Intermediate', testCount: TESTS.length,
        maxes: { plank:75, side:40, hollow:30, lower:12, dyn:25, push:20, pull:8, squat:30, power:14, stamina:18 } };
      checkAchievements();
      o.realAwardsBaseline = !!STATE.achievements.baseline;
      go('progress'); setProgressTab('strength');
      o.realScreenSaysNeverTested = /Estimated, never tested/
        .test(document.querySelector('#v-progress').innerText);

      reset(); STATE.achievements = {}; STATE.reassess = {}; STATE.progressPtr = SESSIONS_PER_CYCLE;
      skipReassess();
      o.deferStamps = Object.values(STATE.reassess || {}).every(r => !!r.deferred);
      o.deferKeys = Object.keys(STATE.reassess || {}).length;
      logWater(1);
      o.deferAwardsRetest = !!STATE.achievements.retest;

      /* The OTHER deferral writer - an off-day re-test discarded rather than
         recorded. Two writers, one predicate. */
      reset(); STATE.achievements = {}; STATE.reassess = {}; STATE.progressPtr = SESSIONS_PER_CYCLE;
      assessState = { reassess: 1 };
      discardRetest();
      o.discardKeys = Object.keys(STATE.reassess || {}).length;
      logWater(1);
      o.discardAwardsRetest = !!STATE.achievements.retest;

      /* FLOOR: a real re-test still awards. */
      reset(); STATE.achievements = {}; STATE.reassess = {};
      STATE.reassess[1] = { date: todayISO(), score: 70, level: 'Advanced', maxes: { plank: 90 } };
      checkAchievements();
      o.realAwardsRetest = !!STATE.achievements.retest;

      /* FLOOR: nothing is taken back off an athlete who already earned it. */
      reset();
      STATE.baseline = { date: todayISO(), estimated: true, level: 'Intermediate', score: null,
        maxes: { plank:30, side:20, hollow:15, lower:8, dyn:20, push:12, pull:6, squat:22, power:10, stamina:12 } };
      STATE.reassess = { 1: { date: todayISO(), deferred: true, maxes: { plank: 30 } } };
      STATE.achievements = { baseline: '2026-01-01', retest: '2026-02-01' };
      checkAchievements();
      o.keptBaseline = STATE.achievements.baseline;
      o.keptRetest   = STATE.achievements.retest;

      /* FLOOR: the three readers re-pointed at the predicate still work. A
         deferred record must be skipped and the real ones kept. */
      reset();
      STATE.baseline = { date:'2026-01-01', score:55, level:'Intermediate',
        maxes:{ plank:60, side:30, hollow:20, lower:9, dyn:20, push:15, pull:6, squat:25, power:11, stamina:14 } };
      STATE.reassess = {
        1: { date:'2026-03-01', score:62, level:'Intermediate', maxes:{ plank:75 } },
        2: { date:'2026-05-01', deferred:true, maxes:{ plank:75 } },
        3: { date:'2026-07-01', score:70, level:'Advanced', maxes:{ plank:90 } } };
      o.latestTestDate = latestTestDate();
      o.seriesDates = assessSeries().map(p => p.date);
      o.retestCount = retestDoneCount();

      /* Both predicates are consulted from narrow branches, so their own
         contracts are pinned directly. A record with no maxes is not reachable
         today - every writer stamps them - so it is exercised here rather than
         recorded as equivalent. */
      o.contract = {
        noRecord:  isRealRetest(null),
        noMaxes:   isRealRetest({ date: '2026-01-01' }),
        deferred:  isRealRetest({ date: '2026-01-01', maxes: { plank: 30 }, deferred: true }),
        real:      isRealRetest({ date: '2026-01-01', maxes: { plank: 30 } }),
      };
      reset(); STATE.baseline = null;
      o.contractNoBaseline = baselineTested();
      await wait(0);
      reset(); return o;
    });

    t.ok('guard: skipping the baseline really stamps it estimated', claim.skipStamps,
      JSON.stringify(claim));
    t.ok('guard: deferring a re-test really writes a record and stamps it deferred',
      claim.deferStamps && claim.deferKeys === 1, JSON.stringify(claim));
    t.ok('guard: the badge really claims the athlete finished it',
      /Finish the baseline/.test(claim.descBaseline) && /Complete a re-test/.test(claim.descRetest),
      claim.descBaseline + ' | ' + claim.descRetest);

    t.ok('skipping the baseline no longer claims "Know Your Numbers"',
      claim.skipAwardsBaseline === false, JSON.stringify(claim));
    t.ok('and the screen beside it still says the athlete never tested',
      claim.skipScreenSaysNeverTested, JSON.stringify(claim));
    t.ok('deferring a re-test no longer claims "Levelled Up"',
      claim.deferAwardsRetest === false, JSON.stringify(claim));
    t.ok('nor does discarding an off-day one - two writers, one predicate',
      claim.discardAwardsRetest === false && claim.discardKeys === 1, JSON.stringify(claim));

    /* THE FLOORS. Every over-eager fix fails one of these: a predicate that
       answers false for everything deletes both badges outright, and one that
       un-awards takes a badge back off somebody who has seen it. */
    t.ok('FLOOR: a real baseline still awards it', claim.realAwardsBaseline,
      JSON.stringify(claim));
    t.ok('FLOOR: and that screen stops saying "never tested"',
      claim.realScreenSaysNeverTested === false, JSON.stringify(claim));
    t.ok('FLOOR: a real re-test still awards it', claim.realAwardsRetest,
      JSON.stringify(claim));
    t.eq('FLOOR: a badge already earned from a skip is kept, with its own date',
      claim.keptBaseline + '|' + claim.keptRetest, '2026-01-01|2026-02-01');
    t.eq('FLOOR: latestTestDate() still skips the deferred record',
      claim.latestTestDate, '2026-07-01');
    t.eq('FLOOR: and the strength chart plots the baseline and both real re-tests',
      (claim.seriesDates || []).join(','), '2026-01-01,2026-03-01,2026-07-01');
    t.eq('FLOOR: two real re-tests out of three records', claim.retestCount, 2);
    t.eq('the predicate itself: no record / no maxes / deferred / real',
      [claim.contract.noRecord, claim.contract.noMaxes,
       claim.contract.deferred, claim.contract.real].join(','),
      'false,false,false,true');
    t.ok('and no baseline at all is not a tested one', claim.contractNoBaseline === false,
      JSON.stringify(claim.contractNoBaseline));

    /* AND THE RULE HAS TO BE ASKED FOR. The three readers each carried their
       own inline copy of the deferred test, so reverting one is BYTE-IDENTICAL
       today and no rendered check can see it - only the source can. That is
       the drift the helper exists to stop: a fourth flag would be taught to
       one reader and forgotten for the others. */
    {
      const src = await page.evaluate(() => {
        const raw = [...document.querySelectorAll('script:not([src])')]
          .map(s => s.textContent).sort((a, b) => b.length - a.length)[0];
        const clean = raw.replace(/\/\*[\s\S]*?\*\//g, ' ')
                         .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
        return {
          ok: clean.length > 500000,
          deferredTests: (clean.match(/!\s*r\.deferred/g) || []).length,
          estimatedTests: (clean.match(/\.baseline\.estimated/g) || []).length,
          asks: (clean.match(/isRealRetest\(/g) || []).length,
          asksBaseline: (clean.match(/baselineTested\(/g) || []).length,
        };
      });
      t.ok('guard: the scan read the app with its comments stripped', src.ok, JSON.stringify(src));
      t.eq('the deferred test is written exactly once', src.deferredTests, 1);
      t.eq('and the estimated test exactly once', src.estimatedTests, 1);
      /* MEASURED, not guessed: isRealRetest( is its own declaration plus
         latestTestDate() and both arms of assessSeries(); baselineTested( is
         its declaration, the badge check and the "never tested" render.
         retestDoneCount() passes it by name to .filter, so it is not in the
         call count. The inline counts above are what catch a revert - a
         consumer that restates the test takes them to 2. */
      t.ok('and every consumer asks the predicate rather than restating it',
        src.asks >= 4 && src.asksBaseline >= 3, JSON.stringify(src));
    }
  }

  /* AND THE MIRROR: a badge that does NOT fire for a thing that did happen.
     Two writers move a badge input and never asked the checker.

     quickFinish() writes quickLog, which computeStreak() reads as a training
     day - the whole point of the round that added it. So a 14th consecutive
     quick day really does earn Unstoppable, and the cabinet sat at three.
     hurtStop()'s no-work branch advances progressPtr past a block boundary,
     while the OTHER branch of that same function hands to playerFeel(), which
     checks 650 ms later: one of a pair guarded and its twin not.

     Neither self-heals on a render or a tab switch - measured. It catches up
     only when some unrelated action checks (a sip of water, a habit tick),
     which the athlete a quick session exists for may not take for days. */
  {
    const mirror = await page.evaluate(async () => {
      history.back = () => {};
      const o = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
      const iso = d => { const x = new Date(); x.setDate(x.getDate() - d); return localISO(x); };
      checkAchievements();
      const base = JSON.stringify(STATE);
      const reset = () => { STATE = JSON.parse(base); normalizeState(); checkAchievements(); };

      reset(); STATE.logs = {}; STATE.quickLog = {}; STATE.achievements = {};
      for (let d = 13; d >= 1; d--) STATE.quickLog[iso(d)] = 1;
      checkAchievements();
      o.beforeStreak = computeStreak();
      o.beforeHas14 = !!STATE.achievements.streak14;
      /* v545: Finish with nothing checked is not a session, so the record
         marks a move first — the shape a real quick workout has. */
      QUICK_ID = QUICKIES[0].id; quickState = { done: { 0: true } };
      quickFinish(); await wait(300);
      o.afterStreak = computeStreak();
      o.afterHas14 = !!STATE.achievements.streak14;

      reset(); STATE.progressPtr = SESSIONS_PER_CYCLE - 1; delete STATE.achievements.block;
      o.painBeforePtr = STATE.progressPtr;
      o.painBeforeHas = !!STATE.achievements.block;
      const s = buildSession(STATE.progressPtr);
      PLAYER = { sess: s, items: s.main, i: 0, free: false, hist: false, phase: 'work' };
      hurtStop(); await wait(300);
      o.painAfterPtr = STATE.progressPtr;
      o.painAfterHas = !!STATE.achievements.block;

      /* FLOOR: a BONUS session's pain stop closes no slot, so it must move
         neither the pointer nor the cabinet. */
      reset(); STATE.progressPtr = SESSIONS_PER_CYCLE - 1; delete STATE.achievements.block;
      const s2 = buildSession(STATE.progressPtr);
      PLAYER = { sess: s2, items: s2.main, i: 0, free: true, hist: false, phase: 'work' };
      hurtStop(); await wait(300);
      o.freePtr = STATE.progressPtr;
      o.freeHas = !!STATE.achievements.block;

      /* FLOOR: a quick session that completes NO streak awards nothing. */
      reset(); STATE.logs = {}; STATE.quickLog = {}; STATE.achievements = {};
      checkAchievements();
      QUICK_ID = QUICKIES[0].id; quickState = { done: { 0: true } };
      quickFinish(); await wait(300);
      o.loneQuick = { streak: computeStreak(), has3: !!STATE.achievements.streak3 };

      reset(); return o;
    });

    t.eq('guard: a 14th consecutive quick day really is a 14-day streak',
      mirror.beforeStreak + '->' + mirror.afterStreak, '13->14');
    t.ok('guard: and the badge was genuinely not held before it',
      mirror.beforeHas14 === false, JSON.stringify(mirror));
    t.ok('a quick session that completes a streak records the badge',
      mirror.afterHas14, JSON.stringify(mirror));

    t.eq('guard: a pain stop really advances the pointer onto a block boundary',
      mirror.painBeforePtr + '->' + mirror.painAfterPtr,
      (mirror.painAfterPtr - 1) + '->' + mirror.painAfterPtr);
    t.ok('guard: and the block badge was genuinely not held before it',
      mirror.painBeforeHas === false, JSON.stringify(mirror));
    t.ok('a pain stop onto a block boundary records Block Complete',
      mirror.painAfterHas, JSON.stringify(mirror));

    t.ok('FLOOR: a BONUS pain stop moves neither the pointer nor the cabinet',
      mirror.freePtr === mirror.painBeforePtr && mirror.freeHas === false,
      JSON.stringify(mirror));
    t.ok('FLOOR: a lone quick session with no streak behind it awards nothing',
      mirror.loneQuick.streak === 1 && mirror.loneQuick.has3 === false,
      JSON.stringify(mirror));
  }

  await browser.close();

  // ---- the readiness deload, in the timezone it was broken in --------------
  /* This one cannot be checked in the default context. The bug was invisible in
     UTC — which is where every previous review ran — and only appeared west of
     it, after 6pm local. */
  const tzb = await chromium.launch();
  for (const [when, label, expect] of [
    ['2026-08-08T14:00:00Z', 'morning', true],
    ['2026-08-09T02:00:00Z', 'evening', true],
    ['2026-08-09T05:30:00Z', 'late night', true],
  ]) {
    const ctx = await tzb.newContext({ timezoneId: 'America/Denver' });
    const pg = await ctx.newPage();
    await pg.clock.setFixedTime(new Date(when));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    const r = await pg.evaluate(() => {
      STATE.readiness = {};
      for (let i = 0; i < 3; i++) { const d = new Date(); d.setDate(d.getDate() - i);
        STATE.readiness[localISO(d)] = { score: 40, sleep: 1, sore: 1, energy: 1 }; }
      return { slump: readinessSlump(), deload: deloadOn({ week: 2 }), today: todayISO() };
    });
    t.ok(`three bad days trigger the deload in the ${label}, west of UTC`, r.slump === expect && r.deload === expect, { label, ...r });
    await ctx.close();
  }
  // and it must still say no when the days are genuinely fine
  {
    const ctx = await tzb.newContext({ timezoneId: 'America/Denver' });
    const pg = await ctx.newPage();
    await pg.clock.setFixedTime(new Date('2026-08-09T02:00:00Z'));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    const r = await pg.evaluate(() => {
      STATE.readiness = {};
      for (let i = 0; i < 3; i++) { const d = new Date(); d.setDate(d.getDate() - i);
        STATE.readiness[localISO(d)] = { score: 85, sleep: 3, sore: 3, energy: 3 }; }
      const good = readinessSlump();
      STATE.readiness = {}; const empty = readinessSlump();
      return { good, empty };
    });
    t.ok('three good days do not trigger it', r.good === false, r);
    t.ok('and neither does no data at all', r.empty === false, r);
    await ctx.close();
  }

  // ---- readinessMult() actually moves the real prescription -----------------
  /* readinessSlump() (above) and the normalizeState() repair (below) were the
     only readiness coverage in the suite — readinessMult() itself, the UI that
     writes it, and the card that displays it had none. Reading the code is not
     enough: focusBonus() looked identical and was proven DEAD by exactly this
     shape of check (set A, fingerprint the program, set B, fingerprint again,
     assert they differ, in the correct direction) across a spread of
     exercises and a real calendar position — not just at the seeded athlete's
     default day 0. */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    await seedAthlete(pg);   // a fresh context boots to a default, near-zero athlete — prescribe() needs real numbers to show a % swing
    const r = await pg.evaluate(() => {
      const pos = posOf(50);   // mid-cycle, mid-week — not the seeded athlete's day-0 pointer
      const bands = [
        ['unset', undefined, null],
        ['79', 79, 1.0], ['80', 80, 1.05],   // the >=80 boundary
        ['59', 59, 0.82], ['60', 60, 1.0],   // the >=60 boundary
        ['39', 39, 0.7], ['40', 40, 0.82],   // the >=40 boundary
        ['95', 95, 1.05], ['70', 70, 1.0], ['50', 50, 0.82], ['25', 25, 0.7],
      ];
      const mults = {};
      bands.forEach(([label, score]) => {
        if (score === undefined) delete STATE.readiness;
        else STATE.readiness = { [todayISO()]: { score, sleep: score, sore: score, energy: score } };
        mults[label] = readinessMult();
      });
      // real prescribe() output, anchored and unanchored exercises, across the band
      const fingerprint = score => {
        if (score == null) delete STATE.readiness;
        else STATE.readiness = { [todayISO()]: { score, sleep: score, sore: score, energy: score } };
        return { pushup: prescribe('pushup', pos), thruster: prescribe('dbthruster', pos) };
      };
      const none = fingerprint(null);
      const great = fingerprint(95);
      const poor = fingerprint(25);
      const setsCut = { at82: fingerprint(50), at100: fingerprint(70) };
      delete STATE.readiness;
      return { mults, bands, none, great, poor, setsCut };
    });
    t.eq('band boundaries match the documented thresholds', r.mults, {
      unset: 1, '79': 1.0, '80': 1.05, '59': 0.82, '60': 1.0, '39': 0.7, '40': 0.82,
      '95': 1.05, '70': 1.0, '50': 0.82, '25': 0.7,
    });
    t.ok('great readiness raises the real target above no-readiness',
      r.great.pushup.target > r.none.pushup.target && r.great.thruster.target > r.none.thruster.target,
      { great: r.great, none: r.none });
    t.ok('poor readiness lowers the real target below no-readiness',
      r.poor.pushup.target < r.none.pushup.target && r.poor.thruster.target < r.none.thruster.target,
      { poor: r.poor, none: r.none });
    t.ok('a multiplier under 0.85 also cuts a set, one at 1.0 does not',
      r.setsCut.at82.pushup.sets < r.setsCut.at100.pushup.sets, r.setsCut);
    await ctx.close();
  }

  // ---- the readiness sheet itself: write, re-open, display ------------------
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    await seedAthlete(pg);
    const r = await pg.evaluate(() => {
      delete STATE.readiness;
      const out = {};
      // incomplete: only two of three picked
      _rdy = { sleep: 100, sore: 60 };
      out.incompleteRejected = (() => { saveReadiness(); return !STATE.readiness || !STATE.readiness[todayISO()]; })();
      // complete: tap sleep=Poor(25), sore=Some(60), energy=High(100) -> avg 61.67 -> round 62
      _rdy = {};
      openReadiness();
      _rdy.sleep = 25; openReadiness();
      _rdy.sore = 60; openReadiness();
      _rdy.energy = 100; openReadiness();
      const sheetBeforeSave = document.querySelector('#sheet').innerHTML;
      saveReadiness();
      const saved = STATE.readiness[todayISO()];
      out.scoreIsRoundedAverage = saved.score === 62;
      out.fieldsStored = saved.sleep === 25 && saved.sore === 60 && saved.energy === 100;
      out.chipsMarkedOnBeforeSave = /class="chip on"[^>]*>🥱 Poor/.test(sheetBeforeSave)
        && /class="chip on"[^>]*>😐 Some/.test(sheetBeforeSave)
        && /class="chip on"[^>]*>⚡ High/.test(sheetBeforeSave);
      // closeSheet() clears #sheet's innerHTML on a 400ms setTimeout, not
      // synchronously — the scrim's 'open' class is what it clears immediately
      out.sheetClosedAfterSave = !document.querySelector('#scrim').classList.contains('open');
      // re-opening the same day pre-fills from what was just saved, not a blank sheet
      _rdy = {};
      openReadiness();
      const reopened = document.querySelector('#sheet').innerHTML;
      out.reopenPrefillsSleep = /class="chip on"[^>]*>🥱 Poor/.test(reopened);
      out.reopenPrefillsEnergy = /class="chip on"[^>]*>⚡ High/.test(reopened);
      closeSheet();
      // the card reflects each band with the right tag
      const cardFor = score => {
        STATE.readiness = { [todayISO()]: { score, sleep: score, sore: score, energy: score } };
        return readinessCardHTML();
      };
      out.cardPrimed = /Primed/.test(cardFor(90));
      out.cardReady = /Ready/.test(cardFor(65));
      out.cardEaseUp = /Ease up/.test(cardFor(45));
      out.cardRecover = /Recover/.test(cardFor(20)) && /eased/.test(cardFor(20));
      delete STATE.readiness;
      out.cardUnfilledPrompt = /Readiness check/.test(readinessCardHTML());
      return out;
    });
    t.ok('saving with a field unpicked is rejected, nothing is written', r.incompleteRejected, r);
    t.ok('the score is the rounded average of the three picks', r.scoreIsRoundedAverage, r);
    t.ok('sleep, sore and energy are stored individually, not just the average', r.fieldsStored, r);
    t.ok('the tapped chips show selected before saving', r.chipsMarkedOnBeforeSave, r);
    t.ok('the sheet closes after a successful save', r.sheetClosedAfterSave, r);
    t.ok('re-opening the same day pre-fills the sleep pick', r.reopenPrefillsSleep, r);
    t.ok('and the energy pick', r.reopenPrefillsEnergy, r);
    t.ok('the card reads "Primed" at 90', r.cardPrimed, r);
    t.ok('"Ready" at 65', r.cardReady, r);
    t.ok('"Ease up" at 45', r.cardEaseUp, r);
    t.ok('"Recover" at 20, naming that today was eased', r.cardRecover, r);
    t.ok('an unfilled day shows the quiet prompt, not a score', r.cardUnfilledPrompt, r);
    await ctx.close();
  }

  // ---- objective training-load tracking (ACWR), independent of readiness --
  /* readinessMult()/readinessSlump() are both SELF-reported — exactly the
     signal a driven athlete under-reports right up until they get hurt.
     acwr() tracks what was actually DONE (logged sets), comparing this
     week's total against the trailing 4-week average — a real spike must
     ease the load even when the athlete says they feel great, and it must
     say NOTHING when there isn't enough history for the ratio to mean
     anything. loggedSetsOn() buckets by localISO() exactly like
     readinessSlump() does — the same west-of-UTC bug is possible here, so
     this runs in the same non-UTC timezone context as that check. */
  {
    const ctx = await tzb.newContext({ timezoneId: 'America/Denver' });
    const pg = await ctx.newPage();
    await pg.clock.setFixedTime(new Date('2026-08-09T02:00:00Z'));   // evening, west of UTC
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    const r = await pg.evaluate(() => {
      const keep = JSON.stringify(STATE.logs || {});
      const dISO = daysAgo => { const d = new Date(); d.setDate(d.getDate() - daysAgo); return localISO(d); };
      const fakeLog = (dateISO, sets) => ({ done: true, completedAt: dateISO, setsDone: sets, setsAsked: sets });
      const out = {};

      STATE.logs = {};
      out.noHistory = { ratio: acwr(), spike: loadSpike() };

      // steady 3x/week, 12 sets/session, for 4 weeks -> this week ~= chronic average
      let idx = 0;
      for (let w = 0; w < 4; w++) for (const dow of [0, 2, 4]) STATE.logs[idx++] = fakeLog(dISO(w * 7 + dow), 12);
      out.steady = { ratio: acwr(), spike: loadSpike() };

      // same 3 prior weeks, but this week trains every day -> a real spike
      STATE.logs = {}; idx = 0;
      for (let w = 1; w < 4; w++) for (const dow of [0, 2, 4]) STATE.logs[idx++] = fakeLog(dISO(w * 7 + dow), 12);
      for (let dow = 0; dow < 7; dow++) STATE.logs[idx++] = fakeLog(dISO(dow), 12);
      out.spike = { ratio: acwr(), spike: loadSpike() };
      // isolate from calendar/readiness so this is provably the spike alone
      const posKeep = STATE.progressPtr; STATE.progressPtr = 3;   // week 1 of cycle 0, not a deload week
      delete STATE.readiness;
      out.spikeAloneDeloads = deloadOn();
      out.spikeBanner = deloadBanner();
      STATE.progressPtr = posKeep;

      // guard: only 1 of the 4 weekly buckets has anything -> not enough history
      STATE.logs = {}; idx = 0;
      for (let dow = 0; dow < 3; dow++) STATE.logs[idx++] = fakeLog(dISO(dow), 40);
      out.thinHistory = { ratio: acwr(), spike: loadSpike() };

      // abandoned and pain-stopped sessions must not count toward load. In
      // real data completedAt is only ever set alongside done:true — an
      // abandoned/stoppedForPain log never gets one — so a fixture missing
      // completedAt would pass this check whether or not the done guard
      // exists at all. Set completedAt explicitly too, so this actually
      // exercises the done check and not just the date match.
      STATE.logs = {};
      STATE.logs[0] = { done: false, abandonedAt: dISO(0), completedAt: dISO(0), setsDone: 5 };
      STATE.logs[1] = { done: false, stoppedForPain: dISO(1), completedAt: dISO(1), setsDone: 3 };
      out.abandonedCounted = loggedSetsOn(dISO(0));
      out.painStoppedCounted = loggedSetsOn(dISO(1));

      // calendar week 6 still wins the banner even if a spike is ALSO true
      STATE.logs = {}; idx = 0;
      for (let w = 1; w < 4; w++) for (const dow of [0, 2, 4]) STATE.logs[idx++] = fakeLog(dISO(w * 7 + dow), 12);
      for (let dow = 0; dow < 7; dow++) STATE.logs[idx++] = fakeLog(dISO(dow), 12);
      const posKeep2 = STATE.progressPtr; STATE.progressPtr = SESSIONS_PER_CYCLE * WEEKS_PER_CYCLE - 1;
      out.calendarStillWinsBanner = /Deload week —/.test(deloadBanner()) && !/Weekly volume spiked/.test(deloadBanner());
      STATE.progressPtr = posKeep2;

      STATE.logs = JSON.parse(keep);
      return out;
    });
    t.eq('no logged history at all is "not enough data", never a spike', r.noHistory, { ratio: null, spike: false });
    t.ok('a steady weekly pattern reads close to a 1.0 ratio', Math.abs(r.steady.ratio - 1) < 0.1, r.steady);
    t.ok('and does not read as a spike', !r.steady.spike, r.steady);
    t.ok('tripling this week\'s sets against a steady baseline reads as a real spike', r.spike.ratio >= 1.5 && r.spike.spike, r.spike);
    t.ok('a spike alone (no calendar deload, no readiness slump) still triggers deloadOn()', r.spikeAloneDeloads, r);
    t.ok('and the banner names the REAL reason — weekly volume, not the generic deload message', /Weekly volume spiked/.test(r.spikeBanner), r.spikeBanner);
    t.eq('with only 1 of 4 weeks logged, the ratio is withheld rather than guessed', r.thinHistory, { ratio: null, spike: false });
    t.eq('an abandoned session contributes zero sets to the load', r.abandonedCounted, 0);
    t.eq('a pain-stopped session contributes zero sets to the load', r.painStoppedCounted, 0);
    t.ok('the calendar deload week still shows the generic message even with a spike also true', r.calendarStillWinsBanner, r);
    await ctx.close();
  }

  // ---- acwr() stays cheap at a realistic year of REAL matching history ----
  /* The first version scanned all of STATE.logs once per day queried (28
     scans per acwr() call) — invisible at a handful of sessions, and
     deloadOn() (which calls acwr()) runs on every exercise of every
     prescribe() call, including historical ones the Progress tab
     reconstructs. The launch-gates performance budget caught this by
     accident (its fabricated logs use a `date` field, not `completedAt`,
     so they never actually match — the cost was in scanning regardless of
     match count). This is the direct, ACWR-specific version: real
     completedAt-matching entries, called repeatedly, with a real budget. */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    const r = await pg.evaluate(() => {
      STATE.logs = {};
      for (let i = 0; i < 365; i++) {
        const d = new Date(); d.setDate(d.getDate() - i);
        STATE.logs[i] = { done: true, completedAt: localISO(d), setsDone: 12 };
      }
      const t0 = performance.now();
      for (let i = 0; i < 300; i++) deloadOn();
      const ms = performance.now() - t0;
      const ratio = acwr();
      STATE.logs = {};
      return { ms, ratio };
    });
    t.ok('300 deloadOn() calls against a year of real logged history stay well under budget',
      r.ms < 200, r);
    t.ok('guard: this really did compute a real ratio, not skip the work entirely',
      typeof r.ratio === 'number' && Math.abs(r.ratio - 1) < 0.05, r);
    await ctx.close();
  }


  /* ---- a heading must not promise what its own card denies (v473) --------
     Settings carried, as a section label:

         See results in 6 weeks

     and four lines below it, in bold, inside the SAME card:

         neither is a six-week six-pack

     The card then gives two real figures and NEITHER is six weeks: the tape
     moves in 3-4 weeks, and visible abs is 6-9 months. So the heading was
     wrong in both directions at once, depending on which result you read it
     as — it OVERSTATED the wait for the number the app tells you to watch and
     UNDERSTATED the wait for the thing "see results" most naturally means.

     The number was ambiguous the way v467 records, too: 6 is WEEKS_PER_CYCLE,
     a PROGRAM week, and a five-day athlete takes EIGHT calendar weeks over one
     block. Measured: it was the ONLY section label in the app stating a
     timeframe by hand — every other one derives it or names a real rolling
     window ("Last 7 days").

     Both halves are pinned. Deleting the honest note would resolve the
     contradiction in the direction that costs the athlete the truth, and it
     satisfies every assertion about the heading. */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${port}/index.html`);
    await waitForBoot(pg);
    await seedAthlete(pg);
    const r = await pg.evaluate(() => {
      go('guide');
      const v = document.getElementById('v-guide');
      const strip = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      const labels = [...v.querySelectorAll('.section-label')].map(e => (e.textContent || '').trim());
      // the card that carries the honest note, found by the note rather than by position
      const note = [...v.querySelectorAll('.note')].map(e => strip(e.innerHTML))
        .find(x => /six-week six-pack/i.test(x)) || '';
      const card = note ? (() => {
        const el = [...v.querySelectorAll('.card')].find(c => /six-week six-pack/i.test(c.innerHTML));
        return el ? strip(el.innerHTML) : '';
      })() : '';
      // the heading immediately above that card
      const cardEl = [...v.querySelectorAll('.card')].find(c => /six-week six-pack/i.test(c.innerHTML));
      let head = '';
      if (cardEl) { let p = cardEl.previousElementSibling;
        while (p && !p.classList.contains('section-label')) p = p.previousElementSibling;
        head = p ? (p.textContent || '').trim() : ''; }
      // every section label on the tab, and whether any states a timeframe by hand
      const TF = /\b\d+\s*(?:week|weeks|day|days|month|months|year|years)\b/i;
      const timed = labels.filter(l => TF.test(l) && !/^last \d+ days?$/i.test(l));
      return { labels, head, note, card, timed,
               wkPerCycle: WEEKS_PER_CYCLE, blockAtFive: (() => {
                 const keep = STATE.profile.days.slice();
                 STATE.profile.days = [1, 2, 4, 5, 6];
                 const b = blockWeeks(); STATE.profile.days = keep; return b; })() };
    });

    t.ok('guard: the Settings tab really rendered its section labels', r.labels.length >= 4, String(r.labels.length));
    t.ok('guard: the honest note is on the card being checked', /six-week six-pack/i.test(r.note), r.note.slice(0, 90));
    t.eq('guard: a block really is 6 PROGRAM weeks', r.wkPerCycle, 6, String(r.wkPerCycle));
    t.eq('guard: and takes 8 CALENDAR weeks at the wizard floor of five a week', r.blockAtFive, 8, String(r.blockAtFive));

    t.ok('the heading above the honest note promises no timeframe of its own',
      !!r.head && !/\b\d+\s*(?:week|weeks|day|days|month|months|year|years)\b/i.test(r.head), r.head);
    t.ok('and it does not say "see results in"',
      !/see results in/i.test(r.head), r.head);
    /* FLOORS: the card keeps both real figures, and keeps the sentence that
       makes the heading honest. An over-eager fix that deleted the note
       satisfies every assertion above. */
    t.ok('FLOOR: the card still says a six-week six-pack is not real',
      /six-week six-pack/i.test(r.card), r.card.slice(0, 120));
    t.ok('FLOOR: and still gives the figure it tells you to watch — the tape, in 3-4 weeks',
      /tape to move in 3.4 weeks/i.test(r.card), r.card.slice(0, 200));
    t.ok('FLOOR: and still gives the honest figure for visible abs — 6-9 months',
      /6.9 months/i.test(r.card), r.card.slice(0, 200));
    /* And the CLASS, not the instance: no section label anywhere on the tab
       states a timeframe by hand. "Last 7 days" is a real rolling window and
       is named as the one exception. */
    t.eq('no section label on Settings states a timeframe by hand', r.timed.length, 0, r.timed.join(' | '));
    await ctx.close();
  }

  /* ---- the store screenshots go stale in silence (v475) ------------------
     They were last regenerated at v294 and the app is at v474 — 180 versions,
     across changes that moved whole blocks between tabs. Measured against the
     live app, all three showed screens that no longer exist: Fuel had six goals
     where there are now seven and no diet picker at all (v324 put one there),
     Progress had NO sub-tab strip (v312 added four panes), and Today carried
     the alternate-session tiles high up where v314 moved them below the
     session. That is the most visible surface the app has, and no rendered-copy
     sweep can see a PNG.

     A pixel comparison is the wrong tool — fonts, timing and the coach photo
     all move. So each screenshot carries a STAMP of the structure it shows and
     this re-derives it from the running app: the _planStamp shape, a stamp of
     every input the generator read rather than a writer remembering. Red here
     means "regenerate the screenshots and re-stamp", not "the app is broken".

     It runs HERE rather than beside the file checks in suite 01 because a
     screenshot shows a seeded athlete, and suite 01 drives the raw page on
     purpose. */
  {
    const fp = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/screenshot-fingerprint.json'), 'utf8'));
    const ctx = await tzb.newContext({ viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${port}/`);
    await waitForBoot(pg);
    await seedAthlete(pg);
    const live = await pg.evaluate(() => {
      const txt = el => (el ? el.textContent.trim() : '');
      const all = (sel, f) => [...document.querySelectorAll(sel)].map(f);
      const r = {};
      go('today'); TODAY_TAB = 'workout'; render();
      r['screenshot-today.png'] = {
        tabs: all('#v-today [onclick*="setTodayTab"]', b => b.textContent.trim()),
        hasGuidedDay: !!document.querySelector('#v-today [onclick*="startMyDay"]'),
        hasPlayer: !!document.querySelector('#v-today [onclick*="openPlayer"]'),
      };
      go('fuel'); render();
      r['screenshot-fuel.png'] = {
        goals: all('#v-fuel [onclick*="setNutGoal"]', b => b.textContent.trim()),
        hasDietPicker: !!document.querySelector('#v-fuel [onclick*="setDiet"]'),
        labels: all('#v-fuel .section-label', txt).slice(0, 3),
        targetTiles: all('#v-fuel .stat .l', txt).slice(0, 4),
      };
      go('progress'); setProgressTab('summary');
      r['screenshot-progress.png'] = {
        controls: all('#v-progress [onclick*="setProgressTab"]', b => b.textContent.trim().split('\n')[0]),
        tiles: all('#v-progress .stat .l', txt).slice(0, 6),
      };
      return r;
    });
    /* GUARD: the derivation really read the app. An empty reading matches an
       empty stamp, so "the screenshots are current" would pass on nothing. */
    t.ok('guard: the live reading found the real screens',
      live['screenshot-fuel.png'].goals.length >= 5 &&
      live['screenshot-progress.png'].controls.length >= 4 &&
      live['screenshot-today.png'].tabs.length === 4,
      JSON.stringify({ g: live['screenshot-fuel.png'].goals.length,
                       c: live['screenshot-progress.png'].controls.length,
                       t: live['screenshot-today.png'].tabs.length }));
    t.eq('guard: every stamped screenshot was read back', Object.keys(fp).length, 3, JSON.stringify(Object.keys(fp)));
    let compared = 0;
    Object.keys(fp).forEach(f => {
      const want = fp[f], got = live[f] || {};
      Object.keys(want).forEach(k => {
        compared++;
        t.eq('the ' + f + ' stamp still matches the app: ' + k,
          JSON.stringify(got[k]), JSON.stringify(want[k]),
          'regenerate the screenshots and re-stamp');
      });
    });
    /* GUARD: a comparison really ran for every stamped field. Without it a loop
       that compares NOTHING satisfies every assertion above — the mutant that
       empties it escaped exactly that way.
       PIN THE VALUE, NOT THE IDENTITY: deriving the expected count from the
       stamp file moves both sides together, so a stamp with fields deleted
       would pass on less. Nine fields across three screenshots. */
    t.eq('guard: every stamped field was compared against the app', compared, 9, String(compared));
    await ctx.close();
  }

  /* ============================================================
     v497 — THE CHART NAMED A REASON THAT WAS NOT TRUE, AND DREW A GUESS

     sameMovement() answers false for two different reasons and the strength
     trend printed ONE sentence for both. Measured with NO joint flagged at all:
     a legacy baseline written before the `subs` stamp existed, and an estimated
     one, were each told "A flagged joint meant this test used a different
     movement". v321 drew this distinction in testBreakdownHTML() and the chart
     never got it — naming the wrong reason leaves the athlete nothing to act on.

     And skipBaseline() writes maxes from a dropdown, stamped estimated:true.
     The pane said "Estimated, never tested" at the top and drew "30s — Your
     baseline" underneath, over a footer claiming "not a projection".
     ============================================================ */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    const perr = [];
    pg.on('pageerror', e => perr.push(String(e)));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);

    const REC = (d, plank, subs) =>
      `STATE.reassess[1]={date:'${d}',score:72,level:'Intermediate',maxes:{plank:${plank}},testCount:TESTS.length${subs}};`;
    const BASE = (d, plank, subs) =>
      `STATE.baseline={date:'${d}',score:55,level:'Intermediate',maxes:{plank:${plank}},testCount:TESTS.length${subs}};`;

    const read = code => pg.evaluate(src => {
      STATE.onboarded = true; STATE.profile.name = 'T';
      STATE.profile.limitations = [];
      STATE.reassess = {}; STATE.runs = []; STATE.scoreHistory = []; STATE.baseline = null;
      new Function(src)();
      strengthSel = 'plank';
      go('progress'); setProgressTab('strength');
      const v = document.querySelector('.view.active');
      const txt = v ? v.textContent : '';
      const trend = (txt.split('Strength trends')[1] || '');
      return {
        flagged: (STATE.profile.limitations || []).length,
        section: txt.includes('Strength trends'),
        points: assessSeries().map(s => (s.maxes && s.maxes.plank) || null),
        /* textContent runs the spans together — `30s▲ +12s42s` — so a greedy
           [^\s]+ swallowed the NEXT value and the floor failed on correct code.
           Bound it to one figure in either unit. */
        delta: (trend.match(/[▲▼] ?\+?\d+(?:s|:\d\d| reps?)/) || [''])[0],
        held: /— not comparable/.test(trend),
        blamesJoint: /A flagged joint meant/.test(trend),
        saysUnknown: /predates the app noting which movement/.test(trend),
        saysEstimate: /Nothing tested yet/.test(trend),
      };
    }, code);

    /* GUARD FIRST: the three states really are three states. Without this every
       assertion below is satisfied by a rule that was never wrong. */
    const cmp = await pg.evaluate(() => ({
      unknownA: movementCompare({ maxes: {} }, { subs: {} }, 'plank'),
      unknownB: movementCompare({ subs: {} }, { maxes: {} }, 'plank'),
      unknownJunk: movementCompare({ subs: 'x' }, { subs: {} }, 'plank'),
      same: movementCompare({ subs: {} }, { subs: {} }, 'plank'),
      sameNamed: movementCompare({ subs: { plank: 'kneeplank' } }, { subs: { plank: 'kneeplank' } }, 'plank'),
      different: movementCompare({ subs: {} }, { subs: { plank: 'kneeplank' } }, 'plank'),
      nulls: movementCompare(null, null, 'plank'),
      /* The catch is unreachable from stored JSON, so it is exercised DIRECTLY
         rather than recorded as equivalent — sameMovement() compares against
         'same', so a catch that returned it would fail OPEN. */
      throws: movementCompare({ get subs() { throw new Error('x'); } }, { subs: {} }, 'plank'),
      legacyFailsClosed: sameMovement({ maxes: {} }, { subs: {} }, 'plank'),
      swapFailsClosed: sameMovement({ subs: {} }, { subs: { plank: 'kneeplank' } }, 'plank'),
    }));
    t.eq('guard: an absent stamp and a genuine swap are DIFFERENT answers',
      [cmp.unknownA, cmp.different].join(','), 'unknown,different', JSON.stringify(cmp));
    t.eq('guard: and sameMovement() still fails closed on both, which is why one sentence covered them',
      [cmp.legacyFailsClosed, cmp.swapFailsClosed].join(','), 'false,false', JSON.stringify(cmp));
    /* THE PREDICATE'S OWN CONTRACT, asserted directly: it is consulted from two
       narrow branches, so its effects cannot speak for every answer it gives. */
    t.eq('movementCompare answers unknown for a missing stamp on either side',
      [cmp.unknownA, cmp.unknownB, cmp.unknownJunk, cmp.nulls].join(','),
      'unknown,unknown,unknown,unknown', JSON.stringify(cmp));
    t.eq('and same for two records that name the same movement',
      [cmp.same, cmp.sameNamed].join(','), 'same,same', JSON.stringify(cmp));
    t.eq('and it fails CLOSED on a throw, never same', cmp.throws, 'unknown', JSON.stringify(cmp));

    const tr = await pg.evaluate(() => ({
      real: testedRecord({ maxes: { plank: 1 } }),
      estimated: testedRecord({ maxes: { plank: 1 }, estimated: true }),
      deferred: testedRecord({ maxes: { plank: 1 }, deferred: true }),
      noMaxes: testedRecord({ estimated: false }),
      junk: testedRecord(null),
    }));
    t.eq('testedRecord: a real record yes, an ESTIMATE no, a deferred one no',
      [tr.real, tr.estimated, tr.deferred, tr.noMaxes, tr.junk].join(','),
      'true,false,false,false,false', JSON.stringify(tr));

    // --- the defect: a legacy record blamed a joint that is not flagged ---
    const legacy = await read(`${BASE('2026-06-01', 30, '')} ${REC('2026-09-09', 42, ',subs:{}')}`);
    t.eq('guard: no joint is flagged in the legacy case', legacy.flagged, 0, JSON.stringify(legacy));
    t.ok('a record with no swap stamp says the stamp is missing', legacy.saysUnknown, JSON.stringify(legacy));
    t.ok('and does NOT blame a flagged joint that does not exist', !legacy.blamesJoint, JSON.stringify(legacy));
    t.ok('the delta is still withheld — both numbers are real, the comparison is not',
      legacy.held && !legacy.delta, JSON.stringify(legacy));

    // --- FLOOR: a genuine swap keeps the sentence that is true for it ---
    const swap = await read(`${BASE('2026-06-01', 30, ',subs:{}')} ${REC('2026-09-09', 42, ",subs:{plank:'kneeplank'}")}`);
    t.ok('FLOOR: a record that names a substitute still blames the flagged joint',
      swap.blamesJoint && !swap.saysUnknown, JSON.stringify(swap));

    /* A GENUINE SWAP OUTRANKS A MISSING STAMP, and only a THIRD point can tell
       the two orderings apart: with one comparison the answer is never mixed,
       so the mutant that lets unknown win is equivalent on every case above.
       Reachable through an import, which is the threat model everywhere else —
       finishAssessment() always stamps, so a later record with no `subs` came
       from a backup. */
    const mixed = await read(
      `${BASE('2026-01-01', 30, ',subs:{}')}
       STATE.reassess[1]={date:'2026-04-01',score:60,level:'Intermediate',maxes:{plank:36},testCount:TESTS.length,subs:{plank:'kneeplank'}};
       STATE.reassess[2]={date:'2026-07-01',score:70,level:'Intermediate',maxes:{plank:42},testCount:TESTS.length};`);
    t.eq('guard: the mixed case really has three plotted points',
      JSON.stringify(mixed.points), '[30,36,42]', JSON.stringify(mixed));
    t.ok('a genuine swap outranks a missing stamp — the joint sentence wins',
      mixed.blamesJoint && !mixed.saysUnknown, JSON.stringify(mixed));

    // --- FLOOR: an ordinary tested athlete is unchanged ---
    const clean = await read(`${BASE('2026-06-01', 30, ',subs:{}')} ${REC('2026-09-09', 42, ',subs:{}')}`);
    t.eq('FLOOR: a like-for-like pair still shows the real delta', clean.delta, '▲ +12s', JSON.stringify(clean));
    t.ok('FLOOR: and withholds nothing and explains nothing',
      !clean.held && !clean.blamesJoint && !clean.saysUnknown, JSON.stringify(clean));

    // --- an estimate is not a data point ---
    const estRetest = await read(`skipBaseline(); ${REC('2026-09-09', 42, ',subs:{}')}`);
    t.eq('an estimated baseline is not plotted beside a real re-test',
      JSON.stringify(estRetest.points), '[42]', JSON.stringify(estRetest));

    const estAlone = await read('skipBaseline();');
    t.eq('and alone it charts nothing at all', JSON.stringify(estAlone.points), '[]', JSON.stringify(estAlone));
    t.ok('FLOOR: but the section still renders and says WHY it is empty',
      estAlone.section && estAlone.saysEstimate, JSON.stringify(estAlone));

    // --- both arms of assessSeries() ask the same question ---
    const archived = await read(
      `STATE.runs=[{baseline:{date:'2026-01-01',maxes:{plank:99},estimated:true},reassess:{}}];
       ${BASE('2026-06-01', 30, ',subs:{}')}`);
    t.eq('an ARCHIVED estimated baseline is filtered too — both arms, one predicate',
      JSON.stringify(archived.points), '[30]', JSON.stringify(archived));

    // --- FLOOR: nothing at all still renders nothing ---
    const none = await read('');
    t.ok('FLOOR: an athlete with no baseline at all gets no section',
      !none.section, JSON.stringify(none));

    /* ONE DEFINITION. Reverting sameMovement() to its own inline body is
       byte-identical today, so only the source can see it. */
    const src497 = await pg.evaluate(() => {
      const raw = [...document.querySelectorAll('script:not([src])')]
        .map(s => s.textContent).sort((a, b) => b.length - a.length)[0];
      const clean = raw.replace(/\/\*[\s\S]*?\*\//g, ' ')
                       .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
      return {
        ok: clean.length > 500000,
        decl: (clean.match(/function movementCompare\(/g) || []).length,
        asks: (clean.match(/movementCompare\(/g) || []).length,
        inlineSubs: (clean.match(/const a=recA&&recA\.subs/g) || []).length,
        tested: (clean.match(/testedRecord\(/g) || []).length,
      };
    });
    t.ok('guard: the source scan read the app with its comments stripped', src497.ok, JSON.stringify(src497));
    t.eq('the subs comparison is written exactly once', src497.inlineSubs, 1, JSON.stringify(src497));
    t.ok('and sameMovement plus the trend both ask movementCompare',
      src497.decl === 1 && src497.asks >= 3, JSON.stringify(src497));
    t.ok('and both arms of assessSeries ask testedRecord',
      src497.tested >= 3, JSON.stringify(src497));

    t.eq('and none of it threw', perr.length, 0, perr.slice(0, 2).join(' | '));
    await ctx.close();
  }

  /* ============================================================================
     v498 — the average was a count of readings and the label said days

     A fresh axis: every chart on Progress against the words beside it, this
     time the WEIGHT one. weightChartHTML() plotted trailingMean(raw, 7) — the
     last seven READINGS — under a label reading "· 7-day average", with a
     sentence below it about "one heavy morning". None of that knows about time.

     Measured on the same twelve readings, a real 90.0 -> 84.5 cut, at four
     cadences:

       11 days   ▼ 4.0kg  Now 86kg
       33 days   ▼ 4.0kg  Now 86kg
       77 days   ▼ 4.0kg  Now 86kg     <- the app's OWN prescribed cadence
      154 days   ▼ 4.0kg  Now 86kg

     One answer for every span. The weekly athlete lost 5.5 kg and was shown
     4.0, with "Now 86kg" two lines above "actual reading: 84.5kg" — three
     numbers for one weight, and the one they earned was not among them.

     THE APP'S OWN CADENCE IS WEEKLY. The Saturday check-in, its push and the
     brief countdown all prescribe one weigh-in a week, so on the schedule the
     app itself asks for, a "7-day average" was a SEVEN-WEEK one.

     trendKgPerWeek() in the same subsystem has always windowed by TIME and
     refuses to answer until the readings span three real weeks. One of a pair
     guarded and its twin not.
     ============================================================================ */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    const perr = [];
    pg.on('pageerror', e => perr.push(String(e).slice(0, 200)));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    await seedAthlete(pg);

    const w = await pg.evaluate(() => {
      const o = {};
      const iso = d => { const x = new Date(2026, 0, 3); x.setDate(x.getDate() + d); return localISO(x); };
      const txt = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

      /* THE OLD RULE, re-derived here rather than remembered — a count window.
         Without it "the fix changed something" is satisfied by a rule that was
         never wrong, and the daily floor below has nothing to be identical to. */
      const countMean = (vals, n) => vals.map((_, i) => {
        const s = vals.slice(Math.max(0, i - (n - 1)), i + 1);
        return r1(s.reduce((a, b) => a + b, 0) / s.length);
      });

      const build = step => {
        const rows = [];
        for (let i = 0; i < 12; i++) rows.push({ date: iso(i * step), weight: r1(90 - i * 0.5) });
        return rows;
      };
      const readChart = rows => {
        STATE.measurements = rows;
        STATE.profile.unit = 'cm';
        STATE.profile.goal = 'lose';
        const h = weightChartHTML(), T = txt(h);
        return {
          change: (T.match(/[▼▲] ?\+?[\d.]+kg/) || [''])[0],
          now: (T.match(/Now ([\d.]+)kg/) || [])[1],
          start: (T.match(/Start ([\d.]+)kg/) || [])[1],
          label: (h.match(/· (7-day average|your weigh-ins)/) || [])[1] || '',
          spot: /actual reading/.test(h),
          html: h
        };
      };

      /* GUARD: the trap is real. Twelve readings spanning 11 days and twelve
         spanning 154 give the OLD rule one identical answer, because a count
         window cannot see the difference. */
      const dailyRaw = build(1).map(m => m.weight), weeklyRaw = build(7).map(m => m.weight);
      o.oldRuleDaily = countMean(dailyRaw, 7)[11];
      o.oldRuleWeekly = countMean(weeklyRaw, 7)[11];
      /* Measured off the SEEDED dates. `11 !== 77` would be a tautology — the
         thing that has to be true is that these two seeds really do span very
         different amounts of time while carrying the same twelve readings. */
      const spanOf = rows =>
        (Date.parse(rows[rows.length - 1].date) - Date.parse(rows[0].date)) / 86400000;
      o.spanDaily = spanOf(build(1));
      o.spanWeekly = spanOf(build(7));
      o.sameReadings = build(1).map(m => m.weight).join() === weeklyRaw.join();
      o.realLoss = r1(weeklyRaw[11] - weeklyRaw[0]);
      o.realNow = weeklyRaw[11];

      // THE DEFECT: the app's own weekly cadence
      o.weekly = readChart(build(7));
      // and a fortnightly one, further out still
      o.fortnightly = readChart(build(14));
      // an in-between cadence must STILL smooth — the fix is not "stop averaging"
      o.everyThird = readChart(build(3));

      /* FLOOR: the athlete this smoothing was written for. A daily weigher must
         be BYTE-IDENTICAL to the old count rule — nobody who weighs every
         morning sees any change at all. */
      const noisy = [];
      for (let i = 0; i < 20; i++) noisy.push({ date: iso(i), weight: r1(88 - i * 0.1 + (i % 2 ? 1.1 : -1.1)) });
      o.daily = readChart(noisy);
      const noisyRaw = noisy.map(m => m.weight);
      o.dailyIdenticalToOldRule = JSON.stringify(
        trailingMeanDays(noisy.map((m, i) => ({ date: m.date, v: noisyRaw[i] })), 7).vals
      ) === JSON.stringify(countMean(noisyRaw, 7));
      o.dailyStillSmooths = +o.daily.now !== noisyRaw[19];

      /* MIXED — daily for a fortnight, then weekly. The series genuinely WAS
         averaged, so the label must say so; today's point was not, so printing
         "actual reading" beside it would print the same number twice. Only this
         case can tell maxN from lastN — in every case above they agree. */
      const mixed = [];
      for (let i = 0; i < 14; i++) mixed.push({ date: iso(i), weight: r1(90 - i * 0.1) });
      for (let i = 1; i <= 6; i++) mixed.push({ date: iso(13 + i * 7), weight: r1(88.7 - i * 0.4) });
      o.mixed = readChart(mixed);
      const mixedSm = trailingMeanDays(mixed.map(m => ({ date: m.date, v: m.weight })), 7);
      o.mixedCounts = { maxN: mixedSm.maxN, lastN: mixedSm.lastN };

      // and one lone reading must not throw
      o.single = readChart([{ date: iso(0), weight: 90 }]);

      /* THE HELPER'S OWN CONTRACT, asserted directly — it is consulted from one
         call site, so a rendered check alone cannot speak for its edges. */
      const three = [{ date: '2026-01-01', v: 80 }, { date: '2026-01-02', v: 90 }, { date: '2026-01-03', v: 80 }];
      const c = trailingMeanDays(three, 7);
      o.contract = {
        vals: c.vals.join(','), maxN: c.maxN, lastN: c.lastN,
        firstIsRaw: c.vals[0] === 80,
        // a week apart, a 7-day window holds exactly one
        weeklyLastN: trailingMeanDays(
          [{ date: '2026-01-01', v: 80 }, { date: '2026-01-08', v: 90 }], 7).lastN,
        // seven daily readings, not eight
        dailyMaxN: trailingMeanDays(
          Array.from({ length: 10 }, (_, i) => ({ date: iso(i), v: 80 })), 7).maxN,
        // a date that will not parse averages only itself
        junk: trailingMeanDays([{ date: 'zzz', v: 50 }, { date: '2026-01-02', v: 90 }], 7).vals.join(','),
        /* Caught here rather than by the whole evaluate dying, so a failure
           names the check instead of reporting that the test file threw. */
        notArray: (() => { try { return JSON.stringify(trailingMeanDays(null, 7)); }
                           catch (e) { return 'THREW: ' + e.message; } })()
      };
      return o;
    });

    // guards — the trap is real, and the fix has something to be different from
    t.eq('guard: the old count rule gave a DAILY series this figure', w.oldRuleDaily, 86, JSON.stringify(w));
    t.eq('guard: and gave a WEEKLY series the identical one', w.oldRuleWeekly, 86, JSON.stringify(w));
    t.eq('guard: yet one seed spans eleven days', w.spanDaily, 11, JSON.stringify(w));
    t.eq('guard: and the other seventy-seven, from the same twelve readings',
      `${w.spanWeekly}/${w.sameReadings}`, '77/true', JSON.stringify(w));
    t.eq('guard: and the athlete really lost this much', w.realLoss, -5.5, JSON.stringify(w));
    t.eq('guard: ending on this weight', w.realNow, 84.5, JSON.stringify(w));

    // the defect — the app's own weekly cadence
    t.eq('a weekly weigh-in charts the real change, not a seven-WEEK mean of it',
      w.weekly.change, '▼ 5.5kg', JSON.stringify(w.weekly));
    t.eq('and Now is the athlete\'s actual weight', w.weekly.now, '84.5', JSON.stringify(w.weekly));
    t.eq('a fortnightly cadence reads the truth too', w.fortnightly.change, '▼ 5.5kg', JSON.stringify(w.fortnightly));

    // the label and the note may not claim a smoothing that did not happen
    t.eq('with nothing averaged the label does not say "7-day average"',
      w.weekly.label, 'your weigh-ins', JSON.stringify(w.weekly));
    t.ok('and the note about one heavy morning does not fire', !w.weekly.spot, JSON.stringify(w.weekly));

    // FLOOR: the daily athlete this was written for is untouched
    t.ok('FLOOR: a daily weigher is byte-identical to the old count rule',
      w.dailyIdenticalToOldRule, JSON.stringify(w.daily));
    t.eq('FLOOR: and still reads "7-day average"', w.daily.label, '7-day average', JSON.stringify(w.daily));
    t.ok('FLOOR: and still shows the spot reading beside the average', w.daily.spot, JSON.stringify(w.daily));
    t.ok('FLOOR: and the line is still smoothed, not the raw reading', w.dailyStillSmooths, JSON.stringify(w.daily));

    // FLOOR: an in-between cadence still averages — this is not "stop smoothing"
    t.eq('FLOOR: three readings a week apart still average', w.everyThird.label, '7-day average', JSON.stringify(w.everyThird));
    t.eq('FLOOR: and land between the raw reading and the old lagged one',
      w.everyThird.change, '▼ 5.0kg', JSON.stringify(w.everyThird));

    t.eq('FLOOR: one lone reading charts it and says nothing about averaging',
      w.single.label, 'your weigh-ins', JSON.stringify(w.single));

    /* MIXED — the one case where the two counts disagree, so the one case that
       can tell the LABEL's question from the NOTE's. */
    t.eq('guard: a fortnight of daily readings then weekly really does split the two counts',
      `${w.mixedCounts.maxN}/${w.mixedCounts.lastN}`, '7/1', JSON.stringify(w.mixedCounts));
    t.eq('a series that WAS averaged still says so, even when today was not',
      w.mixed.label, '7-day average', JSON.stringify(w.mixed));
    t.ok('but the spot reading is not printed beside a point that is its own average',
      !w.mixed.spot, JSON.stringify(w.mixed));

    // the helper's own contract
    t.eq('three daily readings average all three', w.contract.vals, '80,85,83.3', JSON.stringify(w.contract));
    t.eq('and report the window they used', w.contract.maxN, 3, JSON.stringify(w.contract));
    t.eq('the first point is the raw reading — the filter has to warm up', w.contract.firstIsRaw, true, JSON.stringify(w.contract));
    t.eq('a seven-day window holds exactly one weekly reading', w.contract.weeklyLastN, 1, JSON.stringify(w.contract));
    t.eq('and exactly seven daily ones, not eight', w.contract.dailyMaxN, 7, JSON.stringify(w.contract));
    t.eq('a date that will not parse averages only itself', w.contract.junk, '50,90', JSON.stringify(w.contract));
    t.eq('and anything that is not a list of rows is empty, never a throw',
      w.contract.notArray, '{"vals":[],"maxN":0,"lastN":0}', JSON.stringify(w.contract));

    /* THE FAST PATH MUST BE INVISIBLE IN THE OUTPUT. The rows are sorted by
       date — upsertMeasure() is the only writer and it dedupes (which sorts)
       first — so the window slides and the pass is O(n) rather than filtering
       the whole list once per row. That is a real cost on a list the app never
       caps: measured at 1,095 daily readings, 17.6 ms filtering against
       0.24 ms sliding, growing quadratically.

       A revert to filtering everything is EQUIVALENT in output, so the source
       assertion below is what catches it. What these catch is a fast path that
       is WRONG: a bad pointer advance, or one that slides over rows it has not
       proved are in order. */
    const slid = await pg.evaluate(() => {
      const o = {};
      // the filter rule, re-derived — what the fast path has to match exactly
      const ref = (rows, days) => {
        const out = { vals: [], maxN: 0, lastN: 0 };
        if (!Array.isArray(rows)) return out;
        const t = rows.map(r => Date.parse(r && r.date));
        rows.forEach((_, i) => {
          const cut = t[i] - (days - 1) * 86400000;
          const w = isFinite(t[i])
            ? rows.filter((_, j) => j <= i && isFinite(t[j]) && t[j] >= cut).map(x => x.v)
            : [rows[i].v];
          out.vals.push(r1(w.reduce((a, b) => a + b, 0) / w.length));
          if (w.length > out.maxN) out.maxN = w.length;
          out.lastN = w.length;
        });
        return out;
      };
      const rnd = (s => () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)(31);
      const d0 = new Date(2016, 0, 1);
      const sorted = []; let day = 0;
      for (let i = 0; i < 40; i++) {
        day += 1 + Math.floor(rnd() * 9);          // an irregular real cadence
        const d = new Date(d0); d.setDate(d.getDate() + day);
        sorted.push({ date: localISO(d), v: r1(60 + rnd() * 40) });
      }
      const shuffled = sorted.slice();
      { const a = shuffled[9]; shuffled[9] = shuffled[10]; shuffled[10] = a; }
      const junky = sorted.slice();
      junky[7] = { date: 'not-a-date', v: junky[7].v };

      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      o.n = sorted.length;
      o.sortedMatches = same(trailingMeanDays(sorted, 7), ref(sorted, 7));
      o.shuffledMatches = same(trailingMeanDays(shuffled, 7), ref(shuffled, 7));
      o.junkMatches = same(trailingMeanDays(junky, 7), ref(junky, 7));
      /* Guards. Without these, the two cases above are satisfied by rows the
         swap and the junk date happened not to move — the reference would give
         the same answer either way and nothing would be under test. */
      o.shuffleMatters = !same(ref(shuffled, 7).vals, ref(sorted, 7).vals);
      o.junkMatters = !same(ref(junky, 7).vals, ref(sorted, 7).vals);
      /* THE OVER-EAGER TWIN HERE IS PURE COST: a fast path that is never
         taken gives byte-identical output and only runs slower, and this repo
         has been bitten five times by a check that asserts a DURATION. So
         count the WORK instead, which is v335's own technique — the fallback
         filters the whole list once per row and the fast path filters nothing.
         Array.prototype.filter is restored in a finally, so nothing else in
         the page can be left patched. */
      const filterCalls = rows => {
        const real = Array.prototype.filter;
        let n = 0;
        try {
          Array.prototype.filter = function (...a) { n++; return real.apply(this, a); };
          trailingMeanDays(rows, 7);
        } finally { Array.prototype.filter = real; }
        return n;
      };
      o.sortedFilters = filterCalls(sorted);
      o.shuffledFilters = filterCalls(shuffled);
      return o;
    });
    t.eq('guard: the sliding case really is a spread of irregular readings', slid.n, 40, JSON.stringify(slid));
    t.ok('guard: a list it may NOT slide over really is filtered once per row',
      slid.shuffledFilters >= slid.n, JSON.stringify(slid));
    t.ok('and a sorted list is not filtered at all — the window slides over it',
      slid.sortedFilters < 5, JSON.stringify(slid));
    t.ok('guard: swapping two rows really does change the right answer', slid.shuffleMatters, JSON.stringify(slid));
    t.ok('guard: and so does a date that will not parse', slid.junkMatters, JSON.stringify(slid));
    t.ok('a sorted list slides to exactly what filtering it would give', slid.sortedMatches, JSON.stringify(slid));
    t.ok('an out-of-order list is NOT slid over — it falls back and stays right', slid.shuffledMatches, JSON.stringify(slid));
    t.ok('and neither is one carrying a date that will not parse', slid.junkMatches, JSON.stringify(slid));

    /* And the CHART must ask it. Reverting weightChartHTML() to a count window
       is byte-identical for the daily athlete every other check here uses as
       its floor, so the render assertions above are what catch it — but a
       source assertion catches a SECOND copy of the window rule, which is the
       drift that produced this round. */
    const src498 = await pg.evaluate(() => {
      const raw = [...document.querySelectorAll('script:not([src])')]
        .map(s => s.textContent).sort((a, b) => b.length - a.length)[0];
      const clean = raw.replace(/\/\*[\s\S]*?\*\//g, ' ')
                       .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
      return {
        ok: clean.length > 500000,
        decl: (clean.match(/function trailingMeanDays\(/g) || []).length,
        asks: (clean.match(/trailingMeanDays\(/g) || []).length,
        oldGone: (clean.match(/function trailingMean\(/g) || []).length,
        slicedWindow: (clean.match(/slice\(Math\.max\(0,\s*i\s*-\s*\(n\s*-\s*1\)\)/g) || []).length,
        slidePtr: (clean.match(/while\(t\[lo\]<cut\)lo\+\+;/g) || []).length,
        sortScan: (clean.match(/t\[i\]<t\[i-1\]/g) || []).length
      };
    });
    t.ok('guard: the source scan read the app with its comments stripped', src498.ok, JSON.stringify(src498));
    t.eq('the window rule is declared exactly once', src498.decl, 1, JSON.stringify(src498));
    t.ok('and the chart asks it rather than keeping its own', src498.asks >= 2, JSON.stringify(src498));
    t.eq('the count-window helper is gone, not left beside it', src498.oldGone, 0, JSON.stringify(src498));
    t.eq('and no second copy of a count window survives', src498.slicedWindow, 0, JSON.stringify(src498));
    /* A revert to filtering the whole list every row is byte-identical in
       output — only slower — so only the source can see it. */
    t.eq('the window slides rather than filtering the list once per row', src498.slidePtr, 1, JSON.stringify(src498));
    t.eq('and it proves the order rather than assuming it', src498.sortScan, 1, JSON.stringify(src498));

    t.eq('and none of it threw', perr.length, 0, perr.slice(0, 2).join(' | '));
    await ctx.close();
  }

  /* ============================================================================
     v499 — the trend said "since your last" and measured since your first,
            and nothing kept the history in order

     Same axis as v497 and v498: a figure on Progress against the words printed
     beside it. Two findings on one card.

     scoreTrendHTML() compared cur[0] — the FIRST comparable test — under a
     sentence reading "since your last comparable test". Correct at two
     entries, where cur[0] IS the previous one, and silently wrong from the
     third on. Measured across 50 -> 60 -> 76 -> 70, an athlete who had just
     DROPPED six points: "▲ +20 points since your last comparable test", green,
     with an up arrow. scoreDeltaHTML(), on the re-test results screen, has
     always read cur[length-2] and says "vs last test" — one of a pair guarded
     and its twin not, with the correct one in the same file.

     And NOTHING sorted STATE.scoreHistory, while five readers index it by
     POSITION. Measured on a real render with three entries shuffled, which is
     what an import can carry:

                        ring   level chip   scoreGain()
       in order          76    Advanced        +26
       shuffled          60    Intermediate    -16
       after a boot      60    Intermediate    -16

     dedupeMeasurements() sorts its own twin and says why: "some readers take
     the raw last row, others sort first — an out-of-order import made them
     disagree about now". A dateless entry was worse — it survived the filter
     and became "now", and the ring showed 12 where the athlete's latest real
     score was 76.
     ============================================================================ */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    const perr = [];
    pg.on('pageerror', e => perr.push(String(e).slice(0, 200)));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    await seedAthlete(pg);

    const v = await pg.evaluate(() => {
      const o = {};
      const txt = h => h.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const T = TESTS.length;
      const mk = ss => ss.map((n, i) => ({
        date: `2026-0${i + 1}-01`, score: n, level: 'Intermediate', testCount: T
      }));

      /* THE OLD RULE, re-derived rather than remembered: first against last.
         Without it, every assertion below is satisfied by a rule that was
         never wrong. */
      const oldRule = ss => ss[ss.length - 1] - ss[0];

      const trend = ss => {
        STATE.scoreHistory = mk(ss);
        const h = scoreTrendHTML();
        return { txt: txt(h), green: h.includes('var(--green)'), pink: h.includes('var(--pink)') };
      };
      o.two = trend([50, 60]);
      o.threeUp = trend([50, 60, 76]);
      o.fourDown = trend([50, 60, 76, 70]);
      o.flat = trend([70, 60, 70, 70]);
      o.upButLevelWithFirst = trend([70, 60, 70]);
      o.oldWouldSay = { three: oldRule([50, 60, 76]), four: oldRule([50, 60, 76, 70]) };
      o.trulySinceLast = { three: 76 - 60, four: 70 - 76 };

      /* The sibling that has always been right. It is the reason the SENTENCE
         is what the fix keeps and the NUMBER is what moves.

         commitAssessment() PUSHES the new entry before the results screen
         renders, so hist[length-1] is the assessment being shown and
         hist[length-2] is the previous test. Seeding it any other way tests a
         state the app never produces — the first version of this guard did,
         and the guard is what said so. */
      STATE.scoreHistory = mk([50, 60, 76, 86]);
      o.sibling = txt(scoreDeltaHTML({ score: 86, level: 'Advanced' }));

      // the "scoring changed" branch must survive untouched
      STATE.scoreHistory = [{ date: '2026-01-01', score: 50, testCount: 5 },
                            { date: '2026-03-01', score: 60, testCount: 5 }];
      o.scoringChanged = txt(scoreTrendHTML());

      // ---- the sort, driven on a real render ----
      STATE.baseline = { score: 50, level: 'Intermediate', date: '2026-01-01', maxes: {}, results: {}, subs: {} };
      const A = { date: '2026-01-01', score: 50, level: 'Beginner', testCount: T };
      const B = { date: '2026-03-01', score: 60, level: 'Intermediate', testCount: T };
      const C = { date: '2026-06-01', score: 76, level: 'Advanced', testCount: T };
      const read = () => {
        setProgressTab('summary');
        const view = document.querySelector('#v-progress');
        const rc = view.querySelector('.ring .rc');
        const chip = view.querySelector('.card.pad.center .chip');
        return { ring: rc ? rc.querySelector('b').textContent : null,
                 level: chip ? chip.textContent : null };
      };
      /* GUARDS. The three entries must genuinely differ and the shuffled input
         must genuinely be out of order, or "the ring reads 76" is satisfied by
         a list that never needed sorting. */
      o.entriesDiffer = `${A.score}/${B.score}/${C.score}`;
      o.shuffledIsOutOfOrder = ['2026-06-01', '2026-01-01', '2026-03-01'].join(',');

      STATE.scoreHistory = [A, B, C]; normalizeState();
      o.orderedKept = STATE.scoreHistory.map(e => e.date).join(',');
      o.ordered = read();
      o.orderedGain = scoreGain();

      STATE.scoreHistory = [C, A, B]; normalizeState();
      o.shuffledSorted = STATE.scoreHistory.map(e => e.date).join(',');
      o.shuffled = read();
      o.shuffledGain = scoreGain();

      STATE.scoreHistory = [A, B, C, { score: 12, level: 'Beginner', testCount: T }];
      normalizeState();
      o.datelessLeft = STATE.scoreHistory.length;
      o.dateless = read();

      STATE.scoreHistory = [A, B, C, { date: 'not-a-date', score: 12, testCount: T }];
      normalizeState();
      o.junkLeft = STATE.scoreHistory.length;

      /* A DECLINE AT THE LAST TEST. The three entries above rise in the same
         order as their dates, so sorting by SCORE gives the identical answer
         and a mutant that does cannot be told apart — that one escaped until
         this case existed. Only a history whose scores are NOT monotonic with
         its dates discriminates, and that is precisely the athlete this round
         is about. */
      const D = { date: '2026-09-01', score: 62, level: 'Intermediate', testCount: T };
      o.declineNotMonotonic = D.score < C.score;
      STATE.scoreHistory = [D, A, C, B]; normalizeState();
      o.declineSorted = STATE.scoreHistory.map(e => e.date).join(',');
      const dec = read();
      o.declineRing = dec.ring; o.declineLevel = dec.level;

      // a settled history is left alone — v390's rule
      STATE.scoreHistory = [A, B, C]; normalizeState();
      const settled = JSON.stringify(STATE.scoreHistory);
      normalizeState();
      o.idempotent = settled === JSON.stringify(STATE.scoreHistory);

      // and the shape a real v396 phone carries
      STATE.scoreHistory = [{ date: '2026-07-01', score: 71, level: 'Intermediate', testCount: 10 }];
      normalizeState();
      o.singleEntrySurvives = STATE.scoreHistory.length;
      return o;
    });

    // ---- guards ----
    t.eq('guard: the old rule really gave a different answer at three tests',
      `${v.oldWouldSay.three}/${v.trulySinceLast.three}`, '26/16', JSON.stringify(v.oldWouldSay));
    t.eq('guard: and a different DIRECTION at four',
      `${v.oldWouldSay.four}/${v.trulySinceLast.four}`, '20/-6', JSON.stringify(v.oldWouldSay));
    t.ok('guard: the sibling on the results screen compares the PREVIOUS test',
      /\+10 points vs last test/.test(v.sibling), v.sibling);
    t.eq('guard: the three seeded scores really differ', v.entriesDiffer, '50/60/76', JSON.stringify(v));
    t.eq('guard: and the shuffled seed really is out of order',
      v.shuffledIsOutOfOrder, '2026-06-01,2026-01-01,2026-03-01', JSON.stringify(v));

    // ---- the trend line ----
    t.eq('FLOOR: two comparable tests are unchanged — cur[0] IS the previous one',
      v.two.txt, '▲ +10 points since your last comparable test', JSON.stringify(v.two));
    t.ok('FLOOR: and still green', v.two.green && !v.two.pink, JSON.stringify(v.two));
    t.ok('FLOOR: with no run figure beside it — the two would be one number twice',
      !/your first/.test(v.two.txt), v.two.txt);
    t.ok('three tests name the change since the LAST one',
      /▲ \+16 points since your last comparable test/.test(v.threeUp.txt), v.threeUp.txt);
    t.ok('and keep the climb the card promises, as a second fact',
      /▲ \+26 since your first/.test(v.threeUp.txt), v.threeUp.txt);
    t.ok('a drop at the last test reads as a drop',
      /▼ -6 points since your last comparable test/.test(v.fourDown.txt), v.fourDown.txt);
    t.ok('and is coloured as one, not green',
      v.fourDown.pink && !v.fourDown.green, JSON.stringify(v.fourDown));
    t.ok('while the run is still reported honestly beside it',
      /▲ \+20 since your first/.test(v.fourDown.txt), v.fourDown.txt);
    t.ok('no change is not an increase', /^No change since your last/.test(v.flat.txt), v.flat.txt);
    t.ok('and is neither green nor red', !v.flat.green && !v.flat.pink, JSON.stringify(v.flat));
    t.ok('and prints no run figure when the run says the same thing',
      !/your first/.test(v.flat.txt), v.flat.txt);
    t.ok('a rise that lands level with the first says so rather than printing +0',
      /level with your first/.test(v.upButLevelWithFirst.txt), v.upButLevelWithFirst.txt);
    t.ok('and the scoring-changed branch is untouched',
      /Scoring changed in this version/.test(v.scoringChanged), v.scoringChanged);

    // ---- the sort ----
    t.eq('an out-of-order history is sorted at the boot',
      v.shuffledSorted, '2026-01-01,2026-03-01,2026-06-01', JSON.stringify(v));
    t.eq('so the Core Score ring shows the newest test, not whichever row was last',
      v.shuffled.ring, '76', JSON.stringify(v.shuffled));
    t.eq('and the level chip agrees with it', v.shuffled.level, 'Advanced', JSON.stringify(v.shuffled));
    t.eq('and scoreGain(), behind a badge, reads the real run', v.shuffledGain, 26, JSON.stringify(v));
    t.eq('an entry with no date is dropped — it cannot be placed in time', v.datelessLeft, 3, JSON.stringify(v));
    t.eq('so it cannot claim to be "now"', v.dateless.ring, '76', JSON.stringify(v.dateless));
    t.eq('and neither can one whose date will not parse', v.junkLeft, 3, JSON.stringify(v));
    t.ok('guard: the declining history really does fall at its last test',
      v.declineNotMonotonic, JSON.stringify(v));
    t.eq('the order is the DATES, not the scores — a decline still sorts last',
      v.declineSorted, '2026-01-01,2026-03-01,2026-06-01,2026-09-01', JSON.stringify(v));
    t.eq('so the ring shows the newest test rather than the best one',
      v.declineRing, '62', JSON.stringify(v));
    t.eq('and the level with it', v.declineLevel, 'Intermediate', JSON.stringify(v));

    t.eq('FLOOR: an ordered history is left exactly as it was',
      v.orderedKept, '2026-01-01,2026-03-01,2026-06-01', JSON.stringify(v));
    t.eq('FLOOR: and reads the same as it always did', v.ordered.ring, '76', JSON.stringify(v.ordered));
    t.eq('FLOOR: including the badge input', v.orderedGain, 26, JSON.stringify(v));
    t.ok('FLOOR: a settled history is not touched again — the repair is a fixed point',
      v.idempotent, JSON.stringify(v));
    t.eq('FLOOR: and a real single-entry history survives', v.singleEntrySurvives, 1, JSON.stringify(v));

    /* Reverting scoreTrendHTML() to cur[0] is visible in the output above.
       Reverting the SORT is visible too. What only the source can see is a
       second copy of either rule. */
    const src499 = await pg.evaluate(() => {
      const raw = [...document.querySelectorAll('script:not([src])')]
        .map(s => s.textContent).sort((a, b) => b.length - a.length)[0];
      const clean = raw.replace(/\/\*[\s\S]*?\*\//g, ' ')
                       .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
      return {
        ok: clean.length > 500000,
        sorts: (clean.match(/STATE\.scoreHistory[\s\S]{0,200}?\.sort\(/g) || []).length,
        dateFilter: (clean.match(/isDateISO\(e\.date\)/g) || []).length
      };
    });
    t.ok('guard: the source scan read the app with its comments stripped', src499.ok, JSON.stringify(src499));
    t.eq('the history is sorted in exactly one place', src499.sorts, 1, JSON.stringify(src499));
    t.eq('and its date is proved in exactly one place', src499.dateFilter, 1, JSON.stringify(src499));

    t.eq('and none of it threw', perr.length, 0, perr.slice(0, 2).join(' | '));
    await ctx.close();
  }


  /* ============================================================================
     v500 — THE LAST WEEK OF A BLOCK, DESCRIBED AS THE HARDEST

     v474 banned "gets harder every week" from the manifest, the <meta>
     description and package.json, and built a detector for it. It swept only
     those three STATIC files. Run the SAME detector over 31 RENDERED surfaces
     and it finds one sentence: the Program tab's own subtitle, "The load climbs
     every week" — measured on block 1 at 3436 units and 116 sets in week 5
     against 2091 and 69 in week 6, a 39% cut, and 33-41% across all nine.

     Seven members of one class, all about the last two weeks of a block:
       1  the Program subtitle, "the load climbs every week"
       2  the week-6 label, "Peak+ 🔺", on the week the app takes a third off
       3  the progression note, "Weeks 2–6 raise reps & hold times"
       4  the Today headline at week 6, "load increased"
       5  the Today note at week 6, "the highest load of the block"
       6  the Today icon, 📈
       7  the week-5 note, "Peak weeks begin" — there has only ever been one

     AND IT IS WRONG FOR THE ATHLETE WHO TURNED DELOADS OFF TOO, which the first
     attempt assumed it was not. prescribe() adds the peak set on
     `week>=5 && week<WEEKS_PER_CYCLE` — week 5 ONLY, whatever the setting — so
     the last week loses it in every one of the nine blocks: 116-124 sets down
     to 97-108. So "climbs every week" needed no branch after all.
     ============================================================================ */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    const perr = [];
    pg.on('pageerror', e => perr.push(String(e).slice(0, 200)));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    await seedAthlete(pg);

    const w = await pg.evaluate(() => {
      const o = {};
      /* v474's OWN detector, copied verbatim from 01-data. The point of this
         block is that it was never pointed at a rendered screen. */
      const RISE = /\b(?:harder|heavier|tougher|more|increases?|climbs?|rises?|progresses?)\s+(?:\w+\s+){0,2}every\s+(?:week|day|session|workout|time)\b/i;
      o.riseWorks = RISE.test('the load climbs every week')
                 && RISE.test('The first block is core & abs. The load climbs every week.');
      o.riseQuiet = !RISE.test('The load climbs through the block, then week 6 steps back off the peak.');

      /* GUARD: the defect is real. Measured over the WHOLE week, because total
         volume is not comparable across session types. */
      const wk = (c, n, off) => {
        const prev = STATE.settings.autoDeload;
        if (off) STATE.settings.autoDeload = false; else delete STATE.settings.autoDeload;
        let sets = 0, units = 0;
        for (let d = 0; d < SESSIONS_PER_WEEK; d++) {
          const s = buildSession(c * SESSIONS_PER_CYCLE + (n - 1) * SESSIONS_PER_WEEK + d);
          [...s.main, s.finisher].forEach(m => { if (m) { sets += m.sets; units += m.sets * m.target; } });
        }
        if (prev === undefined) delete STATE.settings.autoDeload; else STATE.settings.autoDeload = prev;
        return { sets, units };
      };
      const P = WEEKS_PER_CYCLE - 1, L = WEEKS_PER_CYCLE;
      o.onEases = [], o.offLoses = [];
      for (let c = 0; c < TOTAL_CYCLES; c++) {
        const a = wk(c, P, false), b = wk(c, L, false);
        const x = wk(c, P, true),  y = wk(c, L, true);
        o.onEases.push(b.units < a.units * 0.85);
        o.offLoses.push(y.sets < x.sets);
      }
      o.blocks = TOTAL_CYCLES;
      o.onEasesAll  = o.onEases.every(Boolean);
      o.offLosesAll = o.offLoses.every(Boolean);
      o.b1 = { p: wk(0, P, false), l: wk(0, L, false), lOff: wk(0, L, true) };

      /* GUARD: the peak set is week 5 only, which is what makes the last week
         lighter for BOTH athletes. */
      o.peakSetWeek = (() => {
        const setsAt = n => wk(0, n, true).sets;
        return { w4: setsAt(L - 2), w5: setsAt(P), w6: setsAt(L) };
      })();

      /* ---- the rendered surfaces, in both athlete states ---- */
      const prog = () => {
        go('program');
        const v = document.querySelector('#v-program');
        return {
          sub: v.querySelector('.vsub').textContent,
          labels: [...v.querySelectorAll('.section-label')].map(e => e.textContent.trim()).slice(0, WEEKS_PER_CYCLE),
          note: [...v.querySelectorAll('.note.info')].map(e => e.textContent.trim())[0] || ''
        };
      };
      const banner = n => {
        const s = buildSession((n - 1) * SESSIONS_PER_WEEK);
        return `${overloadIcon(s)} Week ${n} — ${overloadHeadline(s)}. ${overloadNote(s)}`;
      };
      delete STATE.settings.autoDeload;
      o.on = { prog: prog(), w4: banner(L - 2), w5: banner(P), w6: banner(L) };
      STATE.settings.autoDeload = false;
      o.off = { prog: prog(), w4: banner(L - 2), w5: banner(P), w6: banner(L) };
      delete STATE.settings.autoDeload;

      o.onRise = RISE.test(o.on.prog.sub);
      o.offRise = RISE.test(o.off.prog.sub);

      /* FLOOR: deloadOn() must be untouched — the fix is about the words. */
      o.deloadUnchanged = {
        w5: deloadOn(posOf((P - 1) * SESSIONS_PER_WEEK)),
        w6: deloadOn(posOf((L - 1) * SESSIONS_PER_WEEK))
      };
      STATE.settings.autoDeload = false;
      o.deloadOffW6 = deloadOn(posOf((L - 1) * SESSIONS_PER_WEEK));
      delete STATE.settings.autoDeload;

      /* And the predicate's own contract, because it is consulted from four
         places and answers about a FUTURE week rather than about today. */
      o.pred = { last: scheduledDeloadWeek(L), mid: scheduledDeloadWeek(3), zero: scheduledDeloadWeek(0) };
      STATE.settings.autoDeload = false;
      o.predOff = scheduledDeloadWeek(L);
      delete STATE.settings.autoDeload;
      return o;
    });

    /* ---- guards: without these, every assertion below is about a rule that
       was never wrong ---- */
    t.ok('guard: v474’s own detector really catches the old subtitle', w.riseWorks, JSON.stringify(w).slice(0, 200));
    t.ok('guard: and stays quiet on the sentence that replaced it', w.riseQuiet, JSON.stringify(w).slice(0, 200));
    t.eq('guard: the sweep walked every block', w.onEases.length, w.blocks, String(w.onEases.length));
    t.ok('guard: with deloads ON the last week really eases in every block',
      w.onEasesAll, JSON.stringify(w.b1));
    t.ok('guard: with deloads OFF it still loses the peak set in every block',
      w.offLosesAll, JSON.stringify(w.b1));
    t.ok('guard: the peak set is added in week 5 and gone by week 6',
      w.peakSetWeek.w5 > w.peakSetWeek.w4 && w.peakSetWeek.w6 < w.peakSetWeek.w5,
      JSON.stringify(w.peakSetWeek));

    /* ---- the fix ---- */
    t.ok('the Program subtitle no longer claims the load climbs every week',
      !w.onRise, w.on.prog.sub);
    t.ok('and it does not claim it to the deloads-off athlete either',
      !w.offRise, w.off.prog.sub);
    t.ok('it names the step back off the peak instead',
      /steps back off the peak/.test(w.on.prog.sub), w.on.prog.sub);

    const lastOn = w.on.prog.labels[w.on.prog.labels.length - 1];
    const lastOff = w.off.prog.labels[w.off.prog.labels.length - 1];
    const peakOn = w.on.prog.labels[w.on.prog.labels.length - 2];
    t.ok('the last week is labelled a deload, not Peak+', /Deload/.test(lastOn) && !/Peak/.test(lastOn), lastOn);
    t.ok('and it carries the moon rather than the up-arrow', lastOn.includes('\u{1F319}') && !lastOn.includes('\u{1F53A}'), lastOn);
    t.ok('with deloads off it is a back-off week, still not Peak+', /Back-off/.test(lastOff) && !/Peak/.test(lastOff), lastOff);
    t.ok('and that carries no up-arrow either', !lastOff.includes('\u{1F53A}'), lastOff);

    t.ok('the progression note stops raising at the peak week',
      /Weeks 2–5 raise reps/.test(w.on.prog.note), w.on.prog.note.slice(0, 190));
    t.ok('and names the one week the extra set is added in',
      /add a set in week 5/.test(w.on.prog.note), w.on.prog.note.slice(0, 190));
    t.ok('it says what the last week does for a deload athlete',
      /Week 6 eases back/.test(w.on.prog.note), w.on.prog.note.slice(0, 240));
    t.ok('and what it does for a deloads-off one',
      /Week 6 drops that extra set/.test(w.off.prog.note), w.off.prog.note.slice(0, 240));

    t.ok('the Today banner never says the load increased in the last week',
      !/load increased/.test(w.on.w6) && !/load increased/.test(w.off.w6),
      JSON.stringify([w.on.w6, w.off.w6]));
    t.ok('nor calls it the highest load of the block',
      !/highest load/.test(w.on.w6) && !/highest load/.test(w.off.w6),
      JSON.stringify([w.on.w6, w.off.w6]));
    t.ok('a deload week says so and carries the moon',
      /load eased/.test(w.on.w6) && w.on.w6.startsWith('\u{1F319}'), w.on.w6);
    t.ok('and a back-off week names the set that comes off, with a falling chart',
      /peak set comes off/.test(w.off.w6) && w.off.w6.startsWith('\u{1F4C9}'), w.off.w6);
    t.ok('it still names the heaviest week, and the block by its week count',
      /Week 5 was the heaviest of the 6-week block/.test(w.off.w6), w.off.w6);

    t.ok('the peak-week note no longer claims there are several peak weeks',
      /Peak week — an extra set/.test(w.on.w5) && !/Peak weeks/.test(w.on.w5), w.on.w5);

    /* ---- floors: each over-eager twin fails one of these ---- */
    t.ok('FLOOR: week 5 keeps its own name and its up-arrow',
      /Peak/.test(peakOn) && peakOn.includes('\u{1F53A}'), peakOn);
    t.ok('FLOOR: week 5 still reports an increase, in both states',
      /load increased/.test(w.on.w5) && /load increased/.test(w.off.w5),
      JSON.stringify([w.on.w5, w.off.w5]));
    t.ok('FLOOR: a mid-block week is untouched, in both states',
      /load increased/.test(w.on.w4) && w.on.w4 === w.off.w4 && w.on.w4.startsWith('\u{1F4C8}'),
      JSON.stringify([w.on.w4, w.off.w4]));
    t.eq('FLOOR: weeks 1-4 are labelled exactly as before',
      w.on.prog.labels.slice(0, 4).join(' | '),
      'Week 1 · Foundation | Week 2 · Build | Week 3 · Develop | Week 4 · Intensify',
      JSON.stringify(w.on.prog.labels));
    t.eq('FLOOR: and identically for the deloads-off athlete',
      w.off.prog.labels.slice(0, 4).join(' | '), w.on.prog.labels.slice(0, 4).join(' | '),
      JSON.stringify(w.off.prog.labels));
    t.eq('FLOOR: deloadOn() is unchanged — the fix is about the words',
      [w.deloadUnchanged.w5, w.deloadUnchanged.w6, w.deloadOffW6].join(','), 'false,true,false',
      JSON.stringify(w.deloadUnchanged));

    /* The predicate answers about a FUTURE week, so its own contract is pinned
       rather than only its effects — it is consulted from four narrow places. */
    t.eq('scheduledDeloadWeek answers for the block, not for today',
      [w.pred.last, w.pred.mid, w.pred.zero, w.predOff].join(','), 'true,false,false,false',
      JSON.stringify(w.pred));

    /* THE SWEEP IS THE CHECK, NOT ONE TAB. v474's detector was built and
       pointed at three static files; this points it at everything rendered. */
    const sweep = await pg.evaluate(() => {
      const RISE = /\b(?:harder|heavier|tougher|more|increases?|climbs?|rises?|progresses?)\s+(?:\w+\s+){0,2}every\s+(?:week|day|session|workout|time)\b/i;
      const hits = [], seen = [];
      const scan = (where, txt) => {
        if (!txt) return;
        seen.push(where);
        const m = txt.match(RISE);
        if (m) hits.push({ where, match: m[0] });
      };
      ['today', 'program', 'progress', 'fuel', 'quick', 'guide', 'ref'].forEach(tb => {
        try { go(tb); scan('tab:' + tb, document.querySelector('.view.active').textContent); } catch (e) {}
      });
      go('today');
      ['brief', 'warmup', 'workout', 'cooldown'].forEach(x => {
        try { setTodayTab(x); scan('today:' + x, document.querySelector('#v-today').textContent); } catch (e) {}
      });
      go('progress');
      ['summary', 'body', 'strength', 'awards'].forEach(x => {
        try { setProgressTab(x); scan('progress:' + x, document.querySelector('#v-progress').textContent); } catch (e) {}
      });
      go('ref');
      ['food', 'moves'].forEach(x => {
        try { setRefTab(x); scan('ref:' + x, document.querySelector('#v-ref').textContent); } catch (e) {}
      });
      ['openSettings', 'openMealPlan', 'openProfileEdit', 'openForcePrep', 'openEndurance',
       'openCombat', 'openSpecial', 'openBuilder', 'openQuickAdd', 'openTDEE', 'openRestSheet',
       'openMobility', 'openHealthCheck', 'openClearance', 'openStrengthStd', 'openCoachVoices',
       'openSkipping', 'openGrip'].forEach(fn => {
        try {
          if (typeof window[fn] === 'function') {
            window[fn]();
            const sh = document.querySelector('#sheet');
            scan('sheet:' + fn, sh && sh.textContent);
            closeSheet();
          }
        } catch (e) {}
      });
      return { hits, scanned: seen.length };
    });
    t.ok('guard: the sweep read a real spread of surfaces', sweep.scanned >= 25, String(sweep.scanned));
    t.eq('no rendered surface claims a fixed rate of progression',
      sweep.hits.length, 0, JSON.stringify(sweep.hits));

    /* Reverting a consumer to its own `wk===WEEKS_PER_CYCLE` is byte-identical
       on the default athlete, so only the source can see it. */
    const src500 = await pg.evaluate(() => {
      const raw = [...document.querySelectorAll('script:not([src])')]
        .map(s => s.textContent).sort((a, b) => b.length - a.length)[0];
      const clean = raw.replace(/\/\*[\s\S]*?\*\//g, ' ')
                       .split('\n').map(l => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
      return {
        ok: clean.length > 500000,
        decl: (clean.match(/function scheduledDeloadWeek\(/g) || []).length,
        asks: (clean.match(/scheduledDeloadWeek\(/g) || []).length,
        engineAsks: /return \(p&&scheduledDeloadWeek\(p\.week\)\)/.test(clean),
        modeDecl: (clean.match(/function lastWeekMode\(/g) || []).length,
        modeAsks: (clean.match(/lastWeekMode\(/g) || []).length
      };
    });
    t.ok('guard: the source scan read the app with its comments stripped', src500.ok, JSON.stringify(src500));
    t.eq('the calendar deload rule is declared exactly once', src500.decl, 1, JSON.stringify(src500));
    t.ok('and the engine asks it rather than restating it', src500.engineAsks, JSON.stringify(src500));
    /* MEASURED, not guessed: three consumers — deloadOn(), the week label and
       the progression note. The first version of this line demanded four and
       failed on correct code. */
    t.eq('all three consumers ask it rather than testing the week itself',
      src500.asks - src500.decl, 3, JSON.stringify(src500));
    t.eq('the last-week state is decided in exactly one place', src500.modeDecl, 1, JSON.stringify(src500));
    t.ok('and the icon, the headline and the note all read it',
      src500.modeAsks - src500.modeDecl >= 3, JSON.stringify(src500));

    t.eq('and none of it threw', perr.length, 0, perr.slice(0, 2).join(' | '));
    await ctx.close();
  }

  /* ------------------------------------------------------------------
     v504 — A BULK PACED BY THE DATE, UNDER A SENTENCE SAYING IT IS NOT

     projWhyHTML()'s gain branch has said since v318: "this date comes from the
     steady surplus your Gain goal prescribes, which is the same whichever
     timeline you pick." v318 fixed the WORDS and never looked at the NUMBER.

     The cut arm carried three bounds — wanted, byRate, byDeficit — and the
     bulk arm carried Math.min(wanted, 0.5): a flat constant unrelated to the
     athlete, in the same expression. One of a pair guarded and its twin not.

     And the same round found the twin claim on two more surfaces: the wizard's
     own timeframe label and programVsGoalHTML() both promised the timeframe
     "sets your calories, protein, steps and conditioning", which is false for
     three of seven goals. The Fuel pacing note one tab over has been gated on
     timelineDeficit() all along, with a comment saying why.
     ------------------------------------------------------------------ */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    const perr = [];
    pg.on('pageerror', e => perr.push(String(e).slice(0, 200)));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    await seedAthlete(pg);

    const w = await pg.evaluate(() => {
      const o = {};
      const strip = s => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const wkOf = txt => { const m = txt.match(/(\d+)\s*wk/i); return m ? +m[1] : null; };
      /* ONE body throughout, so every figure below is comparable: 86 kg,
         178 cm, 41, male, activity 1.45. `store` is whether the athlete has
         tapped Calculate — with no stored target there is no known surplus. */
      const set = (g, weeks, goalLb, store) => {
        STATE.profile = { ...STATE.profile, goal: g, timelineWeeks: weeks || null, age: 41,
          heightCm: 178, sex: 'male', goalWeightLb: goalLb, conditioning: 'moderate', unit: 'kg' };
        STATE.nutrition = { ...STATE.nutrition, goal: g, age: 41, heightCm: 178, sex: 'male',
          weightKg: 86, activity: 1.45 };
        delete STATE.nutrition.proteinTarget;
        STATE.measurements = [{ date: todayISO(), weight: 86 }];
        const p = kcalTargetPreview();
        STATE.nutrition.kcalTarget = store ? p.target : null;
        STATE.nutrition.tdee = store ? p.tdee : null;
        return p;
      };

      /* GUARD 1: the food really does prescribe a surplus, and that surplus
         really does support a rate. Without this every assertion below is
         about a number with nothing behind it. */
      const g0 = set('gain', 24, 205, true);
      o.tdee = g0.tdee; o.target = g0.target;
      o.surplus = g0.target - g0.tdee;
      o.supported = Math.round((g0.target - g0.tdee) * 7 / 7700 * 1000) / 1000;

      /* GUARD 2: THE OLD RULE, re-derived here, really did chart faster than
         the food. `Math.min(wanted, 0.5)` on a 7 kg gap: 12 weeks wants 0.583
         and clamps to 0.5, against a surplus that carries 0.236. A check that
         skipped this would pass just as well on a rule that was never wrong. */
      const diff = 93 - 86;
      o.oldAt12 = Math.min(diff / 12, 0.5);
      o.oldAt24 = Math.min(diff / 24, 0.5);
      o.oldMovesWithTheDate = o.oldAt12 !== o.oldAt24;
      o.oldBeatsTheFood = o.oldAt12 > o.supported;

      /* GUARD 3: the sentence the number has to keep really is on the card. */
      o.claim = strip(projectionHTML()).includes('the same whichever timeline you pick');

      /* THE FIX: the charted bulk is what the surplus carries, at every
         timeline AND with none — `wanted` does not enter at all. */
      o.gainWk = [0, 12, 24, 52].map(x => { set('gain', x, 205, true); return wkOf(strip(projectionHTML())); });
      o.gainRate = (() => {
        set('gain', 12, 205, true);
        const m = strip(projectionHTML()).match(/~([\d.]+)kg\/wk/);
        return m ? parseFloat(m[1]) : null;
      })();

      /* THE 0.5 CEILING IS LOAD-BEARING AND REACHABLE. normalizeState()
         repairs kcalTarget into 800-8000, so an imported 8000 against a 2570
         TDEE is a 5430 kcal surplus — 4.9 kg/wk uncapped. It was the bulk
         arm's only bound before this round and it stays as the sanity ceiling
         it always was. Exercised directly, because no ordinary athlete can
         reach it. */
      (() => {
        set('gain', 24, 205, true);
        STATE.nutrition.kcalTarget = 8000;
        const txt = strip(projectionHTML());
        const m = txt.match(/~([\d.]+)kg\/wk/);
        o.absurdRate = m ? parseFloat(m[1]) : null;
        o.absurdWk = wkOf(txt);
        o.absurdUncapped = Math.round((8000 - 2570) * 7 / 7700 * 100) / 100;
      })();

      /* FLOOR: with no stored target there is no known surplus, so the generic
         rate stands exactly as it did — and is still the same at every date. */
      o.gainNoStore = [0, 12, 24, 52].map(x => { set('gain', x, 205, false); return wkOf(strip(projectionHTML())); });

      /* FLOOR: THE CUT IS BYTE-IDENTICAL. Pinned as VALUES rather than against
         the app's own expression, or a mutant moves both sides together. */
      o.loseWk = [0, 12, 24, 52].map(x => { set('lose', x, 165, true); return wkOf(strip(projectionHTML())); });

      /* FLOOR: THE FLOORED CUT — the one cut whose stored target sits ABOVE
         its own TDEE, because the safety floor raised it. v355 measured that
         athlete: 45 kg, 150 cm, 70, sedentary, TDEE 1052 against a 1200 floor.
         So `kcalTarget - tdee` is POSITIVE on a fat-loss goal, which is the
         only state where the bulk pacing's `!losing` guard can fire at all.
         Without this case the guard is invisible: an ordinary cut's gap is
         negative, so `sfc > 0` is false and the guard answers for nothing.
         Measured, dropping it moves this athlete 17 wk -> 38 wk. */
      (() => {
        const P = STATE.profile, N = STATE.nutrition;
        P.sex = N.sex = 'female'; P.age = N.age = 70;
        P.heightCm = N.heightCm = 150; N.weightKg = 45;
        P.activity = N.activity = 1.2;
        P.goal = N.goal = 'lose'; P.goalWeightLb = Math.round(40 / 0.453592);
        P.timelineWeeks = null;
        STATE.measurements = [{ date: todayISO(), weight: 45 }];
        const p = kcalTargetPreview();
        N.tdee = p.tdee; N.kcalTarget = p.target;
        o.flooredCut = { floored: p.floored, gap: p.target - p.tdee,
          wk: wkOf(strip(projectionHTML())) };
      })();

      /* THE PREDICATE'S OWN CONTRACT. timelineDrivesTargets() is consulted
         from three narrow branches, and nothing reachable makes it throw — so
         rather than record a fail-open mutant as equivalent, the contract is
         pinned directly. It must UNDER-claim on a throw: a label that promises
         targets the goal does not set is the defect this round removed. */
      o.failsClosed = (() => {
        const real = weightStableGoal;
        try {
          weightStableGoal = () => { throw new Error('boom'); };
          const stubTook = (() => { try { weightStableGoal('lose'); return false; } catch (e) { return true; } })();
          return { stubTook, value: timelineDrivesTargets('lose') };
        } finally { weightStableGoal = real; }
      })();

      /* FLOOR: v309's crash-diet branch still fires, and v318's
         two-settings-disagree branch still fires. */
      set('lose', 8, 165, true);
      o.crashSaysUnsafe = strip(projectionHTML()).includes('faster than is safe');
      set('gain', 24, 165, true);
      o.disagreeNamed = strip(projectionHTML()).includes('Your two settings disagree');

      /* ---- the twin claim, on three surfaces ---- */
      const goals = ['lose', 'shred', 'core', 'leanrecomp', 'recomp', 'maintain', 'gain'];
      o.drives = goals.map(g => [g, timelineDrivesTargets(g)]);
      o.labels = goals.map(g => [g, timelineFieldNote(g)]);
      o.notes = goals.map(g => {
        set(g, 24, g === 'gain' ? 205 : 165, true);
        return [g, strip(programVsGoalHTML())];
      });
      /* FLOOR: no timeframe at all -> the note is silent, whatever the goal. */
      set('lose', 0, 165, true);
      o.noTlSilent = programVsGoalHTML() === '';
      /* FLOOR: the third member was already right and must stay so — a real
         deficit for a driving goal, nothing at all for the three others. */
      o.fuel = ['lose', 'gain', 'recomp', 'maintain'].map(g => {
        set(g, 24, g === 'gain' ? 205 : 165, true);
        return [g, timelineDeficit()];
      });
      return o;
    });

    t.eq('GUARD: the gain goal really does prescribe a surplus', w.surplus, 260, JSON.stringify({ t: w.target, d: w.tdee }));
    t.eq('GUARD: and that surplus carries 0.236 kg a week', w.supported, 0.236);
    t.ok('GUARD: the old rule really was paced by the date, not the food', w.oldMovesWithTheDate, JSON.stringify(w));
    t.ok('GUARD: and at 12 weeks it charted more than the food carries', w.oldBeatsTheFood, `${w.oldAt12} vs ${w.supported}`);
    t.eq('GUARD: it charted 0.5 kg a week against a surplus worth 0.236', w.oldAt12, 0.5);
    t.ok('GUARD: the card really claims the date comes from the surplus', w.claim);

    t.eq('a bulk is charted at the rate the surplus carries', w.gainRate, 0.2, JSON.stringify(w.gainWk));
    t.eq('and the date is the same whichever timeframe is picked', new Set(w.gainWk).size, 1, JSON.stringify(w.gainWk));
    t.eq('which is the 30 weeks that surplus really takes', w.gainWk[1], 30, JSON.stringify(w.gainWk));
    t.ok('so the number under the sentence no longer contradicts it',
      w.gainWk.every(x => x === 30), JSON.stringify(w.gainWk));

    t.ok('GUARD: an imported target really would chart 4.9 kg a week uncapped',
      w.absurdUncapped > 4.9, String(w.absurdUncapped));
    t.eq('an absurd stored surplus is still held at the sanity ceiling', w.absurdRate, 0.5, JSON.stringify(w));
    t.eq('which is the fastest bulk the chart will ever draw', w.absurdWk, 14, JSON.stringify(w));

    t.eq('FLOOR: with no stored target the generic rate stands', w.gainNoStore[0], 33, JSON.stringify(w.gainNoStore));
    t.eq('FLOOR: and it is still the same at every timeframe', new Set(w.gainNoStore).size, 1, JSON.stringify(w.gainNoStore));

    t.eq('FLOOR: the cut is untouched at every timeframe', JSON.stringify(w.loseWk), JSON.stringify([19, 20, 25, 52]));

    t.ok('GUARD: the floored cut really does store a target above its own TDEE',
      w.flooredCut.floored && w.flooredCut.gap > 0, JSON.stringify(w.flooredCut));
    t.eq('FLOOR: and it is still paced by the cut\'s own bounds, not by that gap',
      w.flooredCut.wk, 17, JSON.stringify(w.flooredCut));

    t.ok('GUARD: the thrown-predicate case really does throw', w.failsClosed.stubTook, JSON.stringify(w.failsClosed));
    t.eq('the timeframe rule under-claims when it cannot answer', w.failsClosed.value, false, JSON.stringify(w.failsClosed));
    t.ok('FLOOR: and a cut the date cannot safely reach still says so', w.crashSaysUnsafe);
    t.ok('FLOOR: and two settings pointing opposite ways are still named', w.disagreeNamed);

    /* THE TWIN CLAIM. Three of seven goals, measured — and the goal picker is
       the field directly above the timeframe on the same wizard step. */
    t.eq('the timeframe drives targets on exactly the four goals it moves',
      JSON.stringify(w.drives),
      JSON.stringify([['lose', true], ['shred', true], ['core', true], ['leanrecomp', true],
        ['recomp', false], ['maintain', false], ['gain', false]]));
    t.ok('the wizard label promises the four only where they move',
      w.labels.filter(([, v]) => /sets your calories/.test(v)).map(([g]) => g).join() === 'lose,shred,core,leanrecomp',
      JSON.stringify(w.labels));
    t.ok('and says plainly it is not used on the other three',
      w.labels.filter(([, v]) => /not used on this goal/.test(v)).map(([g]) => g).join() === 'recomp,maintain,gain',
      JSON.stringify(w.labels));
    t.ok('the Program note makes the same distinction',
      w.notes.filter(([, v]) => /it sets your calories/.test(v)).map(([g]) => g).join() === 'lose,shred,core,leanrecomp',
      JSON.stringify(w.notes.map(([g, v]) => [g, v.slice(0, 60)])));
    t.ok('and names the timeframe as unused on the other three',
      w.notes.filter(([, v]) => /is not used on this goal/.test(v)).map(([g]) => g).join() === 'recomp,maintain,gain',
      JSON.stringify(w.notes.map(([g, v]) => [g, v.slice(0, 60)])));
    t.ok('FLOOR: with no timeframe set the note says nothing at all', w.noTlSilent);
    t.eq('FLOOR: the Fuel pacing note, already right, is unchanged',
      JSON.stringify(w.fuel), JSON.stringify([['lose', 511], ['gain', null], ['recomp', null], ['maintain', null]]));

    /* THE ROUTE, not the helper: the label has to repaint when the athlete
       taps a goal, because the picker sits directly above it. Driven on a
       genuinely fresh wizard, both directions. */
    const ctx2 = await tzb.newContext();
    const pg2 = await ctx2.newPage();
    await pg2.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg2);
    const lab = await pg2.evaluate(() => {
      const q = s => document.querySelector(s);
      const tap = g => {
        const b = document.querySelector(`#ob-goal button[data-g="${g}"]`);
        if (!b) return 'NO BUTTON ' + g;
        b.click();
        return (q('#ob-tlnote') || {}).textContent || null;
      };
      return { mounted: !!q('#ob-tlnote'), before: (q('#ob-tlnote') || {}).textContent || null,
        gain: tap('gain'), back: tap('lose'), recomp: tap('recomp') };
    });
    t.ok('GUARD: the wizard really mounts the timeframe label', lab.mounted, JSON.stringify(lab));
    t.ok('tapping a goal that does not use it repaints the label',
      /not used on this goal/.test(lab.gain || ''), JSON.stringify(lab));
    t.ok('and tapping back to one that does puts the promise back',
      /sets your calories/.test(lab.back || ''), JSON.stringify(lab));
    t.ok('and it holds for every non-driving goal',
      /not used on this goal/.test(lab.recomp || ''), JSON.stringify(lab));
    await ctx2.close();

    /* THE FIRST RENDER, which the tap cases cannot see. An athlete who has
       already picked a bulk and reopens their profile reads the label BEFORE
       touching the goal picker — so hardcoding the initial text is invisible
       to every assertion above, which taps first and reads second. That is
       the reachable half: they see a claim about a timeframe their goal does
       not use, until they tap a goal they may not want to change. */
    const ctx3 = await tzb.newContext();
    const pg3 = await ctx3.newPage();
    await pg3.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg3);
    await seedAthlete(pg3);
    const first = await pg3.evaluate(() => {
      /* The editor has to be CLOSED between the two reads. openProfileEdit()
         on one that is already open repaints nothing, so the second read would
         be the first render's DOM — measured, and the same trap as any block
         that does not build the state it asserts on. */
      const read = g => {
        OB_EDIT = false; render();
        STATE.profile.goal = g; STATE.nutrition.goal = g;
        go('today'); openProfileEdit();
        const el = document.querySelector('#ob-tlnote');
        return el ? el.textContent : 'NO ELEMENT';
      };
      return { gain: read('gain'), lose: read('lose'), again: read('gain') };
    });
    t.ok('GUARD: the profile editor really mounts the label', first.gain !== 'NO ELEMENT', JSON.stringify(first));
    t.ok('reopening a profile on a bulk reads the honest label before any tap',
      /not used on this goal/.test(first.gain), JSON.stringify(first));
    t.ok('FLOOR: and reopening on a cut still reads the promise',
      /sets your calories/.test(first.lose), JSON.stringify(first));
    t.ok('and it tracks the stored goal on every reopen, not only the first',
      /not used on this goal/.test(first.again), JSON.stringify(first));
    await ctx3.close();

    /* THE RULE IS ASKED FOR, NOT MERELY DECLARED. timelineRateKgWk() reverting
       to its own inline test is byte-identical on every screen, so only the
       source can see it — the WEIGHTS_PATTERNS lesson. */
    const src = await pg.evaluate(() => {
      const scripts = [...document.querySelectorAll('script:not([src])')];
      const src = scripts.map(s => s.textContent).sort((a, b) => b.length - a.length)[0] || '';
      const noCom = src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
      return {
        readTheApp: noCom.includes('function timelineRateKgWk'),
        decl: (noCom.match(/function timelineDrivesTargets\s*\(/g) || []).length,
        asks: (noCom.match(/timelineDrivesTargets\s*\(/g) || []).length,
        inlineRuleGone: !/weightStableGoal\([^)]*\)\s*\|\|\s*\w+\.goal\s*===\s*'gain'/.test(noCom),
        bulkCapGone: !/losing\?Math\.min\(wanted,byRate,byDeficit\):Math\.min\(wanted,0\.5\)/.test(noCom),
        surplusBound: /bySurplus/.test(noCom)
      };
    });
    t.ok('GUARD: the scan read the app itself', src.readTheApp, JSON.stringify(src));
    t.eq('the timeframe rule is declared exactly once', src.decl, 1, JSON.stringify(src));
    t.ok('and all three claims ask it rather than restating it', src.asks - src.decl >= 3, JSON.stringify(src));
    t.ok('the inline copy inside timelineRateKgWk() is gone', src.inlineRuleGone, JSON.stringify(src));
    t.ok('and the bulk no longer takes its pace from the date', src.bulkCapGone, JSON.stringify(src));
    t.ok('the surplus is what bounds it instead', src.surplusBound, JSON.stringify(src));

    t.eq('and none of it threw', perr.length, 0, perr.slice(0, 2).join(' | '));
    await ctx.close();
  }

  /* ------------------------------------------------------------------
     v505 — SIX SURFACES SAID "THIS WEEK" AND MEANT THE LAST SEVEN DAYS

     weeklyRecap()'s own comment has stated the rule since it was written:
     "One definition of 'this week'." It was its own rolling 7-day loop while
     the Progress tile used a Monday-anchored week, so on a Monday the sheet
     said "5 workouts this week" and the tile said 1/5 — and the coach read the
     5 out loud. That was fixed for the recap and six more surfaces were left.

     The NUMBERS are defensible everywhere — "2 easy sessions in any 7 days" is
     a normal target, a 7-day total is a fine summary, and acwr()'s acute window
     MUST roll or it shrinks to one day every Monday. So the WORDS moved.
     ------------------------------------------------------------------ */
  {
    const ctx = await tzb.newContext();
    const pg = await ctx.newPage();
    const perr = [];
    pg.on('pageerror', e => perr.push(String(e).slice(0, 200)));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    await seedAthlete(pg);

    const w = await pg.evaluate(() => {
      const o = {};
      const strip = s => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return localISO(d); };

      /* THE DAYS THAT SEPARATE THE TWO WINDOWS. A rolling seven days reaches
         back further than the calendar week on every day but Sunday, so the
         gap is whatever sits between the week start and seven days ago. On a
         Sunday there is none — the block says so rather than asserting on two
         windows that legitimately agree. */
      const dow = (new Date().getDay() + 6) % 7;          // 0 = Monday
      const gap = []; for (let i = dow + 1; i < 7; i++) gap.push(iso(i));
      o.gapDays = gap.length;

      STATE.nutrition.days = {}; STATE.logs = {}; STATE.runs = []; STATE.quickLog = {};
      STATE.skipLog = []; STATE.ruckLog = []; STATE.gripLog = []; STATE.boxLog = [];
      gap.forEach(d => {
        STATE.nutrition.days[d] = { jackVal: 45, jackUnit: 'min', jackLvl: 'steady' };
        STATE.skipLog.push({ date: d, mins: 20 });
        STATE.ruckLog.push({ date: d, mins: 30, dist: 4 });
        STATE.gripLog.push({ date: d, mins: 10 });
        STATE.boxLog.push({ date: d, mins: 15 });
      });

      /* GUARD: the two windows really do disagree on this athlete. Without it
         every assertion below passes on two windows that happen to agree. */
      o.calendarSessions = sessionsThisWeek();
      /* v533: the conditioning bar moved to the CALENDAR side, so the gap
         days — last week's — must count for nothing on it now. */
      o.barRides = ridesThisWeek().rides;
      o.rollingRuckMin = actStats('ruck').last7;
      o.rollingSkipMin = skipStats().last7;

      /* The surfaces that MEAN the calendar week keep the phrase. */
      o.tileSaysThisWeek = /This week/.test(strip(homeSummaryHTML()));
      o.recapSpoken = (() => { weeklyRecap(); const t = _recapSpeak; closeSheet(); return t; })();

      /* The surfaces that ROLL now say so, and no longer claim the week. */
      const bar = strip(rideTargetHTML());
      o.bar = { last7: /last 7 days/i.test(bar), thisWeek: /this week/i.test(bar),
                resets: /resets Monday/.test(bar) };

      const sheet = fn => { fn(); const t = strip(document.querySelector('#sheet').innerHTML); closeSheet(); return t; };
      const rd = t => ({ last7: /Min last 7 days/.test(t), thisWeek: /this week/i.test(t) });
      o.sheets = { ruck: rd(sheet(openRuck)), grip: rd(sheet(openGrip)),
                   box: rd(sheet(openBox)), skip: rd(sheet(openSkipping)) };

      /* acwr()'s acute window rolls by design — one day on a Monday otherwise
         — so its banner names the window it uses. Exercised directly, because
         a real spike needs four weeks of logged sets behind it. */
      o.spike = (() => {
        const src = String(deloadBanner) + String(briefSegments);
        return { claimsWeek: /logged sets this week/.test(src),
                 namesSeven: /logged sets over the last 7 days/.test(src) };
      })();

      return o;
    });

    if (w.gapDays === 0) {
      t.ok('SUNDAY: the two windows coincide today, so the disagreement cannot be built', true);
    } else {
      t.eq('GUARD: the calendar week sees none of it', w.calendarSessions, 0, JSON.stringify(w));
      /* Every gap day, not "at least two": on a SATURDAY the gap is ONE day, so
         a flat >= 2 failed on correct code one weekday in seven. The calendar
         is part of the state a block has to build. */
      t.eq('GUARD: and the rolling window sees all of it', w.rollingRuckMin, w.gapDays * 30, JSON.stringify(w));
      /* v533: the conditioning bar is a WEEKLY target, so last week's
         sessions no longer count toward this week's two. */
      t.eq('the conditioning bar counts none of last week', w.barRides, 0, JSON.stringify(w));
      t.ok('GUARD: so the two windows genuinely disagree on this athlete',
        w.rollingRuckMin > 0 && w.rollingSkipMin > 0, JSON.stringify(w));
    }

    t.ok('the Progress tile keeps the phrase, because it means the calendar week', w.tileSaysThisWeek);
    t.ok('and the spoken recap keeps it too', /this week/.test(w.recapSpoken), w.recapSpoken.slice(0, 80));

    /* v533 moved the bar to the calendar week, so it says "this week" again
       — and now that is true — and says when it resets. */
    t.ok('the conditioning bar names the calendar week it now counts', w.bar.thisWeek, JSON.stringify(w.bar));
    t.ok('and no longer claims a rolling window', !w.bar.last7, JSON.stringify(w.bar));
    t.ok('and says when it resets', w.bar.resets, JSON.stringify(w.bar));

    ['ruck', 'grip', 'box', 'skip'].forEach(k => {
      t.ok(`the ${k} sheet names the window it uses`, w.sheets[k].last7, JSON.stringify(w.sheets[k]));
      t.ok(`and the ${k} sheet no longer claims the calendar week`, !w.sheets[k].thisWeek, JSON.stringify(w.sheets[k]));
    });

    t.ok('the load-spike copy names the seven days it measures', w.spike.namesSeven, JSON.stringify(w.spike));
    t.ok('and does not call a rolling window this week', !w.spike.claimsWeek, JSON.stringify(w.spike));

    /* THE RULE IS THE CLASS, not these six. A rolling reader that renders the
       phrase again fails here rather than on a phone — and a PROGRAM week is
       not in the class, so the scan is anchored on the rolling readers' own
       render sites rather than on the phrase alone. */
    const src = await pg.evaluate(() => {
      const scripts = [...document.querySelectorAll('script:not([src])')];
      const s = scripts.map(x => x.textContent).sort((a, b) => b.length - a.length)[0] || '';
      const noCom = s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
      const body = name => {
        const i = noCom.indexOf('function ' + name + '(');
        if (i < 0) return '';
        let d = 0, started = false;
        for (let j = i; j < noCom.length; j++) {
          if (noCom[j] === '{') { d++; started = true; }
          else if (noCom[j] === '}') { d--; if (started && d === 0) return noCom.slice(i, j + 1); }
        }
        return noCom.slice(i);
      };
      return {
        readTheApp: noCom.includes('function weekStartD'),
        rollingSayWeek: ['actStats', 'skipStats']
          .filter(n => /this week/i.test(body(n))),
        barUsesWeekStart: /weekStartD\(/.test(body('ridesWeekDays'))
          && /ridesWeekDays\(\)/.test(body('ridesThisWeek')),
        calendarUsesWeekStart: /function sessionsThisWeek\(\)\{const s=weekStartD/.test(noCom),
        recapAsksIt: /function weeklyRecap[\s\S]{0,400}sessionsThisWeek\(\)/.test(noCom),
        minThisWeekGone: !/Min this week/.test(noCom)
      };
    });
    t.ok('GUARD: the scan read the app itself', src.readTheApp, JSON.stringify(src));
    t.eq('no rolling reader renders the phrase any more', JSON.stringify(src.rollingSayWeek), '[]', JSON.stringify(src));
    t.ok('the calendar week is still anchored on the week start', src.calendarUsesWeekStart, JSON.stringify(src));
    t.ok('and the conditioning bar asks the same week start rather than its own loop',
      src.barUsesWeekStart, JSON.stringify(src));
    t.ok('and the recap still asks for it rather than rolling its own',
      src.recapAsksIt, JSON.stringify(src));
    t.ok('no sheet label survives', src.minThisWeekGone, JSON.stringify(src));

    t.eq('and none of it threw', perr.length, 0, perr.slice(0, 2).join(' | '));
    await ctx.close();
  }

  /* v506 — THE ONE SURFACE v500's RENDERED SWEEP COULD NOT REACH.

     v474 banned a claim that the work rises on a fixed cadence and built the
     detector below, because the last week of every block is a scheduled deload
     — measured there at 33-41% lower in all nine blocks. v474 swept three
     STATIC files (the manifest, the <meta> description, package.json); v500
     pointed the same detector at 31 RENDERED surfaces and fixed the Program
     subtitle.

     Neither could reach the assessment-results sheet. It is built inside
     commitAssessment() and painted only after a completed baseline battery or
     a re-test, so no tab-and-sheet sweep ever opens it — and it read:

       "Targets start sub-maximal for perfect form, then climb ... week."

     A sweep is only as wide as the surface it enumerates, for the fifth round
     running. So this check is a SOURCE scan rather than a rendered one: the
     source reaches every surface, including the ones that paint only inside a
     flow, and the next unreachable surface fails HERE rather than on a phone.

     Measured with the detector over the comment-stripped app: 1 hit before the
     fix, 0 after. The stripping is not optional — v474's and v500's own notes
     quote the banned claim, and a comment that quotes code breaks the scan for
     that code (the sixth time this file has recorded that trap). */
  {
    const src506 = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    /* The same stripper idiom the two source scans above use: the (^|[^:])
       lookbehind is what stops a `//` inside an https:// URL eating its line. */
    const noCom506 = src506.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
    const RISE506 = /\b(?:harder|heavier|tougher|more|increases?|climbs?|rises?|progresses?)\s+(?:\w+\s+){0,2}every\s+(?:week|day|session|workout|time)\b/gi;
    const hits506 = noCom506.match(RISE506) || [];

    /* GUARDS. Without these the ban is a statement about a regex rather than
       about the app: a detector that matches nothing reports a clean app, and
       a stripper that deleted everything reports one too. */
    /* A literal matching itself proves nothing — v344's self-comparing guard —
       so both clauses ask the DETECTOR about a sentence it did not come from. */
    t.ok('GUARD: the detector catches the claim it was written for',
      new RegExp(RISE506.source, 'i').test('then climb every week')
      && new RegExp(RISE506.source, 'i').test('the load climbs every week'));
    t.ok('GUARD: and stays quiet on the wording that replaced it',
      !new RegExp(RISE506.source, 'i').test(
        'Targets start sub-maximal for perfect form and climb through the block, then the last week steps back off the peak.'));
    t.ok('GUARD: the stripper really removed the comments',
      noCom506.length < src506.length * 0.85 && noCom506.length > 400000,
      JSON.stringify({ kept: noCom506.length, of: src506.length }));
    t.ok('GUARD: and it really read the app', /function prescribe\(/.test(noCom506));

    /* AND THE FOUR COPIES OF THE DETECTOR MUST AGREE. This is the fourth
       hand-written copy of v474's regex, and two of the others live INSIDE a
       page evaluate() where a shared import is not visible — so hoisting it
       would mean serialising the pattern into every evaluate, which trades one
       drift risk for a less readable check. The copies stay; what closes the
       drift is an assertion that they are identical, because a detector whose
       whole purpose is catching drift is the worst thing in this suite to let
       drift. Measured: four copies, one pattern. */
    const copies506 = [...new Set(
      fs.readdirSync(path.join(ROOT, 'tests'))
        .filter(f => f.endsWith('.mjs'))
        .flatMap(f => (fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8')
          .match(/\/\\b\(\?:harder\|[^\n]*?\/[gi]*/g) || [])
          .map(x => x.replace(/\/[gi]*$/, '')))
    )];
    t.ok('GUARD: the copies of the detector were found at all', copies506.length >= 1,
      JSON.stringify(copies506.length));
    t.eq('every copy of the rise detector in the suite is the same pattern',
      copies506.length, 1, JSON.stringify(copies506));

    /* THE CHECK. */
    t.eq('no athlete-facing string claims the work rises every week',
      hits506.length, 0, hits506.slice(0, 3).join(' | '));

    const ctx506 = await tzb.newContext();
    const pg506 = await ctx506.newPage();
    const perr506 = [];
    pg506.on('pageerror', e => perr506.push(String(e).slice(0, 200)));
    await pg506.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg506);
    await seedAthlete(pg506);

    const r506 = await pg506.evaluate(() => {
      const o = {};

      /* GUARD: THE DEFECT IS REAL — the last week genuinely is lighter, in
         every block and in BOTH deload states. v500 measured it; without it
         the ban above is banning a true sentence. Whole weeks, because total
         volume is not comparable across session types. */
      const wk = (c, n, off) => {
        const prev = STATE.settings.autoDeload;
        if (off) STATE.settings.autoDeload = false; else delete STATE.settings.autoDeload;
        let sets = 0, units = 0;
        for (let d = 0; d < SESSIONS_PER_WEEK; d++) {
          const s = buildSession(c * SESSIONS_PER_CYCLE + (n - 1) * SESSIONS_PER_WEEK + d);
          [...s.main, s.finisher].forEach(m => { if (m) { sets += m.sets; units += m.sets * m.target; } });
        }
        if (prev === undefined) delete STATE.settings.autoDeload; else STATE.settings.autoDeload = prev;
        return { sets, units };
      };
      const P = WEEKS_PER_CYCLE - 1, L = WEEKS_PER_CYCLE;
      const easesOn = [], losesOff = [];
      for (let c = 0; c < TOTAL_CYCLES; c++) {
        easesOn.push(wk(c, L, false).units < wk(c, P, false).units * 0.85);
        losesOff.push(wk(c, L, true).sets < wk(c, P, true).sets);
      }
      o.blocks = TOTAL_CYCLES;          // carried out: a page const is not visible in Node
      o.blocksSwept = easesOn.length;
      o.lastWeekEasesEveryBlock = easesOn.every(Boolean);
      o.lastWeekLosesThePeakEveryBlock = losesOff.every(Boolean);

      /* FLOOR: the sheet the claim lives on still renders, and still tells the
         athlete the targets climb. A "fix" that simply deleted the sentence
         satisfies every assertion above and tells them nothing. */
      const maxes = { plank: 90, push: 20, side: 60, squat: 30, hollow: 45,
                      pull: 12, lower: 15, dyn: 40, power: 20, stamina: 18 };
      const results = {}; TESTS.forEach(x => { results[x.id] = maxes[x.id] || 10; });
      const rec = { date: todayISO(), level: 'Intermediate', score: 60,
                    testCount: TESTS.length, maxes: Object.assign({}, maxes),
                    results, subs: {}, protocol: TEST_PROTOCOL };
      try { assessState = { idx: 0, results, reassess: 0 }; } catch (e) {}
      commitAssessment({ score: 60, level: 'Intermediate', maxes, results }, rec);
      const sheet = document.querySelector('#sheet').innerText;
      o.sheetRendered = sheet.length > 300;
      o.sheetSaysClimb = /climb through the block/i.test(sheet);
      o.sheetSaysStepBack = /steps back off the peak/i.test(sheet);
      o.sheetNamesCadence = /re-test after each/i.test(sheet);
      closeSheet();

      /* FLOOR: v500's own fix on the Program tab is untouched. */
      go('program');
      const prog = document.querySelector('.view.active').innerText;
      o.progStepsBack = /steps back off the peak/i.test(prog);
      return o;
    });

    t.eq('GUARD: the last week eases in every block', r506.lastWeekEasesEveryBlock, true,
      JSON.stringify(r506));
    t.eq('GUARD: and loses the peak set in every block even with deloads off',
      r506.lastWeekLosesThePeakEveryBlock, true, JSON.stringify(r506));
    t.eq('GUARD: the sweep really covered every block', r506.blocksSwept, r506.blocks,
      JSON.stringify(r506));
    t.ok('GUARD: and there is more than one block to cover', r506.blocks > 1,
      JSON.stringify(r506));

    t.ok('FLOOR: the results sheet still renders', r506.sheetRendered, JSON.stringify(r506));
    t.ok('FLOOR: and still tells the athlete the targets climb', r506.sheetSaysClimb,
      JSON.stringify(r506));
    t.ok('and names the step back off the peak instead of a weekly rise',
      r506.sheetSaysStepBack, JSON.stringify(r506));
    t.ok('FLOOR: and still names the re-test cadence', r506.sheetNamesCadence,
      JSON.stringify(r506));
    t.ok('FLOOR: the Program tab keeps v500\'s own wording', r506.progStepsBack,
      JSON.stringify(r506));
    t.eq('and none of it threw', perr506.length, 0, perr506.slice(0, 2).join(' | '));
    await ctx506.close();
  }

  // ---- a date built from a bare string is UTC, and the app lives in local ---
  /* v512. Two readers turned a LOCAL date into a UTC one and back:
       prepMidISO() took the midpoint of two local midnights and read it back
       through toISOString(), which answers in UTC — so east of Greenwich the
       midpoint came back a DAY EARLY, and prepCheckpoint() opened the mid
       window a day before the plan's own halfway point;
       goalETAHTML() built its ETA from new Date('YYYY-MM-DD') — UTC midnight,
       which west of Greenwich is the evening BEFORE — then added weeks with
       the LOCAL getDate(), so an ETA landing on the 1st printed the previous
       month.
     Neither is visible in UTC, which is where the default context runs. Each is
     driven in the zone it breaks in, with the OLD rule re-derived beside it as
     a guard that the trap is real on this machine — otherwise "the midpoint is
     the 26th" passes on a rule that was never wrong. Values are PINNED, never
     read back out of the app's own expression. */
  {
    const ctx = await tzb.newContext({ timezoneId: 'Asia/Tokyo' });
    const pg = await ctx.newPage();
    // 2026-08-25 03:00 in Tokyo — the day BEFORE the true midpoint
    await pg.clock.setFixedTime(new Date('2026-08-24T18:00:00Z'));
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    const r = await pg.evaluate(() => {
      STATE.prep = { date: '2026-09-20', planFrom: '2026-08-01' };
      normalizeState();
      const a = new Date('2026-08-01T00:00:00').getTime(), b = new Date('2026-09-20T00:00:00').getTime();
      const oldRule = new Date(a + (b - a) / 2).toISOString().slice(0, 10);
      return { today: todayISO(), mid: prepMidISO(), cp: prepCheckpoint(), oldRule };
    });
    t.eq('guard: today really is the day before the midpoint, in Tokyo', r.today, '2026-08-25', r);
    t.eq('guard: the UTC rule really answers a day early east of Greenwich', r.oldRule, '2026-08-25', r);
    t.eq('the midpoint of Aug 1 and Sep 20 is Aug 26 in Tokyo', r.mid, '2026-08-26', r);
    t.eq('and the day before it is still the initial window', r.cp, 'initial', r);
    await ctx.close();
  }
  {
    // FLOOR: west of Greenwich the two rules agree, and the answer must not move.
    const ctx = await tzb.newContext({ timezoneId: 'America/Denver' });
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    const r = await pg.evaluate(() => {
      STATE.prep = { date: '2026-09-20', planFrom: '2026-08-01' };
      normalizeState();
      return { mid: prepMidISO() };
    });
    t.eq('FLOOR: the same block still lands on Aug 26 in Denver', r.mid, '2026-08-26', r);
    await ctx.close();
  }
  {
    const ctx = await tzb.newContext({ timezoneId: 'America/Denver' });
    const pg = await ctx.newPage();
    await pg.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg);
    const r = await pg.evaluate(() => {
      /* 0.5 cm/wk over a fortnight, 0.5 cm to go: one week, landing on Sep 1.
         Dates in the PAST, because dedupeMeasurements() clamps a date ahead of
         today back to today — the first version seeded a future row and the
         check failed on correct code. */
      STATE.profile.unit = 'cm'; STATE.profile.startWaist = 92; STATE.profile.goalWaist = 88.5;
      STATE.measurements = [
        { date: '2026-08-11', waist: 90 },
        { date: '2026-08-25', waist: 89 },
      ];
      normalizeState();
      const html = waistGoalHTML();
      const m = /around <b>([^<]+)<\/b>/.exec(html);
      const oldEta = new Date('2026-08-25'); oldEta.setDate(oldEta.getDate() + 7);
      const last = STATE.measurements[STATE.measurements.length - 1];
      return { eta: m ? m[1] : null, weeks: (/~(\d+) wk/.exec(html) || [])[1], oldDate: oldEta.getDate(),
        lastDate: last && last.date, html: html.slice(0, 300) };
    });
    t.eq('guard: the seeded date survived the repair unclamped', r.lastDate, '2026-08-25', r);
    t.eq('guard: the ETA really is one week out', r.weeks, '1', r);
    t.eq('guard: the UTC rule really lands a day early west of Greenwich', r.oldDate, 31, r);
    t.eq('a waist ETA that lands on Sep 1 says September, not August', r.eta, 'Sep 2026', r);
    await ctx.close();
  }

  /* ---- v521: BMQ prep -----------------------------------------------------
     The prep block was aimed at one day, the FORCE Evaluation. An athlete who
     has passed FORCE and is preparing for Basic Military Qualification needs
     the same progression aimed at a different day. The date stays one field;
     `prep.event` says what the day IS, and every sentence that named "your
     evaluation" now asks it. Its own page: the suite's first browser is closed
     by now, and each block builds the state it asserts on. */
  {
    const ctx521 = await tzb.newContext();
    const pg521 = await ctx521.newPage();
    const perr521 = [];
    pg521.on('pageerror', e => perr521.push(String(e).slice(0, 200)));
    await pg521.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg521);
    await seedAthlete(pg521);
    const r = await pg521.evaluate(() => {
      const o = {};
      const sheetTxt = () => ((document.querySelector('#sheet') || {}).textContent || '').replace(/\s+/g, ' ');
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return localISO(x); };
      STATE.prep = {}; STATE.profile.limitations = []; STATE.profile.tightSpace = false;
      STATE.profile.gear = ['bar', 'sandbag', 'ruck', 'bench'];
      o.reg = typeof PREP_EVENTS === 'object' && PREP_EVENT_KEYS.join(',');
      o.absentIsForce = prepEvent();
      // no date yet
      openBmqPrep();
      o.noDateNote = !!document.querySelector('#sheet [data-bmqdate="none"]');
      o.weekRows = document.querySelectorAll('#sheet [data-bmqday]').length;
      o.tile = altSessionHTML().includes('onclick="openBmqPrep()"');
      // set it through the real sheet
      openForceDate('bmq');
      o.dateLabel = ((document.querySelector('label[for="fq-date"]') || {}).textContent || '');
      o.noReplaceWarn = !document.querySelector('[data-replaces]');
      document.querySelector('#fq-date').value = iso(110);
      saveForceDate('bmq');
      o.event = STATE.prep.event; o.date = STATE.prep.date; o.planFrom = STATE.prep.planFrom; o.today = todayISO();
      o.reopenedBmq = /BMQ prep/.test(sheetTxt());
      o.setNote = (document.querySelector('#sheet [data-bmqdate="set"]') || {}).textContent || '';
      o.paced = !enduranceWeek().noDate;
      const seg = briefSegments().find(s => /BMQ/.test(s.title || ''));
      o.briefTitle = seg && seg.title; o.briefSay = seg && seg.say;
      o.briefNoEval = !briefSegments().some(s => /your evaluation/.test(s.say || ''));
      openForcePrep();
      o.forceOther = !!document.querySelector('#sheet [data-otherblock]');
      o.forceNoCountdown = !/weeks? to go/.test(sheetTxt());
      // taper: two weeks out
      STATE.prep.date = iso(10);
      o.taperPhase = prepPhase();
      o.banner = deloadBanner();
      // items
      o.a = bmqItems('strA'); o.b = bmqItems('strB');
      o.bHasBag = o.b.some(i => i.exId === 'sbaglift') && o.b.some(i => i.exId === 'sbagshuttle');
      STATE.profile.gear = [];
      o.bNoBag = bmqItems('strB').map(i => i.exId);
      o.aNoBar = bmqItems('strA').map(i => i.exId);
      o.allOwned = [...o.bNoBag, ...o.aNoBar].every(k => hasGearFor(k));
      STATE.profile.limitations = ['shoulder', 'wrist'];
      const flagged = [...bmqItems('strA'), ...bmqItems('strB')].map(i => i.exId);
      o.flaggedRisky = flagged.filter(k => jointRisky(k, ['shoulder', 'wrist']));
      o.flaggedCount = flagged.length;
      STATE.profile.limitations = []; STATE.profile.gear = ['bar', 'sandbag', 'ruck', 'bench'];
      o.unique = [o.a, o.b].every(l => new Set(l.map(i => i.exId)).size === l.length);
      o.realNumbers = [...o.a, ...o.b].every(i => i.target > 0 && i.sets > 0 && i.rest > 0);
      // a session is a bonus: it opens free and moves nothing
      const ptr = STATE.progressPtr;
      startBmqSession('strA');
      o.playerFree = !!(PLAYER && PLAYER.free); o.playerItems = PLAYER ? PLAYER.items.length : 0;
      try { playerTeardown(); } catch (e) {}
      o.ptrSame = STATE.progressPtr === ptr;
      // switching to FORCE is a new block, and the sheet said so first
      STATE.prep.date = iso(110); STATE.prep.planFrom = iso(-40);
      openForceDate('force');
      o.replaceWarn = !!document.querySelector('[data-replaces]');
      o.forceFieldBlank = document.querySelector('#fq-date').value === '';
      document.querySelector('#fq-date').value = iso(60);
      saveForceDate('force');
      o.forceEventGone = STATE.prep.event === undefined;
      o.forceNewBlock = STATE.prep.planFrom === todayISO();
      o.forceEnd = enduranceHTML();
      // repair
      STATE.prep.event = 'zzz'; normalizeState(); o.junkDropped = STATE.prep.event === undefined;
      STATE.prep.event = 'constructor'; normalizeState(); o.inheritedDropped = STATE.prep.event === undefined;
      STATE.prep.event = 'bmq'; normalizeState(); o.bmqKept = STATE.prep.event;
      // clear from BMQ returns to BMQ and drops the event
      clearForceDate();
      o.clearGone = STATE.prep.event === undefined && STATE.prep.date === undefined;
      o.clearHome = /BMQ prep/.test(sheetTxt());
      // floor: FORCE with no date still says test date
      o.forceNoDate = enduranceHTML();
      try { closeSheet(); } catch (e) {}
      STATE.prep = {}; save();
      return o;
    });
    t.eq('guard: the registry names both days', r.reg, 'force,bmq', r);
    t.eq('an existing prep block with no event reads as FORCE', r.absentIsForce, 'force', r);
    t.ok('BMQ prep with no date asks for one', r.noDateNote, r);
    t.eq('the week lists five sessions', r.weekRows, 5, r);
    t.ok('Today offers a BMQ prep tile', r.tile, r);
    t.ok('the date sheet calls it the BMQ start date', /BMQ start date/.test(r.dateLabel), r);
    t.ok('setting the first date warns about nothing', r.noReplaceWarn, r);
    t.eq('saving stores the event', r.event, 'bmq', r);
    t.ok('and starts the block today', r.planFrom === r.today, r);
    t.ok('and lands back on BMQ prep, not FORCE', r.reopenedBmq, r);
    t.ok('the countdown names BMQ in weeks', /\d+ weeks to BMQ/.test(r.setNote), r);
    t.ok('the running and the ruck are paced to it', r.paced, r);
    t.eq('the spoken brief titles it the BMQ start date', r.briefTitle, 'Your BMQ start date', r);
    t.ok('and counts down to BMQ', /from BMQ/.test(r.briefSay || ''), r);
    t.ok('and never says "your evaluation"', r.briefNoEval, r);
    t.ok('FORCE prep says the block is aimed at BMQ', r.forceOther, r);
    t.ok('and does not count down to a FORCE test that is not set', r.forceNoCountdown, r);
    t.eq('guard: ten days out is the taper', r.taperPhase, 'taper', r);
    t.ok('the taper banner says BMQ is close', /BMQ is close/.test(r.banner || ''), r);
    t.ok('with a sandbag, Strength B lifts and carries it', r.bHasBag, r);
    t.ok('with no sandbag, Strength B hands out no sandbag work', !r.bNoBag.some(k => /^sbag/.test(k)), r);
    t.eq('and still fills all five slots', r.bNoBag.length, 5, r);
    t.eq('without the bag, no movement is handed out twice', new Set(r.bNoBag).size, r.bNoBag.length, r);
    t.ok('the crawl fills one slot and the plank the next', r.bNoBag.includes('bearcrawl') && r.bNoBag.includes('plank'), r);
    t.ok('with no bar, Strength A rows on a towel', r.aNoBar.includes('towelrow') && !r.aNoBar.includes('invertedrow'), r);
    t.ok('every movement handed out is one the athlete has kit for', r.allOwned, r);
    t.ok('guard: the flagged sessions still have movements', r.flaggedCount >= 8, r);
    t.eq('no movement loads a joint the athlete flagged', r.flaggedRisky, [], r);
    t.ok('no session repeats a movement', r.unique, r);
    t.ok('every item is sized with real numbers', r.realNumbers, r);
    t.ok('a BMQ session opens as a bonus session', r.playerFree && r.playerItems >= 5, r);
    t.ok('and does not move the program', r.ptrSame, r);
    t.ok('setting a FORCE date over a BMQ one warns first', r.replaceWarn, r);
    t.ok('and does not pre-fill the BMQ date as the test date', r.forceFieldBlank, r);
    t.ok('saving it switches the block back to FORCE', r.forceEventGone, r);
    t.ok('as a new block, counted from today', r.forceNewBlock, r);
    t.ok('FLOOR: the FORCE plan is still a plan', !/Set your/.test(r.forceEnd), r);
    t.ok('a junk event is dropped at boot', r.junkDropped, r);
    t.ok('an inherited key is not an event', r.inheritedDropped, r);
    t.eq('FLOOR: a real event survives the boot', r.bmqKept, 'bmq', r);
    t.ok('clearing the date drops the event with it', r.clearGone, r);
    t.ok('and returns to the BMQ screen', r.clearHome, r);
    t.ok('FLOOR: with no block, the plan still asks for a test date', /Set your test date/.test(r.forceNoDate), r);
    t.eq('the BMQ block throws no page errors', perr521, []);
    await ctx521.close();
  }

  /* v523 — WHICH BMQ SESSION IS TODAY. The week is a sequence, not a menu:
     two equal Strength A / Strength B buttons read as a choice, and nothing
     remembered what was done. The screen now names one session for today,
     ticks it off, and moves to the next. */
  {
    const ctx523 = await tzb.newContext();
    const pg523 = await ctx523.newPage();
    const perr523 = [];
    pg523.on('pageerror', e => perr523.push(String(e).slice(0, 200)));
    await pg523.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await waitForBoot(pg523);
    await seedAthlete(pg523);
    const r = await pg523.evaluate(() => {
      const o = {};
      const card = () => document.querySelector('#sheet [data-bmqtoday]');
      const cardTxt = () => ((card() || {}).textContent || '').replace(/\s+/g, ' ');
      const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return localISO(x); };
      STATE.prep = { event: 'bmq', date: iso(100), planFrom: todayISO() };
      STATE.profile.limitations = []; STATE.profile.tightSpace = false;
      STATE.profile.gear = ['bar', 'sandbag', 'ruck', 'bench'];
      o.keys = BMQ_KEYS.join(',');
      const ptr0 = STATE.progressPtr;

      // 1. nothing done: session 1, Strength A, one Start button
      openBmqPrep();
      o.freshState = card() && card().getAttribute('data-bmqtoday');
      o.freshTxt = cardTxt();
      const startBtn = card() && [...card().querySelectorAll('button')].find(b => /Start/.test(b.textContent));
      o.freshStartsA = !!startBtn && /startBmqSession\('strA'\)/.test(startBtn.getAttribute('onclick') || '');
      o.currentRow = (document.querySelector('#sheet [data-bmqday][aria-current="step"]') || {}).getAttribute
        ? document.querySelector('#sheet [data-bmqday][aria-current="step"]').getAttribute('data-bmqday') : null;
      o.weekCopy = /not a choice/.test((document.querySelector('#sheet') || {}).textContent || '');

      // 2. a zero-work session does not count
      startBtn.click();
      o.playerKey = PLAYER && PLAYER.bmqKey;
      PLAYER.setsDone = 0; plEnterDone();
      o.zeroLogged = bmqLog().length;
      playerTeardown();

      // 3. a real finish ticks session 1 and leaves the main program alone
      openBmqPrep();
      /* Guard before the dereference: if the zero-work session was wrongly
         ticked, the card is in its done state and has no Start button. */
      const start2 = card() && [...card().querySelectorAll('button')].find(x => /Start/.test(x.textContent));
      o.startAgain = !!start2;
      if (!start2) { closeSheet(); return o; }
      start2.click();
      PLAYER.setsDone = 4; plEnterDone();
      playerTeardown();
      o.afterA = JSON.stringify(bmqLog());
      o.ptrUnmoved = STATE.progressPtr === ptr0;
      openBmqPrep();
      o.doneState = card() && card().getAttribute('data-bmqtoday');
      o.doneTxt = cardTxt();

      // 4. undo goes back to session 1
      bmqUndoToday();
      o.undoState = card() && card().getAttribute('data-bmqtoday');
      o.undoLog = bmqLog().length;

      // 5. A yesterday: today is the ruck, a non-strength session with no Start
      STATE.prep.bmqDone = [{ date: iso(-1), k: 'strA' }];
      openBmqPrep();
      o.ruckTxt = cardTxt();
      o.ruckHasStart = /startBmqSession/.test(card().innerHTML);
      o.ruckShowsPlan = /openEndurance\(\)/.test(card().innerHTML);
      o.tickA = /✅/.test(document.querySelector('#sheet [data-bmqday="strA"]').textContent);
      [...card().querySelectorAll('button')].find(b => /Done/.test(b.textContent)).click();
      o.afterRuck = bmqLog().map(x => x.k).join(',');
      o.tickRuck = /✅/.test(document.querySelector('#sheet [data-bmqday="ruck"]').textContent);
      // a second mark the same day replaces, it does not add
      bmqMarkDone('run', true);
      o.oneADay = bmqLog().filter(x => x.date === todayISO()).length;
      o.replacedWith = bmqLog().slice(-1)[0].k;

      // 6. after session 5 the week starts again
      STATE.prep.bmqDone = [{ date: iso(-1), k: 'long' }];
      o.wrapNext = bmqToday().next; o.wrapTicks = bmqToday().doneUpTo;
      STATE.prep.bmqDone = [{ date: todayISO(), k: 'long' }];
      openBmqPrep();
      o.wrapTodayTxt = cardTxt();
      // 7. Strength B is session 4
      STATE.prep.bmqDone = [{ date: iso(-1), k: 'run' }];
      openBmqPrep();
      o.bStart = /startBmqSession\('strB'\)/.test(card().innerHTML);

      // 8. only a BMQ session carries the key
      openPlayer({ items: bmqItems('strA'), free: true, title: 'x' });
      o.plainFreeKey = PLAYER.bmqKey; playerTeardown();
      openPlayer({ items: bmqItems('strA'), free: true, title: 'x', bmqKey: 'constructor' });
      o.junkKey = PLAYER.bmqKey; playerTeardown();

      // 9. boot repair
      STATE.prep.bmqDone = [{ date: iso(-2), k: 'strA' }, { date: 'abc', k: 'ruck' }, { date: iso(-1), k: 'constructor' },
        null, 'x', { date: iso(-1), k: 'run', extra: 1 }];
      normalizeState();
      o.repaired = JSON.stringify(STATE.prep.bmqDone);
      STATE.prep.bmqDone = [{ date: 'nope', k: 'strA' }];
      normalizeState();
      o.allJunkGone = !('bmqDone' in STATE.prep);
      STATE.prep.bmqDone = 'junk'; normalizeState();
      o.stringGone = !('bmqDone' in STATE.prep);
      STATE.prep.bmqDone = Array.from({ length: 80 }, (_, i) => ({ date: iso(-80 + i), k: 'strA' }));
      normalizeState();
      o.capped = STATE.prep.bmqDone.length; o.keptNewest = STATE.prep.bmqDone.slice(-1)[0].date === iso(-1);
      delete STATE.prep.bmqDone; normalizeState();
      o.absentStays = !('bmqDone' in STATE.prep);
      closeSheet();
      return o;
    });
    t.eq('the week has five sessions in order', r.keys, 'strA,ruck,run,strB,long', r);
    t.eq('with nothing done, the card offers a session', r.freshState, 'next', r);
    t.ok('and it is session 1, Strength A', /Session 1 of 5/.test(r.freshTxt) && /Strength A/.test(r.freshTxt), r);
    t.ok('with one Start button for Strength A', r.freshStartsA, r);
    t.eq('the week list marks it as the current one', r.currentRow, 'strA', r);
    t.ok('the screen says A and B are not a choice', r.weekCopy, r);
    t.eq('the Start button carries the session key into the player', r.playerKey, 'strA', r);
    t.eq('a session with no sets done is not ticked off', r.zeroLogged, 0, r);
    t.ok('so session 1 is still offered with its Start button', r.startAgain, r);
    t.ok('a finished Strength A ticks session 1 for today', r.afterA === JSON.stringify([{ date: r.afterA && JSON.parse(r.afterA)[0] && JSON.parse(r.afterA)[0].date, k: 'strA' }]) && JSON.parse(r.afterA).length === 1, r);
    t.ok('FLOOR: the main program pointer does not move', r.ptrUnmoved, r);
    t.eq('the card then says today is done', r.doneState, 'done', r);
    t.ok('and names session 2 for the next training day', /Session 2 — Ruck/.test(r.doneTxt), r);
    t.eq('undo puts session 1 back', r.undoState, 'next', r);
    t.eq('and removes the tick', r.undoLog, 0, r);
    t.ok('after A yesterday, today is session 2, the ruck', /Session 2 of 5/.test(r.ruckTxt) && /Ruck/.test(r.ruckTxt), r);
    t.ok('a ruck day has no strength Start button', !r.ruckHasStart, r);
    t.ok('it points at this week’s plan instead', r.ruckShowsPlan, r);
    t.ok('the week list ticks session 1', r.tickA, r);
    t.eq('the Done button logs the ruck', r.afterRuck, 'strA,ruck', r);
    t.ok('and the list ticks it', r.tickRuck, r);
    t.eq('one session a day: a second mark replaces the first', r.oneADay, 1, r);
    t.eq('with the later one', r.replacedWith, 'run', r);
    t.eq('after session 5 the next is session 1 again', r.wrapNext, 'strA', r);
    t.eq('and a new week shows no ticks', r.wrapTicks, -1, r);
    t.ok('finishing session 5 today says a new week starts next', /new week/.test(r.wrapTodayTxt), r);
    t.ok('Strength B is session 4', r.bStart, r);
    t.eq('FLOOR: an ordinary bonus session carries no BMQ key', r.plainFreeKey, null, r);
    t.eq('an inherited key is not a session', r.junkKey, null, r);
    let rep523 = []; try { rep523 = JSON.parse(r.repaired); } catch (e) {}
    t.eq('the boot repair keeps only real rows, in order', rep523.map(x => x.k).join(','), 'strA,run', r);
    t.ok('and strips fields it does not know', rep523.every(x => Object.keys(x).sort().join() === 'date,k'), r);
    t.ok('a history with nothing usable is removed', r.allJunkGone && r.stringGone, r);
    t.eq('the history is capped', r.capped, 60, r);
    t.ok('keeping the newest rows', r.keptNewest, r);
    t.ok('FLOOR: absent stays absent', r.absentStays, r);
    t.eq('the BMQ Today card throws no page errors', perr523, []);
    await ctx523.close();
  }

  await tzb.close();

  srv.close();
  return t.finish(errors);
}
