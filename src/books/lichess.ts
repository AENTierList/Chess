import { positionKey } from '../chess/position';

/**
 * Opening names from the Lichess chess-openings dataset (CC0). Loaded lazily as a separate
 * chunk. Used only for naming positions – independent of the custom opening books.
 */
export interface OpeningName {
  eco: string;
  name: string;
}

let table: Record<string, [string, string, number]> | null = null;
let loading: Promise<void> | null = null;

export function loadOpeningNames(): Promise<void> {
  if (table) return Promise.resolve();
  if (!loading) {
    loading = import('./lichess/openings.json').then((m) => {
      table = (m.default ?? m) as unknown as Record<string, [string, string, number]>;
    });
  }
  return loading;
}

export function openingNamesReady() {
  return table !== null;
}

/** Name of the deepest named position along the path (fens from start to current). */
export function identifyOpening(fens: string[]): OpeningName | null {
  if (!table) return null;
  for (let i = fens.length - 1; i >= 0; i--) {
    const hit = table[positionKey(fens[i])];
    if (hit) return { eco: hit[0], name: hit[1] };
  }
  return null;
}
