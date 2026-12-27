/* CoreForge — offline service worker */
/* NO HAND-WRITTEN ASSET COUNT IN THIS FILE. Four comments here stated one — the
   pack size, the number of baseline tests, the number of video files, the length
   of the status loop — and every one had gone stale as the library grew. A count
   beside the list that holds it is the class v397 fixed in athlete-facing copy;
   in a comment it costs the next reader instead of the athlete, which is cheaper
   and still wrong. Describe the shape, not the number.

   And an example FILE PATH must never appear in prose here either: the precache
   tiers are parsed by pulling every quoted asset name out of this file, comments
   included, so an illustrative path in a comment breaks CI by declaring
   an asset that does not exist. */
const CACHE = 'coreforge-v579';
/* Which caches on this origin belong to CoreForge. CacheStorage is shared by
   every app published from the same GitHub Pages origin, so cleanup must match
   on our own name and never enumerate-and-delete everything it finds. */
const MINE = /^coreforge-v\d+$/;

/* ---- Why the precache is in tiers ----------------------------------------
   The install used to await the WHOLE pack — hundreds of files, several
   megabytes — inside
   event.waitUntil. Nothing rendered any slower, because the page does not wait
   on the worker, but three real things went wrong:

     - the worker sat in `installing` for the whole download, so skipWaiting()
       and therefore offline capability arrived minutes late on a phone;
     - that download competed with the page's OWN image fetches during the one
       session where the athlete is actually looking at pictures;
     - closing the tab part-way through aborted the install, and the next visit
       started again from nothing.

   So: install what the app cannot start without, become active immediately,
   then top the rest up in small batches in the background, skipping anything
   already cached — which makes the whole thing resumable for free. Anything the
   athlete reaches before the top-up gets to it is cached on first view by the
   fetch handler anyway.

   Order is deliberate. FIRST_RUN is derived from what a brand-new athlete
   actually sees — every baseline test, every warm-up and cool-down (they
   run in EVERY session), and the first two weeks of a beginner's programme. The
   long tail is stills first and video last, because the video files
   are the heaviest and the least necessary things here. */

/* Atomic. If these fail there is no app, so the install SHOULD reject. */
const CORE = ['./', './index.html'];

/* Everything the first screen needs. Cached during install but not atomically:
   a missing font must never cost the athlete the whole offline cache. */
/* coach-sarge.jpg moved to FIRST_RUN when the install tier crossed 2048 KB at
   2049. index.html grows every version, so this gate trips periodically by
   design and the answer is always the same: moving a file between tiers costs
   no download, because the same pack is fetched either way.
   It earns the move because it is measured NOT to be first paint - neither the
   first-run wizard (which uses hero.jpg) nor an onboarded athlete's Today tab
   references it - while privacy.html and terms.html are linked from the
   first-run screen, where consent is formed, and stay. 44 KB of headroom
   rather than the 10 KB those two would have bought. */
const SHELL_MIN = [
  './manifest.webmanifest','./archivo.woff2','./saira-stencil.woff2',
  './hero.jpg',
  './privacy.html','./terms.html'
];

/* What a new athlete meets in their first fortnight. */
/* What a NEW athlete meets before the background top-up reaches EXTRA: every
   baseline test, every SAFE_SWAP substitute those tests can hand a flagged
   athlete, the warm-up and cool-down, and a beginner's first fortnight.

   This is a FIFTH hand-kept place that has to move when a test is added, and it
   had drifted exactly the way the other four did: Burpees arrived as the tenth
   test in v252 and its photo stayed at the back of a 144-file queue, along with
   three of the five substitutes — so a WRIST- or SHOULDER-flagged athlete, the
   one the app takes the most care with, met more missing photos than an
   unflagged one. Suite 12 now derives the requirement from TESTS, SAFE_SWAP and
   a real beginner's first fourteen sessions rather than trusting this list.

   Moving a file here costs no download: the same pack is fetched either way,
   this only decides what arrives first. */
/* The 512px launcher icon sits at the head of this tier rather than in the
   install tier. It is an INSTALL-time asset — the splash and the store listing
   — not a first-paint one; the 192px icons draw the tab and the home screen.
   Moving it here keeps the install tier under its 2 MB budget as the code
   grows, and costs no download: the same pack is fetched either way, and this
   tier is topped up in batches of six the moment the worker activates.

   Keep prose OUT of the array itself. These lists are parsed by pulling every
   quoted string between the brackets, so one apostrophe in a comment inside
   them opens a quote and swallows the whole tier. */
const FIRST_RUN = [
  './coach-sarge.jpg',
  './icon-512-maskable.png',   // the OS launcher wants it after install, not for the first paint
  './icon-192-maskable.png','./icon-180-apple.png',   // same reasoning: home-screen icons, not first-paint
  './icon-512-v2.png','./icon-192-v2.png',   // the tab icon and the notification badge; neither is first paint
  './cd-breathing.jpg','./cd-catcow.jpg','./cd-childs.jpg','./cd-cobra.jpg',
  './cd-knees.jpg','./cd-twistleft.jpg','./cd-twistright.jpg','./ex-bicycle.jpg',
  './ex-burpee.jpg','./ex-buttkick.jpg','./ex-crunch.jpg','./ex-deadbug.jpg',
  './ex-fistpushup.jpg','./ex-glutebridge.jpg','./ex-heeltouch.jpg','./ex-hollow.jpg',
  './ex-inchworm.jpg','./ex-invertedrow.jpg','./ex-jumpingjack.jpg','./ex-jumpsquat.jpg',
  './ex-kneekick.jpg','./ex-kneeplank.jpg','./ex-kneepushup.jpg','./ex-kneeside.jpg',
  './ex-legraise.jpg','./ex-marchplace.jpg','./ex-mountainclimber.jpg','./ex-plank.jpg',
  './ex-pushup.jpg','./ex-quickpunch.jpg','./ex-revcrunch.jpg','./ex-sealjack.jpg',
  './ex-sideplank.jpg','./ex-situp.jpg','./ex-squat.jpg','./ex-squatthrust.jpg',
  './ex-swimmer.jpg','./ex-superman.jpg','./ex-pikepushup.jpg','./ex-toetouch.jpg','./ex-towelrow.jpg','./ex-tuckhollow.jpg',
  './ex-wallsit.jpg','./wu-armcircles.jpg','./wu-birddog.jpg','./wu-catcow.jpg',
  './wu-glutebridge.jpg','./wu-hipcircles.jpg','./wu-kneehug.jpg','./wu-march.jpg',
  './wu-torsotwist.jpg'
];

/* The other 146. Stills, then video. The three screenshot-*.png files at the
   end are only ever read by the browser's OWN install-prompt UI, never
   fetched by the running app — least essential, hence EXTRA. */
const EXTRA = [
  './ex-abroll.jpg','./ex-abrollstand.jpg','./ex-archerpushup.jpg','./ex-asiansquat.jpg',
  './ex-atomicpushup.jpg','./ex-bearcrawl.jpg','./ex-bearhold.jpg','./ex-benchdip.jpg',
  './ex-bike.jpg','./ex-birddog.jpg','./ex-boxpistol.jpg','./ex-broadjump.jpg',
  './ex-bulgarian.jpg','./ex-btbalance.jpg','./ex-btpushup.jpg','./ex-btsideplank.jpg',
  './ex-btsquat.jpg','./ex-ruckstepup.jpg','./ex-rucksquat.jpg','./ex-ruckgm.jpg',
  './ex-ruckcarry.jpg','./ex-sbaglift.jpg','./ex-sbagshuttle.jpg','./ex-rushes.jpg',
  './ex-sbagdrag.jpg','./ex-burpeetuck.jpg','./ex-count8.jpg','./ex-calfraise.jpg',
  './ex-chinup.jpg','./ex-closepushup.jpg','./ex-copenhagen.jpg','./ex-cossack.jpg',
  './ex-crabwalk.jpg','./ex-crossclimber.jpg','./ex-dbbench.jpg','./ex-dbcarry.jpg',
  './ex-dbcp.jpg','./ex-dbcurl.jpg','./ex-dbdevil.jpg','./ex-dbfloor.jpg',
  './ex-dbgoblet.jpg','./ex-dblunge.jpg','./ex-dbmanmaker.jpg','./ex-dbpress.jpg',
  './ex-dbrdl.jpg','./ex-dbrenegade.jpg','./ex-dbrow.jpg','./ex-dbthruster.jpg',
  './ex-dbtwist.jpg','./ex-dbpallof.jpg','./ex-deadhang.jpg','./ex-declinepushup.jpg',
  './ex-diamondpushup.jpg','./ex-dipknee.jpg','./ex-dips.jpg','./ex-dragonflag.jpg',
  './ex-dragonflagfull.jpg','./ex-elevatedpike.jpg','./ex-extplank.jpg','./ex-fastfeet.jpg',
  './ex-flutter.jpg','./ex-halfburpee.jpg','./ex-hanglegraise.jpg','./ex-highknees.jpg',
  './ex-hindupushup.jpg','./ex-hiplift.jpg','./ex-hipthrust.jpg','./ex-hollowflutter.jpg',
  './ex-hollowrock.jpg','./ex-hspushup.jpg','./ex-inclinepushup.jpg','./ex-invertedrowelev.jpg',
  './ex-isoclimber.jpg','./ex-kbcarry.jpg','./ex-kbcp.jpg','./ex-kbgoblet.jpg',
  './ex-kbhalo.jpg','./ex-kbheli.jpg','./ex-kblunge.jpg','./ex-kbrdl.jpg',
  './ex-kbrow.jpg','./ex-kbsnatch.jpg','./ex-kbswing.jpg','./ex-kbtgu.jpg',
  './ex-kbthruster.jpg','./ex-kbwindmill.jpg','./ex-kbsuitcase.jpg','./ex-kbfigure8.jpg',
  './ex-kbrenegade.jpg','./ex-kbhighpull.jpg','./ex-kneeraise.jpg','./ex-kneetoelbow.jpg',
  './ex-latshuffle.jpg','./ex-legcircle.jpg','./ex-longplank.jpg','./ex-lsit.jpg',
  './ex-march.jpg','./ex-mbsitup.jpg','./ex-mbslam.jpg','./ex-mbtwist.jpg',
  './ex-mbchop.jpg','./ex-negpullup.jpg','./ex-nordic.jpg',
  './ex-pistol.jpg','./ex-plegraise.jpg','./ex-ppushup.jpg','./ex-tucklsit.jpg',
  './ex-plankjack.jpg','./ex-plankleg.jpg','./ex-plankrot.jpg','./ex-planktap.jpg',
  './ex-pseudoplanche.jpg','./ex-pullup.jpg','./ex-reverselunge.jpg','./ex-reverseplank.jpg',
  './ex-ropeslam.jpg','./ex-ropewave.jpg','./ex-ropeplank.jpg','./ex-ruck.jpg',
  './ex-russiantwist.jpg','./ex-sbhamcurl.jpg','./ex-sbrollout.jpg','./ex-sbstir.jpg',
  './ex-scappull.jpg','./ex-scissors.jpg','./ex-seatedtwist.jpg','./ex-shadowbox.jpg',
  './ex-sidedip.jpg','./ex-sideplankreach.jpg','./ex-sideplankraise.jpg','./ex-ytwraise.jpg','./ex-singlebridge.jpg','./ex-singlecalf.jpg',
  './ex-sissysquat.jpg','./ex-sitthrust.jpg','./ex-situptwist.jpg','./ex-skater.jpg',
  './ex-skaterground.jpg','./ex-skip.jpg','./ex-slrdl.jpg','./ex-spidermanpushup.jpg',
  './ex-splitjump.jpg','./ex-splitsquat.jpg','./ex-sprawl.jpg','./ex-sprint.jpg','./ex-steadyrun.jpg',
  './ex-squatjack.jpg','./ex-standingoblique.jpg','./ex-superpushup.jpg',
  './ex-tablerow.jpg','./ex-tempopushup.jpg','./ex-tuckjump.jpg',
  './ex-tuckvup.jpg','./ex-typewriter.jpg','./ex-vertcrunch.jpg','./ex-vsit.jpg',
  './ex-vup.jpg','./ex-walkinglunge.jpg','./ex-wallhandstand.jpg','./ex-wallwalk.jpg',
  './ex-warriorthree.jpg','./ex-weightedtwist.jpg','./ex-widepullup.jpg','./ex-windshield.jpg',
  './notif-hlr.jpg','./phys-1.jpg','./phys-2.jpg','./phys-3.jpg',
  './phys-4.jpg','./phys-5.jpg','./screenshot-today.png','./screenshot-fuel.png',
  './screenshot-progress.png','./ex-atomicpushup.mp4','./ex-birddog.mp4','./ex-burpee.mp4',
  './ex-squatthrust.mp4','./ex-inchworm.mp4','./ex-cossack.mp4','./ex-abroll.mp4',
  './ex-halfburpee.mp4','./ex-jumpingjack.mp4','./ex-jumpsquat.mp4',
  './ex-kbheli.mp4','./ex-kbtgu.mp4','./ex-pistol.mp4',
  './ex-nordic.mp4','./ex-kbhalo.mp4','./ex-splitsquat.mp4','./ex-glutebridge.mp4','./ex-fistpushup.mp4',
  './ex-crunch.mp4','./ex-dbgoblet.mp4',
  './ex-superpushup.mp4','./ex-kbswing.mp4','./ex-sbaglift.mp4','./ex-rushes.mp4',
  './ex-sbagdrag.mp4','./ex-hanglegraise.mp4','./ex-invertedrow.mp4','./ex-pushup.mp4','./ex-deadbug.mp4','./ex-count8.mp4','./ex-dragonflag.mp4','./ex-squatjack.mp4','./ex-sideplankreach.mp4','./ex-sideplankraise.mp4','./ex-ytwraise.mp4','./ex-sbagshuttle.mp4','./ex-hollowflutter.mp4','./ex-reverselunge.mp4','./ex-kbrow.mp4','./ex-reverseplank.mp4','./ex-bicycle.mp4','./ex-dbfloor.mp4','./ex-hiplift.mp4','./ex-standingoblique.mp4','./ex-kbrenegade.mp4','./ex-hindupushup.mp4','./ex-inclinepushup.mp4','./ex-vertcrunch.mp4','./ex-tempopushup.mp4','./ex-dbrdl.mp4','./ex-chinup.mp4','./ex-dbpallof.mp4','./ex-pikepushup.mp4','./ex-plankjack.mp4','./ex-mountainclimber.mp4','./ex-crossclimber.mp4','./ex-sprawl.mp4','./ex-pseudoplanche.mp4','./ex-typewriter.mp4','./ex-highknees.mp4','./ex-fastfeet.mp4','./ex-flutter.mp4','./ex-hollowrock.mp4','./ex-legraise.mp4','./ex-singlebridge.mp4','./ex-hipthrust.mp4','./ex-situp.mp4','./ex-russiantwist.mp4','./ex-weightedtwist.mp4','./ex-sidedip.mp4','./ex-kneeraise.mp4','./ex-invertedrowelev.mp4','./ex-crabwalk.mp4','./ex-bearcrawl.mp4','./ex-plankrot.mp4','./ex-squat.mp4','./ex-archerpushup.mp4','./ex-boxpistol.mp4','./ex-broadjump.mp4','./ex-bulgarian.mp4','./ex-buttkick.mp4','./ex-closepushup.mp4','./ex-dbcurl.mp4','./ex-dbpress.mp4','./ex-dbrenegade.mp4','./ex-dbthruster.mp4','./ex-declinepushup.mp4','./ex-diamondpushup.mp4','./ex-kbgoblet.mp4','./ex-kbhighpull.mp4','./ex-kneekick.mp4','./ex-kneepushup.mp4','./ex-kneetoelbow.mp4','./ex-latshuffle.mp4','./ex-march.mp4','./ex-mbsitup.mp4','./ex-negpullup.mp4','./ex-plankleg.mp4','./ex-planktap.mp4','./ex-quickpunch.mp4','./ex-revcrunch.mp4','./ex-scissors.mp4','./ex-sealjack.mp4','./ex-sissysquat.mp4','./ex-situptwist.mp4','./ex-skater.mp4','./ex-spidermanpushup.mp4','./ex-tuckvup.mp4','./ex-vup.mp4','./ex-elevatedpike.mp4','./ex-pullup.mp4','./ex-dblunge.mp4','./ex-calfraise.mp4','./ex-kbcarry.mp4','./ex-dbrow.mp4','./ex-dbbench.mp4','./ex-slrdl.mp4','./ex-marchplace.mp4','./ex-scappull.mp4','./ex-widepullup.mp4','./ex-dips.mp4','./ex-dipknee.mp4','./ex-plegraise.mp4','./ex-ppushup.mp4','./ex-btsquat.mp4','./ex-btpushup.mp4','./ex-rucksquat.mp4','./ex-kblunge.mp4','./ex-walkinglunge.mp4','./ex-dbcarry.mp4','./ex-kbsuitcase.mp4','./ex-ruck.mp4','./ex-steadyrun.mp4','./ex-sprint.mp4','./ex-ruckcarry.mp4','./ex-kbrdl.mp4','./ex-ruckgm.mp4','./ex-ruckstepup.mp4','./ex-dbcp.mp4','./ex-kbcp.mp4','./ex-kbsnatch.mp4','./ex-kbwindmill.mp4','./ex-kbthruster.mp4','./ex-singlecalf.mp4','./ex-mbslam.mp4','./ex-mbchop.mp4','./ex-mbtwist.mp4','./ex-dbtwist.mp4','./ex-heeltouch.mp4','./ex-seatedtwist.mp4','./ex-toetouch.mp4','./ex-benchdip.mp4','./ex-legcircle.mp4','./ex-swimmer.mp4','./ex-tuckjump.mp4','./ex-shadowbox.mp4','./ex-splitjump.mp4','./ex-sbrollout.mp4','./ex-sbstir.mp4','./ex-sitthrust.mp4','./ex-skaterground.mp4','./ex-burpeetuck.mp4','./ex-hspushup.mp4','./ex-tablerow.mp4','./ex-towelrow.mp4','./ex-dragonflagfull.mp4','./ex-ropeslam.mp4','./ex-ropeplank.mp4','./ex-ropewave.mp4','./ex-bike.mp4','./ex-skip.mp4','./ex-wallwalk.mp4','./ex-windshield.mp4','./ex-kbfigure8.mp4','./ex-dbdevil.mp4','./ex-dbmanmaker.mp4','./ex-plank.mp4','./ex-extplank.mp4','./ex-longplank.mp4','./ex-vsit.mp4','./ex-superman.mp4','./ex-bearhold.mp4','./ex-isoclimber.mp4','./ex-lsit.mp4','./ex-hollow.mp4','./ex-wallhandstand.mp4','./ex-wallsit.mp4','./ex-deadhang.mp4','./ex-btbalance.mp4','./ex-tuckhollow.mp4','./ex-tucklsit.mp4','./ex-sideplank.mp4','./ex-btsideplank.mp4','./ex-asiansquat.mp4','./ex-warriorthree.mp4','./ex-kneeplank.mp4','./ex-kneeside.mp4','./ex-abrollstand.mp4','./ex-copenhagen.mp4','./wu-march.mp4'
];

/* The union, and still the single source of truth for "what ships offline". */
const SHELL = [...CORE, ...SHELL_MIN, ...FIRST_RUN, ...EXTRA];

/* ---- Media that survives an update (v549) ----------------------------------
   Every release renames CACHE, and the activate cleanup deletes the old one —
   which is right for the page and the code, and was wrong for the pictures:
   the whole library of exercise photos and video re-downloaded on every
   version, on a phone, for bytes that had not changed.

   So images, video and the font live in a second cache whose name does NOT
   move with the version. The name deliberately fails MINE, so neither the
   activate cleanup here nor the page's self-update teardown can reach it; the
   trailing number is a schema number, bumped only to throw the whole thing
   away if this design ever has to be replaced.

   What a fixed name loses is the free invalidation a renamed cache gave. That
   comes back as MEDIA_REV: a short content hash for every media entry, written
   by tools/media-rev.mjs and checked by the build. The worker hashes the bytes
   it fetched and keeps them only when the hash matches — so a CDN still
   serving the old picture after a deploy cannot poison the cache — and prunes
   a stored copy whose hash is no longer listed. */
const MEDIA = 'coreforge-media-1';
const REV_HEADER = 'x-cf-rev';
/* MEDIA_REV:BEGIN — generated by tools/media-rev.mjs; never edit by hand */
const MEDIA_REV = {
  "archivo.woff2":"8f704806dbed",
  "cd-breathing.jpg":"288e9370c71c",
  "cd-catcow.jpg":"786763dcfdf1",
  "cd-childs.jpg":"758120f2466e",
  "cd-cobra.jpg":"da2e8ba12baa",
  "cd-knees.jpg":"d55e5888b709",
  "cd-twistleft.jpg":"7b3b24fa226c",
  "cd-twistright.jpg":"80e6c81700cb",
  "coach-sarge.jpg":"60675d333d4c",
  "ex-abroll.jpg":"3862bf26cbc2",
  "ex-abroll.mp4":"a04b5412baf4",
  "ex-abrollstand.jpg":"26e951fec855",
  "ex-abrollstand.mp4":"0f23c8d76734",
  "ex-archerpushup.jpg":"c623a667b115",
  "ex-archerpushup.mp4":"a7097e127ab3",
  "ex-asiansquat.jpg":"ea4ec0ffe9fd",
  "ex-asiansquat.mp4":"cc727845b7db",
  "ex-atomicpushup.jpg":"f6189368dcc3",
  "ex-atomicpushup.mp4":"f4215e519ee0",
  "ex-bearcrawl.jpg":"a99a0bbcd7b0",
  "ex-bearcrawl.mp4":"eea538e70104",
  "ex-bearhold.jpg":"14518eaa1cbc",
  "ex-bearhold.mp4":"b63e9783ee3b",
  "ex-benchdip.jpg":"8b2150273296",
  "ex-benchdip.mp4":"186a69b7ff5c",
  "ex-bicycle.jpg":"66c7050ebf68",
  "ex-bicycle.mp4":"5ef5e511f3b9",
  "ex-bike.jpg":"2ec66c3abc27",
  "ex-bike.mp4":"5b44d56b0d5c",
  "ex-birddog.jpg":"3880de7117da",
  "ex-birddog.mp4":"a242cdc2b955",
  "ex-boxpistol.jpg":"877daaec711f",
  "ex-boxpistol.mp4":"db2c0a25a863",
  "ex-broadjump.jpg":"5fefe08af2f9",
  "ex-broadjump.mp4":"c3310fe62f0f",
  "ex-btbalance.jpg":"2c2698f851f6",
  "ex-btbalance.mp4":"d827fbb1e9ee",
  "ex-btpushup.jpg":"a149f344e314",
  "ex-btpushup.mp4":"ece3c5afe1b2",
  "ex-btsideplank.jpg":"2f5c55e893e8",
  "ex-btsideplank.mp4":"d6a8b8ecfce5",
  "ex-btsquat.jpg":"15636bcb52e0",
  "ex-btsquat.mp4":"f95594268d2b",
  "ex-bulgarian.jpg":"059b5bad378e",
  "ex-bulgarian.mp4":"531fcc8c06bc",
  "ex-burpee.jpg":"dffb13694588",
  "ex-burpee.mp4":"fda941dad7c4",
  "ex-burpeetuck.jpg":"35dfd788032e",
  "ex-burpeetuck.mp4":"bdf590c3f49c",
  "ex-buttkick.jpg":"096d7fa51a0e",
  "ex-buttkick.mp4":"c16f13c7a769",
  "ex-calfraise.jpg":"9d08aa4eff27",
  "ex-calfraise.mp4":"59d946b15233",
  "ex-chinup.jpg":"c5830a505309",
  "ex-chinup.mp4":"92e7b2e8b343",
  "ex-closepushup.jpg":"5ef82f96a992",
  "ex-closepushup.mp4":"b84b3c095ccc",
  "ex-copenhagen.jpg":"6ec0ef6259f1",
  "ex-copenhagen.mp4":"fd479e7ea7f1",
  "ex-cossack.jpg":"7954ab46b168",
  "ex-cossack.mp4":"24b7cbe29c92",
  "ex-count8.jpg":"2c8863de2d96",
  "ex-count8.mp4":"e19a0618584a",
  "ex-crabwalk.jpg":"b795ba5eb532",
  "ex-crabwalk.mp4":"852297b81f36",
  "ex-crossclimber.jpg":"df47aa56d27b",
  "ex-crossclimber.mp4":"bd96366e4fbf",
  "ex-crunch.jpg":"36e371e25fb9",
  "ex-crunch.mp4":"757bc25a4b9a",
  "ex-dbbench.jpg":"6ba36e6ea805",
  "ex-dbbench.mp4":"d8807869be28",
  "ex-dbcarry.jpg":"bab8f8b26d75",
  "ex-dbcarry.mp4":"e7bfccc44b12",
  "ex-dbcp.jpg":"0816b9bc2318",
  "ex-dbcp.mp4":"9753b7bbb657",
  "ex-dbcurl.jpg":"8ab9d54b23da",
  "ex-dbcurl.mp4":"38c2fff20595",
  "ex-dbdevil.jpg":"5460c9b6b35a",
  "ex-dbdevil.mp4":"172fa9e189ba",
  "ex-dbfloor.jpg":"40623f07d475",
  "ex-dbfloor.mp4":"d6ba677a177f",
  "ex-dbgoblet.jpg":"ffcfa8603818",
  "ex-dbgoblet.mp4":"e1490219cf5e",
  "ex-dblunge.jpg":"d12b7e694d34",
  "ex-dblunge.mp4":"4c6b721da076",
  "ex-dbmanmaker.jpg":"d88224ae53e2",
  "ex-dbmanmaker.mp4":"8d1dc32b48c7",
  "ex-dbpallof.jpg":"51a2349877be",
  "ex-dbpallof.mp4":"167e08862a30",
  "ex-dbpress.jpg":"ce28d7371147",
  "ex-dbpress.mp4":"8b09e1c3b430",
  "ex-dbrdl.jpg":"90c0483def39",
  "ex-dbrdl.mp4":"c5c6aabb0958",
  "ex-dbrenegade.jpg":"c066a444d731",
  "ex-dbrenegade.mp4":"ca04ffeaa327",
  "ex-dbrow.jpg":"91becb70e0aa",
  "ex-dbrow.mp4":"497faf8a8e41",
  "ex-dbthruster.jpg":"fdaf5aca0331",
  "ex-dbthruster.mp4":"684eb118eb9b",
  "ex-dbtwist.jpg":"294a693c62c7",
  "ex-dbtwist.mp4":"8f16fde9e8a8",
  "ex-deadbug.jpg":"063385c8863c",
  "ex-deadbug.mp4":"a43109fa49cd",
  "ex-deadhang.jpg":"2340d387d9cc",
  "ex-deadhang.mp4":"c49ebcb8277f",
  "ex-declinepushup.jpg":"6e0aef5eb646",
  "ex-declinepushup.mp4":"6e4742368d63",
  "ex-diamondpushup.jpg":"4123d65c78c9",
  "ex-diamondpushup.mp4":"e135c2afc451",
  "ex-dipknee.jpg":"38c1201039f4",
  "ex-dipknee.mp4":"309381341c38",
  "ex-dips.jpg":"ea456a4a3991",
  "ex-dips.mp4":"1f0bff0e1957",
  "ex-dragonflag.jpg":"a4f567dd0558",
  "ex-dragonflag.mp4":"e8349af58c98",
  "ex-dragonflagfull.jpg":"6b10701057dc",
  "ex-dragonflagfull.mp4":"b876e2c5623d",
  "ex-elevatedpike.jpg":"325a0a713034",
  "ex-elevatedpike.mp4":"0573895303cc",
  "ex-extplank.jpg":"9f698670237c",
  "ex-extplank.mp4":"90f5532c795e",
  "ex-fastfeet.jpg":"8c38c00bc869",
  "ex-fastfeet.mp4":"0ad7aaadc76c",
  "ex-fistpushup.jpg":"fb0edaaee413",
  "ex-fistpushup.mp4":"d5852a8b5628",
  "ex-flutter.jpg":"8c29422a6a1e",
  "ex-flutter.mp4":"97e73b105f19",
  "ex-glutebridge.jpg":"8eeb73c5680a",
  "ex-glutebridge.mp4":"221ce073f06e",
  "ex-halfburpee.jpg":"4257fbd7e92f",
  "ex-halfburpee.mp4":"95702937f882",
  "ex-hanglegraise.jpg":"a3a1400c7d24",
  "ex-hanglegraise.mp4":"cb68cd96e2e9",
  "ex-heeltouch.jpg":"7bad42e4abe3",
  "ex-heeltouch.mp4":"f55b6c953320",
  "ex-highknees.jpg":"c0e666a1c45f",
  "ex-highknees.mp4":"0aa3b541e36d",
  "ex-hindupushup.jpg":"01cea7cf4fd3",
  "ex-hindupushup.mp4":"446fd1201b36",
  "ex-hiplift.jpg":"aa1bd91a0cbb",
  "ex-hiplift.mp4":"293bcde4eaad",
  "ex-hipthrust.jpg":"a31ca11e9d93",
  "ex-hipthrust.mp4":"c3cc216f7a38",
  "ex-hollow.jpg":"54e889fad292",
  "ex-hollow.mp4":"4971bc5289e6",
  "ex-hollowflutter.jpg":"91b58848f735",
  "ex-hollowflutter.mp4":"b9fbfe34dc9d",
  "ex-hollowrock.jpg":"4027e4c9c92e",
  "ex-hollowrock.mp4":"e5ba1f6d0062",
  "ex-hspushup.jpg":"ac9d8fa01762",
  "ex-hspushup.mp4":"44f9a21b3d91",
  "ex-inchworm.jpg":"dee79aed3012",
  "ex-inchworm.mp4":"f93f48644b37",
  "ex-inclinepushup.jpg":"37abc52475f3",
  "ex-inclinepushup.mp4":"546dbc02b7e3",
  "ex-invertedrow.jpg":"8d0aa39f52d6",
  "ex-invertedrow.mp4":"b408936d7e6b",
  "ex-invertedrowelev.jpg":"dae7206e54aa",
  "ex-invertedrowelev.mp4":"9069a32db98a",
  "ex-isoclimber.jpg":"2c241bb2148f",
  "ex-isoclimber.mp4":"bb64b710a157",
  "ex-jumpingjack.jpg":"2dc1bb20414d",
  "ex-jumpingjack.mp4":"8f6eb1620b85",
  "ex-jumpsquat.jpg":"167fe45151af",
  "ex-jumpsquat.mp4":"367646b10416",
  "ex-kbcarry.jpg":"57d6049fff5d",
  "ex-kbcarry.mp4":"4315a7bad47a",
  "ex-kbcp.jpg":"40f31f9b48b8",
  "ex-kbcp.mp4":"626564ac17d5",
  "ex-kbfigure8.jpg":"da703f7c94d9",
  "ex-kbfigure8.mp4":"5ee640796a96",
  "ex-kbgoblet.jpg":"e4d4fd533b4b",
  "ex-kbgoblet.mp4":"a5a9b3815b44",
  "ex-kbhalo.jpg":"eeb76d9c4553",
  "ex-kbhalo.mp4":"699b918be161",
  "ex-kbheli.jpg":"59dd7c9b202c",
  "ex-kbheli.mp4":"152a9532a89f",
  "ex-kbhighpull.jpg":"582d7a64e820",
  "ex-kbhighpull.mp4":"487143dd0912",
  "ex-kblunge.jpg":"e24650d1f13f",
  "ex-kblunge.mp4":"bfbc9fcc54f2",
  "ex-kbrdl.jpg":"07d6c57907fb",
  "ex-kbrdl.mp4":"cdb5ec1b344a",
  "ex-kbrenegade.jpg":"058d9748edd2",
  "ex-kbrenegade.mp4":"526126a1f30d",
  "ex-kbrow.jpg":"1a412f41587e",
  "ex-kbrow.mp4":"6590fc1e99bf",
  "ex-kbsnatch.jpg":"1a594029fd89",
  "ex-kbsnatch.mp4":"ccfb7fbccf82",
  "ex-kbsuitcase.jpg":"3e127d3378aa",
  "ex-kbsuitcase.mp4":"8a50e841ce45",
  "ex-kbswing.jpg":"caedc52b5a1a",
  "ex-kbswing.mp4":"92fbdb0e519f",
  "ex-kbtgu.jpg":"9702b8a7cd23",
  "ex-kbtgu.mp4":"d121425d7525",
  "ex-kbthruster.jpg":"b138e7352930",
  "ex-kbthruster.mp4":"e013ac64ea1f",
  "ex-kbwindmill.jpg":"e63445b1aec8",
  "ex-kbwindmill.mp4":"2300010883ad",
  "ex-kneekick.jpg":"a4e39c1bf43a",
  "ex-kneekick.mp4":"dcbdf2e35a56",
  "ex-kneeplank.jpg":"4d505023c54a",
  "ex-kneeplank.mp4":"f9c74b5da890",
  "ex-kneepushup.jpg":"f7192859ef17",
  "ex-kneepushup.mp4":"b1e9a1873358",
  "ex-kneeraise.jpg":"e444d71afac2",
  "ex-kneeraise.mp4":"be160b0b4174",
  "ex-kneeside.jpg":"abb10ddb829f",
  "ex-kneeside.mp4":"af5ccf05a502",
  "ex-kneetoelbow.jpg":"33a57b973204",
  "ex-kneetoelbow.mp4":"dabe4ae34abe",
  "ex-latshuffle.jpg":"ec36cc5abdef",
  "ex-latshuffle.mp4":"85a630e5e937",
  "ex-legcircle.jpg":"ddc6ebe11769",
  "ex-legcircle.mp4":"ad1496e0a078",
  "ex-legraise.jpg":"9e2f515ef300",
  "ex-legraise.mp4":"4aca1295c11a",
  "ex-longplank.jpg":"66bd5a29e23f",
  "ex-longplank.mp4":"7769f567dcc7",
  "ex-lsit.jpg":"0b7c69ec34d8",
  "ex-lsit.mp4":"0b544e2e7606",
  "ex-march.jpg":"11c039847b11",
  "ex-march.mp4":"85dbd76fe5d3",
  "ex-marchplace.jpg":"69685ddece31",
  "ex-marchplace.mp4":"a7db5320ca8d",
  "ex-mbchop.jpg":"a6c45a544cf3",
  "ex-mbchop.mp4":"1ed0a464df03",
  "ex-mbsitup.jpg":"138f46cdad56",
  "ex-mbsitup.mp4":"cfca3ce2677a",
  "ex-mbslam.jpg":"7ba7b95ce732",
  "ex-mbslam.mp4":"cdb4327e549e",
  "ex-mbtwist.jpg":"1669793289c8",
  "ex-mbtwist.mp4":"c4e0d9958ce3",
  "ex-mountainclimber.jpg":"a869c19b7881",
  "ex-mountainclimber.mp4":"efb69aa48b71",
  "ex-negpullup.jpg":"cab675be6495",
  "ex-negpullup.mp4":"2bc9180bc531",
  "ex-nordic.jpg":"26bab749b883",
  "ex-nordic.mp4":"691beef8db6f",
  "ex-pikepushup.jpg":"77b5c416c5ec",
  "ex-pikepushup.mp4":"5a46a8ac9428",
  "ex-pistol.jpg":"26919b7c31b2",
  "ex-pistol.mp4":"5f340730f7f4",
  "ex-plank.jpg":"acd4ff7c19d4",
  "ex-plank.mp4":"82f07de93b3f",
  "ex-plankjack.jpg":"8ad99f027f94",
  "ex-plankjack.mp4":"a99495261f27",
  "ex-plankleg.jpg":"bd88deb45c5c",
  "ex-plankleg.mp4":"e81193e53140",
  "ex-plankrot.jpg":"4e9958ff25e5",
  "ex-plankrot.mp4":"06b8798cb2da",
  "ex-planktap.jpg":"dabf33bdc420",
  "ex-planktap.mp4":"f4e6e79acc48",
  "ex-plegraise.jpg":"47af3ce6f085",
  "ex-plegraise.mp4":"f4d687e07067",
  "ex-ppushup.jpg":"85d8d9a6c658",
  "ex-ppushup.mp4":"2055dde03bec",
  "ex-pseudoplanche.jpg":"9a0ca7197757",
  "ex-pseudoplanche.mp4":"6a7ecd5b4bc3",
  "ex-pullup.jpg":"86a4decfd367",
  "ex-pullup.mp4":"156cb761dc0f",
  "ex-pushup.jpg":"d28e6be1f1a0",
  "ex-pushup.mp4":"98c287b048bc",
  "ex-quickpunch.jpg":"c902a0eb6263",
  "ex-quickpunch.mp4":"c90d8ae97927",
  "ex-revcrunch.jpg":"70ddfab58d80",
  "ex-revcrunch.mp4":"1113fe1e8a3f",
  "ex-reverselunge.jpg":"44a1903e7ebc",
  "ex-reverselunge.mp4":"3f52f409727b",
  "ex-reverseplank.jpg":"79f42c4f6a95",
  "ex-reverseplank.mp4":"93eb0ff26289",
  "ex-ropeplank.jpg":"ccd50f29a85a",
  "ex-ropeplank.mp4":"0772f723ef33",
  "ex-ropeslam.jpg":"7c44e4815344",
  "ex-ropeslam.mp4":"a400ab6e5e47",
  "ex-ropewave.jpg":"40cce9cabb46",
  "ex-ropewave.mp4":"0d43bac51b4d",
  "ex-ruck.jpg":"27302c745b82",
  "ex-ruck.mp4":"74759e7b2ec6",
  "ex-ruckcarry.jpg":"172a2c2f8815",
  "ex-ruckcarry.mp4":"9e5dae757c2f",
  "ex-ruckgm.jpg":"07959daf34c9",
  "ex-ruckgm.mp4":"b2284f24e6fa",
  "ex-rucksquat.jpg":"0c2fb8cbfcc4",
  "ex-rucksquat.mp4":"650db47a9848",
  "ex-ruckstepup.jpg":"3b25ee076bab",
  "ex-ruckstepup.mp4":"99656e43a0cb",
  "ex-rushes.jpg":"6d192c1406c4",
  "ex-rushes.mp4":"b1751ff7dd5d",
  "ex-russiantwist.jpg":"2bc8e52f6464",
  "ex-russiantwist.mp4":"90f22d4587f1",
  "ex-sbagdrag.jpg":"abaeace76660",
  "ex-sbagdrag.mp4":"49b7fe1f72e4",
  "ex-sbaglift.jpg":"337e3a422c9d",
  "ex-sbaglift.mp4":"db59be2dfc6c",
  "ex-sbagshuttle.jpg":"06cff029c28c",
  "ex-sbagshuttle.mp4":"628dd8969ef8",
  "ex-sbhamcurl.jpg":"4b603d6d6429",
  "ex-sbrollout.jpg":"bb88474ee943",
  "ex-sbrollout.mp4":"bbcd28d72640",
  "ex-sbstir.jpg":"7f4fb6681f07",
  "ex-sbstir.mp4":"b74f8236e328",
  "ex-scappull.jpg":"3ee427909250",
  "ex-scappull.mp4":"41a5b18918f4",
  "ex-scissors.jpg":"1dffc6b57064",
  "ex-scissors.mp4":"71b1c915ce27",
  "ex-sealjack.jpg":"e46c31679aa5",
  "ex-sealjack.mp4":"d878a2aad4c6",
  "ex-seatedtwist.jpg":"974b7d6a2b57",
  "ex-seatedtwist.mp4":"54ad98fba5d3",
  "ex-shadowbox.jpg":"fdbd51be0a1e",
  "ex-shadowbox.mp4":"601430b0f976",
  "ex-sidedip.jpg":"7dab4956cdfa",
  "ex-sidedip.mp4":"97bf0de072cb",
  "ex-sideplank.jpg":"82c3721f87cf",
  "ex-sideplank.mp4":"a2a3c5552d42",
  "ex-sideplankraise.jpg":"614636413e76",
  "ex-sideplankraise.mp4":"5076b3a9208a",
  "ex-sideplankreach.jpg":"b0d667e08175",
  "ex-sideplankreach.mp4":"720ab5a3fda0",
  "ex-singlebridge.jpg":"ec31494d6469",
  "ex-singlebridge.mp4":"d16af25e211d",
  "ex-singlecalf.jpg":"e406a9465c02",
  "ex-singlecalf.mp4":"ae4ad5c2e24c",
  "ex-sissysquat.jpg":"838dec073ea3",
  "ex-sissysquat.mp4":"08451f3f9f91",
  "ex-sitthrust.jpg":"5bcaaa8d446a",
  "ex-sitthrust.mp4":"f67a0f87eb01",
  "ex-situp.jpg":"55e82a01eb9c",
  "ex-situp.mp4":"da2bff1d67a8",
  "ex-situptwist.jpg":"fd0db4dd012e",
  "ex-situptwist.mp4":"b74302a4a934",
  "ex-skater.jpg":"5618cd739d31",
  "ex-skater.mp4":"278ee3e513ef",
  "ex-skaterground.jpg":"3e246a45d060",
  "ex-skaterground.mp4":"95c3d22246fe",
  "ex-skip.jpg":"c35f3b60fcf2",
  "ex-skip.mp4":"1f37928f6ec6",
  "ex-slrdl.jpg":"f1406d47a784",
  "ex-slrdl.mp4":"ebcff932d1dd",
  "ex-spidermanpushup.jpg":"eb9844ea64df",
  "ex-spidermanpushup.mp4":"913a974666e0",
  "ex-splitjump.jpg":"1d3dd62336f1",
  "ex-splitjump.mp4":"2f822a3bd7e0",
  "ex-splitsquat.jpg":"8bd940907dee",
  "ex-splitsquat.mp4":"6aa850e553fc",
  "ex-sprawl.jpg":"582a101ecddd",
  "ex-sprawl.mp4":"218ccecb9535",
  "ex-sprint.jpg":"7768933614ba",
  "ex-sprint.mp4":"c518fe6ed6f3",
  "ex-squat.jpg":"e5c6899e0792",
  "ex-squat.mp4":"e06c773f9f7d",
  "ex-squatjack.jpg":"2865920be3c0",
  "ex-squatjack.mp4":"806c2b731d81",
  "ex-squatthrust.jpg":"00f0d68d2ceb",
  "ex-squatthrust.mp4":"994586bb435a",
  "ex-standingoblique.jpg":"fb4b8b7cf1f2",
  "ex-standingoblique.mp4":"ed3edb73822d",
  "ex-steadyrun.jpg":"44895f61b912",
  "ex-steadyrun.mp4":"1d246e2899ad",
  "ex-superman.jpg":"7837d4dbb4f2",
  "ex-superman.mp4":"e48e1aea2b40",
  "ex-superpushup.jpg":"53aeb08e499d",
  "ex-superpushup.mp4":"7ba8fc89ad9c",
  "ex-swimmer.jpg":"530a6df615ee",
  "ex-swimmer.mp4":"987d298ccacf",
  "ex-tablerow.jpg":"0882caae959a",
  "ex-tablerow.mp4":"22c09e0f7c1a",
  "ex-tempopushup.jpg":"855536bb5da4",
  "ex-tempopushup.mp4":"556af127e57f",
  "ex-toetouch.jpg":"d53903360b2b",
  "ex-toetouch.mp4":"c5ffd88e53ac",
  "ex-towelrow.jpg":"699fedbd18a1",
  "ex-towelrow.mp4":"f8dd7ea126ee",
  "ex-tuckhollow.jpg":"59fedc41596f",
  "ex-tuckhollow.mp4":"7bf662ec2db7",
  "ex-tuckjump.jpg":"89f4d668dc28",
  "ex-tuckjump.mp4":"01487714137f",
  "ex-tucklsit.jpg":"bd6509504f23",
  "ex-tucklsit.mp4":"6ac17e6abe40",
  "ex-tuckvup.jpg":"2890ee0d91c7",
  "ex-tuckvup.mp4":"01fd74a296a6",
  "ex-typewriter.jpg":"472b7e021cb4",
  "ex-typewriter.mp4":"e0117b8c99bb",
  "ex-vertcrunch.jpg":"5584071849e8",
  "ex-vertcrunch.mp4":"77c545cde8b8",
  "ex-vsit.jpg":"ff00333dbe1c",
  "ex-vsit.mp4":"0cb3fb81d3d0",
  "ex-vup.jpg":"2cc94264fc6c",
  "ex-vup.mp4":"a8f966ce2297",
  "ex-walkinglunge.jpg":"74b9a666de5d",
  "ex-walkinglunge.mp4":"01bbb81913d6",
  "ex-wallhandstand.jpg":"8bc9a6959505",
  "ex-wallhandstand.mp4":"9042b8bbe61b",
  "ex-wallsit.jpg":"89d05aae8fc0",
  "ex-wallsit.mp4":"3d9c8c69e725",
  "ex-wallwalk.jpg":"cccbd9d77b05",
  "ex-wallwalk.mp4":"636cabcd2921",
  "ex-warriorthree.jpg":"f2fbaff41369",
  "ex-warriorthree.mp4":"51b088bd1c3f",
  "ex-weightedtwist.jpg":"1933419efd79",
  "ex-weightedtwist.mp4":"6928ff48de0c",
  "ex-widepullup.jpg":"76be0d445f0f",
  "ex-widepullup.mp4":"3a8c311d9c14",
  "ex-windshield.jpg":"dc84e79087b8",
  "ex-windshield.mp4":"b54d5ff57d2a",
  "ex-ytwraise.jpg":"e234985e68e8",
  "ex-ytwraise.mp4":"48e6fa45e735",
  "hero.jpg":"2dfc956837fd",
  "icon-180-apple.png":"f62317c633a1",
  "icon-192-maskable.png":"b0b0c6efb4f8",
  "icon-192-v2.png":"9c45a17cd4d4",
  "icon-512-maskable.png":"ecfd65135816",
  "icon-512-v2.png":"c607eb567fcb",
  "notif-hlr.jpg":"b87761fcee25",
  "phys-1.jpg":"460f0e71d8ca",
  "phys-2.jpg":"6e5a96f7b796",
  "phys-3.jpg":"3b11989e4457",
  "phys-4.jpg":"78fb5867a052",
  "phys-5.jpg":"dd8c2daef0e3",
  "saira-stencil.woff2":"e1d94d29f436",
  "screenshot-fuel.png":"0fcf618dbcb6",
  "screenshot-progress.png":"158b97c67dde",
  "screenshot-today.png":"839ce1600b92",
  "wu-armcircles.jpg":"6c6fe972dcfc",
  "wu-birddog.jpg":"cf92785882e4",
  "wu-catcow.jpg":"9abe1fe1ad77",
  "wu-glutebridge.jpg":"e648bd9a0b5c",
  "wu-hipcircles.jpg":"ab491f05d01b",
  "wu-kneehug.jpg":"23ecd12f9ba0",
  "wu-march.jpg":"e7b0de46a3bd",
  "wu-march.mp4":"634fd5716ac3",
  "wu-torsotwist.jpg":"dc95165c4819"
};
/* MEDIA_REV:END */

const MEDIA_NAMES = Object.keys(MEDIA_REV);
const isMediaName = name => Object.prototype.hasOwnProperty.call(MEDIA_REV, name);

async function hashHex(buf) {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
}

/* The stored copy, but only when its hash is the one listed now. */
async function mediaHit(name) {
  try {
    const m = await caches.open(MEDIA);
    const hit = await m.match('./' + name);
    if (hit && hit.headers.get(REV_HEADER) === MEDIA_REV[name]) return hit;
  } catch (e) {}
  return null;
}

/* Keep a full 200 in the media cache when its bytes are the listed ones, and
   hand back a response either way: a mismatch is still served, just not kept. */
async function mediaKeep(name, res) {
  const buf = await res.arrayBuffer();
  const type = res.headers.get('content-type') || '';
  let rev = '';
  try { rev = await hashHex(buf); } catch (e) {}
  const headers = { 'content-type': type, 'content-length': String(buf.byteLength) };
  if (rev && rev === MEDIA_REV[name]) {
    try {
      const m = await caches.open(MEDIA);
      await m.put('./' + name, new Response(buf, { status: 200, headers: { ...headers, [REV_HEADER]: rev } }));
    } catch (e) {}
  }
  return new Response(buf, { status: 200, headers });
}

/* An older CoreForge cache that still holds media. Read during the window
   between an update and the top-up that drains it, so offline keeps working. */
async function legacyMedia(name) {
  try {
    const keys = (await caches.keys()).filter(k => MINE.test(k) && k !== CACHE);
    for (const k of keys) {
      const c = await caches.open(k);
      const hit = await c.match('./' + name);
      if (hit && hit.ok) return hit;
    }
  } catch (e) {}
  return null;
}

/* Move media out of every older CoreForge cache, then delete that cache. Only
   bytes whose hash is listed are moved; anything else is simply dropped and
   fetched again when it is needed. Resumable: a worker stopped half-way leaves
   the old cache in place and the next top-up carries on. */
async function drainLegacy() {
  const keys = (await caches.keys()).filter(k => MINE.test(k) && k !== CACHE);
  for (const k of keys) {
    const c = await caches.open(k);
    for (const req of await c.keys()) {
      const name = new URL(req.url).pathname.split('/').pop();
      if (!isMediaName(name) || await mediaHit(name)) continue;
      const res = await c.match(req);
      if (res && res.ok) { try { await mediaKeep(name, res); } catch (e) {} }
    }
    await caches.delete(k);
  }
}

/* A stored entry whose hash is no longer listed is a picture that changed or
   left the library. */
async function pruneMedia() {
  const m = await caches.open(MEDIA);
  for (const req of await m.keys()) {
    const name = new URL(req.url).pathname.split('/').pop();
    const hit = isMediaName(name) ? await m.match(req) : null;
    if (!hit || hit.headers.get(REV_HEADER) !== MEDIA_REV[name]) await m.delete(req);
  }
}

/* ---- Recorded coach voices (v560) ------------------------------------------
   One small file per coach per exercise, a hundred-odd megabytes all told, so
   none of it is in the offline pack: a file is fetched the first time a workout
   needs it and kept from then on. Like the pictures they live outside the
   version's own cache, so an update does not download them again. They need no
   hash list, because a recording that changes gets a new folder: its coach's own
   ("dir" in tools/voice-cast.json), or a new number for them all; the page's
   VOICE_DIR and this one must name the same folder. */
const VOICE = 'coreforge-voice-1';
const VOICE_DIR = 'voice/1/';
const VOICE_KEEP = 900;   // files; the oldest go first
/* Coaches' folders that were recorded again somewhere else (v561). */
const VOICE_RETIRED = ['canarmy', 'strongman', 'wrestle'];
async function serveVoice(req) {
  let c = null;
  try { c = await caches.open(VOICE); const hit = await c.match(req); if (hit) return hit; } catch (e) {}
  const res = await fetch(req);
  if (c && res.status === 200) {
    const copy = res.clone();
    try {
      await c.put(req, copy);
      const keys = await c.keys();
      for (let i = 0; i < keys.length - VOICE_KEEP; i++) await c.delete(keys[i]);
    } catch (e) {}   // a full phone still hears the line, it just is not kept
  }
  return res;
}
/* Recordings from a folder this version no longer reads. */
async function pruneVoice() {
  try {
    if (!await caches.has(VOICE)) return;
    const at = new URL(VOICE_DIR, self.registration.scope).pathname, c = await caches.open(VOICE);
    for (const r of await c.keys()) {
      const p = new URL(r.url).pathname;
      if (!p.startsWith(at) || VOICE_RETIRED.includes(p.slice(at.length).split('/')[0])) await c.delete(r);
    }
  } catch (e) {}
}

/* ---- Range requests --------------------------------------------------------
   A video element asks for byte ranges, and iOS Safari asks for the first two
   bytes before anything else. Handing it the whole cached file as a 200 is
   what left a black frame. These answer from the stored bytes: a 206 with the
   slice, a 416 for a range past the end, and the whole file for a header this
   cannot read (a multi-range request) — which is what the server would do. */
function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start, end;
  if (m[1] === '') {
    const n = Number(m[2]);
    if (!(n > 0)) return 'unsatisfiable';
    start = Math.max(0, size - n); end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
    if (m[2] !== '' && Number(m[2]) < start) return null;
  }
  if (start >= size) return 'unsatisfiable';
  return { start, end };
}
async function rangeResponse(res, header) {
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  const type = res.headers.get('content-type') || 'application/octet-stream';
  const r = parseRange(header, size);
  if (r === null) return new Response(buf, { status: 200, headers: { 'content-type': type, 'content-length': String(size), 'accept-ranges': 'bytes' } });
  if (r === 'unsatisfiable') return new Response('', { status: 416, headers: { 'content-range': 'bytes */' + size } });
  const part = buf.slice(r.start, r.end + 1);
  return new Response(part, { status: 206, headers: {
    'content-type': type, 'content-length': String(part.byteLength),
    'content-range': 'bytes ' + r.start + '-' + r.end + '/' + size, 'accept-ranges': 'bytes' } });
}

/* One path for every media request: the media cache, then an older CoreForge
   cache, then the network — fetched WHOLE, without the Range header, because a
   partial response cannot be cached — and then sliced if a range was asked. */
async function serveMedia(req, name) {
  const range = req.headers.get('range');
  let res = await mediaHit(name);
  if (!res) {
    const old = await legacyMedia(name);
    if (old) res = await mediaKeep(name, old);
  }
  if (!res) {
    let net;
    try { net = await fetch(req.url, { credentials: 'same-origin' }); } catch (e) { return Response.error(); }
    if (!net || net.status !== 200) return net || Response.error();
    res = await mediaKeep(name, net);
  }
  return range ? rangeResponse(res, range) : res;
}

/* Small batches with a breath between them. Six at a time is enough to keep a
   connection busy without monopolising it, and the pause hands bandwidth back
   to whatever the athlete is actually doing. */
const BATCH = 6;
const PAUSE_MS = 250;
const SETTLE_MS = 3000;   // let the page finish its own loading first

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function tellClients(msg) {
  const cs = await self.clients.matchAll({ includeUncontrolled: true });
  cs.forEach(c => { try { c.postMessage(msg); } catch (e) {} });
}

let topUpRunning = false;

/* Where a tier entry lives: media in MEDIA (hash-checked), the rest in CACHE. */
const mediaOf = u => { const n = String(u).replace(/^\.\//, ''); return isMediaName(n) ? n : null; };
async function have(c, u) {
  const n = mediaOf(u);
  return n ? !!(await mediaHit(n)) : !!(await c.match(u));
}
async function fill(c, u) {
  const n = mediaOf(u);
  if (!n) return c.add(u);
  const res = await fetch(u, { credentials: 'same-origin' });
  if (!res || res.status !== 200) throw new Error(u + ' ' + (res && res.status));
  await mediaKeep(n, res);
  if (!(await mediaHit(n))) throw new Error(u + ' did not match its listed hash');
}

/* Resumable by construction: a URL already in the cache is skipped, so a
   worker killed half-way simply carries on from where it stopped next time. */
async function topUp(force) {
  if (topUpRunning) return;
  topUpRunning = true;
  try {
    /* Respect an explicit data-saver. The app still works — everything is
       fetched on demand and cached on first view — it just does not pull 9 MB
       down uninvited on somebody's metered connection. */
    const saveData = !!(self.navigator && self.navigator.connection && self.navigator.connection.saveData);
    /* The old version's pictures move across first, and that costs no
       download, so it runs even under data-saver. */
    try { await drainLegacy(); await pruneMedia(); } catch (e) { console.warn('[sw] media drain stopped: ' + e); }
    if (saveData && !force) {
      await tellClients({ type: 'cf-precache', phase: 'skipped-savedata' });
      return;
    }
    await sleep(SETTLE_MS);
    const c = await caches.open(CACHE);
    /* SHELL_MIN is in here too, and first. It installs via Promise.allSettled,
       whose rejections are logged and then dropped — so anything that failed at
       install (the brand font, every icon, the manifest, privacy.html) was
       missing from the offline pack FOREVER, because the only retry mechanism
       in the worker never looked at that tier. Every entry is skip-if-cached,
       so a clean install pays one cache lookup each and nothing more. */
    const queue = [...SHELL_MIN, ...FIRST_RUN, ...EXTRA];
    const pending = [];
    for (const u of queue) if (!(await have(c, u))) pending.push(u);
    const total = queue.length;
    let done = total - pending.length;
    if (!pending.length) {
      await tellClients({ type: 'cf-precache', phase: 'complete', done: total, total });
      return;
    }
    await tellClients({ type: 'cf-precache', phase: 'start', done, total });
    for (let i = 0; i < pending.length; i += BATCH) {
      const batch = pending.slice(i, i + BATCH);
      const res = await Promise.allSettled(batch.map(u => fill(c, u)));
      done += res.length;
      const failed = res.filter(x => x.status === 'rejected').length;
      if (failed) console.warn('[sw] ' + failed + ' asset(s) in this batch failed; continuing');
      await tellClients({ type: 'cf-precache', phase: 'progress', done, total });
      if (i + BATCH < pending.length) await sleep(PAUSE_MS);
    }
    await tellClients({ type: 'cf-precache', phase: 'complete', done: total, total });
  } catch (e) {
    console.warn('[sw] top-up stopped: ' + e);
    await tellClients({ type: 'cf-precache', phase: 'error' });
  } finally {
    topUpRunning = false;
  }
}

/* Install is now small and quick: the shell only. cache.addAll() is still
   atomic for CORE — one 404 there means a broken app and the install should
   fail — while SHELL_MIN goes through allSettled so a single missing icon costs
   exactly that icon. */
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE);
    /* A picture already kept from an earlier version is not fetched again. */
    const res = await Promise.allSettled(SHELL_MIN.map(async u => { if (!(await have(c, u))) await fill(c, u); }));
    const failed = res.filter(x => x.status === 'rejected').length;
    if (failed) console.warn('[sw] ' + failed + ' of ' + SHELL_MIN.length + ' shell assets missing; app still installed');
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    /* Delete only OUR OWN old versions. CacheStorage is scoped to the ORIGIN,
       not to the scope this worker was registered under, so
       `keys.filter(k => k !== CACHE)` reached every other app published from
       the same GitHub Pages origin — including the Command app under
       /command/ — and wiped its offline pack on every CoreForge update. The
       victim only finds out when they open it on a train with no signal.
       `refreshCacheVer()` in the page already matches on this exact prefix. */
    const keys = await caches.keys();
    /* v549: an older CoreForge cache that still holds pictures is left for the
       top-up to drain into MEDIA (drainLegacy), which then deletes it. One with
       nothing worth keeping goes now, as before. Reading keys is cheap; moving
       and hashing the bytes is not, and activation must stay prompt. */
    await Promise.all(keys.filter(k => MINE.test(k) && k !== CACHE).map(async k => {
      const reqs = await (await caches.open(k)).keys();
      if (!reqs.some(r => isMediaName(new URL(r.url).pathname.split('/').pop()))) await caches.delete(k);
    }));
    await pruneVoice();
    await self.clients.claim();
    /* NOT started here. Activation must finish promptly — the page waits on it
       — and a top-up detached from activate is unpinned and gets terminated
       when the worker next idles. The page asks for it instead, on load, which
       both keeps the worker alive and retries on every visit. */
  })());
});

self.addEventListener('message', e => {
  const d = e.data || {};
  /* waitUntil, deliberately. A worker with nothing in flight can be terminated
     at any moment, and a detached top-up dies with it — so the download is
     driven by a message from an OPEN PAGE and pinned to its lifetime. The page
     re-sends this on every load, which is what makes a part-finished pack
     finish eventually rather than restarting forever. */
  if (d.type === 'cf-topup') e.waitUntil(topUp(!!d.force));
  if (d.type === 'cf-precache-status') {
    // Same reasoning as cf-topup, two lines up: this loop awaits one sequential
    // cache lookup per file in the pack, and a worker with nothing pinning it
    // can be reclaimed
    // mid-loop — the requesting page would then wait forever for a reply.
    e.waitUntil((async () => {
      const c = await caches.open(CACHE);
      const queue = [...SHELL_MIN, ...FIRST_RUN, ...EXTRA];   // must match topUp()'s queue
      let got = 0;
      for (const u of queue) if (await have(c, u)) got++;
      const src = e.source || null;
      const msg = { type: 'cf-precache', phase: got >= queue.length ? 'complete' : 'idle', done: got, total: queue.length };
      if (src && src.postMessage) src.postMessage(msg); else tellClients(msg);
    })());
  }
});

/* WITHOUT A HANDLER HERE, TAPPING A NOTIFICATION DOES NOTHING — the spec's
   default is to just close it, never to focus or open a client. Every
   reminder this app sends promises the athlete a screen: "Time to train",
   "Log it on the Progress tab, under Body". A promise in UI text is a
   specification, and nothing enforced this one at all.

   The tag names which screen, because the body text already does — the
   weekly check-in even names the sub-pane, so the hash carries it too
   ("progress:body") for navToHash() on the page side to land on. Sending a
   HASH rather than a full URL is what lets an ALREADY-OPEN tab jump there
   with a postMessage instead of a reload, which would otherwise dump an
   athlete mid-session out of whatever they were doing to answer a nudge. */
const NOTIF_HASH = {
  'coreforge-reminder': 'today',
  'coreforge-test': 'today',
  'coreforge-weekly': 'progress:body',
  'coreforge-weekly-prep': 'progress:body',
};
self.addEventListener('notificationclick', e => {
  const hash = NOTIF_HASH[e.notification.tag] || '';
  e.notification.close();
  const scope = self.registration.scope;
  e.waitUntil((async () => {
    /* includeUncontrolled reaches every window on the ORIGIN, not only ours —
       the exact trap that made caches.keys() wipe a sibling app's offline
       pack (v387, v513) and that made a bare navigation fetch serve the
       Command app's page out of this cache (the fetch handler below). Only a
       client whose URL starts with OUR scope is a tap that belongs here. */
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const mine = list.find(c => c.url.indexOf(scope) === 0);
    if (mine) {
      // A postMessage, not client.navigate() — a full navigate reboots the
      // page and would end a live session for a tap that was only ever meant
      // to change which tab is showing.
      mine.postMessage({ type: 'cf-nav', hash });
      return mine.focus();
    }
    return self.clients.openWindow(scope + '#' + hash);
  })());
});

/* OUR assets are flat files in OUR scope directory, and the test for that has to
   name the directory rather than measure how long it is. The old rule compared
   the POSITION of the final slash in the path against the length of the scope,
   which asks WHERE the last slash sits — a statement about how many characters
   another app's folder name has, not about whose folder it is. Measured against
   the real scope, a flat asset under /Fitness2/ and one under /commandx/ both
   read as OURS, because those directory names are the same length as ours — and
   the file names are NOT written out here, because the precache tiers are parsed
   by pulling every quoted asset name out of this file, comments and all, so an
   example path in prose is counted as a declared asset. So a sibling app published
   from this same GitHub Pages origin was served from our cache and written into
   it — exactly what the comment above says this guard prevents, arriving through
   the guard itself.

   Two halves, and both are needed: the path must START in our directory, and it
   must have no further slash after it, because a deeper path is another app's.
   The test is a predicate with a name so the handler asks it rather than
   restating it — a rule restated at a call site is a rule that drifts. */
function inScopeDir(pathname, scope) {
  return pathname.startsWith(scope) && pathname.indexOf('/', scope.length) === -1;
}

/* Network-first for the app page (so updates arrive), cache fallback for offline.
   Cache-first for static assets (icons/manifest/images). */
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  /* CacheStorage is scoped to the ORIGIN, and so is this worker's reach — the
     same fact that made `caches.keys()` delete the sibling app's offline pack.
     Pointed the other way it is worse: `req.mode === 'navigate'` is true for
     EVERY same-origin navigation, so opening the Command app published from
     this same GitHub Pages origin wrote ITS page into `./index.html`, and
     CoreForge then served that other app offline — measured, 1,050,064 bytes
     of CoreForge replaced by 286,583 bytes of Command. Its images landed in
     our cache through the static branch below by the same route.

     Identify our OWN shell and our OWN directory explicitly. Anything else on
     the origin is somebody else's app: do not serve it, do not cache it, let
     the browser fetch it exactly as if this worker did not exist. */
  const SCOPE = new URL(self.registration.scope).pathname;
  const isOurShell = url.pathname === SCOPE || url.pathname === SCOPE + 'index.html';
  const inOurDir = inScopeDir(url.pathname, SCOPE);
  const isNav = req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/');
  if (!isNav && url.pathname.startsWith(SCOPE + VOICE_DIR)) { e.respondWith(serveVoice(req)); return; }
  if (isNav && !isOurShell) return;
  if (!isNav && !inOurDir) return;

  if (isOurShell) {
    /* Network-first, but RACED against the cache on a 2.5 s timer.
       Plain network-first only reaches the cache once the fetch REJECTS, so a
       connection that associates and then hangs — gym wifi that does not route,
       a dead hotspot, an LTE handover in a stairwell — left the athlete on the
       splash for as long as the TCP timeout took. Measured: airplane mode was
       usable in 115 ms, a hanging server took 26 seconds. Airplane mode was the
       better experience, which is the wrong way round.

       The fetch is still allowed to finish and refresh the cache either way, so
       a slow network costs one stale load, not a stale install. */
    e.respondWith(
      Promise.race([
        fetch(req)
          .then(async res => {
            // Never overwrite a good offline page with a 500/404 — doing so bricked
            // the app offline and stayed broken after the origin recovered.
            if (res && res.ok) {
              const copy = res.clone();
              // Best-effort refresh of the cached shell — a quota/storage failure here
              // must not surface as an unhandled rejection inside the worker.
              caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
              return res;
            }
            /* Refusing to CACHE the bad response was only half the job — it was
               still handed to the browser, so a transient 500 or a Pages deploy
               blip showed an error page to someone holding a phone with a
               perfectly good copy of the app already on it. A non-ok navigation
               is a failed navigation: fall back exactly as if the fetch threw,
               and only surface the error when there is nothing cached. */
            const hit = await caches.match('./index.html');
            return hit || res;
          }),
        new Promise(resolve => setTimeout(() => {
          caches.match('./index.html').then(hit => { if (hit) resolve(hit); });
        }, 2500)),
      ]).catch(() => caches.match('./index.html'))
    );
    return;
  }
  /* Media goes through its own cache, which outlives the version (v549). */
  const media = isMediaName(url.pathname.slice(SCOPE.length)) && inOurDir ? url.pathname.slice(SCOPE.length) : null;
  if (media) { e.respondWith(serveMedia(req, media)); return; }
  /* Cache-first, and a miss is cached on the way through — which is what makes
     it safe for the top-up to still be running: whatever the athlete opens
     first is saved whether or not the background job has reached it yet. */
  e.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) {
        const copy = res.clone();
        // Same best-effort catch as the navigation path above — an opaque/redirected
        // response or a full quota can legitimately reject c.put(); that must stay
        // a silent no-op (the asset just isn't cached this time), not an unhandled
        // rejection.
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => undefined))
    // A miss that then fails to fetch (offline, DNS failure) rejected with
    // nothing to catch it — an unhandled rejection inside the worker instead
    // of a graceful failure. Resolving to undefined here lets the browser
    // handle the missing asset exactly as it already does for anything else
    // that comes back empty (e.g. an <img onerror> fallback), rather than an
    // unhandled promise rejection surfacing as a broken/blocked request.
  );
});
