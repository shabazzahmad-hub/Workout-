/* TEMPORARY: who makes the second voiceCmdSync() call in suite 15's offline block? */
import { serve, launch, seedAthlete } from '../tests/lib/harness.mjs';
const { port } = await serve(); const { browser, page } = await launch(port); const ctx = page.context();
await seedAthlete(page);
const cdp = await ctx.newCDPSession(page);
for (const rate of [1, 1, 4, 4, 10, 10]) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.evaluate(() => { window.__log = []; window.__T = performance.now(); if (!window.__o) { window.__o = voiceCmdSync; }
    const o = window.__o; voiceCmdSync = function () { __log.push([Math.round(performance.now() - __T), PLAYER && PLAYER.phase, !!_vrec, (new Error()).stack.split('\n').slice(2, 6).map(s => s.trim().replace(/\(?http\S+\/(\S*)\)?/, '$1')).join(' < ')]); return o.apply(this, arguments); };
    class F { start() { if (this.onstart) this.onstart(); } stop() { if (this.onend) this.onend(); } abort() { this.stop(); } }
    window.SpeechRecognition = F; STATE.settings.voiceCmd = true; save(); openPlayer(); PLAYER.phase = 'rest'; voiceCmdSync(); clearInterval(_plGuard); _plGuard = null; });
  await ctx.setOffline(true); await page.waitForFunction(() => navigator.onLine === false);
  await page.evaluate(() => { __log.push(['mine']); voiceCmdSync(); });
  await page.waitForTimeout(7000);
  const r = await page.evaluate(() => ({ log: __log, phase: PLAYER && PLAYER.phase, guard: !!_plGuard }));
  console.log('INFO rate ' + rate + ' ' + JSON.stringify(r));
  await ctx.setOffline(false); await page.waitForFunction(() => navigator.onLine === true);
  await page.evaluate(() => { voiceCmdStop(); playerQuit(); try { plGuardOn(); } catch (e) {} }); await page.waitForTimeout(600);
}
await browser.close(); process.exit(0);
