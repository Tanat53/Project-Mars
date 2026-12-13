// Shared helpers: read a GLB, decode its palette PNG, small vector maths, joint matrices at a time of the animation
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
export function readGlb(file) {
  const buf = readFileSync(file); let off = 12, g, bin;
  while (off < buf.length) { const len = buf.readUInt32LE(off), t = buf.readUInt32LE(off + 4), d = buf.subarray(off + 8, off + 8 + len); if (t === 0x4E4F534A) g = JSON.parse(d.toString('utf8')); else bin = d; off += 8 + len; }
  const TYPES = { 5121: [Uint8Array, 1], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const read = (i) => { const a = g.accessors[i], b = g.bufferViews[a.bufferView], [T, sz] = TYPES[a.componentType], n = N[a.type], st = b.byteStride || sz * n, o = (b.byteOffset || 0) + (a.byteOffset || 0), r = new T(a.count * n), dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength), get = { 1: 'getUint8', 2: 'getUint16', 4: T === Float32Array ? 'getFloat32' : 'getUint32' }[sz]; for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) r[k * n + c] = dv[get](o + k * st + c * sz, true); return r; };
  return { g, bin, read };
}
export function decodePng(b) {
  let o = 8, w, h, depth, type, plte, trns, idat = [];
  while (o < b.length) { const len = b.readUInt32BE(o), t = b.toString('ascii', o + 4, o + 8), d = b.subarray(o + 8, o + 8 + len); if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; } else if (t === 'PLTE') plte = d; else if (t === 'tRNS') trns = d; else if (t === 'IDAT') idat.push(d); o += 12 + len; }
  if (depth !== 8) throw new Error('depth ' + depth);
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], raw = inflateSync(Buffer.concat(idat)), px = new Uint8Array(w * h * ch), st = w * ch;
  for (let y = 0, p = 0; y < h; y++) { const f = raw[p++]; for (let x = 0; x < st; x++) { const i = y * st + x, a = x >= ch ? px[i - ch] : 0, u = y ? px[i - st] : 0, c = x >= ch && y ? px[i - st - ch] : 0, v = raw[p++]; let q = 0; if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1; else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; } px[i] = (v + q) & 255; } }
  const at = (u, v) => { const x = Math.max(0, Math.min(w - 1, Math.floor(u * w))), y = Math.max(0, Math.min(h - 1, Math.floor(v * h))), i = (y * w + x) * ch; return type === 3 ? [plte[px[i] * 3], plte[px[i] * 3 + 1], plte[px[i] * 3 + 2]] : [px[i], px[i + (ch > 2 ? 1 : 0)], px[i + (ch > 2 ? 2 : 0)]]; };
  return { w, h, at };
}
export const mul4 = (a, b) => { const r = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let w = 0; w < 4; w++) for (let k = 0; k < 4; k++) r[c * 4 + w] += a[k * 4 + w] * b[c * 4 + k]; return r; };
export const compose = (t, q, s) => { const [x, y, z, w] = q, [a, b, c] = s; return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, t[0], t[1], t[2], 1]; };
export const inv4 = (m) => { const inv = new Array(16), a = m; const s0 = a[0] * a[5] - a[4] * a[1], s1 = a[0] * a[6] - a[4] * a[2], s2 = a[0] * a[7] - a[4] * a[3], s3 = a[1] * a[6] - a[5] * a[2], s4 = a[1] * a[7] - a[5] * a[3], s5 = a[2] * a[7] - a[6] * a[3], c5 = a[10] * a[15] - a[14] * a[11], c4 = a[9] * a[15] - a[13] * a[11], c3 = a[9] * a[14] - a[13] * a[10], c2 = a[8] * a[15] - a[12] * a[11], c1 = a[8] * a[14] - a[12] * a[10], c0 = a[8] * a[13] - a[12] * a[9], d = 1 / (s0 * c5 - s1 * c4 + s2 * c3 + s3 * c2 - s4 * c1 + s5 * c0); inv[0] = (a[5] * c5 - a[6] * c4 + a[7] * c3) * d; inv[1] = (-a[1] * c5 + a[2] * c4 - a[3] * c3) * d; inv[2] = (a[13] * s5 - a[14] * s4 + a[15] * s3) * d; inv[3] = (-a[9] * s5 + a[10] * s4 - a[11] * s3) * d; inv[4] = (-a[4] * c5 + a[6] * c2 - a[7] * c1) * d; inv[5] = (a[0] * c5 - a[2] * c2 + a[3] * c1) * d; inv[6] = (-a[12] * s5 + a[14] * s2 - a[15] * s1) * d; inv[7] = (a[8] * s5 - a[10] * s2 + a[11] * s1) * d; inv[8] = (a[4] * c4 - a[5] * c2 + a[7] * c0) * d; inv[9] = (-a[0] * c4 + a[1] * c2 - a[3] * c0) * d; inv[10] = (a[12] * s4 - a[13] * s2 + a[15] * s0) * d; inv[11] = (-a[8] * s4 + a[9] * s2 - a[11] * s0) * d; inv[12] = (-a[4] * c3 + a[5] * c1 - a[6] * c0) * d; inv[13] = (a[0] * c3 - a[1] * c1 + a[2] * c0) * d; inv[14] = (-a[12] * s3 + a[13] * s1 - a[14] * s0) * d; inv[15] = (a[8] * s3 - a[9] * s1 + a[10] * s0) * d; return inv; };
export const xf = (m, p, w = 1) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12] * w, m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13] * w, m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14] * w];
// world matrices of every node with the animation at time t
export function pose({ g, read }, t) {
  const trs = g.nodes.map((n) => ({ t: n.translation || [0, 0, 0], r: n.rotation || [0, 0, 0, 1], s: n.scale || [1, 1, 1], m: n.matrix }));
  if (t !== undefined) for (const c of g.animations[0].channels) {
    const s = g.animations[0].samplers[c.sampler], T = read(s.input), V = read(s.output), n = V.length / T.length; let i = 0; while (i < T.length - 2 && T[i + 1] <= t) i++;
    const f = Math.max(0, Math.min(1, (t - T[i]) / (T[i + 1] - T[i] || 1))), a = [...V.subarray(i * n, i * n + n)], b = [...V.subarray((i + 1) * n, (i + 1) * n + n)];
    if (n === 4) { const d = a.reduce((q, v, k) => q + v * b[k], 0); if (d < 0) for (let k = 0; k < 4; k++) b[k] = -b[k]; }
    let v = a.map((x, k) => x + (b[k] - x) * f); if (n === 4) { const L = Math.hypot(...v); v = v.map((x) => x / L); }
    trs[c.target.node][{ translation: 't', rotation: 'r', scale: 's' }[c.target.path]] = v;
  }
  const W = []; const walk = (i, m) => { const n = trs[i]; W[i] = mul4(m, n.m || compose(n.t, n.r, n.s)); for (const c of g.nodes[i].children || []) walk(c, W[i]); };
  for (const r of g.scenes[0].nodes) walk(r, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return W;
}
