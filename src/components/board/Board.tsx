import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Chess, type Square } from 'chess.js';
import { PIECE_IMG, PIECE_NAME } from './pieces';
import { FILES, squareToXY, xyToSquare } from '../../chess/position';
import type { Color } from '../../types';

interface BoardProps {
  fen: string;
  orientation: Color;
  lastMove?: string;
  showCoordinates: boolean;
  onMove: (from: string, to: string, promotion?: string) => boolean;
  overlay?: ReactNode;
}

interface DragState {
  from: Square;
  pointerId: number;
  startX: number;
  startY: number;
  dragging: boolean;
  wasSelected: boolean;
}

/**
 * Interactive board. Moves can be made by drag-and-drop or by tapping the piece and then
 * the target square. Uses Pointer Events, so mouse, pen and touch behave identically.
 */
export function Board({ fen, orientation, lastMove, showCoordinates, onMove, overlay }: BoardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const dragImg = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const lastPointer = useRef({ x: 0, y: 0 });
  const [selected, setSelected] = useState<Square | null>(null);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const board = useMemo(() => chess.board(), [chess]);
  const turn = chess.turn();

  // Reset selection when the position changes from outside.
  const [prevFen, setPrevFen] = useState(fen);
  if (prevFen !== fen) {
    setPrevFen(fen);
    setSelected(null);
    setPromotion(null);
  }

  const legalTargets = useMemo(() => {
    if (!selected) return new Map<string, boolean>();
    const m = new Map<string, boolean>();
    for (const mv of chess.moves({ square: selected, verbose: true })) m.set(mv.to, !!mv.captured);
    return m;
  }, [chess, selected]);

  const checkSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    return chess.findPiece({ type: 'k', color: turn })[0] ?? null;
  }, [chess, turn]);

  const squareAt = (clientX: number, clientY: number): Square | null => {
    const r = ref.current!.getBoundingClientRect();
    const x = Math.floor(((clientX - r.left) / r.width) * 8);
    const y = Math.floor(((clientY - r.top) / r.height) * 8);
    return xyToSquare(x, y, orientation);
  };

  const tryMove = (from: Square, to: Square) => {
    const piece = chess.get(from);
    const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return false;
    if (piece?.type === 'p' && legal.some((m) => m.promotion)) {
      setPromotion({ from, to });
      return true;
    }
    const ok = onMove(from, to);
    if (ok) setSelected(null);
    return ok;
  };

  const moveDragImage = (clientX: number, clientY: number) => {
    const el = dragImg.current;
    const r = ref.current?.getBoundingClientRect();
    if (!el || !r) return;
    const size = r.width / 8;
    el.style.transform = `translate(${clientX - r.left - size / 2}px, ${clientY - r.top - size / 2}px)`;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (promotion) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const sq = squareAt(e.clientX, e.clientY);
    if (!sq) return;
    if (selected && sq !== selected && legalTargets.has(sq)) {
      tryMove(selected, sq);
      return;
    }
    const p = chess.get(sq);
    if (p && p.color === turn) {
      const wasSelected = selected === sq;
      setSelected(sq);
      drag.current = { from: sq, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, dragging: false, wasSelected };
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        /* capture unsupported – window-level events still end the drag */
      }
      e.preventDefault();
    } else {
      setSelected(null);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.dragging && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 4) {
      d.dragging = true;
      setDragFrom(d.from);
    }
    lastPointer.current = { x: e.clientX, y: e.clientY };
    if (d.dragging) moveDragImage(e.clientX, e.clientY);
  };

  // Position the floating piece before the first paint after a drag starts.
  useLayoutEffect(() => {
    if (dragFrom) moveDragImage(lastPointer.current.x, lastPointer.current.y);
  });

  const endDrag = (e: React.PointerEvent, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    setDragFrom(null);
    if (cancelled) return;
    if (d.dragging) {
      const target = squareAt(e.clientX, e.clientY);
      if (target && target !== d.from) {
        if (!tryMove(d.from, target)) setSelected(null);
      }
    } else if (d.wasSelected) {
      setSelected(null); // second tap on the same piece deselects
    }
  };

  const squares = [];
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const sq = xyToSquare(x, y, orientation)!;
      const light = (sq.charCodeAt(0) - 97 + parseInt(sq[1], 10)) % 2 === 1;
      const cls = ['sq', light ? 'light' : 'dark'];
      if (lastMove && (lastMove.slice(0, 2) === sq || lastMove.slice(2, 4) === sq)) cls.push('last');
      if (selected === sq) cls.push('selected');
      if (checkSquare === sq) cls.push('check');
      const target = legalTargets.get(sq);
      squares.push(
        <div key={sq} className={cls.join(' ')} data-square={sq}>
          {target !== undefined && <span className={target ? 'hint capture' : 'hint'} />}
          {showCoordinates && x === 0 && <span className="coord rank">{sq[1]}</span>}
          {showCoordinates && y === 7 && <span className="coord file">{sq[0]}</span>}
        </div>,
      );
    }
  }

  const pieces = [];
  for (const row of board)
    for (const p of row) {
      if (!p) continue;
      const { x, y } = squareToXY(p.square, orientation);
      const key = `${p.color}${p.type.toUpperCase()}`;
      pieces.push(
        <img
          key={p.square}
          className={'piece' + (dragFrom === p.square ? ' ghost' : '')}
          src={PIECE_IMG[key]}
          alt={`${p.color === 'w' ? 'Weißer' : 'Schwarzer'} ${PIECE_NAME[p.type]} auf ${p.square}`}
          draggable={false}
          style={{ transform: `translate(${x * 100}%, ${y * 100}%)` }}
        />,
      );
    }

  const dragPiece = dragFrom ? chess.get(dragFrom) : null;

  return (
    <div
      ref={ref}
      className="board"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onContextMenu={(e) => e.preventDefault()}
      role="application"
      aria-label="Schachbrett"
    >
      <div className="squares">{squares}</div>
      <div className="pieces">{pieces}</div>
      {overlay}
      {dragPiece && (
        <div ref={dragImg} className="drag-piece">
          <img src={PIECE_IMG[`${dragPiece.color}${dragPiece.type.toUpperCase()}`]} alt="" draggable={false} />
        </div>
      )}
      {promotion && (
        <PromotionPicker
          color={turn}
          file={promotion.to[0]}
          orientation={orientation}
          onPick={(p) => {
            const pr = promotion;
            setPromotion(null);
            if (p && onMove(pr.from, pr.to, p)) setSelected(null);
          }}
        />
      )}
    </div>
  );
}

function PromotionPicker({ color, file, orientation, onPick }: { color: Color; file: string; orientation: Color; onPick: (p: string | null) => void }) {
  const fileIdx = FILES.indexOf(file as (typeof FILES)[number]);
  const x = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const fromTop = (color === 'w') === (orientation === 'w');
  return (
    <div className="promo-backdrop" onPointerDown={(e) => { e.stopPropagation(); onPick(null); }}>
      <div className="promo" style={{ left: `${x * 12.5}%`, [fromTop ? 'top' : 'bottom']: 0 }} onPointerDown={(e) => e.stopPropagation()}>
        {['q', 'n', 'r', 'b'].map((p) => (
          <button key={p} className="promo-btn" onClick={() => onPick(p)} aria-label={PIECE_NAME[p]}>
            <img src={PIECE_IMG[`${color}${p.toUpperCase()}`]} alt="" draggable={false} />
          </button>
        ))}
      </div>
    </div>
  );
}
