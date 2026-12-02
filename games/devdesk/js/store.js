/* DevDesk – Speicher im Browser.
 *
 * IndexedDB (Datenbank „devdesk“) mit drei Bereichen:
 *   attempts – jeder Versuch einer Aufgabe (bleibt auch nach Wiederholungen erhalten)
 *   days     – jeder Durchlauf eines Arbeitstags
 *   kv       – Zustand (aktueller Arbeitstag, gewählte Aufgabe …)
 * Steht IndexedDB nicht zur Verfügung, wird localStorage mit derselben API genutzt.
 */
const DB_NAME = 'devdesk';
const DB_VERSION = 1;
const STORES = { attempts: 'id', days: 'id', kv: 'k' };

function idbStore() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('kein IndexedDB'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('attempts')) db.createObjectStore('attempts', { keyPath: 'id', autoIncrement: true }).createIndex('taskId', 'taskId');
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'id', autoIncrement: true });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const run = (store, mode, fn) => new Promise((res, rej) => {
        const tx = db.transaction(store, mode);
        const r = fn(tx.objectStore(store));
        tx.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      });
      resolve({
        kind: 'IndexedDB',
        getAll: (s) => run(s, 'readonly', st => st.getAll()),
        get: (s, key) => run(s, 'readonly', st => st.get(key)),
        put: (s, obj) => run(s, 'readwrite', st => st.put(obj)),
        clear: (s) => run(s, 'readwrite', st => st.clear()),
      });
    };
  });
}

function localStore() {
  const KEY = 'devdesk.data';
  let data;
  try { data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { data = {}; }
  for (const s of Object.keys(STORES)) data[s] = data[s] || [];
  data.seq = data.seq || {};
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (_) { /* voll oder gesperrt */ } };
  const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  return Promise.resolve({
    kind: 'localStorage',
    getAll: async (s) => clone(data[s]),
    get: async (s, key) => clone(data[s].find(o => o[STORES[s]] === key)),
    put: async (s, obj) => {
      const kp = STORES[s];
      obj = clone(obj);
      if (obj[kp] == null) { data.seq[s] = (data.seq[s] || data[s].reduce((m, o) => Math.max(m, +o[kp] || 0), 0)) + 1; obj[kp] = data.seq[s]; }
      const i = data[s].findIndex(o => o[kp] === obj[kp]);
      if (i >= 0) data[s][i] = obj; else data[s].push(obj);
      save();
      return obj[kp];
    },
    clear: async (s) => { data[s] = []; save(); },
  });
}

export async function openStore() {
  try { return await idbStore(); } catch (_) { return localStore(); }
}

/* ---------------- Export / Import ---------------- */
export async function exportAll(store) {
  return { app: 'devdesk', version: 1, exportedAt: new Date().toISOString(), attempts: await store.getAll('attempts'), days: await store.getAll('days'), kv: await store.getAll('kv') };
}

const MAX_IMPORT = 5 * 1024 * 1024;
const MAX_CODE = 10 * 1024;
/** Liest eine Export-Datei. Inhalt ist reine Daten (JSON.parse) – nichts davon wird ausgeführt. */
export async function importAll(store, text) {
  if (text.length > MAX_IMPORT) throw new Error('Datei ist zu groß (max. 5 MB).');
  let d;
  try { d = JSON.parse(text); } catch (_) { throw new Error('Keine gültige JSON-Datei.'); }
  if (!d || d.app !== 'devdesk' || !Array.isArray(d.attempts) || !Array.isArray(d.days)) throw new Error('Keine DevDesk-Exportdatei.');
  const num = (v) => (Number.isFinite(+v) ? +v : 0);
  const str = (v, max = 200) => String(v ?? '').slice(0, max);
  const attempts = d.attempts.filter(a => a && typeof a === 'object').map(a => ({
    id: num(a.id), taskId: str(a.taskId, 60), dayRunId: num(a.dayRunId), dayId: str(a.dayId, 40),
    startedAt: num(a.startedAt), finishedAt: num(a.finishedAt) || null, activeMs: num(a.activeMs),
    checks: num(a.checks), syntaxChecks: num(a.syntaxChecks), belowPassChecks: num(a.belowPassChecks), hintsUsed: num(a.hintsUsed),
    scoreAtPass: a.scoreAtPass == null ? null : num(a.scoreAtPass), bestScore: num(a.bestScore), lastScore: num(a.lastScore),
    status: ['open', 'passed', 'abandoned'].includes(a.status) ? a.status : 'abandoned',
    typedChars: num(a.typedChars), typingMs: num(a.typingMs), code: str(a.code, MAX_CODE),
  }));
  const days = d.days.filter(x => x && typeof x === 'object').map(x => ({
    id: num(x.id), dayId: str(x.dayId, 40), startedAt: num(x.startedAt), endedAt: num(x.endedAt) || null, activeMs: num(x.activeMs),
    status: ['running', 'finished', 'abandoned'].includes(x.status) ? x.status : 'abandoned',
    order: Array.isArray(x.order) ? x.order.map(o => str(o, 60)).slice(0, 20) : [],
    overrides: x.overrides && typeof x.overrides === 'object' ? Object.fromEntries(Object.entries(x.overrides).slice(0, 20).map(([k, v]) => [str(k, 60), { urgency: num(v && v.urgency), afterDone: num(v && v.afterDone) }])) : {},
    eventsSeen: Array.isArray(x.eventsSeen) ? x.eventsSeen.map(e => str(e, 60)).slice(0, 20) : [],
  }));
  await store.clear('attempts'); await store.clear('days'); await store.clear('kv');
  for (const a of attempts) await store.put('attempts', a);
  for (const x of days) await store.put('days', x);
  return { attempts: attempts.length, days: days.length };
}
