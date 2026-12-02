/* DevDesk – automatischer Test der Prüfregeln.
 *
 *   node games/devdesk/test/run-tests.mjs          (aus dem Repository-Wurzelordner)
 *   node games/devdesk/test/run-tests.mjs -v       (zeigt zusätzlich alle Spielzüge)
 *
 * Geprüft wird:
 *  1. Für jede Aufgabe: alle richtigen Musterlösungen bestehen, alle falschen
 *     liegen unter der Bestehensgrenze, der Startcode ist syntaktisch korrekt und
 *     besteht nicht.
 *  2. Jede Regeldatei nutzt nur bekannte Regeltypen.
 *  3. Syntaxfehler werden mit der richtigen Zeilennummer gemeldet.
 *  4. Im Projektcode wird nichts kompiliert oder ausgeführt
 *     (kein eval, new Function, child_process, g++, clang …).
 *
 * Auch hier wird Spielercode nur geparst – nie kompiliert oder ausgeführt.
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, RULE_TYPES, VERDICT_TEXT, MAX_CODE_BYTES } from '../js/engine.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEVDESK = join(HERE, '..');
const ROOT = join(DEVDESK, '..', '..');
const LIB = join(ROOT, 'assets', 'lib', 'tree-sitter');
const VERBOSE = process.argv.includes('-v');

const require = createRequire(import.meta.url);
const TreeSitter = require(join(LIB, 'tree-sitter.js'));
await TreeSitter.init();
const Cpp = await TreeSitter.Language.load(join(LIB, 'tree-sitter-cpp.wasm'));
const parser = new TreeSitter();
parser.setLanguage(Cpp);

let failures = 0, passes = 0;
const ok = (msg) => { passes++; console.log('  \x1b[32m✓\x1b[0m ' + msg); };
const bad = (msg) => { failures++; console.log('  \x1b[31m✗ ' + msg + '\x1b[0m'); };
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));

function protocol(res) {
  if (res.syntaxErrors.length) return res.syntaxErrors.map(e => `      Zeile ${e.line}: ${e.message}`).join('\n');
  return res.steps.map((s, i) => `      ${s.ok ? '✓' : '✗'} Zug ${i + 1}: ${s.text}${s.detail ? ' – ' + s.detail : ''} (${s.weight})`).join('\n');
}

/* ------------------------------------------------------------------ */
/* 1 + 2: Aufgaben                                                     */
/* ------------------------------------------------------------------ */
const index = json(join(DEVDESK, 'tasks', 'index.json'));
const taskIds = index.days.flatMap(d => d.tasks);
const folders = readdirSync(join(DEVDESK, 'tasks')).filter(f => statSync(join(DEVDESK, 'tasks', f)).isDirectory());
for (const f of folders) if (!taskIds.includes(f)) bad(`Aufgabenordner ${f} ist in keinem Arbeitstag (tasks/index.json) eingetragen`);

for (const id of taskIds) {
  const dir = join(DEVDESK, 'tasks', id);
  console.log(`\nAufgabe ${id}`);
  if (!existsSync(join(dir, 'task.json'))) { bad('task.json fehlt'); continue; }
  const task = json(join(dir, 'task.json'));
  const pass = (task.thresholds && task.thresholds.pass) || 80;

  // Pflichtfelder
  for (const k of ['title', 'short', 'description', 'difficulty', 'urgency', 'start', 'rules', 'solutions', 'hints'])
    if (task[k] === undefined) bad(`Feld „${k}“ fehlt in task.json`);
  if (!(task.difficulty >= 1 && task.difficulty <= 5)) bad('difficulty muss 1–5 sein');
  if (!(task.urgency >= 1 && task.urgency <= 3)) bad('urgency muss 1–3 sein');
  if (!Array.isArray(task.hints) || task.hints.length < 1 || task.hints.length > 2) bad('1–2 Hinweise erwartet');
  const unknown = [];
  const visit = (r) => { if (!RULE_TYPES.includes(r.type)) unknown.push(r.type); (r.rules || []).forEach(visit); };
  task.rules.forEach(visit);
  if (unknown.length) bad('Unbekannte Regeltypen: ' + unknown.join(', '));
  else ok(`${task.rules.length} Regeln, alle Regeltypen bekannt`);
  if ((task.solutions.correct || []).length < 2) bad('mindestens zwei richtige Musterlösungen erwartet');
  if ((task.solutions.wrong || []).length < 1) bad('mindestens eine falsche Lösung erwartet');

  const run = (file) => {
    const src = readFileSync(join(dir, file), 'utf8');
    if (Buffer.byteLength(src) > MAX_CODE_BYTES) bad(`${file} ist größer als ${MAX_CODE_BYTES} Byte`);
    return check(parser, src, task);
  };

  // Startcode: fehlerfrei parsbar, besteht aber nicht
  const st = run(task.start);
  if (st.syntaxErrors.length) bad(`Startcode hat Syntaxfehler:\n${protocol(st)}`);
  else if (st.score >= pass) bad(`Startcode besteht bereits (${st.score} %)`);
  else ok(`Startcode: parsbar, ${st.score} % (nicht bestanden)`);

  for (const file of task.solutions.correct) {
    const r = run(file);
    if (r.verdict === 'passed') ok(`${file}: ${r.score} % – ${VERDICT_TEXT[r.verdict]}`);
    else bad(`${file} sollte bestehen, Ergebnis ${r.score} % – ${VERDICT_TEXT[r.verdict]}\n${protocol(r)}`);
    if (VERBOSE) console.log(protocol(r));
  }
  for (const file of task.solutions.wrong) {
    const r = run(file);
    if (r.syntaxErrors.length) bad(`${file}: falsche Lösung soll syntaktisch korrekt sein (Prüfregeln testen)\n${protocol(r)}`);
    else if (r.score < pass) ok(`${file}: ${r.score} % – ${VERDICT_TEXT[r.verdict]}`);
    else bad(`${file} sollte NICHT bestehen, Ergebnis ${r.score} %\n${protocol(r)}`);
    if (VERBOSE) console.log(protocol(r));
  }
}

/* ------------------------------------------------------------------ */
/* 3: Syntaxfehler mit Zeilennummer                                     */
/* ------------------------------------------------------------------ */
console.log('\nSyntaxfehler');
const anyTask = json(join(DEVDESK, 'tasks', taskIds[0], 'task.json'));
const syntaxCases = [
  { name: 'fehlendes Semikolon', line: 4, src: '#include <vector>\nint summe(const std::vector<int>& werte) {\n    int s = 0;\n    s += werte[0]\n    return s;\n}\n' },
  { name: 'fehlende schließende Klammer )', line: 3, src: 'int summe(const std::vector<int>& werte) {\n    int s = 0;\n    for (int w : werte {\n        s += w;\n    }\n    return s;\n}\n' },
  { name: 'fehlende geschweifte Klammer }', line: 6, src: 'int summe(const std::vector<int>& werte) {\n    int s = 0;\n    for (int w : werte) {\n        s += w;\n    \n    return s;\n' },
  { name: 'Tippfehler im Ausdruck', line: 3, src: 'int summe(const std::vector<int>& werte) {\n    int s = 0;\n    s = s + * ;\n    return s;\n}\n' },
];
for (const c of syntaxCases) {
  const r = check(parser, c.src, anyTask);
  const lines = r.syntaxErrors.map(e => e.line);
  if (r.verdict !== 'syntax') bad(`${c.name}: kein Syntaxfehler erkannt`);
  else if (!lines.includes(c.line)) bad(`${c.name}: erwartet Zeile ${c.line}, gemeldet ${lines.join(', ')} (${r.syntaxErrors.map(e => e.message).join(' | ')})`);
  else ok(`${c.name}: Zeile ${c.line} – ${r.syntaxErrors.find(e => e.line === c.line).message}`);
  if (r.steps.length) bad(`${c.name}: nach Syntaxfehler dürfen keine Regeln geprüft werden`);
}
const huge = 'int x = 0;\n'.repeat(Math.ceil((MAX_CODE_BYTES + 10) / 11));
const hr = check(parser, huge, anyTask);
if (hr.tooLong && hr.verdict === 'syntax') ok(`Code über ${MAX_CODE_BYTES / 1024} KB wird abgelehnt`);
else bad('Größenbegrenzung greift nicht');

/* ------------------------------------------------------------------ */
/* 4: Nichts wird kompiliert oder ausgeführt                            */
/* ------------------------------------------------------------------ */
console.log('\nKeine Code-Ausführung im Projekt');
const FORBIDDEN = [
  [/\beval\s*\(/, 'eval('],
  [/new\s+Function\s*\(/, 'new Function('],
  [/child_process/, 'child_process'],
  [/\bexecSync\b|\bspawnSync\b/, 'exec/spawn'],
  [/["'`][^"'`\n]*\b(g\+\+|gcc|clang\+\+|clang|cl\.exe)\b[^"'`\n]*["'`]/, 'Compiler-Aufruf (g++/gcc/clang)'],
  [/\bemcc\b|emscripten/i, 'Emscripten'],
  [/WebAssembly\.(compile|instantiate)\s*\(/, 'eigener WebAssembly-Compileraufruf'],
  [/setTimeout\s*\(\s*['"`]|setInterval\s*\(\s*['"`]/, 'setTimeout/setInterval mit Text'],
];
const SKIP_DIRS = new Set(['.git', 'node_modules', 'lib']); // assets/lib = fremde Bibliotheken (Parser, Three.js)
const SELF = fileURLToPath(import.meta.url);
const scanned = [];
(function scan(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const s = statSync(p);
    if (s.isDirectory()) { if (!SKIP_DIRS.has(name)) scan(p); continue; }
    if (!/\.(m?js|html)$/.test(name) || p === SELF) continue;
    scanned.push(p);
    const text = readFileSync(p, 'utf8');
    for (const [re, label] of FORBIDDEN) if (re.test(text)) bad(`${relative(ROOT, p).split(sep).join('/')}: verbotenes Muster „${label}“`);
  }
})(ROOT);
const devdeskFiles = scanned.filter(p => p.startsWith(DEVDESK));
if (devdeskFiles.length) ok(`${scanned.length} Projektdateien geprüft (davon ${devdeskFiles.length} DevDesk) – kein eval, kein Compiler, keine Ausführung`);
else bad('DevDesk-Dateien wurden nicht gefunden');

console.log(`\n${passes} bestanden, ${failures} fehlgeschlagen`);
process.exit(failures ? 1 : 0);
