import type { GameTree } from '../chess/gameTree';
import { defaultBooks, type Book } from '../books/bookIndex';
import { MAIN_BOOK_VERSION, TRAP_BOOK_VERSION, TRAP_LINES_ADDED } from '../books/defaultBooks';
import type { SacrificeResult } from '../types';
import { idbDelete, idbGet, idbGetAll, idbKeys, idbPut } from './db';

// ---- session (auto-saved current state) ------------------------------------------------

export interface SessionState {
  tree: GameTree;
  currentId: string;
  orientation: 'w' | 'b';
  gameId: string;
  hintsUsed: number;
  savedGameId?: string;
}

/** "current" = main board, "coanalysis" = the separate co-analysis board. */
export type SessionKey = 'current' | 'coanalysis';
export const loadSession = (key: SessionKey = 'current') => idbGet<SessionState>('session', key);
export const saveSession = (s: SessionState, key: SessionKey = 'current') => idbPut('session', s, key);

// ---- saved games ----------------------------------------------------------------------

export interface SavedGame {
  id: string;
  name: string;
  tree: GameTree;
  hintsUsed: number;
  updatedAt: number;
}

export const listGames = async () => (await idbGetAll<SavedGame>('games')).sort((a, b) => b.updatedAt - a.updatedAt);
export const saveGame = (g: SavedGame) => idbPut('games', g);
export const deleteGame = (id: string) => idbDelete('games', id);

// ---- books ----------------------------------------------------------------------------

export async function loadBooks(): Promise<Book[]> {
  const seeded = await idbGet<boolean>('meta', 'booksSeeded');
  if (!seeded) {
    for (const b of defaultBooks()) await idbPut('books', b);
    await idbPut('meta', true, 'booksSeeded');
    await idbPut('meta', MAIN_BOOK_VERSION, 'mainBookVersion');
    await idbPut('meta', TRAP_BOOK_VERSION, 'trapBookVersion');
  } else if (((await idbGet<number>('meta', 'mainBookVersion')) ?? 1) < MAIN_BOOK_VERSION) {
    // The default repertoire changed: swap the default lines, keep the user's own lines and weights.
    const fresh = defaultBooks().find((b) => b.id === 'main')!;
    const old = await idbGet<Book>('books', 'main');
    const own = old?.lines.filter((l) => l.source === 'user') ?? [];
    await idbPut('books', { ...fresh, weights: old?.weights ?? {}, lines: [...fresh.lines, ...own] });
    await idbPut('meta', MAIN_BOOK_VERSION, 'mainBookVersion');
  }
  const trapVersion = (await idbGet<number>('meta', 'trapBookVersion')) ?? 1;
  if (seeded && trapVersion < TRAP_BOOK_VERSION) {
    // New default trap lines: add only those, change nothing else.
    const old = await idbGet<Book>('books', 'trap');
    if (old) {
      const names = Object.entries(TRAP_LINES_ADDED).flatMap(([v, n]) => (Number(v) > trapVersion ? n : []));
      const fresh = defaultBooks().find((b) => b.id === 'trap')!;
      const added = fresh.lines.filter((l) => names.includes(l.name) && !old.lines.some((o) => o.name === l.name));
      if (added.length) await idbPut('books', { ...old, lines: [...old.lines, ...added] });
    }
    await idbPut('meta', TRAP_BOOK_VERSION, 'trapBookVersion');
  }
  const books = await idbGetAll<Book>('books');
  const order = ['main', 'gambit', 'trap'];
  return books.sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99) || a.name.localeCompare(b.name));
}

export const saveBook = (b: Book) => idbPut('books', b);
export const deleteBook = (id: string) => idbDelete('books', id);

// ---- sacrifice analysis cache ---------------------------------------------------------

const MAX_CACHE = 3000;

export async function getCachedSacrifice(key: string): Promise<SacrificeResult | undefined> {
  const v = await idbGet<{ r: SacrificeResult; t: number }>('sacCache', key);
  return v?.r;
}

export async function putCachedSacrifice(key: string, r: SacrificeResult) {
  await idbPut('sacCache', { r, t: Date.now() }, key);
  if (Math.random() < 0.02) {
    const keys = await idbKeys('sacCache');
    if (keys.length > MAX_CACHE) {
      const all = await idbGetAll<{ t: number }>('sacCache');
      const withKeys = keys.map((k, i) => ({ k, t: all[i]?.t ?? 0 })).sort((a, b) => a.t - b.t);
      for (const { k } of withKeys.slice(0, keys.length - MAX_CACHE)) await idbDelete('sacCache', k);
    }
  }
}
