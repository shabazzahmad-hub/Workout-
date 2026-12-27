/* Suite 37 — v560: every coach in its own recorded voice, "surprise me" that is
   really a surprise, and the Microsoft voice gone.

     A  the recordings on disk: whole files, a voice of its own for every coach,
        his own speeches word for word, every exercise named and coached
     B  "surprise me" in Node: a year of workouts with the app closed between
        them, counted
     C  the page speaking: a recording when there is one, the phone's voice
        whenever there is not (missing, broken, slow, locked, offline), and never
        nothing
     D  one coach per exercise in every kind of workout, a new one for the next,
        and a coach picked by name left alone
     E  the retired voice: gone from the app, from a saved state, from the undo
        copies and from an old backup, with the food-photo key left where it was
     F  the service worker keeps a recording it has fetched, across versions
     G  every screen agrees: the number of voices is counted, never typed, and no
        tab, pop-up, player screen or legal page still describes the old voices */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import * as acorn from 'acorn';
import { chromium } from 'playwright';
import { serve, suite, seedAthlete, waitForBoot, ROOT } from './lib/harness.mjs';
import { SCREENS, SEED } from './34-round557.test.mjs';
import { block, folder, expected, readPack, render, voiceDir } from '../tools/voice-cast.mjs';

const wait = ms => new Promise(r => setTimeout(r, ms));
function pick(src, names) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest' });
  const want = new Set(names), out = [];
  for (const n of ast.body) {
    const ids = n.type === 'FunctionDeclaration' ? [n.id.name] : n.type === 'VariableDeclaration' ? n.declarations.map(d => d.id.name) : [];
    if (ids.some(i => want.has(i))) { out.push(src.slice(n.start, n.end)); ids.forEach(i => want.delete(i)); }
  }
  if (want.size) throw new Error('not found in source: ' + [...want].join(', '));
  return out.join('\n');
}

/* What the page is made to report: every line the phone's own voice was given, and
   every recording actually started. */
const LISTEN = () => {
  window.__said = []; window.__played = 0; window.__cut = 0;
  const start = AudioBufferSourceNode.prototype.start, stop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (...a) { if (this.buffer && this.buffer.sampleRate && this.__voice !== false && window.__counting) window.__played++; return start.apply(this, a); };
  AudioBufferSourceNode.prototype.stop = function (...a) { if (window.__counting) window.__cut++; return stop.apply(this, a); };
  const fake = { speaking: false, pending: false, paused: false, getVoices: () => [{ name: 'Daniel', lang: 'en-GB' }, { name: 'Samantha', lang: 'en-US' }],
    speak: u => { window.__said.push(u.text); }, cancel() {}, pause() {}, resume() {}, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
};

export default async function run() {
  const t = suite('v560 coach voices');
  const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const JS = SRC.slice(SRC.indexOf('<script>') + 8, SRC.lastIndexOf('</script>'));
  const SW = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const DIR = voiceDir(SRC), V = expected(SRC);
  /* v579: a phone never fetches a coach's m.bin again, so an exercise added later is recorded
     in full by EVERY coach, or some would read its name in the phone's own voice. */
  for (const k of ['sideplankraise', 'ytwraise'])
    t.eq('A0: every coach has recorded ' + k + ' in full', (BigInt('0x' + (V.cover['x-' + k] || '0')).toString(2).match(/1/g) || []).length, V.order.length);

  const { srv, port } = await serve(undefined, { voices: true });
  const base = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const newPage = async init => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const p = await c.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push('uncaught: ' + String(e).slice(0, 300)));
    await p.addInitScript(LISTEN); if (init) await p.addInitScript(init);
    await p.goto(base, { waitUntil: 'networkidle' }); await waitForBoot(p); return p;
  };
  const page = await newPage();
  await seedAthlete(page);
  const APP = await page.evaluate(() => ({
    coaches: COACHES.map(c => ({ id: c.id, name: c.name, lines: ['start', 'during', 'push', 'rest', 'done'].flatMap(k => c[k] || []) })),
    ex: Object.fromEntries(Object.entries(EX).map(([k, e]) => [k, [e.name, e.why, ...(e.cues || [])].filter(Boolean)])),
    flow: Object.fromEntries([...WARMUP_FLOW, ...COOLDOWN_FLOW, ...Object.values(WARMUP_JOINT_ADD), ...MOBILITY_FLOWS.flatMap(m => m.flow)].map(f => [voiceFlowKey(f), [f.n, f.cue].filter(Boolean)])),
  }));

  /* ===================== A. the recordings ===================== */
  t.eq('A1 the list in the page is the files on disk', block(SRC).text, render(V));
  t.eq('A2 every coach has a recorded voice', APP.coaches.map(c => c.id).filter(id => !V.order.includes(id)), []);
  t.eq('A3 no two coaches share one', new Set(V.order.map(id => V.sound[id].split('+').sort().join('+'))).size, APP.coaches.length);
  t.ok('A3 and they are both men and women', V.women.length >= 12 && V.order.length - V.women.length >= 12, V.women.length);
  /* A phone keeps a recording for good. One changed in place would go on being heard
     as it was, so a coach recorded again has a folder of his own and the old one is
     gone from the app and swept off the phone (v561). */
  const again = V.order.filter(id => folder(id) !== id);
  t.eq('A3 the coaches recorded again are read from their new folders', Object.keys(V.at).sort(), again.slice().sort());
  t.ok('A3 guard: there are such coaches', again.length >= 3, again);
  t.eq('A3 their old folders are not shipped', again.filter(id => fs.existsSync(path.join(ROOT, DIR, id))), []);
  t.eq('A3 and the worker is told to sweep them', again.filter(id => !(new RegExp("VOICE_RETIRED = \\[[^\\]]*'" + id + "'")).test(SW)), []);
  t.eq('A3 every folder belongs to a coach', fs.readdirSync(path.join(ROOT, DIR)).filter(d => !V.order.some(id => folder(id) === d)), []);
  const packs = {}, broken = [];
  for (const id of V.order) {
    packs[id] = {};
    for (const f of fs.readdirSync(path.join(ROOT, DIR, folder(id)))) {
      try { packs[id][f.replace('.bin', '')] = readPack(path.join(ROOT, DIR, folder(id), f)); } catch (e) { broken.push(String(e.message).slice(-120)); }
    }
  }
  t.eq('A4 every file is whole, with sound behind every line it lists', broken, []);
  /* The same bytes in two coaches' files would be one coach speaking as another. */
  const owner = new Map(), shared = new Set(); let clips = 0;
  for (const id of V.order) for (const f of Object.keys(packs[id])) {
    const b = fs.readFileSync(path.join(ROOT, DIR, folder(id), f + '.bin')), at = 8 + b.readUInt32LE(4);
    for (const [o, l] of Object.values(packs[id][f])) { clips++; const h = crypto.createHash('md5').update(b.subarray(at + o, at + o + l)).digest('hex'); if (owner.has(h) && owner.get(h) !== id) shared.add(id + '/' + f); owner.set(h, id); }
  }
  t.ok('A4 guard: the sound itself was compared', clips > 30000, clips);
  t.eq('A4 and no sound is in two coaches\' files', [...shared].slice(0, 8), []);
  const missing = APP.coaches.flatMap(c => c.lines.filter(l => !(packs[c.id] && packs[c.id].s && packs[c.id].s[l])).map(l => c.id + ': ' + l));
  t.ok('A5 guard: there are speeches to look for', APP.coaches.reduce((n, c) => n + c.lines.length, 0) > 1200, '');
  t.eq('A5 every coach has his own speeches, word for word', missing.slice(0, 8), []);
  const NUMS = [...Array(50)].flatMap((_, i) => [String(i + 1), (i + 1) + (i ? ' reps' : ' rep')]).concat([...Array(59)].map((_, i) => (i + 1) + (i ? ' seconds' : ' second')));
  t.eq('A6 and counts to fifty', V.order.filter(id => NUMS.some(n => !packs[id].n[n])), []);
  const lists = { ...Object.fromEntries(Object.entries(APP.ex).map(([k, v]) => ['x-' + k, v])), ...APP.flow };
  const stale = [], thin = [], unnamed = [];
  for (const k in lists) {
    const who = V.order.filter(id => packs[id][k]);
    if (who.length < 6 || !who.some(id => V.women.includes(id)) || !who.some(id => !V.women.includes(id))) thin.push(k + ' ' + who.length);
    who.forEach(id => lists[k].forEach(l => { if (!packs[id][k][l]) stale.push(id + '/' + k + ': ' + l); }));
    V.order.forEach(id => { if (!packs[id][k] && !((packs[id].m || {})[lists[k][0]])) unnamed.push(id + ': ' + lists[k][0]); });
  }
  t.ok('A7 guard: every exercise and stretch is in this count', Object.keys(lists).length > 200, Object.keys(lists).length);
  t.eq('A7 each is coached by at least six voices, men and women', thin.slice(0, 8), []);
  t.eq('A8 in the words the app shows today', stale.slice(0, 8), []);
  t.eq('A9 and every other coach can at least say its name', unnamed.slice(0, 8), []);
  t.eq('A10 the page and the worker read the same folder', (/const VOICE_DIR = '([^']+)'/.exec(SW) || [])[1], DIR);
  t.ok('A11 no recording is in the offline pack, so installing stays light', !/voice\/\d/.test(SW.slice(0, SW.indexOf('MEDIA_REV:BEGIN'))), '');

  /* ===================== B. a year of "surprise me" ===================== */
  {
    const code = pick(JS, ['COACH_QUEUE_KEY', 'AUTO_REST_OF', 'AUTO_KEEP_MS', 'AUTO_LOG', '_autoMap', '_autoAt', '_autoStale', 'coachQueue', '_saveCoachQ', '_autoClear',
      '_shuffledCoaches', 'dealCoach', '_autoId', 'rollAutoPersona', '_autoNow', '_autoFor', 'autoRoll', 'voiceAhead', 'precacheSession', 'voiceCovers']);
    /* The app's own calls, on a clock this test winds: a phone that sleeps between
       workouts is the point of half of these rules (v571). */
    let clock = Date.UTC(2027, 0, 1), disk = new Map();
    const Clock = class extends Date { static now() { return clock; } };
    const lib = new vm.Script('const COACHES=' + JSON.stringify(V.order.map(id => ({ id }))) + ',VOICE_ORDER=' + JSON.stringify(V.order) + ',VOICE_COVER=' + JSON.stringify(V.cover)
      + ',STATE={settings:{coach:"auto"}};let _vNow="";const _exKeyOf=x=>x||"",voicePrep=()=>{},currentPersona=()=>null;\n' + code
      + '\nglobalThis.app={start:k=>{autoRoll(k);return _autoId},rest:()=>{autoRoll("");return _autoId},next:voiceAhead,open:(l,same)=>precacheSession(l.map(k=>({exId:k})),same),covers:voiceCovers,deal:dealCoach,queue:coachQueue,rests:AUTO_REST_OF}');
    const boot = () => { const c = vm.createContext({ Math, Map, Date: Clock, JSON, Object, Array, String, parseInt, isFinite, STORE_KEY: 'x', _jsonSafe: JSON.parse,
      localStorage: { getItem: k => disk.has(k) ? disk.get(k) : null, setItem: (k, v) => disk.set(k, v) } });
      lib.runInContext(c); return c.app; };
    const MIN = 60000, keys = Object.keys(V.cover), some = n => { const a = [...keys], o = []; while (n--) o.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]); return o; };
    /* `shut` of all exercises are interrupted: the app is closed, for a minute or for
       most of an hour, and the workout picked up where it was left. */
    const live = (days, shut) => {
      const o = { seq: [], n: {}, split: 0, wrong: 0, firsts: new Set(), shuts: 0 };
      for (let day = 0; day < days; day++) {
        clock += 1440 * MIN; let app = boot(); const plan = some(14); app.open(plan);
        plan.forEach((k, i) => {
          const at = Math.random() < shut ? Math.floor(Math.random() * 3) : -1, heard = new Set();
          for (let set = 0; set < 3; set++) {
            if (set === at && (i || set)) { o.shuts++; clock += (Math.random() < 0.2 ? 50 : 1) * MIN; app = boot(); app.open(plan.slice(i), true); }
            heard.add(app.start(k)); if (plan[i + 1]) app.next(plan[i + 1]);   // the next one is dealt while this one trains
            clock += MIN; heard.add(app.rest()); clock += MIN;
          }
          const who = [...heard][0]; if (heard.size > 1) o.split++;
          if (!app.covers(who, k)) o.wrong++;
          if (!i) o.firsts.add(who);
          o.seq.push(who); o.n[who] = (o.n[who] || 0) + 1;
        });
      }
      o.twice = o.seq.filter((x, i) => x === o.seq[i - 1]).length;
      o.soon = o.seq.filter((x, i) => o.seq.slice(Math.max(0, i - 6), i).includes(x)).length;
      return o;
    };
    const { seq, n, split, wrong, firsts, twice, soon } = live(365, 0.03);
    const fair = seq.length / V.order.length, counts = V.order.map(id => n[id] || 0);
    t.eq('B1 one exercise keeps one coach through its sets', split, 0);
    t.eq('B2 never the same coach twice running', twice, 0);
    t.eq('B3 nor again within six exercises', soon, 0);
    t.ok('B4 over a year every coach comes up about as often as the next', Math.min(...counts) > fair * 0.85 && Math.max(...counts) < fair * 1.15, { fair, least: Math.min(...counts), most: Math.max(...counts) });
    t.ok('B5 closing the app does not restart the order: the day opens with anyone', firsts.size > V.order.length * 0.9, firsts.size);
    t.eq('B6 always someone who has recorded that exercise', wrong, 0);
    let longest = 0; const last = {}; seq.forEach((x, i) => { if (last[x] !== undefined) longest = Math.max(longest, i - last[x]); last[x] = i; });
    t.ok('B7 and nobody is left out for weeks', longest < V.order.length * 6, longest);
    /* a queue somebody mangled is dealt afresh rather than throwing */
    for (const junk of ['{', '[]', '{"q":["nobody",7,null],"r":"x"}']) {
      disk.set('x.coachQueue', junk); let who = null; try { who = boot().deal(''); } catch (e) {}
      t.ok('B8 a damaged queue still deals a real coach: ' + junk, V.order.includes(who), who);
    }

    /* CLOSED AND REOPENED (v571). The next exercise's coach is dealt while this one
       trains. That deal used to die with the page and leave its mark behind: the coach
       nobody heard sat in the resting list, a new one was dealt in his place, and an
       exercise with six coaches to choose from could be given one of the last six.
       Rare in a year of one-in-thirty closings, so here one exercise in three is. */
    const hard = live(730, 0.33), even = V.order.map(id => hard.n[id] || 0), mean = hard.seq.length / V.order.length;
    t.ok('B9 guard: the app really was closed, over and over', hard.shuts > 2500, hard.shuts);
    t.eq('B9 however often the app is closed, nobody comes back within six exercises', { soon: hard.soon, twice: hard.twice }, { soon: 0, twice: 0 });
    t.eq('B9 and an exercise keeps its coach through it, rests included', hard.split, 0);
    t.ok('B9 and everyone still gets the same share of the work', Math.min(...even) > mean * 0.95 && Math.max(...even) < mean * 1.05, { mean, least: Math.min(...even), most: Math.max(...even) });
    {
      disk = new Map(); const P = some(5); let app = boot(); app.open(P);
      const now = app.start(P[0]); app.next(P[1]); const ahead = JSON.parse(disk.get('x.coachQueue')).r.slice(-1)[0];
      clock += 5 * MIN; app = boot();
      t.eq('B10 reopened five minutes later, the rest goes on in the same voice', app.rest(), now);
      app.open(P, true);
      t.eq('B10 the exercise has the coach it had', app.start(P[0]), now);
      t.eq('B10 and the next has the one who was waiting for it', app.start(P[1]), ahead);
      app.next(P[2]); const waiting = app.queue().r.slice(-1)[0];
      clock += 1440 * MIN; app = boot(); app.open([P[3]]);
      const Q = app.queue();
      t.ok('B11 a new day: the coach who was dealt and never heard is not counted as heard', Q.r.slice(0, -1).indexOf(waiting) < 0, { waiting, r: Q.r });
      t.ok('B11 and is first in line', Q.r.slice(-1)[0] === waiting || Q.q[0] === waiting, { waiting, r: Q.r, q: Q.q.slice(0, 3) });
      t.ok('B11 while the ones who were heard still rest', Q.r.includes(now) && Q.r.includes(ahead), Q.r);
      disk = new Map(); app = boot(); const many = some(20); app.open(many.slice(0, 1));
      many.slice(0, 10).forEach(k => app.start(k)); const spoke = app.queue().r.slice(-app.rests); many.slice(10, 14).forEach(k => app.next(k));
      clock += 1440 * MIN; app = boot(); app.open([]);
      t.eq('B11 however many were waiting, the last eight heard are the eight who rest', app.queue().r.slice(-app.rests), spoke);
      for (const m of ['"x"', '[["' + P[0] + '","nobody",1],[7,"viking",1],null,"q",{}]', '{"a":1}']) {
        disk.set('x.coachQueue', '{"q":[],"r":[],"m":' + m + ',"at":' + clock + ',"now":"nobody"}'); let who = null; try { const a = boot(); a.next(P[0]); who = a.start(P[0]); } catch (e) { who = String(e); }
        t.ok('B12 a damaged workout in hand is dealt afresh: ' + m, V.order.includes(who), who);
      }
    }
  }

  /* ===================== C. a set is never silent ===================== */
  const OWN = APP.coaches.find(c => c.id === 'drill').lines[0];
  const say = (p, line, o = {}) => p.evaluate(async ([line, o]) => {
    STATE.settings.coach = o.coach || 'drill'; STATE.settings.voice = o.voice !== false; _vNow = o.key || '';
    stopSpeech(); _bt = null; window.__said = []; window.__played = 0; window.__counting = true;
    const took = coachSpeak(line); const t0 = performance.now(); let at = null, playing = false;
    while (performance.now() - t0 < (o.ms || 2500)) { await new Promise(r => setTimeout(r, 20));
      if (_rec) playing = true; if ((window.__played || window.__said.length) && at === null) { at = performance.now() - t0; if (!o.whole) break; } }
    window.__counting = false; const echo = voiceCmdEcho(); const r = { took, played: window.__played, said: window.__said.slice(), at, playing: playing || !!_rec, echo };
    stopSpeech(); r.after = !!_rec; return r;
  }, [line, o]);
  await page.evaluate(async () => { const a = audioCtx(); try { await a.resume(); } catch (e) {} });
  const st = await page.evaluate(() => audioCtx().state);
  t.eq('C0 guard: this browser can play sound', st, 'running');
  const c1 = await say(page, OWN);
  t.ok('C1 a coach\'s own line is his recording, not the phone', c1.played === 1 && !c1.said.length && c1.playing, c1);
  t.ok('C1 the microphone treats it as the coach talking', c1.echo, c1);
  t.ok('C1 and stopping it stops it', !c1.after, c1);
  const c2 = await say(page, 'Guided set. 13 reps. Get ready.');
  t.ok('C2 a line made of parts plays them all', c2.played === 3 && !c2.said.length, c2);
  const c2b = await say(page, 'Rest. 90 seconds.');
  t.ok('C2 ninety seconds is said as a minute and a half', c2b.played === 3 && !c2b.said.length, c2b);
  const push = APP.ex.pushup;
  const c3 = await say(page, 'Go! ' + push[1] + ' Controlled tempo. Lower for 3 seconds, then drive up. ' + push[2], { key: 'x-pushup' });
  t.ok('C3 a first-set line is recorded even where the coach borrows a voice', c3.played >= 3 && !c3.said.length, c3);
  const c4 = await say(page, 'Aim for 52 widgets today.');
  t.ok('C4 a line with no recording is the phone\'s, whole', c4.played === 0 && c4.said.length === 1 && c4.said[0] === 'Aim for 52 widgets today.', c4);
  const c5 = await say(page, OWN, { voice: false, ms: 700 });
  t.ok('C5 voice off is silence', !c5.played && !c5.said.length, c5);
  const c6 = await page.evaluate(async own => {
    STATE.settings.coach = 'drill'; STATE.settings.voice = true; window.__said = []; window.__played = 0; window.__counting = true;
    coachSpeak(own); await new Promise(r => setTimeout(r, 60)); const a = _rec; coachSpeak('12'); await new Promise(r => setTimeout(r, 200)); const b = _rec;
    coachSpeak('Aim for 52 widgets today.'); await new Promise(r => setTimeout(r, 60)); const o = { first: !!a, replaced: !!b && a !== b, phoneAlone: !_rec, said: window.__said.slice() };
    window.__counting = false; return o; }, OWN);
  t.ok('C6 a new line replaces the old one, whichever voice either has', c6.first && c6.replaced && c6.phoneAlone && c6.said.length === 1, c6);
  /* Every coach, one line each, through the real path: the file decodes and plays. */
  const all = await page.evaluate(async () => { const bad = [];
    for (const c of COACHES) { STATE.settings.coach = c.id; stopSpeech(); window.__said = []; coachSpeak(c.start[0]);
      const t0 = performance.now(); while (!_rec && !window.__said.length && performance.now() - t0 < 2500) await new Promise(r => setTimeout(r, 10));
      if (!_rec) bad.push(c.id); } stopSpeech(); return bad; });
  t.eq('C7 all of them speak in a recording', all, []);

  const faults = [
    ['the file is missing', r => r.fulfill({ status: 404, body: 'no' })],
    ['the phone is offline', r => r.abort()],
    ['the file is not a recording', r => r.fulfill({ status: 200, body: '<!doctype html><p>hello, not a voice pack at all</p>' })],
    ['the connection hangs', () => {}],
  ];
  for (const [what, how] of faults) {
    const p = await newPage(); await p.context().route('**/' + DIR + '**', how); await seedAthlete(p);
    await p.evaluate(async () => { try { await audioCtx().resume(); } catch (e) {} });
    const r = await say(p, OWN);
    t.ok('C8 when ' + what + ' the phone says the line', r.said.length === 1 && r.said[0] === OWN && !r.played, r);
    t.ok('C8 ... in time to matter', r.at !== null && r.at < 1600, r.at);
    t.eq('C8 ... with no error', p.errs, []);
    await p.context().close();
  }
  {
    const p = await newPage(() => { AudioContext.prototype.decodeAudioData = () => Promise.reject(new Error('cannot decode')); });
    await seedAthlete(p); const r = await say(p, OWN);
    t.ok('C9 a browser that cannot decode them still speaks', r.said[0] === OWN && !r.played, r); await p.context().close();
  }
  {
    const p = await newPage(() => { Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' }); });
    await seedAthlete(p); const r = await say(p, OWN);
    t.ok('C10 sound that will not unlock is the phone\'s voice too', r.said[0] === OWN && !r.played, r); await p.context().close();
  }

  /* ===================== D. one coach per exercise, everywhere ===================== */
  const d = await page.evaluate(async () => {
    const o = {}, who = () => currentPersona().id, key = () => _vNow;
    STATE.settings.coach = 'auto'; STATE.settings.voice = false;
    const groups = a => { const g = []; a.forEach(([k, w]) => { const l = g[g.length - 1]; if (l && l.k === k) l.w.add(w); else g.push({ k, w: new Set([w]) }); }); return g; };
    const judge = a => { const g = groups(a); return { n: g.length, split: g.filter(x => x.w.size > 1).length, same: g.filter((x, i) => i && [...x.w][0] === [...g[i - 1].w][0]).length }; };
    /* the guided player: every set and every rest of the day */
    openPlayer(); let log = [];
    for (let i = 0; i < PLAYER.items.length; i++) for (let s = 0; s < 3; s++) { PLAYER.i = i; PLAYER.s = s; plClear(); plEnterReady(); log.push([PLAYER.items[i].exId, who()]); plClear(); plEnterRest(30, 'set'); log.push([PLAYER.items[i].exId, who()]); }
    plClear(); o.player = judge(log); playerTeardown();
    /* intervals: rounds come back to the same exercise and find the same coach */
    log = []; startHiit('tabata'); { const seen = {}; let moved = 0;
      for (let i = 0; i < INTV.seq.length; i++) { ivStep(i); ivClear(); const st = INTV.seq[i]; if (st.type === 'work') { log.push([st.exId, who()]); if (seen[st.exId] && seen[st.exId] !== who()) moved++; seen[st.exId] = who(); } else log.push([log.length ? log[log.length - 1][0] : '', who()]); }
      o.hiit = judge(log); o.hiitMoved = moved; } hiitTeardown();
    /* a quick session, set by set */
    log = []; const q = QUICKIES[0]; QUICK_ID = q.id;
    q.items.forEach((it, i) => { for (let s = 1; s <= 2; s++) { quickPlay(i, s); stopTimer(); log.push([it.exId, who()]); } }); o.quick = judge(log); closeSheet();
    /* the warm-up: a new coach for each stretch, from the line that names it */
    log = []; const items = warmupFlow(); runFlow(items, 'Warm-up', 'red'); const tick = timer.tick; let guard = 0;
    while (timer && document.querySelector('#flowName') && document.querySelector('#flowName').textContent !== 'Done' && guard++ < 4000) { tick(); log.push([key(), who()]); }
    stopTimer(); closeSheet(); o.flow = judge(log); o.stretches = items.length;
    /* a coach picked by name stays */
    STATE.settings.coach = 'viking'; const fixed = new Set(); Object.keys(EX).slice(0, 12).forEach(k => { autoRoll(k); fixed.add(who()); }); o.fixed = [...fixed];
    /* and where he has no recording of the exercise, a man is helped by a man and a woman by a woman */
    o.standIn = Object.keys(VOICE_COVER).flatMap(k => ['viking', 'femdrill'].map(id => [id, voiceStandIn(id, k)])).filter(([id, s]) => s && VOICE_WOMEN.includes(id) !== VOICE_WOMEN.includes(s)).length;
    STATE.settings.coach = 'auto'; STATE.settings.voice = true; o.queue = localStorage.getItem(COACH_QUEUE_KEY); return o;
  });
  const good = r => r.n > 3 && r.split === 0 && r.same === 0;
  t.ok('D1 guided workout: one coach per exercise, a new one for the next', good(d.player), d.player);
  t.ok('D2 intervals: the same, and a round that comes back finds the same coach', good(d.hiit) && d.hiitMoved === 0, d.hiit);
  t.ok('D3 a quick session: the same', d.quick.n > 2 && !d.quick.split && !d.quick.same, d.quick);
  t.ok('D4 the warm-up: a new coach for each stretch', good(d.flow) && d.flow.n === d.stretches, d.flow);
  t.eq('D5 a coach picked by name is the only one heard', d.fixed, ['viking']);
  t.eq('D6 and is helped only by a voice of the same kind', d.standIn, 0);
  await page.reload({ waitUntil: 'networkidle' }); await waitForBoot(page);
  const d2 = await page.evaluate(q0 => { const Q = coachQueue(), was = JSON.parse(q0); const o = { same: Q.q.length > 0 && JSON.stringify([Q.q, Q.r]) === JSON.stringify([was.q, was.r]) };
    STATE.settings.coach = 'auto'; const next = dealCoach(''); o.fresh = !was.r.slice(-AUTO_REST_OF).includes(next);
    doRestart(); o.afterRestart = JSON.stringify(coachQueue().r).includes(next); o.stillDeals = !!currentPersona(); return o; }, d.queue);
  t.ok('D7 closing and opening the app carries the order on', d2.same && d2.fresh, d2);
  t.ok('D8 and so does restarting from Day 1', d2.afterRestart && d2.stillDeals, d2);
  t.eq('no page errors', page.errs, []);
  /* The phone closes the app in the middle of the third exercise (v571). "Pick up where
     I left off" opened at the first exercise and moved the pointer afterwards, so its
     name and photo stayed on screen and the coach changed. */
  {
    const p = await newPage(); await seedAthlete(p);
    const shown = () => { const m = PLAYER.items[PLAYER.i], x = PLAYER.items[PLAYER.i + 1]; return { i: PLAYER.i, coach: currentPersona().id, next: _autoFor(_exKeyOf(x.exId)), named: document.querySelector('#plBody .pl-name').textContent === EX[m.exId].name, first: m.exId === PLAYER.items[0].exId }; };
    const was = await p.evaluate(async src => {
      STATE.settings.coach = 'auto'; STATE.settings.voice = false; openPlayer(); PLAYER.i = 2; PLAYER.setsDone = 5; plEnterReady(); plEnterWork(); save();
      await new Promise(r => setTimeout(r, 300)); return Object.assign(eval('(' + src + ')')(), { crumb: STATE._plResume && STATE._plResume.i }); }, shown.toString());
    t.ok('D9 guard: the third exercise was under way', was.crumb === 2 && was.named && !was.first, was);
    await p.reload({ waitUntil: 'networkidle' }); await waitForBoot(p);
    const is = await p.evaluate(async src => { resumeSession(); const now = eval('(' + src + ')')(); const o = Object.assign(now, { sets: PLAYER.setsDone, phase: PLAYER.phase, running: !!PLAYER.tid });
      plClear(); plEnterWork(); o.work = PLAYER.phase; o.workNamed = document.querySelector('#plBody .pl-name').textContent === EX[PLAYER.items[2].exId].name; playerTeardown(); return o; }, shown.toString());
    t.ok('D9 picked up again, the screen names the exercise they stopped on', is.i === 2 && is.named && is.workNamed && is.sets === 5, is);
    t.ok('D9 it counts them in and starts', is.phase === 'ready' && is.running && is.work === 'work', is);
    t.eq('D9 with the coach they had, and the next one still waiting', [is.coach, is.next], [was.coach, was.next]);
    const fresh = await p.evaluate(() => { openPlayer(); const o = { i: PLAYER.i, sets: PLAYER.setsDone }; playerTeardown(); return o; });
    t.eq('D9 a workout started afresh still starts at the first exercise', fresh, { i: 0, sets: 0 });
    const gone = await p.evaluate(() => { openPlayer(); playerTeardown(); const a = JSON.parse(localStorage.getItem(COACH_QUEUE_KEY)).m.length; clearTabScratch(); return [a > 0, JSON.parse(localStorage.getItem(COACH_QUEUE_KEY)).m.length]; });
    t.eq('D10 erasing everything leaves no list of exercises beside the queue', gone, [true, 0]);
    t.eq('D9 no page errors', p.errs, []);
    await p.context().close();
  }

  /* ===================== E. the retired voice ===================== */
  for (const [f, s] of [['index.html', SRC], ['sw.js', SW], ['privacy.html', fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8')], ['terms.html', fs.readFileSync(path.join(ROOT, 'terms.html'), 'utf8')]]) {
    const left = (s.match(/[^\n]*(?:azure|cognitiveservices|aka\.ms|speechSDK|premium|neural)[^\n]*/gi) || []).filter(l => !/\['neuralOn','azureKey','azureRegion'\]|\(neuralOn\|azureKey\|azureRegion\)/.test(l));
    t.eq('E1 nothing of it is left in ' + f, left.map(l => l.trim().slice(0, 120)), []);
  }
  {
    const p = await newPage(); await seedAthlete(p);
    await p.evaluate(() => {
      normalizeState(); delete STATE._dataRepaired;   // a state the app itself wrote, so the retired fields are the only thing wrong with it
      const s = JSON.parse(JSON.stringify(STATE)); Object.assign(s.settings, { neuralOn: true, azureKey: 'AZ-OLD-KEY', azureRegion: 'eastus', foodAiKey: 'GEM-KEEP' });
      const j = JSON.stringify(s); window.__old = j;
      window.addEventListener('pagehide', () => { localStorage.setItem(STORE_KEY, j); localStorage.setItem(PREIMPORT_KEY, j); localStorage.setItem(CROSSTAB_KEY, j); });
    });
    await p.evaluate(async () => { try { await idbPut(STORE_KEY, null); } catch (e) {} });
    await p.reload({ waitUntil: 'networkidle' }); await waitForBoot(p); await wait(600);
    const e = await p.evaluate(async () => {
      const ls = Object.keys(localStorage).map(k => localStorage.getItem(k)).join('\n'); let idbText = '';
      try { idbText = JSON.stringify(await idbGet(STORE_KEY)) || ''; } catch (e) {}
      go('guide'); return { ls: /AZ-OLD-KEY|neuralOn/.test(ls), idb: /AZ-OLD-KEY|neuralOn/.test(idbText), food: STATE.settings.foodAiKey, name: STATE.profile.name,
        flagged: !!STATE._dataRepaired, undo: hasPreImportSnapshot(),
        set: document.querySelector('#v-guide').innerText, note: !!document.querySelector('#coachVoiceNote') }; });
    t.ok('E2 opening the app takes the old key off this phone, copies included', !e.ls && !e.idb, e);
    t.ok('E2 and leaves the food-photo key and the athlete alone', e.food === 'GEM-KEEP' && e.name === 'Test Athlete' && e.undo, { food: e.food, name: e.name, undo: e.undo });
    t.ok('E2 without telling them their data was damaged', !e.flagged, e.flagged);
    t.ok('E3 Settings offers no key for it, and explains the coaches', !/azure|premium|speech key/i.test(e.set) && e.note, '');
    const im = await p.evaluate(async () => {
      const kc = window.confirm; window.confirm = () => true; const s = JSON.parse(JSON.stringify(STATE));
      Object.assign(s.settings, { neuralOn: true, azureKey: 'AZ-FILE', azureRegion: 'westeurope', coach: 'spartan' }); delete s.settings.foodAiKey; s.profile.name = 'From Backup'; s.prs = { pushup: 41 };
      importData({ target: { files: [new File([JSON.stringify(s)], 'b.json', { type: 'application/json' })] } });
      for (let i = 0; i < 60 && STATE.profile.name !== 'From Backup'; i++) await new Promise(r => setTimeout(r, 60));
      await new Promise(r => setTimeout(r, 300)); window.confirm = kc;
      return { name: STATE.profile.name, pr: STATE.prs.pushup, coach: STATE.settings.coach, food: STATE.settings.foodAiKey, had: ['neuralOn', 'azureKey', 'azureRegion'].filter(k => k in STATE.settings), ls: Object.keys(localStorage).some(k => /AZ-FILE/.test(localStorage.getItem(k))) }; });
    t.ok('E4 an old backup still restores', im.name === 'From Backup' && im.pr === 41 && im.coach === 'spartan', im);
    t.ok('E4 without bringing the old voice back, or losing the food-photo key', !im.had.length && !im.ls && im.food === 'GEM-KEEP', im);
    /* The privacy page says what a reset leaves behind, so it is held to it. */
    const rs = await p.evaluate(() => { window.confirm = () => true; STATE.settings.azureKey = 'AZ-LATE'; hardReset();
      return { food: STATE.settings.foodAiKey, old: 'azureKey' in STATE.settings, copy: localStorage.getItem(ERASED_KEY) || '', name: STATE.profile.name }; });
    const pol = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
    t.ok('E5 a reset keeps the food-photo key and nothing of the old voice', rs.food === 'GEM-KEEP' && !rs.old && rs.name === '', { food: rs.food, old: rs.old });
    t.ok('E5 and neither key is in the undo copy', rs.copy.length > 500 && !/GEM-KEEP|AZ-LATE/.test(rs.copy), rs.copy.length);
    t.ok('E5 which is what the privacy page says', /API key stays after a reset/.test(pol) && /not part of the undo copy/.test(pol), '');
    t.eq('E no page errors', p.errs, []);
    await p.context().close();
  }

  /* ===================== G. every screen says the same thing ===================== */
  {
    /* Mr Shabazz, from Settings on his own phone, Dec 23, 2026: "it should not be 5
       voices, it is now actually 44 voices ... look at the app completed and ensure
       everything synchronizes and reflects the changes". */
    const STALE = /deepest available|different voices in use|\bvoices? in use\b|every coach (is using|uses) one voice|each coach keeps its own voice|give one coach its own voice|which voices is this phone using|premium (ai )?voice|\bneural\b|\bazure\b|allure|microsoft voice|speech key|\bpersonas?\b.*\b(16|38)\b|\(rotates\)|none of them is a real person|API keys stay|All four off/i;
    const counts = txt => [...txt.matchAll(/\b(\d+)\s+(?:different |recorded |coach )?(voices|coaches)\b(?! on this phone)/gi)].map(m => m[0]);
    const N = APP.coaches.length, p = await newPage(() => { window.confirm = () => true; });
    await seedAthlete(p); await p.evaluate(SEED);
    const app = await p.evaluate(() => ({ n: castVoices(), names: COACHES.map(c => castVoiceName(c.id)), women: COACHES.filter(c => VOICE_WOMEN.includes(c.id)).map(c => castVoiceName(c.id)) }));
    t.eq('G1 the cast really is one voice for each coach', app.n, N);
    t.eq('G1 and each is described by the accent its maker gives it', app.names.filter(x => !/^(American|British|Canadian|Australian|Spanish|Hindi|Italian|Japanese|Brazilian Portuguese)( and (American|British|Japanese))? (man|woman)( · blend of two voices)?$/.test(x)), []);
    t.eq('G1 a woman is called a woman, a man a man', app.women.length === V.women.length && app.women.every(x => / woman/.test(x)) && app.names.filter(x => / woman/.test(x)).length === V.women.length, true);
    await p.evaluate(SCREENS);
    const seen = await p.evaluate(async () => {
      const out = [];
      for (const [name, sel, open, close] of window.__screens) {
        let words = '', err = '';
        try { await open(); await new Promise(r => setTimeout(r, 60)); document.querySelectorAll('details').forEach(d => { d.open = true; });
          const el = document.querySelector(sel); words = el.innerText + ' ' + [...el.querySelectorAll('[aria-label],[placeholder],option')].map(e => (e.getAttribute('aria-label') || '') + ' ' + (e.placeholder || '') + ' ' + (e.tagName === 'OPTION' ? e.textContent : '')).join(' \n '); } catch (e) { err = String(e).slice(0, 200); }
        try { if (close) await close(); } catch (e) {}
        out.push({ name, words, err });
      }
      return out;
    });
    t.ok('G2 guard: every tab, pop-up and player screen was read', seen.length > 40 && seen.every(x => !x.err && x.words.length > 8), seen.filter(x => x.err || x.words.length <= 8).map(x => x.name + ' ' + x.err));
    t.eq('G2 none of them still describes the old voices', seen.filter(x => STALE.test(x.words)).map(x => x.name + ': ' + (STALE.exec(x.words) || [])[0]), []);
    const wrong = seen.flatMap(x => counts(x.words).filter(c => parseInt(c, 10) !== N).map(c => x.name + ': ' + c));
    t.eq('G2 and every count of voices or coaches is the real one', wrong, []);
    const set = (seen.find(x => x.name === 'Settings') || { words: '' }).words.replace(/\s+/g, ' ');
    t.ok('G3 Settings says how many voices there are', set.includes(`${N} different voices across ${N} coaches, one for each`), set.slice(set.indexOf('Coach voices'), set.indexOf('Coach voices') + 300));

    /* A phone set up before this version: a voice picked for everybody, one for a
       single coach, and the retired switch still on. */
    const old = await p.evaluate(async () => {
      COACH_VOICES = [{ name: 'Daniel', lang: 'en-GB' }, { name: 'Samantha', lang: 'en-US' }];
      Object.assign(STATE.settings, { voiceName: 'Samantha', coachVoices: { marine: 'Daniel' }, coach: 'marine' });
      go('guide'); const set = document.querySelector('#v-guide').innerText;
      const c = audioCtx(); try { await c.resume(); } catch (e) {}
      openCast(); const rows = document.querySelectorAll('#castRows [data-cast]').length, heard = [];
      for (const id of ['marine', 'femdrill', 'strongman']) {
        window.__counting = true; window.__played = 0; window.__said = [];
        document.querySelector(`#castRows [data-cast="${id}"] button`).click();
        for (let i = 0; i < 80 && !window.__played && !window.__said.length; i++) await new Promise(r => setTimeout(r, 50));
        heard.push([id, window.__played > 0, window.__said.length]); window.__counting = false; stopSpeech();
      }
      const kept = STATE.settings.coach; closeSheet();
      return { rows, heard, set, kept };
    });
    t.eq('G4 the list has every coach on it', old.rows, N);
    t.eq('G4 and each button plays that coach\'s recording, even on a phone with an old voice picked', old.heard, [['marine', true, 0], ['femdrill', true, 0], ['strongman', true, 0]]);
    t.eq('G4 listening does not change the coach you train with', old.kept, 'marine');
    t.ok('G4 the old pick is called what it is now, the backup', /same backup voice/.test(old.set) && old.set.includes(`${N} different voices`), '');
    /* The Canadian and Australian voices come from VCTK, whose licence asks for a credit
       wherever they are used: makers, source, licence, and that it was changed. */
    const cr = await p.evaluate(() => { openCast(); const el = document.querySelector('#voiceCredit'), rows = Object.fromEntries([...document.querySelectorAll('#castRows [data-cast]')].map(r => [r.dataset.cast, r.innerText]));
      const o = { txt: el ? el.innerText : '', links: el ? [...el.querySelectorAll('a')].map(a => a.href) : [], rows, sounds: VOICE_SOUND }; closeSheet(); return o; });
    const credited = x => /CSTR VCTK Corpus/.test(x) && /Yamagishi/.test(x) && /Veaux/.test(x) && /MacDonald/.test(x) && /University of Edinburgh/.test(x) && /changed/i.test(x);
    const LINKS = ['https://doi.org/10.7488/ds/2645', 'https://creativecommons.org/licenses/by/4.0/'], pv = fs.readFileSync(path.join(ROOT, 'privacy.html'), 'utf8');
    t.eq('G6 the Canadian and the two Australians are named as such', ['canarmy', 'strongman', 'wrestle'].map(id => (/(Canadian|Australian) (man|woman)/.exec(cr.rows[id]) || [])[0]), ['Canadian woman', 'Australian man', 'Australian man']);
    t.eq('G6 and nobody else is', Object.keys(cr.sounds).filter(id => /^[cu]/.test(cr.sounds[id])).sort(), ['canarmy', 'strongman', 'wrestle']);
    t.ok('G6 their makers are credited beside them', credited(cr.txt) && LINKS.every(l => cr.links.includes(l)), cr);
    t.ok('G6 and on the privacy page', credited(pv.replace(/<[^>]+>/g, ' ')) && LINKS.every(l => pv.includes(l)), '');
    t.eq('G no page errors', p.errs, []);
    await p.context().close();

    /* The words that no screen happened to be showing: every string in the source. */
    const words = [...acorn.tokenizer(JS, { ecmaVersion: 'latest' })].filter(k => k.type.label === 'string' || k.type.label === 'template').map(k => String(k.value).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    t.ok('G5 guard: the strings were read', words.length > 5000, words.length);
    t.eq('G5 none describes the old voices', words.filter(w => STALE.test(w) && w.length > 12).map(w => w.slice(0, 120)), []);
    t.eq('G5 and no count of voices or coaches is typed by hand', words.flatMap(w => counts(w)), []);
    const pages = ['privacy.html', 'terms.html'].flatMap(f => { const x = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); return [STALE.test(x.replace(/Microsoft voice, which earlier versions could save/, '')) ? f : '', ...counts(x).filter(c => parseInt(c, 10) !== N)].filter(Boolean); });
    t.eq('G5 nor do the legal pages', pages, []);
  }
  const failedApp = t.finish([]);
  await browser.close();

  /* ===================== F. the service worker ===================== */
  const g = suite('v560 recordings are kept');
  const ctx = await chromium.launchPersistentContext('', { serviceWorkers: 'allow', viewport: { width: 390, height: 844 } });
  const pg = ctx.pages()[0] || await ctx.newPage();
  await pg.goto(base + 'privacy.html', { waitUntil: 'domcontentloaded' });
  const url = DIR + 'drill/s.bin', at = '/' + url;
  await pg.evaluate(async () => {
    const old = await caches.open('coreforge-voice-1'); await old.put('./voice/0/drill/s.bin', new Response('old'));
    await old.put('./' + 'voice/1/strongman/s.bin', new Response('retired')); const other = await caches.open('otherapp-v1'); await other.put('./voice/0/x.bin', new Response('theirs'));
    await navigator.serviceWorker.register('./sw.js'); const reg = await navigator.serviceWorker.ready, w = reg.active;
    if (w.state !== 'activated') await new Promise(r => { w.addEventListener('statechange', () => w.state === 'activated' && r()); setTimeout(r, 15000); });
    if (!navigator.serviceWorker.controller) await new Promise(r => { navigator.serviceWorker.addEventListener('controllerchange', r); setTimeout(r, 5000); });
  });
  const h0 = srv.hits(at);
  const f1 = await pg.evaluate(async u => { const n = []; for (let i = 0; i < 3; i++) { const r = await fetch(u); n.push((await r.arrayBuffer()).byteLength); await new Promise(z => setTimeout(z, 250)); }
    const keys = await caches.keys(), v = await (await caches.open('coreforge-voice-1')).keys(); let ver = 0;
    for (const k of keys) if (/^coreforge-v\d+$/.test(k)) ver += (await (await caches.open(k)).keys()).filter(q => /\/voice\//.test(q.url)).length;
    return { n, held: v.map(q => new URL(q.url).pathname), ver, theirs: !!(await (await caches.open('otherapp-v1')).match('./voice/0/x.bin')) }; }, './' + url);
  g.eq('F1 a recording is downloaded once', srv.hits(at) - h0, 1);
  g.ok('F1 and is the whole file every time', f1.n.every(n => n === fs.statSync(path.join(ROOT, url)).size), f1.n);
  g.eq('F2 it is kept outside the version, so an update keeps it', [f1.held, f1.ver], [[at], 0]);
  g.ok('F2 recordings from a retired folder went, another app\'s did not', !f1.held.some(p => /voice\/0|voice\/1\/strongman\//.test(p)) && f1.theirs, f1);
  srv.fail500('s.bin');
  const f3 = await pg.evaluate(async ([a, b]) => { const r = await fetch(a), q = await fetch(b); return [r.status, q.status, !!(await (await caches.open('coreforge-voice-1')).match(b))]; }, ['./' + url, './' + DIR + 'viking/s.bin']);
  srv.failClear();
  g.eq('F3 a server error reaches the page as one and is never kept, while a kept file still answers', f3, [200, 500, false]);
  const failedSw = g.finish([]);
  await ctx.close();
  srv.close();
  return failedApp + failedSw;
}
