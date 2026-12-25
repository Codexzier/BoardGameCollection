# BoardGameCollection

Verschiedene Spiele, die über GitHub Pages öffentlich spielbar sind. Die Startseite sieht aus wie ein kleines Betriebssystem:
eine Taskleiste mit Start-Knopf und allen laufenden Anwendungen (je nach OS Design oben oder unten), Fenster mit Glas-Effekt, die man verschieben, in der Größe ändern,
minimieren und maximieren kann.

## Spiele

| Spiel | Beschreibung | Grafiken |
|---|---|---|
| **Domino** | Anlege-Domino gegen 1–3 Computergegner, Ziel 100 Punkte, 5 Steindesigns | Kenney *Domino Pack* |
| **Mahjong** | Solitaire („Schildkröte“, 144 Steine, immer lösbar) mit Zeitmessung oben, Rückgängig (Strg+Z), Tipp, Mischen, Pause | im Browser erzeugte SVGs |
| **Rommé** | 110 Karten (2 × 52 + 6 Joker), 1–3 NPCs einstellbar, Erstauslage 40 Punkte (abschaltbar), Anlegen, Punktetabelle | Kenney *Boardgame Pack* |
| **Mühle** | Neun-Steine-Mühle mit Setzen, Ziehen und Springen (mit 3 Steinen, abschaltbar). Steine in Mühlen sind geschützt. Gegen den Computer (Leicht/Mittel/Schwer, rechnet im Hintergrund per Web Worker) oder zu zweit an einem Gerät, freie Farbwahl, Rückgängig (Strg+Z), Tipp, Remis bei Stellungswiederholung oder 50 Zügen ohne Mühle, Siegstatistik, Spielstand bleibt gespeichert | im Browser erzeugtes SVG-Brett mit Holzmaserung |
| **Entenjagd** | Schießbude, 2 Minuten Spielzeit, alle 30 Sekunden eine neue Stufe (schneller, kleiner, mehr Abtauchen), Magazin & Multiplikator | Kenney *Shooting Gallery* |
| **Rennen** | 3 Runden gegen einen NPC. Strecken: Oval, L-Kurs, Acht. Fahrzeuge: Sportwagen und Motorrad (5 Farben). Menü mit Top-10-Bestenliste je Strecke | Kenney *Racing Pack* |
| **Rennen 3D** | 3D-Rennen über 3 Runden gegen 1–3 Gegner auf denselben drei Strecken. Tageszeit (Tag, Abend, Nacht), Nebel (aus, leicht, dicht), Scheinwerfer, Straßenlaternen und Lichtkegel im Nebel, Bloom, Vignette, Filmkorn und Speed-Blur. Nach dem Rennen ein Replay mit automatischer Kino-Regie (TV-Kameras, Helikopter, Kamerafahrt, Vorbeiflug, Radkamera …), Zeitlupe bei Überholmanövern und im Ziel, Kinobalken und Tiefenunschärfe. Grafikstufen Niedrig/Mittel/Hoch | Kenney *Racing Kit* (3D), [Three.js](https://threejs.org) r170 |
| **Sternenfront** | 2D-Weltraum-Echtzeitstrategie im Vektorstil (schwarzer Raum, Linien, geometrische Formen). 5 oder 7 Sternensysteme, verbunden über Wurmlöcher. Basen auf Planeten sind nur operativ, wenn im System ein HQ steht oder es per Sprungtor mit dem Versorgungsnetz verbunden ist. Jedes Schiff hat Supplies (Schießen und Spezialaktionen verbrauchen sie, bei 0 fast wehrlos); Nachschub über Versorgungsschiffe oder operative Basen. Vier Admiräle mit Flottenboni (+15–25 %). KI-Gegner in drei Stufen, Nebel des Krieges | Kenney *Simple Space* |
| **Aquarium** | Startkapital 100 Einheiten; Schere-Stein-Papier-Prinzip: Rot frisst Grün, Grün frisst Blau, Blau frisst Rot. Halte mindestens 3 Fische am Leben | Kenney *Fish Pack* |
| **DevDesk – C++** (Prototyp) | Lernspiel im simulierten Entwickler-Arbeitstag: 2 Arbeitstage mit je 4 C++-Tickets, Dringlichkeit nur aus dem Text erkennbar, Code-Editor mit Hervorhebung, „Prüfen“ analysiert den Code als Syntaxbaum (wird **nie** kompiliert oder ausgeführt), Ergebnis 0–100 % mit Spielzug-Protokoll, Kollegen-Ereignisse, Statistik je Aufgabe und Arbeitstag. Nur über das Startmenü erreichbar – Details in [`games/devdesk/README.md`](games/devdesk/README.md) | Text-Oberfläche, Parser [tree-sitter](https://tree-sitter.github.io) (MIT) |

## Anwendungen

| Anwendung | Beschreibung |
|---|---|
| **SketchPainter** | Stift, Pinsel, Radierer, Linie, Rechteck, Ellipse, Füllen, Pipette; Rückgängig/Wiederholen; Bild öffnen, aus der Zwischenablage einfügen (Strg+V), kopieren, als PNG speichern; 16-Farben-Palette und 24-Bit-Farbe (Farbwähler, Hex, R/G/B) |
| **Diktiergerät** | Aufnahme per Mikrofon, gespeichert im Browser (IndexedDB); Liste mit max. 10 sichtbaren Einträgen; Tempo 1x/1,25x/1,5x/2x/3x ohne Tonhöhenänderung; Stimmverzerrer Hoch (Helium), Tief (Monster), Roboter, Telefon/Funk; Download als WAV inklusive Tempo und Effekt |
| **LoopStudio** | Kleines Musikprogramm: Spuren (Drumset, Bassline, Melo, Strings, Soundeffekte) mit Drehreglern für Hall, Radio und Phaser; Loops im 1/16-Raster (1, 2 oder 4 Takte), Mini-Pianoroll über 2 Oktaven; Arrangement über bis zu 64 Takte; Mixer mit Lautstärke je Spur und Master; Play, Play in Loop, Pause, Stop; Setup als JSON herunterladen und in jedem Browser wieder laden |

Startmenü: **Spielesammlung** (alle Spiele, DevDesk nur hier – ohne Desktop-Icon), **Anwendungen** (SketchPainter, Diktiergerät, LoopStudio), **OS Design**, **Über**.

**OS Design** (Start → OS Design, wird im Browser gespeichert):
- **Normal** – helles Glas, schwebende Taskleiste unten, Foto als Hintergrund.
- **Cyberpunk** – dunkles Violett-Schwarz als Verlauf statt Foto, Neon-Rot und Mint, Monospace-Schrift, obere Leiste mit schrägen Segmenten (Start, Programme, Datum, aktives Programm, Uhrzeit), Fenster mit Terminal-Prompt im Titel und roter Statuszeile. Im Hochformat bleibt die Leiste unten.
- **Retro 3.11** – im Stil von Windows 3.11: petrolfarbener Desktop, die Taskleiste ist ein oben angedocktes „Programm-Manager“-Fenster (Titelleiste, Menüzeile mit Start, laufenden Programmen und Uhr), Fenster mit grauem 3D-Rahmen, navyblauer Titelleiste, Systemmenü-Feld links und Pfeil-Schaltflächen rechts.
- **Retro Classic** – im Stil der Macs der 1990er: Menüleiste oben (⌘-Menü statt Logo, aktives Programm, Ablage, Bearbeiten …, Uhr), gerastertes Blau als Hintergrund, Symbole rechts mit weißen Namensschildern, Fenster in Schwarz-Weiß mit Nadelstreifen-Titelleiste und Schließfeld links.
- **Atomdiesel** – eigenes Design aus Atompunk und Dieselpunk: animierter **3D-Hintergrund** (Three.js) mit Art-déco-Skyline in der Dämmerung, Reaktorturm mit schwebendem Atom und kreisenden Elektronen, Zahnrädern, Suchscheinwerfern und einem Zeppelin. Steuerpult unten mit rotem Start-Knopf, Messing-Tasten, Strahlungsanzeige und Röhrenuhr (Nixie); Fenster aus Messing und Stahl mit Nieten, Desktop-Symbole in Bullaugen. Der 3D-Hintergrund wird nur in diesem Design geladen, läuft gedrosselt und pausiert, wenn der Tab verborgen ist oder ein Fenster die Seite füllt; bei „Bewegung reduzieren“ bleibt er als Standbild stehen.

**Fenster:** Minimieren, Maximieren, **Auf Webseite füllen** (das Programm deckt die ganze Seite inkl. Taskleiste ab; die Lasche oben in der Mitte oder Esc beendet den Modus) und Schließen.
Auf schmalen Bildschirmen und im Hochformat zeigt die Taskleiste laufende Programme nur als Icon.

### Aquarium – Spielprinzip

- Fische kaufen und per Klick ins Becken setzen. Die Klickhöhe ist die Schwimmbahn, die Fische schwimmen nur hin und her.
- Jeder Fisch verliert ständig Energie. Fressen füllt sie auf. Wer 3 Fische gefressen hat, bekommt Nachwuchs.
- Goldfische sind billige Beute für alle. Kugelfische frisst niemand, sie leben nur von Futter.
- Jeder lebende Fisch bringt Einheiten ein. Futter kostet Einheiten. Mit der Zeit steigt der Energieverbrauch.
- Das Spiel endet, sobald weniger als 3 Fische leben. Gewertet wird die Überlebenszeit.

### Rennen – Steuerung

| Taste | Aktion |
|---|---|
| ↑ / W | Gas |
| ↓ / S | Bremsen, im Stand langsam rückwärts |
| ← / A | nach links lenken |
| → / D | nach rechts lenken |
| P / Esc | Pause |

### Rennen 3D – Bedienung

| Taste | Aktion |
|---|---|
| ↑ / W | Gas |
| ↓ / S | Bremsen, im Stand langsam rückwärts |
| ← / A, → / D | lenken |
| C | Kamera wechseln (Verfolger, Nah, Motorhaube) |
| P / Esc | Pause |
| M | Ton an/aus |

Im Replay: Leertaste = Abspielen/Pause, Zeitleiste zum Springen, Tempo 0,5×–2×, Kamera (Kino-Regie, Verfolger, TV-Kameras, Helikopter) und Fahrzeug im Fokus wählbar.

### Sternenfront – Bedienung

| Eingabe | Aktion |
|---|---|
| Linksklick / Ziehen | auswählen / Rahmenauswahl (Doppelklick: alle eines Typs) |
| Rechtsklick | bewegen, angreifen, durch Wurmloch fliegen, Baustelle weiterbauen, Versorger folgen lassen, Sammelpunkt |
| Rechts ziehen, WASD, Mausrad | Ansicht verschieben, zoomen |
| H · R · Q | Halt · Nachschub holen · Spezialaktion |
| F · G · ⇧F | Flotte bilden · Flotte wählen · Flotte auflösen |
| Strg+1–9 / 1–9 | Gruppe speichern / wählen |
| Tab · Pos1 · K · P | nächstes System · Heimatsystem · alle Kampfschiffe · Pause |

## Lokal starten

Keine Build-Schritte nötig. Es reicht ein beliebiger statischer Webserver:

```bash
python3 -m http.server 8000
```

Danach `http://localhost:8000` öffnen. Ein Direktlink öffnet ein Spiel sofort, z. B. `index.html#mahjong`
(`domino`, `mahjong`, `romme`, `muehle`, `duck`, `aquarium`, `racing`, `racing3d`, `space`, `devdesk`, `sketch`, `dicta`, `loop`).

### DevDesk – C++ (Prototyp)

1. Webserver wie oben starten und `http://localhost:8000` öffnen.
2. **Start → Spielesammlung → DevDesk – C++** (oder direkt `http://localhost:8000/games/devdesk/`).
3. Ticket wählen, „Aufgabe beginnen“, Code schreiben, **Prüfen** (Strg+Enter).

Versuche und Arbeitstage werden im Browser gespeichert (IndexedDB) und bleiben nach einem Neustart erhalten;
Export/Import als JSON oben rechts.

**Neue Aufgabe hinzufügen:** Ordner `games/devdesk/tasks/<id>/` mit `task.json` (Regeldatei: Titel, Beschreibung,
Schwierigkeit, versteckte Dringlichkeit, Hinweise, Grenzwerte und Prüfregeln mit Gewichten), `start.cpp`, mindestens
zwei richtigen und einer falschen Lösung anlegen, die Aufgabe in `games/devdesk/tasks/index.json` einem Arbeitstag
zuordnen und den Test ausführen:

```bash
node games/devdesk/test/run-tests.mjs
```

Der Test prüft, dass alle richtigen Lösungen bestehen, falsche durchfallen, Syntaxfehler mit Zeilennummer gemeldet
werden und im Projekt nirgends Code kompiliert oder ausgeführt wird. Derselbe Test läuft als GitHub-Actions-Workflow
(`.github/workflows/devdesk-tests.yml`) bei Änderungen an DevDesk – unabhängig von GitHub Pages.
Alle Regeltypen und ein Beispiel für `task.json` stehen in [`games/devdesk/README.md`](games/devdesk/README.md).

## GitHub Pages

Im Repository unter **Settings → Pages** als Quelle *Deploy from a branch* wählen, Branch `main` und Ordner `/ (root)`.
Die Datei `.nojekyll` sorgt dafür, dass alle Dateien unverändert ausgeliefert werden.

## Struktur

```
index.html, css/os.css, js/os.js   Desktop, Taskleiste, Fenstermanager, OS Designs
js/atom3d.js                       3D-Hintergrund des Designs „Atomdiesel“ (Three.js)
apps/                              Anwendungen (SketchPainter, Diktiergerät, LoopStudio) und Info-Fenster
games/common.css                   gemeinsames Aussehen der Spiele
games/<spiel>/                     je ein Spiel (index.html + JavaScript)
games/devdesk/                     DevDesk – C++: Prüf-Engine, Aufgaben (tasks/), Test (test/)
assets/                            Hintergrundbild und Kenney-Grafiken (CC0)
assets/lib/tree-sitter/            C++-Parser für DevDesk (web-tree-sitter + tree-sitter-cpp, MIT)
.github/workflows/devdesk-tests.yml  automatischer Test der DevDesk-Prüfregeln
```

## Credits

Grafiken und Icons: [Kenney](https://www.kenney.nl), Lizenz CC0 (siehe `assets/LICENSE-kenney.txt` und `assets/icons/LICENSE-kenney.txt`).
C++-Parser: [tree-sitter](https://tree-sitter.github.io) / tree-sitter-cpp, MIT-Lizenz (siehe `assets/lib/tree-sitter/`).
3D (Rennen 3D, Hintergrund „Atomdiesel“): [Three.js](https://threejs.org) r170, MIT-Lizenz (siehe `assets/lib/three/LICENSE`).
