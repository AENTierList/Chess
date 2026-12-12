import type { Setup } from '../chess/setup';
import { recognize } from './recognize';

export interface Screenshot {
  setup: Setup;
  /** screen indices of squares the recogniser is not sure about */
  uncertain: number[];
  /** false when the image does not show a last move, so the side to move is only assumed */
  turnKnown: boolean;
  /** cropped board as data URL, for comparison */
  preview: string;
}

const MAX_SHORT_SIDE = 1200;

async function decode(file: Blob): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, MAX_SHORT_SIDE / Math.min(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const isStart = (cells: (string | null)[], bottom: 'w' | 'b') => {
  const want = START.replace(/8/g, '........').replace(/\//g, '').split('');
  const order = bottom === 'w' ? cells : [...cells].reverse();
  return order.every((p, i) => (p ? (p[0] === 'w' ? p[1] : p[1].toLowerCase()) : '.') === want[i]);
};

/** Reads the position from an image file – entirely in the browser, nothing is uploaded. */
export async function readScreenshot(file: Blob): Promise<Screenshot> {
  let canvas: HTMLCanvasElement;
  try {
    canvas = await decode(file);
  } catch {
    throw new Error('Das Bild konnte nicht geöffnet werden.');
  }
  const r = recognize(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height));
  if (!r || !r.cells.some((c) => c.piece)) throw new Error('Auf dem Bild wurde kein Schachbrett erkannt. Das ganze Brett muss sichtbar sein.');

  const crop = document.createElement('canvas');
  crop.width = crop.height = 240;
  crop.getContext('2d')!.drawImage(canvas, r.rect.x, r.rect.y, r.rect.size, r.rect.size, 0, 0, 240, 240);

  const cells = r.cells.map((c) => c.piece);
  return {
    setup: {
      cells,
      bottom: r.bottomGuess,
      turn: r.lastMover === 'w' ? 'b' : 'w',
      castling: 'KQkq',
      lastMove: r.lastMover ? r.highlighted : undefined,
    },
    uncertain: r.cells.flatMap((c, i) => (c.uncertain ? [i] : [])),
    turnKnown: !!r.lastMover || isStart(cells, r.bottomGuess),
    preview: crop.toDataURL('image/jpeg', 0.85),
  };
}
