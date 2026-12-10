import { useEffect, useRef, type ReactNode } from 'react';
import type { GameNode, GameTree } from '../chess/gameTree';

/** Move list with nested variations; click a move to jump to it. */
export function MoveList({ tree, currentId, onSelect, onDelete, onPromote }: {
  tree: GameTree;
  currentId: string;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
  onPromote: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current?.querySelector('.mv.current');
    el?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  const root = tree.nodes[tree.rootId];
  if (!root.children.length) return <div className="movelist empty muted small">Noch keine Züge. Ziehe eine Figur auf dem Brett.</div>;

  const current = tree.nodes[currentId];
  const isVariation = current && current.parent !== null && tree.nodes[current.parent].children[0] !== currentId;

  const label = (n: GameNode, forceNumber: boolean) => {
    const parentPly = n.ply - 1;
    const no = Math.floor(parentPly / 2) + 1;
    const white = parentPly % 2 === 0;
    return white ? `${no}. ${n.san}` : forceNumber ? `${no}… ${n.san}` : n.san;
  };

  const renderLine = (parent: GameNode, depth: number, forceFirst: boolean): ReactNode[] => {
    const out: ReactNode[] = [];
    let p = parent;
    let force = forceFirst;
    while (p.children.length) {
      const [mainId, ...alts] = p.children;
      const main = tree.nodes[mainId];
      out.push(
        <button key={main.id} className={'mv' + (main.id === currentId ? ' current' : '')} onClick={() => onSelect(main.id)} title={main.comment}>
          {label(main, force)}
        </button>,
      );
      if (main.comment) out.push(<span key={main.id + 'c'} className="comment">{main.comment}</span>);
      force = !!main.comment;
      if (alts.length) {
        for (const altId of alts) {
          const alt = tree.nodes[altId];
          out.push(
            <span key={altId + 'v'} className={'variation depth-' + Math.min(depth, 3)}>
              <button className={'mv' + (alt.id === currentId ? ' current' : '')} onClick={() => onSelect(alt.id)}>
                {label(alt, true)}
              </button>
              {alt.comment && <span className="comment">{alt.comment}</span>}
              {renderLine(alt, depth + 1, !!alt.comment)}
            </span>,
          );
        }
        force = true;
      }
      p = main;
    }
    return out;
  };

  return (
    <div className="movelist-wrap">
      <div className="movelist" ref={box}>
        {renderLine(root, 0, true)}
      </div>
      {isVariation && (
        <div className="variation-actions">
          <button className="btn small" onClick={() => onPromote(currentId)}>Variante hochstufen</button>
          <button className="btn small danger" onClick={() => onDelete(currentId)}>Variante löschen</button>
        </div>
      )}
    </div>
  );
}
