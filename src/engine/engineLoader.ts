/**
 * Loads the pinned Stockfish 19 WASM build that the build step placed in /engine/sf-<ver>/.
 * The .wasm is split into parts (Cloudflare Pages has a 25 MiB per-file limit). Parts are
 * downloaded once, stored in the Cache Storage API, re-assembled into a Blob, verified via
 * SHA-256 on first download and handed to the unmodified Stockfish glue code through the
 * worker URL hash (the glue reads the wasm location from `location.hash`).
 */

export type EngineFlavorId = 'full' | 'full-single' | 'lite-single';

export interface FlavorInfo {
  js: string;
  parts: string[];
  size: number;
  sha256: string;
  threads: boolean;
  net: string;
}

export interface EngineManifest {
  packageVersion: string;
  upstream: string;
  port: string;
  flavors: Record<EngineFlavorId, FlavorInfo>;
}

export interface LoadProgress {
  phase: 'manifest' | 'download' | 'verify' | 'start';
  loaded: number;
  total: number;
  fromCache?: boolean;
}

export interface LoadedEngine {
  worker: Worker;
  flavor: EngineFlavorId;
  info: FlavorInfo;
  manifest: EngineManifest;
  dispose: () => void;
}

export function chooseFlavor(pref: 'auto' | 'full' | 'lite'): EngineFlavorId {
  if (pref === 'lite') return 'lite-single';
  const isolated = typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
  return isolated ? 'full' : 'full-single';
}

async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const ct = r.headers.get('content-type') ?? '';
  if (ct.includes('text/html')) throw new Error(`${url}: Engine-Dateien fehlen auf dem Server (HTML statt JSON erhalten)`);
  return r.json();
}

async function readWithProgress(res: Response, onChunk: (n: number) => void): Promise<Blob> {
  if (!res.body) {
    const b = await res.blob();
    onChunk(b.size);
    return b;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onChunk(value.byteLength);
  }
  return new Blob(chunks);
}

async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function loadEngine(flavor: EngineFlavorId, onProgress?: (p: LoadProgress) => void): Promise<LoadedEngine> {
  onProgress?.({ phase: 'manifest', loaded: 0, total: 1 });
  const { dir } = await fetchJson<{ dir: string }>('/engine/current.json');
  const base = `/engine/${dir}`;
  const manifest = await fetchJson<EngineManifest>(`${base}/manifest.json`);
  const info = manifest.flavors[flavor];
  if (!info) throw new Error(`Engine-Variante ${flavor} nicht im Manifest`);

  const cacheName = `schach-analyse-engine-${dir}`;
  const cache = typeof caches !== 'undefined' ? await caches.open(cacheName).catch(() => null) : null;
  // Remove caches of older engine versions to free storage.
  if (typeof caches !== 'undefined') {
    caches.keys().then((keys) => keys.filter((k) => k.startsWith('schach-analyse-engine-') && k !== cacheName).forEach((k) => caches.delete(k))).catch(() => {});
  }

  const verifiedKey = `${base}/${info.parts[0]}.verified-${info.sha256}`;
  let loaded = 0;
  let allFromCache = true;
  const blobs: Blob[] = [];
  for (const part of info.parts) {
    const url = `${base}/${part}`;
    let res = cache ? await cache.match(url) : undefined;
    if (!res) {
      allFromCache = false;
      const net = await fetch(url);
      if (!net.ok) throw new Error(`${part}: HTTP ${net.status}`);
      if ((net.headers.get('content-type') ?? '').includes('text/html')) throw new Error(`${part}: Datei fehlt auf dem Server`);
      const blob = await readWithProgress(net, (n) => {
        loaded += n;
        onProgress?.({ phase: 'download', loaded, total: info.size });
      });
      if (cache) await cache.put(url, new Response(blob)).catch(() => {});
      blobs.push(blob);
    } else {
      const blob = await res.blob();
      loaded += blob.size;
      onProgress?.({ phase: 'download', loaded, total: info.size, fromCache: true });
      blobs.push(blob);
    }
  }
  const wasm = new Blob(blobs, { type: 'application/wasm' });
  if (wasm.size !== info.size) {
    if (cache) await caches.delete(cacheName).catch(() => {});
    throw new Error(`Engine-Datei unvollständig (${wasm.size} von ${info.size} Bytes)`);
  }

  // Verify integrity once per download; afterwards a marker in the cache records success.
  const alreadyVerified = allFromCache && cache ? !!(await cache.match(verifiedKey)) : false;
  if (!alreadyVerified) {
    onProgress?.({ phase: 'verify', loaded: info.size, total: info.size });
    const hash = await sha256Hex(wasm);
    if (hash !== info.sha256) {
      if (cache) await caches.delete(cacheName).catch(() => {});
      throw new Error('SHA-256 der Engine stimmt nicht mit dem Manifest überein');
    }
    if (cache) await cache.put(verifiedKey, new Response('ok')).catch(() => {});
  }

  onProgress?.({ phase: 'start', loaded: info.size, total: info.size });
  const wasmUrl = URL.createObjectURL(wasm);
  const worker = new Worker(`${base}/${info.js}#${encodeURIComponent(wasmUrl)}`);
  return {
    worker,
    flavor,
    info,
    manifest,
    dispose: () => {
      worker.terminate();
      URL.revokeObjectURL(wasmUrl);
    },
  };
}
