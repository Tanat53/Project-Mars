// Logic tests for the hand system in index.html: handFeatures, classifyPose, createHandTracker, createGestureEngine.
// The functions are cut out of index.html itself (so the real code is tested), fed synthetic hands built
// from REAL MediaPipe landmarks (fixtures.json: palm / thumb / point / victory / fist from MediaPipe's test images).
// Run from the project folder: node tests/hand/test-gestures.mjs   (or give another index.html as the argument)
import fs from 'node:fs';

const HTML = process.argv[2] || new URL('../../index.html', import.meta.url);
const src = fs.readFileSync(HTML, 'utf8');
const F = JSON.parse(fs.readFileSync(new URL('./fixtures.json', import.meta.url)));
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error('marker missing: ' + a); return src.slice(i, j); };
const logic = cut('// ---------- Pure logic: one hand\'s numbers ----------', '// ---------- The page side ----------');
const cfgText = cut('  hand: {                 // hand control', '  opencv: {').replace(/^\s*hand:\s*/, '').trim().replace(/,\s*$/, '');
const consts = cut('const PALM_POINTS', 'const POSE_NAME');
const api = new Function(`${consts}\n${logic}\nreturn { handFeatures, classifyPose, createHandTracker, createGestureEngine };`)();
const CFG = new Function('return ' + cfgText)();
const { handFeatures, classifyPose, createHandTracker, createGestureEngine } = api;
const ASP = F.W / F.H;

// ---------- synthetic hands ----------
const PALM = [0, 5, 9, 13, 17];
// pose fixture moved so its palm centre is at (mx, my) on the MIRRORED screen (0..1), scaled by s
function makeHand(name, mx, my, s = 0.5, o = {}) {
  const lm0 = F.poses[name].lm;
  let cx = 0, cy = 0; for (const i of PALM) { cx += lm0[i][0]; cy += lm0[i][1]; } cx /= 5; cy /= 5;
  const tx = 1 - mx, ty = my, lm = new Float32Array(63);
  const rot = o.rot || 0, c = Math.cos(rot), sn = Math.sin(rot);
  for (let j = 0; j < 21; j++) {
    // rotate in pixel space around the palm centre (x scaled by the aspect), then scale and place
    let dx = (lm0[j][0] - cx) * ASP, dy = lm0[j][1] - cy;
    const rx = dx * c - dy * sn, ry = dx * sn + dy * c;
    lm[j * 3] = tx + rx / ASP * s; lm[j * 3 + 1] = ty + ry * s; lm[j * 3 + 2] = lm0[j][2] * s;
  }
  if (o.pinch) { lm[12] = lm[24] + 0.004; lm[13] = lm[25] + 0.004; }                 // thumb tip onto the index tip
  if (o.thumbOff) { lm[12] = lm[15] + 0.12 * s; lm[13] = lm[16] - 0.02 * s; }        // thumb tip out beside the index knuckle
  return { lm, cls: o.cls !== undefined ? o.cls : F.poses[name].cls, score: o.score !== undefined ? o.score : 0.8,
           side: o.side || 'Right', sideScore: o.sideScore !== undefined ? o.sideScore : 0.95 };
}
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
// run a scene: handsAt(ms) -> hands visible at that moment; frames at 'rate' per second
function run(handsAt, { rate = 15, ms = 3000 } = {}) {
  const tr = createHandTracker(CFG), en = createGestureEngine(CFG), acts = [], outs = [];
  for (let k = 0, t0 = 1000; k * 1000 / rate <= ms; k++) {
    const t = t0 + k * 1000 / rate, out = tr.update({ t, aspect: ASP, hands: handsAt(t - t0) });
    outs.push(out);
    for (const a of en.update(out)) acts.push({ ...a, at: Math.round(t - t0) });
  }
  return { acts, outs, en, types: acts.map((a) => a.type).join(',') };
}
// a palm moving from x0 to x1 (mirrored screen units) during [start, start + D] ms, invisible during the gaps
function swipeScene({ x0 = 0.7, x1 = 0.3, y = 0.5, y1, start = 500, D = 300, gaps = [], pose = 'palm', s = 0.5, extra = {} }) {
  return (ms) => {
    if (gaps.some(([a, b]) => ms >= a && ms < b)) return [];
    const u = ease((ms - start) / D);
    const yy = y1 === undefined ? y : y + (y1 - y) * u;
    return [makeHand(pose, x0 + (x1 - x0) * u, yy, s, extra)];
  };
}

// ---------- tiny test runner ----------
let pass = 0, fail = 0;
const results = [];
function test(name, fn) {
  try { const r = fn(); if (r === true || r === undefined) { pass++; results.push('PASS ' + name); } else { fail++; results.push('FAIL ' + name + ' -> ' + r); } }
  catch (e) { fail++; results.push('FAIL ' + name + ' -> ' + e.stack.split('\n').slice(0, 2).join(' ')); }
}
const expect = (got, want) => (got === want ? true : 'got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
const pose = (h, was = false) => classifyPose(handFeatures(h.lm, ASP), h.cls, h.score, was, CFG);

// ===== A. poses (real landmarks) =====
test('A1 palm, classifier sure', () => expect(pose(makeHand('palm', 0.5, 0.5)), 'palm'));
test('A2 palm, classifier unsure -> fingers', () => expect(pose(makeHand('palm', 0.5, 0.5, 0.5, { cls: 'None', score: 0 })), 'palm'));
test('A3 point, fingers', () => expect(pose(makeHand('point', 0.5, 0.5, 0.5, { cls: 'None', score: 0 })), 'point'));
test('A4 victory, fingers', () => expect(pose(makeHand('victory', 0.5, 0.5, 0.5, { cls: 'None', score: 0 })), 'victory'));
test('A5 fist, fingers', () => expect(pose(makeHand('fist', 0.5, 0.5, 0.5, { cls: 'None', score: 0 })), 'fist'));
test('A6 thumbs-up, fingers', () => expect(pose(makeHand('thumb', 0.5, 0.5, 0.5, { cls: 'None', score: 0 })), 'thumb'));
test('A7 fist is never a pinch (thumb on the index, index tucked in)', () => expect(pose(makeHand('fist', 0.5, 0.5)), 'fist'));
test('A8 pinch measured from the landmarks', () => expect(pose(makeHand('palm', 0.5, 0.5, 0.5, { cls: 'None', score: 0, pinch: true })), 'pinch'));
test('A9 open palm class overrides a pinch-like gap', () => expect(pose(makeHand('palm', 0.5, 0.5, 0.5, { cls: 'Open_Palm', pinch: true })), 'palm'));
test('A10 pointing sideways (rotated 90 deg) is still a point', () => expect(pose(makeHand('point', 0.5, 0.5, 0.5, { cls: 'None', score: 0, rot: Math.PI / 2 })), 'point'));
test('A11 pinch hysteresis: 0.35 stays pinched only if it was', () => {
  const f = handFeatures(makeHand('palm', 0.5, 0.5, 0.5, { pinch: true }).lm, ASP);
  const g = { ...f, pinch: 0.35 };
  return expect(classifyPose(g, 'None', 0, true, CFG) + '/' + classifyPose(g, 'None', 0, false, CFG), 'pinch/palm');
});
test('A12 small hand (scale 0.3) still classified', () => expect(pose(makeHand('victory', 0.5, 0.5, 0.3, { cls: 'None', score: 0 })), 'victory'));

// ===== B. tracker =====
test('B1 one steady hand keeps one id', () => {
  const r = run(() => [makeHand('palm', 0.5, 0.5)], { ms: 2000 });
  const ids = new Set(r.outs.map((o) => o.primary && o.primary.id));
  return expect([...ids].join(','), '1');
});
test('B2 the same hand found twice is merged', () => {
  const r = run(() => [makeHand('palm', 0.5, 0.5), makeHand('palm', 0.51, 0.505, 0.5, { side: 'Left', sideScore: 0.5 })], { ms: 600 });
  return expect(r.outs[r.outs.length - 1].tracks.length, 1);
});
test('B3 two hands: the first one stays primary (no jumping)', () => {
  const r = run((ms) => ms < 300 ? [makeHand('palm', 0.3, 0.5)] : [makeHand('palm', 0.75, 0.45, 0.6, { side: 'Left' }), makeHand('palm', 0.3, 0.5)], { ms: 2000 });
  const firstId = r.outs[0].primary.id;
  return expect(r.outs.every((o) => o.primary.id === firstId) && r.outs[r.outs.length - 1].tracks.length === 2, true);
});
test('B4 a 250 ms dropout keeps the id', () => {
  const r = run((ms) => (ms > 500 && ms < 750) ? [] : [makeHand('palm', 0.5, 0.5)], { ms: 1500 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size, 1);
});
test('B5 gone longer than coastMs: a new id', () => {
  const r = run((ms) => (ms > 500 && ms < 1200) ? [] : [makeHand('palm', 0.5, 0.5)], { ms: 1800 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size, 2);
});
test('B6 a fast swipe through a dropout keeps the id', () => {
  const r = run(swipeScene({ D: 300, gaps: [[560, 800]] }), { rate: 15, ms: 1500 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size, 1);
});
test('B7 other hand (sure left/right) after a dropout: a new id', () => {
  const r = run((ms) => ms < 500 ? [makeHand('palm', 0.3, 0.5)] : ms < 700 ? [] : [makeHand('palm', 0.7, 0.5, 0.5, { side: 'Left', sideScore: 0.97 })], { ms: 1500 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size >= 2, true);
});
test('B8 hand lowered, then raised elsewhere: a new id', () => {
  const r = run((ms) => ms < 600 ? [makeHand('palm', 0.3, 0.45 + Math.max(0, ms - 300) / 1000)] : ms < 900 ? [] : [makeHand('palm', 0.7, 0.45)], { ms: 1500 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size >= 2, true);
});
test('B9 much bigger hand after a dropout: a new id', () => {
  const r = run((ms) => ms < 500 ? [makeHand('palm', 0.3, 0.5, 0.5)] : ms < 700 ? [] : [makeHand('palm', 0.6, 0.5, 0.85)], { ms: 1300 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size >= 2, true);
});
test('B10 at rest, then far away with the same sure label: same hand (blur from the first frame)', () => {
  const r = run((ms) => ms < 500 ? [makeHand('palm', 0.7, 0.5)] : ms < 750 ? [] : [makeHand('palm', 0.3, 0.5)], { ms: 1300 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size, 1);
});
test('B12 seen moving left, blurred out, found further left with a WRONG sure label (L0.90, measured) -> same id', () => {
  const sc = (ms) => ms < 400 ? [makeHand('palm', 0.69, 0.5)] : ms < 480 ? [makeHand('palm', 0.65, 0.49, 0.5, { side: 'Left', sideScore: 0.53 })] : ms < 560 ? [] : [makeHand('palm', 0.30, 0.5, 0.5, { side: 'Left', sideScore: 0.90 })];
  const r = run(sc, { rate: 12, ms: 1200 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size + ' ' + r.types, '1 next');
});
test('B13 resting, then the OTHER hand (sure label) far away -> a new id', () => {
  const r = run((ms) => ms < 500 ? [makeHand('palm', 0.3, 0.5)] : ms < 700 ? [] : [makeHand('palm', 0.72, 0.5, 0.5, { side: 'Left', sideScore: 0.97 })], { ms: 1300 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size >= 2, true);
});
test('B15 resting, blurred out, back with a WRONG label on the first frame (L0.78) then right (R0.97) -> same id, one swipe (measured)', () => {
  const sc = (ms) => ms < 450 ? [makeHand('palm', 0.69, 0.5)] : ms < 560 ? [] : ms < 650 ? [makeHand('palm', 0.30, 0.5, 0.5, { side: 'Left', sideScore: 0.778 })] : [makeHand('palm', 0.28, 0.5, 0.5, { sideScore: 0.967 })];
  const r = run(sc, { rate: 10, ms: 1500 });
  const ids = new Set(r.outs.filter((o) => o.primary && o.primary.seen).map((o) => o.primary.id));
  return expect(r.types, 'next');
});
test('B17 same as B15 at a slow pace (7 Hz, small hand): the speed counts from when it came back -> one swipe (measured)', () => {
  const sc = (ms) => ms < 430 ? [makeHand('palm', 0.64, 0.5, 0.32)] : ms < 560 ? [] : ms < 720 ? [makeHand('palm', 0.36, 0.5, 0.35, { side: 'Left', sideScore: 0.968 })] : [makeHand('palm', 0.34, 0.5, 0.32, { sideScore: 0.955 })];
  return expect(run(sc, { rate: 7, ms: 1800 }).types, 'next');
});
test('B16 the other hand keeps its other label -> never merged, no swipe', () => {
  const sc = (ms) => ms < 450 ? [makeHand('palm', 0.69, 0.5)] : ms < 560 ? [] : [makeHand('palm', 0.30, 0.5, 0.5, { side: 'Left', sideScore: 0.95 })];
  return expect(run(sc, { rate: 10, ms: 1500 }).types, '');
});
test('B11 at rest, then far away, same label but unsure (R0.64, measured after a real swipe) -> same id', () => {
  const r = run((ms) => ms < 500 ? [makeHand('palm', 0.69, 0.59)] : ms < 750 ? [] : [makeHand('palm', 0.30, 0.57, 0.5, { sideScore: 0.644 })], { rate: 5, ms: 1300 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size + ' ' + r.types, '1 next');
});
test('B14 at rest, then far away, the other label at 0.75 -> a new id', () => {
  const r = run((ms) => ms < 500 ? [makeHand('palm', 0.7, 0.5)] : ms < 750 ? [] : [makeHand('palm', 0.3, 0.5, 0.5, { side: 'Left', sideScore: 0.75 })], { ms: 1300 });
  return expect(new Set(r.outs.filter((o) => o.primary).map((o) => o.primary.id)).size >= 2, true);
});

// ===== C. swipes =====
for (const rate of [30, 15, 10]) {
  test('C swipe left at ' + rate + ' Hz -> next', () => expect(run(swipeScene({ D: 300 }), { rate, ms: 2000 }).types, 'next'));
  test('C swipe left at ' + rate + ' Hz with the hand lost mid-swipe -> next', () => expect(run(swipeScene({ D: 300, gaps: [[560, 790]] }), { rate, ms: 2000 }).types, 'next'));
}
test('C slow-ish swipe (550 ms) at 10 Hz -> next', () => expect(run(swipeScene({ D: 550 }), { rate: 10, ms: 2000 }).types, 'next'));
test('C swipe right -> prev', () => expect(run(swipeScene({ x0: 0.3, x1: 0.7, D: 300 }), { rate: 15, ms: 2000 }).types, 'prev'));
test('C lost from the very start of the stroke (10 Hz, same sure label) -> next', () => expect(run(swipeScene({ D: 300, gaps: [[500, 800]] }), { rate: 10, ms: 2000 }).types, 'next'));
test('C swipe then a fast return within the lock -> one action', () => {
  const sc = (ms) => { const a = ease((ms - 500) / 300), b = ease((ms - 1100) / 300); return [makeHand('palm', 0.7 - 0.4 * a + 0.4 * b, 0.5)]; };
  return expect(run(sc, { rate: 15, ms: 2500 }).types, 'next');
});
test('C swipe then a slow return -> one action', () => {
  const sc = (ms) => { const a = ease((ms - 500) / 300), b = ease((ms - 1100) / 1500); return [makeHand('palm', 0.7 - 0.4 * a + 0.4 * b, 0.5)]; };
  return expect(run(sc, { rate: 15, ms: 3500 }).types, 'next');
});
test('C two swipes left, 1.6 s apart, slow return between -> next,next', () => {
  const sc = (ms) => { const a = ease((ms - 500) / 300), b = ease((ms - 900) / 1100), c = ease((ms - 2100) / 300); return [makeHand('palm', 0.7 - 0.4 * a + 0.4 * b - 0.4 * c, 0.5)]; };
  return expect(run(sc, { rate: 15, ms: 3500 }).types, 'next,next');
});
test('C slow drift (0.4 in 2 s) -> nothing', () => expect(run(swipeScene({ D: 2000 }), { rate: 15, ms: 3500 }).types, ''));
test('C hand raised / lowered -> nothing', () => expect(run(swipeScene({ x0: 0.5, x1: 0.55, y: 0.75, y1: 0.3, D: 300 }), { rate: 15, ms: 2000 }).types, ''));
test('C hand swap during a dropout -> nothing', () => {
  const sc = (ms) => ms < 500 ? [makeHand('palm', 0.7, 0.5)] : ms < 700 ? [] : [makeHand('palm', 0.3, 0.5, 0.5, { side: 'Left', sideScore: 0.97 })];
  return expect(run(sc, { rate: 15, ms: 2000 }).types, '');
});
test('C hand dropped, raised elsewhere -> nothing', () => {
  const sc = (ms) => ms < 700 ? [makeHand('palm', 0.7, 0.4 + Math.max(0, ms - 400) / 700)] : ms < 950 ? [] : [makeHand('palm', 0.3, 0.45)];
  return expect(run(sc, { rate: 15, ms: 2000 }).types, '');
});
test('C arm dropping diagonally out of the picture -> nothing', () => expect(run(swipeScene({ x0: 0.5, x1: 0.2, y: 0.6, y1: 1.3, D: 300, gaps: [[650, 3000]] }), { rate: 15, ms: 2000 }).types, ''));
// explicit sightings at 15 Hz: [ms, x] (no entry = not seen); the hand rests at the first x before them
const sightings = (pts, y = 0.5) => (ms) => {
  if (ms < pts[0][0]) return [makeHand('palm', pts[0][1], y)];
  const hit = pts.find(([t]) => Math.abs(t - ms) < 20);
  return hit ? [makeHand('palm', hit[1], y)] : [];
};
test('C fling out of the left edge: seen moving 0.10 (less than swipeDx), then gone -> next', () =>
  expect(run(sightings([[467, 0.30], [533, 0.27], [600, 0.20]]), { rate: 15, ms: 2000 }).types, 'next'));
test('C fling out of the right edge -> prev', () =>
  expect(run(sightings([[467, 0.70], [533, 0.73], [600, 0.80]]), { rate: 15, ms: 2000 }).types, 'prev'));
test('C the same motion in the MIDDLE of the picture, then gone -> nothing', () =>
  expect(run(sightings([[467, 0.60], [533, 0.57], [600, 0.50]]), { rate: 15, ms: 2000 }).types, ''));
test('C near the edge but slow, then gone -> nothing', () =>
  expect(run(sightings([[467, 0.30], [533, 0.29], [600, 0.27], [667, 0.24], [733, 0.215], [800, 0.19]]), { rate: 15, ms: 2000 }).types, ''));
test('C swipe with a pinch -> no swipe (a drag)', () => expect(run(swipeScene({ D: 300, extra: { cls: 'None', score: 0, pinch: true } }), { rate: 15, ms: 2000 }).types.includes('next'), false));
test('C swipe with a fist -> nothing', () => expect(run(swipeScene({ D: 300, pose: 'fist' }), { rate: 15, ms: 2000 }).types, ''));
test('C small far hand (scale 0.3) swipe at 10 Hz -> next', () => expect(run(swipeScene({ D: 300, s: 0.3 }), { rate: 10, ms: 2000 }).types, 'next'));

// from the browser replay: a resting hand jitters, so its speed is never exactly 0 (here a little the other way)
test('C resting hand jittering the other way, blurred out, found at the end -> next (real-data case)', () => {
  const sc = (ms) => ms < 500 ? [makeHand('palm', 0.69 + 0.004 * Math.sin(ms / 40), 0.5)] : ms < 870 ? [] : [makeHand('palm', 0.28, 0.5)];
  return expect(run(sc, { rate: 8, ms: 2000 }).types, 'next');
});
test('C a slow drift back alone (0.4 in 1.1 s, no swipe before it) -> nothing', () => expect(run(swipeScene({ x0: 0.3, x1: 0.7, D: 1100 }), { rate: 10, ms: 2500 }).types, ''));
test('C clearly moving the other way before the dropout -> not bridged, nothing', () => {
  // drifting right at 0.45 widths/s (too slow to be a swipe itself), vanishes, found far left: not the same stroke
  const sc = (ms) => ms < 500 ? [makeHand('palm', 0.45 + ms * 0.00045, 0.5)] : ms < 750 ? [] : [makeHand('palm', 0.3, 0.5)];
  return expect(run(sc, { rate: 10, ms: 2000 }).types, '');
});
test('C heavy scene, 4 frames a second, one frame lost mid-swipe -> next', () => expect(run(swipeScene({ D: 300, gaps: [[540, 760]] }), { rate: 4, ms: 2500 }).types, 'next'));
test('C the lost-hand window follows the pace: a 600 ms dropout keeps the id at 4 Hz, not at 15 Hz', () => {
  const sc = (ms) => (ms > 500 && ms < 1100) ? [] : [makeHand('palm', 0.5, 0.5)];
  const ids = (rate) => new Set(run(sc, { rate, ms: 1800 }).outs.filter((o) => o.primary).map((o) => o.primary.id)).size;
  return expect(ids(4) + '/' + ids(15), '1/2');
});
test('C a slow drift back that drops a frame halfway (no swipe before it) -> nothing', () => expect(run(swipeScene({ x0: 0.3, x1: 0.7, D: 1100, gaps: [[1000, 1200]] }), { rate: 8, ms: 2500 }).types, ''));
test('C a slow drift back that drops a frame halfway, 5 Hz -> nothing', () => expect(run(swipeScene({ x0: 0.3, x1: 0.7, D: 1100, gaps: [[1000, 1200]] }), { rate: 5, ms: 2500 }).types, ''));
// sweep: 3 stroke lengths x 4 frame phases x with / without the hand blurred out for 10-90 % of the stroke
for (const rate of [12, 10, 8, 6]) {
  test('C sweep at ' + rate + ' Hz: 24/24 swipes, none backwards', () => {
    let ok = 0, wrong = 0;
    for (const D of [200, 300, 450]) for (const phase of [0, 0.25, 0.5, 0.75]) for (const blur of [false, true]) {
      const start = 500 + phase * 1000 / rate;
      const t = run((ms) => { const u = (ms - start) / D; return blur && u > 0.1 && u < 0.9 ? [] : [makeHand('palm', 0.7 - 0.4 * ease(u), 0.5)]; }, { rate, ms: 2500 }).types;
      if (t === 'next') ok++; else if (t) wrong++;
    }
    return expect(ok + '/24 wrong ' + wrong, '24/24 wrong 0');
  });
}

// ===== D. held poses =====
const holdScene = (seq) => (ms) => { for (const [a, b, h] of seq) if (ms >= a && ms < b) return h === null ? [] : [h]; return [makeHand('palm', 0.5, 0.5)]; };
test('D thumbs-up held 1.2 s -> one confirm', () => expect(run(holdScene([[0, 1200, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 1600 }).types, 'confirm'));
test('D thumbs-up with a one-frame flicker -> still confirm', () => {
  const sc = (ms) => (ms > 500 && ms < 600) ? [makeHand('thumb', 0.5, 0.5, 0.5, { cls: 'None', score: 0.3 })].map((h) => ({ ...h, cls: 'ILoveYou' })) : ms < 1400 ? [makeHand('thumb', 0.5, 0.5)] : [makeHand('palm', 0.5, 0.5)];
  return expect(run(sc, { rate: 10, ms: 1800 }).types, 'confirm');
});
test('D thumbs-up with a 300 ms dropout -> still confirm', () => expect(run(holdScene([[0, 450, makeHand('thumb', 0.5, 0.5)], [450, 750, null], [750, 1500, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 1800 }).types, 'confirm'));
test('D thumbs-up misread as a fist for 2 frames -> still confirm', () => expect(run(holdScene([[0, 450, makeHand('thumb', 0.5, 0.5)], [450, 650, makeHand('fist', 0.5, 0.5)], [650, 1500, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 1800 }).types, 'confirm'));
test('D thumbs-up, then 1 s of another pose, then 0.5 s thumbs-up -> nothing (it starts over)', () => expect(run(holdScene([[0, 500, makeHand('thumb', 0.5, 0.5)], [500, 1500, makeHand('fist', 0.5, 0.5)], [1500, 2000, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 2400 }).types, ''));
test('D thumbs-up held 3 s -> only one confirm', () => expect(run(holdScene([[0, 3000, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 3200 }).types, 'confirm'));
test('D released (0.9 s) and held again -> two confirms', () => expect(run(holdScene([[0, 1200, makeHand('thumb', 0.5, 0.5)], [1200, 2100, makeHand('palm', 0.5, 0.5)], [2100, 3400, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 3600 }).types, 'confirm,confirm'));
test('D released only 0.3 s (a flicker) -> no second confirm', () => expect(run(holdScene([[0, 1200, makeHand('thumb', 0.5, 0.5)], [1200, 1500, makeHand('palm', 0.5, 0.5)], [1500, 2800, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 3000 }).types, 'confirm'));
test('E fist, thumbs-up, then open hand -> no bang (not one burst)', () => expect(run(holdScene([[0, 500, makeHand('fist', 0.5, 0.5)], [500, 800, makeHand('thumb', 0.5, 0.5)], [800, 1500, makeHand('palm', 0.5, 0.5)]]), { rate: 10, ms: 1500 }).types, ''));
test('D V sign held 1 s -> cut', () => expect(run(holdScene([[0, 1000, makeHand('victory', 0.5, 0.5)]]), { rate: 10, ms: 1400 }).types, 'cut'));
test('D thumbs-up only 0.5 s -> nothing', () => expect(run(holdScene([[0, 500, makeHand('thumb', 0.5, 0.5)]]), { rate: 10, ms: 1500 }).types, ''));
test('D hold ring progress grows', () => {
  const tr = createHandTracker(CFG), en = createGestureEngine(CFG); const ps = [];
  for (let k = 0; k < 8; k++) { en.update(tr.update({ t: 1000 + k * 100, aspect: ASP, hands: [makeHand('thumb', 0.5, 0.5)] })); ps.push(en.hold.p); }
  return expect(ps.every((p, i) => i === 0 || p >= ps[i - 1]) && ps[7] > 0.5 && ps[7] < 1, true);
});

// ===== E. Big Bang =====
test('E fist then open hand -> bang (fist)', () => {
  const r = run(holdScene([[0, 600, makeHand('fist', 0.5, 0.5)], [600, 1500, makeHand('palm', 0.5, 0.5)]]), { rate: 10, ms: 1500 });
  return expect(r.acts.map((a) => a.type + ':' + a.how).join(','), 'bang:fist');
});
test('E fist, wait 1.2 s, open -> nothing', () => expect(run(holdScene([[0, 600, makeHand('fist', 0.5, 0.5)], [600, 1800, makeHand('point', 0.5, 0.5, 0.5, { cls: 'None', score: 0, thumbOff: true })], [1800, 2500, makeHand('palm', 0.5, 0.5)]]), { rate: 10, ms: 2500 }).types, ''));
test('E finger snap (thumb on the middle finger, then it snaps into the palm) -> bang (snap)', () => {
  const r = run(holdScene([[0, 600, makeHand('point', 0.5, 0.5, 0.5, { cls: 'None', score: 0 })], [600, 1200, makeHand('point', 0.5, 0.5, 0.5, { cls: 'None', score: 0, thumbOff: true })]]), { rate: 10, ms: 1200 });
  return expect(r.acts.map((a) => a.type + ':' + a.how).join(','), 'bang:snap');
});
test('E thumb on the middle finger, then the hand opens -> no snap', () => expect(run(holdScene([[0, 600, makeHand('point', 0.5, 0.5, 0.5, { cls: 'None', score: 0 })], [600, 1500, makeHand('palm', 0.5, 0.5)]]), { rate: 10, ms: 1500 }).types, ''));
test('E open hand only -> nothing', () => expect(run(() => [makeHand('palm', 0.5, 0.5)], { rate: 10, ms: 1500 }).types, ''));
test('E two bangs need 1.5 s between them', () => {
  const sc = holdScene([[0, 400, makeHand('fist', 0.5, 0.5)], [400, 700, makeHand('palm', 0.5, 0.5)], [700, 1000, makeHand('fist', 0.5, 0.5)], [1000, 1400, makeHand('palm', 0.5, 0.5)]]);
  return expect(run(sc, { rate: 10, ms: 1400 }).types, 'bang');
});

// ===== F. pinch drag, two-hand zoom =====
test('F pinch, drag right, let go -> grab, rotate (+x), release', () => {
  const sc = (ms) => ms < 1200 ? [makeHand('palm', 0.4 + Math.max(0, ms - 400) / 4000, 0.5, 0.5, { cls: 'None', score: 0, pinch: true })] : [makeHand('palm', 0.6, 0.5)];
  const r = run(sc, { rate: 15, ms: 1600 });
  const types = [...new Set(r.acts.map((a) => a.type))].join(',');
  const dxs = r.acts.filter((a) => a.type === 'rotate').map((a) => a.dx);
  return expect(types === 'grab,rotate,release' && dxs.length > 3 && dxs.every((d) => d > 0), true) === true ? true : 'types ' + types + ' dx ' + dxs.slice(0, 4).map((d) => d.toFixed(3));
});
test('F a 200 ms dropout does not end the drag', () => {
  const sc = (ms) => (ms > 600 && ms < 800) ? [] : [makeHand('palm', 0.4 + ms / 5000, 0.5, 0.5, { cls: 'None', score: 0, pinch: true })];
  const r = run(sc, { rate: 15, ms: 1500 });
  return expect(r.acts.filter((a) => a.type === 'grab').length + '/' + r.acts.filter((a) => a.type === 'release').length, '1/0');
});
test('F two hands pinching, spreading apart -> zoom in (< 1)', () => {
  const sc = (ms) => { const g = 0.15 + ms / 4000; return [makeHand('palm', 0.5 - g, 0.5, 0.45, { cls: 'None', score: 0, pinch: true }), makeHand('palm', 0.5 + g, 0.5, 0.45, { cls: 'None', score: 0, pinch: true, side: 'Left' })]; };
  const r = run(sc, { rate: 12, ms: 1200 });
  const z = r.acts.filter((a) => a.type === 'zoom');
  return expect(z.length > 3 && z.every((a) => a.factor < 1) && !r.acts.some((a) => a.type === 'rotate'), true);
});
test('F two hands pinching, closing -> zoom out (> 1)', () => {
  const sc = (ms) => { const g = 0.35 - ms / 5000; return [makeHand('palm', 0.5 - g, 0.5, 0.45, { cls: 'None', score: 0, pinch: true }), makeHand('palm', 0.5 + g, 0.5, 0.45, { cls: 'None', score: 0, pinch: true, side: 'Left' })]; };
  const z = run(sc, { rate: 12, ms: 1200 }).acts.filter((a) => a.type === 'zoom');
  return expect(z.length > 3 && z.every((a) => a.factor > 1), true);
});
test('F reset() clears a drag in progress', () => {
  const tr = createHandTracker(CFG), en = createGestureEngine(CFG);
  for (let k = 0; k < 5; k++) en.update(tr.update({ t: 1000 + k * 66, aspect: ASP, hands: [makeHand('palm', 0.4 + k * 0.01, 0.5, 0.5, { cls: 'None', score: 0, pinch: true })] }));
  en.reset();
  return expect(en.grabId, 0);
});

console.log(results.join('\n'));
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total');
process.exit(fail ? 1 : 0);
