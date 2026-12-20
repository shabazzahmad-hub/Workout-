/* Suite 12 — the tiered precache.

   The install used to await all 191 assets (~11 MB) inside waitUntil, so the
   worker stayed in `installing` for the whole download and offline capability
   arrived minutes late on a phone. These checks are about BYTES AND TIMING, not
   about whether the code looks right: the only thing that matters is how much
   the athlete waits for before the app can work offline. */
import { serve, suite, ROOT } from './lib/harness.mjs';
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { buildIndex } from '../tools/build.mjs';

export default async function run() {
  const t = suite('tiered precache');
  const { srv, port } = await serve();
  const base = `http://127.0.0.1:${port}/`;

  /* ---- no hand-written asset count in sw.js prose -------------------------
     Four comments in that file stated one — "all 191 assets", "about 11 MB",
     "the nine baseline tests", "the thirteen .mp4 files" — and every one had
     gone stale as the library grew: measured at 250 assets in the tiers, TEN
     tests since v252 and 17 videos. A count beside the list that holds it is
     the class v397 fixed in athlete-facing copy; in a comment it costs the next
     reader rather than the athlete, which is cheaper and still wrong. The file
     describes the shape now, and this keeps it that way. */
  {
    const swProse = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    /* THE NOUNS THAT DRIFT, and only those. An earlier version of this also
       forbade "N MB" and flagged the 2 MB INSTALL BUDGET, which is a fixed
       constant and not a count of anything — a detector that matches ordinary
       prose is not measuring what you named. And it required the noun to sit
       immediately after the number, so it could not see "the NINE BASELINE
       tests", which is the very defect it was written for: up to two
       intervening words are allowed. */
    const COUNT = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty|forty|fifty)(?:\s+[a-z.]+){0,2}\s+(?:assets|files|tests|photos|videos|images|exercises)\b/gi;
    /* Comments only — a real numeric literal in code is not prose. */
    const comments = [...swProse.matchAll(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g)].map(m => m[0]).join('\n');
    t.ok('guard: the comment scan read real prose from sw.js', comments.length > 3000,
      JSON.stringify({ chars: comments.length }));
    const probe = 'the nine baseline tests and all 191 assets';
    t.eq('guard: and the detector sees both shapes of the count it was written for',
      (probe.match(COUNT) || []).length, 2, JSON.stringify(probe.match(COUNT)));
    t.eq('guard: and stays quiet on a fixed budget, which is not a count',
      ('the 2 MB install budget').match(COUNT), null, 'the 2 MB install budget');
    t.eq('no sw.js comment states an asset, file or test count by hand',
      (comments.match(COUNT) || []).join(', '), '', String((comments.match(COUNT) || []).join(', ')));
  }

  /* ---- the tiers partition the shell: nothing lost, nothing duplicated ---- */
  {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const grab = name => {
      const m = new RegExp('const ' + name + ' = \\[(.*?)\\];', 's').exec(sw);
      return m ? [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]) : null;
    };
    const CORE = grab('CORE'), MIN = grab('SHELL_MIN'), FIRST = grab('FIRST_RUN'), EXTRA = grab('EXTRA');
    t.ok('every tier is present in sw.js', !!(CORE && MIN && FIRST && EXTRA),
      { CORE: !!CORE, MIN: !!MIN, FIRST: !!FIRST, EXTRA: !!EXTRA });
    const all = [...CORE, ...MIN, ...FIRST, ...EXTRA];
    const dupes = all.filter((u, i) => all.indexOf(u) !== i);
    t.eq('no asset appears in two tiers', dupes, []);

    /* ---- FIRST_RUN must hold what a first run actually MEETS ---------------
       The tier decides what arrives before the other 144 files. It is a FIFTH
       hand-kept place that has to move when a baseline test is added, and it
       had drifted exactly the way the other four did: Burpees arrived as the
       tenth test in v252 and its photo sat at the back of the queue, along with
       three of the five SAFE_SWAP substitutes — so a wrist- or shoulder-flagged
       athlete, the one the app takes the most care with, met MORE missing
       photos than an unflagged one.

       So the requirement is derived from the app's own data — TESTS, SAFE_SWAP
       and a real beginner's first fourteen sessions — rather than from a second
       hand-written list that could drift the same way. */
    {
      const early = new Set([...CORE, ...MIN, ...FIRST]);
      const c2 = await chromium.launchPersistentContext('', { serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
      const pg2 = c2.pages()[0] || await c2.newPage();
      await pg2.goto(base, { waitUntil: 'domcontentloaded' });
      await pg2.waitForFunction(() => typeof TESTS !== 'undefined' && typeof buildSession === 'function', null, { timeout: 15000 });
      const need = await pg2.evaluate(() => {
        const img = k => (EX[k] || {}).img || null;
        const tests = TESTS.map(t => ({ id: t.id, img: img(t.ex) }));
        const subs = [];
        TESTS.forEach(t => { const sw = SAFE_SWAP[t.ex]; if (sw) subs.push({ from: t.ex, to: sw, img: img(sw) }); });
        /* A real BEGINNER with no gear — the athlete this tier is FOR. Seeding
           an Advanced athlete with a bar and bench asks for movements a first
           fortnight never reaches, and reports fifteen false misses.

           And SEVERAL beginners, not one: the first fortnight is not a fixed
           set, it depends on the focus areas the quiz collected. Pinning a
           single `targets` list quietly excused three photos a differently
           focused beginner meets in week one, and a mutant that slid one back
           to EXTRA was then caught only by an unrelated ordering check. */
        STATE.onboarded = true;
        const first = new Set();
        [['abs'], ['abs', 'full'], ['full'], ['abs', 'legs'], ['back', 'shoulders']].forEach(targets => {
          Object.assign(STATE.profile, { experience: 'Beginner', gear: [], hasBar: false,
            hasBench: false, limitations: [], days: [1, 2, 4, 5, 6], targets });
          STATE.baseline = { date: todayISO(), score: 30, level: 'Beginner', testCount: TESTS.length, subs: {},
            maxes: { plank: 30, side: 15, hollow: 12, lower: 6, push: 8, pull: 2, squat: 20, dyn: 20, power: 8, stamina: 6 } };
          STATE.adapt = 1; STATE.logs = {};
          for (let p = 0; p < 14; p++) {
            try { const s = buildSession(p);
              [...s.main, s.finisher].filter(Boolean).forEach(m => { const i = img(m.exId); if (i) first.add(i); });
            } catch (e) {}
          }
        });
        const flow = a => (typeof a === 'undefined' ? [] : a.map(x => x && x.img).filter(Boolean));
        return { tests, subs, first: [...first],
                 wu: flow(typeof WARMUP_FLOW !== 'undefined' ? WARMUP_FLOW : undefined),
                 cd: flow(typeof COOLDOWN_FLOW !== 'undefined' ? COOLDOWN_FLOW : undefined) };
      });
      await c2.close();
      const missing = f => f && !early.has('./' + f);

      t.ok('guard: the page handed back a real roster to check',
        need.tests.length >= 8 && need.first.length >= 20 && need.subs.length >= 1,
        { tests: need.tests.length, first: need.first.length, subs: need.subs.length });
      t.eq('every baseline test photo arrives in an early tier',
        need.tests.filter(x => missing(x.img)).map(x => x.id + ':' + x.img), []);
      /* The flagged athlete is the one who most needs this to be right. */
      t.eq('and so does every substitute a flagged athlete is handed instead',
        need.subs.filter(x => missing(x.img)).map(x => x.from + '->' + x.to), []);
      t.eq('the warm-up arrives early', need.wu.filter(missing), []);
      t.eq('the cool-down arrives early', need.cd.filter(missing), []);
      t.eq("and everything a beginner's first fortnight asks for",
        need.first.filter(missing), []);
      /* FLOOR: the tier is an EARLY subset, not the whole pack — the split is
         the entire point, and a fix that just moved EXTRA into FIRST_RUN would
         satisfy every assertion above while restoring the download it exists
         to avoid. */
      t.ok('the early tiers are still a fraction of the whole pack',
        early.size < (CORE.length + MIN.length + FIRST.length + EXTRA.length) * 0.5,
        { early: early.size, all: CORE.length + MIN.length + FIRST.length + EXTRA.length });
    }

    const onDisk = fs.readdirSync(ROOT).filter(f => /\.(jpg|mp4|png|woff2|webmanifest)$/.test(f)).map(f => './' + f);
    const missing = onDisk.filter(u => !all.includes(u));
    t.eq('every shipped asset is in some tier', missing, []);
    const ghosts = all.filter(u => u !== './' && u !== './index.html' && !fs.existsSync(path.join(ROOT, u.slice(2))));
    t.eq('no tier references a file that does not exist', ghosts, []);

    /* The point of the split: what the install blocks on has to be small.

       MEASURED ON WHAT IS PUBLISHED (v517). The phone downloads the built
       index.html, which carries none of the developer comments, so that is
       the size the budget is about. Measuring the source made this check trip
       every few versions on 700 KB of comments no phone ever receives. */
    const publishedIndex = Buffer.byteLength(await buildIndex(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')));
    const bytes = list => list.filter(u => u !== './').reduce((n, u) => {
      if (u === './index.html') return n + publishedIndex;
      const f = path.join(ROOT, u.slice(2));
      return n + (fs.existsSync(f) ? fs.statSync(f).size : 0);
    }, 0);
    const installKB = Math.round(bytes([...CORE, ...MIN]) / 1024);
    const totalMB = +(bytes(all) / 1024 / 1024).toFixed(1);
    t.ok('the install tier is under 2 MB', installKB < 2048, { installKB, totalMB });
    t.ok('and is a small fraction of the whole', installKB / 1024 < totalMB * 0.25, { installKB, totalMB });
    t.ok('the deferred tail is the bulk of it', bytes(EXTRA) > bytes([...CORE, ...MIN]) * 2,
      { extraKB: Math.round(bytes(EXTRA) / 1024), installKB });
    /* Video is heaviest and least necessary, so it is topped up last. This used
       to be "within the last 20 entries", which is a magic number that drifts:
       adding a 17th clip pushed the FIRST video out of the window and the check
       went red on a correct change. Express the RULE instead — nothing that is
       not a video may follow a video — and it cannot drift as clips are added. */
    const firstVid = EXTRA.findIndex(u => u.endsWith('.mp4'));
    const afterFirstVid = firstVid < 0 ? [] : EXTRA.slice(firstVid).filter(u => !u.endsWith('.mp4'));
    t.ok('guard: there are videos in the tail to order', firstVid >= 0, { firstVid });
    t.eq('nothing but video follows the first video', afterFirstVid, [], EXTRA.slice(-6));
    /* The floor: "last" must still mean the END of the tail, not a video-only
       list that some other tier quietly precedes. */
    t.ok('and the videos really are at the end of the tail',
      EXTRA[EXTRA.length - 1].endsWith('.mp4'), EXTRA.slice(-3));
    t.ok('the first-run tier covers the baseline tests and the flows',
      FIRST.includes('./ex-plank.jpg') && FIRST.includes('./wu-march.jpg') && FIRST.includes('./cd-childs.jpg'),
      FIRST.slice(0, 6));

    /* ---- fire-and-forget cache.put() calls must not become unhandled
       rejections — a quota failure or an opaque/redirected response cache.put
       legitimately rejects on must stay a silent no-op inside the worker, not
       a rejection with nothing watching it. Static, not behavioural: there is
       no reliable way to force a real quota-exceeded from this harness, so this
       checks the SOURCE carries the guard rather than observing its effect. */
    /* Anchored on the real call shape (`c => c.put(`), not just `c.put(` — a
       bare substring match also hits an unrelated code COMMENT that mentions
       "c.put()" in prose, which has no .catch() to find and would false-fail. */
    const putSites = [...sw.matchAll(/c => c\.put\([^)]*\)([^;]*);/g)].map(m => m[0]);
    t.eq('exactly the two known cache.put() call sites are present', putSites.length, 2, putSites);
    const uncaught = putSites.filter(s => !/\.catch\(/.test(s));
    t.eq('every cache.put() chain has a .catch()', uncaught, []);
  }

  /* ---- the page's own serviceWorker.register() must not leave an unhandled
     rejection either — the outer try/catch only guards the SYNCHRONOUS call to
     register(), not a rejection of the promise it returns (private-browsing
     storage restrictions, a corrupted prior registration). Plain string search
     rather than a regex: the arrow function body has its own parens, which a
     naive [^)]* can't span. */
  {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const openIdx = html.indexOf("navigator.serviceWorker.register('sw.js').then(reg=>{");
    t.ok('the register().then() chain is found', openIdx >= 0, openIdx);
    const closeIdx = html.indexOf('\n  })', openIdx);
    t.ok('its closing brace is found', closeIdx >= 0, closeIdx);
    const tail = html.slice(closeIdx, closeIdx + 40);
    t.ok('and it ends in a .catch(), not just the outer try/catch', tail.includes('.catch('), tail);
  }

  /* ---- selfUpdate()'s own network call must be bounded too — it's the one
     remaining unbounded fetch after fetchWithTimeout() was introduced for the
     others (offSearch/offBarcode/_geminiCall). Static, not behavioural: this
     already has live behavioural coverage of fetchWithTimeout() itself via the
     hung-route check in 20-diet.test.mjs; this just confirms selfUpdate()
     actually calls it instead of a bare fetch. */
  {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const fnIdx = html.indexOf('async function selfUpdate()');
    t.ok('selfUpdate() is found', fnIdx >= 0, fnIdx);
    const bodyEnd = html.indexOf('\n}', fnIdx);
    const body = html.slice(fnIdx, bodyEnd);
    t.ok('it calls fetchWithTimeout, not a bare fetch', body.includes('fetchWithTimeout('), body.slice(0, 200));

    /* _sessionLive() was only checked once, at entry — several awaits and up
       to ~6.4s before the reload actually fires (the fetch alone allows up to
       6s). An athlete who started a set in that window still got yanked out.
       The entry check alone would make this assertion trivially true even on
       the buggy version, so this has to find _sessionLive() specifically
       inside the reload's own scheduling, not just anywhere in the function. */
    const reloadIdx = body.indexOf('location.reload()');
    t.ok('selfUpdate() schedules a reload', reloadIdx >= 0, reloadIdx);

    /* This used to demand _sessionLive() within 120 characters of the reload,
       which encoded the OLD structure: the teardown ran BEFORE the last check,
       so an athlete who tapped Start during the fetch kept their session and
       lost their offline pack. The real requirement is that the last check
       gates BOTH — so it asserts the ORDER, not the distance. The behaviour is
       driven at the end of this suite; this only pins the shape. */
    const unregIdx = body.indexOf('reg.unregister()');
    const delIdx = body.indexOf('caches.delete(');
    t.ok('selfUpdate() tears the old worker and pack down', unregIdx >= 0 && delIdx >= 0,
      JSON.stringify({ unregIdx, delIdx }));
    const lastCheck = body.lastIndexOf('_sessionLive()', Math.min(unregIdx, delIdx));
    t.ok('a _sessionLive() check sits in front of the teardown', lastCheck >= 0, lastCheck);
    t.ok('and the teardown comes before the reload it commits to',
      unregIdx < reloadIdx && delIdx < reloadIdx,
      JSON.stringify({ unregIdx, delIdx, reloadIdx }));
    t.ok('so nothing is destroyed on a path that will not reload',
      lastCheck < unregIdx && lastCheck < delIdx,
      JSON.stringify({ lastCheck, unregIdx, delIdx }));
  }

  /* ---- the cache-first static-asset fetch(req) must not leave an unhandled
     rejection either — the write side (c.put right next to it) already has a
     .catch(); the READ side didn't: caches.match(req).then(hit=>hit||fetch(req)...)
     rejected with nothing to catch it when an uncached asset's own network
     fetch fails outright (offline, DNS failure). Static, not behavioural, for
     the same reason as the cache.put()/register() checks above: there is no
     reliable way to force a genuine network-level (not HTTP-level) failure
     from this harness — a 500 response RESOLVES fetch() with res.ok===false
     (already handled without this fix), only a real connection failure
     REJECTS it, and this harness's fault injection only fakes HTTP status
     codes, not connection-level failures. */
  {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const openIdx = sw.indexOf('caches.match(req).then(hit => hit || fetch(req).then(res => {');
    t.ok('the cache-first static-asset fetch chain is found', openIdx >= 0, openIdx);
    const closeIdx = sw.indexOf('}).catch(() => undefined))', openIdx);
    t.ok('and fetch(req) itself ends in a .catch(), not left to reject unhandled',
      closeIdx >= 0 && closeIdx - openIdx < 800, { openIdx, closeIdx });
  }

  /* ---- cf-precache-status must be pinned with waitUntil, same as cf-topup
     right above it — an idle worker with nothing pinning it can be reclaimed
     mid-loop, and the requesting page would wait forever for a reply that
     never comes. Static: there is no reliable way to force the browser to
     reclaim a worker mid-task from this harness. */
  {
    const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const openIdx = swSrc.indexOf("d.type === 'cf-precache-status'");
    t.ok('the cf-precache-status branch is found', openIdx >= 0, openIdx);
    const after = swSrc.slice(openIdx, openIdx + 400);
    t.ok('its body is wrapped in e.waitUntil(', after.includes('e.waitUntil('), after);
  }

  /* ---- the worker activates without waiting for the tail ----------------- */
  const ctx = await chromium.launchPersistentContext('', { serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });
  const page = ctx.pages()[0] || await ctx.newPage();
  const asked = [];
  page.on('request', r => { const u = new URL(r.url()); if (/\.(jpg|mp4|png|woff2)$/.test(u.pathname)) asked.push(u.pathname); });

  await page.goto(base, { waitUntil: 'domcontentloaded' });
  /* `ready` resolves as soon as there IS an active worker, which can still be
     in the 'activating' state — a first pass asserted on that and failed on a
     race, not on a defect. Wait for the state itself. */
  const activatedIn = await page.evaluate(async () => {
    const t0 = performance.now();
    const reg = await navigator.serviceWorker.ready;
    const w = reg.active;
    if (w && w.state !== 'activated') {
      await new Promise(res => {
        const h = () => { if (w.state === 'activated') { w.removeEventListener('statechange', h); res(); } };
        w.addEventListener('statechange', h);
        setTimeout(res, 20000);
      });
    }
    return { ms: Math.round(performance.now() - t0), state: w ? w.state : null };
  });
  t.ok('the worker reaches "activated"', activatedIn.state === 'activated', activatedIn);
  t.ok('it activates in seconds, not after the whole library', activatedIn.ms < 20000, activatedIn);

  /* How much had it pulled by the time it was usable? The page itself requests
     images for the screen it is showing, so this is not zero — it just must not
     be the whole 191. */
  /* v549: the pack is two caches now — the version's own and the media cache
     that outlives it — so every count here is their sum. */
  const packCount = `(async () => { let n = 0;
    for (const k of (await caches.keys()).filter(k => /^coreforge-v\\d+$/.test(k) || k === 'coreforge-media-1'))
      n += (await (await caches.open(k)).keys()).length; return n; })()`;
  const atActivation = await page.evaluate(packCount);
  t.ok('the cache at activation holds the shell, not the library',
    atActivation < 60, { cachedAtActivation: atActivation });

  /* ---- ...and then quietly finishes the job ------------------------------ */
  const finished = await page.evaluate(() => new Promise(resolve => {
    let last = null;
    const done = d => resolve(d);
    navigator.serviceWorker.addEventListener('message', ev => {
      const d = ev.data || {};
      if (d.type !== 'cf-precache') return;
      last = d;
      if (d.phase === 'complete') done(d);
    });
    navigator.serviceWorker.controller && navigator.serviceWorker.controller.postMessage({ type: 'cf-topup', force: true });
    setTimeout(() => resolve(last || { phase: 'timeout' }), 90000);
  }));
  t.ok('the background top-up reports completion', finished.phase === 'complete', finished);

  const after = { count: await page.evaluate(packCount) };
  t.ok('everything ends up cached', after.count >= 185, after);
  t.ok('and it grew well past what the install held', after.count > atActivation + 100,
    { atActivation, after: after.count });

  /* ---- it resumes rather than starting over ------------------------------ */
  const resumed = await page.evaluate(async () => {
    /* The pictures live in the media cache (v549), so that is where an eviction
       or an aborted install leaves the holes. */
    const c = await caches.open('coreforge-media-1');
    // evict a handful, as an eviction or an aborted install would
    const victims = ['./ex-burpee.jpg', './ex-pullup.jpg', './ex-dips.jpg', './ex-lsit.jpg'];
    for (const v of victims) await c.delete(v);
    const before = (await c.keys()).length;
    const status = await new Promise(res => {
      const h = ev => { const d = ev.data || {};
        if (d.type === 'cf-precache' && d.phase === 'complete') { navigator.serviceWorker.removeEventListener('message', h); res(d); } };
      navigator.serviceWorker.addEventListener('message', h);
      navigator.serviceWorker.controller.postMessage({ type: 'cf-topup', force: true });
      setTimeout(() => res({ phase: 'timeout' }), 60000);
    });
    const restored = [];
    for (const v of victims) restored.push(!!(await c.match(v)));
    return { before, status: status.phase, restored, after: (await c.keys()).length };
  });
  t.ok('a second run completes', resumed.status === 'complete', resumed);
  t.ok('evicted assets are re-fetched', resumed.restored.every(Boolean), resumed);

  /* Proving they come back is not the same as proving it SKIPS what it has —
     a top-up that blindly re-downloads all 183 every time also restores the
     four, and that mutant survived the check above. With the pack already
     complete a run must do no work at all: no 'start', no 'progress', just an
     immediate 'complete'. */
  const noWork = await page.evaluate(() => new Promise(resolve => {
    const seen = [];
    const h = ev => {
      const d = ev.data || {};
      if (d.type !== 'cf-precache') return;
      seen.push(d.phase);
      if (d.phase === 'complete') {
        navigator.serviceWorker.removeEventListener('message', h);
        resolve({ seen, progressed: seen.filter(x => x === 'progress').length, started: seen.includes('start') });
      }
    };
    navigator.serviceWorker.addEventListener('message', h);
    navigator.serviceWorker.controller.postMessage({ type: 'cf-topup', force: true });
    setTimeout(() => resolve({ seen, timedOut: true }), 60000);
  }));
  t.ok('a full pack reports complete without re-fetching', !noWork.timedOut && noWork.progressed === 0, noWork);
  t.ok('and does not even announce a start', noWork.started === false, noWork);

  /* ---- an asset the tail has not reached is still cached on first view --- */
  const onDemand = await page.evaluate(async () => {
    const c = await caches.open('coreforge-media-1');
    await c.delete('./ex-cossack.jpg');
    const gone = !(await c.match('./ex-cossack.jpg'));
    await fetch('./ex-cossack.jpg');            // exactly what an <img> would do
    await new Promise(r => setTimeout(r, 500));
    return { gone, cachedAfterView: !!(await c.match('./ex-cossack.jpg')) };
  });
  t.ok('an uncached image is genuinely missing first', onDemand.gone, onDemand);
  t.ok('viewing it caches it, top-up or no top-up', onDemand.cachedAfterView, onDemand);

  /* ---- and the app still works with the network gone --------------------- */
  await ctx.setOffline(true);
  let offlineOk = true, detail = null;
  try {
    await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 15000 });
    await page.waitForFunction(() => { const v = document.querySelector('.view.active'); return !!v && v.innerHTML.length > 400; }, null, { timeout: 15000 });
  } catch (e) { offlineOk = false; detail = String(e).slice(0, 160); }
  t.ok('the app cold-starts offline once the pack is down', offlineOk, detail);
  if (offlineOk) {
    const broken = await page.evaluate(async () => {
      await new Promise(r => setTimeout(r, 600));
      return [...document.querySelectorAll('img')].filter(i => i.offsetParent !== null && i.complete && i.naturalWidth === 0).length;
    });
    t.eq('with no broken images', broken, 0);
  }
  /* Back online before the blocks below. Both need the network — one registers
     a new script URL to force a real activate, the other needs the origin to
     answer with a 500 — and the offline section above leaves the context
     disconnected. CI caught this and the local run did not: the offline read
     was served from cache locally, so the registration only failed on a clean
     runner. */
  await ctx.setOffline(false);

  /* ---- the worker cleans up after ITSELF, and nobody else ----------------
     CacheStorage is scoped to the ORIGIN, not to the scope the worker was
     registered under. `keys.filter(k => k !== CACHE)` therefore reached every
     other app published from the same GitHub Pages origin — the Command app
     under /command/ shares shabazzahmad-hub.github.io — and deleted its
     offline pack every time CoreForge updated. Seed both a stale CoreForge
     cache and a foreign one, then let activation run. */
  {
    const survivors = await page.evaluate(async () => {
      await caches.open('coreforge-v1');            // our own, stale
      await caches.open('command-v3');              // another app on this origin
      await caches.open('workbox-precache-v2');     // something else entirely
      /* Forcing a genuine activate is the whole difficulty here. update() on a
         byte-identical sw.js installs nothing, and unregister() does not stop
         the worker while a client is still controlled — both left the ORIGINAL
         activation (which happened before these caches existed) as the thing
         being measured, so the check passed on nothing. Registering a distinct
         script URL is a new registration: install and activate really run. */
      const reg = await navigator.serviceWorker.register('./sw.js?probe=1');
      const w = reg.installing || reg.waiting || reg.active;
      if (w && w.state !== 'activated') {
        await new Promise(res => {
          const h = () => { if (w.state === 'activated') { w.removeEventListener('statechange', h); res(); } };
          w.addEventListener('statechange', h); setTimeout(res, 8000);
        });
      }
      await new Promise(z => setTimeout(z, 600));
      return (await caches.keys()).sort();
    });
    t.ok('a foreign app cache is left alone', survivors.includes('command-v3'), survivors);
    t.ok('and so is an unrelated one', survivors.includes('workbox-precache-v2'), survivors);
    t.ok('while our own stale version is cleaned up', !survivors.includes('coreforge-v1'), survivors);
    t.ok('and the live CoreForge cache is still there',
      survivors.some(k => /^coreforge-v\d+$/.test(k)), survivors);
  }

  /* ---- and the SIBLING worker cleans up after itself too (v513) ----------
     The block above proves CoreForge's worker leaves the Command app's cache
     alone. The Command app is deployed FROM THIS REPO, to the same origin, and
     its worker (command/sw.js) still carried `keys.filter(k => k !== CACHE)`
     — the exact line the comment above names as the defect. So every install
     or update of the Command app wiped every coreforge-v* cache: the whole
     offline pack, on the app this repo exists for. One of a pair guarded and
     its twin not, across two apps.

     Driven for real: register the Command worker under its own scope from
     this page, let it genuinely activate, and read the cache keys back. The
     GUARD is that its OWN stale cache is gone — a filter that deletes nothing
     satisfies "CoreForge survives" and is the over-eager twin. */
  {
    const r = await page.evaluate(async () => {
      await caches.open('coreforge-v998');          // a CoreForge pack
      await caches.open('milcal-v0');               // the Command app's own stale one
      let state = 'none', err = '';
      try {
        const reg = await navigator.serviceWorker.register('./command/sw.js?probe=1', { scope: './command/' });
        const w = reg.installing || reg.waiting || reg.active;
        if (w && w.state !== 'activated') {
          await new Promise(res => {
            const h = () => { if (w.state === 'activated') { w.removeEventListener('statechange', h); res(); } };
            w.addEventListener('statechange', h); setTimeout(res, 15000);
          });
        }
        state = w ? w.state : 'none';
        await new Promise(z => setTimeout(z, 600));
        const keys = (await caches.keys()).sort();
        await reg.unregister();                     // leave the root page as it was
        return { state, keys };
      } catch (e) { err = String(e); return { state, err, keys: [] }; }
    });
    t.eq('guard: the Command worker really activated', r.state, 'activated', JSON.stringify(r));
    t.ok('guard: the Command worker cleaned up its OWN stale cache', !r.keys.includes('milcal-v0'), r.keys);
    t.ok('a CoreForge cache survives a Command app activation', r.keys.includes('coreforge-v998'), r.keys);
    t.ok('and so does the live CoreForge cache', r.keys.some(k => /^coreforge-v\d+$/.test(k)), r.keys);
    await page.evaluate(async () => { await caches.delete('coreforge-v998'); await caches.delete('milcal-v4.1.1'); });
    /* And on the SOURCE, because a filter that lists CoreForge's prefix by
       name would pass the driven case and still wipe the next sibling. */
    const csw = fs.readFileSync(path.join(ROOT, 'command/sw.js'), 'utf8');
    const act = /addEventListener\('activate'[\s\S]*?\n\}\);/.exec(csw);
    t.ok('guard: the Command worker has an activate handler', !!act, String(!!act));
    t.ok('its cleanup is scoped to its own prefix, not "everything but mine"',
      !!act && /MINE\.test\(k\)\s*&&\s*k\s*!==\s*CACHE/.test(act[0]) && !/filter\(k\s*=>\s*k\s*!==\s*CACHE\)/.test(act[0]),
      act ? act[0].slice(0, 200) : '');
    t.ok('and the prefix is its own cache family', /const MINE = \/\^milcal-v\//.test(csw), 'prefix');
  }

  /* ---- another app on the same origin is not OUR shell -------------------
     CacheStorage and this worker's reach are scoped to the ORIGIN, which is the
     same fact behind the documented caches.keys() bug — pointed the other way.
     `req.mode === 'navigate'` is true for EVERY same-origin navigation, so
     opening a sibling app published from the same GitHub Pages origin wrote ITS
     page into './index.html', and CoreForge then served that other app offline.

     Forced with a real page that is not our shell rather than a fabricated one:
     under the old rule a navigation to /privacy.html was "a page", so the cached
     shell was overwritten with it. The assertion reads the CACHED BYTES back,
     not the rule that produced them. */
  {
    const ctx = await chromium.launchPersistentContext('', { serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage();
    await pg.goto(base, { waitUntil: 'domcontentloaded' });
    await pg.evaluate(() => navigator.serviceWorker.ready);
    await pg.waitForTimeout(600);

    const before = await pg.evaluate(async () => {
      const hit = await caches.match('./index.html');
      return hit ? (await hit.text()).length : 0;
    });

    // A same-origin navigation to a page that is NOT the app shell.
    await pg.goto(base + 'privacy.html', { waitUntil: 'domcontentloaded' });
    await pg.waitForTimeout(600);
    await pg.goto(base + 'terms.html', { waitUntil: 'domcontentloaded' });
    await pg.waitForTimeout(400);

    const after = await pg.evaluate(async () => {
      // Absolute, so it cannot resolve relative to whatever page is open.
      const hit = await caches.match(new URL('/index.html', location.origin).href);
      const body = hit ? await hit.text() : '';
      return { len: body.length, isCoreForge: /APP_VERSION\s*=/.test(body) };
    });
    await ctx.close();

    // Guard: the shell really was cached before the sibling navigation.
    t.ok('guard: our own shell was cached to begin with', before > 100000, { before });
    t.ok('a sibling page does not replace the cached CoreForge shell', after.isCoreForge, after);
    t.eq('and the cached shell is byte-for-byte the same size', after.len, before, { before, after });
  }

  /* ---- SHELL_MIN is topped up, not installed once and abandoned ----------
     It went in only at install, through Promise.allSettled, whose rejections
     were logged and dropped — and the top-up queue never looked at that tier.
     So a font or an icon that failed at install was missing from the offline
     pack forever. Read off the real queue expression, since the failure is a
     tier being absent from it. */
  {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const queues = [...sw.matchAll(/const queue = \[([^\]]+)\]/g)].map(m => m[1]);
    t.ok('guard: both top-up queues were found', queues.length === 2, queues);
    queues.forEach((q, i) => {
      t.ok(`queue ${i + 1} tops up SHELL_MIN`, /\.\.\.SHELL_MIN/.test(q), q);
      t.ok(`queue ${i + 1} still tops up FIRST_RUN and EXTRA`,
        /\.\.\.FIRST_RUN/.test(q) && /\.\.\.EXTRA/.test(q), q);
    });
  }

  /* ---- a server error must not beat a cached page ------------------------
     The navigation handler raced fetch against the cache and returned whatever
     the fetch produced. It refused to CACHE a 500 — but still handed it to the
     browser, so a transient error showed an error page to someone holding a
     working copy of the app. */
  {
    /* The failing request is issued by the SERVICE WORKER, and Playwright's
       route interception never sees those — page.route and ctx.route both left
       the real 200 in place, so the first two versions of this block passed
       with the defect restored (boomHits was 0). The origin has to actually
       fail, so the harness server serves the 500 itself. */
    srv.fail500('/index.html');
    /* Check the origin from NODE, not from the page: a fetch made inside the
       page goes through the service worker too, so it returns the cached 200 —
       which is the fix working, not evidence the server is healthy. */
    const originStatus = (await fetch(`http://127.0.0.1:${port}/index.html`)).status;
    await page.reload({ waitUntil: 'domcontentloaded' });
    const served = await page.evaluate(() => ({
      boom: /upstream boom/.test(document.body.innerText),
      app: !!document.querySelector('[data-tab]') || /CoreForge/i.test(document.documentElement.innerHTML),
    }));
    srv.failClear();
    t.eq('guard: the origin really is failing', originStatus, 500);
    t.ok('a 500 does not reach the athlete when a cached page exists', !served.boom, served);
    t.ok('the cached app is served instead', served.app, served);
  }

  await ctx.close();

  /* ---- A FIRST INSTALL MUST FILL ITS OWN PACK (v357) -----------------------
     The top-up ping was guarded on `navigator.serviceWorker.controller` at the
     instant `ready` resolves. Those are two different moments, and on a genuine
     first install `ready` wins: controller is still null, the guard skips, the
     catch swallows it, and nothing ever re-sends.

     Measured on a brand-new profile that was never reloaded: the worker reached
     `activated`, the page reported itself controlled two seconds later, and the
     pack sat at 12 of 251 files for forty seconds. The athlete installs, uses
     it once, closes it, goes offline — and has the shell and no exercise
     photographs at all. Only a SECOND visit started it, which is why every
     earlier probe missed this: they all reloaded.

     This block must therefore NEVER reload. A fresh persistent context, one
     navigation, and watch. */
  {
    const ctx = await chromium.launchPersistentContext('',
      { serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage();
    await pg.goto(base, { waitUntil: 'domcontentloaded' });
    await pg.waitForFunction(() => document.querySelector('.view.active'), null, { timeout: 20000 });

    /* This pulls every quoted asset name out of sw.js, COMMENTS INCLUDED — so an
       example path written in prose in that file is counted as a declared asset
       and this check then fails on correct code. It has cost a CI cycle once
       (v428, two example paths in a new comment). The rule is the one this repo
       already applies to the duplicate-key guard: write prose in sw.js that does
       not look like a declaration, never weaken the scan. */
    const declared = (() => {
      const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      const names = new Set();
      sw.split('\n').forEach(l => {
        const m = l.match(/'([^']*\.(?:html|js|json|png|jpg|mp4|webmanifest|ico|svg))'/g);
        if (m) m.forEach(x => names.add(x.replace(/'/g, '')));
      });
      return names.size;
    })();
    t.ok('guard: sw.js really declares a big pack', declared > 200, { declared });

    /* v549: the pictures live in a cache that outlives the version, so the pack
       is the live version's cache PLUS that one. Counting the version cache
       alone would read every picture as missing. */
    const count = () => pg.evaluate(async () => {
      const ks = await caches.keys();
      const mine = ks.filter(k => /^coreforge-v\d+$/.test(k) || k === 'coreforge-media-1');
      let n = 0;
      for (const k of mine) n += (await (await caches.open(k)).keys()).length;
      return n;
    });
    /* The install is async — reading the count the instant the view paints
       gives 0 and fails on correct code. Wait for the tier to land. */
    let install = 0, iw = 0;
    while (iw < 20000) { install = await count(); if (install > 0) break; await pg.waitForTimeout(500); iw += 500; }
    t.ok('the install tier lands quickly and is small', install > 0 && install < 60, { install, ms: iw });

    /* Give it a generous window, and stop as soon as it is done. */
    let n = install, waited = 0;
    while (waited < 60000) {
      await pg.waitForTimeout(2000); waited += 2000;
      n = await count();
      if (n >= declared) break;
    }
    t.ok('a first install fills the whole offline pack on its own, with no second visit',
      n >= declared, { reached: n, declared, install, secondsWaited: waited / 1000 });

    /* THE FLOOR that stops "fix" being "download everything at install": the
       install tier must still be a small fraction of the pack, or the worker
       sits in `installing` for the whole download the way it used to. */
    t.ok('and the install itself still took only a fraction of it',
      install < declared / 4, { install, declared });

    /* And it must STOP — a top-up that loops re-downloads the pack for ever. */
    const settled = await count();
    await pg.waitForTimeout(4000);
    t.eq('the top-up plateaus rather than looping', await count(), settled, { settled });

    /* The page never became a second load: prove it, or the check passes on
       exactly the behaviour it exists to rule out. */
    t.eq('guard: this was ONE navigation, never reloaded',
      await pg.evaluate(() => performance.getEntriesByType('navigation').length), 1);

    await ctx.close();
  }

  /* ---- the two siblings v357 left on `controller` ------------------------
     v357 measured that at the moment navigator.serviceWorker.ready resolves on
     a genuine FIRST install, `controller` is NULL while `reg.active` already
     exists, and taught the boot ping to ask reg.active first. refreshPackStat()
     and packForce() were left on `controller` alone, so with no controller the
     Settings screen said "not installed" for an app that was installing, and
     the Download button posted NOTHING while toasting "Downloading the rest in
     the background". Fixing one instance is not fixing the class. */
  {
    const ctx = await chromium.launchPersistentContext('', { viewport: { width: 390, height: 844 } });
    const pg = ctx.pages()[0] || await ctx.newPage();
    await pg.goto(base, { waitUntil: 'domcontentloaded' });
    await pg.waitForFunction(() => document.querySelector('.view.active'), null, { timeout: 20000 });

    /* GUARD: the window this fix exists for is real on THIS machine, or every
       assertion below is about a state that never happens. */
    const win = await pg.evaluate(async () => {
      const t0 = performance.now();
      const reg = await navigator.serviceWorker.ready;
      return { ms: Math.round(performance.now() - t0),
               controller: !!navigator.serviceWorker.controller,
               active: !!(reg && reg.active) };
    });
    t.ok('guard: at the moment ready resolves, reg.active exists', win.active, JSON.stringify(win));

    /* Drive both with the controller hidden — the state a first install is in
       while it activates, and the state selfUpdate() leaves behind. */
    const noCtl = await pg.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      Object.defineProperty(navigator.serviceWorker, 'controller', { get: () => null, configurable: true });
      let posted = 0;
      const w = reg.active, orig = w.postMessage.bind(w);
      w.postMessage = m => { posted++; return orig(m); };
      document.body.insertAdjacentHTML('beforeend',
        '<span id="packStat">seeded</span><span id="packBar"></span>');
      const tel = document.getElementById('toast');
      if (tel) tel.textContent = '';
      refreshPackStat();
      await new Promise(r => setTimeout(r, 400));
      const stat = document.getElementById('packStat').textContent;
      packForce();
      await new Promise(r => setTimeout(r, 400));
      const toast = (document.getElementById('toast') || {}).textContent || '';
      w.postMessage = orig;
      delete navigator.serviceWorker.controller;
      return { posted, stat, toast };
    });
    t.ok('with no controller, an installing app is not reported as "not installed"',
      noCtl.stat !== 'not installed', JSON.stringify(noCtl));
    t.ok('and both reach the ACTIVE worker rather than posting nothing',
      noCtl.posted >= 2, JSON.stringify(noCtl));
    t.ok('so the download the toast promises was really requested',
      /Downloading/.test(noCtl.toast), JSON.stringify(noCtl));

    /* FLOOR — with NO worker at all, "not installed" is the truth and must
       still be said, and the button must not claim a download it cannot make.
       A fix that always posted, or always claimed, passes everything above. */
    const none = await pg.evaluate(async () => {
      const sw = navigator.serviceWorker;
      Object.defineProperty(navigator, 'serviceWorker', { get: () => undefined, configurable: true });
      document.getElementById('packStat').textContent = 'seeded';
      const tel = document.getElementById('toast'); if (tel) tel.textContent = '';
      refreshPackStat();
      packForce();
      await new Promise(r => setTimeout(r, 400));
      const out = { stat: document.getElementById('packStat').textContent,
                    toast: (document.getElementById('toast') || {}).textContent || '' };
      Object.defineProperty(navigator, 'serviceWorker', { get: () => sw, configurable: true });
      return out;
    });
    t.eq('with no service worker at all it still says "not installed"', none.stat, 'not installed');
    t.ok('and the button says so rather than claiming a download',
      !/Downloading/.test(none.toast) && /not installed/i.test(none.toast), JSON.stringify(none));

    /* FLOOR — the ordinary controlled page is unchanged. */
    const ctl = await pg.evaluate(async () => {
      let posted = 0;
      const c = navigator.serviceWorker.controller;
      if (!c) return { noController: true };
      const orig = c.postMessage.bind(c);
      c.postMessage = m => { posted++; return orig(m); };
      const tel = document.getElementById('toast'); if (tel) tel.textContent = '';
      refreshPackStat(); packForce();
      await new Promise(r => setTimeout(r, 400));
      c.postMessage = orig;
      return { posted, toast: (document.getElementById('toast') || {}).textContent || '' };
    });
    t.ok('guard: the page really is controlled by now', !ctl.noController, JSON.stringify(ctl));
    t.ok('a controlled page still posts to its own controller',
      ctl.posted >= 2 && /Downloading/.test(ctl.toast), JSON.stringify(ctl));

    await ctx.close();
  }

  /* ---- an update must not destroy the pack it cannot replace -------------
     selfUpdate() unregisters the worker and deletes every CoreForge cache, then
     re-checks _sessionLive() before reloading. The guard was in the right place
     for the RELOAD and the wrong place for the teardown: an athlete who tapped
     Start during the version fetch (up to 6 seconds) got the guard they were
     owed AND an app with nothing behind it. Measured before the fix:

       caches  ['coreforge-vNNN'] -> []
       worker  registered -> gone
       reload  correctly did not fire
       retry   blocked for the rest of the session by cf_selfupd

     Still on the old version, and offline it would not start at all. The suite
     already asserted the re-check exists IN THE SOURCE, which stays true with
     _sessionLive() reverted — so this drives the function instead. */
  {
    const ctx = await chromium.launchPersistentContext('', { viewport: { width: 390, height: 844 } });
    const pg = ctx.pages()[0] || await ctx.newPage();
    await pg.goto(base, { waitUntil: 'domcontentloaded' });
    await pg.waitForFunction(() => document.querySelector('.view.active'), null, { timeout: 20000 });
    await pg.evaluate(() => navigator.serviceWorker.ready);
    await pg.waitForTimeout(1500);

    const live = await pg.evaluate(async () => {
      const before = { caches: (await caches.keys()).filter(k => /^coreforge-v/.test(k)),
                       reg: !!(await navigator.serviceWorker.getRegistration('./')) };
      /* The athlete taps Start DURING the version fetch — the real timing hole,
         not a session that was already running when selfUpdate() was called. */
      window.fetchWithTimeout = async () => {
        await new Promise(r => setTimeout(r, 300));
        PLAYER = { i: 0, s: 0, phase: 'work', sess: {} };
        return { ok: true, status: 200, text: async () => "const APP_VERSION='99999';" };
      };
      await selfUpdate();
      await new Promise(r => setTimeout(r, 900));   // past the commit timer
      const after = { caches: (await caches.keys()).filter(k => /^coreforge-v/.test(k)),
                      reg: !!(await navigator.serviceWorker.getRegistration('./')),
                      sessionLive: _sessionLive(),
                      retryBlocked: !!sessionStorage.getItem('cf_selfupd') };
      PLAYER = null;
      return { before, after };
    });

    t.ok('guard: there was a pack and a worker to lose',
      live.before.caches.length > 0 && live.before.reg, JSON.stringify(live.before));
    t.ok('guard: the session really did start inside the fetch window',
      live.after.sessionLive, JSON.stringify(live.after));
    t.ok('a session starting mid-update keeps its offline pack',
      live.after.caches.length > 0, JSON.stringify(live.after.caches));
    t.ok('and keeps its service worker', live.after.reg);
    t.eq('and the update is not silently skipped for the rest of the session',
      live.after.retryBlocked, false);

    /* And the SECOND window: nobody is training when the fetch returns, and the
       athlete taps Start inside the 400 ms before the teardown commits. That is
       the only path that reaches the committed guard, so without this case a
       mutant inverting it — or leaving the retry flag set — changes nothing any
       assertion can see. */
    const late = await pg.evaluate(async () => {
      try { sessionStorage.removeItem('cf_selfupd'); } catch (e) {}
      PLAYER = null;
      const before = (await caches.keys()).filter(k => /^coreforge-v/.test(k));
      window.fetchWithTimeout = async () =>
        ({ ok: true, status: 200, text: async () => "const APP_VERSION='99999';" });
      selfUpdate();                                   // not awaited
      await new Promise(r => setTimeout(r, 120));     // inside the commit window
      const flagMidway = !!sessionStorage.getItem('cf_selfupd');
      PLAYER = { i: 0, s: 0, phase: 'work', sess: {} };
      await new Promise(r => setTimeout(r, 900));
      const out = { before,
        after: (await caches.keys()).filter(k => /^coreforge-v/.test(k)),
        reg: !!(await navigator.serviceWorker.getRegistration('./')),
        flagMidway, retryBlocked: !!sessionStorage.getItem('cf_selfupd') };
      PLAYER = null;
      return out;
    });
    t.ok('guard: the update really had committed before the tap', late.flagMidway,
      JSON.stringify(late));
    t.ok('guard: there was still a pack at that moment', late.before.length > 0,
      JSON.stringify(late.before));
    t.ok('a tap inside the commit window still keeps the pack',
      late.after.length > 0, JSON.stringify(late.after));
    t.ok('and the worker', late.reg);
    t.eq('and the update is offered again rather than skipped for the session',
      late.retryBlocked, false);

    /* FLOOR — with nobody training the update must still go through, or the fix
       is a disable. The reload destroys the execution context, so the
       navigation IS the assertion. */
    const pg2 = await ctx.newPage();
    await pg2.goto(base, { waitUntil: 'domcontentloaded' });
    await pg2.waitForFunction(() => document.querySelector('.view.active'), null, { timeout: 20000 });
    await pg2.evaluate(() => navigator.serviceWorker.ready);
    await pg2.waitForTimeout(1200);
    let navigated = false;
    pg2.on('framenavigated', f => { if (f === pg2.mainFrame()) navigated = true; });
    await pg2.evaluate(() => {
      PLAYER = null; if (typeof INTV !== 'undefined') INTV = null;
      try { sessionStorage.removeItem('cf_selfupd'); } catch (e) {}
      window.fetchWithTimeout = async () =>
        ({ ok: true, status: 200, text: async () => "const APP_VERSION='99999';" });
      selfUpdate();
    }).catch(() => {});
    await pg2.waitForTimeout(2500);
    t.ok('FLOOR: with nobody training, the update still reloads', navigated);
    await pg2.close();
    await ctx.close();
  }

  srv.close();
  return t.finish([]);
}
