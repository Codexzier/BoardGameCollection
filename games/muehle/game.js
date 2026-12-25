/* Mühle – Oberfläche: SVG-Brett, Eingabe, Computergegner (Web Worker), Rückgängig, Tipps */
(function () {
  'use strict';
  const M = window.Muehle;
  const $ = (s) => document.querySelector(s);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const GRID = 100;
  const XY = (p) => { const [x, y] = M.coord(p); return [x * GRID, y * GRID]; };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  /* ---------- Speicher ---------- */
  const KEY = { set: 'muehle.settings', stats: 'muehle.stats', save: 'muehle.save', rules: 'muehle.rulesSeen' };
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  const settings = Object.assign({ mode: 'cpu', level: 'mittel', human: 1, flying: true, sound: true }, load(KEY.set, {}));
  const stats = Object.assign({ win: 0, loss: 0, draw: 0 }, load(KEY.stats, {}));

  let state = null, undo = [], last = null, selected = -1, hint = null, busy = false, aiToken = 0, hintTimer = 0;

  const isHuman = (c) => settings.mode === 'pvp' || c === settings.human;
  const colorName = (c) => (c === 1 ? 'Weiß' : 'Schwarz');
  const playerName = (c) => (settings.mode === 'pvp' ? colorName(c) : c === settings.human ? 'Du' : 'Computer');

  /* ---------- Brett zeichnen ---------- */
  const svg = $('#board');
  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function woodTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d');
    const base = g.createLinearGradient(0, 0, 512, 512);
    base.addColorStop(0, '#e2b57c'); base.addColorStop(0.5, '#d4a266'); base.addColorStop(1, '#c08a4d');
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 150; i++) {
      const y0 = Math.random() * 540 - 14, amp = 3 + Math.random() * 9, f = 0.003 + Math.random() * 0.009, ph = Math.random() * 6.3;
      g.strokeStyle = `rgba(${100 + (Math.random() * 30 | 0)},55,18,${0.04 + Math.random() * 0.11})`;
      g.lineWidth = 0.6 + Math.random() * 2.4;
      g.beginPath();
      for (let x = 0; x <= 512; x += 8) {
        const y = y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.3 + ph * 2) * amp * 0.25;
        if (x) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
    }
    // zwei Astlöcher
    for (const [x, y, r] of [[120, 390, 16], [410, 120, 11]]) {
      const k = g.createRadialGradient(x, y, 1, x, y, r * 2.2);
      k.addColorStop(0, 'rgba(95,50,18,.28)'); k.addColorStop(0.45, 'rgba(110,60,20,.12)'); k.addColorStop(1, 'rgba(110,60,20,0)');
      g.fillStyle = k; g.beginPath(); g.ellipse(x, y, r * 2.6, r * 1.6, 0, 0, Math.PI * 2); g.fill();
    }
    return c.toDataURL('image/jpeg', 0.86);
  }

  let gMarks, gStones, gTargets, gHits, millLine;
  const stoneEl = new Map();
  const hits = [];

  function buildBoard() {
    const defs = el('defs', {}, svg);
    const grad = (id, stops) => {
      const g = el('radialGradient', { id, cx: '38%', cy: '32%', r: '72%' }, defs);
      stops.forEach(([o, c]) => el('stop', { offset: o, 'stop-color': c }, g));
    };
    grad('gW', [[0, '#fffef8'], [0.5, '#ece1c8'], [1, '#b09d78']]);
    grad('gB', [[0, '#80858d'], [0.42, '#2e3137'], [1, '#08090b']]);
    const fr = el('linearGradient', { id: 'gFrame', x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#83522a' }, fr); el('stop', { offset: 1, 'stop-color': '#3d220d' }, fr);
    const blur = el('filter', { id: 'fBlur', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
    el('feGaussianBlur', { stdDeviation: 4 }, blur);
    const clip = el('clipPath', { id: 'clipWood' }, defs);
    el('rect', { x: -44, y: -44, width: 688, height: 688, rx: 16 }, clip);

    el('rect', { x: -60, y: -52, width: 720, height: 720, rx: 30, fill: 'rgba(0,0,0,.35)', filter: 'url(#fBlur)' }, svg);
    el('rect', { x: -58, y: -58, width: 716, height: 716, rx: 28, fill: 'url(#gFrame)' }, svg);
    el('image', { href: woodTexture(), x: -44, y: -44, width: 688, height: 688, preserveAspectRatio: 'none', 'clip-path': 'url(#clipWood)' }, svg);
    el('rect', { x: -44, y: -44, width: 688, height: 688, rx: 16, fill: 'none', stroke: 'rgba(40,20,5,.55)', 'stroke-width': 3 }, svg);

    // Linien – eingraviert: heller Versatz unten, dunkle Linie darüber
    const lines = el('g', { fill: 'none', 'stroke-linecap': 'square' }, svg);
    const segs = [];
    for (let r = 0; r < 3; r++) { const a = r * GRID, b = (6 - r) * GRID; segs.push(`M${a} ${a}H${b}V${b}H${a}Z`); }
    segs.push(`M300 0V200M300 400V600M0 300H200M400 300H600`);
    const d = segs.join('');
    el('path', { d, stroke: 'rgba(255,236,200,.42)', 'stroke-width': 7, transform: 'translate(1.5 2.5)' }, lines);
    el('path', { d, stroke: '#3b2412', 'stroke-width': 6 }, lines);
    for (let p = 0; p < M.N; p++) {
      const [x, y] = XY(p);
      el('circle', { cx: x + 1, cy: y + 2, r: 11, fill: 'rgba(255,236,200,.35)' }, svg);
      el('circle', { cx: x, cy: y, r: 10, class: 'pt' }, svg);
    }
    gMarks = el('g', {}, svg);
    millLine = el('line', { class: 'mill-line' }, gMarks);
    gStones = el('g', {}, svg);
    gTargets = el('g', {}, svg);
    gHits = el('g', {}, svg);
    for (let p = 0; p < M.N; p++) {
      const [x, y] = XY(p);
      const h = el('circle', { cx: x, cy: y, r: 46, class: 'hit' }, gHits);
      h.addEventListener('click', () => onPoint(p));
      hits.push(h);
    }
  }

  function makeStone(c, p) {
    const g = el('g', { class: 'stone ' + (c === 1 ? 'w' : 'b') });
    el('circle', { cx: 3, cy: 7, r: 34, fill: 'rgba(0,0,0,.45)', filter: 'url(#fBlur)' }, g);
    el('circle', { r: 34, fill: c === 1 ? 'url(#gW)' : 'url(#gB)', stroke: c === 1 ? '#8d7a58' : '#000', 'stroke-width': 1.5 }, g);
    el('circle', { r: 22, fill: 'none', stroke: c === 1 ? 'rgba(130,100,60,.35)' : 'rgba(255,255,255,.13)', 'stroke-width': 2.5 }, g);
    el('ellipse', { cx: -10, cy: -14, rx: 11, ry: 6, fill: 'rgba(255,255,255,' + (c === 1 ? '.55' : '.16') + ')', transform: 'rotate(-30 -10 -14)' }, g);
    el('circle', { r: 27, class: 'glint' }, g);
    el('circle', { r: 41, class: 'sel' }, g);
    setPos(g, p);
    gStones.appendChild(g);
    return g;
  }
  function setPos(g, p) { const [x, y] = XY(p); g.style.transform = `translate(${x}px, ${y}px)`; }

  /** DOM-Steine an die Stellung anpassen; mit Animation für einzelne Aktionen */
  function syncStones(act) {
    if (act && act.type === 'move' && stoneEl.has(act.from)) {
      const g = stoneEl.get(act.from); stoneEl.delete(act.from); stoneEl.set(act.to, g);
      gStones.appendChild(g); setPos(g, act.to);
    } else if (act && act.type === 'place') {
      const g = makeStone(state.board[act.to], act.to); g.classList.add('new'); stoneEl.set(act.to, g);
    } else if (act && act.type === 'remove' && stoneEl.has(act.at)) {
      const g = stoneEl.get(act.at); stoneEl.delete(act.at);
      g.classList.add('gone'); setTimeout(() => g.remove(), 420);
    } else act = null;
    // Sicherheitsnetz: passt der DOM nicht zur Stellung, komplett neu aufbauen
    let ok = !!act;
    if (ok) for (let p = 0; p < M.N; p++) {
      const g = stoneEl.get(p), c = state.board[p];
      if (!!g !== !!c || (g && !g.classList.contains(c === 1 ? 'w' : 'b'))) { ok = false; break; }
    }
    if (!ok) {
      gStones.replaceChildren(); stoneEl.clear();
      state.board.forEach((c, p) => { if (c) stoneEl.set(p, makeStone(c, p)); });
    }
  }

  function showMill(m) {
    const [x1, y1] = XY(m[0]), [x2, y2] = XY(m[2]);
    Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => millLine.setAttribute(k, v));
    millLine.classList.remove('show'); void millLine.getBBox(); millLine.classList.add('show');
  }

  /* ---------- Darstellung ---------- */
  const status = $('#status');
  function movesFrom(p) { return M.moves(state).filter(m => m.from === p).map(m => m.to); }

  function render() {
    const c = state.turn, human = isHuman(c) && !state.winner && !busy;
    const ph = M.phase(state);
    const takeable = human && state.removing ? new Set(M.removable(state)) : null;
    const movableSet = new Set();
    if (human && !state.removing && ph !== 'place') M.moves(state).forEach(m => movableSet.add(m.from));
    const inMillSet = new Set();
    for (const m of M.MILLS) if (state.board[m[0]] && m.every(p => state.board[p] === state.board[m[0]])) m.forEach(p => inMillSet.add(p));

    for (const [p, g] of stoneEl) {
      g.classList.toggle('selected', p === selected);
      g.classList.toggle('movable', movableSet.has(p));
      g.classList.toggle('takeable', !!(takeable && takeable.has(p)));
      g.classList.toggle('inmill', inMillSet.has(p));
      g.classList.toggle('hinted', !!hint && (hint.from === p || (state.removing && hint.take === p)));
    }
    gTargets.replaceChildren();
    const dot = (p, cls) => { const [x, y] = XY(p); el('circle', { cx: x, cy: y, r: 15, class: 'target' + (cls ? ' ' + cls : '') }, gTargets); };
    if (selected >= 0) movesFrom(selected).forEach(p => dot(p));
    if (hint && hint.to >= 0) dot(hint.to, 'hint');
    // letzter Zug: gestrichelter Kreis am Ausgangspunkt
    gMarks.querySelectorAll('.last-from').forEach(n => n.remove());
    if (last && last.from >= 0) { const [x, y] = XY(last.from); el('circle', { cx: x, cy: y, r: 22, class: 'last-from' }, gMarks); }

    for (let p = 0; p < M.N; p++) {
      let active = false;
      if (human) {
        if (state.removing) active = takeable.has(p);
        else if (ph === 'place') active = !state.board[p];
        else active = movableSet.has(p) || (selected >= 0 && !state.board[p]);
      }
      hits[p].classList.toggle('off', !active);
    }

    for (const k of [1, 2]) {
      const side = $('#side' + k), o = M.other(k);
      side.classList.toggle('turn', !state.winner && state.turn === k);
      side.querySelector('.name').textContent = playerName(k);
      side.querySelector('.role').textContent = settings.mode === 'pvp' ? (k === 1 ? 'beginnt' : '') : colorName(k) + (k === 1 ? ' · beginnt' : '');
      const kp = M.phase(state, k);
      side.querySelector('.ph').textContent = state.removing && state.turn === k ? 'Mühle!' : kp === 'place' ? 'Setzen' : kp === 'fly' ? 'Springen' : 'Ziehen';
      const hand = side.querySelector('.hand');
      if (hand.childElementCount !== 9) hand.replaceChildren(...Array.from({ length: 9 }, () => { const i = document.createElement('i'); i.className = 'dot ' + (k === 1 ? 'w' : 'b'); return i; }));
      [...hand.children].forEach((i, n) => i.classList.toggle('used', n >= state.hand[k]));
      const lost = 9 - state.count[o] - state.hand[o];
      side.querySelector('.nums').innerHTML = `Auf dem Brett: <b>${state.count[k]}</b><br>Geschlagen: <b>${lost}</b>`;
    }
    // eigene Leiste unten bzw. links: gegen den Computer die Farbe des Menschen, zu zweit Weiß
    $('.table').dataset.bottom = settings.mode === 'cpu' ? String(settings.human) : '1';
    status.innerHTML = statusText();
    $('#undoBtn').disabled = !undo.length;
    $('#hintBtn').disabled = !human;
    $('#levelSel').disabled = settings.mode === 'pvp';
    $('#colorSel').disabled = settings.mode === 'pvp';
  }

  function statusText() {
    if (state.winner) {
      if (state.winner === 3) return `<b>Unentschieden</b> – ${state.reason}.`;
      return `<b>${settings.mode === 'cpu' ? (state.winner === settings.human ? 'Du gewinnst' : 'Der Computer gewinnt') : colorName(state.winner) + ' gewinnt'}</b> – ${state.reason}.`;
    }
    const c = state.turn, ph = M.phase(state);
    if (!isHuman(c)) return state.removing ? '<b>Mühle!</b> Der Computer nimmt dir einen Stein.' : '<span class="think">Der Computer überlegt</span>';
    if (busy) return '<span class="think">Suche einen guten Zug</span>';
    const solo = settings.mode === 'cpu';
    const who = solo ? 'Du bist dran' : `<b>${colorName(c)}</b> ist dran`;
    if (state.removing) return `<b>Mühle!</b> ${solo ? 'Wähle' : colorName(c) + ', wähle'} einen rot markierten Stein zum Entfernen.`;
    if (ph === 'place') return `${who}: Setze einen Stein auf einen freien Punkt (noch ${state.hand[c]}).`;
    if (ph === 'fly') return `${who}: Nur noch drei Steine – ${solo ? 'du darfst' : 'Springen erlaubt:'} auf jeden freien Punkt springen.`;
    return `${who}: Wähle einen Stein und ziehe ihn auf einen freien Nachbarpunkt.`;
  }

  let toastT = 0;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
  }

  /* ---------- Ton (Holzklacken) ---------- */
  let actx = null;
  function sound(kind) {
    if (!settings.sound) return;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    const t = actx.currentTime;
    const len = 0.07, buf = actx.createBuffer(1, Math.floor(actx.sampleRate * len), actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 7);
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = kind === 'take' ? 800 : kind === 'move' ? 2000 : 1500; bp.Q.value = 2.5;
    const g = actx.createGain(); g.gain.value = kind === 'move' ? 0.45 : 0.75;
    src.connect(bp).connect(g).connect(actx.destination); src.start(t);
    const o = actx.createOscillator(), og = actx.createGain();
    o.frequency.setValueAtTime(kind === 'take' ? 170 : 260, t); o.frequency.exponentialRampToValueAtTime(80, t + 0.12);
    og.gain.setValueAtTime(0.22, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(og).connect(actx.destination); o.start(t); o.stop(t + 0.16);
    if (kind === 'mill') [660, 880, 1320].forEach((f, i) => {
      const s = actx.createOscillator(), sg = actx.createGain(), st = t + 0.05 + i * 0.09;
      s.type = 'sine'; s.frequency.value = f;
      sg.gain.setValueAtTime(0.0001, st); sg.gain.exponentialRampToValueAtTime(0.12, st + 0.02); sg.gain.exponentialRampToValueAtTime(0.0001, st + 0.5);
      s.connect(sg).connect(actx.destination); s.start(st); s.stop(st + 0.55);
    });
  }

  /* ---------- Spielablauf ---------- */
  function save() {
    store(KEY.save, { state, undo: undo.slice(-60), last });
  }
  function pushUndo() {
    undo.push({ state: M.clone(state), last });
    if (undo.length > 200) undo.shift();
  }

  function doPlay(mv, human) {
    const n = M.play(state, mv);
    if (!n) return false;
    if (human) pushUndo();
    state = n; selected = -1; clearHint();
    last = { from: mv.from, to: mv.to };
    syncStones(mv.from < 0 ? { type: 'place', to: mv.to } : { type: 'move', from: mv.from, to: mv.to });
    if (state.lastMill) { showMill(state.lastMill); sound('mill'); } else sound(mv.from < 0 ? 'place' : 'move');
    finish();
    return true;
  }
  function doRemove(p) {
    const n = M.remove(state, p);
    if (!n) return false;
    state = n; clearHint();
    syncStones({ type: 'remove', at: p });
    sound('take');
    finish();
    return true;
  }
  function finish() {
    save(); render();
    if (state.winner) { setTimeout(gameOver, 900); return; }
    if (state.removing && !isHuman(state.turn)) return; // der Computer schlägt in seinem eigenen Ablauf
    if (!isHuman(state.turn)) computerTurn();
  }

  function onPoint(p) {
    if (busy || state.winner || !isHuman(state.turn)) return;
    const c = state.turn, b = state.board;
    if (state.removing) {
      if (M.removable(state).includes(p)) doRemove(p);
      else if (b[p] === M.other(c)) toast('Dieser Stein steht in einer Mühle und ist geschützt.');
      else toast('Wähle einen rot markierten Stein des Gegners.');
      return;
    }
    const ph = M.phase(state);
    if (ph === 'place') {
      if (!b[p]) doPlay({ from: -1, to: p }, true);
      return;
    }
    if (b[p] === c) {
      if (selected === p) selected = -1;
      else if (!movesFrom(p).length) { toast('Dieser Stein ist eingeschlossen und kann nicht ziehen.'); selected = -1; }
      else selected = p;
      clearHint(); render();
      return;
    }
    if (selected >= 0 && !b[p]) {
      if (!doPlay({ from: selected, to: p }, true)) toast('Nur auf einen freien Nachbarpunkt ziehen.');
      return;
    }
    if (!b[p]) toast(ph === 'fly' ? 'Wähle zuerst einen deiner Steine – dann darfst du springen.' : 'Wähle zuerst einen deiner Steine.');
  }

  /* ---------- Computer: Web Worker mit Rückfall auf den Hauptthread ---------- */
  let worker = null, reqId = 0;
  const pending = new Map();
  try {
    worker = new Worker('ai-worker.js');
    worker.addEventListener('message', (e) => { const r = pending.get(e.data.id); if (r) { pending.delete(e.data.id); r.resolve(e.data.move); } });
    worker.addEventListener('error', () => {
      worker = null;
      for (const [id, r] of pending) { pending.delete(id); r.resolve(M.bestMove(r.state, r.level)); }
    });
  } catch (_) { worker = null; }
  function think(st, level) {
    return new Promise((resolve) => {
      if (worker) { const id = ++reqId; pending.set(id, { resolve, state: st, level }); worker.postMessage({ id, state: st, level }); }
      else setTimeout(() => resolve(M.bestMove(st, level)), 30);
    });
  }

  async function computerTurn() {
    const token = ++aiToken;
    busy = true; render();
    const t0 = performance.now();
    const mv = await think(state, settings.level);
    await sleep(Math.max(0, 600 - (performance.now() - t0)));
    if (token !== aiToken) return;
    if (!mv) { busy = false; render(); return; }
    if (state.removing) { busy = false; doRemove(mv.take); return; }
    if (mv.take >= 0) {
      doPlay({ from: mv.from, to: mv.to }, false);
      await sleep(850);
      if (token !== aiToken) return;
      busy = false;
      doRemove(mv.take);
    } else {
      busy = false;
      doPlay({ from: mv.from, to: mv.to }, false);
    }
  }

  function clearHint() { hint = null; clearTimeout(hintTimer); }
  async function showHint() {
    if (busy || state.winner || !isHuman(state.turn)) return;
    const token = aiToken;
    busy = true; render();
    const mv = await think(state, 'mittel');
    busy = false;
    if (token !== aiToken) { render(); return; }
    selected = -1; hint = mv; render();
    if (mv) {
      toast(state.removing ? 'Tipp: Entferne den blau markierten Stein.' : mv.from < 0 ? 'Tipp: Setze auf den blauen Punkt.' : 'Tipp: Ziehe den blau markierten Stein zum blauen Punkt.');
      hintTimer = setTimeout(() => { hint = null; render(); }, 3500);
    }
  }

  function doUndo() {
    if (!undo.length) return;
    aiToken++; busy = false;
    const u = undo.pop();
    state = u.state; last = u.last; selected = -1; clearHint();
    closeDlg('#endDlg');
    syncStones(null); save(); render();
  }

  function newGame(msg) {
    aiToken++; busy = false;
    state = M.newState({ flying: settings.flying });
    undo = []; last = null; selected = -1; clearHint();
    closeDlg('#endDlg');
    syncStones(null); save(); render();
    if (msg) toast(msg);
    if (!isHuman(state.turn)) computerTurn();
  }

  function gameOver() {
    if (!state.winner) return;
    const w = state.winner, solo = settings.mode === 'cpu';
    let title;
    if (w === 3) title = 'Unentschieden';
    else if (solo) title = w === settings.human ? 'Gewonnen!' : 'Verloren';
    else title = colorName(w) + ' gewinnt!';
    if (solo && !state.counted) {
      state.counted = true;
      if (w === 3) stats.draw++; else if (w === settings.human) stats.win++; else stats.loss++;
      store(KEY.stats, stats); save();
    }
    $('#endTitle').textContent = title;
    const winner = w === 3 ? '' : solo ? (w === settings.human ? 'Du hast' : 'Der Computer hat') : colorName(w) + ' hat';
    $('#endText').textContent = w === 3 ? `Grund: ${state.reason}.` : `${winner} gewonnen – ${w === settings.human || !solo ? 'der Gegner hat' : 'du hast'} ${state.reason}.`;
    $('#endStats').innerHTML = solo
      ? `<div><b>${stats.win}</b>Siege</div><div><b>${stats.draw}</b>Remis</div><div><b>${stats.loss}</b>Niederlagen</div>`
      : '';
    openDlg('#endDlg');
    sound(w === 3 || (solo && w !== settings.human) ? 'take' : 'mill');
  }

  function openDlg(id) { $(id).hidden = false; }
  function closeDlg(id) { $(id).hidden = true; }

  /* ---------- Bedienelemente ---------- */
  function saveSettings() { store(KEY.set, settings); }
  function syncControls() {
    document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === settings.mode));
    $('#levelSel').value = settings.level;
    $('#colorSel').value = String(settings.human);
    $('#flyChk').checked = settings.flying;
    $('#soundBtn').setAttribute('aria-pressed', String(settings.sound));
  }
  document.querySelectorAll('#modeSeg button').forEach(b => b.addEventListener('click', () => {
    if (settings.mode === b.dataset.mode) return;
    settings.mode = b.dataset.mode; saveSettings(); syncControls();
    newGame(settings.mode === 'cpu' ? 'Neues Spiel gegen den Computer' : 'Neues Spiel für 2 Spieler');
  }));
  $('#levelSel').addEventListener('change', (e) => { settings.level = e.target.value; saveSettings(); toast('Spielstärke: ' + e.target.selectedOptions[0].textContent); });
  $('#colorSel').addEventListener('change', (e) => { settings.human = +e.target.value; saveSettings(); newGame('Du spielst ' + colorName(settings.human)); });
  $('#flyChk').addEventListener('change', (e) => { settings.flying = e.target.checked; saveSettings(); newGame(settings.flying ? 'Neues Spiel – Springen erlaubt' : 'Neues Spiel – ohne Springen'); });
  $('#soundBtn').addEventListener('click', () => { settings.sound = !settings.sound; saveSettings(); syncControls(); });
  $('#newBtn').addEventListener('click', () => newGame());
  $('#undoBtn').addEventListener('click', doUndo);
  $('#hintBtn').addEventListener('click', showHint);
  $('#rulesBtn').addEventListener('click', () => openDlg('#rulesDlg'));
  $('#rulesClose').addEventListener('click', () => { closeDlg('#rulesDlg'); store(KEY.rules, true); });
  $('#endAgain').addEventListener('click', () => newGame());
  $('#endView').addEventListener('click', () => closeDlg('#endDlg'));
  document.querySelectorAll('.overlay').forEach(o => o.addEventListener('click', (e) => { if (e.target === o) o.hidden = true; }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { document.querySelectorAll('.overlay').forEach(o => { o.hidden = true; }); if (selected >= 0) { selected = -1; render(); } }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); doUndo(); }
  });

  /* ---------- Start ---------- */
  buildBoard();
  syncControls();
  const saved = load(KEY.save, null);
  if (saved && saved.state && Array.isArray(saved.state.board) && saved.state.board.length === M.N && !saved.state.winner) {
    state = saved.state; undo = Array.isArray(saved.undo) ? saved.undo : []; last = saved.last || null;
    syncStones(null); render();
    if (!isHuman(state.turn)) computerTurn();
  } else newGame();
  if (!load(KEY.rules, false)) openDlg('#rulesDlg');
})();
