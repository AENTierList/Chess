import { START_FEN, checkFen } from './position';
import { addMove, createTree, type GameTree, type GameNode } from './gameTree';

/**
 * PGN support with full recursive variations (RAV), comments, NAGs and multi-game files.
 * chess.js' own PGN loader drops variations, which the opening books need.
 */

export interface PgnParseError {
  message: string;
  token: string;
  /** SAN path leading to the failing move, for diagnostics */
  context: string;
}

export interface ParsedGame {
  tree: GameTree;
  errors: PgnParseError[];
}

const TOKEN_RE = /\{[^}]*\}|;[^\n]*|\(|\)|\$\d+|1-0|0-1|1\/2-1\/2|\*|[^\s(){};]+/g;

export function splitGames(text: string): string[] {
  const src = text.replace(/\r\n?/g, '\n').trim();
  if (!src) return [];
  const games: string[] = [];
  let current: string[] = [];
  let inMoves = false;
  for (const line of src.split('\n')) {
    const isHeader = /^\s*\[\w+\s+".*"\]\s*$/.test(line);
    if (isHeader && inMoves) {
      games.push(current.join('\n'));
      current = [];
      inMoves = false;
    }
    if (!isHeader && line.trim()) inMoves = true;
    current.push(line);
  }
  if (current.join('').trim()) games.push(current.join('\n'));
  return games;
}

export function parseHeaders(text: string): { headers: Record<string, string>; movetext: string } {
  const headers: Record<string, string> = {};
  const movetext: string[] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*\[(\w+)\s+"(.*)"\]\s*$/);
    if (m) headers[m[1]] = m[2].replace(/\\"/g, '"');
    else movetext.push(line);
  }
  return { headers, movetext: movetext.join('\n') };
}

function cleanSan(tok: string): string {
  return tok
    .replace(/^\d+\.+/, '') // "1.e4" -> "e4"
    .replace(/[!?]+/g, '')
    .replace(/e\.p\.$/, '')
    .replace(/^0-0-0/, 'O-O-O')
    .replace(/^0-0/, 'O-O');
}

/** Parses one game (headers + movetext) into a tree. Illegal moves skip the rest of their variation. */
export function parseGame(text: string): ParsedGame {
  const { headers, movetext } = parseHeaders(text);
  let startFen = START_FEN;
  if (headers.FEN) {
    const r = checkFen(headers.FEN);
    if (!r.ok) return { tree: createTree(START_FEN, headers), errors: [{ message: `Ungültige FEN im Header: ${r.error}`, token: headers.FEN, context: '' }] };
    startFen = r.fen;
  }
  let tree = createTree(startFen, headers);
  const errors: PgnParseError[] = [];
  const tokens = movetext.match(TOKEN_RE) ?? [];

  // `cur` is the node after the last parsed move. A "(" starts an alternative to that move,
  // i.e. continues from its parent. `skipDepth` > 0 means we are skipping after an error.
  let cur = tree.rootId;
  const stack: { cur: string; skip: boolean }[] = [];
  let skipping = false;

  for (const raw of tokens) {
    if (raw.startsWith('{')) {
      if (!skipping && cur !== tree.rootId) {
        const node = tree.nodes[cur];
        const comment = raw.slice(1, -1).trim();
        tree = { ...tree, nodes: { ...tree.nodes, [cur]: { ...node, comment: node.comment ? `${node.comment} ${comment}` : comment } } };
      }
      continue;
    }
    if (raw.startsWith(';') || raw.startsWith('$')) continue;
    if (raw === '(') {
      stack.push({ cur, skip: skipping });
      const parent = tree.nodes[cur]?.parent;
      if (parent == null) {
        skipping = true; // variation before any move: invalid, ignore its content
      } else cur = parent;
      continue;
    }
    if (raw === ')') {
      const s = stack.pop();
      if (s) {
        cur = s.cur;
        skipping = s.skip;
      }
      continue;
    }
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(raw)) continue;
    if (/^\d+\.*$/.test(raw) || raw === '...') continue;
    if (skipping) continue;
    const san = cleanSan(raw);
    if (!san) continue;
    const r = addMove(tree, cur, san);
    if (!r) {
      errors.push({ message: `Illegaler oder unbekannter Zug "${raw}"`, token: raw, context: sanPath(tree, cur) });
      skipping = true;
      continue;
    }
    tree = r.tree;
    cur = r.nodeId;
  }
  return { tree, errors };
}

function sanPath(tree: GameTree, nodeId: string): string {
  const out: string[] = [];
  let n: GameNode | undefined = tree.nodes[nodeId];
  while (n && n.parent !== null) {
    out.push(n.san);
    n = tree.nodes[n.parent];
  }
  return out.reverse().join(' ');
}

export function parsePgn(text: string): ParsedGame[] {
  return splitGames(text).map(parseGame);
}

// ---------------------------------------------------------------------------------------
// Export

function escapeComment(c: string) {
  return c.replace(/[{}]/g, '');
}

function moveText(tree: GameTree): string {
  const root = tree.nodes[tree.rootId];
  const out: string[] = [];

  const num = (node: GameNode, forceBlack: boolean) => {
    const parentPly = node.ply - 1;
    const moveNo = Math.floor(parentPly / 2) + 1;
    const whiteToMove = parentPly % 2 === 0;
    if (whiteToMove) return `${moveNo}. `;
    return forceBlack ? `${moveNo}... ` : '';
  };

  // Writes the line starting with `first` (a child of some node), including sibling variations.
  const writeLine = (startParent: GameNode, forceNumber: boolean) => {
    let parent = startParent;
    let force = forceNumber;
    while (parent.children.length) {
      const [main, ...alts] = parent.children.map((id) => tree.nodes[id]);
      out.push(num(main, force) + main.san);
      if (main.comment) out.push(`{${escapeComment(main.comment)}}`);
      force = !!main.comment;
      for (const alt of alts) {
        out.push('(');
        out.push(num(alt, true) + alt.san);
        if (alt.comment) out.push(`{${escapeComment(alt.comment)}}`);
        writeLine(alt, !!alt.comment);
        out.push(')');
        force = true;
      }
      parent = main;
    }
  };
  writeLine(root, true);
  return out.join(' ').replace(/\( /g, '(').replace(/ \)/g, ')');
}

export function toPgn(tree: GameTree): string {
  const headers: Record<string, string> = {
    Event: '?',
    Site: 'Schach Analyse',
    Date: '????.??.??',
    Round: '?',
    White: '?',
    Black: '?',
    Result: '*',
    ...tree.headers,
  };
  const rootFenStr = tree.nodes[tree.rootId].fen;
  if (rootFenStr !== START_FEN) {
    headers.SetUp = '1';
    headers.FEN = rootFenStr;
  } else {
    delete headers.SetUp;
    delete headers.FEN;
  }
  const head = Object.entries(headers)
    .map(([k, v]) => `[${k} "${v.replace(/"/g, '\\"')}"]`)
    .join('\n');
  const body = moveText(tree);
  return `${head}\n\n${body}${body ? ' ' : ''}${headers.Result}\n`;
}
