/* DevDesk – Code-Editor: Textfeld mit C++-Hervorhebung und Zeilennummern.
 *
 * Der Code ist hier nur Text. Die Hervorhebung zerlegt ihn in Wörter und baut
 * daraus DOM-Knoten mit textContent – es wird nichts als HTML eingesetzt und
 * nichts ausgeführt.
 */
const KEYWORDS = new Set(('alignas alignof and asm break case catch class const consteval constexpr constinit const_cast continue co_await co_return co_yield ' +
  'decltype default delete do dynamic_cast else enum explicit export extern false final for friend goto if inline mutable namespace new noexcept not nullptr ' +
  'operator or override private protected public register reinterpret_cast requires return sizeof static static_assert static_cast struct switch template ' +
  'this thread_local throw true try typedef typeid typename union using virtual volatile while').split(' '));
const TYPES = new Set(('auto bool char char8_t char16_t char32_t double float int long short signed unsigned void wchar_t size_t std string vector map unordered_map ' +
  'set unordered_set pair tuple array deque list optional variant exception runtime_error invalid_argument out_of_range logic_error ostream istream').split(' '));

/** Zerlegt C++-Text in [{ t: Klasse, s: Text }] */
export function tokenize(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  const push = (t, s) => { if (s) out.push({ t, s }); };
  let lineStart = true;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { push('', c); i++; lineStart = true; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { let j = i; while (j < n && /[ \t\r]/.test(src[j])) j++; push('', src.slice(i, j)); i = j; continue; }
    if (c === '/' && src[i + 1] === '/') { let j = src.indexOf('\n', i); if (j < 0) j = n; push('com', src.slice(i, j)); i = j; continue; }
    if (c === '/' && src[i + 1] === '*') { let j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; push('com', src.slice(i, j)); i = j; lineStart = false; continue; }
    if (c === '#' && lineStart) {
      let j = src.indexOf('\n', i); if (j < 0) j = n;
      const line = src.slice(i, j);
      const m = line.match(/^(#\s*\w+)(\s*)(.*)$/);
      if (m) { push('pre', m[1]); push('', m[2]); push(/^[<"]/.test(m[3]) ? 'str' : 'pre', m[3]); } else push('pre', line);
      i = j; continue;
    }
    lineStart = false;
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      j = Math.min(n, j + (src[j] === c ? 1 : 0));
      push('str', src.slice(i, j)); i = j; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      const m = src.slice(i).match(/^(0[xX][0-9a-fA-F']+|[0-9][0-9']*\.?[0-9]*([eE][+-]?[0-9]+)?|\.[0-9]+)[uUlLfF]*/);
      const s = m ? m[0] : c; push('num', s); i += s.length; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const w = src.slice(i, j);
      let k = j; while (k < n && (src[k] === ' ' || src[k] === '\t')) k++;
      push(KEYWORDS.has(w) ? 'kw' : TYPES.has(w) ? 'type' : src[k] === '(' ? 'fn' : /^[A-Z]/.test(w) ? 'cls' : 'id', w);
      i = j; continue;
    }
    push(/[{}()[\]]/.test(c) ? 'br' : 'op', c); i++;
  }
  return out;
}

/** Hervorgehobenen Code als Zeilen-Elemente aufbauen */
function renderLines(target, src, errorLines) {
  const frag = document.createDocumentFragment();
  let line = document.createElement('div');
  let no = 1;
  const finish = () => {
    if (!line.firstChild) line.appendChild(document.createTextNode(' '));
    if (errorLines.has(no)) line.className = 'err';
    frag.appendChild(line);
    line = document.createElement('div');
    no++;
  };
  for (const tok of tokenize(src)) {
    const parts = tok.s.split('\n');
    parts.forEach((p, idx) => {
      if (idx > 0) finish();
      if (!p) return;
      if (tok.t) { const s = document.createElement('span'); s.className = 't-' + tok.t; s.textContent = p; line.appendChild(s); }
      else line.appendChild(document.createTextNode(p));
    });
  }
  finish();
  target.replaceChildren(frag);
}

/**
 * Editor in ein Element einsetzen.
 * @returns API { get value, set value, focus, setErrors, gotoLine, onInput, onTyping }
 */
export function createEditor(host, { maxLength = 10240, onInput, onTyping, onSubmit } = {}) {
  host.classList.add('editor');
  const gutter = document.createElement('div'); gutter.className = 'gutter'; gutter.setAttribute('aria-hidden', 'true');
  const gutInner = document.createElement('div'); gutter.appendChild(gutInner);
  const wrap = document.createElement('div'); wrap.className = 'code-wrap';
  const pre = document.createElement('pre'); pre.className = 'hl'; pre.setAttribute('aria-hidden', 'true');
  const code = document.createElement('code'); pre.appendChild(code);
  const ta = document.createElement('textarea');
  ta.spellcheck = false; ta.autocapitalize = 'off'; ta.autocomplete = 'off'; ta.wrap = 'off';
  ta.setAttribute('autocorrect', 'off'); ta.maxLength = maxLength;
  ta.setAttribute('aria-label', 'C++-Code');
  wrap.append(pre, ta);
  host.replaceChildren(gutter, wrap);

  let errors = new Set();
  let raf = 0;
  let lastLines = 0;
  const render = () => {
    raf = 0;
    renderLines(code, ta.value, errors);
    const lines = ta.value.split('\n').length;
    if (lines !== lastLines || gutInner.dataset.err !== [...errors].join(',')) {
      const f = document.createDocumentFragment();
      for (let i = 1; i <= lines; i++) { const d = document.createElement('div'); d.textContent = i; if (errors.has(i)) d.className = 'err'; f.appendChild(d); }
      gutInner.replaceChildren(f);
      gutInner.dataset.err = [...errors].join(',');
      lastLines = lines;
    }
    sync();
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(render); };
  const sync = () => {
    pre.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    gutInner.style.transform = `translateY(${-ta.scrollTop}px)`;
  };
  ta.addEventListener('scroll', sync);

  const insert = (text) => {
    // execCommand erhält die Rückgängig-Funktion des Browsers; sonst setRangeText
    if (!document.execCommand || !document.execCommand('insertText', false, text)) {
      ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  const lineStartOf = (pos) => ta.value.lastIndexOf('\n', pos - 1) + 1;

  ta.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); onSubmit && onSubmit(); return; }
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const { selectionStart: s, selectionEnd: en, value: v } = ta;
      if (s !== en && v.slice(s, en).includes('\n') || e.shiftKey) {
        // Block ein-/ausrücken
        const ls = lineStartOf(s);
        const block = v.slice(ls, en);
        const next = e.shiftKey ? block.replace(/^( {1,4}|\t)/gm, '') : block.replace(/^/gm, '    ');
        ta.setSelectionRange(ls, en);
        insert(next);
        ta.setSelectionRange(ls, ls + next.length);
      } else insert('    ');
      return;
    }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const s = ta.selectionStart;
      const v = ta.value;
      const cur = v.slice(lineStartOf(s), s);
      let indent = (cur.match(/^[ \t]*/) || [''])[0];
      if (/\{\s*$/.test(cur)) indent += '    ';
      insert('\n' + indent);
      return;
    }
    if (e.key === '}' && !e.ctrlKey) {
      const s = ta.selectionStart;
      const ls = lineStartOf(s);
      const before = ta.value.slice(ls, s);
      if (before.length >= 4 && /^ +$/.test(before) && ta.selectionStart === ta.selectionEnd) {
        e.preventDefault();
        ta.setSelectionRange(s - 4, s);
        insert('}');
      }
    }
  });

  // Tippgeschwindigkeit: nur eingetippte Zeichen (kein Einfügen), Pausen > 5 s zählen nicht
  let lastKey = 0;
  ta.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'insertText' || e.inputType === 'insertLineBreak') {
      const now = performance.now();
      const gap = lastKey ? now - lastKey : 0;
      lastKey = now;
      onTyping && onTyping((e.data || '\n').length, gap > 0 && gap < 5000 ? gap : 0);
    }
  });
  ta.addEventListener('input', () => { schedule(); onInput && onInput(ta.value); });

  const api = {
    get value() { return ta.value; },
    set value(v) { ta.value = String(v ?? '').slice(0, maxLength); ta.scrollTop = 0; ta.scrollLeft = 0; render(); },
    set readOnly(b) { ta.readOnly = !!b; host.classList.toggle('readonly', !!b); },
    focus: () => ta.focus(),
    textarea: ta,
    setErrors(lines) { errors = new Set(lines || []); lastLines = -1; render(); },
    gotoLine(line) {
      const lines = ta.value.split('\n');
      let pos = 0;
      for (let i = 0; i < Math.min(line - 1, lines.length); i++) pos += lines[i].length + 1;
      ta.focus();
      ta.setSelectionRange(pos, pos + (lines[line - 1] || '').length);
      const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
      ta.scrollTop = Math.max(0, (line - 4) * lh);
      sync();
    },
  };
  render();
  return api;
}
