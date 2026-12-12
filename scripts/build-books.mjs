// Compiles the default opening books into position-keyed move lists (src/books/compiled.json),
// so the app does not have to play through thousands of moves on every start.
// Uses the app's own parser; the output order is the order of DEFAULT_BOOKS.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Vite's "?raw" imports, for esbuild.
const raw = {
  name: 'raw',
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
  },
};

const result = await build({
  stdin: {
    contents: `export { DEFAULT_BOOKS } from './src/books/defaultBooks';
export { compileLine } from './src/books/compileLine';`,
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  plugins: [raw],
});
const code = Buffer.from(result.outputFiles[0].contents).toString('base64');
const { DEFAULT_BOOKS, compileLine } = await import(`data:text/javascript;base64,${code}`);

const lines = DEFAULT_BOOKS.flatMap((b) => b.lines.map((l) => ({ ...compileLine(l.pgn, l.color), name: `${b.name} / ${l.name}` })));
for (const l of lines) if (l.errors.length) throw new Error(`${l.name}: ${l.errors.join('; ')}`);
writeFileSync(join(root, 'src', 'books', 'compiled.json'), JSON.stringify(lines.map(({ moves, errors }) => ({ moves, errors }))));
console.log(`opening books: ${lines.length} lines, ${lines.reduce((n, l) => n + l.moves.length, 0)} book moves`);
