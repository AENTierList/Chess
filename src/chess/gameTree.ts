import { Chess } from 'chess.js';
import { START_FEN, moveToUci, parseUci } from './position';

/**
 * Game tree with variations. Nodes are stored flat by id; the root node represents the
 * start position (no move). The first child of a node is its main continuation.
 */
export interface GameNode {
  id: string;
  parent: string | null;
  children: string[];
  san: string;
  uci: string;
  fen: string;
  ply: number;
  comment?: string;
}

export interface GameTree {
  rootId: string;
  nodes: Record<string, GameNode>;
  headers: Record<string, string>;
}

let counter = 0;
const newId = () => `n${Date.now().toString(36)}${(counter++).toString(36)}`;

export function createTree(fen: string = START_FEN, headers: Record<string, string> = {}): GameTree {
  const id = 'root';
  const ply = plyFromFen(fen);
  return { rootId: id, nodes: { [id]: { id, parent: null, children: [], san: '', uci: '', fen, ply } }, headers };
}

function plyFromFen(fen: string): number {
  const p = fen.split(' ');
  const full = parseInt(p[5] ?? '1', 10) || 1;
  return (full - 1) * 2 + (p[1] === 'b' ? 1 : 0);
}

export type MoveInput = string | { from: string; to: string; promotion?: string };

/**
 * Adds a move after `parentId`. If the same move already exists as a child it is reused
 * (no duplicate variations). Returns null for illegal moves. Mutates a shallow copy.
 */
export function addMove(tree: GameTree, parentId: string, move: MoveInput): { tree: GameTree; nodeId: string } | null {
  const copy = { ...tree, nodes: { ...tree.nodes } };
  const nodeId = addMoveInPlace(copy, parentId, move);
  if (nodeId === null) return null;
  return { tree: tree.nodes[nodeId] ? tree : copy, nodeId };
}

/**
 * Like addMove, but writes into `tree.nodes`. Only for trees under construction: copying the
 * nodes for every move makes parsing a large repertoire quadratic.
 */
export function addMoveInPlace(tree: GameTree, parentId: string, move: MoveInput): string | null {
  const parent = tree.nodes[parentId];
  if (!parent) return null;
  const c = new Chess(parent.fen);
  let m;
  try {
    m = typeof move === 'string' ? (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) ? c.move(parseUci(move)) : c.move(move, { strict: false })) : c.move(move);
  } catch {
    return null;
  }
  const uci = moveToUci(m);
  const existing = parent.children.find((id) => tree.nodes[id].uci === uci);
  if (existing) return existing;
  const id = newId();
  const node: GameNode = { id, parent: parentId, children: [], san: m.san, uci, fen: c.fen(), ply: parent.ply + 1 };
  tree.nodes[id] = node;
  tree.nodes[parentId] = { ...parent, children: [...parent.children, id] };
  return id;
}

/** Path from root (exclusive) to node (inclusive). */
export function pathTo(tree: GameTree, nodeId: string): GameNode[] {
  const out: GameNode[] = [];
  let n: GameNode | undefined = tree.nodes[nodeId];
  while (n && n.parent !== null) {
    out.push(n);
    n = tree.nodes[n.parent];
  }
  return out.reverse();
}

/** Main continuation from a node (exclusive). */
export function mainLineFrom(tree: GameTree, nodeId: string): GameNode[] {
  const out: GameNode[] = [];
  let n = tree.nodes[nodeId];
  while (n && n.children.length) {
    n = tree.nodes[n.children[0]];
    out.push(n);
  }
  return out;
}

export function deleteNode(tree: GameTree, nodeId: string): GameTree {
  const node = tree.nodes[nodeId];
  if (!node || node.parent === null) return tree;
  const nodes = { ...tree.nodes };
  const stack = [nodeId];
  while (stack.length) {
    const id = stack.pop()!;
    stack.push(...nodes[id].children);
    delete nodes[id];
  }
  const parent = nodes[node.parent!];
  nodes[node.parent!] = { ...parent, children: parent.children.filter((c) => c !== nodeId) };
  return { ...tree, nodes };
}

/** Moves a variation one step up (index 0 = main line). */
export function promoteNode(tree: GameTree, nodeId: string): GameTree {
  const node = tree.nodes[nodeId];
  if (!node || node.parent === null) return tree;
  const parent = tree.nodes[node.parent];
  const idx = parent.children.indexOf(nodeId);
  if (idx <= 0) return tree;
  const children = [...parent.children];
  [children[idx - 1], children[idx]] = [children[idx], children[idx - 1]];
  return { ...tree, nodes: { ...tree.nodes, [parent.id]: { ...parent, children } } };
}

export function setComment(tree: GameTree, nodeId: string, comment: string): GameTree {
  const node = tree.nodes[nodeId];
  if (!node) return tree;
  return { ...tree, nodes: { ...tree.nodes, [nodeId]: { ...node, comment: comment || undefined } } };
}

export function rootFen(tree: GameTree): string {
  return tree.nodes[tree.rootId].fen;
}
