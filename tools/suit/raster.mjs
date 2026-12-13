// Tiny orthographic z-buffer renderer -> PNG, for looking at a mesh without a browser
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = 0xFFFFFFFF; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
export function encodePng(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
}
export const savePng = (file, w, h, rgb) => writeFileSync(file, encodePng(w, h, rgb));
// tris: array of { p: [a, b, c], n?: [na, nb, nc], c: [r, g, b] }; views: [{ yaw, pitch, cx, cy, scale }]
export function draw(file, tris, views, S = 900) {
  const W = S * views.length, img = new Uint8Array(W * S * 3).fill(40);
  views.forEach((v, vi) => {
    const z = new Float32Array(S * S).fill(-1e9), cy = Math.cos(v.yaw * Math.PI / 180), sy = Math.sin(v.yaw * Math.PI / 180), cp = Math.cos(v.pitch * Math.PI / 180), sp = Math.sin(v.pitch * Math.PI / 180);
    const T = (p) => { const x = p[0] * cy - p[2] * sy, z1 = p[0] * sy + p[2] * cy; return [x, p[1] * cp - z1 * sp, p[1] * sp + z1 * cp]; };
    const L = [-0.45, 0.5, 0.74];
    for (const t of tris) {
      const q = t.p.map(T), s = q.map((p) => [S / 2 + (p[0] - v.cx) * v.scale, S / 2 - (p[1] - v.cy) * v.scale, p[2]]);
      const ar = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[1][1] - s[0][1]) * (s[2][0] - s[0][0]); if (!ar) continue;
      const e1 = q[1].map((c, k) => c - q[0][k]), e2 = q[2].map((c, k) => c - q[0][k]); let fn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const fl = Math.hypot(...fn) || 1; fn = fn.map((c) => c / fl);
      const N = t.n ? t.n.map(T) : [fn, fn, fn];
      const x0 = Math.max(0, Math.floor(Math.min(s[0][0], s[1][0], s[2][0]))), x1 = Math.min(S - 1, Math.ceil(Math.max(s[0][0], s[1][0], s[2][0]))), y0 = Math.max(0, Math.floor(Math.min(s[0][1], s[1][1], s[2][1]))), y1 = Math.min(S - 1, Math.ceil(Math.max(s[0][1], s[1][1], s[2][1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5, b1 = ((px - s[0][0]) * (s[2][1] - s[0][1]) - (py - s[0][1]) * (s[2][0] - s[0][0])) / ar, b2 = ((s[1][0] - s[0][0]) * (py - s[0][1]) - (s[1][1] - s[0][1]) * (px - s[0][0])) / ar, b0 = 1 - b1 - b2;
        if (b0 < -1e-6 || b1 < -1e-6 || b2 < -1e-6) continue; const d = b0 * s[0][2] + b1 * s[1][2] + b2 * s[2][2], i = y * S + x; if (d <= z[i]) continue; z[i] = d;
        const n = [0, 1, 2].map((k) => b0 * N[0][k] + b1 * N[1][k] + b2 * N[2][k]), nl = Math.hypot(...n) || 1, back = ar > 0;   // screen y is down: front faces have negative area
        const li = t.lit === false ? 1 : 0.35 + 0.75 * Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / nl), a = t.a ? b0 * t.a[0] + b1 * t.a[1] + b2 * t.a[2] : 1, o = (y * W + vi * S + x) * 3;
        for (let k = 0; k < 3; k++) img[o + k] = Math.min(255, (back && t.mark !== false ? [255, 0, 255][k] * 0.6 : t.c[k] * li * a));
      }
    }
  });
  savePng(file, W, S, img);
}
