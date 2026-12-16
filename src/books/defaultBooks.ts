import hammer from './pgn/hammer-repertoire.pgn?raw';
import hyperDragon from './pgn/hyperaccelerated-dragon.pgn?raw';
import nimzo from './pgn/nimzo-indian.pgn?raw';
import semiSlav from './pgn/semi-slav.pgn?raw';

// The user's predefined opening repertoire, taken over verbatim
// (except 1. Nf3 in the Hammer Repertoire, removed at the user's request).
// Do not edit moves here or in pgn/*.pgn: these strings are the source of truth and are
// seeded into IndexedDB on first start. Users can add/remove lines in the app afterwards.

/**
 * Raise this when the default lines of the Main Book change: existing installations then get
 * the new default lines once (see loadBooks). Lines added by the user are kept.
 */
export const MAIN_BOOK_VERSION = 3;
/**
 * Lines added to the default trap book later, by version. Stored books get exactly these
 * (lines the user deleted earlier stay deleted). Raise the version when adding more.
 */
export const TRAP_LINES_ADDED: Record<number, string[]> = { 2: ['Lolli Gambit'] };
export const TRAP_BOOK_VERSION = 2;

export interface DefaultLine {
  name: string;
  /** side the repertoire is played for */
  color: 'w' | 'b';
  pgn: string;
}

export interface DefaultBook {
  id: string;
  name: string;
  lines: DefaultLine[];
}

export const DEFAULT_BOOKS: DefaultBook[] = [
  {
    id: 'main',
    name: 'Main Book',
    lines: [
      { name: 'Hammer Repertoire', color: 'w', pgn: hammer },
      { name: 'Hyperaccelerated Dragon', color: 'b', pgn: hyperDragon },
      { name: 'Nimzo-Indian', color: 'b', pgn: nimzo },
      { name: 'Semi-Slav', color: 'b', pgn: semiSlav },
    ],
  },
  {
    id: 'gambit',
    name: 'Gambit Book',
    lines: [
      {
        name: 'Alien Gambit',
        color: 'w',
        pgn: String.raw`1. e4 c6 2. d4 d5 3. Nd2 dxe4 4. Nxe4 Nf6 5. Ng5 h6 6. Nxf7 Kxf7 7. Nf3 Bg4  (7... Nbd7  8. Bd3 e6 9. O-O Bd6 10. Re1 Re8 11. Ne5+ Bxe5  (11... Kg8  12. Qf3 Nf8 13. Bxh6 gxh6 14. Qg3+ Kh8  (14... Ng4  15. Re4 Qg5  (15... h5  16. Rxg4+ hxg4 17. Qxg4+ Kh8 18. Nf7#) 16. Rxg4) 15. Nf7#) 12. dxe5 Nd5 13. Qh5+ Kg8 14. Bxh6 gxh6  (14... Nf8  15. Bxg7 Kxg7 16. Re4 Ng6 17. Rg4 Ne7 18. Rxg6+ Nxg6 19. Qxg6+ Kh8  (19... Kf8  20. Qh6+ Ke7  (20... Kf7  21. Bg6+ Kg8  (21... Ke7  22. Qg7#) 22. Qh7+ Kf8 23. Qf7#) 21. Qg7#) 20. Qh7#) 15. Qg6+ Kh8  (15... Kf8  16. Qxh6+ Kf7 17. Bg6+ Kg8  (17... Ke7  18. Qg7#) 18. Qh7+ Kf8 19. Qf7#) 16. Qh7#)  (7... Bf5  8. Ne5+ Kg8 9. Bc4+ e6 10. g4 b5 11. Bb3 Be4 12. Bxe6+ Kh7 13. g5 Bxh1  (13... Nd5  14. Qf3 Bxf3  (14... Bxc2  15. Bf5+ Bxf5 16. Qxf5+ Kg8 17. Qf7+ Kh7 18. g6#) 15. g6#)  (13... hxg5  14. Nf7 Qe7 15. Nxg5+ Kg6 16. Rg1 Nbd7 17. Nxe4+ Kh7 18. Nxf6+ Nxf6 19. Qd3+ Ne4  (19... g6  20. Qxg6#) 20. Qxe4+ g6 21. Qxg6#) 14. g6#)  (7... c5  8. d5  (8. Ne5+  Kg8 9. Bc4+ e6 10. O-O Nc6 11. Ng6 cxd4 12. Re1 Bb4 13. Rxe6 Bxe6  (13... Kh7  14. Qd3 Bxe6  (14... Kg8  15. Re8+ Kh7 16. Nf8#) 15. Bxe6 Ne5 16. Nf8#) 14. Bxe6+ Kh7 15. Qd3 Re8 16. Nf8+ Kh8 17. Qh7+ Nxh7 18. Ng6#) Qxd5 9. Bc4 Qxc4 10. Ne5+) 8. Ne5+ Kg8  (8... Ke8  9. Bc4  (9. Nxg4  Nxg4 10. Qxg4 Nd7 11. Qg6#) Bxd1  (9... Bh5  10. Qxh5+ Nxh5 11. Bf7#) 10. Bf7#) 9. Bc4+ Kh7 10. Qd3+ g6  (10... Bf5  11. Qxf5+ g6 12. Qxg6#)  (10... Ne4  11. Qxe4+ g6  (11... Bf5  12. Qxf5+ g6 13. Qxg6#) 12. Qxg6#) 11. Qxg6#`,
      },
      {
        name: 'Byrne Variation',
        color: 'w',
        pgn: String.raw`1. e4 d6 2. d4 Nf6 3. Nc3 g6 4. Bg5 Bg7 5. e5 dxe5  (5... Nfd7  6. exd6 cxd6 7. Qd2 O-O 8. O-O-O Nc6 9. Nf3) 6. dxe5 Qxd1+  (6... Nfd7  7. e6 fxe6 8. Qe2 Nf6 9. Rd1 Bd7  (9... Nd5  ) 10. Nf3 Nc6 11. g3) 7. Rxd1 Ng4  (7... Nfd7  8. Nd5 Nxe5  (8... Bxe5  9. Nf3 Bd6 10. Bxe7 Bxe7 11. Nxc7+ Kd8  (11... Kf8  12. Nxa8) 12. Nxa8) 9. Nxc7+ Kf8 10. Nxa8) 8. h3 Nxe5 9. Nd5 Na6  (9... Kd8  10. Nb6+ Bd7  (10... Ned7  11. Nxa8)  (10... Ke8  11. Nxa8)  (10... Nbd7  11. Nxa8) 11. Nxa8) 10. Bxa6 bxa6 11. Nxc7+ Kf8 12. Nxa8`,
      },
      {
        name: 'Bielefelder Gambit',
        color: 'b',
        pgn: String.raw`1. e4 e5 2. d4 Nc6 3. dxe5 Bc5`,
      },
      {
        name: 'Blackmar-Diemer Gambit',
        color: 'w',
        pgn: String.raw`1. e4 d5 2. d4 dxe4  (2... e6 {Übergang zu Wing Gambit, da Transposition}  )  (2... c6 {Übergang zu Alien/Martian Gambit, da Transposition}  )  (2... Nf6  ) 3. Nc3 Nf6  (3... Bf5  4. f3)  (3... f5  4. f3) 4. f3  (4. Bg5  Bf5 5. f3) exf3  (4... e3  5. Bxe3)  (4... Nc6  5. d5  (5. Be3  ) Ne5 6. fxe4 e6 7. Nf3 Nxf3+ 8. Qxf3 exd5 9. exd5 Bc5 10. Bg5 O-O 11. O-O-O)  (4... Bf5  5. Bg5)  (4... c5  5. d5) 5. Nxf3 Bf5  (5... Bg4  6. h3  (6. Bc4  e6 7. Be3 Nc6 8. Qe2) Bh5 7. g4 Bg6 8. Ne5 Nbd7  (8... e6  9. Bg2 c6 10. h4) 9. Qe2 e6 10. h4 Nxe5 11. dxe5 Nd5 12. h5 Nxc3 13. bxc3) 6. Bd3 Bxd3 7. Qxd3 c6 8. Bf4 e6 9. O-O-O`,
      },
      {
        name: 'Calabrese Countergambit',
        color: 'b',
        pgn: String.raw`1. e4 e5 2. Bc4 f5 3. exf5  (3. Bxg8  Rxg8 4. Qh5+ g6 5. Qxh7 Rg7 6. Qh8 fxe4)  (3. d3  Nf6 4. f4 fxe4 5. dxe4 c6) d5 4. Qh5+ Ke7`,
      },
      {
        name: 'Danish Gambit',
        color: 'w',
        pgn: String.raw`1. e4 e5 2. d4 exd4 3. c3 dxc3  (3... d5  4. exd5 Qxd5 5. cxd4 Nc6 6. Nf3 Bg4  (6... Nf6  7. Nc3 Qa5 8. d5) 7. Be2 O-O-O 8. Nc3 Bb4 9. O-O Bxc3 10. bxc3 Nf6)  (3... d3  )  (3... Qe7  4. cxd4 Qxe4+ 5. Be3 Bb4+ 6. Nc3 Nf6 7. Nf3 Nd5 8. Qd2 Nxe3 9. fxe3 Qg6 10. Bd3) 4. Bc4  (4. Nxc3  Nc6  (4... Bc5  5. Bc4 d6 6. Nf3  (6. Qb3  Qe7 7. Nd5 Qxe4+ 8. Be3 Qxg2  (8... Bxe3  9. fxe3 Kd8)) Nf6 7. e5)  (4... Bb4  5. Bc4 Nf6 6. e5  (6. Bxf7+  ) d5 7. exf6 dxc4 8. Qxd8+ Kxd8 9. fxg7 Rg8 10. Bg5+ Ke8 11. O-O-O)  (4... d6  5. Bc4 Nf6 6. Qb3 Qe7 7. Bg5 c6) 5. Bc4 Nf6 6. Nf3 Bc5  (6... Bb4  7. e5 d5 8. exf6 dxc4 9. Qxd8+ Nxd8 10. fxg7 Rg8 11. Bh6)  (6... d6  7. Ng5 Ne5 8. Bb3 h6 9. f4 hxg5 10. fxe5 dxe5 11. Bxf7+ Ke7 12. Qb3) 7. e5 Ng4 8. Bxf7+ Kxf7 9. Qd5+) cxb2 5. Bxb2 Bb4+  (5... Nc6  6. Nf3 Bb4+ 7. Nc3 Nf6 8. O-O O-O 9. Nd5 Nxd5 10. exd5 Na5 11. Bd3) 6. Kf1  (6. Nd2  Nf6) Nf6 7. e5 d5 8. Bb5+ c6`,
      },
      {
        name: 'Elephant Gambit',
        color: 'b',
        pgn: String.raw`1. e4 e5 2. Nf3 d5 3. exd5  (3. Nxe5  Nf6 4. exd5  (4. d4  Nxe4 5. Bd3 Bd6 6. O-O  (6. Qh5  O-O 7. O-O  (7. f3  Nf6 8. Qh4 c5) c5 8. c3 cxd4 9. cxd4 Nc6 10. f4 Nxd4) O-O 7. Re1  (7. f3  Nc5 8. dxc5 Bxe5)  (7. c4  c5 8. cxd5 Nf6 9. Nc3  (9. Bg5  cxd4 10. Nf3 Be7 11. Nxd4 Qxd5) cxd4) f5 8. f3 Nc6 9. fxe4 fxe4 10. Nxc6 bxc6 11. Bf1 Qh4 12. h3  (12. g3  Bxg3 13. hxg3 Qxg3+ 14. Bg2 Rf2) Qg3) Qxd5 5. d4  (5. Nf3  Nc6 6. Be2 Bg4 7. Nc3 Qh5 8. O-O  (8. d4  O-O-O 9. Be3 Qa5 10. Qd2 Bb4 11. O-O-O Be6 12. a3 Bxa3 13. bxa3 Qxa3+ 14. Kb1 Ne4 15. Nxe4 Qa2+ 16. Kc1 Qa1#) O-O-O 9. h3 Bxh3 10. gxh3 Qxh3 11. d4 Bd6 12. Qd3 Nb4 13. Qc4 Ng4) Nc6 6. Nxc6 Qxc6 7. Nc3  (7. c4  Bg4 8. f3 O-O-O 9. fxg4 Bb4+ 10. Nc3 Rhe8+ 11. Kf2 Rxd4 12. Qxd4 Bc5) Bb4 8. Bb5  (8. Bd2  O-O 9. f3  (9. Bd3  Qxg2)  (9. Qf3  Re8+ 10. Be2 Bxc3 11. Qxc6  (11. Bxc3  Rxe2+ 12. Kxe2  (12. Qxe2  Bg4 13. f3  (13. Qd3  Qxg2) Re8) Bg4) Bxd2+ 12. Kxd2 bxc6) Re8+ 10. Kf2 Qb6 11. Be3 Rxe3 12. Kxe3 c5 13. Kf2 cxd4 14. Na4 Qa5 15. b3 Bd7 16. Qxd4  (16. Be2  Nd5 17. Rf1 Re8 18. Kg1 Bxa4 19. bxa4 Nc3) Bxa4 17. bxa4 Bc5) Qxb5)  (3. Nc3  d4 4. Nd5  (4. Ne2  f6 5. Ng3 Be6 6. Bb5+  (6. d3  g6 7. Be2 Nh6 8. O-O Nf7 9. c3 c5 10. cxd4 cxd4 11. Nh4  (11. Nd2  Nd7 12. f4 exf4 13. Rxf4 Bh6 14. Rf1 Be3+ 15. Kh1 h5) Nd7 12. f4 exf4 13. Bxf4 g5) c6 7. Ba4 Na6 8. Bb3 Nc5 9. Bxe6 Nxe6) c6) e4 4. Nd4  (4. Qe2  Nf6 5. d3  (5. Nc3  Be7 6. Nxe4 O-O 7. Nxf6+  (7. d3  Qxd5 8. Be3  (8. Nxf6+  Bxf6 9. Be3 Bxb2) Nxe4 9. dxe4 Qxe4)  (7. Nc3  Re8 8. Qd1 Nxd5 9. Be2 Nf4 10. O-O Nxe2+ 11. Qxe2 Nc6 12. d3 Bd6) Bxf6 8. d3 Re8 9. Be3 Bxb2) Qxd5 6. Nc3  (6. Nbd2  Nc6 7. dxe4  (7. Nxe4  Be6 8. Nxf6+  (8. Neg5  O-O-O 9. Nxe6 Re8 10. Be3 Qxe6 11. g3 Nd5 12. Bg2 Bb4+ 13. c3 Nxc3 14. bxc3 Bxc3+) gxf6 9. Be3 O-O-O 10. O-O-O Qxa2) Qe6 8. Qc4 Qe7 9. Bd3 Be6 10. Qb5 O-O-O 11. O-O a6 12. Qa4 Qb4 13. Qxb4 Nxb4) Bb4 7. Bd2 Bxc3 8. Bxc3 O-O 9. Bxf6  (9. dxe4  Nxe4 10. Rd1 Qc6) exf3 10. gxf3 gxf6) Qxd5 5. Nb3 Qe5 6. d4  (6. f4  exf3+)  (6. Nc3  Nf6 7. Be2  (7. Qe2  Nc6 8. d4 exd3 9. Qxe5+ Nxe5 10. Bxd3 Nxd3+ 11. cxd3 Bf5) Bd6  (7... Nc6  8. O-O Bd6 9. g3 Bh3) 8. O-O Qxh2#) exd3+ `,
      },
      {
        name: 'Englund Gambit',
        color: 'b',
        pgn: String.raw`1. d4 e5 2. dxe5 Nc6 3. Nf3  (3. Bf4  Qe7  (3... f6  ))  (3. f4  d6) Qe7 4. Bf4  (4. Nc3  Nxe5 5. Nd5  (5. Nxe5  Qxe5 6. e4 Bb4) Nxf3+ 6. gxf3 Qd8)  (4. Qd5  f6) Qb4+  (4... d6  )  (4... f6  ) 5. Bd2  (5. Nc3  Qxf4 6. Nd5 Qe4 7. Nxc7+ Kd8 8. Nxa8 Nxe5)  (5. Qd2  Qxb2 6. Qc3 Bb4) Qxb2 6. Bc3  (6. Nc3  Bb4  (6... Nb4  7. Nd4) 7. Rb1 Qa3  (7... Qxc3  8. Bxc3 Bxc3+ 9. Nd2 Bxe5) 8. Rb3  (8. Nd5  Ba5  (8... Bxd2+  9. Qxd2 Qxa2 10. Rd1 Kd8) 9. Rb5 Bxd2+ 10. Qxd2 Kd8) Qa5 9. a3  (9. e3  Nge7 10. Bd3 Ng6) Bxc3 10. Bxc3 Qc5 11. e3 a6 12. Bd3 Nge7) Bb4 7. Qd2  (7. Bxb4  Nxb4) Bxc3 8. Qxc3  (8. Nxc3  Qxa1+) Qc1#`,
      },
      {
        name: 'Martian Gambit',
        color: 'w',
        pgn: String.raw`1. e4 c6 2. d4 d5 3. Nd2 dxe4 4. Nxe4 Bf5 5. Ng5 Bg6  (5... h6  6. Nxf7 {Go over to Alien Gambit, because Transposition})  (5... Nf6  6. N1f3 h6  (6... Bg6  7. Bc4 h6 8. Ne6 fxe6 9. Ne5 {Continue Martian Gambit, because Transposition}) 7. Nxf7 {Go over to Alien Gambit, because Transposition}) 6. N1f3 h6 7. Ne6 fxe6 8. Ne5 Bf7  (8... Bf5  9. Bc4  (9. g4  Be4 10. f3 Bd5 11. Bd3 Nf6 12. Bg6#) b5  (9... Nf6  10. g4 Be4 11. Bxe6 Bxh1  (11... Bd5  12. Qd3 Bxe6 13. Qg6+ Bf7 14. Qxf7#) 12. Bf7#) 10. Bxe6 Bxe6 11. Qh5+ Bf7  (11... g6  12. Qxg6+ Bf7 13. Qxf7#) 12. Qxf7#)  (8... Bh7  9. Bd3 Nf6  (9... Nd7  10. Qh5+ g6 11. Qxg6+ Bxg6 12. Bxg6#) 10. Bxh7 Nxh7 11. Qd3  (11. Qh5+  g6 12. Qxg6#) Nf6 12. Qg6#)  (8... Qd5  9. Nxg6 Qe4+ 10. Be2 Nd7  (10... Qxg6  11. Bh5) 11. O-O Qxg6 12. Bh5) 9. Bd3  (9. Bc4  Nd7  (9... b5  10. Bxe6 Bxe6 11. Qh5+ g6  (11... Bf7  12. Qxf7#) 12. Qxg6+ Bf7 13. Qxf7#)  (9... Nf6  10. Qe2  (10. Qd3  Nbd7 11. Nxf7 Kxf7 12. Qf5 Nb6  (12... Ke8  13. Qg6#) 13. Bxe6+ Ke8 14. Qg6#) Qxd4  (10... Nbd7  11. Nxf7 Kxf7 12. Qxe6+ Kg6  (12... Ke8  13. Qf7#) 13. Bd3+ Kh5 14. Qh3#)  (10... Nd5  11. Qf3 Nf6 12. O-O Qxd4 13. Qb3) 11. Nxf7 Kxf7 12. Qxe6+ Ke8 13. Qc8+ Qd8 14. Bf7+ Kxf7 15. Qxd8) 10. Nxf7 Kxf7 11. Qg4 Qa5+  (11... Ngf6  12. Bxe6+ Ke8 13. Qg6#) 12. Bd2 Qb6 13. Bxe6+ Kf6 14. Qf5#) Qxd4  (9... Nd7  10. Nxf7 Kxf7 11. Qh5+ g6  (11... Kf6  12. Qg6#) 12. Qxg6#) 10. Nxf7 Kxf7 11. Bg6+ 1-0`,
      },
      {
        name: 'Philidor Countergambit',
        color: 'b',
        pgn: String.raw`1. e4 e5 2. Nc3 Nc6 3. d4 f5 4. dxe5  (4. exf5  Bb4 5. Qh5+ Kf8 6. dxe5 Bxc3+ 7. bxc3 Nxe5)  (4. Nf3  fxe4 5. Nxe5 Bb4 6. Qh5+ g6) Bb4 5. Bd2 Nxe5 6. Nf3`,
      },
      {
        name: 'Smith-Morra Gambit',
        color: 'w',
        pgn: String.raw`1. e4 c5 2. d4 cxd4 3. c3 dxc3  (3... d3  4. Bxd3)  (3... Nf6  )  (3... g6  ) 4. Nxc3 Nc6 5. Nf3 d6  (5... e6  6. Bc4 a6) 6. Bc4 e6`,
      },
      {
        name: 'Wing Gambit',
        color: 'w',
        pgn: String.raw`1. e4 e6 2. Nf3 d5 3. e5 c5 4. b4 cxb4  (4... c4  5. c3 a5 6. b5 Nd7 7. d4)  (4... d4  5. bxc5 Bxc5 6. Ba3)  (4... b6  5. c3 cxb4 6. cxb4) 5. a3 Nc6  (5... bxa3  6. d4 Nc6 7. c3 Bd7 8. Bd3 Nge7 9. Nxa3) 6. axb4 Bxb4 7. c3 Be7 8. d4 f6 9. Bd3 fxe5 10. dxe5 Qc7 11. Qe2`,
      },
    ],
  },
  {
    id: 'trap',
    name: 'Trap Book',
    lines: [
      { name: 'Rosen Trap', color: 'b', pgn: String.raw`1. d4 e5 2. dxe5 Bc5 3. Nf3 d6 4. exd6 Ne7 5. dxe7 Bxf2+ 6. Kxf2 Qxd1` },
      { name: 'ICBM Gambit', color: 'w', pgn: String.raw`1. e4 d5 2. Nf3 dxe4 3. Ng5 Nf6 4. d3 exd3 5. Bxd3 h6 6. Nxf7 Kxf7 7. Bg6+ Kxg6 8. Qxd8` },
      { name: 'Portuguese Gambit', color: 'w', pgn: String.raw`1. e4 d5 2. exd5 Nf6 3. d4 Bg4 4. Bb5+ c6 5. dxc6 Bxd1 6. c7+ Qd7 7. c8=R# ` },
      { name: 'Double Muzio Gambit', color: 'w', pgn: String.raw`1. e4 e5 2. f4 exf4 3. Nf3 g5 4. Bc4 g4 5. O-O gxf3 6. Qxf3 Qf6 7. e5 Qxe5 8. Bxf7+ Kxf7 9. d4 Qxd4+ 10. Be3 Qxb2 11. Qxf4+ Ke7 12. Qf7+ Kd8 13. Bg5+ Be7 14. Qf8#` },
      { name: 'SaS Gambit', color: 'w', pgn: String.raw`1. e4 e5 2. Nf3 d6 3. Bc4 Be7 4. d4 exd4 5. Nxd4 Nd7 6. Bxf7+ Kxf7 7. Ne6 Kxe6 8. Qd5+ Kf6 9. Qf5#` },
      { name: 'Tennison Gambit', color: 'w', pgn: String.raw`1. e4 d5 2. Nf3 dxe4 3. Ne5 f6 4. Qh5+ g6 5. Bc4 gxh5 6. Bf7#` },
      { name: "Legal's Mate", color: 'w', pgn: String.raw`1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 Nc6 5. h3 Bh5 6. Nxe5 Bxd1 7. Bxf7+ Ke7 8. Nd5#` },
      { name: 'Blackburne-Kostic Gambit', color: 'b', pgn: String.raw`1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# ` },
      { name: 'Lolli Gambit', color: 'w', pgn: String.raw`1. e4 e5 2. f4 exf4 3. Nf3 g5 4. Bc4 g4 5. Bxf7+ Kxf7 6. Ne5+ Ke6 7. Qxg4+ Kxe5 8. d4+ Kxd4 9. b4 Bxb4+ 10. c3+ Bxc3+ 11. Nxc3 Kxc3 12. Bb2+ Kxb2 13. Qe2+ Kxa1 14. O-O# 1-0` },
      { name: 'Lazard Gambit', color: 'b', pgn: String.raw`1. d4 Nf6 2. Nd2 e5 3. dxe5 Ng4 4. h3 Ne3 5. fxe3 Qh4+ 6. g3 Qxg3#` },
    ],
  },
];
