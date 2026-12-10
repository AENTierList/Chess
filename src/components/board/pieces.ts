// Piece set supplied by the project owner (PNG, transparent background).
// File names: first letter W/B = colour, second letter = piece (K, Q, R, B, N, P).
import WK from '../../assets/pieces/WK.png';
import WQ from '../../assets/pieces/WQ.png';
import WR from '../../assets/pieces/WR.png';
import WB from '../../assets/pieces/WB.png';
import WN from '../../assets/pieces/WN.png';
import WP from '../../assets/pieces/WP.png';
import BK from '../../assets/pieces/BK.png';
import BQ from '../../assets/pieces/BQ.png';
import BR from '../../assets/pieces/BR.png';
import BB from '../../assets/pieces/BB.png';
import BN from '../../assets/pieces/BN.png';
import BP from '../../assets/pieces/BP.png';

/** Keyed by colour (w/b) + upper-case piece letter, e.g. "wK", "bP". */
export const PIECE_IMG: Record<string, string> = { wK: WK, wQ: WQ, wR: WR, wB: WB, wN: WN, wP: WP, bK: BK, bQ: BQ, bR: BR, bB: BB, bN: BN, bP: BP };

export const PIECE_NAME: Record<string, string> = { k: 'König', q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer', p: 'Bauer' };
