// Mesh tools: welded parts, Loop subdivision with (semi-sharp) creases, smooth normals, BVH ray casts
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mulS = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const EK = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);

// part: { V: positions, W: [Map joint -> weight], F: [[a, b, c]], cls: [class per face], uv: [[u, v] x 3 per face] | null, sharp: Map edge -> levels left }
export function edgesOf(F) { const E = new Map(); F.forEach((f, i) => { for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], key = EK(a, b); let e = E.get(key); if (!e) E.set(key, e = { a, b, f: [], o: [] }); e.f.push(i); e.o.push(f[(k + 2) % 3]); } }); return E; }
export const faceNormal = (V, f) => cross(sub(V[f[1]], V[f[0]]), sub(V[f[2]], V[f[0]]));
// creases: border edges for ever, edges bent more than `deg` for `levels` subdivisions
export function findCreases(part, deg, levels) {
  const E = edgesOf(part.F), N = part.F.map((f) => norm(faceNormal(part.V, f))); part.sharp = new Map(); const c = Math.cos(deg * Math.PI / 180);
  for (const [k, e] of E) { if (e.f.length !== 2) part.sharp.set(k, 99); else if (dot(N[e.f[0]], N[e.f[1]]) < c) part.sharp.set(k, levels); }
  return part;
}
function scheme(part) {                       // one level of Loop subdivision as weights over the old vertices
  const E = edgesOf(part.F), n = part.V.length, nb = Array.from({ length: n }, () => []), sh = Array.from({ length: n }, () => []);
  for (const [k, e] of E) { nb[e.a].push(e.b); nb[e.b].push(e.a); if ((part.sharp.get(k) || 0) > 0) { sh[e.a].push(e.b); sh[e.b].push(e.a); } }
  const S = new Array(n);
  for (let i = 0; i < n; i++) {
    if (sh[i].length === 2) S[i] = [[i, 0.75], [sh[i][0], 0.125], [sh[i][1], 0.125]];
    else if (sh[i].length > 2) S[i] = [[i, 1]];
    else { const m = nb[i].length, b = m === 3 ? 3 / 16 : 3 / (8 * m); S[i] = [[i, 1 - m * b], ...nb[i].map((j) => [j, b])]; }
  }
  const at = new Map(), sharp = new Map();
  for (const [k, e] of E) {
    const id = S.length; at.set(k, id); const s = part.sharp.get(k) || 0;
    S.push(s > 0 || e.f.length !== 2 ? [[e.a, 0.5], [e.b, 0.5]] : [[e.a, 0.375], [e.b, 0.375], [e.o[0], 0.125], [e.o[1], 0.125]]);
    if (s > 1) { sharp.set(EK(e.a, id), s - 1); sharp.set(EK(e.b, id), s - 1); }
  }
  const F = [], cls = [], uv = part.uv ? [] : null, h = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  part.F.forEach((f, i) => {
    const [a, b, c] = f, x = at.get(EK(a, b)), y = at.get(EK(b, c)), z = at.get(EK(c, a)); F.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]); for (let k = 0; k < 4; k++) cls.push(part.cls[i]);
    if (uv) { const [p, q, r] = part.uv[i], pq = h(p, q), qr = h(q, r), rp = h(r, p); uv.push([p, pq, rp], [pq, q, qr], [rp, qr, r], [pq, qr, rp]); }
  });
  return { S, F, cls, uv, sharp };
}
const applyP = (S, V) => S.map((l) => { const r = [0, 0, 0]; for (const [j, w] of l) { r[0] += V[j][0] * w; r[1] += V[j][1] * w; r[2] += V[j][2] * w; } return r; });
const applyW = (S, W) => S.map((l) => { const r = new Map(); for (const [j, w] of l) for (const [b, x] of W[j]) r.set(b, (r.get(b) || 0) + x * w); return r; });
// levels of subdivision; keep: how far the smooth surface is pulled back through the original vertices (0 = plain Loop, which shrinks)
export function subdivide(part, levels, keep = 0.8) {
  const steps = []; let p = part;
  for (let l = 0; l < levels; l++) { const s = scheme(p); steps.push(s.S); p = { V: applyP(s.S, p.V), W: applyW(s.S, p.W), F: s.F, cls: s.cls, uv: s.uv, sharp: s.sharp, name: part.name }; }
  if (keep > 0) {
    const free = part.V.map(() => true); for (const [k, s] of part.sharp) if (s > 0) { free[Math.floor(k / 1048576)] = false; free[k % 1048576] = false; }
    let C = part.V.map((v) => [...v]);
    for (let it = 0; it < 5; it++) { let R = C; for (const S of steps) R = applyP(S, R); C = C.map((c, i) => (free[i] ? add(c, mulS(sub(part.V[i], R[i]), keep * 0.7)) : c)); }
    let R = C; for (const S of steps) R = applyP(S, R); p.V = R;
  }
  return p;
}
// angle-weighted normals per corner; smooth across every edge bent less than deg
export function cornerNormals(part, deg) {
  const { V, F } = part, N = F.map((f) => norm(faceNormal(V, f))), c = Math.cos(deg * Math.PI / 180), at = Array.from({ length: V.length }, () => []);
  F.forEach((f, i) => f.forEach((v, k) => at[v].push([i, k]))); const E = edgesOf(F), out = F.map(() => [null, null, null]);
  for (let v = 0; v < V.length; v++) {
    const L = at[v], grp = new Map(L.map(([i]) => [i, i])), find = (a) => { while (grp.get(a) !== a) a = grp.get(a); return a; };
    for (const [i] of L) for (const w of F[i]) if (w !== v) { const e = E.get(EK(v, w)); if (e.f.length === 2 && dot(N[e.f[0]], N[e.f[1]]) >= c) grp.set(find(e.f[0]), find(e.f[1])); }
    const sum = new Map();
    for (const [i, k] of L) { const f = F[i], a = norm(sub(V[f[(k + 1) % 3]], V[v])), b = norm(sub(V[f[(k + 2) % 3]], V[v])), ang = Math.acos(clamp(dot(a, b), -1, 1)), r = find(i); sum.set(r, add(sum.get(r) || [0, 0, 0], mulS(N[i], ang))); }
    for (const [i, k] of L) out[i][k] = norm(sum.get(find(i)));
  }
  return out;
}
export function vertexNormals(part) { const n = part.V.map(() => [0, 0, 0]); part.F.forEach((f) => { const N = norm(faceNormal(part.V, f)); f.forEach((v, k) => { const a = norm(sub(part.V[f[(k + 1) % 3]], part.V[v])), b = norm(sub(part.V[f[(k + 2) % 3]], part.V[v])); n[v] = add(n[v], mulS(N, Math.acos(clamp(dot(a, b), -1, 1)))); }); }); return n.map(norm); }

// ---- BVH over triangles (flat arrays) for ambient-occlusion rays
export function makeBvh(T) {                  // T: [[a, b, c] positions]
  const n = T.length, C = T.map((t) => mulS(add(add(t[0], t[1]), t[2]), 1 / 3)), ids = [...Array(n).keys()], nodes = [];
  const build = (lo, hi) => {
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = lo; i < hi; i++) for (const p of T[ids[i]]) for (let k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; }
    const id = nodes.length; nodes.push({ mn, mx, lo, hi, l: -1, r: -1 }); if (hi - lo <= 6) return id;
    const d = sub(mx, mn), ax = d[0] > d[1] ? (d[0] > d[2] ? 0 : 2) : (d[1] > d[2] ? 1 : 2), seg = ids.slice(lo, hi).sort((a, b) => C[a][ax] - C[b][ax]); for (let i = lo; i < hi; i++) ids[i] = seg[i - lo];
    const mid = (lo + hi) >> 1; nodes[id].l = build(lo, mid); nodes[id].r = build(mid, hi); return id;
  };
  build(0, n);
  const stack = new Int32Array(96);
  return (o, d, tMax) => {                    // distance to the nearest hit (either side), or tMax
    const iv = [1 / d[0], 1 / d[1], 1 / d[2]]; let sp = 0, best = tMax; stack[sp++] = 0;
    while (sp) {
      const q = nodes[stack[--sp]]; let t0 = 0, t1 = best; for (let k = 0; k < 3; k++) { let a = (q.mn[k] - o[k]) * iv[k], b = (q.mx[k] - o[k]) * iv[k]; if (a > b) { const x = a; a = b; b = x; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) break; } if (t0 > t1) continue;
      if (q.l >= 0) { stack[sp++] = q.l; stack[sp++] = q.r; continue; }
      for (let i = q.lo; i < q.hi; i++) { const [a, b, c] = T[ids[i]], e1 = sub(b, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p); if (Math.abs(det) < 1e-12) continue; const f = 1 / det, s = sub(o, a), u = f * dot(s, p); if (u < 0 || u > 1) continue; const r = cross(s, e1), v = f * dot(d, r); if (v < 0 || u + v > 1) continue; const t = f * dot(e2, r); if (t > 1e-4 && t < best) best = t; }
    }
    return best;
  };
}
// ---- noise
const h3 = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, z) { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = (t) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x - X), v = f(y - Y), w = f(z - Z), L = mix; return L(L(L(h3(X, Y, Z), h3(X + 1, Y, Z), u), L(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v), L(L(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), L(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1; }
export const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 3.1; y = y * 2.03 - 1.7; z = z * 2.03 + 5.9; a *= 0.5; } return s; };
