// "Cute Astronaut" (haefu, CC BY 4.0) -> a finished suit: rounded by subdivision, fabric folds, a chest unit with hoses,
// helmet lamps, a head in a communications cap behind a clear visor, baked occlusion and dust.
// usage (from the project folder): node tools/suit/build.mjs models/cute_astronaut.glb models/cute_astronaut_detail.glb [preview.png]
import { writeFileSync } from 'node:fs';
import { readGlb, decodePng, pose, mul4, xf } from './lib.mjs';
import * as M from './mesh.mjs';
import { draw, encodePng } from './raster.mjs';
const { sub, add, mulS, dot, cross, norm, len, clamp, smooth, mix, noise, fbm } = M;
const [inp, outp, prev] = process.argv.slice(2), G = readGlb(inp), { g, bin, read } = G;
const bv = g.bufferViews[g.images[0].bufferView], png = decodePng(Buffer.from(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength)));
const CLS = { fabric: 0, orange: 1, rubber: 2, belt: 3, shell: 4, metal: 5, patch: 6, dark: 7, lamp: 8, screen: 9 };
const ZS = 1.239;                              // the model's own skinning stretches z by this much
const THAI_FLAG = true;                        // the patch on the viewer's right: the Thai flag (false = the Swiss flag of the original model)

// ---------- the file's parts, welded, in "display space" (x, y, z negated: y up, the visor towards +z, outward winding)
function loadParts() {
  const out = [];
  for (const [mi, m] of g.meshes.entries()) {
    const p = m.primitives[0], P = read(p.attributes.POSITION), U = read(p.attributes.TEXCOORD_0), X = read(p.indices), J = read(p.attributes.JOINTS_0), W = read(p.attributes.WEIGHTS_0);
    const ids = new Map(), V = [], Ws = [], of = new Uint32Array(P.length / 3);
    for (let i = 0; i < of.length; i++) { const k = [0, 1, 2].map((c) => P[i * 3 + c].toFixed(4)).join(); if (!ids.has(k)) { ids.set(k, V.length); V.push([-P[i * 3], -P[i * 3 + 1], -P[i * 3 + 2]]); const w = new Map(); for (let j = 0; j < 4; j++) if (W[i * 4 + j] > 0) w.set(J[i * 4 + j], (w.get(J[i * 4 + j]) || 0) + W[i * 4 + j]); Ws.push(w); } of[i] = ids.get(k); }
    const par = [...V.keys()], find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }; for (let i = 0; i < X.length; i += 3) { const a = find(of[X[i]]); par[find(of[X[i + 1]])] = a; par[find(of[X[i + 2]])] = a; }
    const comp = new Map();
    for (let i = 0; i < X.length; i += 3) {
      const r = find(of[X[i]]), q = comp.get(r) || comp.set(r, { V: [], W: [], F: [], uv: [], col: [], map: new Map(), visor: mi === 1 }).get(r), id = [X[i], X[i + 2], X[i + 1]];
      q.F.push(id.map((v) => { const w = of[v]; if (!q.map.has(w)) { q.map.set(w, q.V.length); q.V.push(V[w]); q.W.push(Ws[w]); } return q.map.get(w); }));
      q.uv.push(id.map((v) => [U[v * 2], U[v * 2 + 1]])); const uv = [0, 1].map((c) => id.reduce((s, v) => s + U[v * 2 + c], 0) / 3); q.col.push(png.at(uv[0], uv[1]));
    }
    out.push(...[...comp.values()].sort((a, b) => b.F.length - a.F.length));
  }
  return out;
}
const box = (p) => { const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9]; for (const v of p.V) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], v[k]); b[k] = Math.max(b[k], v[k]); } return [a, b]; };
const raw = loadParts(), isO = (c) => c[0] > 200 && c[1] > 120 && c[1] < 200 && c[2] < 120, isB = (c) => c[0] + c[1] + c[2] < 60;
const arm = (c) => (isO(c) ? CLS.orange : isB(c) ? CLS.dark : CLS.fabric);
const PLAN = {
  0: ['shell', () => CLS.shell, 1, 50], 2: ['armR', arm, 2, 62], 3: ['armL', arm, 2, 62], 4: ['belt', () => CLS.belt, 1, 60], 5: ['bootR', () => CLS.rubber, 2, 62], 6: ['bootL', () => CLS.rubber, 2, 62],
  7: ['waist', () => CLS.fabric, 2, 75], 8: ['legR', () => CLS.fabric, 2, 80], 9: ['legL', () => CLS.fabric, 2, 80], 10: ['gloveR', () => CLS.rubber, 1, 85], 11: ['gloveL', () => CLS.rubber, 1, 85],
  12: ['collar', () => CLS.fabric, 2, 65], 13: ['strapR', () => CLS.orange, 2, 70], 16: ['strapL', () => CLS.orange, 2, 70], 14: ['jetL', () => CLS.dark, 0, 50], 15: ['jetR', () => CLS.dark, 0, 50],
  17: ['chest', () => CLS.patch, 3, 60], 18: ['earR', () => CLS.dark, 1, 50], 19: ['earL', () => CLS.dark, 1, 50], 20: ['buckle', (c) => (isO(c) ? CLS.orange : CLS.metal), 1, 50],
  21: ['packDisc', (c) => (isO(c) ? CLS.orange : CLS.dark), 0, 50], 22: ['pack', () => CLS.shell, 1, 50], 23: ['earCapR', () => CLS.orange, 1, 50], 24: ['earCapL', () => CLS.orange, 1, 50],
  25: ['antTip', () => CLS.orange, 0, 50], 26: ['antBase', () => CLS.dark, 0, 50], 27: ['ant', () => CLS.dark, 0, 50], 28: ['visor', () => 0, 1, 80],
};
const parts = {};
for (const [i, [name, cls, levels, deg]] of Object.entries(PLAN)) { const p = raw[+i]; p.cls = p.col.map(cls); M.findCreases(p, deg, 1); parts[name] = { ...(levels ? M.subdivide(p, levels, 0.8) : p), name }; }

// ---------- folds: rounded rolls of cloth with sharp valleys between them, strongest at the joints
const roll = (s) => Math.pow(Math.abs(Math.sin(Math.PI * s)), 0.65) - 0.62;
const G1 = (s, c, w) => Math.exp(-(((s - c) / w) ** 2));
function displace(part, h) { const N = M.vertexNormals(part), on = new Uint8Array(part.V.length); part.F.forEach((f, i) => { if (part.cls[i] === CLS.fabric || part.cls[i] === CLS.patch || part.cls[i] === CLS.orange || part.cls[i] === CLS.rubber) f.forEach((v) => { on[v] = 1; }); }); part.V = part.V.map((p, i) => (on[i] ? add(p, mulS([N[i][0], N[i][1], N[i][2] / ZS], h(p, N[i], i))) : p)); }
for (const [name, sx] of [['legR', -1.19], ['legL', 1.19]]) displace(parts[name], (p) => {
  const x = p[0] - sx, z = p[2] * ZS, y = p[1], k = sx > 0 ? 11.3 : 4.7;
  const w = 0.30 * noise(x * 0.9 + k, y * 0.5, z * 0.9) + 0.12 * noise(x * 2.1, y * 1.1 + k, z * 2.1) + 0.05 * x;
  const big = 0.30 + 0.75 * G1(y, 3.15, 0.55) + 0.75 * G1(y, 1.95, 0.35);
  return 0.115 * roll((y + w) / 0.48) * big + 0.05 * fbm(x * 1.6 + k, y * 2.4, z * 1.6, 3);
});
for (const [name, s] of [['armR', -1], ['armL', 1]]) displace(parts[name], (p) => {
  const x = p[0] * s, y = p[1] - 7.45, z = p[2] * ZS, k = s > 0 ? 21.7 : 9.1;
  const w = 0.26 * noise(x * 0.5 + k, y * 0.9, z * 0.9) + 0.11 * noise(x * 1.1, y * 2.1 + k, z * 2.1);
  return 0.105 * roll((x + w) / 0.46) * (0.45 + 0.6 * G1(x, 3.5, 0.6)) + 0.045 * fbm(x * 2.2 + k, y * 1.6, z * 1.6, 3);
});
displace(parts.waist, (p) => { const a = Math.atan2(p[0] - 0.2, p[2] * ZS), y = p[1]; if (y > 6.6) return 0; const w = 0.16 * noise(Math.cos(a) * 1.3, Math.sin(a) * 1.3, y * 0.7) + 0.06 * noise(Math.cos(a) * 3.1, Math.sin(a) * 3.1 + 4, y); return 0.085 * roll((y + w) / 0.36) + 0.03 * fbm(p[0] * 1.8, y * 2.5, p[2] * 1.8, 3); });
displace(parts.chest, (p) => {                                         // creases run in from the armholes and down from the collar; the patches stay flat
  const x = p[0] - 0.2, y = p[1], a = smooth(0.9, 2.2, Math.abs(x)), low = smooth(6.95, 6.3, y), w = 0.5 * noise(x * 0.8 + 2, y * 0.9, p[2] * 0.7), r = 1 - Math.abs(noise(x * 0.9 + w, y * 1.9 + Math.abs(x) * 0.8 + w, 3.7)) * 2.4;
  return 0.045 * fbm(x * 0.9 + 3, y * 1.5, p[2] * 0.9, 3) + 0.07 * Math.max(0, r) * Math.max(a, low * 0.8) - 0.05 * G1(y, 6.80, 0.05) * smooth(0.2, 1.4, p[2]);
});   // a soft cloth cover, a seam below the patches
displace(parts.collar, (p) => 0.045 * fbm(p[0] * 1.4 + 7, p[1] * 1.8, p[2] * 1.4, 3));
for (const n of ['strapR', 'strapL']) displace(parts[n], (p) => 0.035 * roll(Math.atan2(p[1] - 7.3, p[2] * ZS) * 3.2 + 0.4 * noise(p[0], p[1], p[2])) + 0.02 * fbm(p[0] * 2, p[1] * 2, p[2] * 2, 2));
for (const n of ['gloveR', 'gloveL']) displace(parts[n], (p) => 0.03 * roll(Math.abs(p[0]) / 0.36 + 0.3 * noise(p[0] * 2, p[1] * 2, p[2] * 2)) * (1 - smooth(5.2, 5.9, Math.abs(p[0]))) + 0.02 * fbm(p[0] * 3, p[1] * 3, p[2] * 3, 2));
for (const n of ['bootR', 'bootL']) displace(parts[n], (p) => { const lip = smooth(0.36, 0.30, p[1]) * smooth(-0.1, 0.02, p[1]); return 0.07 * lip - 0.05 * G1(p[1], 0.40, 0.05) + 0.045 * roll((p[1] + 0.18 * p[2] + 0.15 * noise(p[0] * 1.5, p[1], p[2] * 1.5)) / 0.34) * smooth(0.6, 0.9, p[1]) * (1 - smooth(1.2, 1.45, p[1])) + 0.02 * fbm(p[0] * 2, p[1] * 2, p[2] * 2, 2); });

// ---------- generated pieces
const weightsFrom = (src) => { const S = parts[src] || src; return (p) => { let b = 0, d = 1e9; S.V.forEach((v, i) => { const q = (v[0] - p[0]) ** 2 + (v[1] - p[1]) ** 2 + (v[2] - p[2]) ** 2; if (q < d) { d = q; b = i; } }); return S.W[b]; }; };
const HEAD_W = () => new Map([[4, 1]]), chestW = weightsFrom('chest');
function piece(V, F, cls, wt, uv) { return { V, F, cls: Array.isArray(cls) ? cls : F.map(() => cls), W: V.map((p) => (typeof wt === 'function' ? wt(p) : wt)), uv: uv || null, sharp: new Map() }; }
function roundedBox(c, s, wt, cls, { levels = 2, tiltX = 0, taper = 0, deg = 60 } = {}) {       // c: centre, s: size (true proportions: z is divided by ZS)
  const V = []; for (const z of [-1, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) { const q = [x * s[0] / 2 * (1 + taper * y), y * s[1] / 2, z * s[2] / 2], ct = Math.cos(tiltX), st = Math.sin(tiltX); V.push([c[0] + q[0], c[1] + q[1] * ct - q[2] * st, c[2] + (q[1] * st + q[2] * ct) / ZS]); }
  const Q = [[4, 5, 7, 6], [1, 0, 2, 3], [5, 1, 3, 7], [0, 4, 6, 2], [6, 7, 3, 2], [0, 1, 5, 4]], F = [], cl = []; Q.forEach((q, i) => { F.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); const k = typeof cls === 'function' ? cls(i) : cls; cl.push(k, k); });
  const p = piece(V, F, cl, wt); M.findCreases(p, deg, 1); return levels ? M.subdivide(p, levels, 0.35) : p;
}
function tube(pts, r, n, seg, cls, wt) {                                                        // pts: control points (display space); r(t): radius
  const P = pts.map((p) => [p[0], p[1], p[2] * ZS]), cat = (t) => { const u = t * (P.length - 1), i = Math.min(P.length - 2, Math.floor(u)), f = u - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)); };
  const V = [], F = [], cl = []; let up = [0, 1, 0];
  for (let i = 0; i <= n; i++) { const t = i / n, c = cat(t), T = norm(sub(cat(Math.min(1, t + 0.01)), cat(Math.max(0, t - 0.01)))); up = norm(sub(up, mulS(T, dot(up, T)))); const b = cross(T, up); for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, q = add(c, add(mulS(up, Math.cos(a) * r(t)), mulS(b, Math.sin(a) * r(t)))); V.push([q[0], q[1], q[2] / ZS]); } }
  for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, k = typeof cls === 'function' ? cls((i + 0.5) / n) : cls; F.push([a, a + seg, b], [b, a + seg, b + seg]); cl.push(k, k); }
  const e0 = V.length; V.push([pts[0][0], pts[0][1], pts[0][2]]); const e1 = V.length; V.push([...pts[pts.length - 1]]); const k0 = typeof cls === 'function' ? cls(0) : cls, k1 = typeof cls === 'function' ? cls(1) : cls;
  for (let j = 0; j < seg; j++) { F.push([e0, j, (j + 1) % seg]); cl.push(k0); F.push([e1, n * seg + (j + 1) % seg, n * seg + j]); cl.push(k1); }
  const p = piece(V, F, cl, wt); if (dot(M.faceNormal(V, F[0]), sub(V[F[0][0]], pts[0])) < 0) p.F = p.F.map((f) => [f[0], f[2], f[1]]); return p;
}
function disc(c, n, r, h, seg, cls, capCls, wt) {                                                // a short cylinder standing on c along n
  const N = norm(n), u = norm(cross(Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], N)), v = cross(N, u), V = [], F = [], cl = [];
  for (const [rr, hh] of [[r, 0], [r, h * 0.75], [r * 0.9, h]]) for (let j = 0; j < seg; j++) { const a = j / seg * Math.PI * 2, q = add(mulS(N, hh), add(mulS(u, Math.cos(a) * rr), mulS(v, Math.sin(a) * rr))); V.push([c[0] + q[0], c[1] + q[1], c[2] + q[2] / ZS]); }
  for (let l = 0; l < 2; l++) for (let j = 0; j < seg; j++) { const a = l * seg + j, b = l * seg + (j + 1) % seg; F.push([a, b, a + seg], [b, b + seg, a + seg]); cl.push(cls, cls); }
  const t = V.length; V.push([c[0] + N[0] * h, c[1] + N[1] * h, c[2] + N[2] * h / ZS]); for (let j = 0; j < seg; j++) { F.push([t, 2 * seg + j, 2 * seg + (j + 1) % seg]); cl.push(capCls); }
  const p = piece(V, F, cl, wt); if (dot(M.faceNormal(V, F[0]), sub(V[F[0][0]], c)) < 0) p.F = p.F.map((f) => [f[0], f[2], f[1]]); return p;
}
const extra = [], put = (name, p) => { p.name = name; extra.push(p); return p; };

// the life-support chest unit, with dials, a small screen, switches and two ribbed hoses to the backpack
const CX = 0.22, CY = 6.30, unitW = chestW([CX, 6.6, 2.4]), front = 3.0, tilt = -0.16;
put('unit', roundedBox([CX, CY, front], [1.72, 0.84, 0.74], unitW, CLS.shell, { tiltX: tilt }));
put('unitPanel', roundedBox([CX, CY + 0.02 - 0.36 * Math.sin(tilt), front + 0.36 * Math.cos(tilt) / ZS], [1.40, 0.56, 0.10], unitW, CLS.dark, { levels: 1, tiltX: tilt }));
const onUnit = (x, y) => [CX + x, CY + y * Math.cos(tilt) - 0.4 * Math.sin(tilt), front + (y * Math.sin(tilt) + 0.4 * Math.cos(tilt)) / ZS], out = [0, -Math.sin(tilt), Math.cos(tilt)];
put('screen', roundedBox([CX - 0.36, CY + 0.07 - 0.42 * Math.sin(tilt), front + (0.07 * Math.sin(tilt) + 0.42 * Math.cos(tilt)) / ZS], [0.46, 0.26, 0.04], unitW, CLS.screen, { levels: 0, tiltX: tilt }));
for (const [x, y, r, c] of [[0.14, 0.08, 0.13, CLS.metal], [0.46, 0.08, 0.13, CLS.metal]]) put('dial', disc(onUnit(x, y), out, r, 0.09, 12, c, c, unitW));
for (const [x, c] of [[-0.5, CLS.orange], [-0.28, CLS.shell], [-0.06, CLS.shell], [0.16, CLS.shell], [0.38, CLS.orange]]) put('switch', disc(onUnit(x, -0.17), out, 0.055, 0.1, 8, c, c, unitW));
for (const s of [-1, 1]) {
  const rib = (t) => 0.165 + 0.03 * Math.sin(t * Math.PI * 2 * 17) * smooth(0.06, 0.1, t);
  put('hose', tube([[CX + s * 0.80, CY - 0.04, front], [CX + s * 1.22, CY - 0.16, front - 0.02], [CX + s * 1.80, CY - 0.06, front - 0.62], [CX + s * 2.30, CY + 0.22, 1.35], [CX + s * 2.46, CY + 0.5, 0.0], [CX + s * 2.1, CY + 0.7, -1.4]], rib, 68, 10, (t) => (t < 0.07 ? CLS.metal : CLS.belt), unitW));
}
// two lamps on the helmet
for (const s of [-1, 1]) {
  const c = [0.31 + s * 2.2, 12.34, 0.1]; put('lampBody', roundedBox(c, [0.46, 0.5, 0.95], HEAD_W, CLS.dark, { levels: 1 }));
  put('lampLens', disc([c[0], c[1], c[2] + 0.47 / ZS], [0, 0, 1], 0.17, 0.05, 14, CLS.metal, CLS.lamp, HEAD_W));
}
// the dark lining behind the head and the neck
const HC = [0.31, 10.70, 0.98 / ZS], HX = 1.5, HY = 2.08, HZ = 1.6, HS = 1.15;
put('neck', tube([[0.31, 9.5, 0.55], [0.31, 8.75, 0.5], [0.31, 8.1, 0.42]], (t) => 0.92 + 0.5 * smooth(0.45, 1, t), 10, 20, CLS.dark, HEAD_W));

// ---------- the head: a smooth head form in a communications cap; its texture is drawn in the page (face = the member's photo)
function headMesh() {
  const NU = 64, NV = 44, V = [], F = [], uv = [], UV = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i < NU; i++) {
    const th = Math.PI * j / NV, ph = 2 * Math.PI * i / NU; let d = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
    let x = d[0] * HX, y = d[1] * HY, z = d[2] * HZ; const low = smooth(0, 1, -d[1]);
    x *= 1 - 0.24 * low * low - 0.04 * smooth(0.4, 1, d[1]); if (z > 0) z *= 1 + 0.02 * low; else z *= 1 - 0.35 * low;
    if (d[2] > 0) z = Math.min(z, HZ * (0.97 - 0.06 * d[1] * d[1])) ;
    const ey = (y + 0.20) / 1.56, ex = x / (1.11 * (1 - 0.17 * Math.max(0, -ey) ** 2)), e = Math.pow(Math.pow(Math.abs(ex), 2.3) + Math.pow(Math.abs(ey), 2.3), 1 / 2.3), face = d[2] > 0 ? 1 - smooth(0.97, 1.06, e) : 0;
    const o = 0.075 * (1 - face); x += d[0] * o; y += d[1] * o; z += d[2] * o;                  // the cap is thicker than the skin
    if (face > 0) z += face * (0.16 * Math.exp(-((x / 0.24) ** 2) - (((y + 0.22) / 0.42) ** 2)) - 0.05 * Math.exp(-(((Math.abs(x) - 0.46) / 0.26) ** 2) - (((y - 0.22) / 0.2) ** 2)));   // nose, eye sockets
    V.push([HC[0] + x * HS, HC[1] + y * HS, HC[2] + z * HS / ZS]); UV.push([0.5 + x / 3.4, 0.5 + y / 4.4]);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * NU + i, b = j * NU + (i + 1) % NU, c = a + NU, e = b + NU; if (j) F.push([a, c, b]); if (j < NV - 1) F.push([b, c, e]); }
  const p = piece(V, F, CLS.patch, HEAD_W); p.uv = F.map((f) => f.map((v) => UV[v])); return p;
}
const head = headMesh(); head.name = 'head';
const cups = [-1, 1].map((s) => { const p = disc([HC[0] + s * 1.42 * HS, HC[1] - 0.28 * HS, HC[2] - 0.02], [s, 0, 0.12], 0.66, 0.28, 24, CLS.patch, CLS.patch, HEAD_W); p.uv = p.F.map(() => [[0.02, 0.45], [0.02, 0.45], [0.02, 0.45]]); p.name = 'cup'; return p; });
const boom = tube([[HC[0] - 1.42 * HS, HC[1] - 0.66 * HS, HC[2] + 0.25 * HS], [HC[0] - 1.24 * HS, HC[1] - 1.08 * HS, HC[2] + 0.86 * HS], [HC[0] - 0.80 * HS, HC[1] - 1.30 * HS, HC[2] + 1.22 * HS]], (t) => 0.045 + 0.06 * smooth(0.86, 0.92, t), 22, 8, CLS.dark, HEAD_W); put('boom', boom);

{ const c = [0.31, 10.73]; parts.visor.V = parts.visor.V.map((v) => [c[0] + (v[0] - c[0]) * 0.982, c[1] + (v[1] - c[1]) * 0.984, v[2] - 0.05 * (1 - smooth(0.6, 1.4, v[2]))]); }

// ---------- clean up: lining inside the shell, a dark seal round the glass, no hidden lids inside the helmet
{
  const S = parts.shell, c = [0.31, 10.8, -0.9];
  S.cls = S.F.map((f, i) => { const n = norm(M.faceNormal(S.V, f)), m = mulS(add(add(S.V[f[0]], S.V[f[1]]), S.V[f[2]]), 1 / 3), o = sub(m, c); return dot(n, o) < 0 ? CLS.dark : S.cls[i]; });
  const W = parts.waist, keep = W.F.map((f) => !f.some((v) => W.V[v][1] > 7.7)); W.F = W.F.filter((_, i) => keep[i]); W.cls = W.cls.filter((_, i) => keep[i]); if (W.uv) W.uv = W.uv.filter((_, i) => keep[i]);
  const K = parts.pack; K.V = K.V.map((v) => (v[1] > 7.4 && v[2] > -3.0 ? [v[0], v[1], mix(v[2], -3.0, smooth(7.4, 8.4, v[1]))] : v));
}


// ---------- posed as in the standing start of the animation, for the baked light: how open each point is to the sky, and where dust settles
const suit = [...Object.values(parts).filter((p) => p.name !== 'visor'), ...extra], heads = [head, ...cups];
const W0 = pose(G, 0), skin = g.skins[0], ibm = read(skin.inverseBindMatrices), JM = skin.joints.map((j, i) => mul4(W0[j], [...ibm.subarray(i * 16, i * 16 + 16)])), UNIT = Math.abs(JM[4][0]);
const top4 = (w) => { const e = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), s = e.reduce((q, x) => q + x[1], 0); return e.map(([j, x]) => [j, x / s]); };
const posed = (p, w, dir) => { let r = [0, 0, 0]; for (const [j, x] of w) r = add(r, mulS(xf(JM[j], [-p[0], -p[1], -p[2]], dir ? 0 : 1), x)); return dir ? norm(r) : mulS(r, 1 / UNIT); };
const fixN = (n) => norm([n[0], n[1], n[2] / (ZS * ZS)]);                     // the skinning stretches z and three.js uses the same matrix for normals: store them so they come out right
const occl = []; for (const p of [...suit, ...heads]) { p.W4 = p.W.map(top4); p.Q = p.V.map((v, i) => posed(v, p.W4[i])); for (const f of p.F) occl.push(f.map((v) => p.Q[v])); }
parts.visor.W4 = parts.visor.W.map(top4);
const cast = M.makeBvh(occl), RAYS = 144, DIRS = [...Array(RAYS).keys()].map((i) => { const u = (i + 0.5) / RAYS, a = i * 2.399963; return [Math.sqrt(u) * Math.cos(a), Math.sqrt(u) * Math.sin(a), Math.sqrt(1 - u)]; });
const floorY = occl.reduce((m, t) => Math.min(m, t[0][1], t[1][1], t[2][1]), 1e9);
function openness(p, n, reach = 3.2) {
  const u = norm(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)), v = cross(n, u), o = add(p, mulS(n, 0.02)); let s = 0;
  for (const d of DIRS) { const q = add(add(mulS(u, d[0]), mulS(v, d[1])), mulS(n, d[2])); s += smooth(0, reach, cast(o, q, reach)); }
  return s / RAYS;
}
// ---------- vertices as the page needs them
function lightOf(p, N) {                                                     // openness per vertex (smooth normal), hidden points filled from the visible ones
  const n = p.V.map(() => [0, 0, 0]); p.F.forEach((f, i) => f.forEach((v, k) => { n[v] = add(n[v], N[i][k]); }));
  const ao = p.V.map((_, v) => openness(p.Q[v], posed(fixN(norm(n[v])), p.W4[v], true))), nb = p.V.map(() => new Set()); p.F.forEach((f) => f.forEach((v, k) => { nb[v].add(f[(k + 1) % 3]); nb[v].add(f[(k + 2) % 3]); }));
  let hid = ao.map((a) => a < 0.14);
  for (let it = 0; it < 12; it++) { const next = hid.slice(); hid.forEach((h, v) => { if (!h) return; let s = 0, c = 0; for (const j of nb[v]) if (!hid[j]) { s += ao[j]; c++; } if (c) { ao[v] = s / c * 0.9; next[v] = false; } }); hid = next; }
  return ao;
}
function bake(list, visorLike) {
  const pos = [], nor = [], uv = [], jo = [], we = [], mask = [], idx = [], bb = visorLike ? box(list[0]) : null;
  for (const p of list) {
    const N = M.cornerNormals(p, p.name === 'head' || visorLike ? 180 : 48), map = new Map(), AO = visorLike ? null : lightOf(p, N);
    p.F.forEach((f, i) => f.forEach((v, k) => {
      const n = N[i][k], t = p.uv ? p.uv[i][k] : [0, 0], c = p.cls[i], key = v + '|' + n.map((q) => q.toFixed(2)).join() + '|' + c + '|' + (c === CLS.patch ? t.map((q) => q.toFixed(4)).join() : '');
      let id = map.get(key);
      if (id === undefined) {
        id = pos.length / 3; map.set(key, id); const P0 = p.V[v], w = p.W4[v], sn = fixN(n);
        pos.push(-P0[0], -P0[1], -P0[2]); nor.push(-sn[0], -sn[1], -sn[2]); uv.push(...(bb ? [(P0[0] - bb[0][0]) / (bb[1][0] - bb[0][0]), (P0[1] - bb[0][1]) / (bb[1][1] - bb[0][1])] : t));
        const b = w.map(([, x]) => Math.round(x * 255)); b[0] += 255 - b.reduce((a, q) => a + q, 0); for (let q = 0; q < 4; q++) { jo.push(w[q] ? w[q][0] : 0); we.push(b[q] || 0); }
        if (visorLike) mask.push(255, 0, 0, 255);
        else {
          const q = p.Q[v], pn = posed(sn, w, true), ao = AO[v], h = q[1] - floorY, nz = fbm(q[0] * 1.3 + 5, q[1] * 1.3, q[2] * 1.3, 4), fine = fbm(q[0] * 4.2, q[1] * 4.2 + 9, q[2] * 4.2, 3);
          const rub = c === CLS.rubber; let d = rub ? Math.pow(smooth(1.5, 0.0, h), 1.4) * (0.72 + 1.0 * nz) + 0.02 + 0.10 * Math.max(0, nz) + 0.10 * Math.max(0, pn[1]) * (0.5 + nz) + 0.12 * fine * smooth(3, 0.5, h)
            : Math.pow(smooth(5.0, 0.0, h), 1.6) * (0.80 + 0.9 * nz) + 0.05 + 0.14 * Math.max(0, nz) + 0.14 * Math.max(0, pn[1]) * (0.5 + nz) + 0.08 * (1 - ao) + 0.22 * fine * smooth(6.5, 1, h);
          if (/glove/.test(p.name)) d += 0.02 + 0.14 * Math.max(0, nz) + 0.10 * Math.max(0, fine); if (/^(shell|lamp|ear)/.test(p.name)) d *= 0.6; if (/head|cup|boom|neck/.test(p.name) || (p.name === 'shell' && c === CLS.dark)) d = 0; if (c === CLS.lamp || c === CLS.screen) d *= 0.3;
          mask.push(Math.round(clamp(ao) * 255), Math.round(clamp(d, 0, 0.97) * 255), c * 25, 255);
        }
      }
      idx.push(id);
    }));
  }
  return { pos: new Float32Array(pos), nor, uv, jo: new Uint8Array(jo), we: new Uint8Array(we), mask: new Uint8Array(mask), idx, n: pos.length / 3 };
}
console.time('bake'); const bSuit = bake(suit), bHead = bake(heads), bVisor = bake([parts.visor], true); console.timeEnd('bake');
console.log('verts', bSuit.n, bHead.n, bVisor.n, 'tris', bSuit.idx.length / 3, bHead.idx.length / 3, bVisor.idx.length / 3);

// ---------- the chest patches: that corner of the original texture, its black background filled with the suit's white, jagged edges softened
// where the right-hand patch sits in the texture: its middle, the way to the viewer's right and the way up the chest (the strip runs diagonally)
const FLAG = { c: [289.6, 183.2], a: [0.671, -0.741], u: [0.781, 0.625], w: 26.7, h: 17.8 };   // half width : half height = 3 : 2
const flagAt = (x, y) => { const { c, a, u } = FLAG, dx = x - c[0], dy = y - c[1], det = a[0] * u[1] - a[1] * u[0]; return [(dx * u[1] - dy * u[0]) / det, (a[0] * dy - a[1] * dx) / det]; };
const onFlag = (x, y, w, h) => { const [p, q] = flagAt(x, y); return Math.abs(p) < w && Math.abs(q) < h; };
const CW = Math.ceil(png.w * 0.235), CH = Math.ceil(png.h * 0.41), crop = new Float32Array(CW * CH * 3), soft = new Uint8Array(CW * CH * 3);
for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { let c = png.at((x + 0.5) / png.w, (y + 0.5) / png.h); if (c[0] + c[1] + c[2] < 20 || (THAI_FLAG && onFlag(x + 0.5, y + 0.5, 30, 24))) c = [255, 255, 255]; crop.set(c, (y * CW + x) * 3); }
for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) for (let k = 0; k < 3; k++) { let s = 0, w = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = clamp(x + i, 0, CW - 1), Y = clamp(y + j, 0, CH - 1), q = Math.exp(-(i * i + j * j) / 2.2); s += q * crop[(Y * CW + X) * 3 + k]; w += q; } soft[(y * CW + x) * 3 + k] = Math.round(s / w); }
if (THAI_FLAG) {                                                                    // red, white, a double blue, white, red; a thin stitched edge; 4 x 4 samples per pixel
  const band = (q) => { const v = Math.abs(q) / FLAG.h; return v < 1 / 3 ? [34, 40, 112] : v < 2 / 3 ? [246, 246, 248] : [192, 24, 46]; };
  for (let y = 120; y < 250; y++) for (let x = 230; x < 350; x++) {
    const sum = [0, 0, 0]; let n = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const X = x + (i + 0.5) / 4, Y = y + (j + 0.5) / 4; if (!onFlag(X, Y, FLAG.w + 0.9, FLAG.h + 0.9)) continue; const [p, q] = flagAt(X, Y), c = Math.abs(p) > FLAG.w || Math.abs(q) > FLAG.h ? [176, 178, 188] : band(q); for (let k = 0; k < 3; k++) sum[k] += c[k]; n++; }
    if (n) for (let k = 0; k < 3; k++) soft[(y * CW + x) * 3 + k] = Math.round((sum[k] + soft[(y * CW + x) * 3 + k] * (16 - n)) / 16);
  }
}
for (let i = 0; i < bSuit.uv.length; i += 2) { bSuit.uv[i] = clamp(bSuit.uv[i] * png.w / CW); bSuit.uv[i + 1] = clamp(bSuit.uv[i + 1] * png.h / CH); }
const patchPng = encodePng(CW, CH, soft); if (process.env.PATCH_PNG) writeFileSync(process.env.PATCH_PNG, patchPng);

// ---------- write the GLB: the original nodes, skin and animation with the new meshes
const chunks = [], doc = { asset: { version: '2.0', generator: 'suit-build', extras: { ...g.asset.extras, modified: 'rounded by subdivision, cloth folds, chest unit with hoses, helmet lamps, a head in a communications cap behind a clear visor, baked occlusion and dust' } }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: g.scenes, nodes: g.nodes, skins: g.skins, animations: g.animations, meshes: [], materials: [], textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], images: [], accessors: [], bufferViews: [], buffers: [] };
let at = 0; const view = (arr, target, stride) => { const b = Buffer.isBuffer(arr) ? arr : Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - b.length % 4) % 4; doc.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length, ...(target ? { target } : {}), ...(stride ? { byteStride: stride } : {}) }); chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; return doc.bufferViews.length - 1; };
const acc = (o) => { doc.accessors.push(o); return doc.accessors.length - 1; };
const copied = new Map(), copy = (i) => { if (copied.has(i)) return copied.get(i); const a = g.accessors[i], d = read(i), id = acc({ ...a, bufferView: view(d), byteOffset: undefined }); copied.set(i, id); return id; };
doc.skins = g.skins.map((s) => ({ ...s, inverseBindMatrices: copy(s.inverseBindMatrices) }));
doc.animations = g.animations.map((a) => ({ ...a, samplers: a.samplers.map((s) => ({ ...s, input: copy(s.input), output: copy(s.output) })) }));
const prim = (b, material, hasUv) => {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < b.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], b.pos[i]); hi[i % 3] = Math.max(hi[i % 3], b.pos[i]); }
  const N = new Int16Array(b.n * 4), U = new Uint16Array(b.n * 2); for (let i = 0; i < b.n; i++) { for (let k = 0; k < 3; k++) N[i * 4 + k] = Math.round(b.nor[i * 3 + k] * 32767); U[i * 2] = Math.round(clamp(b.uv[i * 2]) * 65535); U[i * 2 + 1] = Math.round(clamp(b.uv[i * 2 + 1]) * 65535); }
  const at2 = { POSITION: acc({ bufferView: view(b.pos, 34962), componentType: 5126, count: b.n, type: 'VEC3', min: lo, max: hi }), NORMAL: acc({ bufferView: view(N, 34962, 8), componentType: 5122, normalized: true, count: b.n, type: 'VEC3' }), JOINTS_0: acc({ bufferView: view(b.jo, 34962), componentType: 5121, count: b.n, type: 'VEC4' }), WEIGHTS_0: acc({ bufferView: view(b.we, 34962), componentType: 5121, normalized: true, count: b.n, type: 'VEC4' }) };
  if (hasUv) at2.TEXCOORD_0 = acc({ bufferView: view(U, 34962), componentType: 5123, normalized: true, count: b.n, type: 'VEC2' });
  at2._MASK = acc({ bufferView: view(b.mask, 34962), componentType: 5121, normalized: true, count: b.n, type: 'VEC4' });
  const X = b.n < 65535 ? new Uint16Array(b.idx) : new Uint32Array(b.idx); return { attributes: at2, indices: acc({ bufferView: view(X, 34963), componentType: X instanceof Uint16Array ? 5123 : 5125, count: X.length, type: 'SCALAR' }), material };
};
doc.materials = [{ name: 'suit', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.9 } }, { name: 'head', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.8 } }, { name: 'visier', pbrMetallicRoughness: { baseColorFactor: [1, 0.58, 0.05, 1], metallicFactor: 0, roughnessFactor: 0 } }];
doc.meshes = [{ name: 'suit', primitives: [prim(bSuit, 0, true)] }, { name: 'visier', primitives: [prim(bVisor, 2, true)] }, { name: 'head', primitives: [prim(bHead, 1, true)] }];
doc.nodes = g.nodes.map((n) => ({ ...n })); doc.nodes[9] = { ...doc.nodes[9], name: 'suit' }; doc.nodes[10] = { ...doc.nodes[10], name: 'visier' };
const parent = doc.nodes.findIndex((n) => (n.children || []).includes(10)); doc.nodes.push({ name: 'head', mesh: 2, skin: 0 }); doc.nodes[parent] = { ...doc.nodes[parent], children: [...doc.nodes[parent].children, doc.nodes.length - 1] };
doc.images = [{ mimeType: 'image/png', bufferView: view(patchPng) }]; doc.buffers = [{ byteLength: at }];
let js = Buffer.from(JSON.stringify(doc)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]); const bn = Buffer.concat(chunks), hd = Buffer.alloc(12); hd.write('glTF'); hd.writeUInt32LE(2, 4); hd.writeUInt32LE(28 + js.length + bn.length, 8); const chunk = (b, t) => { const h = Buffer.alloc(8); h.writeUInt32LE(b.length, 0); h.writeUInt32LE(t, 4); return Buffer.concat([h, b]); };
writeFileSync(outp, Buffer.concat([hd, chunk(js, 0x4E4F534A), chunk(bn, 0x004E4942)])); console.log('wrote', outp, ((28 + js.length + bn.length) / 1e6).toFixed(2), 'MB');

// ---------- preview
if (prev) {
  const COL = [[225, 222, 215], [206, 112, 48], [45, 44, 46], [62, 58, 55], [238, 238, 238], [150, 150, 150], [225, 222, 215], [40, 40, 42], [255, 250, 220], [60, 190, 170]], DU = [178, 100, 58], list = [];
  for (const b of [bSuit, bHead]) for (let i = 0; i < b.idx.length; i += 3) { const v = [b.idx[i], b.idx[i + 1], b.idx[i + 2]], w = v.map((q) => [0, 1, 2, 3].map((k) => [b.jo[q * 4 + k], b.we[q * 4 + k] / 255]).filter((e) => e[1] > 0)), c = b === bHead ? [205, 160, 130] : COL[Math.round(b.mask[v[0] * 4 + 2] / 25)], d = (b.mask[v[0] * 4 + 1] + b.mask[v[1] * 4 + 1] + b.mask[v[2] * 4 + 1]) / 765;
    list.push({ p: v.map((q, k) => posed([-b.pos[q * 3], -b.pos[q * 3 + 1], -b.pos[q * 3 + 2]], w[k])), n: v.map((q, k) => posed([-b.nor[q * 3], -b.nor[q * 3 + 1], -b.nor[q * 3 + 2]], w[k], true)), c: c.map((x, k) => mix(x, DU[k], d * 0.85)), a: v.map((q) => 0.25 + 0.75 * b.mask[q * 4] / 255) }); }
  draw(prev, list, [{ yaw: 0, pitch: 8, cx: 0.2, cy: 6.9, scale: 60 }, { yaw: -40, pitch: 8, cx: 0, cy: 6.9, scale: 60 }, { yaw: 0, pitch: 8, cx: 0.2, cy: 5.8, scale: 130 }, { yaw: 12, pitch: 8, cx: 0.4, cy: 10.6, scale: 150 }]);
}
