// Builds a position-keyed opening name index from the Lichess chess-openings TSV files
// (CC0, https://github.com/lichess-org/chess-openings, pinned commit in data/lichess/SOURCE.txt).
// Key = first four FEN fields (placement, side, castling, en passant) -> transpositions match.
import { Chess } from 'chess.js';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = {};
let count = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  const lines = readFileSync(join(root, 'data', 'lichess', `${f}.tsv`), 'utf8').split(/\r?\n/).slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [eco, name, pgn] = line.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    const plies = chess.history().length;
    // Keep the entry with the longest defining line if several names share a position.
    if (!out[key] || out[key][2] < plies) out[key] = [eco, name, plies];
    count++;
  }
}
mkdirSync(join(root, 'src', 'books', 'lichess'), { recursive: true });
writeFileSync(join(root, 'src', 'books', 'lichess', 'openings.json'), JSON.stringify(out));
console.log(`lichess openings: ${count} lines, ${Object.keys(out).length} positions`);
