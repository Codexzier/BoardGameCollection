# DevDesk – C++ (Prototyp)

Lernspiel: C++ üben in einem simulierten Entwickler-Arbeitstag. Links liegen Tickets mit
Schwierigkeit 1–5, in der Mitte ein Code-Editor, rechts die Ausgabe der Prüfung.
Wie dringend ein Ticket ist, steht **nur im Text** („Kunde wartet seit gestern“, „wäre schön,
wenn …“) – am Ende des Tages wertet DevDesk aus, ob die dringenden Aufgaben zuerst erledigt wurden.

DevDesk ist nur über **Start → Spielesammlung → DevDesk – C++** erreichbar (kein Desktop-Icon).
Direktlink: `index.html#devdesk` oder die Seite `games/devdesk/index.html` allein.

## Wichtigste Regel: Es wird kein Code ausgeführt

- Kein Compiler (kein g++, clang, MSVC), kein Interpreter, kein WebAssembly-Compiler für Spielercode.
- Der Spielercode ist reiner Text: höchstens 10 KB, Anzeige nur escaped (`textContent`), kein `eval`.
- „Prüfen“ erzeugt mit [tree-sitter](https://tree-sitter.github.io) einen **Syntaxbaum** und vergleicht
  ihn mit den Prüfregeln der Aufgabe. tree-sitter ist eine fertige Parser-Bibliothek (liegt als
  WebAssembly-Datei in `assets/lib/tree-sitter/`); sie zerlegt Text in einen Baum, übersetzt oder
  startet aber nichts.
- Der automatische Test (`test/run-tests.mjs`) prüft zusätzlich, dass im Projekt nirgends `eval`,
  `new Function`, `child_process` oder ein Compiler-Aufruf vorkommt.

## Starten

```bash
python3 -m http.server 8000        # im Wurzelordner des Repositorys
```

Dann `http://localhost:8000` öffnen und über Start → Spielesammlung → DevDesk – C++ starten
(oder direkt `http://localhost:8000/games/devdesk/`). Ein Webserver ist nötig, weil der Browser
Aufgaben und Parser per `fetch` lädt – ein Doppelklick auf die HTML-Datei (`file://`) reicht nicht.

## Ablauf

1. Ticket auswählen, Beschreibung lesen, **Aufgabe beginnen** (ab hier läuft die Zeit).
2. Code schreiben. Strg+Enter oder **Prüfen**:
   1. **Syntaxprüfung** – Fehler mit Zeilennummer; bei Fehlern bricht die Prüfung ab.
   2. **Prüfregeln** als Spielzüge: `✓ Zug 1: Schleife gefunden`, `✗ Zug 3: Schleifengrenze fehlerhaft` …
   3. **Ergebnis 0–100 %** aus den gewichteten Regeln. Ab der Bestehensgrenze (Standard 80 %)
      „Bestanden“, darunter „Fast – Abweichungen gefunden“, unter der Fehlergrenze (Standard 50 %)
      „Ausführung fehlerhaft“.
3. Bis zu zwei Hinweise pro Aufgabe, „Startcode zurücksetzen“, Aufgabe oder ganzen Arbeitstag wiederholen.
4. Zwischen den Aufgaben: Kaffeeküche (C++-Tipp), Meeting (macht eine offene Aufgabe dringender), Team-Chat.
5. Feierabend: Auswertung der Prioritäten (Paarvergleich der Erledigungsreihenfolge).

Gemessen und gespeichert wird pro Versuch: Zeit bis zum Bestehen (nur aktive Zeit bei sichtbarer
Seite), Prüfläufe, Prüfläufe mit Syntaxfehler, Prüfläufe unter der Bestehensgrenze, genutzte
Hinweise, Ergebnis beim Bestehen. Die Tippgeschwindigkeit (Zeichen/min) wird nur aufgezeichnet,
nicht bewertet. Alles liegt im Browser (IndexedDB, notfalls localStorage) und übersteht Neustarts;
Export/Import als JSON-Datei oben rechts.

## Ordner

```
games/devdesk/
  index.html, css/devdesk.css
  js/engine.js      Prüf-Engine (Syntaxbaum + Regeln) – läuft im Browser und unter Node
  js/app.js         Oberfläche, Arbeitstag, Ereignisse, Statistik
  js/editor.js      Editor mit C++-Hervorhebung und Zeilennummern
  js/charts.js      Liniendiagramme der Statistik
  js/store.js       Speicher (IndexedDB / localStorage), Export/Import
  tasks/index.json  Arbeitstage und ihre Aufgaben
  tasks/events.json Kollegen-Ereignisse
  tasks/<id>/       je Aufgabe: task.json + start.cpp + Musterlösungen + falsche Lösungen
  test/run-tests.mjs automatischer Test
```

## Neue Aufgabe anlegen

1. Ordner `tasks/09-meine-aufgabe/` anlegen mit
   - `start.cpp` – Startcode mit vorgegebener Signatur (muss fehlerfrei parsen und darf nicht bestehen),
   - mindestens zwei richtige Lösungen, z. B. `loesung-1.cpp`, `loesung-2.cpp` (verschiedene Wege!),
   - mindestens eine falsche, aber syntaktisch korrekte Lösung, z. B. `falsch-1.cpp`,
   - `task.json` (Regeldatei, siehe unten).
2. Die Aufgabe in `tasks/index.json` einem Arbeitstag zuordnen.
3. Test ausführen: `node games/devdesk/test/run-tests.mjs` (mit `-v` werden alle Spielzüge gezeigt).
   Gewichte so wählen, dass richtige Lösungen ≥ Bestehensgrenze und falsche darunter liegen.

### task.json

```json
{
  "id": "09-meine-aufgabe",
  "title": "Kurzer Titel",
  "short": "Ein Satz für die Karte – mit Dringlichkeit im Ton („wäre schön …“ / „blockiert …“)",
  "description": "Ticket-Text. Leerzeile = neuer Absatz.\n\nWas genau zu tun ist.",
  "difficulty": 2,
  "urgency": 3,
  "signal": "Textstelle, an der man die Dringlichkeit erkennt (wird bei der Tagesauswertung gezeigt)",
  "start": "start.cpp",
  "hints": ["Hinweis 1", "Hinweis 2"],
  "thresholds": { "pass": 80, "fail": 50 },
  "rules": [
    { "type": "requires_function", "name": "summe", "params": ["const std::vector<int>&"], "returns": "int",
      "weight": 1, "ok": "Funktion summe() vorhanden", "fail": "Funktion summe() fehlt" },
    { "type": "loop_bound", "in": "summe", "weight": 2, "fatal": true,
      "ok": "Schleifengrenze korrekt", "fail": "Schleifengrenze fehlerhaft" }
  ],
  "solutions": { "correct": ["loesung-1.cpp", "loesung-2.cpp"], "wrong": ["falsch-1.cpp"] }
}
```

- `difficulty` 1–5 wird auf der Karte als Sterne gezeigt. `urgency` 1–3 (niedrig/mittel/hoch) ist
  **versteckt** und wird nur für die Tagesauswertung benutzt – die Dringlichkeit muss sich aus
  `short`/`description` ergeben, es gibt kein Prioritäts-Label.
- Jede Regel hat `type`, `weight` (Standard 1), `ok`/`fail` (Text im Protokoll) und optional
  `in` (Name der Funktion oder Methode, in der gesucht wird; sonst ganzer Code).
- `"fatal": true` – schlägt diese Regel fehl, liegt das Ergebnis immer unter der Fehlergrenze
  (z. B. Off-by-one, Endlosschleife, fest eingetragenes Ergebnis).

### Regeltypen

Alle Regeln arbeiten auf dem Syntaxbaum, nicht auf Textvergleichen.

| Typ | Parameter | prüft |
|---|---|---|
| `requires_function` | `name`, `params` (Typen), `returns` | Funktion/Methode mit passender Signatur existiert (`std::`, `const`, `&` werden beim Vergleich normalisiert) |
| `loop_count` | `min`, `max`, `variants` | Anzahl Schleifen (`for`, `while`, `do`, `range_for`, `for_each`) |
| `nested_loops` | `depth`, `max`, `variants` | Verschachtelungstiefe |
| `loop_variants` | `allowed` | nur erlaubte Schleifenarten |
| `distinct_index_vars` | `min` | verschachtelte Schleifen haben verschiedene Indexvariablen |
| `loop_bound` | `loops` (`all`/`outer`/`inner`), `names`, `allow_literal`, `allow_any`, `skip_if_no_loops` | Abbruchbedingung nutzt die Größe der Daten; meldet `<=`-Off-by-one, feste Grenzen und `size_t i >= 0` (Endlosschleife) |
| `loop_direction` | `direction` (`down`/`up`) | Schleife zählt rückwärts bzw. vorwärts |
| `access_pattern` | `dims` | Zugriff `x[i][j]` mit äußerer Schleifenvariable zuerst; meldet vertauschte Indizes |
| `uses_any` | `any` (Namen), `kind` (`type`/`call`/`any`) | einer der Typen/Aufrufe/Namen kommt vor, z. B. `std::unordered_map`, `std::sort` |
| `accumulator` | `ops`, `target` (`variable`/`subscript`) | Variable wird in einer Schleife aufaddiert/verändert (`+=`, `++`, `x = x + …`, `++anzahl[x]`) |
| `returns` | `of` (`accumulator`/`variable`), `not_literal` | was zurückgegeben wird |
| `class_structure` | `name`, `private_members`, `methods`, `public_methods` | Klasse mit privaten Datenelementen und öffentlichen Methoden |
| `forbidden` | `constructs`: `goto`, `constant_return`, `empty_function`, `using_namespace_std`, `{ "call": "name" }` | verbotene Konstrukte; `constant_return` = Funktion ohne Logik, die nur einen festen Wert liefert |
| `contains` | `node` (Knotentyp), `min`, `max`, `condition_ops`, `condition_literal`, `inside`, `argument_of`, `call`, `has_child`, `catch_type` | allgemeine Suche nach Knoten, z. B. `throw_statement`, `try_statement`, `if_statement` mit `<`, Lambda als Argument von `std::sort` |
| `compare_elements` | – | Vergleich zweier Elemente desselben Containers mit verschiedenen Indizes (`text[l] != text[r]`, auch über Hilfsvariablen) |
| `multi_field_compare` | `min`, `argument_of` | Vergleichs-Lambda nutzt mindestens `min` Felder (auch `std::tie`) |
| `max_search` | – | Maximumsuche in einer Schleife (`if (x > best) best = x;` oder `std::max`) |
| `one_of` | `rules` | mindestens eine der Unterregeln erfüllt (verschiedene Lösungswege) |
| `all_of` | `rules` | alle Unterregeln erfüllt |

Knotentypen für `contains` stammen aus der tree-sitter-cpp-Grammatik (z. B. `if_statement`,
`throw_statement`, `try_statement`, `catch_clause`, `lambda_expression`, `call_expression`,
`assignment_expression`, `binary_expression`).

## Kollegen-Ereignisse

`tasks/events.json`: `kind` ist `kaffee` (mit `tip`), `meeting` (mit `"effect": { "raise_urgency": 3 }` –
die am wenigsten dringende offene Aufgabe wird hochgestuft, `{task}` im Text wird durch ihren Titel
ersetzt) oder `chat`. Nach einer bestandenen Aufgabe erscheint mit 60 % Wahrscheinlichkeit ein noch
nicht gesehenes Ereignis (höchstens zwei pro Tag, mindestens eins).

## Test & GitHub Actions

```bash
node games/devdesk/test/run-tests.mjs
```

Der Workflow `.github/workflows/devdesk-tests.yml` führt denselben Test bei jedem Push oder Pull
Request aus, der DevDesk oder den Parser betrifft. Er ist unabhängig von GitHub Pages.

## Lizenzen

Parser: web-tree-sitter und tree-sitter-cpp, MIT-Lizenz (`assets/lib/tree-sitter/LICENSE-*`).
