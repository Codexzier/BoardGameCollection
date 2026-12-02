/* DevDesk – Prüf-Engine.
 *
 * Arbeitet ausschließlich auf dem Syntaxbaum, den tree-sitter aus dem Spielercode
 * erzeugt. Der Code wird NIE kompiliert, ausgeführt oder per eval verarbeitet –
 * er ist für dieses Modul nur Text bzw. ein Baum aus Knoten.
 *
 * Läuft unverändert im Browser und unter Node (automatischer Test).
 */

export const MAX_CODE_BYTES = 10 * 1024;
export const DEFAULT_THRESHOLDS = { pass: 80, fail: 50 };

/* ------------------------------------------------------------------ */
/* Hilfen für Knoten                                                   */
/* ------------------------------------------------------------------ */
const prop = (n, k) => (typeof n[k] === 'function' ? n[k]() : n[k]);
const kids = (n) => n.namedChildren || [];
const field = (n, f) => (n ? n.childForFieldName(f) : null);

function* walk(node) {
  const stack = [node];
  while (stack.length) {
    const n = stack.pop();
    yield n;
    const c = kids(n);
    for (let i = c.length - 1; i >= 0; i--) stack.push(c[i]);
  }
}
const findAll = (roots, pred) => {
  const out = [];
  for (const r of roots) for (const n of walk(r)) if (pred(n)) out.push(n);
  return out;
};
const lineOf = (n) => n.startPosition.row + 1;
const opOf = (n) => {
  const o = field(n, 'operator');
  if (o) return o.type;
  // Ersatz: erstes unbenanntes Kind zwischen den Operanden
  for (const c of n.children || []) if (!c.isNamed) return c.type;
  return '';
};
/** Namen normalisieren: Leerzeichen weg, führendes std:: weg */
export const normName = (s) => String(s || '').replace(/\s+/g, '').replace(/^::/, '').replace(/^std::/, '').replace(/^ranges::/, '');
/** Typen normalisieren: const, &, std::, Leerzeichen ignorieren */
export const normType = (s) => String(s || '').replace(/\bconst\b/g, '').replace(/&/g, '').replace(/\bstd::/g, '').replace(/\s+/g, '');

function innermostName(declarator) {
  let d = declarator;
  for (let guard = 0; d && guard < 20; guard++) {
    if (['identifier', 'field_identifier', 'type_identifier', 'destructor_name', 'operator_name'].includes(d.type)) return d.text;
    if (d.type === 'qualified_identifier') { d = field(d, 'name'); continue; }
    const next = field(d, 'declarator');
    if (next) { d = next; continue; }
    const k = kids(d);
    d = k[k.length - 1];
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Funktionen                                                          */
/* ------------------------------------------------------------------ */
function functionDeclarator(fnDef) {
  let d = field(fnDef, 'declarator');
  for (let guard = 0; d && guard < 10; guard++) {
    if (d.type === 'function_declarator') return d;
    d = field(d, 'declarator') || kids(d)[0];
  }
  return null;
}
export function functions(root) {
  const out = [];
  for (const n of walk(root)) {
    if (n.type !== 'function_definition') continue;
    const fd = functionDeclarator(n);
    if (!fd) continue;
    const nameNode = field(fd, 'declarator');
    const qname = nameNode ? nameNode.text : '';
    const name = innermostName(nameNode) || qname;
    const params = kids(field(fd, 'parameters') || { namedChildren: [] })
      .filter(p => p.type === 'parameter_declaration' || p.type === 'optional_parameter_declaration')
      .map(p => {
        const pname = innermostName(field(p, 'declarator'));
        let t = p.text;
        const dv = field(p, 'default_value');
        if (dv) t = t.slice(0, dv.startIndex - p.startIndex).replace(/=\s*$/, '');
        if (pname) t = t.replace(new RegExp('\\b' + pname + '\\b(?![\\s\\S]*\\b' + pname + '\\b)'), '');
        return { name: pname, type: normType(t) };
      });
    const typeNode = field(n, 'type');
    out.push({ node: n, name, qname: normName(qname), params, retType: normType(typeNode ? typeNode.text : ''), body: field(n, 'body') });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Schleifen                                                           */
/* ------------------------------------------------------------------ */
const LOOP_KIND = { for_statement: 'for', while_statement: 'while', do_statement: 'do', for_range_loop: 'range_for' };
function callName(call) {
  const f = field(call, 'function');
  if (!f) return '';
  if (f.type === 'field_expression') return normName(field(f, 'field')?.text || '');
  if (f.type === 'template_function') return normName(field(f, 'name')?.text || '');
  return normName(f.text);
}
function isForEach(n) {
  return n.type === 'call_expression' && callName(n) === 'for_each' && kids(field(n, 'arguments') || { namedChildren: [] }).some(a => a.type === 'lambda_expression');
}
const loopKind = (n) => LOOP_KIND[n.type] || (isForEach(n) ? 'for_each' : null);

function idsIn(node) { return node ? findAll([node], x => x.type === 'identifier').map(x => x.text) : []; }

function loopVars(n, kind) {
  if (kind === 'for') {
    const init = field(n, 'initializer');
    if (init) {
      if (init.type === 'declaration') return kids(init).filter(d => d.type === 'init_declarator' || d.type === 'identifier').map(d => innermostName(d.type === 'identifier' ? d : field(d, 'declarator'))).filter(Boolean);
      const asg = findAll([init], x => x.type === 'assignment_expression')[0];
      if (asg) return idsIn(field(asg, 'left')).slice(0, 1);
    }
    const upd = field(n, 'update');
    if (upd) return idsIn(upd).slice(0, 1);
    return idsIn(field(n, 'condition')).slice(0, 1);
  }
  if (kind === 'range_for') return [innermostName(field(n, 'declarator'))].filter(Boolean);
  if (kind === 'for_each') {
    const lam = kids(field(n, 'arguments')).find(a => a.type === 'lambda_expression');
    const params = findAll([field(lam, 'declarator') || lam], x => x.type === 'parameter_declaration');
    return params.map(p => innermostName(field(p, 'declarator'))).filter(Boolean);
  }
  // while / do: Variablen der Bedingung, die im Rumpf verändert werden
  const cond = field(n, 'condition');
  const condIds = new Set(idsIn(cond));
  const body = field(n, 'body');
  const changed = findAll([body], x => x.type === 'update_expression' || x.type === 'assignment_expression')
    .map(x => idsIn(field(x, x.type === 'update_expression' ? 'argument' : 'left'))[0]).filter(v => v && condIds.has(v));
  return [...new Set(changed.length ? changed : [...condIds].slice(0, 1))];
}

export function loops(scopes) {
  const out = [];
  const seen = new Set();
  for (const s of scopes) for (const n of walk(s)) {
    const kind = loopKind(n);
    if (!kind || seen.has(n.id)) continue;
    seen.add(n.id);
    let depth = 1, p = n.parent, parentLoop = null;
    while (p && !scopes.some(sc => sc.id === p.id)) { if (loopKind(p)) { depth++; if (!parentLoop) parentLoop = p; } p = p.parent; }
    out.push({ node: n, kind, depth, vars: loopVars(n, kind), parentLoop });
  }
  return out;
}
const loopBody = (l) => l.kind === 'for_each' ? field(kids(field(l.node, 'arguments')).find(a => a.type === 'lambda_expression'), 'body') : field(l.node, 'body');

/* ------------------------------------------------------------------ */
/* Bereich (scope) einer Regel                                         */
/* ------------------------------------------------------------------ */
function scopeOf(ctx, rule) {
  if (!rule.in) return { roots: [ctx.root] };
  const want = String(rule.in);
  const fns = ctx.fns.filter(f => f.name === want || f.qname === normName(want));
  if (!fns.length) return { roots: [], missing: `Funktion ${want}() nicht gefunden` };
  return { roots: fns.map(f => f.body).filter(Boolean), fns };
}

/* ------------------------------------------------------------------ */
/* Ausdrücke                                                           */
/* ------------------------------------------------------------------ */
const SIZE_CALLS = ['size', 'length', 'ssize'];
function isSizeExpr(n) {
  return !!findAll([n], x => x.type === 'call_expression' && SIZE_CALLS.includes(callName(x))).length;
}
const isLiteral = (n) => n && ['number_literal', 'string_literal', 'char_literal', 'true', 'false', 'raw_string_literal', 'concatenated_string', 'nullptr'].includes(n.type);
function unwrap(n) { while (n && (n.type === 'parenthesized_expression' || n.type === 'condition_clause')) n = kids(n)[0]; return n; }
function comparisons(n) {
  return findAll([n], x => x.type === 'binary_expression' && ['<', '<=', '>', '>=', '!=', '=='].includes(opOf(x)));
}
/** Element-Zugriff a[i] oder a.at(i) → { base, index } */
function elementAccess(n) {
  n = unwrap(n);
  if (!n) return null;
  if (n.type === 'subscript_expression') {
    const idx = field(n, 'indices') || field(n, 'index');
    return { base: field(n, 'argument'), index: idx ? (kids(idx)[0] || idx) : null, node: n };
  }
  if (n.type === 'call_expression' && callName(n) === 'at') {
    const f = field(n, 'function');
    return { base: field(f, 'argument'), index: kids(field(n, 'arguments'))[0], node: n };
  }
  return null;
}
function accessChain(n) {
  // t[i][j] → [i, j] (Reihenfolge wie geschrieben), base = t
  const idx = [];
  let cur = n, base = null;
  for (let g = 0; g < 6; g++) {
    const a = elementAccess(cur);
    if (!a) { base = cur; break; }
    idx.unshift(a.index);
    cur = a.base;
  }
  return { base, idx };
}

/* ------------------------------------------------------------------ */
/* Akkumulatoren                                                        */
/* ------------------------------------------------------------------ */
const ACC_OPS = ['+=', '-=', '*=', '/=', '|=', '&=', '^=', '%='];
function accumulators(scopeRoots, allowed) {
  const out = new Map(); // name → line
  const ls = loops(scopeRoots);
  for (const l of ls) {
    const body = loopBody(l);
    if (!body) continue;
    for (const x of walk(body)) {
      let target = null, op = null;
      if (x.type === 'update_expression') { target = field(x, 'argument'); op = opOf(x); }
      else if (x.type === 'assignment_expression') {
        op = opOf(x); target = field(x, 'left');
        if (op === '=') {
          // x = x + y  bzw.  x = max(x, y)
          const right = field(x, 'right');
          const tname = target && (elementAccess(target)?.base?.text || target.text);
          if (!right || !tname || !idsIn(right).includes(tname.replace(/\W.*$/, ''))) continue;
          op = '= x+';
        }
      } else continue;
      if (allowed && !allowed.includes(op) && !(op === '= x+' && allowed.includes('='))) continue;
      if (!allowed && !(ACC_OPS.includes(op) || op === '++' || op === '--' || op === '= x+')) continue;
      const acc = elementAccess(target);
      const name = acc ? unwrap(acc.base)?.text : target?.text;
      if (!name || l.vars.includes(name)) continue; // Schleifenzähler zählt nicht
      if (!out.has(name)) out.set(name, { line: lineOf(x), op, viaSubscript: !!acc });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Regeltypen                                                           */
/* ------------------------------------------------------------------ */
const RULES = {
  requires_function(ctx, r) {
    const cands = ctx.fns.filter(f => f.name === r.name || f.qname === normName(r.name));
    if (!cands.length) return { ok: false, detail: `Funktion ${r.name}() fehlt` };
    if (r.params) {
      const want = r.params.map(normType);
      const okSig = cands.find(f => f.params.length === want.length && f.params.every((p, i) => !want[i] || p.type === want[i] || p.type.replace(/^unsigned/, '') === want[i]));
      if (!okSig) return { ok: false, detail: `Signatur von ${r.name}() passt nicht – erwartet (${r.params.join(', ')})` };
    }
    if (r.returns && !cands.some(f => f.retType === normType(r.returns))) return { ok: false, detail: `${r.name}() soll ${r.returns} zurückgeben` };
    return { ok: true };
  },

  loop_count(ctx, r, sc) {
    const ls = loops(sc.roots).filter(l => !r.variants || r.variants.includes(l.kind));
    const ok = ls.length >= (r.min ?? 1) && (r.max == null || ls.length <= r.max);
    return { ok, detail: ok ? '' : `${ls.length} Schleife(n) gefunden, erwartet ${r.min ?? 1}${r.max != null ? '–' + r.max : '+'}` };
  },

  nested_loops(ctx, r, sc) {
    const ls = loops(sc.roots).filter(l => !r.variants || r.variants.includes(l.kind));
    const max = ls.reduce((m, l) => Math.max(m, l.depth), 0);
    const ok = max >= (r.depth ?? 2) && (r.max == null || max <= r.max);
    return { ok, detail: ok ? '' : `Verschachtelungstiefe ${max}, erwartet ${r.depth ?? 2}` };
  },

  loop_variants(ctx, r, sc) {
    const ls = loops(sc.roots);
    if (!ls.length) return { ok: false, detail: 'Keine Schleife gefunden' };
    const bad = ls.filter(l => !r.allowed.includes(l.kind));
    return { ok: !bad.length, detail: bad.length ? `Nicht vorgesehene Schleifenart: ${[...new Set(bad.map(b => b.kind))].join(', ')} (Zeile ${lineOf(bad[0].node)})` : '' };
  },

  distinct_index_vars(ctx, r, sc) {
    const ls = loops(sc.roots);
    const need = r.min ?? 2;
    // Für jede innerste Schleife die Kette nach außen ablaufen
    let best = 0, clash = null;
    for (const l of ls) {
      const chain = [];
      let cur = l;
      while (cur) { chain.push(cur); cur = cur.parentLoop ? ls.find(x => x.node.id === cur.parentLoop.id) : null; }
      if (chain.length < need) continue;
      const names = chain.map(c => c.vars[0]).filter(Boolean);
      const uniq = new Set(names);
      if (uniq.size < names.length) clash = names.find((v, i) => names.indexOf(v) !== i);
      best = Math.max(best, uniq.size);
    }
    const ok = best >= need;
    return { ok, detail: ok ? '' : clash ? `Innere und äußere Schleife verwenden beide „${clash}“` : `Weniger als ${need} verschachtelte Schleifen mit eigener Variable` };
  },

  loop_bound(ctx, r, sc) {
    const ls = loops(sc.roots).filter(l => l.kind === 'for' || l.kind === 'while' || l.kind === 'do' || (r.range_for_ok !== false && (l.kind === 'range_for' || l.kind === 'for_each')));
    let rel = ls;
    if (r.loops === 'outer') rel = ls.filter(l => l.depth === 1);
    if (r.loops === 'inner') rel = ls.filter(l => l.depth > 1);
    if (!rel.length) return r.skip_if_no_loops && !ls.length ? { ok: true } : { ok: false, detail: 'Keine passende Schleife gefunden' };
    const inits = initializers(sc.roots);
    // Größe direkt (v.size()) oder über eine Hilfsvariable (int n = v.size(); … i < n / 2)
    const sizeish = (n, d = 0) => !!n && (isSizeExpr(n) || (d < 3 && idsIn(n).some(id => inits.has(id) && sizeish(inits.get(id), d + 1))));
    for (const l of rel) {
      if (l.kind === 'range_for' || l.kind === 'for_each') continue;
      const cond = field(l.node, 'condition');
      const v = l.vars[0];
      const cmp = comparisons(cond).find(c => idsIn(field(c, 'left')).includes(v) || idsIn(field(c, 'right')).includes(v));
      if (!cmp) return { ok: false, detail: `Abbruchbedingung der Schleife in Zeile ${lineOf(l.node)} vergleicht „${v}“ nicht` };
      let op = opOf(cmp), left = field(cmp, 'left'), right = field(cmp, 'right');
      if (!idsIn(left).includes(v)) { [left, right] = [right, left]; op = { '<': '>', '<=': '>=', '>': '<', '>=': '<=' }[op] || op; }
      const other = right;
      const up = op === '<' || op === '<=' || op === '!=';
      if (up) {
        const sizeLike = sizeish(other) || (other.type === 'identifier' && (!r.names || r.names.includes(other.text)));
        if (isLiteral(other) && !r.allow_literal) return { ok: false, detail: `Zeile ${lineOf(cmp)}: feste Grenze „${cmp.text}“ – nutze die Größe der Daten` };
        if (!sizeLike && !r.allow_any) return { ok: false, detail: `Zeile ${lineOf(cmp)}: „${cmp.text}“ nutzt nicht die Größe der Daten` };
        if (op === '<=') return { ok: false, detail: `Zeile ${lineOf(cmp)}: „${cmp.text}“ – möglicher Off-by-one (letzter Index ist size() - 1, also besser <)` };
      } else {
        // Rückwärts: i >= 0 / i > 0
        const decl = findAll([field(l.node, 'initializer') || l.node], x => x.type === 'declaration')[0];
        const unsignedVar = decl && /\b(size_t|unsigned)\b/.test(field(decl, 'type')?.text || '');
        if (op === '>=' && unsignedVar && other.text.trim() === '0') return { ok: false, detail: `Zeile ${lineOf(cmp)}: „${v}“ ist vorzeichenlos (size_t) und nie negativ – „${cmp.text}“ endet nie` };
        if (!['0', '-1'].includes(other.text.trim()) && !isSizeExpr(other) && other.type !== 'identifier') return { ok: false, detail: `Zeile ${lineOf(cmp)}: ungewöhnliche Abbruchbedingung „${cmp.text}“` };
      }
    }
    return { ok: true };
  },

  loop_direction(ctx, r, sc) {
    const ls = loops(sc.roots).filter(l => l.kind === 'for' || l.kind === 'while' || l.kind === 'do');
    const down = ls.find(l => {
      const v = l.vars[0];
      const upd = l.kind === 'for' ? field(l.node, 'update') : loopBody(l);
      return findAll([upd], x => (x.type === 'update_expression' && opOf(x) === '--' && idsIn(x).includes(v)) || (x.type === 'assignment_expression' && opOf(x) === '-=' && idsIn(field(x, 'left')).includes(v))).length;
    });
    const want = r.direction || 'down';
    const ok = want === 'down' ? !!down : ls.some(l => l !== down);
    return { ok, detail: ok ? '' : want === 'down' ? 'Keine rückwärts laufende Schleife gefunden' : 'Keine vorwärts laufende Schleife gefunden' };
  },

  access_pattern(ctx, r, sc) {
    const dims = r.dims ?? 2;
    const ls = loops(sc.roots);
    const accesses = findAll(sc.roots, x => elementAccess(x) && !(x.parent && elementAccess(x.parent) && (elementAccess(x.parent).base?.id === x.id)));
    let swapped = null;
    for (const a of accesses) {
      const { idx } = accessChain(a);
      if (idx.length < dims) continue;
      if (r.loop_vars === false) return { ok: true };
      const names = idx.map(i => (i && i.type === 'identifier') ? i.text : null);
      if (names.some(n => !n)) continue;
      const owners = names.map(n => ls.filter(l => l.vars.includes(n)).sort((x, y) => x.depth - y.depth)[0]);
      if (owners.some(o => !o)) continue;
      const depths = owners.map(o => o.depth);
      if (depths.every((d, i) => i === 0 || d > depths[i - 1])) return { ok: true };
      swapped = a;
    }
    if (swapped) return { ok: false, detail: `Zeile ${lineOf(swapped)}: „${swapped.text}“ – Indizes vertauscht? Zuerst die Zeile (äußere Schleife), dann die Spalte` };
    return { ok: false, detail: `Zugriff wie tabelle[zeile][spalte] mit den Schleifenvariablen fehlt` };
  },

  uses_any(ctx, r, sc) {
    const want = r.any.map(normName);
    const kind = r.kind || 'any';
    for (const n of findAll(sc.roots, () => true)) {
      let name = null;
      if ((kind === 'type' || kind === 'any') && (n.type === 'type_identifier' || n.type === 'qualified_identifier' || n.type === 'template_type')) {
        name = n.type === 'template_type' ? field(n, 'name')?.text : n.text;
        if (n.type === 'qualified_identifier' && field(n, 'name')?.type === 'template_type') name = field(field(n, 'name'), 'name').text;
      }
      if (!name && (kind === 'call' || kind === 'any') && n.type === 'call_expression') name = callName(n);
      if (!name && kind === 'any' && (n.type === 'identifier' || n.type === 'field_identifier')) name = n.text;
      if (name && want.includes(normName(name))) return { ok: true };
    }
    return { ok: false, detail: `Keins davon verwendet: ${r.any.join(', ')}` };
  },

  accumulator(ctx, r, sc) {
    const acc = accumulators(sc.roots, r.ops);
    const list = [...acc.entries()].filter(([, v]) => r.target === 'subscript' ? v.viaSubscript : r.target === 'variable' ? !v.viaSubscript : true);
    return { ok: list.length > 0, detail: list.length ? '' : 'Keine Variable wird in der Schleife aufaddiert bzw. verändert' };
  },

  returns(ctx, r, sc) {
    const rets = findAll(sc.roots, x => x.type === 'return_statement').filter(x => kids(x).length);
    if (!rets.length) return { ok: false, detail: 'Kein return mit Wert gefunden' };
    if (r.of === 'accumulator') {
      const acc = accumulators(sc.roots);
      if (rets.some(x => acc.has(unwrap(kids(x)[0]).text))) return { ok: true };
      return { ok: false, detail: 'Zurückgegeben wird nicht die in der Schleife berechnete Variable' };
    }
    if (r.of === 'variable' || r.not_literal) {
      if (rets.some(x => !isLiteral(unwrap(kids(x)[0])))) return { ok: true };
      return { ok: false, detail: 'Es wird nur ein fester Wert zurückgegeben' };
    }
    return { ok: true };
  },

  class_structure(ctx, r) {
    const cls = findAll([ctx.root], x => (x.type === 'class_specifier' || x.type === 'struct_specifier') && field(x, 'name')?.text === r.name && field(x, 'body'))[0];
    if (!cls) return { ok: false, detail: `Klasse ${r.name} fehlt` };
    let access = cls.type === 'class_specifier' ? 'private' : 'public';
    const priv = [], pub = new Set(), all = new Set();
    for (const c of kids(field(cls, 'body'))) {
      if (c.type === 'access_specifier') { access = c.text.replace(/\s|:/g, ''); continue; }
      const isFn = c.type === 'function_definition' || (c.type === 'field_declaration' && findAll([field(c, 'declarator') || c], x => x.type === 'function_declarator').length);
      if (isFn) {
        const fd = c.type === 'function_definition' ? functionDeclarator(c) : findAll([c], x => x.type === 'function_declarator')[0];
        const nm = innermostName(field(fd, 'declarator'));
        all.add(nm);
        if (access === 'public') pub.add(nm);
      } else if (c.type === 'field_declaration' && access !== 'public') priv.push(c);
    }
    const missing = [];
    if (priv.length < (r.private_members ?? 1)) missing.push(`mindestens ${r.private_members ?? 1} privates Datenelement`);
    for (const m of r.methods || []) {
      if (!all.has(m)) missing.push(`Methode ${m}()`);
      else if (r.public_methods !== false && !pub.has(m)) missing.push(`${m}() ist nicht public`);
    }
    return { ok: !missing.length, detail: missing.length ? 'Es fehlt: ' + missing.join(', ') : '' };
  },

  forbidden(ctx, r, sc) {
    const found = [];
    for (const c of r.constructs || []) {
      if (c === 'goto') { const g = findAll(sc.roots, x => x.type === 'goto_statement')[0]; if (g) found.push(`goto (Zeile ${lineOf(g)})`); }
      if (c === 'constant_return' || c === 'empty_function') {
        const fns = r.in ? ctx.fns.filter(f => f.name === r.in) : ctx.fns.filter(f => f.name !== 'main');
        for (const f of fns) {
          if (!f.body) continue;
          const stmts = kids(f.body).filter(x => x.type !== 'comment');
          const hasLogic = findAll([f.body], x => loopKind(x) || ['if_statement', 'switch_statement', 'call_expression', 'conditional_expression', 'throw_statement', 'assignment_expression', 'update_expression', 'binary_expression'].includes(x.type)).length;
          const rets = findAll([f.body], x => x.type === 'return_statement');
          if (c === 'empty_function' && !stmts.length && f.retType !== 'void') found.push(`${f.name}() ist leer`);
          if (c === 'constant_return' && !hasLogic && rets.length && rets.every(x => !kids(x).length || isLiteral(unwrap(kids(x)[0])) || kids(x)[0].type === 'initializer_list')) found.push(`${f.name}() gibt nur einen festen Wert zurück`);
        }
      }
      if (c === 'using_namespace_std') { const u = findAll([ctx.root], x => x.type === 'using_declaration' && /namespace\s+std/.test(x.text))[0]; if (u) found.push('using namespace std'); }
      if (typeof c === 'object' && c.call) { const k = findAll(sc.roots, x => x.type === 'call_expression' && normName(callName(x)) === normName(c.call))[0]; if (k) found.push(`${c.call}() (Zeile ${lineOf(k)})`); }
    }
    return { ok: !found.length, detail: found.length ? 'Gefunden: ' + found.join(', ') : '' };
  },

  contains(ctx, r, sc) {
    const types = [].concat(r.node);
    let nodes = findAll(sc.roots, x => types.includes(x.type));
    if (r.condition_ops || r.condition_literal != null) {
      nodes = nodes.filter(n => {
        const cond = field(n, 'condition') || n;
        const cmps = comparisons(cond);
        if (r.condition_ops && !cmps.some(c => r.condition_ops.includes(opOf(c)))) return false;
        if (r.condition_literal != null && !findAll([cond], x => x.type === 'number_literal' && Number(x.text.replace(/[fFlLuU]+$/, '')) === Number(r.condition_literal)).length) return false;
        return true;
      });
    }
    if (r.call) nodes = nodes.filter(n => n.type === 'call_expression' && [].concat(r.call).map(normName).includes(callName(n)));
    if (r.has_child) nodes = nodes.filter(n => findAll([n], x => x.id !== n.id && [].concat(r.has_child).includes(x.type)).length);
    if (r.inside) nodes = nodes.filter(n => { let p = n.parent; while (p) { if ((r.inside === 'loop' && loopKind(p)) || p.type === r.inside) return true; p = p.parent; } return false; });
    if (r.argument_of) {
      const passed = lambdasPassedTo(sc.roots, r.argument_of);
      nodes = nodes.filter(n => {
        if (n.type === 'lambda_expression' && passed.some(l => l.id === n.id)) return true;
        let p = n.parent;
        while (p) { if (p.type === 'call_expression' && [].concat(r.argument_of).map(normName).includes(callName(p))) return true; p = p.parent; }
        return false;
      });
    }
    if (r.catch_type) nodes = nodes.filter(n => [].concat(r.catch_type).some(t => normName(field(n, 'parameters')?.text || '').includes(normName(t))));
    const min = r.min ?? 1;
    const ok = nodes.length >= min && (r.max == null || nodes.length <= r.max);
    return { ok, detail: ok ? '' : `${nodes.length}× gefunden, erwartet ${min}${r.max != null ? '–' + r.max : '+'}` };
  },

  compare_elements(ctx, r, sc) {
    const inits = initializers(sc.roots);
    for (const c of sc.roots.flatMap(root => comparisons(root))) {
      if (!['==', '!='].includes(opOf(c))) continue;
      const a = elementAccessDeep(field(c, 'left'), inits), b = elementAccessDeep(field(c, 'right'), inits);
      if (a && b && unwrap(a.base)?.text === unwrap(b.base)?.text && a.index?.text !== b.index?.text) return { ok: true };
    }
    return { ok: false, detail: 'Kein Vergleich eines Zeichens vorne mit einem Zeichen hinten gefunden' };
  },

  multi_field_compare(ctx, r, sc) {
    let lambdas = findAll(sc.roots, x => x.type === 'lambda_expression');
    if (r.argument_of) lambdas = lambdasPassedTo(sc.roots, r.argument_of);
    if (!lambdas.length) return { ok: false, detail: r.argument_of ? `Kein Lambda als Vergleich an ${[].concat(r.argument_of)[0]}() übergeben` : 'Kein Lambda gefunden' };
    let best = 0;
    for (const l of lambdas) {
      const fieldsUsed = new Set();
      for (const c of [...comparisons(l), ...findAll([l], x => x.type === 'call_expression' && callName(x) === 'tie')]) {
        for (const f of findAll([c], x => x.type === 'field_expression')) fieldsUsed.add(field(f, 'field')?.text);
      }
      best = Math.max(best, fieldsUsed.size);
    }
    const ok = best >= (r.min ?? 2);
    return { ok, detail: ok ? '' : `Der Vergleich nutzt nur ${best} Feld(er), erwartet ${r.min ?? 2}` };
  },

  max_search(ctx, r, sc) {
    const ls = loops(sc.roots);
    for (const l of ls) {
      for (const ifs of findAll([loopBody(l)], x => x.type === 'if_statement')) {
        const cmp = comparisons(field(ifs, 'condition')).find(c => ['>', '<', '>=', '<='].includes(opOf(c)));
        const cons = field(ifs, 'consequence');
        if (cmp && cons && findAll([cons], x => x.type === 'assignment_expression').length) return { ok: true };
      }
      const maxCall = findAll([loopBody(l)], x => x.type === 'call_expression' && callName(x) === 'max');
      if (maxCall.length) return { ok: true };
    }
    return { ok: false, detail: 'Keine Suche nach dem Maximum (Vergleich + Merken des besten Werts) in einer Schleife' };
  },

  one_of(ctx, r) {
    let bestDetail = '';
    for (const sub of r.rules) {
      const res = evalRule(ctx, Object.assign({ in: r.in }, sub));
      if (res.ok) return { ok: true };
      bestDetail = bestDetail || res.detail;
    }
    return { ok: false, detail: r.detail || bestDetail };
  },

  all_of(ctx, r) {
    for (const sub of r.rules) {
      const res = evalRule(ctx, Object.assign({ in: r.in }, sub));
      if (!res.ok) return res;
    }
    return { ok: true };
  },
};
/* Lokale Variablen mit Initialisierer: name → Wert-Knoten (z. B. char a = text[i];) */
function initializers(roots) {
  const m = new Map();
  for (const d of findAll(roots, x => x.type === 'init_declarator')) {
    const id = field(d, 'declarator'), v = field(d, 'value');
    if (id && id.type === 'identifier' && v) m.set(id.text, v);
  }
  return m;
}
/* Elementzugriff in einem Ausdruck finden – auch eingepackt (tolower(text[i])) oder über eine Hilfsvariable */
function elementAccessDeep(n, inits, depth = 0) {
  n = unwrap(n);
  if (!n || depth > 3) return null;
  const direct = elementAccess(n);
  if (direct) return direct;
  if (n.type === 'identifier' && inits.has(n.text)) return elementAccessDeep(inits.get(n.text), inits, depth + 1);
  for (const x of walk(n)) {
    if (x.id === n.id) continue;
    const a = elementAccess(x);
    if (a) return a;
    if (x.type === 'identifier' && inits.has(x.text) && x.parent?.type !== 'field_expression') {
      const b = elementAccessDeep(inits.get(x.text), inits, depth + 1);
      if (b) return b;
    }
  }
  return null;
}
/* Lambdas, die (direkt oder über eine Variable) an einen der Aufrufe übergeben werden */
function lambdasPassedTo(roots, names) {
  names = [].concat(names).map(normName);
  const calls = findAll(roots, x => x.type === 'call_expression' && names.includes(callName(x)));
  const out = [];
  for (const l of findAll(roots, x => x.type === 'lambda_expression')) {
    let p = l.parent, hit = false;
    while (p && !hit) { if (calls.some(c => c.id === p.id)) hit = true; p = p.parent; }
    if (!hit && l.parent?.type === 'init_declarator') {
      const name = field(l.parent, 'declarator')?.text;
      hit = !!name && calls.some(c => kids(field(c, 'arguments') || c).some(a => a.type === 'identifier' && a.text === name));
    }
    if (hit) out.push(l);
  }
  return out;
}

function evalRule(ctx, rule) {
  const fn = RULES[rule.type];
  if (!fn) return { ok: false, detail: `Unbekannter Regeltyp „${rule.type}“` };
  const sc = scopeOf(ctx, rule);
  if (sc.missing && !['requires_function', 'class_structure', 'one_of', 'all_of'].includes(rule.type)) return { ok: false, detail: sc.missing };
  try { return fn(ctx, rule, sc); }
  catch (e) { return { ok: false, detail: 'Regel konnte nicht ausgewertet werden: ' + e.message }; }
}
export const RULE_TYPES = Object.keys(RULES);

/* ------------------------------------------------------------------ */
/* Syntaxprüfung                                                        */
/* ------------------------------------------------------------------ */
/* Klammern zählen (Text wird nur gelesen): liefert genauere Meldungen als der
 * Parser, wenn eine Klammer fehlt – der Parser markiert dann oft die ganze Funktion. */
export function bracketErrors(src) {
  src = String(src);
  const PAIR = { ')': '(', ']': '[', '}': '{' };
  const stack = [];
  let line = 1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') { line++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; i--; continue; }
    if (c === '/' && src[i + 1] === '*') { i += 2; while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; } i++; continue; }
    if (c === '#' && /^\s*$/.test(src.slice(src.lastIndexOf('\n', i - 1) + 1, i))) { while (i < src.length && src[i] !== '\n') i++; i--; continue; }
    if (c === '"' || c === "'") {
      i++;
      while (i < src.length && src[i] !== c && src[i] !== '\n') { if (src[i] === '\\') i++; i++; }
      if (src[i] === '\n') line++;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') stack.push({ c, line });
    else if (PAIR[c]) {
      const top = stack[stack.length - 1];
      if (!top) return [{ line, col: 1, message: `„${c}“ ohne passende öffnende Klammer` }];
      if (top.c !== PAIR[c]) {
        const want = { '(': ')', '[': ']', '{': '}' }[top.c];
        // Runde/eckige Klammern stehen meist in einer Zeile → dort melden, wo sie geöffnet wurden
        if (top.c !== '{') return [{ line: top.line, col: 1, message: `Klammer „${top.c}“ wird nicht geschlossen – es fehlt „${want}“` }];
        return [{ line, col: 1, message: `„${c}“ ohne passende „${PAIR[c]}“ (offen ist noch „{“ aus Zeile ${top.line})` }];
      }
      stack.pop();
    }
  }
  if (!stack.length) return [];
  const lines = src.split('\n');
  let last = lines.length;
  while (last > 1 && !stripComment(lines[last - 1]).trim()) last--;
  const open = stack[stack.length - 1];
  const want = { '(': ')', '[': ']', '{': '}' }[open.c];
  if (open.c !== '{') return [{ line: open.line, col: 1, message: `Klammer „${open.c}“ wird nicht geschlossen – es fehlt „${want}“` }];
  const n = stack.filter(x => x.c === '{').length;
  return [{ line: last, col: 1, message: `Es fehlt „}“ am Ende – ${n > 1 ? n + ' Blöcke sind' : 'der Block aus Zeile ' + open.line + ' ist'} nicht geschlossen` }];
}

export function syntaxErrors(tree, src) {
  const root = tree.rootNode;
  if (!prop(root, 'hasError')) return [];
  const br = bracketErrors(src);
  if (br.length) return br;
  const lines = String(src).split('\n');
  const errs = [];
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (prop(n, 'isMissing')) {
      const what = n.type === 'identifier' ? 'ein Name' : `'${n.type}'`;
      // Fehlendes Zeichen: wie ein Compiler am Ende der vorherigen Codezeile melden
      let line = n.startPosition.row + 1;
      if (n.startPosition.column === firstCol(lines[line - 1])) { const p = prevCodeLine(lines, line); if (p) line = p; }
      errs.push({ line, col: n.startPosition.column + 1, message: `Es fehlt ${what}` });
      continue;
    }
    if (n.type === 'ERROR') {
      const line = n.startPosition.row + 1;
      const snippet = n.text.split('\n')[0].trim().slice(0, 32);
      const e = { line, col: n.startPosition.column + 1, message: snippet ? `Unerwartet: „${snippet}“` : 'Syntaxfehler' };
      // Heuristik: Fehler am Zeilenanfang → häufig fehlt ';' in der Zeile davor
      if (n.startPosition.column <= firstCol(lines[line - 1])) {
        const p = prevCodeLine(lines, line);
        if (p && !/[;{}:,(]\s*$/.test(stripComment(lines[p - 1])) && !/^\s*#/.test(lines[p - 1])) {
          e.line = p; e.message = `Es fehlt vermutlich ';' am Ende der Zeile (vor „${snippet.split(/\s+/)[0]}“)`;
        }
      }
      errs.push(e);
      continue;
    }
    if (prop(n, 'hasError')) { const c = n.children || []; for (let i = c.length - 1; i >= 0; i--) stack.push(c[i]); }
  }
  const seen = new Set();
  return errs.filter(e => !seen.has(e.line) && seen.add(e.line)).sort((a, b) => a.line - b.line).slice(0, 6);
}
const firstCol = (l = '') => l.length - l.trimStart().length;
const stripComment = (l = '') => l.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
function prevCodeLine(lines, line) {
  for (let i = line - 2; i >= 0; i--) if (stripComment(lines[i]).trim()) return i + 1;
  return null;
}

/* ------------------------------------------------------------------ */
/* Gesamtprüfung                                                         */
/* ------------------------------------------------------------------ */
export function byteLength(s) {
  return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : Buffer.byteLength(s, 'utf8');
}

/**
 * Prüft Code gegen eine Aufgabe.
 * @param parser  bereits initialisierter tree-sitter-Parser mit C++-Grammatik
 * @returns { syntaxErrors, steps, score, verdict, thresholds, tooLong }
 */
export function check(parser, src, task) {
  const thresholds = Object.assign({}, DEFAULT_THRESHOLDS, task.thresholds || {});
  src = String(src ?? '');
  if (byteLength(src) > MAX_CODE_BYTES) {
    return { tooLong: true, syntaxErrors: [{ line: 1, col: 1, message: `Code ist größer als ${MAX_CODE_BYTES / 1024} KB` }], steps: [], score: 0, verdict: 'syntax', thresholds };
  }
  const tree = parser.parse(src);
  try {
    const errs = syntaxErrors(tree, src);
    if (errs.length) return { syntaxErrors: errs, steps: [], score: 0, verdict: 'syntax', thresholds };
    const ctx = { root: tree.rootNode, src, fns: functions(tree.rootNode) };
    const steps = [];
    let total = 0, got = 0, fatal = false;
    for (const rule of task.rules) {
      const w = rule.weight ?? 1;
      const res = evalRule(ctx, rule);
      total += w;
      if (res.ok) got += w; else if (rule.fatal) fatal = true;
      steps.push({ ok: !!res.ok, text: res.ok ? rule.ok : (rule.fail || rule.ok), detail: res.ok ? '' : (res.detail || ''), weight: w, type: rule.type });
    }
    let score = total ? Math.round(got / total * 100) : 0;
    if (fatal) score = Math.min(score, Math.max(0, thresholds.fail - 1));
    const verdict = score >= thresholds.pass ? 'passed' : score >= thresholds.fail ? 'close' : 'failed';
    return { syntaxErrors: [], steps, score, verdict, thresholds, fatal };
  } finally {
    if (tree.delete) tree.delete();
  }
}

export const VERDICT_TEXT = {
  passed: 'Bestanden – Aufgabe gelöst',
  close: 'Fast – Abweichungen gefunden',
  failed: 'Ausführung fehlerhaft',
  syntax: 'Syntaxfehler – Prüfung abgebrochen',
};
