// How the swipe logic holds up at low recognition rates (heavy scenes, weak GPU).
// Run from the project folder: node tests/hand/rates.mjs
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); return src.slice(i, j); };
const logic = cut("// ---------- Pure logic: one hand's numbers ----------", '// ---------- The page side ----------');
const CFG = new Function('return ' + cut('  hand: {                 // hand control', '  opencv: {').replace(/^\s*hand:\s*/, '').trim().replace(/,\s*$/, ''))();
const api = new Function(cut('const PALM_POINTS', 'const POSE_NAME') + logic + '\nreturn { createHandTracker, createGestureEngine };')();
const F = JSON.parse(fs.readFileSync(new URL('./fixtures.json', import.meta.url))); const ASP = F.W / F.H;
function makeHand(mx, my, s = 0.5) { const lm0 = F.poses.palm.lm; let cx = 0, cy = 0; for (const i of [0, 5, 9, 13, 17]) { cx += lm0[i][0]; cy += lm0[i][1]; } cx /= 5; cy /= 5;
  const lm = new Float32Array(63); for (let j = 0; j < 21; j++) { lm[j * 3] = 1 - mx + (lm0[j][0] - cx) * s; lm[j * 3 + 1] = my + (lm0[j][1] - cy) * s; lm[j * 3 + 2] = lm0[j][2] * s; }
  return { lm, cls: 'Open_Palm', score: 0.8, side: 'Right', sideScore: 0.95 }; }
const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
for (const rate of [12, 10, 8, 6, 5]) {
  let ok = 0, n = 0, wrong = 0;
  for (const D of [200, 300, 450]) for (const phase of [0, 0.25, 0.5, 0.75]) for (const blur of [false, true]) {
    const tr = api.createHandTracker(CFG), en = api.createGestureEngine(CFG); const acts = [];
    const start = 500 + phase * 1000 / rate;
    for (let k = 0; k * 1000 / rate < 2500; k++) {
      const ms = k * 1000 / rate, u = (ms - start) / D;
      const hands = blur && u > 0.1 && u < 0.9 ? [] : [makeHand(0.7 - 0.4 * ease(u), 0.5)];   // blur hides the hand mid-stroke
      for (const a of en.update(tr.update({ t: 1000 + ms, aspect: ASP, hands }))) acts.push(a.type);
    }
    n++; if (acts.join() === 'next') ok++; else if (acts.length) wrong++;
  }
  console.log(rate + ' Hz: ' + ok + '/' + n + ' swipes recognised, ' + wrong + ' wrong');
}
