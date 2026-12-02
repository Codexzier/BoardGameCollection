/* DevDesk – kleine Liniendiagramme (Canvas) für die Statistik.
 * Eine Reihe je Diagramm (der Titel benennt sie, daher keine Legende),
 * 2px-Linie, Punkte mit Ring in Flächenfarbe, Fadenkreuz + Tooltip beim Überfahren.
 */
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * @param host     Container (Titel + Canvas werden hineingesetzt)
 * @param title    Diagrammtitel
 * @param points   [{ x: Versuchsnummer, y: Wert|null, label: Text für Tooltip }]
 * @param fmt      Formatierung der Werte (Achse + Tooltip)
 */
export function lineChart(host, { title, unit = '', points, fmt = (v) => String(v), yMax = null, integer = false }) {
  host.classList.add('chart');
  const h3 = document.createElement('div'); h3.className = 'chart-title'; h3.textContent = title;
  const box = document.createElement('div'); box.className = 'chart-box';
  const cv = document.createElement('canvas');
  const tip = document.createElement('div'); tip.className = 'chart-tip'; tip.hidden = true;
  box.append(cv, tip);
  host.replaceChildren(h3, box);

  const valid = points.filter(p => p.y != null && Number.isFinite(p.y));
  if (!valid.length) {
    const empty = document.createElement('div'); empty.className = 'chart-empty';
    empty.textContent = points.length ? 'Noch kein Wert (Aufgabe nicht bestanden)' : 'Noch keine Versuche';
    box.replaceChildren(empty);
    return;
  }

  let hover = -1;
  const draw = () => {
    const dpr = window.devicePixelRatio || 1;
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const surface = css('--chart-surface') || '#16181d';
    const grid = css('--chart-grid') || '#303030';
    const axis = css('--chart-axis') || '#474747';
    const ink2 = css('--ink-2') || '#9c9c9c';
    const series = css('--series-1') || '#338ced';

    const padL = 38, padR = 12, padT = 10, padB = 22;
    const pw = W - padL - padR, ph = H - padT - padB;
    let max = yMax != null ? yMax : Math.max(...valid.map(p => p.y));
    max = integer ? Math.max(2, Math.ceil(max / 2) * 2) : niceMax(max);
    const n = points.length;
    const xAt = (i) => padL + (n === 1 ? pw / 2 : (i / (n - 1)) * pw);
    const yAt = (v) => padT + ph - (v / max) * ph;

    // Gitter + Achsenbeschriftung
    g.font = '11px ui-monospace, Menlo, Consolas, monospace';
    g.textBaseline = 'middle';
    g.lineWidth = 1;
    for (let k = 0; k <= 2; k++) {
      const v = (max / 2) * k, y = Math.round(yAt(v)) + 0.5;
      g.strokeStyle = k === 0 ? axis : grid;
      g.beginPath(); g.moveTo(padL, y); g.lineTo(W - padR, y); g.stroke();
      g.fillStyle = ink2; g.textAlign = 'right';
      g.fillText(fmt(v), padL - 6, y);
    }
    g.textAlign = 'center'; g.textBaseline = 'top';
    const step = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / 28))));
    points.forEach((p, i) => { if (i % step === 0 || i === n - 1) { g.fillStyle = ink2; g.fillText('#' + p.x, xAt(i), H - padB + 6); } });

    // Fadenkreuz
    if (hover >= 0) {
      g.strokeStyle = axis; g.beginPath(); g.moveTo(Math.round(xAt(hover)) + 0.5, padT); g.lineTo(Math.round(xAt(hover)) + 0.5, padT + ph); g.stroke();
    }

    // Linie (Lücken bei fehlenden Werten)
    g.strokeStyle = series; g.lineWidth = 2; g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath();
    let pen = false;
    points.forEach((p, i) => {
      if (p.y == null) { pen = false; return; }
      if (!pen) g.moveTo(xAt(i), yAt(p.y)); else g.lineTo(xAt(i), yAt(p.y));
      pen = true;
    });
    g.stroke();
    // Punkte mit Ring
    points.forEach((p, i) => {
      if (p.y == null) return;
      const r = i === hover ? 5 : 4;
      g.beginPath(); g.arc(xAt(i), yAt(p.y), r + 2, 0, Math.PI * 2); g.fillStyle = surface; g.fill();
      g.beginPath(); g.arc(xAt(i), yAt(p.y), r, 0, Math.PI * 2); g.fillStyle = series; g.fill();
    });
    // Endwert beschriften
    const last = [...points.keys()].reverse().find(i => points[i].y != null);
    if (last != null && hover < 0) {
      const ly = yAt(points[last].y);
      const above = ly - 7 > 14;
      g.fillStyle = css('--ink') || '#efefef'; g.textBaseline = above ? 'bottom' : 'top';
      g.textAlign = last === n - 1 && n > 1 ? 'right' : 'center';
      g.fillText(fmt(points[last].y) + unit, Math.min(xAt(last) + (n > 1 ? 4 : 0), W - 2), above ? ly - 7 : ly + 8);
    }
    draw.xAt = xAt; draw.n = n;
  };

  const move = (clientX) => {
    if (!draw.xAt) return;
    const r = box.getBoundingClientRect();
    const x = clientX - r.left;
    let best = 0, bd = Infinity;
    for (let i = 0; i < draw.n; i++) { const d = Math.abs(draw.xAt(i) - x); if (d < bd) { bd = d; best = i; } }
    if (best !== hover) { hover = best; draw(); }
    const p = points[best];
    const v = document.createElement('b'); v.textContent = p.y == null ? '–' : fmt(p.y) + unit;
    const l = document.createElement('span'); l.textContent = `Versuch #${p.x}${p.label ? ' · ' + p.label : ''}`;
    tip.replaceChildren(v, l);
    tip.hidden = false;
    const tx = Math.min(Math.max(draw.xAt(best) - tip.offsetWidth / 2, 0), r.width - tip.offsetWidth);
    tip.style.left = tx + 'px';
  };
  box.addEventListener('pointermove', (e) => move(e.clientX));
  box.addEventListener('pointerleave', () => { hover = -1; tip.hidden = true; draw(); });
  box.tabIndex = 0;
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', `${title}: ` + points.map(p => `Versuch ${p.x}: ${p.y == null ? 'kein Wert' : fmt(p.y) + unit}`).join(', '));
  box.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    hover = Math.max(0, Math.min(points.length - 1, (hover < 0 ? 0 : hover) + (e.key === 'ArrowRight' ? 1 : -1)));
    draw();
    const r = box.getBoundingClientRect();
    move(r.left + draw.xAt(hover));
  });
  box.addEventListener('blur', () => { hover = -1; tip.hidden = true; draw(); });

  new ResizeObserver(() => draw()).observe(box);
  draw();
}

function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
