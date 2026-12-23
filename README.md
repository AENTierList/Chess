# Schach Analyse

Browserbasierte Schachanalyse mit **Stockfish 19 (WebAssembly)**, MultiPV, farbigen Analysepfeilen, eigener Opfererkennung und eigenen Eröffnungsbüchern. Die gesamte Analyse läuft lokal im Browser. Es gibt keinen Spielmodus gegen die Engine, kein Konto und keinen Server, der Nutzerdaten empfängt.

## Funktionen

| Bereich | Stand |
| --- | --- |
| Interaktives Brett (Drag-and-Drop, Tippen/Klicken, Pointer Events für Maus/Touch/Stift) | ✅ |
| Alle Schachregeln inkl. Rochade, en passant, Umwandlung (mit Auswahl), Schach/Matt/Patt (chess.js) | ✅ |
| Letzter Zug, Auswahl, legale Zielfelder, Schachmarkierung | ✅ |
| Zugliste mit Varianten, Navigation (auch ←/→/Pos1/Ende), Variante hochstufen/löschen | ✅ |
| Brett drehen (F), neue Partie, FEN/PGN Import & Export (PGN mit Varianten und Kommentaren) | ✅ |
| Stockfish 19 WASM im Web Worker, UCI, Threads/Hash/MultiPV (1–10, Standard 5), Tiefe/Zeit/unbegrenzt | ✅ |
| Evaluation Bar (Weiß-Perspektive, Matt `M3`/`-M2`, folgt der Brettdrehung) | ✅ |
| MultiPV-Kandidaten mit Bewertung, Hauptvariante, Tags und SVG-Pfeilen | ✅ |
| Handy-Layout: Brett oben, Notation darunter, untere Leiste `Game` · `Rotate Board` · `Takeback` (löscht den letzten Zug) · `Reset`, Menü (☰) für Analyse-Schalter, Einstellungen und Bücher; als Web-App zum Startbildschirm hinzufügbar; über und unter dem Brett die geschlagenen Figuren mit Materialvorteil (+X); im Menü lassen sich „Game“ und „Reset“ tauschen | ✅ |
| `ANALYSIS ON/OFF` im Menü (blendet Pfeile, Bewertung, Eröffnungsname und Infos komplett aus) | ✅ |
| Engine-Watchdog: liefert eine Suche 10 s lang keine Ausgabe (z. B. Mehrkern-WASM auf manchen Handys), wird automatisch auf Einkern bzw. Lite umgeschaltet und das Gerät gemerkt | ✅ |
| Bewertungsblock: Balken, Zahl aus Sicht der unten stehenden Seite, Einschätzung in Worten (ausgeglichen … steht auf Gewinn, Matt in N) | ✅ |
| Charakter des letzten Zugs (Offensiv, Defensiv, Positionell, Abtausch, Opfer, Matt) – regelbasiert aus Schach, Material nach Schlagabtausch, neuen und parierten Drohungen | ✅ |
| Co-Analysis (Menü): zweites, unabhängiges Analysebrett mit denselben Büchern und derselben Engine. Über `Stellung` lässt sich eine Position von Hand aufbauen oder aus einem Screenshot lesen | ✅ |
| `Reset`-Button (nur Gedrückthalten, sofortiges Ausblenden beim Loslassen, Hint-Zähler und -Limit pro Partie) | ✅ |
| Opfererkennung außerhalb der MultiPV-Liste mit Widerlegungsprüfung und Klassifizierung | ✅ |
| Spielstil-Profil (Aggressivität, Bauernopfer) – beeinflusst nur die praktische Einstufung | ✅ |
| Eröffnungsbücher (Main, Gambit, Trap), mehrere Bücher, Gewichtung, eigene Varianten, PGN-Import, Transpositionen | ✅ |
| Eröffnungsnamen aus der Lichess-Opening-Library | ✅ |
| Persistenz: Einstellungen (localStorage), Sitzung, Partien, Bücher, Opfer-Cache (IndexedDB) | ✅ |
| Responsives Layout für Desktop und Smartphone | ✅ |
| Polyglot-`.bin`-Import | ❌ nicht implementiert (Bücher werden als PGN importiert) |

## Architektur

```
src/
  analysis/            eigene Analyse-Schicht (ändert Stockfish-Ergebnisse nie)
    AnalysisScheduler.ts   steuert die eine Engine-Instanz: MultiPV → Opferphase → weiter
    material.ts            Material-/Quiescence-Prüfung aller legalen Züge
    sacrifices/            Kandidatenauswahl, Widerlegung, Praxis-Merkmale, Klassifizierung
    classification/        Tags (best, trap, sacrifice, brilliant, book) und Farbpriorität (Standard: Brilliant > Opfer > Buch > Bester > Falle)
    traps/                 Fallensuche
    arrows/                Pfeil-Layout (Versatz, L-Form für Springer, Rangfolge)
  books/               Standardbücher (wörtlich übernommen), Buch-Index (Buchzüge nur für die Farbe der jeweiligen Linie), Lichess-Namen
  chess/               Positionen, FEN, Spielbaum mit Varianten, PGN-Parser/Export
  components/          Brett, Pfeile, Analyse-Panels, Zugliste, Dialoge
  engine/              Engine-Loader (Teile, Cache, SHA-256), UCI-Parser, EngineController
  hooks/               useGame, useAnalysis, useBooks, useSettings, useHold
  pages/               AnalysisPage (Hauptansicht)
  settings/            Einstellungen, Standardwerte, Validierung
  storage/             IndexedDB-Wrapper und Repositories
  workers/             Analyse-Worker (Materialprüfung) und Client
  types/               gemeinsame Typen
scripts/
  prepare-engine.mjs   kopiert Stockfish 19 aus npm, teilt die .wasm in < 25-MiB-Teile, schreibt Manifest mit SHA-256
  build-openings.mjs   baut den Positionsindex aus den Lichess-TSV-Dateien
  build-books.mjs      berechnet die Standardbücher vor
data/lichess/          Lichess chess-openings (CC0), gepinnter Commit
```

**Threads und Blockierung:** Stockfish läuft als eigener Web Worker (der Multithreaded-Build startet zusätzlich eigene Pthread-Worker). Die Materialanalyse für die Opfererkennung läuft in einem zweiten Worker (`workers/analysisWorker.ts`). Der Main Thread verarbeitet nur Nachrichten; UI-Updates werden auf etwa 12/s gedrosselt.

**Engine-Steuerung:** `EngineController` serialisiert die gesamte UCI-Kommunikation. Es läuft immer nur eine Suche; bei Positionswechsel wird `stop` gesendet und die neue Suche erst nach dem `bestmove` der alten gestartet. Veraltete Ergebnisse werden als `cancelled` verworfen, sodass `info`-Zeilen nie der falschen Stellung zugeordnet werden. Es existiert genau eine Engine-Instanz; ein Neustart beendet die alte vollständig (`quit` + `terminate`).

**Objektiv vs. praktisch:** Die MultiPV-Liste und die Evaluation Bar zeigen unveränderte Stockfish-Werte in Stockfishs Reihenfolge. Tags, Pfeilfarben und die Opfer-Klassifizierung sind zusätzliche Beschriftungen und werden getrennt angezeigt.

### Fallensuche (gelbe Pfeile)

Eine Falle ist ein ruhiger Zug (kein Schlagen, Schach oder Umwandlung), auf den der Gegner genau eine gute Antwort hat. Stockfish sucht zuerst alle spielbaren ruhigen Züge, prüft dann je Zug die zwei besten Antworten und bestätigt Treffer mit einer längeren Suche. Zahlen aus Sicht des Spielers, der die Falle stellt:

| | normal | Stellung ≤ −2,00 („riskant“) |
|---|---|---|
| höchstens schwächer als der beste Zug | 0,80 | 2,00 |
| Bewertung nach jeder falschen Antwort | ≥ +1,00 | ≥ −0,50 |
| Abstand beste/zweitbeste Antwort | ≥ 1,00 | ≥ 2,00 |

Nicht gezählt werden Züge, bei denen die einzige gute Antwort ein Schlagzug ist, nur eine Antwort legal ist, die Antwort Matt erzwingt oder die Stellung auch nach der richtigen Antwort über +1,00 steht. Höchstens drei Fallen werden gezeigt. Je mehr die Falle kostet, wenn der Gegner die Antwort findet, desto durchsichtiger ist der Pfeil. Die Suche dauert etwa 4–6 Sekunden und läuft vor der Opferprüfung.

### Opfererkennung (Sacrifice Detection)

1. **Kandidaten:** Für *alle* legalen Züge wird per Quiescence-Suche (nur Schlagzüge, im Schach alle Ausweichzüge, Alpha-Beta, Tiefe 8) berechnet, wie viel Material nach der besten gegnerischen Schlagfolge fehlt. Das geschieht unabhängig von der MultiPV-Liste.
2. **Echtes vs. scheinbares Opfer:** Steht eine Figur zwar angegriffen, kann aber nicht gewinnbringend geschlagen werden, ist der Materialverlust 0 („Scheinopfer“), und der Zug wird ignoriert. Bauernopfer zählen nur mit Schach, Königsnähe oder einer neuen Drohung. Matt in 1 ist kein Opfer.
3. **Sofortige Widerlegung:** Für Kandidaten außerhalb der MultiPV-Liste läuft eine kurze Suche `go movetime … searchmoves <zug>`. Ist das Ergebnis ≤ −2,50 und mindestens 2,50 schlechter als der beste Zug (oder ein Matt gegen sich), wird der Kandidat mit der Widerlegung (Antwortzug aus der PV) als *Unsound* verworfen. Ein Zug wird nicht verworfen, nur weil er nicht der beste ist.
4. **Vertiefte Analyse:** Überlebende Kandidaten bekommen eine längere `searchmoves`-Suche. Entlang der PV werden Schachgebote, erzwungene Antworten (Schach oder ≤ 3 legale Züge), Angreifer der Königszone, Entwicklungsvorsprung und die Materialbilanz am PV-Ende ermittelt (Druck 0–100).
5. **Klassifizierung:**
   - *Brilliant Candidate*: höchstens 0,20 schlechter als der beste Zug, mindestens eine Qualität geopfert (auch nach allen Schlagfolgen), und die Stellung war ohne das Opfer nicht schon klar gewonnen (beste Alternative unter +5,00) – auch wenn eine Kombination das Material später zurückgewinnt (z. B. Lxh7+, Sxe5 in Légal's Mate). Ein forciertes Matt durch ein Opfer zählt ebenfalls.
   - *Sound Sacrifice*: höchstens 0,40 schlechter und objektiv nicht schlechter als −0,50.
   - *Practical Sacrifice*: objektiv schwächer innerhalb eines vom Aggressivitätsprofil abhängigen Fensters (0,60–2,00), nicht verloren, und hoher praktischer Druck.
   - *Unsound Sacrifice*: alles andere.

**Budget:** Die Opferphase startet im Endlosmodus ab einer einstellbaren Tiefe (Standard 14), sonst nach Ende der Hauptsuche. Pro Stellung werden je nach Intensität 3, 6 oder 12 Kandidaten geprüft (kurz 250–400 ms, tief 0,9–2,5 s). Danach läuft die MultiPV-Analyse weiter. Jeder Positionswechsel bricht alles sofort ab. Ergebnisse werden im Speicher und in IndexedDB gecacht.

### Screenshot-Erkennung

`src/vision/recognize.ts` sucht das 8×8-Muster im Bild, trennt Figuren über ihre geringe Farbsättigung vom farbigen Brett und vergleicht die Umrisse mit sechs gespeicherten Silhouetten (`shapes.ts`). Zwei eingefärbte Felder gelten als letzter Zug und bestimmen die Seite am Zug. Unsichere Felder werden im Editor rot markiert. Abgestimmt ist das auf die Standardfiguren von chess.com mit Holzbrett. Andere Figurensätze, graue Bretter und Fotos werden nicht unterstützt. Rochaderechte und frühere Züge stehen nicht im Bild: Rochade gilt als erlaubt, wenn König und Turm auf ihren Startfeldern stehen, und ist im Editor änderbar.

### Eröffnungsbücher

- **Main Book**, **Gambit Book** und **Trap Book** enthalten die vorgegebenen Varianten, wörtlich in `src/books/defaultBooks.ts` und `src/books/pgn/`. Main Book: Hammer Repertoire (Weiß), Hyperaccelerated Dragon, Nimzo-Indian und Semi-Slav (Schwarz). Ein Test stellt sicher, dass alle 25 Linien ohne illegalen Zug geparst werden.
- `scripts/build-books.mjs` berechnet die Standardbücher beim Build vor (`src/books/compiled.json`), damit der Start schnell bleibt. Ändern sich die Standardlinien des Main Books, `MAIN_BOOK_VERSION` erhöhen: Bestehende Installationen erhalten sie dann einmalig, eigene Linien und Gewichte bleiben.
- Speicherung als PGN-Linien in IndexedDB. Für Abfragen werden sie zu einer Tabelle `Positionsschlüssel → Züge` kompiliert. Der Schlüssel besteht aus Figurenstellung, Zugrecht, Rochaderechten und en-passant-Feld (nur wenn en passant legal ist), daher werden Transpositionen erkannt.
- Auf dem normalen Brett ist die Farbe, die unten steht, die aktive: Nur für sie werden Buchzüge gezeigt, und solange es welche gibt, nur diese als Pfeile. Ist die andere Seite am Zug, erscheinen die normalen Engine-Pfeile. In der Co-Analysis werden die Züge beider Seiten als Buchzüge gezeigt, zusammen mit den Engine-Pfeilen.
- Gewichtung: standardmäßig die Anzahl der Linien durch einen Zug, pro Stellung manuell überschreibbar (0 blendet den Zug aus).
- Eigene Bücher und Linien lassen sich anlegen, löschen und per PGN-Datei importieren (auch mehrere Partien pro Datei). Linien mit illegalen Zügen werden abgelehnt.
- **Lichess-Opening-Library** (CC0): nur für den Eröffnungsnamen oben in der Leiste, unabhängig von den eigenen Büchern.

## Akku sparen

- Im Modus „Unbegrenzt“ hört die Engine auf, sobald das Ergebnis feststeht: ab Tiefe 26, wenn der beste Zug 6 Tiefen lang gleich blieb und die Bewertung um höchstens 0,20 schwankte, spätestens nach 90 Sekunden pro Stellung (Fallen und Opfer werden vorher fertig geprüft). Ein neuer Zug startet sie wieder; „Weiterrechnen“ im Menü rechnet die aktuelle Stellung ohne diese Grenze weiter.
- Ist die App im Hintergrund oder 5 Minuten unberührt, pausiert die Engine bis zur nächsten Berührung.
- Bewertung, Pfeile und Varianten werden höchstens etwa 4-mal pro Sekunde neu gezeichnet.

## Stockfish 19 – Herkunft und Integration

| | |
| --- | --- |
| Engine | Stockfish 19, offizielles Repository [official-stockfish/Stockfish](https://github.com/official-stockfish/Stockfish), Tag `sf_19` (Commit `edb0d9db6731067ec50ce619ff372b463bc4dd5d`) |
| WASM-Build | npm-Paket [`stockfish@19.0.1`](https://www.npmjs.com/package/stockfish) von [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js) (unveränderter Emscripten-Build von Stockfish 19), exakt gepinnt in `package.json` / `package-lock.json` |
| NNUE | `nn-1a298aa575a0.nnue`: das in `src/evaluate.h` von `sf_19` definierte Standardnetz, eingebettet im WASM-Build. Engine und Netz passen daher immer zusammen. |
| Dateien | `stockfish-19.js/.wasm` (Multithreaded, Standard), `stockfish-19-single` (Fallback ohne Cross-Origin-Isolation), `stockfish-19-lite-single` (optional, kleines Netz `nn-61e7af4bb97d`, deutlich schwächer, in den Einstellungen klar gekennzeichnet) |

Das offizielle Stockfish-Projekt veröffentlicht selbst keine WASM-Builds. stockfish.js ist die etablierte Portierung, die auch Chess.com verwendet. Das Netz `nn-1a298aa575a0` ist im Binary eingebettet (die Bezeichnung ist im WASM nachweisbar).

**Auslieferung ohne CDN:** `scripts/prepare-engine.mjs` kopiert die Dateien beim Build nach `public/engine/sf-19.0.1/`. Weil Cloudflare Pages Dateien bis 25 MiB erlaubt und die vollständige `.wasm` 94 MiB groß ist, wird sie in Teile zu 20 MiB zerlegt. Ein `manifest.json` enthält Größe und SHA-256. Der Browser lädt die Teile (mit Fortschrittsanzeige), legt sie in der Cache Storage API ab, setzt sie zu einem Blob zusammen, prüft beim ersten Download den SHA-256 und übergibt die Blob-URL über den Worker-Hash an den unveränderten Emscripten-Loader. Ab dem zweiten Besuch kommt die Engine aus dem Cache.

**Threads:** Der Multithreaded-Build braucht `SharedArrayBuffer`, also Cross-Origin-Isolation. `public/_headers` setzt dafür `Cross-Origin-Opener-Policy: same-origin` und `Cross-Origin-Embedder-Policy: require-corp`. Ohne Isolation wird automatisch der Single-Thread-Build verwendet.

**Speicher:** Hash ist auf 16–512 MB wählbar (mobil Standard 32 MB, Desktop 128 MB). Browser begrenzen WASM-Speicher, besonders auf iOS. Für schwache Geräte gibt es die Lite-Variante.

## Voraussetzungen und lokale Entwicklung

- Node.js ≥ 20 (`.node-version`: 22), npm

```bash
npm ci
npm run dev        # Engine-Dateien + Eröffnungsindex erzeugen, Vite-Dev-Server (mit COOP/COEP)
npm test           # Vitest (Regeln, FEN/PGN, Bücher, UCI, Engine-Controller, Opfererkennung, Pfeile, Speicherung)
npm run build      # Produktions-Build nach dist/ (inkl. dist/engine/…)
npm run preview    # Build lokal ansehen
```

## Deployment auf Cloudflare Pages

Einstellungen für die Git-Integration (Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git → `AENTierList/Chess`):

| Einstellung | Wert |
| --- | --- |
| Production branch | `main` |
| Framework preset | None (oder Vite) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variable | `NODE_VERSION = 22` (optional, `.node-version` wird ebenfalls gelesen) |

- `public/_headers`: Cross-Origin-Isolation, `immutable`-Caching für `/assets/*` und die versionierten Engine-Dateien, `no-cache` für `index.html`.
- `public/_redirects`: SPA-Fallback `/* → /index.html (200)`. Vorhandene statische Dateien haben Vorrang.
- HTTPS stellt Cloudflare Pages automatisch bereit.
- Es wird **kein** Cloudflare Worker benötigt. Die Analyse läuft ausschließlich im Browser.

Alternativ per CLI (nach `npx wrangler login`): `npm run build && npx wrangler pages deploy dist --project-name schach-analyse`.

## Datenschutz

Einstellungen liegen in `localStorage`. Sitzung, Partien, Bücher und der Opfer-Cache liegen in IndexedDB, die Engine-Dateien in der Cache Storage API. Screenshots werden nur im Browser ausgewertet und nicht gespeichert. Es werden keine Daten an Server übertragen, es gibt keine Analytics und kein Konto. Cloudflare liefert nur die statischen Dateien aus.

## Lizenzen

- **Dieses Projekt:** GPL-3.0-or-later (siehe `LICENSE`), da Stockfish (GPLv3) mit ausgeliefert wird.
- **Stockfish 19 / stockfish.js:** GPLv3, © The Stockfish developers (siehe [AUTHORS](https://github.com/official-stockfish/Stockfish/blob/sf_19/AUTHORS)). Die Lizenz wird zusätzlich unter `/engine/sf-19.0.1/COPYING.txt` ausgeliefert. Quellcode: [official-stockfish/Stockfish@sf_19](https://github.com/official-stockfish/Stockfish/tree/sf_19) und [nmrugg/stockfish.js v19.0.1](https://github.com/nmrugg/stockfish.js). Die Engine ist unverändert.
- **Figuren:** vom Projektinhaber bereitgestellter PNG-Satz (`src/assets/pieces/`, Benennung W/B + K/Q/R/B/N/P).
- **Lichess chess-openings:** CC0 1.0 (`data/lichess/COPYING.txt`, Commit in `data/lichess/SOURCE.txt`).
- **chess.js** (BSD-2-Clause), **React** (MIT).

Bei einer Weitergabe muss der Quellcode (dieses Repository und die oben verlinkten Stockfish-Quellen) unter GPLv3 verfügbar bleiben.

## Entwicklungsstand und bekannte Grenzen

- Die Opfer-Klassifizierung ist eine dokumentierte Heuristik auf Basis von Stockfish-Suchen. „Brilliant Candidate“ ist ein Hinweis, kein Urteil.
- Opfer-Kandidaten werden mit kürzeren Suchen geprüft als die Hauptanalyse. Die Verlustbewertung vergleicht daher unterschiedliche Tiefen (angezeigt als `d…` und „kurz“).
- Die Erkennung „taktische Möglichkeit“ nutzt Schach, gewinnbringende Schlagzüge und neue Drohungen (statische Prüfung), solange der Zug höchstens 0,60 hinter dem besten liegt.
- Polyglot-Bücher (`.bin`) werden nicht importiert.
- Die vollständige Engine ist beim ersten Besuch rund 94 MiB groß (danach aus dem Cache). Auf schwachen Mobilgeräten empfiehlt sich die Lite-Variante.

## Echtes Brett und iPhone-App (Test-Zweig `brett-test`)

- Liest die Figuren eines Chessnut-Bretts (Air, Air+, Go, Pro) über Bluetooth LE nach der [Anleitung des Herstellers](https://github.com/chessnutech/Chessnut_eBoards). Die LEDs werden nicht benutzt.
- `src/board`: Protokoll, Zugerkennung (auch Rochade, Umwandlung, Zurücknehmen, neue Partie) und die Verbindung. Verbunden wird im Menü mit „Brett verbinden“.
- `ios/`: kleine iPhone-App, die die Webseite des Test-Zweigs anzeigt und das Bluetooth übernimmt. Änderungen an der Webseite brauchen keine neue App.
- `.github/workflows/ios.yml` baut die App bei GitHub und legt `SchachBrett.ipa` in das Release `brett-test`. Sie ist unsigniert und wird mit Sideloadly oder AltStore installiert.
- Ohne Brett testen: `?brett=sim` an die Adresse hängen, dann in der Konsole `__brett.set('<Figurenteil einer FEN>')`.
