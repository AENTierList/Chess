import type { Captured } from '../../chess/captured';
import type { Color } from '../../types';
import { PIECE_IMG, PIECE_NAME } from './pieces';

/** Pieces `side` has captured, grouped by kind, plus "+X" if `side` is ahead in material. */
export function CapturedRow({ captured, side }: { captured: Captured; side: Color }) {
  const taken = captured.taken[side];
  const lead = side === 'w' ? captured.diff : -captured.diff;
  const victim = side === 'w' ? 'b' : 'w';
  const groups = ['p', 'n', 'b', 'r', 'q'].map((t) => taken.filter((x) => x === t)).filter((g) => g.length);
  const label = taken.length ? `${side === 'w' ? 'Weiß' : 'Schwarz'} hat geschlagen: ${taken.map((t) => PIECE_NAME[t]).join(', ')}` : undefined;
  return (
    <div className="captured" aria-label={label}>
      {groups.map((g) => (
        <span className="grp" key={g[0]}>
          {g.map((t, i) => (
            <img key={i} className={victim} src={PIECE_IMG[`${victim}${t.toUpperCase()}`]} alt="" draggable={false} />
          ))}
        </span>
      ))}
      {lead > 0 && <span className="adv">+{lead}</span>}
    </div>
  );
}
