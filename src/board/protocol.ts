/**
 * Chessnut boards (Air, Air+, Go, Pro) over Bluetooth LE, as documented by the maker:
 * https://github.com/chessnutech/Chessnut_eBoards
 * The app only listens: it reads the pieces and the battery level, LEDs are never used.
 */
export const BLE = {
  namePrefix: 'Chessnut',
  fenService: '1b7e8261-2877-41c3-b46e-cf057c562023',
  fenNotify: '1b7e8262-2877-41c3-b46e-cf057c562023',
  opService: '1b7e8271-2877-41c3-b46e-cf057c562023',
  opWrite: '1b7e8272-2877-41c3-b46e-cf057c562023',
  opNotify: '1b7e8273-2877-41c3-b46e-cf057c562023',
};

export const CMD_REALTIME = [0x21, 0x01, 0x00];
export const CMD_BATTERY = [0x29, 0x01, 0x00];

const PIECES = ['', 'q', 'k', 'b', 'p', 'n', 'R', 'P', 'r', 'B', 'N', 'Q', 'K'];

/** 64 squares, a8 first, h1 last; '' = empty. */
export type Squares = string[];

/** Board report → squares. Returns null for anything that is not a complete, valid report. */
export function decodeBoard(data: Uint8Array): Squares | null {
  if (data.length < 34) return null;
  const out: Squares = [];
  for (let row = 0; row < 8; row++) {
    // Within a rank the board counts from the h-file to the a-file, two squares per byte.
    for (let col = 7; col >= 0; col--) {
      const byte = data[2 + ((row * 8 + col) >> 1)];
      const piece = PIECES[col % 2 === 0 ? byte & 0x0f : byte >> 4];
      if (piece === undefined) return null;
      out.push(piece);
    }
  }
  return out;
}

/** Inverse of `decodeBoard` (simulated board and tests). */
export function encodeBoard(squares: Squares): Uint8Array {
  const data = new Uint8Array(36);
  data[0] = 0x01;
  data[1] = 0x24;
  squares.forEach((p, i) => {
    const n = (i >> 3) * 8 + (7 - (i & 7));
    data[2 + (n >> 1)] |= PIECES.indexOf(p) << (n % 2 === 0 ? 0 : 4);
  });
  return data;
}

export function decodeBattery(data: Uint8Array): { percent: number; charging: boolean } | null {
  if (data.length < 3 || data[0] !== 0x2a) return null;
  return { percent: Math.min(100, data[2] & 0x7f), charging: (data[2] & 0x80) !== 0 };
}

/** Squares → first field of a FEN. */
export function toPlacement(squares: Squares): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (const p of squares.slice(r * 8, r * 8 + 8)) {
      if (!p) empty++;
      else {
        row += (empty || '') + p;
        empty = 0;
      }
    }
    rows.push(row + (empty || ''));
  }
  return rows.join('/');
}

export function fromPlacement(placement: string): Squares {
  return placement.split('/').flatMap((row) => [...row].flatMap((ch) => (/\d/.test(ch) ? Array<string>(Number(ch)).fill('') : [ch])));
}

export const fromHex = (hex: string) => new Uint8Array((hex.match(/../g) ?? []).map((h) => parseInt(h, 16)));
