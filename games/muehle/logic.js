/* Mühle – Spiellogik und Computergegner (ohne DOM), auch in Node testbar.
   Punkte: 3 Ringe (0 außen, 1 Mitte, 2 innen) × 8 Positionen im Uhrzeigersinn ab oben links:
   0 oben-links, 1 oben-mitte, 2 oben-rechts, 3 rechts-mitte, 4 unten-rechts, 5 unten-mitte, 6 unten-links, 7 links-mitte.
   Punkt-Nr. = Ring * 8 + Position. Steine: 0 leer, 1 Weiß, 2 Schwarz. */
(function (root) {
  'use strict';

  const N = 24;
  const ADJ = Array.from({ length: N }, () => []);
  const MILLS = [];
  for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 8; k++) {
      const a = r * 8 + k, b = r * 8 + (k + 1) % 8;
      ADJ[a].push(b); ADJ[b].push(a);
    }
    for (let k = 0; k < 8; k += 2) MILLS.push([r * 8 + k, r * 8 + k + 1, r * 8 + (k + 2) % 8]);
  }
  for (let k = 1; k < 8; k += 2) {
    ADJ[k].push(8 + k); ADJ[8 + k].push(k);
    ADJ[8 + k].push(16 + k); ADJ[16 + k].push(8 + k);
    MILLS.push([k, 8 + k, 16 + k]);
  }
  const MILLS_OF = Array.from({ length: N }, () => []);
  MILLS.forEach((m, i) => m.forEach(p => MILLS_OF[p].push(i)));

  /** Koordinaten auf einem 7×7-Raster (0…6) */
  function coord(p) {
    const r = p >> 3, k = p & 7, lo = r, hi = 6 - r;
    return [[lo, lo], [3, lo], [hi, lo], [hi, 3], [hi, hi], [3, hi], [lo, hi], [lo, 3]][k];
  }

  const other = (c) => 3 - c;

  function newState(opts = {}) {
    return {
      board: new Array(N).fill(0),
      hand: [0, 9, 9],
      count: [0, 0, 0],      // Steine auf dem Brett
      turn: 1,               // Weiß beginnt
      removing: false,       // nach einer Mühle: Spieler muss einen Stein schlagen
      flying: opts.flying !== false,
      quiet: 0,              // Halbzüge ohne Schlagen (Zieh-/Springphase)
      history: {},           // Stellungszähler für Wiederholungen
      winner: 0,             // 1/2 Sieger, 3 = unentschieden
      reason: '',
      lastMill: null,        // Punkte der zuletzt geschlossenen Mühle
    };
  }
  function clone(s) {
    return { ...s, board: s.board.slice(), hand: s.hand.slice(), count: s.count.slice(), history: { ...s.history }, lastMill: s.lastMill && s.lastMill.slice() };
  }

  function inMill(board, p, c = board[p]) {
    if (!c) return false;
    for (const mi of MILLS_OF[p]) { const m = MILLS[mi]; if (board[m[0]] === c && board[m[1]] === c && board[m[2]] === c) return m; }
    return false;
  }
  function phase(s, c = s.turn) {
    if (s.hand[c] > 0) return 'place';
    if (s.flying && s.count[c] === 3) return 'fly';
    return 'move';
  }

  /** Steine des Gegners, die geschlagen werden dürfen */
  function removable(s, c = s.turn) {
    const o = other(c), all = [], free = [];
    for (let p = 0; p < N; p++) if (s.board[p] === o) { all.push(p); if (!inMill(s.board, p)) free.push(p); }
    return free.length ? free : all;
  }

  /** Mögliche Ziehe ohne Schlagen: {from, to} (from = -1 beim Setzen) */
  function moves(s, c = s.turn) {
    const out = [], ph = phase(s, c), b = s.board;
    if (ph === 'place') { for (let p = 0; p < N; p++) if (!b[p]) out.push({ from: -1, to: p }); return out; }
    for (let p = 0; p < N; p++) {
      if (b[p] !== c) continue;
      if (ph === 'fly') { for (let q = 0; q < N; q++) if (!b[q]) out.push({ from: p, to: q }); }
      else for (const q of ADJ[p]) if (!b[q]) out.push({ from: p, to: q });
    }
    return out;
  }
  function canMove(s, c) {
    const ph = phase(s, c);
    if (ph !== 'move') return true;
    for (let p = 0; p < N; p++) if (s.board[p] === c) for (const q of ADJ[p]) if (!s.board[q]) return true;
    return false;
  }

  const key = (s) => s.board.join('') + s.turn + s.hand[1] + s.hand[2];

  /** Spielende nach einem vollständigen Zug prüfen (s.turn ist schon der nächste Spieler) */
  function checkEnd(s) {
    const c = s.turn, o = other(c);
    if (s.hand[c] === 0 && s.count[c] < 3) { s.winner = o; s.reason = 'weniger als drei Steine'; return; }
    if (!canMove(s, c)) { s.winner = o; s.reason = 'keine Zugmöglichkeit mehr'; return; }
    if (s.hand[1] === 0 && s.hand[2] === 0) {
      const k = key(s);
      s.history[k] = (s.history[k] || 0) + 1;
      if (s.history[k] >= 3) { s.winner = 3; s.reason = 'dreimalige Stellungswiederholung'; return; }
      const both3 = s.count[1] === 3 && s.count[2] === 3;
      if (both3 && s.quiet >= 20) { s.winner = 3; s.reason = 'beide mit drei Steinen – 10 Züge ohne Mühle'; return; }
      if (s.quiet >= 100) { s.winner = 3; s.reason = '50 Züge ohne Mühle'; return; }
    }
  }

  /** Stein setzen oder ziehen. Gibt die neue Stellung zurück (oder null, wenn ungültig). */
  function play(s, mv) {
    if (s.winner || s.removing) return null;
    const c = s.turn, ph = phase(s, c), b = s.board;
    if (b[mv.to]) return null;
    if (ph === 'place') { if (mv.from !== -1) return null; }
    else {
      if (b[mv.from] !== c) return null;
      if (ph === 'move' && !ADJ[mv.from].includes(mv.to)) return null;
    }
    const n = clone(s);
    if (ph === 'place') { n.hand[c]--; n.count[c]++; }
    else n.board[mv.from] = 0;
    n.board[mv.to] = c;
    const mill = inMill(n.board, mv.to);
    n.lastMill = mill ? mill.slice() : null;
    if (mill && n.count[other(c)] > 0) { n.removing = true; return n; } // ohne gegnerische Steine auf dem Brett gibt es nichts zu schlagen
    if (n.hand[1] === 0 && n.hand[2] === 0) n.quiet++;
    n.turn = other(c);
    checkEnd(n);
    return n;
  }

  /** Nach einer Mühle einen gegnerischen Stein schlagen */
  function remove(s, p) {
    if (!s.removing || !removable(s).includes(p)) return null;
    const n = clone(s), o = other(s.turn);
    n.board[p] = 0; n.count[o]--;
    n.removing = false; n.quiet = 0; n.history = {};
    n.turn = o;
    checkEnd(n);
    return n;
  }

  /* ================= Computergegner: Alpha-Beta mit iterativer Vertiefung ================= */

  /** Vollständige Züge inkl. Schlagen: {from, to, take} (take = -1 ohne Mühle).
      Steht nur noch das Schlagen aus, lauten die Züge {from: -2, to: -2, take}. */
  function fullMoves(s) {
    if (s.winner) return [];
    if (s.removing) return removable(s).map(t => ({ from: -2, to: -2, take: t }));
    const out = [];
    for (const m of moves(s)) {
      const n = play(s, m);
      if (!n) continue;
      if (n.removing) for (const t of removable(n)) out.push({ from: m.from, to: m.to, take: t });
      else out.push({ from: m.from, to: m.to, take: -1 });
    }
    return out;
  }
  function apply(s, fm) {
    if (s.removing) return remove(s, fm.take);
    let n = play(s, fm);
    if (n && n.removing) n = remove(n, fm.take);
    return n;
  }

  function evaluate(s, me) {
    if (s.winner) return s.winner === me ? 100000 : s.winner === 3 ? 0 : -100000;
    const op = other(me), b = s.board;
    let score = 0;
    const pieces = (c) => s.count[c] + s.hand[c];
    score += (pieces(me) - pieces(op)) * 120;
    let millsMe = 0, millsOp = 0, twoMe = 0, twoOp = 0;
    for (const m of MILLS) {
      let a = 0, o = 0, e = 0;
      for (const p of m) { if (b[p] === me) a++; else if (b[p] === op) o++; else e++; }
      if (a === 3) millsMe++; else if (o === 3) millsOp++;
      else if (a === 2 && e === 1) twoMe++; else if (o === 2 && e === 1) twoOp++;
    }
    score += (millsMe - millsOp) * 18 + (twoMe - twoOp) * 10;
    if (phase(s, me) === 'move' || phase(s, op) === 'move') {
      let mobMe = 0, mobOp = 0, blockedMe = 0, blockedOp = 0;
      for (let p = 0; p < N; p++) {
        if (!b[p]) continue;
        let f = 0; for (const q of ADJ[p]) if (!b[q]) f++;
        if (b[p] === me) { mobMe += f; if (!f) blockedMe++; } else { mobOp += f; if (!f) blockedOp++; }
      }
      if (phase(s, me) === 'move') score += mobMe * 3 - blockedMe * 4;
      if (phase(s, op) === 'move') score -= mobOp * 3 - blockedOp * 4;
    }
    // Kreuzungspunkte sind beim Setzen wertvoll
    if (s.hand[me] + s.hand[op] > 0) for (const p of [9, 11, 13, 15]) { if (b[p] === me) score += 4; else if (b[p] === op) score -= 4; }
    if (s.removing) score += s.turn === me ? 90 : -90;
    return score;
  }

  function orderMoves(list, s) {
    // Schlagzüge und Mühlen-Drohungen zuerst prüfen → bessere Schnitte
    return list.map(m => ({ m, k: (m.take >= 0 ? 100 : 0) + (MILLS_OF[m.to].length * 2) + Math.random() }))
      .sort((a, b) => b.k - a.k).map(x => x.m);
  }

  class Timeout extends Error {}

  function search(s, depth, alpha, beta, me, ctx) {
    if ((++ctx.nodes & 1023) === 0 && performance.now() > ctx.deadline) throw new Timeout();
    if (s.winner || depth === 0) {
      const e = evaluate(s, me);
      // schnellere Siege bevorzugen
      return s.winner === me ? e + depth : s.winner && s.winner !== 3 ? e - depth : e;
    }
    const list = orderMoves(fullMoves(s), s);
    if (!list.length) return evaluate(s, me);
    const maxi = s.turn === me;
    let best = maxi ? -Infinity : Infinity;
    for (const m of list) {
      const v = search(apply(s, m), depth - 1, alpha, beta, me, ctx);
      if (maxi) { if (v > best) best = v; if (best > alpha) alpha = best; }
      else { if (v < best) best = v; if (best < beta) beta = best; }
      if (alpha >= beta) break;
    }
    return best;
  }

  const LEVELS = {
    leicht: { depth: 1, ms: 150, noise: 70, blunder: 0.3 },
    mittel: { depth: 3, ms: 500, noise: 12, blunder: 0.05 },
    schwer: { depth: 7, ms: 1200, noise: 0, blunder: 0 },
  };

  /** Besten vollständigen Zug für den Spieler am Zug finden */
  function bestMove(s, level = 'mittel') {
    const L = LEVELS[level] || LEVELS.mittel;
    const me = s.turn;
    let list = orderMoves(fullMoves(s), s);
    if (!list.length) return null;
    if (list.length === 1) return list[0];
    if (L.blunder && Math.random() < L.blunder) return list[(Math.random() * list.length) | 0];
    const ctx = { nodes: 0, deadline: performance.now() + L.ms };
    let best = list[0], scores = null;
    for (let d = 1; d <= L.depth; d++) {
      try {
        const sc = new Map();
        let alpha = -Infinity;
        for (const m of list) {
          const v = search(apply(s, m), d - 1, alpha, Infinity, me, ctx);
          sc.set(m, v);
          if (v > alpha) alpha = v;
        }
        scores = sc;
        list = list.slice().sort((a, b) => sc.get(b) - sc.get(a)); // bester Zug zuerst für die nächste Tiefe
        best = list[0];
        if (sc.get(best) > 50000) break; // Sieg gefunden
      } catch (e) {
        if (!(e instanceof Timeout)) throw e;
        break;
      }
    }
    if (L.noise && scores) {
      let pick = best, pv = -Infinity;
      for (const [m, v] of scores) { const nv = v + (Math.random() * 2 - 1) * L.noise; if (nv > pv) { pv = nv; pick = m; } }
      best = pick;
    }
    return best;
  }

  const api = { N, ADJ, MILLS, coord, other, newState, clone, inMill, phase, removable, moves, canMove, play, remove, fullMoves, apply, evaluate, bestMove, LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Muehle = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
