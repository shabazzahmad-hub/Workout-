/* TEMPORARY: suite 15 four times and suite 31 once. */
import { spawnSync } from 'node:child_process';
for (const s of ['15-voice', '15-voice', '15-voice', '31-round554']) { const m = (await import(`../tests/${s}.test.mjs`)).default; const t = Date.now(); const f = await m(); console.log('INFO ' + s + ' failed=' + JSON.stringify(f) + ' ' + Math.round((Date.now() - t) / 1000) + 's'); }
process.exit(0);
