/* Suite 16 — you have to be able to SEE the exercise while you do it.

   The guided player showed a 120px thumbnail above a 232px timer, and the HIIT
   player showed no photograph at all — only a background image at .16 opacity,
   which on a phone is nothing. The report was blunt: "it's like there is no
   view of that exercise."

   The artwork now fills the countdown ring, so these checks are about the thing
   on the glass: is it there, is it big, is it the RIGHT movement, and can the
   timer still be read on top of it. */
import { serve, launch, suite, seedAthlete } from './lib/harness.mjs';

const PHONE = { width: 412, height: 690 };   // S-class with browser chrome showing

export default async function run() {
  const t = suite('exercise media');
  const { srv, port } = await serve();
  const { browser, page, errors } = await launch(port);
  await page.setViewportSize(PHONE);
  await seedAthlete(page);

  /* Drive the player to the work phase on a named exercise. plEnterWork() only
     rewrites text — plBodyWork() is what builds the ring — so the body has to
     be rebuilt or the media never changes and every exercise looks identical. */
  const workOn = key => page.evaluate(async k => {
    if (!window.PLAYER) { openPlayer(); await new Promise(z => setTimeout(z, 400)); }
    if (k) PLAYER.items[PLAYER.i].exId = k;
    plEnterReady(false);
    await new Promise(z => setTimeout(z, 200));
    plClear(); plEnterWork();
    await new Promise(z => setTimeout(z, 600));
  }, key || null);

  const readRing = () => page.evaluate(() => {
    const box = document.querySelector('.pl-ringmedia');
    const el = box && box.querySelector('img,video');
    const rb = box && box.getBoundingClientRect();
    const ring = document.querySelector('.pl-ring').getBoundingClientRect();
    const num = document.querySelector('.pl-num').getBoundingClientRect();
    const body = document.querySelector('#plBody') || document.querySelector('#ivBody');
    return {
      has: !!el, tag: el ? el.tagName : null, src: el ? el.getAttribute('src') : null,
      painted: el ? (el.tagName === 'VIDEO' ? true : el.naturalWidth > 0) : false,
      media: rb ? { w: Math.round(rb.width), h: Math.round(rb.height), cx: rb.x + rb.width / 2, cy: rb.y + rb.height / 2 } : null,
      ring: { w: Math.round(ring.width), h: Math.round(ring.height) },
      num: { cx: num.x + num.width / 2, cy: num.y + num.height / 2 },
      overflow: body.scrollHeight - body.clientHeight,
      exName: EX[plCur().exId].name, exArt: EX[plCur().exId].vid || EX[plCur().exId].img,
    };
  });

  /* ---- the movement is on screen, and it is the one being performed ----- */
  {
    await workOn('plank');
    const r = await readRing();
    t.ok('the exercise artwork is in the player', r.has, r);
    t.eq('and it is the exercise being performed', r.src, r.exArt);
    t.ok('and it actually decoded, not a broken image', r.painted, r);
    /* The old thumbnail was 120px. Anything in that range is the defect this
       suite exists for, so the floor is set well above it. */
    t.ok('it is big enough to read form from (>=190px)', r.media && r.media.w >= 190,
      { got: r.media && r.media.w, wasBefore: 120 });
    t.ok('the media is round, filling the ring', r.media && Math.abs(r.media.w - r.media.h) <= 2, r.media);
  }

  /* ---- the ring can no longer be squashed by the column it sits in ------ */
  {
    /* `.pl-ring` was a fixed 232x232 box in a flex column: on a 690px-tall
       phone flex shrank its HEIGHT to 153px while the SVG kept drawing a full
       circle, so the ring spilled over "SET 1 OF 3" and the coach cue. */
    const r = await readRing();
    t.ok('the ring is a circle, not an ellipse', Math.abs(r.ring.w - r.ring.h) <= 1, r.ring);
    t.ok('and the work screen fits the phone without scrolling', r.overflow <= 0,
      { overflowPx: r.overflow });
  }

  /* ---- the timer sits on the artwork, not next to it -------------------- */
  {
    const r = await readRing();
    const inside = r.media && Math.hypot(r.num.cx - r.media.cx, r.num.cy - r.media.cy) < r.media.w / 2;
    t.ok('the countdown is centred on the exercise', !!inside, { num: r.num, media: r.media });
  }

  /* ---- rest previews what is coming, not what just finished ------------- */
  /* The next movement comes from the generated session, so it may or may not have
     a clip: what the ring must show is that movement's OWN art, clip or photo. */
  await page.evaluate(() => { window.__art = k => k && (EX[k].vid || EX[k].img); });
  {
    const r = await page.evaluate(async () => {
      const cur = plCur().exId;
      const nextId = PLAYER.items[PLAYER.i + 1] && PLAYER.items[PLAYER.i + 1].exId;
      plClear(); plEnterRest(45, 'ex');
      await new Promise(z => setTimeout(z, 400));
      const el = document.querySelector('.pl-ringmedia img,.pl-ringmedia video');
      const body = document.querySelector('#plBody');
      const m = document.querySelector('.pl-ringmedia').getBoundingClientRect();
      return { shown: el && el.getAttribute('src'), curImg: __art(cur), nextImg: __art(nextId),
        overflow: body.scrollHeight - body.clientHeight,
        media: Math.round(m.width), pct: Math.round(m.height / body.clientHeight * 100),
        name: document.querySelector('.pl-name').textContent.trim(),
        nextName: nextId && EX[nextId].name };
    });
    t.eq('an exercise rest previews the NEXT movement', r.shown, r.nextImg);
    t.ok('which is not the one just finished', r.shown !== r.curImg, r);
    t.ok('and the rest screen fits too', r.overflow <= 0, { overflowPx: r.overflow });
    /* Rest gets the same treatment as an effort, not a shrunken preview: the
       movement is named up top and shown at full size, rather than "Recover"
       over a chip below the fold. */
    t.eq('the next movement is named, not "Recover"', r.name, r.nextName);
    t.ok('and shown at effort size (>=290px)', r.media >= 290, r);
    t.ok('taking half the screen like an effort does', r.pct >= 45, r);
  }
  {
    const r = await page.evaluate(async () => {
      plClear(); plEnterRest(30, 'set');
      await new Promise(z => setTimeout(z, 400));
      const el = document.querySelector('.pl-ringmedia img,.pl-ringmedia video');
      return { shown: el && el.getAttribute('src'), curImg: __art(plCur().exId),
        name: document.querySelector('.pl-name').textContent.trim(), curName: EX[plCur().exId].name };
    });
    t.eq('a rest between sets keeps showing the movement you are on', r.shown, r.curImg);
    t.eq('and names it', r.name, r.curName);
  }

  /* ---- HIIT had no photograph of the movement whatsoever ---------------- */
  {
    const r = await page.evaluate(async () => {
      playerQuit();
      await new Promise(z => setTimeout(z, 250));
      startHiit(Object.keys(HIIT_FORMATS)[0]);
      await new Promise(z => setTimeout(z, 700));
      const step = INTV.seq[INTV.i];
      const el = document.querySelector('.pl-ringmedia img,.pl-ringmedia video');
      const body = document.querySelector('#ivBody');
      const ring = document.querySelector('.pl-ring').getBoundingClientRect();
      return { shown: el && el.getAttribute('src'), want: (EX[step.exId] || {}).vid || (EX[step.exId] || {}).img,
        overflow: body.scrollHeight - body.clientHeight,
        square: Math.abs(ring.width - ring.height) <= 1, w: Math.round(ring.width) };
    });
    t.ok('the HIIT player shows a movement at all', !!r.shown, r);
    t.eq('and it is the movement in this interval', r.shown, r.want);
    t.ok('its ring is a circle as well', r.square, r);
    t.ok('and it fits the phone', r.overflow <= 0, { overflowPx: r.overflow });
  }

  /* ---- degrade quietly when the art is missing -------------------------- */
  {
    const r = await page.evaluate(async () => {
      hiitQuit();
      await new Promise(z => setTimeout(z, 250));
      openPlayer();
      await new Promise(z => setTimeout(z, 400));
      const out = {};
      /* The plank has a clip since v578. This check is about the PHOTO, so the
         clip steps aside for it and comes back afterwards. */
      const was = EX.plank.img, clip = EX.plank.vid;
      delete EX.plank.vid;
      // file declared but not on disk: no broken-image icon, the disc stays
      EX.plank.img = 'ex-nope-not-here.jpg';
      PLAYER.items[PLAYER.i].exId = 'plank';
      plEnterReady(false); await new Promise(z => setTimeout(z, 200));
      plClear(); plEnterWork(); await new Promise(z => setTimeout(z, 700));
      out.brokenLeavesDisc = !!document.querySelector('.pl-ringmedia');
      out.brokenHasNoImg = !document.querySelector('.pl-ringmedia img');
      out.brokenStillTimes = !!document.querySelector('.pl-num');
      // no artwork declared at all
      delete EX.plank.img;
      plEnterReady(false); await new Promise(z => setTimeout(z, 200));
      plClear(); plEnterWork(); await new Promise(z => setTimeout(z, 400));
      out.noneMeansNoBox = !document.querySelector('.pl-ringmedia');
      out.noneStillTimes = !!document.querySelector('.pl-num');
      EX.plank.img = was; EX.plank.vid = clip;
      return out;
    });
    t.ok('a missing file leaves the plain disc, not a broken icon',
      r.brokenLeavesDisc && r.brokenHasNoImg, r);
    t.ok('and the timer still works', r.brokenStillTimes, r);
    t.ok('an exercise with no artwork renders no empty frame', r.noneMeansNoBox, r);
    t.ok('and still times', r.noneStillTimes, r);
  }

  /* ---- a clip is preferred where one exists, with a still behind it ------ */
  {
    /* Asserted on the markup, not the live element: headless Chromium ships
       without the H.264 decoder, so every .mp4 fails to load here and the
       onerror fallback swaps in the photo — which is correct behaviour, and
       would hide whether the video path is wired up at all. */
    const r = await page.evaluate(() => {
      const k = Object.keys(EX).find(x => EX[x].vid);
      const html = plRingMediaHTML(EX[k]);
      return { k, vid: EX[k].vid, img: EX[k].img, html,
        isVideo: /<video[\s>]/.test(html), hasClip: html.includes(EX[k].vid),
        fallsBack: html.includes(EX[k].img), loops: /\bloop\b/.test(html) };
    });
    t.ok('a movement with a clip renders a video', r.isVideo, r);
    t.ok('pointing at the clip', r.hasClip, r);
    t.ok('and it loops', r.loops, r);
    t.ok('with the still photo as the fallback', r.fallsBack, r);
  }

  /* ---- the photograph is unobstructed, the clock gives way -------------- */
  {
    /* The brief, verbatim: "the image of the exercise should be 100% clear to
       see and up front, the timer should sit at the back and translucent".
       That inverts the usual priority, so it needs a check that a scrim cannot
       creep back into. Rendered pixels are compared against the source file:
       anything laid over the photo shows up as a luminance shift. A still and its
       file can be compared, a moving clip cannot, so the plank's clip steps aside. */
    await page.evaluate(() => { window.__plankClip = EX.plank.vid; delete EX.plank.vid; });
    await workOn('plank');
    const geom = await page.evaluate(() => {
      const box = document.querySelector('.pl-ringmedia').getBoundingClientRect();
      // a square well inside the circular mask, so the crop cannot skew it
      const side = Math.round(box.width * 0.42);
      return { x: Math.round(box.x + (box.width - side) / 2), y: Math.round(box.y + (box.height - side) / 2),
        side, w: Math.round(box.width), src: document.querySelector('.pl-ringmedia img').getAttribute('src') };
    });
    await page.evaluate(() => { document.querySelector('.pl-center').style.visibility = 'hidden'; });
    const shot = await page.screenshot({ clip: { x: geom.x, y: geom.y, width: geom.side, height: geom.side } });
    await page.evaluate(() => { document.querySelector('.pl-center').style.visibility = ''; });
    const delta = await page.evaluate(async ([b64, g]) => {
      const mean = async src => {
        const im = new Image(); im.src = src; await im.decode();
        const c = document.createElement('canvas'); c.width = c.height = 32;
        const ctx = c.getContext('2d');
        return { im, ctx, c };
      };
      // what the page actually painted
      const a = await mean('data:image/png;base64,' + b64);
      a.ctx.drawImage(a.im, 0, 0, 32, 32);
      const A = a.ctx.getImageData(0, 0, 32, 32).data;
      // the same patch of the source file, at the same scale
      const b = await mean(g.src);
      const s = b.im.naturalWidth, side = s * 0.42, off = (s - side) / 2;
      b.ctx.drawImage(b.im, off, off, side, side, 0, 0, 32, 32);
      const B = b.ctx.getImageData(0, 0, 32, 32).data;
      const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      let la = 0, lb = 0;
      for (let i = 0; i < A.length; i += 4) { la += lum(A, i); lb += lum(B, i); }
      const n = A.length / 4;
      return { painted: la / n, source: lb / n, drop: (lb - la) / n };
    }, [shot.toString('base64'), geom]);
    /* A veil at the old .57 pulled ~90 points of luminance out of the middle of
       the frame. Nothing should now pull more than a rounding error. */
    t.ok('nothing is laid over the photograph', Math.abs(delta.drop) < 10,
      { paintedLuma: Math.round(delta.painted), sourceLuma: Math.round(delta.source), drop: Math.round(delta.drop) });
    await page.evaluate(() => { EX.plank.vid = window.__plankClip; });
  }

  /* ---- the rest clock is the one that still has to be readable ---------- */
  {
    /* With the veil gone, solid white digits over the brightest artwork
       measured 1.00:1 in light theme — the rest clock was invisible. A halo
       fixes it without touching the frame, but that only shows up if the
       digits are actually PAINTED in the sample: measuring the photo behind
       them with `.pl-center` hidden cannot see a text-shadow at all, and read
       exactly the same with the halo and without it.

       So this compares the darkest and lightest bands of the painted box: one
       of them is the glyph, the other is the halo or the photo. Removing the
       halo takes it from 12.3:1 to 2.1:1. */
    const extremes = await page.evaluate(async () => {
      const keys = Object.keys(EX).filter(k => EX[k].img); const out = [];
      for (const k of keys) {
        const im = new Image(); im.src = EX[k].img;
        try { await im.decode(); } catch (e) { continue; }
        const c = document.createElement('canvas'); c.width = c.height = 48;
        const g = c.getContext('2d'); g.drawImage(im, 0, 0, 48, 48);
        const d = g.getImageData(14, 14, 20, 20).data; let s = 0;
        for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        out.push([k, s / (d.length / 4)]);
      }
      out.sort((a, b) => a[1] - b[1]);
      return { darkest: out[0][0], brightest: out[out.length - 1][0] };
    });
    const nextWas = await page.evaluate(() => PLAYER.items[PLAYER.i + 1].exId);
    const rel = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = ([r, g, b]) => 0.2126 * rel(r) + 0.7152 * rel(g) + 0.0722 * rel(b);
    let worst = 99, at = null;
    for (const theme of ['dark', 'light']) {
      await page.evaluate(th => document.documentElement.setAttribute('data-theme', th), theme);
      for (const key of [extremes.darkest, extremes.brightest]) {
        const box = await page.evaluate(async k => {
          PLAYER.items[PLAYER.i + 1].exId = k;
          plClear(); plEnterRest(45, 'ex');
          await new Promise(z => setTimeout(z, 550));
          const r = document.querySelector('.pl-num').getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        }, key);
        const shot = await page.screenshot({ clip: { x: box.x, y: box.y, width: box.w, height: box.h } });
        const px = await page.evaluate(async b64 => {
          const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
          const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          c.getContext('2d').drawImage(im, 0, 0);
          return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
        }, shot.toString('base64'));
        const lums = [];
        for (let i = 0; i < px.length; i += 4) lums.push(L([px[i], px[i + 1], px[i + 2]]));
        lums.sort((a, b) => a - b);
        const q = Math.max(1, Math.floor(lums.length * 0.15));
        const lo = lums.slice(0, q).reduce((a, v) => a + v, 0) / q;
        const hi = lums.slice(-q).reduce((a, v) => a + v, 0) / q;
        const c = (hi + 0.05) / (lo + 0.05);
        if (c < worst) { worst = c; at = `${theme}/${key}`; }
      }
    }
    await page.evaluate(([k]) => {
      document.documentElement.setAttribute('data-theme', 'dark');
      PLAYER.items[PLAYER.i + 1].exId = k;      // put the preview back
    }, [nextWas]);
    t.ok('the rest clock stays legible over any artwork, in either theme',
      worst >= 7, { worst: Number(worst.toFixed(2)), at });
  }

  /* ---- the clock is a watermark during an effort, solid during rest ------ */
  {
    const r = await page.evaluate(async () => {
      const read = () => {
        const c = document.querySelector('.pl-center');
        const body = document.querySelector('#plBody');
        const m = document.querySelector('.pl-ringmedia').getBoundingClientRect();
        const num = document.querySelector('.pl-num').getBoundingClientRect();
        return { op: Number(getComputedStyle(c).opacity), media: Math.round(m.width),
          pct: Math.round(m.height / body.clientHeight * 100),
          numW: Math.round(num.width), numH: Math.round(num.height) };
      };
      /* plEnterWork() only rewrites text. Without rebuilding the body first
         this read whatever the previous block left on screen — it was passing
         on the back of block ordering, not on the work screen. */
      plEnterReady(false); await new Promise(z => setTimeout(z, 200));
      plClear(); plEnterWork(); await new Promise(z => setTimeout(z, 450));
      const work = read();
      plClear(); plEnterRest(45, 'ex'); await new Promise(z => setTimeout(z, 400));
      const rest = read();
      return { work, rest };
    });
    t.ok('the effort clock is translucent, around 40%',
      r.work.op >= 0.3 && r.work.op <= 0.5, r.work);
    /* Rest deliberately has no ten-second cue — only a 3-2-1 — so it is the one
       timer with nothing behind it and it stays solid. */
    t.eq('the rest clock stays solid', r.rest.op, 1);
    t.ok('the movement dominates the screen (>=50% of the player body)', r.work.pct >= 50, r.work);
    t.ok('and is at least 300px across', r.work.media >= 300, r.work);
    t.ok('the picture is far bigger than the clock printed on it',
      (r.work.media * r.work.media) > 6 * (r.work.numW * r.work.numH),
      { media: r.work.media, num: [r.work.numW, r.work.numH] });
  }

  /* ---- warm-up/cool-down/mobility (runFlow's flowHTML) is the player's third
     twin — CLAUDE.md already names it as the one that keeps drifting behind
     the other two. It had its own separate stacked photo-then-ring layout,
     with a FIXED 220px ring, which overflowed a real phone's sheet by 127px
     at 375×667 and 106px at 412×690 — Stop/Done and the cue text pushed below
     the fold. Fixed the same way .pl-ring was: the media moved inside the
     ring (.pl-ringmedia, shared with the player/HIIT) and the ring itself
     went from a fixed square to a responsive min(). */
  for (const vp of [{ width: 375, height: 667 }, PHONE]) {
    await page.setViewportSize(vp);
    const r = await page.evaluate(async () => {
      try { closeSheet(); } catch (e) {}
      runWarmup();
      await new Promise(z => setTimeout(z, 300));
      const sheet = document.querySelector('#sheet');
      const media = document.querySelector('.timerring .pl-ringmedia');
      const img = media && media.querySelector('img,video');
      const stop = document.querySelector('#sheet .btnrow .btn.ghost');
      const done = document.querySelector('#sheet .btnrow .btn.green');
      const inView = el => { if (!el) return false; const b = el.getBoundingClientRect();
        return b.top >= 0 && b.bottom <= window.innerHeight && b.width > 0 && b.height > 0; };
      const out = {
        overflow: sheet ? sheet.scrollHeight - sheet.clientHeight : null,
        mediaInsideRing: !!img,
        stopVisible: inView(stop), doneVisible: inView(done),
      };
      try { flowStop(false); } catch (e) {}
      return out;
    });
    t.ok(`[warm-up @ ${vp.width}x${vp.height}] the sheet fits without scrolling`, r.overflow <= 0, r);
    t.ok(`[warm-up @ ${vp.width}x${vp.height}] the exercise photo renders inside the ring, not stacked above it`, r.mediaInsideRing, r);
    t.ok(`[warm-up @ ${vp.width}x${vp.height}] Stop is on screen without scrolling`, r.stopVisible, r);
    t.ok(`[warm-up @ ${vp.width}x${vp.height}] Done is on screen without scrolling`, r.doneVisible, r);
  }

  /* The fix lives in the shared flowHTML()/runFlow(), but cool-down is a
     separate caller — confirm it did not drift from warm-up's fix. */
  {
    await page.setViewportSize({ width: 375, height: 667 });
    const r = await page.evaluate(async () => {
      try { closeSheet(); } catch (e) {}
      runCooldown();
      await new Promise(z => setTimeout(z, 300));
      const sheet = document.querySelector('#sheet');
      const out = { overflow: sheet ? sheet.scrollHeight - sheet.clientHeight : null };
      try { flowStop(false); } catch (e) {}
      return out;
    });
    t.ok('cool-down also fits without scrolling at 375x667', r.overflow <= 0, r);
  }

  /* ---- the ring itself shrinks under real vertical pressure, not just the
     media move — a portrait phone at 375x667/412x690 no longer overflows
     from the media move alone, so that check can't tell a fixed 220px ring
     apart from a responsive one. Landscape genuinely can: manifest.webmanifest
     declares portrait-primary so this is not the app's target orientation,
     but a phone rotated mid-session is real, and the ring measurably shrinks
     to make room instead of holding a fixed size regardless of what fits. */
  {
    await page.setViewportSize({ width: 667, height: 320 });
    const r = await page.evaluate(async () => {
      try { closeSheet(); } catch (e) {}
      runWarmup();
      await new Promise(z => setTimeout(z, 300));
      const ring = document.querySelector('.timerring').getBoundingClientRect();
      const sheet = document.querySelector('#sheet');
      const out = { ringH: Math.round(ring.height), overflow: sheet.scrollHeight - sheet.clientHeight };
      try { flowStop(false); } catch (e) {}
      return out;
    });
    t.ok('the ring shrinks below its base size under real height pressure', r.ringH < 200, r);
    t.ok('and that shrink measurably reduces the overflow it cannot fully eliminate off-orientation',
      r.overflow < 175, r);
  }

  /* ---- the baseline test is a timed surface too, and had no photo at all ---
     Reported from a phone mid-onboarding: "still encountering exercises with
     timers that prioritise the timer over showing me the exercise." The
     baseline sheet was a label, an 80px number and a hint — no ring, no
     picture. The photo sat on the step BEHIND it, so tapping Start replaced
     the form reference with a bare number at the moment it was needed most.
     Assert on the PAINTED box, not on the markup: a ring that renders at zero
     size, or a photo the browser failed to load, satisfies a querySelector. */
  {
    /* Restore the phone. The block above ends at 667x320 landscape to prove the
       ring shrinks under height pressure, and never puts it back — so this
       block inherited a 154px ring and read the photo as a 134px thumbnail,
       which is the very thing it exists to rule out. What the block before you
       left on screen is not a contract, and that includes the viewport. */
    await page.setViewportSize(PHONE);
    const r = await page.evaluate(async () => {
      assessState = { idx: 0, results: {}, reassess: 0 };
      renderAssessStep();
      await new Promise(z => setTimeout(z, 120));
      startBaselineTimer();
      await new Promise(z => setTimeout(z, 120));
      const ring = document.querySelector('#btRing');
      const media = ring && ring.querySelector('.pl-ringmedia img, .pl-ringmedia video');
      const inner = ring && ring.querySelector('.inner');
      const readySolid = ring && ring.classList.contains('solid');
      const readyOpacity = inner && getComputedStyle(inner).opacity;
      /* Force the effort phase through the app's own painter, not by editing
         the class — a check that sets the class it then reads proves nothing. */
      _bt.ready = 1;
      await new Promise(z => setTimeout(z, 2400));
      const mr = media && media.getBoundingClientRect();
      const rr = ring && ring.getBoundingClientRect();
      const out = {
        hasMedia: !!media, src: media && (media.getAttribute('src') || '').split('/').pop(),
        mediaW: mr ? Math.round(mr.width) : 0, mediaH: mr ? Math.round(mr.height) : 0,
        ringW: rr ? Math.round(rr.width) : 0,
        readySolid, readyOpacity,
        holdSolid: ring && ring.classList.contains('solid'),
        holdOpacity: inner && getComputedStyle(inner).opacity,
        label: (document.querySelector('#btLbl') || {}).textContent,
      };
      try { stopBaselineTimer(); closeSheet(); } catch (e) {}
      return out;
    });
    t.ok('the baseline timer shows the movement', r.hasMedia, r);
    t.eq('and it is the movement the test asks for', r.src, 'ex-plank.jpg');
    t.ok('the photo is big, not a thumbnail', r.mediaW >= 150 && r.mediaH >= 150, r);
    t.ok('it fills most of the ring', r.mediaW > r.ringW * 0.7, r);
    /* Guard: if the painter never reached the effort phase, every opacity
       assertion below is reading the ready state and passes on nothing. */
    t.ok('guard: the timer really did reach the effort phase', /ELAPSED|TIME LEFT/.test(r.label || ''), r);
    t.eq('the clock gives way to the photo during the effort', r.holdOpacity, '0.37');
    t.ok('and it is solid through the 3-2-1 into position', r.readySolid === true, r);
    t.eq('at full strength there', r.readyOpacity, '1');
  }

  /* ---- one veil, six surfaces ------------------------------------------
     This treatment has drifted three separate times: the player and HIIT had
     it, the warm-up flow had a photo and no veil, and the hold timer, the rep
     cadence and the baseline test had no photo at all. The number now lives in
     one custom property. A hardcoded opacity on any timed surface is the
     drift starting again, so fail on the literal rather than on the effect. */
  {
    const r = await page.evaluate(() => {
      const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
      const rule = n => (css.match(new RegExp('\\.' + n + '[^{]*\\{[^}]*\\}', 'g')) || []).join(' ');
      return {
        veil: getComputedStyle(document.documentElement).getPropertyValue('--plveil').trim(),
        /* The BASE rule only, anchored on its own `position:` declaration.
           `.pl-ring.rest .pl-center{opacity:1}` also contains the selector and
           legitimately hardcodes solid; matching it failed the no-literal
           assertion on correct code, twice — a bare `.pl-center{` prefix still
           matches inside the longer descendant selector. */
        plCenter: (css.match(/\.pl-center\{position[^}]*\}/) || [''])[0],
        restRule: rule('pl-ring.rest'),
        innerRule: (css.match(/\.timerring \.inner\{[^}]*\}/) || [''])[0],
        /* Both themes must define it — a value defined only under one leaves
           the other resolving to nothing and the clock fully opaque. */
        defs: (css.match(/--plveil:/g) || []).length,
      };
    });
    t.eq('the veil is the requested 37%', r.veil, '.37');
    t.ok('the player ring reads it from the variable, not a literal',
      /opacity:var\(--plveil\)/.test(r.plCenter) && !/opacity:\s*\.?\d/.test(r.plCenter), r);
    /* The rest exception is deliberate and must survive: rest has no
       ten-second spoken cue, so it is the one clock with nothing behind it. */
    t.ok('and rest still keeps its solid clock', /opacity:1/.test(r.restRule), r);
    t.ok('and so does every .timerring surface',
      /opacity:var\(--plveil\)/.test(r.innerRule), r);
    t.ok('both themes define it', r.defs >= 2, r);
  }

  /* ---- a clip whose maker has to be named says so, wherever it plays ------
     The maker's terms ask for the name to be plain to see whenever the clip is
     shown, and the round window cuts the maker's own mark off the picture. So
     the line has to be there on every surface with a clip, readable, clear of
     the picture and the words under it, and gone when the photo is showing.
     A tiny WebM stands in: this browser cannot decode H.264, and an .mp4 would
     fall back to the photo before anything was measured. */
  {
    const CLIP = 'data:video/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAH4EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHYTbuMU6uEElTDZ1OsggEeTbuMU6uEHFO7a1OsggHi7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsirXsYMPQkBNgI1MYXZmNjAuMTYuMTAwV0GNTGF2ZjYwLjE2LjEwMESJiECPQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYhTTqPX997+9ZyBACK1nIN1bmSIgQCGhVZfVlA4g4EBI+ODhB3NZQDgibCBILqBIJqBAhJUw2f8c3OgY8CAZ8iaRaOHRU5DT0RFUkSHjUxhdmY2MC4xNi4xMDBzc9ZjwItjxYhTTqPX997+9WfIoUWjh0VOQ09ERVJEh5RMYXZjNjAuMzEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDEuMDAwMDAwMDAwAB9DtnW+54EAo6KBAACAMAIAnQEqIAAgAABHCIWFiIWEiAICAAeRKNlg/mgAo5WBAfQAsQEAARAQABgAGFgv9AAIcAAcU7trkbuPs4EAt4r3gQHxggGf8IED';
    const measure = `window.__by = (root) => {
      const by = [...document.querySelectorAll(root + ' .pl-vidby')].find(e => e.textContent);
      if (!by) return null;
      const b = by.getBoundingClientRect(), ring = by.parentElement.getBoundingClientRect();
      const next = by.parentElement.nextElementSibling, n = next && next.getBoundingClientRect();
      const box = document.querySelector(root), vid = by.parentElement.querySelector('video');
      return { text: by.textContent, size: parseFloat(getComputedStyle(by).fontSize), color: getComputedStyle(by).color,
        ink: getComputedStyle(document.body).color, playing: !!vid && getComputedStyle(vid).display !== 'none',
        underRing: b.top >= ring.bottom - 1, overNext: n ? Math.round(b.bottom - n.top) : 0,
        onScreen: b.top >= 0 && b.bottom <= innerHeight && b.width > 0, overflow: box.scrollHeight - box.clientHeight };
    }`;
    await page.evaluate(measure);
    const none = await page.evaluate(() => ({ map: Object.keys(CLIP_BY),
      bad: Object.keys(CLIP_BY).filter(f => !Object.values(EX).some(e => e.vid === f) && ![...WARMUP_FLOW, ...COOLDOWN_FLOW].some(i => i.vid === f)),
      quiet: Object.keys(EX).filter(k => EX[k].vid && !Object.hasOwn(CLIP_BY, EX[k].vid)).every(k => !/class="pl-vidby"/.test(plRingMediaHTML(EX[k]))) }));
    t.ok('every clip that names a maker is a clip the app plays', !none.bad.length, none);
    t.ok('FLOOR: a clip with no maker to name says nothing', none.quiet, none);

    await page.evaluate(clip => {
      window.__keep = { count8: EX.count8.vid };
      CLIP_BY[clip] = 'Kling AI'; EX.count8.vid = clip;
    }, CLIP);
    const check = (where, r) => {
      t.ok(`[${where}] the clip names its maker`, !!r && r.text === 'Made with Kling AI' && r.playing, r);
      t.ok(`[${where}] in full-strength text of at least 12px`, !!r && r.size >= 12 && r.color === r.ink, r);
      t.ok(`[${where}] under the ring, on screen and clear of the next line`, !!r && r.underRing && r.onScreen && r.overNext <= 0, r);
      t.ok(`[${where}] and the screen still fits`, !!r && r.overflow <= 0, r);
    };
    for (const vp of [{ width: 375, height: 667 }, PHONE]) {
      await page.setViewportSize(vp);
      const at = `@ ${vp.width}x${vp.height}`;
      await workOn('count8');
      check('player ' + at, await page.evaluate(() => __by('#plBody')));
      await page.evaluate(async () => { playerQuit(); await new Promise(z => setTimeout(z, 250)); });
      check('warm-up ' + at, await page.evaluate(async clip => {
        runFlow([{ n: 'Test', secs: 40, pos: 'stand', cue: 'Drive the knees up and pump the arms.', img: 'wu-march.jpg', vid: clip }], 'Warm-up', 'var(--fire)');
        await new Promise(z => setTimeout(z, 400));
        const r = __by('#sheet'); flowStop(false); return r;
      }, CLIP));
      check('HIIT ' + at, await page.evaluate(async () => {
        await new Promise(z => setTimeout(z, 250));
        startCardioMakeupSession('count8', Object.keys(HIIT_FORMATS)[0]);
        await new Promise(z => setTimeout(z, 600));
        const r = __by('#ivBody'); hiitQuit(); await new Promise(z => setTimeout(z, 250)); return r;
      }));
    }
    /* The photograph is not the maker's work, so it must not carry the name. */
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const still = await page.evaluate(() => plRingMediaHTML(EX.count8));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    t.ok('the photo shown under reduced motion carries no maker', /<img/.test(still) && !/pl-vidby/.test(still), still.slice(0, 200));
    const broke = await page.evaluate(async () => {
      CLIP_BY['no-such-clip.mp4'] = 'Kling AI';
      const host = document.createElement('div'); document.body.appendChild(host);
      host.innerHTML = '<div class="pl-ring">' + plRingMediaHTML({ vid: 'no-such-clip.mp4', img: 'ex-count8.jpg' }) + '</div>';
      const before = !!host.querySelector('.pl-vidby');
      for (let i = 0; i < 40 && host.querySelector('video'); i++) await new Promise(z => setTimeout(z, 100));
      const o = { before, video: !!host.querySelector('video'), img: !!host.querySelector('img'), after: !!host.querySelector('.pl-vidby') };
      host.remove(); return o;
    });
    t.ok('and a clip that fails to load takes its line away with it', broke.before && !broke.video && broke.img && !broke.after, broke);
    await page.evaluate(() => { Object.keys(CLIP_BY).filter(k => /^data:|^no-such/.test(k)).forEach(k => delete CLIP_BY[k]);
      EX.count8.vid = __keep.count8; });
  }

  srv.close();
  const failed = t.finish(errors);
  await browser.close();
  return failed;
}
