// Copies the pinned Stockfish 19 WASM builds from the npm package `stockfish@19.0.1`
// (https://github.com/nmrugg/stockfish.js, a WASM port of official-stockfish/Stockfish sf_19)
// into public/engine/<version>/ and splits large .wasm files into parts below the
// Cloudflare Pages per-file limit (25 MiB). The browser re-assembles the parts and
// verifies the SHA-256 before instantiating the engine. Stockfish itself is unmodified.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'node_modules', 'stockfish');
const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const EXPECTED = '19.0.1';
if (pkg.version !== EXPECTED) {
  throw new Error(`stockfish npm package ${pkg.version} found, expected pinned ${EXPECTED}`);
}

const outDir = join(root, 'public', 'engine', `sf-${pkg.version}`);
const PART_SIZE = 20 * 1024 * 1024; // 20 MiB < 25 MiB Cloudflare Pages limit

const flavors = {
  // Multi-threaded, needs cross-origin isolation (COOP/COEP headers in public/_headers).
  full: { base: 'stockfish-19', threads: true, net: 'nn-1a298aa575a0.nnue (official SF19 default net, embedded)' },
  // Single-threaded fallback when SharedArrayBuffer is unavailable.
  'full-single': { base: 'stockfish-19-single', threads: false, net: 'nn-1a298aa575a0.nnue (official SF19 default net, embedded)' },
  // Opt-in low-memory build. Uses the much smaller net nn-61e7af4bb97d -> clearly weaker.
  'lite-single': { base: 'stockfish-19-lite-single', threads: false, net: 'nn-61e7af4bb97d.nnue (small "lite" net, NOT the SF19 default net)' },
};

if (existsSync(outDir)) rmSync(outDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

const manifest = {
  package: 'stockfish',
  packageVersion: pkg.version,
  upstream: 'https://github.com/official-stockfish/Stockfish (tag sf_19)',
  port: 'https://github.com/nmrugg/stockfish.js (v19.0.1)',
  flavors: {},
};

for (const [id, f] of Object.entries(flavors)) {
  const js = `${f.base}.js`;
  copyFileSync(join(pkgDir, 'bin', js), join(outDir, js));
  const wasm = readFileSync(join(pkgDir, 'bin', `${f.base}.wasm`));
  const sha256 = createHash('sha256').update(wasm).digest('hex');
  const parts = [];
  for (let off = 0, i = 0; off < wasm.length; off += PART_SIZE, i++) {
    const name = `${f.base}.wasm.part${i}`;
    writeFileSync(join(outDir, name), wasm.subarray(off, Math.min(off + PART_SIZE, wasm.length)));
    parts.push(name);
  }
  manifest.flavors[id] = { js, parts, size: wasm.length, sha256, threads: f.threads, net: f.net };
  console.log(`engine ${id}: ${wasm.length} bytes in ${parts.length} part(s), sha256 ${sha256.slice(0, 16)}…`);
}

copyFileSync(join(pkgDir, 'Copying.txt'), join(outDir, 'COPYING.txt'));
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
// Small pointer file so the app knows which versioned folder to use.
writeFileSync(join(root, 'public', 'engine', 'current.json'), JSON.stringify({ dir: `sf-${pkg.version}` }));
