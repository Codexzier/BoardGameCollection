/* DevDesk – C++  ·  Oberfläche und Spielablauf.
 *
 * Spielercode wird hier ausschließlich als Text behandelt:
 *  - Länge begrenzt (10 KB),
 *  - angezeigt nur über textContent (escaped),
 *  - geprüft nur über den Syntaxbaum (engine.js) – nie kompiliert, nie ausgeführt.
 */
import { check, VERDICT_TEXT, MAX_CODE_BYTES, byteLength } from './engine.js';
import { createEditor } from './editor.js';
import { openStore, exportAll, importAll } from './store.js';
import { lineChart } from './charts.js';

const LIB = new URL('../../../assets/lib/tree-sitter/', import.meta.url).href;
const TASKS = new URL('../tasks/', import.meta.url).href;
const IDLE_MS = 5 * 60 * 1000;          // ohne Eingabe länger als 5 min → Zeit pausiert
const EVENT_CHANCE = 0.6;

const $ = (s, el = document) => el.querySelector(s);
/** DOM bauen – Texte immer als Textknoten, nie als HTML */
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'hidden' || k === 'disabled' || k === 'title') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const fmtDur = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return hh ? `${hh}:${p(mm)}:${p(ss)} h` : `${mm}:${p(ss)} min`;
};
const fmtDate = (t) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const cpm = (a) => (a.typingMs > 3000 ? Math.round(a.typedChars / (a.typingMs / 60000)) : null);
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const URGENCY_TEXT = { 1: 'niedrig', 2: 'mittel', 3: 'hoch' };

const S = {
  store: null, parser: null,
  days: [], tasks: new Map(), events: [],
  run: null, attempts: [],
  taskId: null, attempt: null,
  view: 'work',
  lastActivity: Date.now(),
  editor: null,
  statTask: null,
};

/* ================================================================== */
/* Laden                                                               */
/* ================================================================== */
async function loadJSON(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}
async function loadText(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
}
async function loadContent() {
  const index = await loadJSON(TASKS + 'index.json');
  S.days = index.days;
  const ids = S.days.flatMap(d => d.tasks);
  await Promise.all(ids.map(async (id) => {
    const t = await loadJSON(TASKS + id + '/task.json');
    t.startCode = await loadText(TASKS + id + '/' + t.start);
    t.dayId = S.days.find(d => d.tasks.includes(id)).id;
    S.tasks.set(id, t);
  }));
  try { S.events = (await loadJSON(TASKS + 'events.json')).events || []; } catch (_) { S.events = []; }
}
async function loadParser() {
  /* global TreeSitter */
  if (typeof TreeSitter === 'undefined') throw new Error('Parser-Bibliothek nicht geladen');
  await TreeSitter.init({ locateFile: (f) => LIB + f });
  const lang = await TreeSitter.Language.load(LIB + 'tree-sitter-cpp.wasm');
  const p = new TreeSitter();
  p.setLanguage(lang);
  return p;
}

/* ================================================================== */
/* Speichern                                                           */
/* ================================================================== */
const saveAttempt = async (a) => { const id = await S.store.put('attempts', a); if (a.id == null) a.id = id; return a; };
const saveRun = async (r) => { const id = await S.store.put('days', r); if (r.id == null) r.id = id; return r; };
const saveState = () => S.store.put('kv', { k: 'state', runId: S.run && S.run.id, taskId: S.taskId, view: S.view, statTask: S.statTask });
let draftTimer = 0;
const saveDraftSoon = () => { clearTimeout(draftTimer); draftTimer = setTimeout(() => S.attempt && saveAttempt(S.attempt), 600); };

/* ================================================================== */
/* Arbeitstag & Versuche                                               */
/* ================================================================== */
const dayOf = (dayId) => S.days.find(d => d.id === dayId);
const runAttempts = (run = S.run) => S.attempts.filter(a => a.dayRunId === run.id);
const latestAttempt = (taskId, run = S.run) => runAttempts(run).filter(a => a.taskId === taskId).sort((a, b) => b.id - a.id)[0] || null;
const isDone = (taskId, run = S.run) => run.order.includes(taskId);
const baseUrgency = (taskId) => S.tasks.get(taskId).urgency;
const effUrgency = (taskId, run = S.run) => (run.overrides && run.overrides[taskId] ? run.overrides[taskId].urgency : baseUrgency(taskId));

async function startRun(dayId) {
  const run = { dayId, startedAt: Date.now(), endedAt: null, activeMs: 0, status: 'running', order: [], overrides: {}, eventsSeen: [] };
  await saveRun(run);
  S.run = run;
  S.taskId = null; S.attempt = null;
  await saveState();
  return run;
}
async function switchDay(dayId) {
  if (S.run && S.run.dayId === dayId) return;
  const runs = (await S.store.getAll('days')).filter(r => r.dayId === dayId).sort((a, b) => b.id - a.id);
  const resume = runs.find(r => r.status === 'running') || runs.find(r => r.status === 'finished');
  if (resume) { S.run = resume; S.taskId = null; S.attempt = null; await saveState(); }
  else await startRun(dayId);
  renderAll();
}
async function restartDay() {
  const d = dayOf(S.run.dayId);
  if (!confirm(`${d.name} neu starten?\n\nAlle Aufgaben beginnen wieder mit dem Startcode. Deine bisherigen Versuche bleiben in der Statistik erhalten.`)) return;
  if (S.run.status === 'running') { S.run.status = 'abandoned'; S.run.endedAt = Date.now(); await saveRun(S.run); }
  for (const a of runAttempts()) if (a.status === 'open') { a.status = 'abandoned'; await saveAttempt(a); }
  await startRun(S.run.dayId);
  renderAll();
}

function selectTask(taskId) {
  S.taskId = taskId;
  S.attempt = latestAttempt(taskId);
  saveState();
  renderBoard();
  renderTask();
  renderOutput();
  if (S.pendingEvent) { S.pendingEvent = false; setTimeout(triggerEvent, 250); }
}
async function beginAttempt() {
  const t = S.tasks.get(S.taskId);
  const a = {
    taskId: t.id, dayRunId: S.run.id, dayId: S.run.dayId, startedAt: Date.now(), finishedAt: null, activeMs: 0,
    checks: 0, syntaxChecks: 0, belowPassChecks: 0, hintsUsed: 0, scoreAtPass: null, bestScore: 0, lastScore: 0,
    status: 'open', typedChars: 0, typingMs: 0, code: t.startCode, lastResult: null,
  };
  await saveAttempt(a);
  S.attempts.push(a);
  S.attempt = a;
  S.lastActivity = Date.now();
  renderBoard(); renderTask(); renderOutput();
  S.editor.focus();
}

/* ================================================================== */
/* Prüfen                                                              */
/* ================================================================== */
async function runCheck() {
  const a = S.attempt;
  if (!a || a.status !== 'open' || !S.parser) return;
  const t = S.tasks.get(a.taskId);
  const code = S.editor.value;
  a.code = code.slice(0, MAX_CODE_BYTES);
  const res = check(S.parser, code, t);
  a.checks++;
  if (res.verdict === 'syntax') a.syntaxChecks++;
  else if (res.score < res.thresholds.pass) a.belowPassChecks++;
  a.lastScore = res.score;
  a.bestScore = Math.max(a.bestScore || 0, res.score);
  a.lastResult = { at: Date.now(), n: a.checks, syntaxErrors: res.syntaxErrors, steps: res.steps, score: res.score, verdict: res.verdict, thresholds: res.thresholds };
  let justPassed = false;
  if (res.verdict === 'passed') {
    a.status = 'passed'; a.scoreAtPass = res.score; a.finishedAt = Date.now();
    if (!S.run.order.includes(a.taskId) && S.run.status === 'running') { S.run.order.push(a.taskId); justPassed = true; }
    await saveRun(S.run);
  }
  await saveAttempt(a);
  S.editor.setErrors(res.syntaxErrors.map(e => e.line));
  renderBoard(); renderTask(); renderOutput(true);
  if (justPassed) afterPass();
}

function afterPass() {
  const day = dayOf(S.run.dayId);
  const allDone = day.tasks.every(id => isDone(id));
  if (allDone) { finishDay(); return; }
  const seen = S.run.eventsSeen.length;
  if (seen >= 2) return;                                // höchstens zwei Ereignisse pro Tag
  const left = day.tasks.filter(id => !isDone(id)).length;
  const force = left === 1 && seen === 0;               // pro Tag mindestens ein Ereignis
  if (force || Math.random() < EVENT_CHANCE) { S.pendingEvent = true; setTimeout(maybeShowEvent, 900); }
}
/* Ereignis nicht mitten ins Tippen setzen: sonst beim nächsten Wechsel der Aufgabe zeigen */
function maybeShowEvent() {
  if (!S.pendingEvent || (S.attempt && S.attempt.status === 'open')) return;
  S.pendingEvent = false;
  triggerEvent();
}

/* ================================================================== */
/* Kollegen-Ereignisse                                                 */
/* ================================================================== */
async function triggerEvent() {
  const day = dayOf(S.run.dayId);
  const open = day.tasks.filter(id => !isDone(id));
  const candidates = S.events.filter(e => !S.run.eventsSeen.includes(e.id)).filter(e => {
    if (e.effect && e.effect.raise_urgency) return open.some(id => effUrgency(id) < e.effect.raise_urgency);
    return true;
  });
  if (!candidates.length) return;
  const ev = candidates[Math.floor(Math.random() * candidates.length)];
  let target = null;
  if (ev.effect && ev.effect.raise_urgency) {
    const pool = open.filter(id => effUrgency(id) < ev.effect.raise_urgency);
    const min = Math.min(...pool.map(id => effUrgency(id)));
    const lows = pool.filter(id => effUrgency(id) === min);
    target = lows[Math.floor(Math.random() * lows.length)];
    S.run.overrides[target] = { urgency: ev.effect.raise_urgency, afterDone: S.run.order.length };
  }
  S.run.eventsSeen.push(ev.id);
  await saveRun(S.run);
  renderBoard(); renderTask();
  showEvent(ev, target);
}
function showEvent(ev, target) {
  const dlg = $('#dlgEvent');
  const title = target ? S.tasks.get(target).title : '';
  const icon = { kaffee: '☕', meeting: '👥', chat: '💬' }[ev.kind] || '•';
  const body = h('div', { class: 'evt' },
    h('div', { class: 'evt-head' }, h('span', { class: 'evt-icon', 'aria-hidden': 'true', text: icon }), h('div', null, h('div', { class: 'evt-title', text: ev.title }), h('div', { class: 'evt-person', text: ev.person }))),
    h('div', { class: 'evt-lines' }, (ev.lines || []).map(l => h('p', { text: l.replace('{task}', title) }))),
    ev.tip ? h('div', { class: 'evt-tip' }, h('b', { text: 'C++-Tipp: ' }), ev.tip) : null,
    target ? h('div', { class: 'evt-note', text: `Notiz auf der Karte „${title}“ ergänzt.` }) : null,
    h('div', { class: 'dlg-actions' }, h('button', { class: 'btn primary', onclick: () => dlg.close(), text: 'Weiter arbeiten' })));
  dlg.replaceChildren(body);
  dlg.showModal();
}

/* ================================================================== */
/* Tagesabschluss & Prioritäten                                        */
/* ================================================================== */
/** Wurden dringendere Aufgaben vor weniger dringenden erledigt? Paarvergleich in Erledigungsreihenfolge. */
function priorityEval(run) {
  const day = dayOf(run.dayId);
  const pos = (id) => { const i = run.order.indexOf(id); return i < 0 ? Infinity : i; };
  // Dringlichkeit, wie sie zum Zeitpunkt der Entscheidung bekannt war
  const urgAt = (id, i) => { const o = run.overrides && run.overrides[id]; return o && o.afterDone <= i ? o.urgency : baseUrgency(id); };
  let good = 0, bad = 0;
  const mistakes = [];
  for (const a of day.tasks) for (const b of day.tasks) {
    if (!(pos(a) < pos(b))) continue;
    const i = pos(a), ua = urgAt(a, i), ub = urgAt(b, i);
    if (ua === ub) continue;
    if (ua > ub) good++; else { bad++; mistakes.push([a, b]); }
  }
  const total = good + bad;
  const ratio = total ? good / total : 1;
  const rating = ratio >= 0.85 ? 'erkannt' : ratio >= 0.5 ? 'teilweise erkannt' : 'nicht erkannt';
  return { good, bad, total, ratio, rating, mistakes };
}

async function finishDay() {
  S.run.status = 'finished';
  S.run.endedAt = Date.now();
  await saveRun(S.run);
  renderAll();
  setTimeout(() => showDayEnd(S.run), 700);
}
function showDayEnd(run) {
  const dlg = $('#dlgDay');
  const day = dayOf(run.dayId);
  const atts = S.attempts.filter(a => a.dayRunId === run.id);
  const pe = priorityEval(run);
  const sum = (k) => atts.reduce((s, a) => s + (a[k] || 0), 0);
  const idx = S.days.findIndex(d => d.id === run.dayId);
  const next = S.days[idx + 1];
  const cls = pe.rating === 'erkannt' ? 'ok' : pe.rating === 'teilweise erkannt' ? 'warn' : 'bad';
  const body = h('div', { class: 'dayend' },
    h('h2', { text: `Feierabend – ${day.name} abgeschlossen` }),
    h('div', { class: 'kpis' },
      kpi('Arbeitszeit', fmtDur(run.activeMs)), kpi('Prüfläufe', sum('checks')), kpi('mit Syntaxfehler', sum('syntaxChecks')), kpi('Hinweise', sum('hintsUsed'))),
    h('h3', { text: 'Prioritäten' }),
    h('p', { class: 'prio ' + cls }, h('b', { text: `Dringlichkeit ${pe.rating}` }),
      pe.total ? ` – ${pe.good} von ${pe.total} Entscheidungen in sinnvoller Reihenfolge.` : ' – alle Aufgaben waren gleich dringend.'),
    h('ol', { class: 'order' }, run.order.map(id => {
      const t = S.tasks.get(id);
      const ov = run.overrides && run.overrides[id];
      return h('li', null, h('b', { text: t.title }), ` – Dringlichkeit ${URGENCY_TEXT[effUrgency(id, run)]}`,
        h('span', { class: 'sig', text: ov ? ` („im Meeting vorgezogen“, vorher: „${t.signal}“)` : ` („${t.signal}“)` }));
    })),
    pe.mistakes.length ? h('p', { class: 'muted', text: 'Besser früher: ' + [...new Set(pe.mistakes.map(m => S.tasks.get(m[1]).title))].map(x => `„${x}“`).join(', ') + ' – die Beschreibung klang dringender.' }) : null,
    h('div', { class: 'dlg-actions' },
      h('button', { class: 'btn', text: 'Statistik ansehen', onclick: () => { dlg.close(); setView('stats'); } }),
      h('button', { class: 'btn', text: 'Tag wiederholen', onclick: async () => { dlg.close(); await startRun(run.dayId); renderAll(); } }),
      next ? h('button', { class: 'btn primary', text: `Weiter mit ${next.name}`, onclick: async () => { dlg.close(); await switchDay(next.id); } })
        : h('button', { class: 'btn primary', text: 'Schließen', onclick: () => dlg.close() })));
  dlg.replaceChildren(body);
  dlg.showModal();
}
/** wie replaceChildren, aber leere Einträge (null/false) werden übersprungen */
const fill = (el, ...nodes) => el.replaceChildren(...nodes.flat().filter(n => n != null && n !== false));
const kpi = (label, value) => h('div', { class: 'kpi' }, h('div', { class: 'kpi-v', text: String(value) }), h('div', { class: 'kpi-l', text: label }));

/* ================================================================== */
/* Darstellung: Kopfzeile, Board                                       */
/* ================================================================== */
function renderAll() {
  renderHeader(); renderBoard(); renderTask(); renderOutput();
  if (S.view === 'stats') renderStats();
}
function renderHeader() {
  const sel = $('#daySel');
  sel.replaceChildren(...S.days.map(d => h('button', { class: 'daybtn' + (S.run && S.run.dayId === d.id ? ' on' : ''), text: d.name, onclick: () => switchDay(d.id) })));
  updateClock();
  for (const b of document.querySelectorAll('.tabs button')) b.classList.toggle('on', b.dataset.view === S.view);
}
function updateClock() {
  if (!S.run) return;
  const st = S.run.status === 'finished' ? ' · Feierabend' : S.run.status === 'abandoned' ? ' · abgebrochen' : '';
  $('#clock').textContent = `Arbeitszeit ${fmtDur(S.run.activeMs)}${st}`;
  if (S.attempt && S.attempt.status === 'open') $('#mTime') && ($('#mTime').textContent = fmtDur(S.attempt.activeMs));
}

function renderBoard() {
  const day = dayOf(S.run.dayId);
  $('#boardTitle').textContent = `${day.name} · ${S.run.order.length}/${day.tasks.length} erledigt`;
  const cards = day.tasks.map((id, i) => {
    const t = S.tasks.get(id);
    const a = latestAttempt(id);
    const done = isDone(id);
    const st = a && a.status === 'open' ? 'work' : done ? 'done' : 'open';
    const stText = { open: 'offen', work: done ? 'in Arbeit (Wiederholung)' : 'in Arbeit', done: 'erledigt' }[st];
    const ov = S.run.overrides && S.run.overrides[id];
    return h('button', { class: `card st-${st}${S.taskId === id ? ' sel' : ''}`, onclick: () => selectTask(id), 'aria-pressed': S.taskId === id ? 'true' : 'false' },
      h('div', { class: 'c-top' }, h('span', { class: 'c-no', text: '#' + String(i + 1).padStart(2, '0') }), h('span', { class: 'c-diff', title: `Schwierigkeit ${t.difficulty} von 5`, text: stars(t.difficulty) })),
      h('div', { class: 'c-title', text: t.title }),
      h('div', { class: 'c-short', text: t.short }),
      ov ? h('div', { class: 'c-note', text: 'Nachtrag aus dem Meeting: für heute einem Großkunden zugesagt – bitte vorziehen.' }) : null,
      h('div', { class: 'c-status' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), stText));
  });
  $('#cards').replaceChildren(...cards);
}

/* ================================================================== */
/* Aufgabe + Editor                                                    */
/* ================================================================== */
function renderTask() {
  const info = $('#taskInfo');
  const t = S.taskId && S.tasks.get(S.taskId);
  const a = S.attempt;
  if (!t) {
    info.replaceChildren(h('div', { class: 'welcome' },
      h('h2', { text: 'Guten Morgen!' }),
      h('p', { text: 'Links liegen die Tickets für heute. Lies die Beschreibungen genau: Manche Aufgaben sind dringender als andere – die Reihenfolge wählst du selbst. Am Ende des Tages siehst du, ob du die dringenden zuerst erledigt hast.' }),
      h('p', { text: 'Dein Code wird nicht kompiliert und nicht ausgeführt. „Prüfen“ liest ihn als Syntaxbaum und vergleicht ihn mit den Prüfregeln der Aufgabe.' })));
    S.editor.value = '';
    S.editor.readOnly = true;
    S.editor.setErrors([]);
    updateToolbar();
    return;
  }
  const ov = S.run.overrides && S.run.overrides[t.id];
  const hints = a ? t.hints.slice(0, a.hintsUsed) : [];
  fill(info,
    h('div', { class: 't-head' }, h('h2', { text: t.title }), h('span', { class: 'c-diff', title: `Schwierigkeit ${t.difficulty} von 5`, text: stars(t.difficulty) })),
    h('div', { class: 't-desc' }, t.description.split('\n').filter(Boolean).map(p => h('p', { text: p }))),
    ov ? h('p', { class: 't-note', text: 'Nachtrag aus dem Meeting: Wurde einem Großkunden für heute zugesagt – bitte vorziehen.' }) : null,
    hints.length ? h('div', { class: 't-hints' }, hints.map((x, i) => h('div', { class: 'hint' }, h('b', { text: `Hinweis ${i + 1}: ` }), x))) : null,
    !a ? h('div', { class: 't-start' }, h('button', { class: 'btn primary', text: '▶ Aufgabe beginnen', onclick: beginAttempt }), h('span', { class: 'muted', text: ' Die Zeit läuft ab dem Beginnen.' })) : null,
    a && a.status === 'passed' ? h('div', { class: 't-done' }, h('span', { text: `✓ Erledigt mit ${a.scoreAtPass} % in ${fmtDur(a.activeMs)}. ` }), h('button', { class: 'btn', text: 'Aufgabe wiederholen', onclick: beginAttempt })) : null,
    a && a.status === 'abandoned' ? h('div', { class: 't-done' }, h('span', { text: 'Versuch abgebrochen. ' }), h('button', { class: 'btn', text: 'Neu beginnen', onclick: beginAttempt })) : null,
  );
  const code = a ? a.code : t.startCode;
  if (S.editor.value !== code) S.editor.value = code;
  S.editor.readOnly = !a || a.status !== 'open';
  const errs = a && a.lastResult && a.status === 'open' ? a.lastResult.syntaxErrors.map(e => e.line) : [];
  S.editor.setErrors(errs);
  updateToolbar();
}
function updateToolbar() {
  const t = S.taskId && S.tasks.get(S.taskId);
  const a = S.attempt;
  const open = !!(a && a.status === 'open');
  $('#btnCheck').disabled = !open || !S.parser;
  $('#btnReset').disabled = !open;
  const hb = $('#btnHint');
  const used = a ? a.hintsUsed : 0, max = t ? t.hints.length : 0;
  hb.disabled = !open || used >= max;
  hb.textContent = `Hinweis (${used}/${max})`;
  const bytes = byteLength(S.editor.value);
  const el = $('#bytes');
  el.textContent = `${(bytes / 1024).toFixed(1).replace('.', ',')} / ${MAX_CODE_BYTES / 1024} KB`;
  el.classList.toggle('over', bytes > MAX_CODE_BYTES);
}

/* ================================================================== */
/* Ausgabe                                                             */
/* ================================================================== */
function renderOutput(fresh = false) {
  const out = $('#out');
  const a = S.attempt;
  const t = S.taskId && S.tasks.get(S.taskId);
  const lines = [];
  if (!S.parser) lines.push(h('div', { class: 'o-muted', text: S.parserError ? 'Parser konnte nicht geladen werden: ' + S.parserError : 'Parser wird geladen …' }));
  if (!t) lines.push(h('div', { class: 'o-muted', text: 'Wähle links eine Aufgabe aus.' }));
  else if (!a) lines.push(h('div', { class: 'o-muted', text: 'Aufgabe noch nicht begonnen.' }));
  else if (!a.lastResult) lines.push(h('div', { class: 'o-muted', text: 'Noch nicht geprüft. „Prüfen“ (Strg+Enter) analysiert deinen Code.' }));
  else {
    const r = a.lastResult;
    lines.push(h('div', { class: 'o-cmd', text: `$ prüfe ${t.id}.cpp   (Prüflauf ${r.n})` }));
    if (r.verdict === 'syntax') {
      lines.push(h('div', { class: 'o-head bad', text: `Syntaxprüfung: ${r.syntaxErrors.length} Fehler` }));
      for (const e of r.syntaxErrors) {
        lines.push(h('button', { class: 'o-line bad link', onclick: () => S.editor.gotoLine(e.line) }, h('span', { class: 'ln', text: `Zeile ${e.line}` }), ' ', e.message));
      }
      lines.push(h('div', { class: 'o-muted', text: 'Prüfung abgebrochen – erst die Syntax korrigieren, dann werden die Prüfregeln angewendet.' }));
    } else {
      lines.push(h('div', { class: 'o-head ok', text: 'Syntaxprüfung: keine Fehler' }));
      lines.push(h('div', { class: 'o-head', text: 'Prüfregeln (Spielzüge):' }));
      r.steps.forEach((s, i) => {
        lines.push(h('div', { class: 'o-line ' + (s.ok ? 'ok' : 'bad') },
          h('span', { class: 'mark', text: s.ok ? '✓' : '✗' }), ` Zug ${i + 1}: `, s.text,
          s.detail ? h('div', { class: 'o-detail', text: s.detail }) : null));
      });
    }
    if (r.verdict !== 'syntax') lines.push(scoreBar(r));
    lines.push(h('div', { class: 'o-verdict v-' + r.verdict, text: `${VERDICT_TEXT[r.verdict]}${r.verdict === 'syntax' ? '' : ` (${r.score} %)`}` }));
  }
  out.replaceChildren(...lines);
  if (fresh) { out.scrollTop = 0; out.classList.remove('flash'); void out.offsetWidth; out.classList.add('flash'); }
  renderMetrics();
}
function scoreBar(r) {
  const bar = h('div', { class: 'score', role: 'img', 'aria-label': `Ergebnis ${r.score} Prozent, bestanden ab ${r.thresholds.pass} Prozent` },
    h('div', { class: 'score-fill v-' + r.verdict, style: `width:${r.score}%` }),
    h('div', { class: 'score-mark', style: `left:${r.thresholds.fail}%`, title: `Fehlergrenze ${r.thresholds.fail} %` }),
    h('div', { class: 'score-mark pass', style: `left:${r.thresholds.pass}%`, title: `Bestanden ab ${r.thresholds.pass} %` }));
  return h('div', { class: 'score-wrap' }, bar, h('div', { class: 'score-legend' }, h('span', { text: `${r.score} %` }), h('span', { class: 'muted', text: `bestanden ab ${r.thresholds.pass} % · unter ${r.thresholds.fail} % fehlerhaft` })));
}
function renderMetrics() {
  const m = $('#metrics');
  const a = S.attempt;
  if (!a) { m.replaceChildren(); return; }
  const c = cpm(a);
  const row = (l, v, id, cls) => h('div', { class: 'm-row' + (cls ? ' ' + cls : '') }, h('span', { text: l }), h('b', { id, text: String(v) }));
  m.replaceChildren(
    h('div', { class: 'pane-head', text: a.status === 'passed' ? 'DIESER VERSUCH · BESTANDEN' : 'DIESER VERSUCH' }),
    row('Zeit', fmtDur(a.activeMs), 'mTime'),
    row('Prüfläufe', a.checks),
    row('davon mit Syntaxfehler', a.syntaxChecks),
    row('davon unter Bestehensgrenze', a.belowPassChecks),
    row('Hinweise genutzt', a.hintsUsed),
    row('Ergebnis', a.status === 'passed' ? `${a.scoreAtPass} %` : a.checks ? `${a.lastScore} % (bestes ${a.bestScore} %)` : '–'),
    row('Tippgeschwindigkeit', c == null ? '–' : `${c} Zeichen/min`, null, 'unscored'),
    h('div', { class: 'm-foot', text: 'Tippgeschwindigkeit wird nur aufgezeichnet, nicht bewertet.' }));
}

/* ================================================================== */
/* Statistik                                                            */
/* ================================================================== */
function setView(v) {
  S.view = v;
  $('#work').hidden = v !== 'work';
  $('#stats').hidden = v !== 'stats';
  renderHeader();
  if (v === 'stats') renderStats();
  saveState();
}
async function renderStats() {
  const all = (await S.store.getAll('attempts')).sort((a, b) => a.id - b.id);
  const runs = (await S.store.getAll('days')).sort((a, b) => a.id - b.id);
  const ids = S.days.flatMap(d => d.tasks);
  if (S.statTask == null) S.statTask = S.taskId || ids[0];   // '' = alle Aufgaben
  const sel = $('#statTask');
  sel.replaceChildren(h('option', { value: '', text: 'Alle Aufgaben' }), ...ids.map(id => h('option', { value: id, text: `${id.slice(0, 2)} · ${S.tasks.get(id).title}` })));
  sel.value = S.statTask;

  // Diagramme je Aufgabe
  const charts = $('#charts');
  if (!S.statTask) {
    charts.replaceChildren(h('div', { class: 'o-muted', text: 'Wähle eine Aufgabe, um den Verlauf über die Versuche zu sehen.' }));
  } else {
    const list = all.filter(a => a.taskId === S.statTask && a.status !== 'abandoned' || (a.taskId === S.statTask && a.checks > 0));
    const pts = (fn) => list.map((a, i) => ({ x: i + 1, y: fn(a), label: `${fmtDate(a.startedAt)} · ${a.status === 'passed' ? 'bestanden' : a.status === 'open' ? 'in Arbeit' : 'abgebrochen'}` }));
    const boxes = [0, 1, 2, 3].map(() => h('div'));
    charts.replaceChildren(...boxes);
    const mmss = (min) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    lineChart(boxes[0], { title: 'Zeit bis Bestehen (min:s)', points: pts(a => (a.status === 'passed' ? a.activeMs / 60000 : null)), fmt: mmss });
    lineChart(boxes[1], { title: 'Prüfläufe mit Syntaxfehler', points: pts(a => a.syntaxChecks), fmt: (v) => String(Math.round(v)), integer: true });
    lineChart(boxes[2], { title: 'Prüfläufe bis Bestehen', points: pts(a => a.checks), fmt: (v) => String(Math.round(v)), integer: true });
    lineChart(boxes[3], { title: 'Ergebnis (%)', points: pts(a => (a.status === 'passed' ? a.scoreAtPass : a.checks ? a.bestScore : null)), yMax: 100, fmt: (v) => String(Math.round(v)), unit: '' });
  }

  // Tabelle aller Versuche
  const rows = all.filter(a => !S.statTask || a.taskId === S.statTask).reverse();
  const tbody = rows.map(a => {
    const c = cpm(a);
    return h('tr', null,
      h('td', { text: '#' + a.id }), h('td', { text: S.tasks.get(a.taskId) ? S.tasks.get(a.taskId).title : a.taskId }),
      h('td', { text: fmtDate(a.startedAt) }), h('td', { text: dayOf(a.dayId) ? dayOf(a.dayId).name.replace('Arbeitstag', 'Tag') : a.dayId }),
      h('td', { class: 'st-' + a.status, text: a.status === 'passed' ? 'bestanden' : a.status === 'open' ? 'in Arbeit' : 'abgebrochen' }),
      h('td', { class: 'num', text: fmtDur(a.activeMs) }), h('td', { class: 'num', text: a.checks }), h('td', { class: 'num', text: a.syntaxChecks }),
      h('td', { class: 'num', text: a.belowPassChecks }), h('td', { class: 'num', text: a.hintsUsed }),
      h('td', { class: 'num', text: a.status === 'passed' ? a.scoreAtPass + ' %' : a.checks ? a.bestScore + ' %' : '–' }),
      h('td', { class: 'num unscored', text: c == null ? '–' : c }));
  });
  $('#attemptTable').replaceChildren(
    h('thead', null, h('tr', null, ['Nr.', 'Aufgabe', 'Beginn', 'Tag', 'Status', 'Zeit', 'Prüfläufe', 'Syntaxfehler', 'unter Grenze', 'Hinweise', 'Ergebnis', 'Zeichen/min*'].map((x, i) => h('th', { class: i >= 5 ? 'num' : null, text: x })))),
    h('tbody', null, tbody.length ? tbody : h('tr', null, h('td', { colspan: '12', class: 'o-muted', text: 'Noch keine Versuche.' }))));

  // Arbeitstage
  const dayRows = runs.slice().reverse().map(r => {
    const day = dayOf(r.dayId);
    const pe = priorityEval(r);
    const total = day ? day.tasks.length : 4;
    return h('tr', null,
      h('td', { text: day ? day.name : r.dayId }), h('td', { text: fmtDate(r.startedAt) }),
      h('td', { class: 'st-' + r.status, text: { running: 'läuft', finished: 'abgeschlossen', abandoned: 'neu gestartet' }[r.status] || r.status }),
      h('td', { class: 'num', text: fmtDur(r.activeMs) }), h('td', { class: 'num', text: `${r.order.length}/${total}` }),
      h('td', { text: r.order.map(id => id.slice(0, 2)).join(' → ') || '–' }),
      h('td', { class: 'prio-cell ' + (r.order.length < 2 ? '' : pe.rating === 'erkannt' ? 'ok' : pe.rating === 'teilweise erkannt' ? 'warn' : 'bad'), text: r.order.length < 2 ? '–' : `${pe.rating} (${pe.good}/${pe.total})` }));
  });
  $('#dayTable').replaceChildren(
    h('thead', null, h('tr', null, ['Arbeitstag', 'Beginn', 'Status', 'Gesamtzeit', 'Erledigt', 'Reihenfolge', 'Prioritäten'].map((x, i) => h('th', { class: i === 3 || i === 4 ? 'num' : null, text: x })))),
    h('tbody', null, dayRows.length ? dayRows : h('tr', null, h('td', { colspan: '7', class: 'o-muted', text: 'Noch keine Arbeitstage.' }))));
}

/* ================================================================== */
/* Zeitmessung                                                          */
/* ================================================================== */
let ticks = 0;
function tick() {
  const active = document.visibilityState === 'visible' && Date.now() - S.lastActivity < IDLE_MS;
  if (!active || !S.run) return;
  const runActive = S.run.status === 'running';
  const attActive = S.view === 'work' && S.attempt && S.attempt.status === 'open';
  if (runActive) S.run.activeMs += 1000;
  if (attActive) S.attempt.activeMs += 1000;
  if (!runActive && !attActive) return;
  updateClock();
  if (++ticks % 10 === 0) { if (runActive) saveRun(S.run); if (attActive) saveAttempt(S.attempt); }
}

/* ================================================================== */
/* Export / Import                                                      */
/* ================================================================== */
async function doExport() {
  const data = await exportAll(S.store);
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = h('a', { href: url, download: `devdesk-${new Date().toISOString().slice(0, 10)}.json` });
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function doImport(file) {
  if (!file) return;
  if (!confirm('Import ersetzt alle gespeicherten Versuche und Arbeitstage in diesem Browser. Fortfahren?')) return;
  try {
    const text = await file.text();
    const n = await importAll(S.store, text);
    alert(`Importiert: ${n.attempts} Versuche, ${n.days} Arbeitstage.`);
    await boot(true);
  } catch (e) { alert('Import fehlgeschlagen: ' + e.message); }
}

/* ================================================================== */
/* Start                                                                */
/* ================================================================== */
async function boot(reload = false) {
  S.attempts = await S.store.getAll('attempts');
  const state = (await S.store.get('kv', 'state')) || {};
  const runs = await S.store.getAll('days');
  S.run = runs.find(r => r.id === state.runId) || runs.filter(r => r.status === 'running').sort((a, b) => b.id - a.id)[0] || null;
  if (!S.run || !dayOf(S.run.dayId)) await startRun(S.days[0].id);
  S.taskId = state.taskId && dayOf(S.run.dayId).tasks.includes(state.taskId) ? state.taskId : null;
  S.attempt = S.taskId ? latestAttempt(S.taskId) : null;
  S.statTask = state.statTask == null ? null : state.statTask;
  setView(reload ? 'work' : state.view === 'stats' ? 'stats' : 'work');
  renderAll();
}

async function main() {
  S.editor = createEditor($('#editor'), {
    maxLength: MAX_CODE_BYTES,
    onInput: (v) => {
      if (S.attempt && S.attempt.status === 'open') { S.attempt.code = v.slice(0, MAX_CODE_BYTES); saveDraftSoon(); }
      updateToolbar();
    },
    onTyping: (n, gap) => { if (S.attempt && S.attempt.status === 'open') { S.attempt.typedChars += n; S.attempt.typingMs += gap; } },
    onSubmit: runCheck,
  });
  for (const ev of ['keydown', 'pointerdown', 'pointermove', 'wheel']) addEventListener(ev, () => { S.lastActivity = Date.now(); }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { if (S.run) saveRun(S.run); if (S.attempt) saveAttempt(S.attempt); } });

  $('#btnCheck').addEventListener('click', runCheck);
  $('#btnHint').addEventListener('click', async () => {
    const a = S.attempt, t = S.tasks.get(S.taskId);
    if (!a || a.status !== 'open' || a.hintsUsed >= t.hints.length) return;
    a.hintsUsed++;
    await saveAttempt(a);
    renderTask(); renderMetrics();
  });
  $('#btnReset').addEventListener('click', async () => {
    const a = S.attempt;
    if (!a || a.status !== 'open') return;
    if (!confirm('Startcode wiederherstellen? Dein aktueller Code in diesem Versuch geht verloren.')) return;
    a.code = S.tasks.get(a.taskId).startCode;
    S.editor.value = a.code;
    S.editor.setErrors([]);
    await saveAttempt(a);
    updateToolbar();
  });
  $('#btnRestart').addEventListener('click', restartDay);
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => setView(b.dataset.view));
  $('#statTask').addEventListener('change', (e) => { S.statTask = e.target.value; saveState(); renderStats(); });
  $('#btnExport').addEventListener('click', doExport);
  $('#btnImport').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', (e) => { doImport(e.target.files[0]); e.target.value = ''; });

  try {
    S.store = await openStore();
    $('#storeKind').textContent = 'Speicher: ' + S.store.kind;
    await loadContent();
    await boot();
  } catch (e) {
    $('#out').replaceChildren(h('div', { class: 'o-line bad', text: 'Fehler beim Laden: ' + e.message }));
    return;
  }
  setInterval(tick, 1000);
  try { S.parser = await loadParser(); } catch (e) { S.parserError = e.message; }
  updateToolbar();
  renderOutput();
}

main();
