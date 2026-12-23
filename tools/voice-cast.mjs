#!/usr/bin/env node
/* Writes the VOICE_CAST block in index.html: which coaches have a recorded voice,
   and which of them have recorded which exercise (v560).

   The page has to know what exists before it asks for it: "surprise me" only deals
   an exercise to a coach who has it recorded, and a coach picked by name needs to
   know whose recording to borrow. That list is read off the files in voice/, never
   typed by hand.

     node tools/voice-cast.mjs          rewrite the block in index.html
     node tools/voice-cast.mjs --check  exit 1 if the block is stale (the build gate)

   A coach counts only with both s.bin (his own speeches) and n.bin (the numbers).
   The mask for an exercise is hex, one bit per coach in VOICE_ORDER. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BEGIN = '/* VOICE_CAST:BEGIN';
const END = '/* VOICE_CAST:END */';
export const CAST = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/voice-cast.json'), 'utf8'));

export function voiceDir(html) {
  const m = /const VOICE_DIR='([^']+)'/.exec(html);
  if (!m) throw new Error('VOICE_DIR not found in index.html');
  return m[1];
}

/* A pack's index of the words in it, after checking that every clip it lists is
   really in the file. A cut-off file is an error here, not a silence on a phone. */
export function readPack(file) {
  const b = fs.readFileSync(file);
  if (b.length < 8 || b.toString('latin1', 0, 4) !== 'CFV1') throw new Error(file + ' is not a voice pack');
  const n = b.readUInt32LE(4), ix = JSON.parse(b.toString('utf8', 8, 8 + n)), base = 8 + n;
  let end = 0;
  for (const [text, [at, len, ms]] of Object.entries(ix)) {
    if (!(len > 0 && ms > 0) || b.toString('latin1', base + at, base + at + 4) !== 'OggS') throw new Error(file + ': no sound for "' + text + '"');
    end = Math.max(end, at + len);
  }
  if (base + end !== b.length) throw new Error(file + ' is ' + b.length + ' bytes, its index says ' + (base + end));
  return ix;
}

/* A coach recorded again lives in a folder of his own name plus a number. */
export const folder = id => CAST[id].dir || id;

export function expected(html) {
  const dir = path.join(ROOT, voiceDir(html));
  const has = (id, p) => fs.existsSync(path.join(dir, folder(id), p + '.bin'));
  const order = Object.keys(CAST).filter(id => has(id, 's') && has(id, 'n'));
  const cover = {};
  order.forEach((id, i) => {
    for (const f of fs.readdirSync(path.join(dir, folder(id)))) {
      const k = f.replace(/\.bin$/, '');
      if (/^[xf]-/.test(k)) cover[k] = (cover[k] || 0n) | (1n << BigInt(i));
    }
  });
  const masks = {};
  for (const k of Object.keys(cover).sort()) masks[k] = cover[k].toString(16);
  /* The voice each coach was recorded in, without the mix: 'am_onyx+am_fenrir'. The
     page counts the different ones, so the number on screen cannot be typed wrong. */
  const sound = {};
  for (const id of order) sound[id] = CAST[id].voice.split('+').map(x => x.split(':')[0]).join('+');
  const at = {};
  for (const id of order) if (folder(id) !== id) at[id] = folder(id);
  return { order, women: order.filter(id => CAST[id].woman), sound, at, cover: masks };
}

export function render(v) {
  return BEGIN + ' — written by tools/voice-cast.mjs from the files in voice/; never edit by hand */\n' +
    'const VOICE_ORDER=' + JSON.stringify(v.order) + ',VOICE_WOMEN=' + JSON.stringify(v.women) + ',VOICE_SOUND=' + JSON.stringify(v.sound) + ',VOICE_AT=' + JSON.stringify(v.at) + ',VOICE_COVER=' + JSON.stringify(v.cover) + ';\n' + END;
}

export function block(html) {
  const a = html.indexOf(BEGIN), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error('VOICE_CAST markers not found in index.html');
  return { a, b: b + END.length, text: html.slice(a, b + END.length) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(ROOT, 'index.html'), html = fs.readFileSync(file, 'utf8');
  const v = expected(html), want = render(v), at = block(html);
  const n = Object.keys(v.cover).length;
  if (process.argv.includes('--check')) {
    if (at.text !== want) { console.error('✗ VOICE_CAST in index.html is stale\n  Run: node tools/voice-cast.mjs'); process.exit(1); }
    console.log('✓ VOICE_CAST matches the recordings on disk (' + v.order.length + ' coaches, ' + n + ' exercises and stretches)');
  } else {
    fs.writeFileSync(file, html.slice(0, at.a) + want + html.slice(at.b));
    console.log('wrote VOICE_CAST: ' + v.order.length + ' coaches, ' + n + ' exercises and stretches');
  }
}
