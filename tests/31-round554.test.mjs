/* Suite 31 — the workout music: Steel March (v556, the default), Iron Drums
   and High Ground (v554).

     A  the tracks themselves, in Node: every voice they schedule is playable,
        every bar has drums, and a phone is never asked for too many at once
     B  the tracks as SOUND, in a real browser: rendered offline at full volume
        they do not clip, are not silent, and loop without a jump
     C  the choice: Settings, storage, tempo per track, repair, backup, restart
     D  playing: the chosen track is the one a session starts, a preview never
        outlives its time or takes over a session, and the volume, the duck
        under the coach and the stop are shared by all three */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as acorn from 'acorn';
import { serve, launch, suite, seedAthlete, ROOT } from './lib/harness.mjs';

const TRACK_CODE = ['_kitBuf', 'kitMake', 'kTone', 'kNoise', 'kHz', 'kWarDrum', 'kFieldSnare', 'kRoll', 'kBrass',
  'IRON', 'ironStart', 'ironStep', 'HIGH', 'highStart', 'highStep',
  'kAmp', 'kPower', 'kAnvil', 'kBoot', 'STEEL', 'steelStart', 'steelStep', 'BEAT_TRACKS'];
function pick(src, names) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest' });
  const want = new Set(names), out = [];
  for (const n of ast.body) {
    const id = n.type === 'FunctionDeclaration' ? n.id.name : n.type === 'VariableDeclaration' ? n.declarations[0].id.name : null;
    if (id && want.has(id)) { out.push(src.slice(n.start, n.end)); want.delete(id); }
  }
  if (want.size) throw new Error('not found in source: ' + [...want].join(', '));
  return out.join('\n');
}

export default async function run() {
  const t = suite('workout music');
  const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const JS = SRC.slice(SRC.indexOf('<script>') + 8, SRC.lastIndexOf('</script>'));

  /* ===================== A. every scheduled voice, in Node ===================== */
  {
    const bad = [], voices = [];
    const num = (v, what) => { if (typeof v !== 'number' || !Number.isFinite(v)) bad.push(what + '=' + v); return v; };
    const param = (what, positive) => ({
      set value(v) { num(v, what); },
      setValueAtTime(v, at) { num(v, what); num(at, what + ' time'); if (positive && v <= 0) bad.push(what + ' set to ' + v); },
      linearRampToValueAtTime(v, at) { num(v, what); num(at, what + ' time'); },
      /* A ramp to zero or below throws in a browser and takes the step with it. */
      exponentialRampToValueAtTime(v, at) { num(v, what); num(at, what + ' time'); if (!(v > 0)) bad.push(what + ' exp ramp to ' + v); },
    });
    const node = extra => Object.assign({ connect() {}, disconnect() {} }, extra);
    const src = extra => { const n = node(Object.assign({ start(at) { n.t0 = num(at, 'start'); }, stop(at) { num(at, 'stop'); if (!(at > n.t0)) bad.push('stops before it starts'); voices.push([n.t0, at]); } }, extra)); return n; };
    const ac = { sampleRate: 8000, currentTime: 0,
      createGain: () => node({ gain: param('gain') }), createConvolver: () => node({}), createWaveShaper: () => node({}),
      createBiquadFilter: () => node({ frequency: param('filter', true), Q: param('Q') }),
      createOscillator: () => src({ frequency: param('pitch', true), detune: param('detune') }),
      createBufferSource: () => src({}),
      createBuffer: (c, n) => { const d = Array.from({ length: c }, () => new Float32Array(n)); return { getChannelData: i => d[i] }; } };
    const ctx = vm.createContext({ Math, Float32Array, Object });
    vm.runInContext(pick(JS, TRACK_CODE) + '\nthis.T=BEAT_TRACKS;this.K=kitMake;', ctx);
    t.eq('three tracks, Steel March first', ctx.T.map(x => x.id), ['steel', 'iron', 'high']);
    for (const tk of ctx.T) {
      /* The fastest tempo is the most crowded, so that is the one counted. */
      const sd = 60 / 110 / 4; voices.length = 0; bad.length = 0;
      const K = ctx.K(ac, node({})); tk.start(K);
      const perBar = [];
      for (let b = 0; b < 32; b++) { const n0 = voices.length; for (let s = 0; s < 16; s++) tk.step(K, s, b, 1 + (b * 16 + s) * sd, sd); perBar.push(voices.length - n0); }
      t.eq(tk.name + ': every note it schedules is playable', [...new Set(bad)], []);
      t.ok(tk.name + ': guard, every one of its bars plays something', perBar.every(n => n > 15), perBar);
      t.eq(tk.name + ': the second time round is the same tune', perBar.slice(0, 16), perBar.slice(16));
      const ev = voices.flatMap(([a, z]) => [[a, 1], [z, -1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
      let now = 0, most = 0; for (const [, d] of ev) { now += d; most = Math.max(most, now); }
      t.ok(tk.name + ': never more than 60 voices sounding at once', most > 5 && most <= 60, most);
      t.ok(tk.name + ': its presets sit inside the tempo band and one is as written', tk.presets.every(p => p[0] >= 60 && p[0] <= 110) && tk.presets.some(p => p[0] === tk.tempo), tk.presets);
    }
  }

  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await seedAthlete(page);

  /* ===================== B. what they sound like, measured ===================== */
  for (const id of ['steel', 'iron', 'high']) {
    const r = await page.evaluate(async id => {
      const tk = beatTrack(id), sd = 60 / tk.tempo / 4, bar = sd * 16, SR = 44100, keep = _kitBuf;
      const loop = bar * 16, ac = new OfflineAudioContext(2, Math.ceil((loop + bar * 2) * SR), SR);
      const master = ac.createGain(); master.gain.value = 1 * 0.9; master.connect(ac.destination);   // the slider at 100%
      const out = ac.createGain(); out.connect(master);
      /* The drums and the hall are made of Math.random() noise, so the peak moves
         with it: measured over 14, 5 and 5 different noises, Steel March 0.80 to 0.95,
         Iron Drums 0.74 to 0.88, High Ground 0.94 to 1.09. Two releases that had not
         touched the music stopped here (v558), on 1.052 and 1.089. A fixed noise
         makes this a check of the notes and the levels, which are what a change can
         break. At its worst High Ground had two samples over full scale. */
      const rnd = Math.random; let q = 1;
      Math.random = () => { q = (q + 0x6D2B79F5) | 0; let x = Math.imul(q ^ (q >>> 15), 1 | q); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
      /* Held through the steps too: every drum hit starts its noise at a random
         point. With only the kit held, "fixed noise" still read 0.92 to 1.06, and
         v575, which touched no music, stopped here on 1.056. */
      try {
        const K = kitMake(ac, out); tk.start(K);
        for (let i = 0; i < 16 * 18; i++) tk.step(K, i % 16, Math.floor(i / 16), i * sd, sd);
      } finally { Math.random = rnd; }
      const buf = await ac.startRendering(); _kitBuf = keep;
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      let peak = 0, dc = 0; for (let i = 0; i < L.length; i++) { peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); dc += L[i]; }
      const rms = []; for (let b = 0; b < 16; b++) { let s = 0; const a = Math.floor(b * bar * SR), z = Math.floor((b + 1) * bar * SR); for (let i = a; i < z; i++) s += L[i] * L[i]; rms.push(+(20 * Math.log10(Math.sqrt(s / (z - a)))).toFixed(1)); }
      const at = Math.round(loop * SR); let step = 0; for (let i = at - 3; i < at + 3; i++) step = Math.max(step, Math.abs(L[i + 1] - L[i]));
      return { peak: +peak.toFixed(3), dc: dc / L.length, rms, step };
    }, id);
    if (process.env.CI) console.log('    ' + id + ' peak at 100% volume, fixed noise: ' + r.peak);
    t.ok(id + ': the full mix at 100% volume does not clip', r.peak > 0.4 && r.peak <= 1.05, r);
    t.ok(id + ': no bar is silent or jumps out', Math.min(...r.rms) > -30 && Math.max(...r.rms) - Math.min(...r.rms) < 5, r);
    t.ok(id + ': the loop point has no jump', r.step < 0.12 && Math.abs(r.dc) < 0.01, r);
  }

  /* ===================== C. the choice ===================== */
  {
    const r = await page.evaluate(async () => {
      const o = {}, V = () => document.querySelector('#v-guide'), S = STATE.settings;
      S.beat = true; delete S.beatTrack; delete S.trackTempo;
      /* A phone that trained to the old lo-fi beat, at a speed of its own. The
         beat is gone, its speed must not slow the track that replaced it, and
         the athlete must not be told their data was damaged. */
      S.beatTempo = 70; delete STATE._dataRepaired; normalizeState(); S.beatTempo = 70;
      const was = JSON.stringify(STATE); normalizeState(); o.moved = [beatTrackPref(), beatTempoPref(), 'beatTempo' in S];
      o.falseAlarm = _normTouchedExisting(JSON.parse(was), STATE, true);
      const real = JSON.parse(was); real.settings.gone = 1; o.realAlarm = _normTouchedExisting(real, STATE, true);
      o.absent = !('beatTrack' in S) && !('trackTempo' in S);
      go('guide'); render(); clearTimeout(loadCoachVoices._t);
      const chips = () => [...V().querySelectorAll('[data-beat-track]')];
      /* The three choices are one named group and every one says whether it is
         on; a Preview button is an action, so it carries no such state. */
      const grp = V().querySelector('[role="group"][aria-label="Music track"]');
      o.group = [grp ? grp.querySelectorAll('[aria-pressed]').length : 0, V().querySelectorAll('[data-beat-prev][aria-pressed]').length];
      const onNow = () => chips().filter(c => c.classList.contains('on') && c.getAttribute('aria-pressed') === 'true').map(c => c.dataset.beatTrack);
      o.shown = chips().map(c => c.querySelector('b').textContent); o.previews = V().querySelectorAll('[data-beat-prev]').length;
      o.first = onNow(); o.label = document.querySelector('#beatTempoLbl').textContent;
      const rows = chips().map(c => c.getBoundingClientRect()); o.fits = rows.every(b => b.width > 120 && b.height >= 30) && document.documentElement.scrollWidth <= innerWidth;
      chips()[1].click(); o.iron = onNow(); o.ironStored = STATE.settings.beatTrack; o.ironLabel = document.querySelector('#beatTempoLbl').textContent;
      setBeatTempo(92); o.ironTempo = beatTempoPref(); o.steelTempo = beatTempoPref('steel');
      chips()[2].click(); o.high = onNow(); o.highTempo = beatTempoPref(); o.highLabel = document.querySelector('#beatTempoLbl').textContent;
      o.tempoName = /High Ground tempo/.test(V().textContent);
      normalizeState(); o.kept = [STATE.settings.beatTrack, STATE.settings.trackTempo.iron];
      /* A backup and a restart both have to carry it. */
      const bk = JSON.parse((await buildBackup()).json); o.inBackup = [bk.settings.beatTrack, bk.settings.trackTempo.iron];
      doRestart(true); o.afterRestart = [STATE.settings.beatTrack, beatTempoPref('iron')];
      STATE.settings.beatTrack = 'polka'; STATE.settings.trackTempo = { iron: 9999, high: 'x', polka: 80 };
      o.junkRead = [beatTrackPref(), beatTempoPref('iron')];
      normalizeState(); o.junk = ['beatTrack' in STATE.settings, JSON.stringify(STATE.settings.trackTempo)];
      STATE.settings.trackTempo = [1]; normalizeState(); o.junkArr = 'trackTempo' in STATE.settings;
      setBeatTrack('polka'); o.refused = 'beatTrack' in STATE.settings;
      setBeatTrack('iron'); setBeatTrack('steel'); o.backToFirst = 'beatTrack' in STATE.settings;
      setBeatTrack('lofi'); o.noLofi = beatTrackPref();
      return o;
    });
    t.eq('an athlete on the old beat moves to Steel March, at the speed it was written for', r.moved, ['steel', 96, false]);
    t.eq('and is not told their data was repaired', r.falseAlarm, false);
    t.eq('guard: a real loss still is reported', r.realAlarm, true);
    t.ok('an athlete who never chose has nothing stored', r.absent && r.first.join() === 'steel' && r.label === '96 BPM', r);
    t.eq('Settings offers all three, each with a preview', [r.shown.join(', '), r.previews], ['Steel March, Iron Drums, High Ground', 3]);
    t.eq('the three are one named group, each saying whether it is on', r.group, [3, 0]);
    t.ok('and the rows fit a phone', r.fits, r);
    t.ok('tapping a track chooses it, alone', r.iron.join() === 'iron' && r.ironStored === 'iron' && r.high.join() === 'high', r);
    t.eq('each opens at the speed it was written for', [r.ironLabel, r.highLabel], ['80 BPM', '104 BPM']);
    t.ok('the tempo belongs to the track it was moved on', r.ironTempo === 92 && r.steelTempo === 96 && r.highTempo === 104 && r.tempoName, r);
    t.eq('the choice survives a boot', r.kept, ['high', 92]);
    t.eq('and the Day 1 restart', r.afterRestart, ['high', 92]);
    t.eq('and is written into a backup', r.inBackup, ['high', 92]);
    t.eq('an unknown track or tempo reads as the defaults', r.junkRead, ['steel', 80]);
    t.eq('and the boot repair drops or clamps it', [...r.junk, r.junkArr], [false, '{"iron":110}', false]);
    t.ok('an unknown track cannot be chosen, the old beat included, and going back to the first stores nothing', !r.refused && !r.backToFirst && r.noLofi === 'steel', r);
  }

  /* ===================== D. playing ===================== */
  {
    const r = await page.evaluate(async () => {
      const o = {}, wait = ms => new Promise(z => setTimeout(z, ms)), txt = id => document.querySelector('[data-beat-prev="' + id + '"]').textContent;
      const fresh = () => { beatStop(); clearTimeout(loadCoachVoices._t); };
      fresh(); setBeatTrack('iron'); go('guide'); render();
      beatStart(); o.plays = BEAT && BEAT.track; o.live = BEAT.prev; await wait(500); o.moves = BEAT.step + BEAT.bar * 16 > 1;
      beatPreview('high'); o.sessionKept = BEAT.track;
      const vol = BEAT.vol; setBeatVol(1); o.vol = Math.abs(BEAT.vol - 0.9) < 1e-9 && BEAT.vol !== vol;
      const g = BEAT.master.gain; await wait(900); const full = g.value;
      beatDuck(true); await wait(350); const low = g.value; beatDuck(false); await wait(700);
      o.duck = [full, low, g.value].map(x => +x.toFixed(2));
      setBeatTrack('high'); o.swapped = BEAT && BEAT.track;
      beatStop(); o.stopped = BEAT === null;
      /* The preview: another track than the chosen one, without choosing it. */
      beatPreview('iron'); o.prev = [BEAT.track, BEAT.prev, beatTrackPref(), txt('iron'), txt('high')];
      beatPreview('high'); o.prev2 = [BEAT.track, txt('iron'), txt('high')];
      setBeatTempo(110); o.prevTempo = [BEAT.prev, BEAT.tempo];
      beatPreview('high'); o.prevOff = [BEAT === null, txt('high')];
      beatPreview('iron'); beatStart(); o.takeover = [BEAT.track, BEAT.prev]; o.timer = _beatPrevT;
      fresh();
      /* The preview ends by itself, on the clock it was given. */
      const real = window.setTimeout; let fire = null; window.setTimeout = (f, ms) => { if (ms === BEAT_PREVIEW_MS) { fire = f; return 0; } return real(f, ms); };
      beatPreview('steel'); window.setTimeout = real; o.steelPrev = BEAT.track; fire(); o.ended = BEAT === null;
      beatStart(); fire(); o.lateTimer = !!(BEAT && BEAT.on); fresh();
      /* A phone with no hall effect plays the track dry, not nothing. */
      const conv = BaseAudioContext.prototype.createConvolver; BaseAudioContext.prototype.createConvolver = () => { throw new Error('no'); };
      beatStart(); BaseAudioContext.prototype.createConvolver = conv; o.fallback = BEAT && BEAT.track; fresh();
      /* A stalled timer owes a second of steps: it must not fire them at once. */
      beatStart(); let played = 0; const tk = beatTrack('high'), st = tk.step; await wait(200); fresh();
      tk.step = (...a) => { played++; return st(...a); }; beatStart(); BEAT.next -= 5; await wait(120); tk.step = st; o.burst = played; o.caught = BEAT.next > BEAT.ac.currentTime - 0.05; fresh();
      STATE.settings.beat = false; beatPreview('iron'); beatStart(); o.off = BEAT; STATE.settings.beat = true;
      setBeatTrack('steel'); setBeatVol(0.55); return o;
    });
    t.ok('a session plays the chosen track', r.plays === 'iron' && r.live === null && r.moves, r);
    t.eq('a preview cannot interrupt it', r.sessionKept, 'iron', r);
    t.ok('the music volume moves it', r.vol, r);
    t.ok('it drops under the coach and comes back', r.duck[0] > 0.8 && r.duck[1] < 0.3 && r.duck[2] > 0.8, r);
    t.eq('choosing another track mid-session swaps it', r.swapped, 'high', r);
    t.ok('and it stops with the workout', r.stopped, r);
    t.eq('a preview plays a track without choosing it', r.prev, ['iron', 'iron', 'high', '■ Stop', '▶ Preview'], r);
    t.eq('another preview takes over from it', r.prev2, ['high', '▶ Preview', '■ Stop'], r);
    t.eq('a tempo change is heard in the preview, still as a preview', r.prevTempo, ['high', 110], r);
    t.eq('a second tap stops it', r.prevOff, [true, '▶ Preview'], r);
    t.eq('a session that starts during a preview gets its own track', [...r.takeover, r.timer], ['high', null, null], r);
    t.ok('the preview ends by itself', r.steelPrev === 'steel' && r.ended, r);
    t.ok('and a late timer cannot stop a session', r.lateTimer, r);
    t.eq('without the hall effect the chosen track still plays', r.fallback, 'high', r);
    t.ok('a stalled phone does not fire the missed notes together', r.caught && r.burst > 0 && r.burst <= 5, r);
    t.eq('music switched off means off, preview included', r.off, null, r);
  }

  {
    const ver = (/const APP_VERSION='(\d+)'/.exec(SRC) || [])[1];
    t.ok('the round ships as v554 or later', +ver >= 554, ver);
  }
  srv.close();
  const failed = t.finish(errors);
  await browser.close();
  return failed;
}
