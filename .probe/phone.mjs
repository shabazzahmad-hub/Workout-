/* TEMPORARY: how far does the peak of each track move with the noise? */
import { serve, launch, seedAthlete } from '../tests/lib/harness.mjs';
const { port } = await serve(); const { browser, page } = await launch(port); await seedAthlete(page);
for (const id of ['steel', 'iron', 'high']) { const ps = [];
  for (let seed = 1; seed <= (id === 'steel' ? 14 : 5); seed++) ps.push(await page.evaluate(async ([id, seed]) => {
    const tk = beatTrack(id), sd = 60 / tk.tempo / 4, bar = sd * 16, SR = 44100, keep = _kitBuf, ac = new OfflineAudioContext(2, Math.ceil(bar * 17 * SR), SR);
    const master = ac.createGain(); master.gain.value = .9; master.connect(ac.destination); const out = ac.createGain(); out.connect(master);
    const rnd = Math.random; let q = seed * 7919; Math.random = () => { q = (q + 0x6D2B79F5) | 0; let x = Math.imul(q ^ (q >>> 15), 1 | q); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    _kitBuf = null; let K; try { K = kitMake(ac, out); } finally { Math.random = rnd; } tk.start(K);
    for (let i = 0; i < 256; i++) tk.step(K, i % 16, Math.floor(i / 16), i * sd, sd);
    const b = await ac.startRendering(); _kitBuf = keep; let p = 0, over = 0; for (const c of [0, 1]) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; if (a > 1) over++; } } return [+p.toFixed(3), over]; }, [id, seed]));
  console.log('INFO ' + id + ' ' + JSON.stringify(ps)); }
process.exit(0);
