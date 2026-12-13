// Packs the libraries the page uses into vendor/ (the page itself needs no build step and no internet for these).
//   npm install            once, in this folder
//   node build.mjs         vendor/mars-kit.js: React, React Three Fiber, react-postprocessing
//   node build.mjs walk    the same, plus the walk mode (Drei, Rapier, ecctrl; CONFIG.walk): several files that share the first one
// Three.js is not inside: it comes from the page's importmap (0.160.0), so there is only ever one copy.
// Versions are pinned in package.json (they belong together: do not raise one alone). The licences of everything packed go to vendor/LICENSES.txt.
import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), WALK = process.argv.includes('walk');
const OUT = process.argv.find((a) => a.startsWith('out='))?.slice(4) || resolve(HERE, '../../vendor');
const threeOnce = { name: 'three-once', setup(b) {
  b.onResolve({ filter: /^three$/ }, () => ({ path: 'three', external: true }));
  b.onResolve({ filter: /^(hls\.js|@mediapipe\/tasks-vision)$/ }, () => ({ path: resolve(HERE, 'src/empty-stub.js') }));   // parts of Drei the page never uses
  b.onResolve({ filter: /^leva$/ }, () => ({ path: resolve(HERE, 'src/leva-stub.js') }));                                   // ecctrl's debug panel
} };
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (/^mars-.*\.js$/.test(f)) rmSync(resolve(OUT, f));
const r = await build({ absWorkingDir: HERE, entryPoints: ['src/mars-kit.js', ...(WALK ? ['src/mars-walk.js'] : [])], outdir: OUT, bundle: true, splitting: true, chunkNames: 'mars-[hash]', format: 'esm', platform: 'browser', target: 'es2022', minify: true,
  legalComments: 'none', plugins: [threeOnce], define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' }, metafile: true, logLevel: 'info',
  banner: { js: '/* Made by tools/vendor/build.mjs from: react, react-dom (MIT, Meta), @react-three/fiber, @react-three/postprocessing (MIT, Poimandres), postprocessing (Zlib, Raoul van Rueschen)' + (WALK ? ', @react-three/drei, @react-three/rapier, ecctrl (MIT), @dimforge/rapier3d-compat (Apache-2.0)' : '') + '. Licences: LICENSES.txt beside this file */' } });
for (const [f, o] of Object.entries(r.metafile.outputs)) console.log(f, (o.bytes / 1024).toFixed(0) + ' KB', '| from outside:', [...new Set(o.imports.filter((i) => i.external).map((i) => i.path))].join() || '-');
// the licence of every package that really ended up inside (the npm package of React Three Fiber comes without its file: kept in src)
const OWN = { '@react-three/fiber': resolve(HERE, 'src/licence-react-three-fiber.txt') };
const packed = new Map();
for (const f of Object.values(r.metafile.outputs)) for (const [path, i] of Object.entries(f.inputs)) {
  const at = path.lastIndexOf('node_modules/'); if (at < 0 || !i.bytesInOutput) continue;
  const name = path.slice(at + 13).split('/').slice(0, path[at + 13] === '@' ? 2 : 1).join('/'), dir = resolve(HERE, path.slice(0, at + 13) + name);
  if (!packed.has(dir)) packed.set(dir, JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8')));
}
const blocks = [...packed].sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([dir, p]) => {
  const found = readdirSync(dir).find((f) => /^(licen[sc]e|copying)/i.test(f)), file = found ? resolve(dir, found) : OWN[p.name], who = typeof p.author === 'string' ? p.author : p.author?.name;
  return `${'='.repeat(78)}\n${p.name} ${p.version}  (${p.license || 'see below'})${who ? '\nby ' + who.replace(/\s*<[^>]*>/, '') : ''}\n${'='.repeat(78)}\n\n${file ? readFileSync(file, 'utf8').trim() : 'The package names its licence as ' + p.license + ' and has no separate licence file.'}\n`;
});
writeFileSync(resolve(OUT, 'LICENSES.txt'), `Software packed into the mars-*.js files in this folder (made by tools/vendor/build.mjs).\nThree.js (MIT) is not among it: the page loads that from a CDN.\n\n${blocks.join('\n')}`);
console.log('LICENSES.txt:', [...packed.values()].map((p) => `${p.name} ${p.version} (${p.license})`).join(', '));
