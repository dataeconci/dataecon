/* DataEcon.Ci - interpréteur d'un sous-ensemble de VBA, branché sur le moteur de tableur */
(function (root) {
  'use strict';
  const XL = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./xl_engine.js') : root.XL;
  const { Ref, Arr, XLError } = XL;

  class VbaError extends Error { constructor(num, desc, line) { super(desc); this.num = num; this.desc = desc; this.line = line; } }
  const RT = (n, d) => new VbaError(n, d);
  class Signal { constructor(k) { this.k = k; } }
  class VArr { constructor(dims, init) { this.dims = dims; let n = 1; for (const d of dims) n *= (d.ub - d.lb + 1); this.data = new Array(Math.max(0, n)).fill(init === undefined ? null : init); }
    idx(ix) { let o = 0; if (ix.length !== this.dims.length) throw RT(9, "L'indice n'appartient pas à la sélection"); for (let k = 0; k < ix.length; k++) { const d = this.dims[k], i = Math.trunc(num(ix[k])); if (i < d.lb || i > d.ub) throw RT(9, "L'indice n'appartient pas à la sélection"); o = o * (d.ub - d.lb + 1) + (i - d.lb); } return o; } }
  const EMPTY = null;

  /* ---------- lexer ---------- */
  function lex(src) {
    const toks = []; const lines = src.replace(/\r/g, '').split('\n'); let cont = '';
    const L = [];
    for (let i = 0; i < lines.length; i++) { let ln = lines[i]; if (/\s_\s*$/.test(ln) && !/^\s*'/.test(ln)) { cont += ln.replace(/\s_\s*$/, ' '); continue; } L.push({ t: cont + ln, n: i + 1 - (cont ? cont.split('').length ? 0 : 0 : 0) }); cont = ''; }
    for (let li = 0; li < L.length; li++) {
      const s = L[li].t; const lineNo = L[li].n; let i = 0; const n = s.length;
      while (i < n) {
        const ch = s[i];
        if (ch === ' ' || ch === '\t') { i++; continue; }
        if (ch === "'") break;
        if (ch === '"') { let j = i + 1, v = ''; while (j < n) { if (s[j] === '"') { if (s[j + 1] === '"') { v += '"'; j += 2; continue; } break; } v += s[j++]; } toks.push({ t: 'str', v, line: lineNo }); i = j + 1; continue; }
        if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || '') && !(toks.length && /^(id|\))$/.test(toks[toks.length - 1].t)))) { const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i)); toks.push({ t: 'num', v: parseFloat(m[0]), line: lineNo }); i += m[0].length; continue; }
        if (ch === '#') { const j = s.indexOf('#', i + 1); if (j > 0) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.slice(i + 1, j)); if (m) { toks.push({ t: 'num', v: XL.serial(+m[3], +m[1], +m[2]), line: lineNo }); i = j + 1; continue; } } }
        if (/[A-Za-zÀ-ÿ_]/.test(ch)) { let j = i; while (j < n && /[A-Za-zÀ-ÿ0-9_]/.test(s[j])) j++; let id = s.slice(i, j); if (s[j] === '$') j++; if (id.toLowerCase() === 'rem' && toks.length === 0 || (id.toLowerCase() === 'rem' && toks[toks.length - 1].t === 'nl')) break; toks.push({ t: 'id', v: id, l: id.toLowerCase(), line: lineNo }); i = j; continue; }
        const two = s.slice(i, i + 2);
        if (two === ':=') { toks.push({ t: 'op', v: ':=', line: lineNo }); i += 2; continue; }
        if (two === '<>' || two === '<=' || two === '>=') { toks.push({ t: 'op', v: two, line: lineNo }); i += 2; continue; }
        if (ch === ':') { if (/^\s*$/.test(s.slice(i + 1)) && toks.length && toks[toks.length - 1].t === 'id' && (toks.length === 1 || toks[toks.length - 2].t === 'nl')) { toks.push({ t: 'label', v: toks.pop().v, line: lineNo }); i++; continue; } toks.push({ t: 'nl', line: lineNo }); i++; continue; }
        if ('+-*/\\^&=<>(),.'.indexOf(ch) >= 0) { toks.push({ t: ch === '(' || ch === ')' || ch === ',' || ch === '.' ? ch : 'op', v: ch, line: lineNo }); i++; continue; }
        throw new VbaError(0, 'Caractère inattendu « ' + ch + ' »', lineNo);
      }
      toks.push({ t: 'nl', line: lineNo });
    }
    toks.push({ t: 'eof', line: lines.length });
    return toks;
  }

  /* ---------- parser ---------- */
  const TYPES = { integer: 0, long: 0, double: 0, single: 0, byte: 0, currency: 0, string: '', boolean: false, variant: null, object: null, date: 0, longlong: 0 };
  function parseModule(src) {
    const toks = lex(src); let p = 0;
    const T = () => toks[p]; const isId = (l) => T().t === 'id' && T().l === l;
    const fail = (m) => { throw new VbaError(0, m, T().line); };
    const eat = (t, v) => { const k = T(); if (k.t === t && (v === undefined || k.v === v || k.l === v)) { p++; return k; } fail('Attendu : ' + (v || t)); };
    const skipNl = () => { while (T().t === 'nl') p++; };
    const mod = { procs: {}, vars: [], consts: [] };

    function parseTypeDecl() { // As [New] Type
      if (isId('as')) { p++; if (isId('new')) p++; const t = T(); p++; let ty = t.l; while (T().t === '.') { p++; ty = T().l; p++; } return ty; }
      return 'variant';
    }
    function parseDim(kind) {
      const out = [];
      do {
        if (T().t === ',') p++;
        if (isId('withevents')) p++;
        const name = eat('id').v; let dims = null;
        if (T().t === '(') { p++; dims = []; if (T().t !== ')') { for (;;) { let a = parseExpr(); let b = null; if (isId('to')) { p++; b = parseExpr(); } dims.push(b ? { lb: a, ub: b } : { lb: { k: 'num', v: 0 }, ub: a }); if (T().t === ',') { p++; continue; } break; } } eat(')'); }
        const ty = parseTypeDecl();
        out.push({ k: 'dim', name, dims, ty, line: T().line });
      } while (T().t === ',');
      return out;
    }
    function parseParams() {
      const ps = []; if (T().t === '(') { p++; while (T().t !== ')') { let byref = true; if (isId('byval')) { p++; byref = false; } else if (isId('byref')) p++; if (isId('optional')) p++; if (isId('paramarray')) p++; const nm = eat('id').v; if (T().t === '(') { p++; eat(')'); } const ty = parseTypeDecl(); let def; if (T().t === 'op' && T().v === '=') { p++; def = parseExpr(); } ps.push({ name: nm, ty, def, byref }); if (T().t === ',') p++; } eat(')'); }
      return ps;
    }
    function parseBlock(ends) {
      const body = [];
      for (;;) {
        skipNl(); const k = T();
        if (k.t === 'eof') fail('Fin de bloc manquante (' + ends[0] + ')');
        if (k.t === 'id') { const l2 = k.l + ' ' + ((toks[p + 1] && toks[p + 1].t === 'id') ? toks[p + 1].l : ''); if (ends.some(e => l2.startsWith(e) || k.l === e)) return body; }
        const st = parseStmt(); if (st) body.push(...(Array.isArray(st) ? st : [st]));
      }
    }
    function endOf(kw) { eat('id', 'end'); eat('id', kw); }
    function parseIf() {
      const line = T().line; p++; const cond = parseExpr(); eat('id', 'then');
      if (T().t !== 'nl') { // If sur une ligne
        const th = [parseStmt()]; let el = [];
        if (isId('else')) { p++; el = [parseStmt()]; }
        return { k: 'if', branches: [{ c: cond, b: th.flat() }], els: el.flat(), line };
      }
      const branches = [{ c: cond, b: parseBlock(['elseif', 'else', 'end if']) }]; let els = null;
      for (;;) {
        if (isId('elseif')) { p++; const c = parseExpr(); eat('id', 'then'); branches.push({ c, b: parseBlock(['elseif', 'else', 'end if']) }); }
        else if (isId('else')) { p++; els = parseBlock(['end if']); }
        else break;
      }
      endOf('if'); return { k: 'if', branches, els: els || [], line };
    }
    function parseSelect() {
      const line = T().line; p++; eat('id', 'case'); const subj = parseExpr(); skipNl(); const cases = []; let els = null;
      while (isId('case')) {
        p++;
        if (isId('else')) { p++; els = parseBlock(['case', 'end select']); continue; }
        const conds = [];
        do {
          if (T().t === ',') p++;
          if (isId('is')) { p++; const op = T().v; p++; conds.push({ is: op, e: parseExpr() }); }
          else { const a = parseExpr(); if (isId('to')) { p++; conds.push({ from: a, to: parseExpr() }); } else conds.push({ eq: a }); }
        } while (T().t === ',');
        cases.push({ conds, b: parseBlock(['case', 'end select']) });
      }
      endOf('select'); return { k: 'select', subj, cases, els: els || [], line };
    }
    function parseStmt() {
      const k = T(); const line = k.line;
      if (k.t === 'label') { p++; return { k: 'label', n: k.v }; }
      if (k.t !== 'id' && k.t !== '.') fail('Instruction inattendue');
      switch (k.l) {
        case 'dim': case 'static': { p++; return parseDim('dim'); }
        case 'private': case 'public': case 'global': { p++; if (isId('const')) { p++; return parseConst(); } return parseDim('dim'); }
        case 'const': { p++; return parseConst(); }
        case 'redim': { p++; let pres = false; if (isId('preserve')) { p++; pres = true; } const nm = eat('id').v; eat('('); const dims = []; for (;;) { let a = parseExpr(), b = null; if (isId('to')) { p++; b = parseExpr(); } dims.push(b ? { lb: a, ub: b } : { lb: { k: 'num', v: 0 }, ub: a }); if (T().t === ',') { p++; continue; } break; } eat(')'); parseTypeDecl(); return { k: 'redim', name: nm, dims, pres, line }; }
        case 'if': return parseIf();
        case 'select': return parseSelect();
        case 'for': {
          p++;
          if (isId('each')) { p++; const v = eat('id').v; eat('id', 'in'); const coll = parseExpr(); const body = parseBlock(['next']); eat('id', 'next'); if (T().t === 'id') p++; return { k: 'foreach', v, coll, body, line }; }
          const v = eat('id').v; eat('op', '='); const a = parseExpr(); eat('id', 'to'); const b = parseExpr(); let st = null; if (isId('step')) { p++; st = parseExpr(); }
          const body = parseBlock(['next']); eat('id', 'next'); if (T().t === 'id') p++; return { k: 'for', v, a, b, st, body, line };
        }
        case 'do': {
          p++; let pre = null, kind = null; if (isId('while') || isId('until')) { kind = T().l; p++; pre = parseExpr(); }
          const body = parseBlock(['loop']); eat('id', 'loop'); let post = null;
          if (isId('while') || isId('until')) { kind = T().l; p++; post = parseExpr(); }
          return { k: 'do', pre, post, kind, body, line };
        }
        case 'while': { p++; const c = parseExpr(); const body = parseBlock(['wend']); eat('id', 'wend'); return { k: 'do', pre: c, kind: 'while', body, line }; }
        case 'with': { p++; const o = parseExpr(); const body = parseBlock(['end with']); endOf('with'); return { k: 'with', o, body, line }; }
        case 'exit': { p++; const w = T().l; p++; return { k: 'exit', w, line }; }
        case 'end': { p++; if (T().t === 'id' && /^(sub|function|if|select|with|property)$/.test(T().l)) fail('« End ' + T().v + ' » inattendu'); return { k: 'stop', line }; }
        case 'on': { p++; if (isId('error')) { p++; if (isId('resume')) { p += 2; return { k: 'onerr', mode: 'next', line }; } if (isId('goto')) { p++; const t = T(); p++; if (t.v === 0 || t.t === 'num') return { k: 'onerr', mode: 'off', line }; return { k: 'onerr', mode: 'goto', label: t.v, line }; } } fail('Instruction On Error non reconnue'); break; }
        case 'goto': { p++; const t = T(); p++; return { k: 'goto', label: t.v, line }; }
        case 'resume': { p++; if (isId('next')) p++; else if (T().t === 'id') p++; return { k: 'resume', line }; }
        case 'call': { p++; const e = parsePostfix(true); return { k: 'expr', e, line }; }
        case 'set': { p++; return parseAssignOrCall(line); }
        case 'let': { p++; return parseAssignOrCall(line); }
        case 'option': { while (T().t !== 'nl') p++; return null; }
        case 'randomize': { p++; if (T().t !== 'nl') parseExpr(); return null; }
        default: return parseAssignOrCall(line);
      }
    }
    function parseConst() { const out = []; do { if (T().t === ',') p++; const nm = eat('id').v; parseTypeDecl(); eat('op', '='); out.push({ k: 'const', name: nm, e: parseExpr() }); } while (T().t === ','); return out; }
    function parseAssignOrCall(line) {
      const target = parsePostfix(false);
      if (T().t === 'op' && T().v === '=') { p++; const e = parseExpr(); return { k: 'assign', target, e, line }; }
      // appel sans parenthèses : Foo a, b
      let args = [];
      if (T().t !== 'nl' && T().t !== 'eof' && !isId('else')) { args = parseArgs(null); }
      return { k: 'expr', e: args.length ? { k: 'call', callee: target, args } : target, line };
    }
    function parseArgs(close) {
      const args = [];
      for (;;) {
        if (close && T().t === close) break;
        if (T().t === ',') { args.push({ k: 'missing' }); p++; continue; }
        if (T().t === 'id' && toks[p + 1].t === 'op' && toks[p + 1].v === ':=') { const nm = T().l; p += 2; args.push({ k: 'named', n: nm, e: parseExpr() }); }
        else args.push(parseExpr());
        if (T().t === ',') { p++; if (close && T().t === close) args.push({ k: 'missing' }); continue; }
        break;
      }
      return args;
    }
    function parsePostfix(allowNoParen) {
      let e = parsePrimary();
      for (;;) {
        if (T().t === '(') { p++; const args = parseArgs(')'); eat(')'); e = { k: 'call', callee: e, args, paren: true }; }
        else if (T().t === '.') { p++; const nm = T(); if (nm.t !== 'id') fail('Nom attendu après le point'); p++; e = { k: 'member', o: e, n: nm.v }; }
        else break;
      }
      return e;
    }
    function parsePrimary() {
      const k = T();
      if (k.t === 'num') { p++; return { k: 'num', v: k.v }; }
      if (k.t === 'str') { p++; return { k: 'str', v: k.v }; }
      if (k.t === '(') { p++; const e = parseExpr(); eat(')'); return { k: 'paren', e }; }
      if (k.t === '.') { p++; const nm = eat('id'); return { k: 'member', o: { k: 'withobj' }, n: nm.v }; }
      if (k.t === 'id') { p++; if (k.l === 'true') return { k: 'bool', v: true }; if (k.l === 'false') return { k: 'bool', v: false }; if (k.l === 'nothing' || k.l === 'null' || k.l === 'empty') return { k: 'nul' }; if (k.l === 'new') { const t = T(); p++; let ty = t.l; while (T().t === '.') { p++; ty += '.' + T().l; p++; } return { k: 'new', ty }; } return { k: 'id', n: k.v, l: k.l, line: k.line }; }
      fail('Expression attendue');
    }
    const BIN = [['or'], ['xor'], ['and'], ['not'], ['=', '<>', '<', '>', '<=', '>=', 'is', 'like'], ['&'], ['+', '-'], ['mod'], ['\\'], ['*', '/'], ['neg'], ['^']];
    function opOf(level) { const k = T(); if (k.t === 'op' && BIN[level].includes(k.v)) return k.v; if (k.t === 'id' && BIN[level].includes(k.l)) return k.l; return null; }
    function parseExpr() { return parseLevel(0); }
    function parseLevel(l) {
      if (l >= BIN.length) return parsePostfix(false);
      if (BIN[l][0] === 'not') { if (isId('not')) { p++; return { k: 'not', e: parseLevel(l) }; } return parseLevel(l + 1); }
      if (BIN[l][0] === 'neg') { if (T().t === 'op' && (T().v === '-' || T().v === '+')) { const s = T().v; p++; const e = parseLevel(l); return s === '-' ? { k: 'neg', e } : e; } return parseLevel(l + 1); }
      let left = parseLevel(l + 1);
      for (;;) { const op = opOf(l); if (!op) break; p++; const right = parseLevel(l + 1); left = { k: 'bin', op, l: left, r: right }; }
      return left;
    }

    // module level
    for (;;) {
      skipNl(); const k = T(); if (k.t === 'eof') break;
      let vis = true;
      if (k.t === 'id' && (k.l === 'public' || k.l === 'private' || k.l === 'friend')) { const nx = toks[p + 1]; if (nx.t === 'id' && (nx.l === 'sub' || nx.l === 'function')) p++; }
      if (isId('sub') || isId('function')) {
        const isF = T().l === 'function'; p++; const nm = eat('id').v; const params = parseParams(); let ret = 'variant'; if (isId('as')) ret = parseTypeDecl();
        const body = parseBlock(['end sub', 'end function']); eat('id', 'end'); p++;
        mod.procs[nm.toLowerCase()] = { name: nm, params, body, isF, ret }; continue;
      }
      if (isId('option')) { while (T().t !== 'nl') p++; continue; }
      const st = parseStmt(); if (st) for (const s of [].concat(st)) { if (s.k === 'dim') mod.vars.push(s); else if (s.k === 'const') mod.consts.push(s); }
    }
    return mod;
  }

  /* ---------- conversions ---------- */
  function num(v) { if (v === null || v === undefined || v === '') return 0; if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? -1 : 0; if (typeof v === 'string') { const n = XL.parseNumberText(v); if (n === null) throw RT(13, 'Incompatibilité de type'); return n; } if (v instanceof XLError) throw RT(13, 'Incompatibilité de type'); if (v instanceof RangeObj) return num(v.value()); throw RT(13, 'Incompatibilité de type'); }
  function str(v) { if (v === null || v === undefined) return ''; if (typeof v === 'boolean') return v ? 'True' : 'False'; if (typeof v === 'number') return XL.numText(v).replace(',', '.').replace('.', ','); if (v instanceof XLError) return v.code; if (v instanceof RangeObj) return str(v.value()); return String(v); }
  function strUS(v) { if (typeof v === 'number') return String(+v.toPrecision(15)); return str(v); }
  const bool = v => { if (typeof v === 'boolean') return v; if (typeof v === 'string') { const t = v.toLowerCase(); if (t === 'true' || t === 'vrai') return true; if (t === 'false' || t === 'faux') return false; } return num(v) !== 0; };
  const bankers = x => { const f = Math.floor(x), d = x - f; if (Math.abs(d - 0.5) < 1e-12) return f % 2 === 0 ? f : f + 1; return Math.round(x); };

  /* ---------- objets Excel ---------- */
  const rng = (ws, r1, c1, r2, c2) => new RangeObj(ws, r1, c1, r2, c2);
  class RangeObj {
    constructor(ws, r1, c1, r2, c2) { this.ws = ws; this.r1 = Math.min(r1, r2); this.c1 = Math.min(c1, c2); this.r2 = Math.max(r1, r2); this.c2 = Math.max(c1, c2); }
    get wb() { return this.ws.wb; }
    get single() { return this.r1 === this.r2 && this.c1 === this.c2; }
    value() { if (this.single) { const v = this.wb.value(this.ws.sh, this.r1, this.c1); return v; } const d = new VArr([{ lb: 1, ub: this.r2 - this.r1 + 1 }, { lb: 1, ub: this.c2 - this.c1 + 1 }]); let k = 0; for (let r = this.r1; r <= this.r2; r++) for (let c = this.c1; c <= this.c2; c++) d.data[k++] = this.wb.value(this.ws.sh, r, c); return d; }
    cellsList() { const out = []; for (let r = this.r1; r <= this.r2; r++) for (let c = this.c1; c <= this.c2; c++) out.push(new RangeObj(this.ws, r, c, r, c)); return out; }
    setValue(v, asFormula) {
      const wb = this.wb;
      const put = (r, c, x) => { if (x === null || x === undefined) wb.set(this.ws.sh, r, c, ''); else if (typeof x === 'string') wb.set(this.ws.sh, r, c, asFormula || x[0] !== '=' ? (asFormula ? x : (x[0] === '=' ? x : (XL.parseNumberText(x) !== null ? "'" + x : x))) : x); else if (typeof x === 'boolean') wb.set(this.ws.sh, r, c, x); else if (x instanceof XLError) wb.set(this.ws.sh, r, c, ''); else wb.set(this.ws.sh, r, c, x); };
      if (v instanceof VArr) { const h = v.dims[0].ub - v.dims[0].lb + 1, w = v.dims.length > 1 ? v.dims[1].ub - v.dims[1].lb + 1 : 1; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { if (this.r1 + i > this.r2 && !(this.single)) break; put(this.r1 + i, this.c1 + j, v.data[i * w + j]); } return; }
      if (v instanceof RangeObj) { const a = v.value(); return this.setValue(a, asFormula); }
      for (let r = this.r1; r <= this.r2; r++) for (let c = this.c1; c <= this.c2; c++) put(r, c, v);
    }
    addr(abs) { const a = XL.addr(this.r1, this.c1), b = XL.addr(this.r2, this.c2); const f = (s) => abs === false ? s : s.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2'); return this.single ? f(a) : f(a) + ':' + f(b); }
    hasData(r, c) { const x = this.wb.cell(this.ws.sh, r, c); if (x && (x.f || (x.v !== undefined && x.v !== null && x.v !== ''))) return true; return this.wb.isSpill(this.ws.sh, r, c); }
    get(name, args, I) {
      const n = name.toLowerCase();
      switch (n) {
        case 'value': case 'value2': case '': return this.value();
        case 'text': return this.single ? this.wb.display(this.ws.sh, this.r1, this.c1) : '';
        case 'formula': case 'formular1c1': return this.single ? this.wb.raw(this.ws.sh, this.r1, this.c1) : '';
        case 'address': return this.addr(args && args.length && !bool(args[0]) ? false : undefined);
        case 'row': return this.r1; case 'column': return this.c1;
        case 'count': return (this.r2 - this.r1 + 1) * (this.c2 - this.c1 + 1);
        case 'rows': { if (args && args.length) return new RangeObj(this.ws, this.r1 + num(args[0]) - 1, this.c1, this.r1 + num(args[0]) - 1, this.c2); return new SubCount(this, 'rows'); }
        case 'columns': { if (args && args.length) return new RangeObj(this.ws, this.r1, this.c1 + num(args[0]) - 1, this.r2, this.c1 + num(args[0]) - 1); return new SubCount(this, 'cols'); }
        case 'cells': { if (!args || !args.length) return this; const r = num(args[0]); if (args.length === 1) { const w = this.c2 - this.c1 + 1; return new RangeObj(this.ws, this.r1 + Math.floor((r - 1) / w), this.c1 + (r - 1) % w, this.r1 + Math.floor((r - 1) / w), this.c1 + (r - 1) % w); } const c = typeof args[1] === 'string' ? XL.colNum(args[1]) : num(args[1]); return new RangeObj(this.ws, this.r1 + r - 1, this.c1 + c - 1, this.r1 + r - 1, this.c1 + c - 1); }
        case 'item': return this.get('cells', args, I);
        case 'offset': { const dr = num(args[0] || 0), dc = num(args[1] || 0); return new RangeObj(this.ws, this.r1 + dr, this.c1 + dc, this.r2 + dr, this.c2 + dc); }
        case 'resize': { const h = args[0] === undefined || args[0] === null ? this.r2 - this.r1 + 1 : num(args[0]), w = args[1] === undefined || args[1] === null ? this.c2 - this.c1 + 1 : num(args[1]); return new RangeObj(this.ws, this.r1, this.c1, this.r1 + h - 1, this.c1 + w - 1); }
        case 'range': return this.ws.get('range', args, I);
        case 'end': { const dir = num(args[0]); let r = this.r1, c = this.c1; const dr = dir === -4162 ? -1 : dir === -4121 ? 1 : 0, dc = dir === -4159 ? 1 : dir === -4131 ? -1 : 0; const maxR = Math.max(this.ws.sh.maxR, 1), maxC = Math.max(this.ws.sh.maxC, 1);
          const inb = (r, c) => r >= 1 && c >= 1 && r <= 1048576 && c <= 16384;
          if (dr === -1 && r > maxR + 1 && !this.hasData(r, c)) r = maxR + 1; if (dc === 1 && c > maxC + 1) c = maxC + 1;
          if (dr === 1 && r > maxR) return new RangeObj(this.ws, 1048576, c, 1048576, c); if (dc === 1 && c > maxC) return new RangeObj(this.ws, r, 16384, r, 16384);
          if (this.hasData(r, c) && inb(r + dr, c + dc) && this.hasData(r + dr, c + dc)) { while (inb(r + dr, c + dc) && this.hasData(r + dr, c + dc)) { r += dr; c += dc; } }
          else { r += dr; c += dc; while (inb(r, c) && !this.hasData(r, c)) { r += dr; c += dc; if ((dr === 1 && r > maxR) || (dc === 1 && c > maxC)) break; } if (!inb(r, c)) { r = Math.min(Math.max(r, 1), 1048576); c = Math.min(Math.max(c, 1), 16384); } else if (!this.hasData(r, c)) { r = dr === 1 ? 1048576 : r; c = dc === 1 ? 16384 : c; } }
          return new RangeObj(this.ws, r, c, r, c); }
        case 'currentregion': { let r1 = this.r1, c1 = this.c1, r2 = this.r2, c2 = this.c2, ch = true; const any = (ra, ca, rb, cb) => { for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) if (this.hasData(r, c)) return true; return false; };
          while (ch) { ch = false; if (r1 > 1 && any(r1 - 1, Math.max(1, c1 - 1), r1 - 1, c2 + 1)) { r1--; ch = true; } if (c1 > 1 && any(Math.max(1, r1 - 1), c1 - 1, r2 + 1, c1 - 1)) { c1--; ch = true; } if (any(r2 + 1, Math.max(1, c1 - 1), r2 + 1, c2 + 1)) { r2++; ch = true; } if (any(Math.max(1, r1 - 1), c2 + 1, r2 + 1, c2 + 1)) { c2++; ch = true; } }
          return new RangeObj(this.ws, r1, c1, r2, c2); }
        case 'font': return new StyleObj(this, 'font'); case 'interior': return new StyleObj(this, 'interior');
        case 'borders': return new StyleObj(this, 'borders');
        case 'numberformat': { const x = this.wb.cell(this.ws.sh, this.r1, this.c1); return (x && x.nf) || 'Standard'; }
        case 'horizontalalignment': return -4108;
        case 'entirerow': return new RangeObj(this.ws, this.r1, 1, this.r2, 16384); case 'entirecolumn': return new RangeObj(this.ws, 1, this.c1, 1048576, this.c2);
        case 'worksheet': return this.ws; case 'parent': return this.ws;
        case 'hasformula': return !!(this.wb.cell(this.ws.sh, this.r1, this.c1) || {}).f;
        case 'select': case 'activate': I.selection = this; I.activeCell = new RangeObj(this.ws, this.r1, this.c1, this.r1, this.c1); return null;
        case 'clearcontents': case 'clear': case 'delete': return this.doClear(n);
        case 'copy': { const dest = args && args[0]; if (dest instanceof RangeObj) this.copyTo(dest); else I.clip = this; return null; }
        case 'pastespecial': case 'paste': { if (I.clip) { this.copyTo(this, I.clip); } return null; }
        case 'autofit': case 'wraptext': case 'merge': case 'unmerge': case 'columnwidth': case 'rowheight': case 'autofilter': case 'locked': return null;
        case 'sort': { I.sortRange(this, args); return null; }
        case 'removeduplicates': { I.removeDup(this, args); return null; }
        case 'find': { const w = strUS(args[0]).toLowerCase(); for (const c of this.cellsList()) { const v = c.value(); if (v !== null && str(v).toLowerCase().includes(w)) return c; } return null; }
        case 'specialcells': return this;
        case 'name': return this.addr();
      }
      throw RT(438, "Propriété ou méthode non gérée par l'objet : Range." + name);
    }
    set(name, args, v, I) {
      const n = name.toLowerCase();
      switch (n) {
        case 'value': case 'value2': case '': return this.setValue(v);
        case 'formula': case 'formular1c1': return this.setValue(v, true);
        case 'numberformat': { const m = { 'general': null, 'standard': null, '0': 'num0', '0.00': 'num2', '0,00': 'num2', '#,##0': 'sep0', '# ##0': 'sep0', '#,##0.00': 'sep2', '# ##0,00': 'sep2', '0%': 'pct0', '0.00%': 'pct2', '0,00%': 'pct2', 'dd/mm/yyyy': 'date', 'jj/mm/aaaa': 'date' }; const f = m[String(v).toLowerCase()]; for (const c of this.cellsList()) { this.wb.setStyle(this.ws.sh, c.r1, c.c1, { fmt: f === undefined ? 'sep0' : f }); const x = this.wb.cell(this.ws.sh, c.r1, c.c1); if (x) x.nf = v; } return; }
        case 'horizontalalignment': { const al = v === -4108 ? 'center' : v === -4131 ? 'left' : v === -4152 ? 'right' : null; for (const c of this.cellsList()) this.wb.setStyle(this.ws.sh, c.r1, c.c1, { st: { al } }); return; }
        case 'columnwidth': case 'rowheight': case 'wraptext': case 'locked': case 'name': return;
      }
      throw RT(438, "Propriété non gérée par l'objet : Range." + name);
    }
    doClear(n) { for (const c of this.cellsList()) { if (n === 'clearcontents') this.wb.set(this.ws.sh, c.r1, c.c1, ''); else { this.wb.ws_del = true; this.ws.sh.cells.delete(XL.key(c.r1, c.c1)); } } this.wb.touch(); return null; }
    copyTo(dest, src) { const s = src || this; const h = s.r2 - s.r1 + 1, w = s.c2 - s.c1 + 1; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { const x = s.wb.cell(s.ws.sh, s.r1 + i, s.c1 + j); const raw = s.wb.raw(s.ws.sh, s.r1 + i, s.c1 + j); const tr = dest.r1 + i, tc = dest.c1 + j; if (x && x.f) { dest.wb.set(dest.ws.sh, tr, tc, shiftFormula(raw, tr - (s.r1 + i), tc - (s.c1 + j))); } else dest.wb.set(dest.ws.sh, tr, tc, raw); if (x) dest.wb.setStyle(dest.ws.sh, tr, tc, { fmt: x.fmt, st: x.st }); } }
  }
  class SubCount { constructor(r, w) { this.r = r; this.w = w; } get(n, args, I) { if (n.toLowerCase() === 'count') return this.w === 'rows' ? this.r.r2 - this.r.r1 + 1 : this.r.c2 - this.r.c1 + 1; return this.r.get(this.w === 'rows' ? 'rows' : 'columns', args, I); } set() { throw RT(438, 'Non géré'); } }
  function shiftFormula(f, dr, dc) { return f.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(])/g, (m, a1, col, a2, row) => { const c = a1 ? col : XL.colName(Math.max(1, XL.colNum(col) + dc)); const r = a2 ? row : String(Math.max(1, +row + dr)); return a1 + c + a2 + r; }); }
  class StyleObj {
    constructor(r, kind) { this.r = r; this.kind = kind; }
    get(n, args) { n = n.toLowerCase(); const x = this.r.wb.cell(this.r.ws.sh, this.r.r1, this.r.c1) || {}; const st = x.st || {}; if (this.kind === 'font') { if (n === 'bold') return !!st.b; if (n === 'italic') return !!st.i; if (n === 'color') return st.color || 0; if (n === 'size') return st.size || 11; if (n === 'name') return 'Calibri'; } if (this.kind === 'interior' && (n === 'color' || n === 'colorindex')) return st.fill || 0; return null; }
    set(n, args, v) { n = n.toLowerCase(); const patch = {}; if (this.kind === 'font') { if (n === 'bold') patch.b = bool(v); else if (n === 'italic') patch.i = bool(v); else if (n === 'color') patch.color = vbColor(v); else if (n === 'size') patch.size = num(v); else return; } else if (this.kind === 'interior') { if (n === 'color') patch.fill = vbColor(v); else if (n === 'colorindex') patch.fill = v === -4142 ? null : '#ffff00'; else return; } else return;
      for (const c of this.r.cellsList()) this.r.wb.setStyle(this.r.ws.sh, c.r1, c.c1, { st: patch }); }
  }
  const vbColor = v => { const n = num(v); const r = n & 255, g = (n >> 8) & 255, b = (n >> 16) & 255; return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join(''); };
  class SheetObj {
    constructor(I, sh) { this.I = I; this.sh = sh; this.wb = I.wb; }
    get(name, args, I) {
      const n = name.toLowerCase();
      switch (n) {
        case 'name': return this.sh.name;
        case 'range': { const a = args[0]; if (a instanceof RangeObj) return a; const t = str(a).replace(/\$/g, ''); if (args.length > 1 && args[1] instanceof RangeObj) return new RangeObj(this, a.r1, a.c1, args[1].r2, args[1].c2); const m = /^([A-Za-z]{1,3})(\d+)(?::([A-Za-z]{1,3})(\d+))?$/.exec(t); if (m) return new RangeObj(this, +m[2], XL.colNum(m[1]), m[4] ? +m[4] : +m[2], XL.colNum(m[3] || m[1])); const mc = /^([A-Za-z]{1,3}):([A-Za-z]{1,3})$/.exec(t); if (mc) return new RangeObj(this, 1, XL.colNum(mc[1]), 1048576, XL.colNum(mc[2])); const nm = this.wb.names[t.toUpperCase()]; if (nm) { const mm = /^(?:'?([^'!]+)'?!)?\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/i.exec(nm); if (mm) return new RangeObj(this, +mm[3], XL.colNum(mm[2]), +(mm[5] || mm[3]), XL.colNum(mm[4] || mm[2])); } throw RT(1004, 'Erreur définie par l\'application ou par l\'objet'); }
        case 'cells': { if (!args || !args.length) return new RangeObj(this, 1, 1, 1048576, 16384); const c = typeof args[1] === 'string' ? XL.colNum(args[1]) : num(args[1]); return new RangeObj(this, num(args[0]), c, num(args[0]), c); }
        case 'rows': { if (args && args.length) return new RangeObj(this, num(args[0]), 1, num(args[0]), 16384); return new SubCount(new RangeObj(this, 1, 1, 1048576, 16384), 'rows'); }
        case 'columns': { if (args && args.length) { const c = typeof args[0] === 'string' ? XL.colNum(args[0]) : num(args[0]); return new RangeObj(this, 1, c, 1048576, c); } return new SubCount(new RangeObj(this, 1, 1, 1048576, 16384), 'cols'); }
        case 'usedrange': { const s = this.sh; return new RangeObj(this, 1, 1, Math.max(1, s.maxR), Math.max(1, s.maxC)); }
        case 'activate': case 'select': I.active = this; return null;
        case 'index': return this.wb.sheets.indexOf(this.sh) + 1;
        case 'visible': return -1;
        case 'cells.clear': return null;
        case 'calculate': return null;
        case 'delete': this.wb.removeSheet(this.sh.name); return null;
        case 'copy': case 'move': return null;
        case 'parent': return I.workbook;
      }
      throw RT(438, "Propriété ou méthode non gérée par l'objet : Worksheet." + name);
    }
    set(name, args, v) { const n = name.toLowerCase(); if (n === 'name') { this.sh.name = str(v); return; } if (n === 'visible' || n === 'tab') return; throw RT(438, 'Propriété non gérée : Worksheet.' + name); }
  }
  class SheetsObj {
    constructor(I) { this.I = I; }
    get(name, args, I) {
      const n = name.toLowerCase();
      if (n === 'count') return I.wb.sheets.length;
      if (n === 'add') { const sh = I.wb.addSheet(); let a = args && args.find(x => x instanceof SheetObj); if (a) { } const o = new SheetObj(I, sh); return o; }
      if (n === 'item' || n === '') return this.item(args[0]);
      throw RT(438, "Méthode non gérée : Worksheets." + name);
    }
    item(k) { const I = this.I; let sh; if (typeof k === 'number') sh = I.wb.sheets[k - 1]; else sh = I.wb.sheet(str(k)); if (!sh) throw RT(9, "L'indice n'appartient pas à la sélection"); return new SheetObj(I, sh); }
    set() { throw RT(438, 'Non géré'); }
  }
  class AppObj {
    get(name, args, I) { const n = name.toLowerCase(); if (n === 'worksheetfunction') return new WsfObj(); if (['screenupdating', 'displayalerts', 'calculation', 'enableevents', 'statusbar'].includes(n)) return null; if (n === 'activesheet') return I.active; if (n === 'activecell') return I.activeCell; if (n === 'selection') return I.selection; if (n === 'range' || n === 'cells' || n === 'rows' || n === 'columns') return I.active.get(n, args, I); if (n === 'worksheets' || n === 'sheets') return I.sheets; if (n === 'thisworkbook' || n === 'activeworkbook') return I.workbook; if (n === 'version') return '16.0'; if (n === 'username') return 'Utilisateur'; if (n === 'inputbox') return I.inputBox(args); if (n === 'calculate') return null; if (n === 'counta' || n === 'sum' || n === 'average' || n === 'max' || n === 'min' || n === 'count') return new WsfObj().get(name, args, I); throw RT(438, 'Application.' + name + ' non géré'); }
    set(n, a, v) { }
  }
  class WorkbookObj { constructor(I) { this.I = I; } get(name, args, I) { const n = name.toLowerCase(); if (n === 'worksheets' || n === 'sheets') return args && args.length ? I.sheets.item(args[0]) : I.sheets; if (n === 'activesheet') return I.active; if (n === 'name') return 'Classeur1.xlsm'; if (n === 'save' || n === 'close' || n === 'activate') return null; if (n === 'path' || n === 'fullname') return ''; throw RT(438, 'Workbook.' + name + ' non géré'); } set() { } }
  class WsfObj {
    get(name, args, I) {
      const fn = XL.frNames[name.toUpperCase()] || name.toUpperCase();
      const wb = I.wb; const a = (args || []).map(x => x instanceof RangeObj ? new Ref(x.ws.sh.name, x.r1, x.c1, x.r2, x.c2) : (x instanceof VArr ? new Arr(vArrRows(x)) : x));
      const tmp = '__f'; const node = { t: 'call', n: fn, args: a.map(v => ({ t: 'lit2', v })) };
      const ctx = { sheet: I.active.sh, r: 1, c: 1 };
      const orig = wb._ev; wb._ev = function (n, c) { if (n.t === 'lit2') return n.v; return orig.call(this, n, c); };
      let res; try { res = wb.evalNode(node, ctx); } finally { wb._ev = orig; }
      if (res instanceof XLError) throw RT(1004, 'Impossible de lire la propriété ' + name + ' de la classe WorksheetFunction');
      if (res instanceof Ref) res = wb.refToArr(res);
      if (res instanceof Arr) { const o = new VArr([{ lb: 1, ub: res.h }, { lb: 1, ub: res.w }]); res.rows.forEach((r, i) => r.forEach((v, j) => { o.data[i * res.w + j] = v; })); return o; }
      return res;
    }
    set() { }
  }
  const vArrRows = v => { if (v.dims.length === 1) return v.data.map(x => [x]); const w = v.dims[1].ub - v.dims[1].lb + 1; const rows = []; for (let i = 0; i < v.data.length / w; i++) rows.push(v.data.slice(i * w, (i + 1) * w)); return rows; };
  class DictObj {
    constructor() { this.m = new Map(); }
    get(name, args) { const n = name.toLowerCase(); const k = args && args.length ? (typeof args[0] === 'string' ? args[0].toLowerCase() : args[0]) : undefined;
      if (n === 'add') { if (this.m.has(k)) throw RT(457, 'Cette clé est déjà associée à un élément de cette collection'); this.m.set(k, { key: args[0], v: args[1] }); return null; }
      if (n === 'exists') return this.m.has(k);
      if (n === 'item' || n === '') { const e = this.m.get(k); return e ? e.v : null; }
      if (n === 'count') return this.m.size;
      if (n === 'keys') { const a = new VArr([{ lb: 0, ub: this.m.size - 1 }]); [...this.m.values()].forEach((e, i) => { a.data[i] = e.key; }); return a; }
      if (n === 'items') { const a = new VArr([{ lb: 0, ub: this.m.size - 1 }]); [...this.m.values()].forEach((e, i) => { a.data[i] = e.v; }); return a; }
      if (n === 'remove') { this.m.delete(k); return null; }
      if (n === 'removeall') { this.m.clear(); return null; }
      if (n === 'comparemode') return 0;
      throw RT(438, 'Dictionary.' + name + ' non géré'); }
    set(name, args, v) { const n = name.toLowerCase(); if (n === 'item' || n === '') { const k = typeof args[0] === 'string' ? args[0].toLowerCase() : args[0]; const e = this.m.get(k); if (e) e.v = v; else this.m.set(k, { key: args[0], v }); } }
  }
  class CollObj { constructor() { this.a = []; } get(name, args) { const n = name.toLowerCase(); if (n === 'add') { this.a.push(args[0]); return null; } if (n === 'count') return this.a.length; if (n === 'item' || n === '') return this.a[num(args[0]) - 1]; if (n === 'remove') { this.a.splice(num(args[0]) - 1, 1); return null; } throw RT(438, 'Collection.' + name + ' non géré'); } set() { } }
  class ErrObj { constructor(I) { this.I = I; } get(name) { const n = name.toLowerCase(); if (n === 'number') return this.I.err.num; if (n === 'description') return this.I.err.desc; if (n === 'clear') { this.I.err = { num: 0, desc: '' }; return null; } if (n === 'raise') { throw RT(1000, 'Erreur'); } return ''; } set() { } }
  class DebugObj { constructor(I) { this.I = I; } get(name, args) { if (name.toLowerCase() === 'print') { this.I.out.push((args || []).map(a => strUS(a)).join(' ')); } return null; } set() { } }

  /* ---------- interpréteur ---------- */
  const CONST = { vbcrlf: '\r\n', vbnewline: '\n', vblf: '\n', vbcr: '\r', vbtab: '\t', vbnullstring: '', vbok: 1, vbcancel: 2, vbyes: 6, vbno: 7, vbyesno: 4, vbokonly: 0, vbokcancel: 1, vbinformation: 64, vbexclamation: 48, vbcritical: 16, vbquestion: 32,
    xlup: -4162, xldown: -4121, xltoleft: -4159, xltoright: -4152, xlcenter: -4108, xlleft: -4131, xlright: -4152, xlascending: 1, xldescending: 2, xlyes: 1, xlno: 2, xlguess: 0,
    vbred: 255, vbgreen: 65280, vbblue: 16711680, vbyellow: 65535, vbwhite: 16777215, vbblack: 0, vbcyan: 16776960, vbmagenta: 16711935, xlnone: -4142, xlautomatic: -4105, xlcalculationmanual: -4135, xlcalculationautomatic: -4105, xlvalues: -4163, xlformulas: -4123,
    vbstring: 8, vbinteger: 2, vbdouble: 5, pi: Math.PI };
  const BUILTIN = {
    len: a => str(a[0]).length, left: a => str(a[0]).slice(0, num(a[1])), right: a => { const n = num(a[1]); return n <= 0 ? '' : str(a[0]).slice(-n); },
    mid: a => { const s = str(a[0]); const st = num(a[1]); if (st < 1) throw RT(5, "Argument ou appel de procédure incorrect"); return a[2] === undefined || a[2] === null ? s.slice(st - 1) : s.substr(st - 1, num(a[2])); },
    ucase: a => str(a[0]).toUpperCase(), lcase: a => str(a[0]).toLowerCase(), trim: a => str(a[0]).replace(/^ +| +$/g, ''), ltrim: a => str(a[0]).replace(/^ +/, ''), rtrim: a => str(a[0]).replace(/ +$/, ''),
    instr: a => { let st = 1, i = 0; if (typeof a[0] === 'number' && a.length >= 3) { st = a[0]; i = 1; } const s = str(a[i]), t = str(a[i + 1]); const cmp = a[i + 2] === 1; const r = cmp ? s.toLowerCase().indexOf(t.toLowerCase(), st - 1) : s.indexOf(t, st - 1); return r + 1; },
    instrrev: a => str(a[0]).lastIndexOf(str(a[1])) + 1,
    replace: a => str(a[0]).split(str(a[1])).join(str(a[2])), space: a => ' '.repeat(num(a[0])), string: a => (typeof a[1] === 'string' ? a[1][0] : String.fromCharCode(num(a[1]))).repeat(num(a[0])),
    chr: a => String.fromCharCode(num(a[0])), asc: a => str(a[0]).charCodeAt(0), str: a => { const n = num(a[0]); return (n >= 0 ? ' ' : '') + strUS(n); }, val: a => { const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(str(a[0])); return m ? parseFloat(m[0]) : 0; },
    cstr: a => str(a[0]), cint: a => { const n = bankers(num(a[0])); if (n > 32767 || n < -32768) throw RT(6, 'Dépassement de capacité'); return n; }, clng: a => bankers(num(a[0])), cdbl: a => num(a[0]), csng: a => num(a[0]), cbool: a => bool(a[0]), cdate: a => typeof a[0] === 'number' ? a[0] : XL.functions && (() => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(str(a[0])); if (!m) throw RT(13, 'Incompatibilité de type'); return XL.serial(+m[3], +m[2], +m[1]); })(), ccur: a => num(a[0]),
    int: a => Math.floor(num(a[0])), fix: a => Math.trunc(num(a[0])), abs: a => Math.abs(num(a[0])), sqr: a => { const x = num(a[0]); if (x < 0) throw RT(5, 'Argument ou appel de procédure incorrect'); return Math.sqrt(x); }, sgn: a => Math.sign(num(a[0])), exp: a => Math.exp(num(a[0])), log: a => { const x = num(a[0]); if (x <= 0) throw RT(5, 'Argument ou appel de procédure incorrect'); return Math.log(x); }, sin: a => Math.sin(num(a[0])), cos: a => Math.cos(num(a[0])), tan: a => Math.tan(num(a[0])), atn: a => Math.atan(num(a[0])),
    round: a => { const d = a[1] === undefined ? 0 : num(a[1]); const f = Math.pow(10, d); return bankers(num(a[0]) * f) / f; }, rnd: () => Math.random(),
    now: () => { const d = new Date(); return XL.serial(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; }, date: () => { const d = new Date(); return XL.serial(d.getFullYear(), d.getMonth() + 1, d.getDate()); }, time: () => 0.5, timer: () => (Date.now() / 1000) % 86400,
    year: a => XL.fromSerial(num(a[0])).getUTCFullYear(), month: a => XL.fromSerial(num(a[0])).getUTCMonth() + 1, day: a => XL.fromSerial(num(a[0])).getUTCDate(), weekday: a => XL.fromSerial(num(a[0])).getUTCDay() + 1, dateserial: a => XL.serial(num(a[0]), num(a[1]), num(a[2])),
    isnumeric: a => typeof a[0] === 'number' || (typeof a[0] === 'string' && XL.parseNumberText(a[0]) !== null), isempty: a => a[0] === null || a[0] === undefined, isdate: a => false, isarray: a => a[0] instanceof VArr, isnull: a => false, isobject: a => a[0] && typeof a[0] === 'object' && !(a[0] instanceof VArr), iserror: a => a[0] instanceof XLError,
    ubound: a => { const d = a[0].dims[(a[1] === undefined ? 1 : num(a[1])) - 1]; return d.ub; }, lbound: a => { const d = a[0].dims[(a[1] === undefined ? 1 : num(a[1])) - 1]; return d.lb; },
    array: a => { const v = new VArr([{ lb: 0, ub: a.length - 1 }]); a.forEach((x, i) => { v.data[i] = x; }); return v; },
    split: a => { const parts = str(a[0]).split(a[1] === undefined ? ' ' : str(a[1])); const v = new VArr([{ lb: 0, ub: parts.length - 1 }]); parts.forEach((x, i) => { v.data[i] = x; }); return v; },
    join: a => a[0].data.map(x => str(x)).join(a[1] === undefined ? ' ' : str(a[1])),
    iif: a => bool(a[0]) ? a[1] : a[2], choose: a => a[num(a[0])], typename: a => a[0] === null ? 'Empty' : typeof a[0] === 'number' ? (Number.isInteger(a[0]) ? 'Integer' : 'Double') : typeof a[0] === 'string' ? 'String' : typeof a[0] === 'boolean' ? 'Boolean' : a[0] instanceof VArr ? 'Variant()' : a[0] instanceof RangeObj ? 'Range' : 'Object',
    rgb: a => num(a[0]) + num(a[1]) * 256 + num(a[2]) * 65536, strreverse: a => str(a[0]).split('').reverse().join(''), strcomp: a => { const x = str(a[0]), y = str(a[1]); const c = a[2] === 1 ? [x.toLowerCase(), y.toLowerCase()] : [x, y]; return c[0] < c[1] ? -1 : c[0] > c[1] ? 1 : 0; },
    format: a => {
      const v = a[0], f = a[1] === undefined ? '' : str(a[1]); if (!f) return str(v);
      const lf = f.toLowerCase(); if (lf === 'percent') return (num(v) * 100).toFixed(2).replace('.', ',') + '%'; if (lf === 'fixed') return num(v).toFixed(2).replace('.', ','); if (lf === 'standard') return XL.formatValue(num(v), 'sep2'); if (lf === 'currency') return XL.formatValue(num(v), 'sep2') + ' €'; if (lf === 'short date') return XL.fmtDate(num(v)); if (lf === 'long date') return XL.fmtDate(num(v), true);
      if (/[dmy]/i.test(f) && !/^[#0]/.test(f)) return XL.textFmt(num(v), f); return XL.textFmt(typeof v === 'string' ? num(v) : v, f.replace(/\./g, ',')); },
    createobject: a => { const t = str(a[0]).toLowerCase(); if (t.includes('dictionary')) return new DictObj(); throw RT(429, "Un composant ActiveX ne peut pas créer l'objet"); },
    doevents: () => null, ubound2: null
  };

  class Interp {
    constructor(wb, mod, opts) {
      this.wb = wb; this.mod = mod; this.opts = opts || {}; this.out = []; this.steps = 0; this.maxSteps = this.opts.maxSteps || 3000000;
      this.err = { num: 0, desc: '' }; this.inputs = (this.opts.inputs || []).slice(); this.sheets = new SheetsObj(this); this.app = new AppObj(); this.workbook = new WorkbookObj(this); this.errObj = new ErrObj(this); this.dbg = new DebugObj(this);
      this.active = new SheetObj(this, (this.opts.sheet && wb.sheet(this.opts.sheet)) || wb.sheets[0]); this.activeCell = new RangeObj(this.active, 1, 1, 1, 1); this.selection = this.activeCell;
      this.globals = Object.create(null); this.consts = Object.create(null); this.clip = null; this.depth = 0;
    }
    inputBox(a) { if (this.inputs.length) return this.inputs.shift(); return a && a[2] !== undefined ? str(a[2]) : ''; }
    msg(text) { this.out.push(text); }
    sortRange(rg, args) { const ro = rg.get('currentregion', [], this); const hasHdr = args.some(x => x === 1) ; const keyArg = args.find(x => x instanceof RangeObj); const kc = keyArg ? keyArg.c1 - ro.c1 : 0; let ord = 1; const oi = args.findIndex(x => x === 2 || x === 1); const named = args.find(x => x && x.named); const rows = []; const r0 = ro.r1 + (this.sortHdr ? 1 : 0); for (let r = ro.r1 + 1; r <= ro.r2; r++) { const row = []; for (let c = ro.c1; c <= ro.c2; c++) row.push(this.wb.raw(rg.ws.sh, r, c)); rows.push(row); } rows.sort((a, b) => { const x = XL.parseNumberText(a[kc]), y = XL.parseNumberText(b[kc]); return (x !== null && y !== null ? x - y : String(a[kc]).localeCompare(String(b[kc]))) * (this.sortOrder || 1); }); rows.forEach((row, i) => row.forEach((v, j) => this.wb.set(rg.ws.sh, ro.r1 + 1 + i, ro.c1 + j, v))); }
    removeDup() { }
    run(entry, args) {
      const mod = this.mod;
      for (const c of mod.consts) this.consts[c.name.toLowerCase()] = this.ev(c.e, this.topScope());
      for (const v of mod.vars) this.declare(this.globals, v, this.topScope());
      const pr = mod.procs[(entry || '').toLowerCase()]; if (!pr) throw new VbaError(0, 'Procédure « ' + entry + ' » introuvable', 0);
      return this.callProc(pr, args || []);
    }
    topScope() { return { vars: this.globals, proc: null, wobj: [] }; }
    declare(vars, d, sc) {
      const k = d.name.toLowerCase();
      if (d.dims) { const dims = d.dims.map(x => ({ lb: Math.trunc(num(this.ev(x.lb, sc))), ub: Math.trunc(num(this.ev(x.ub, sc))) })); vars[k] = new VArr(dims, d.ty in TYPES ? TYPES[d.ty] : null); }
      else if (d.ty === 'dictionary' || d.ty === 'scripting.dictionary') vars[k] = null;
      else if (d.ty === 'collection') vars[k] = null;
      else vars[k] = d.ty in TYPES ? TYPES[d.ty] : null;
    }
    callProc(pr, args) {
      if (++this.depth > 200) throw RT(28, "Espace pile insuffisant");
      const vars = Object.create(null); const sc = { vars, proc: pr, wobj: [], refs: {} };
      pr.params.forEach((p, i) => { let v = args[i]; if (v === undefined || v === null && p.def && args[i] === undefined) v = p.def ? this.ev(p.def, sc) : (p.ty in TYPES ? TYPES[p.ty] : null); vars[p.name.toLowerCase()] = v; });
      if (pr.isF) vars[pr.name.toLowerCase()] = pr.ret in TYPES ? TYPES[pr.ret] : null;
      try { this.exec(pr.body, sc); } catch (e) { if (e instanceof Signal) { if (e.k !== 'sub' && e.k !== 'function') throw e; } else throw e; } finally { this.depth--; }
      return pr.isF ? vars[pr.name.toLowerCase()] : null;
    }
    exec(list, sc) {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        if (++this.steps > this.maxSteps) throw RT(0, 'Exécution interrompue : trop d\'itérations (boucle infinie ?)');
        try { this.stmt(s, sc); }
        catch (e) {
          if (e instanceof VbaError) { e.line = e.line || s.line; if (sc.onerr === 'next') { this.err = { num: e.num, desc: e.desc }; continue; } if (sc.onerr && sc.onerr.label !== undefined) { const t = sc.proc.body.findIndex(x => x.k === 'label' && x.n.toLowerCase() === sc.onerr.label.toLowerCase()); if (t >= 0) { this.err = { num: e.num, desc: e.desc }; sc.onerr = null; this.exec(sc.proc.body.slice(t + 1), sc); throw new Signal('sub'); } } }
          throw e;
        }
      }
    }
    lookup(sc, l) { if (l in sc.vars) return sc.vars; if (l in this.globals) return this.globals; return null; }
    stmt(s, sc) {
      switch (s.k) {
        case 'dim': this.declare(sc.vars, s, sc); return;
        case 'const': sc.vars[s.name.toLowerCase()] = this.ev(s.e, sc); return;
        case 'redim': { const k = s.name.toLowerCase(); const dims = s.dims.map(x => ({ lb: Math.trunc(num(this.ev(x.lb, sc))), ub: Math.trunc(num(this.ev(x.ub, sc))) })); const old = (this.lookup(sc, k) || {})[k]; const nv = new VArr(dims); if (s.pres && old instanceof VArr) { for (let i = 0; i < Math.min(old.data.length, nv.data.length); i++) nv.data[i] = old.data[i]; } (this.lookup(sc, k) || sc.vars)[k] = nv; return; }
        case 'assign': this.assign(s.target, this.ev(s.e, sc), sc); return;
        case 'expr': this.ev(s.e, sc, true); return;
        case 'if': { for (const b of s.branches) if (bool(this.ev(b.c, sc))) { this.exec(b.b, sc); return; } this.exec(s.els, sc); return; }
        case 'for': {
          const a = num(this.ev(s.a, sc)), b = num(this.ev(s.b, sc)), st = s.st ? num(this.ev(s.st, sc)) : 1; if (st === 0) throw RT(5, 'Pas nul');
          const k = s.v.toLowerCase(); const store = this.lookup(sc, k) || sc.vars;
          for (let i = a; st > 0 ? i <= b : i >= b; i += st) { store[k] = i; try { this.exec(s.body, sc); } catch (e) { if (e instanceof Signal && e.k === 'for') break; throw e; } i = store[k]; }
          return;
        }
        case 'foreach': {
          const c = this.ev(s.coll, sc); let items;
          if (c instanceof RangeObj) items = c.cellsList(); else if (c instanceof VArr) items = c.data.slice(); else if (c instanceof CollObj) items = c.a.slice(); else if (c instanceof DictObj) items = [...c.m.values()].map(e => e.key); else if (c instanceof SheetsObj) items = this.wb.sheets.map(x => new SheetObj(this, x)); else throw RT(438, 'Objet non itérable');
          const k = s.v.toLowerCase(); const store = this.lookup(sc, k) || sc.vars;
          for (const it of items) { store[k] = it; try { this.exec(s.body, sc); } catch (e) { if (e instanceof Signal && e.k === 'for') break; throw e; } }
          return;
        }
        case 'do': {
          for (;;) {
            if (s.pre) { const c = bool(this.ev(s.pre, sc)); if (s.kind === 'while' ? !c : c) break; }
            try { this.exec(s.body, sc); } catch (e) { if (e instanceof Signal && e.k === 'do') break; throw e; }
            if (s.post) { const c = bool(this.ev(s.post, sc)); if (s.kind === 'while' ? !c : c) break; }
            if (++this.steps > this.maxSteps) throw RT(0, 'Exécution interrompue : trop d\'itérations (boucle infinie ?)');
          }
          return;
        }
        case 'select': {
          const v = this.ev(s.subj, sc);
          for (const c of s.cases) for (const cd of c.conds) {
            let hit;
            if (cd.eq) hit = this.cmp('=', v, this.ev(cd.eq, sc)); else if (cd.is) hit = this.cmp(cd.is, v, this.ev(cd.e, sc)); else hit = this.cmp('>=', v, this.ev(cd.from, sc)) && this.cmp('<=', v, this.ev(cd.to, sc));
            if (hit) { this.exec(c.b, sc); return; }
          }
          this.exec(s.els, sc); return;
        }
        case 'with': { sc.wobj.push(this.ev(s.o, sc)); try { this.exec(s.body, sc); } finally { sc.wobj.pop(); } return; }
        case 'exit': throw new Signal(s.w);
        case 'stop': throw new Signal('stopall');
        case 'onerr': sc.onerr = s.mode === 'next' ? 'next' : s.mode === 'goto' ? { label: s.label } : null; return;
        case 'label': return; case 'resume': return;
        case 'goto': throw RT(0, 'Instruction GoTo non prise en charge dans cet éditeur (utilisez If, Select Case ou une boucle).');
      }
    }
    assign(t, v, sc) {
      if (v instanceof RangeObj && !(t.k === 'id')) { }
      if (t.k === 'id') {
        const k = t.l; const store = this.lookup(sc, k) || sc.vars;
        if (v instanceof RangeObj && false) { }
        if (sc.proc && sc.proc.isF && k === sc.proc.name.toLowerCase()) { sc.vars[k] = v; return; }
        store[k] = v; return;
      }
      if (t.k === 'member') { const o = this.ev(t.o, sc); this.setProp(o, t.n, [], v); return; }
      if (t.k === 'call') {
        const args = t.args.map(a => this.ev(a, sc));
        if (t.callee.k === 'id') {
          const arr = (this.lookup(sc, t.callee.l) || {})[t.callee.l];
          if (arr instanceof VArr) { arr.data[arr.idx(args)] = v; return; }
          if (arr instanceof DictObj || arr instanceof CollObj) { arr.set('item', args, v); return; }
          const o = this.global(t.callee.l, args, sc); if (o instanceof RangeObj) { o.setValue(v); return; }
        }
        if (t.callee.k === 'member') { const o = this.ev(t.callee.o, sc); const r = this.getProp(o, t.callee.n, args); if (r instanceof RangeObj && !(o instanceof DictObj)) { r.setValue(v); return; } this.setProp(o, t.callee.n, args, v); return; }
        const cal = this.ev(t.callee, sc); if (cal instanceof VArr) { cal.data[cal.idx(args)] = v; return; } if (cal instanceof RangeObj) { this.getProp(cal, 'cells', args).setValue(v); return; }
      }
      throw RT(0, 'Affectation non valide');
    }
    getProp(o, n, args) { if (o === null || o === undefined) throw RT(91, "Variable objet ou variable de bloc With non définie"); if (o && typeof o.get === 'function') return o.get(n, args, this); throw RT(438, "Propriété ou méthode non gérée : " + n); }
    setProp(o, n, args, v) { if (o && typeof o.set === 'function') return o.set(n, args, v, this); throw RT(438, 'Propriété non gérée : ' + n); }
    global(l, args, sc) {
      switch (l) {
        case 'range': case 'cells': case 'rows': case 'columns': return this.active.get(l, args, this);
        case 'activesheet': return this.active; case 'thisworkbook': case 'activeworkbook': return this.workbook; case 'worksheets': case 'sheets': return args && args.length ? this.sheets.item(args[0]) : this.sheets;
        case 'application': return this.app; case 'activecell': return this.activeCell; case 'selection': return this.selection; case 'err': return this.errObj; case 'debug': return this.dbg;
        case 'worksheetfunction': return new WsfObj();
      }
      return undefined;
    }
    cmp(op, a, b) {
      if (a instanceof RangeObj) a = a.value(); if (b instanceof RangeObj) b = b.value();
      if (op === 'is') return a === b;
      if (a === null) a = typeof b === 'string' ? '' : 0; if (b === null) b = typeof a === 'string' ? '' : 0;
      let c;
      if (typeof a === 'string' && typeof b === 'string') c = a < b ? -1 : a > b ? 1 : 0;
      else if (typeof a === 'string' || typeof b === 'string') { const x = typeof a === 'string' ? XL.parseNumberText(a) : a, y = typeof b === 'string' ? XL.parseNumberText(b) : b; if (x === null || y === null || typeof x === 'boolean' || typeof y === 'boolean') { const p = str(a), q = str(b); c = p < q ? -1 : p > q ? 1 : 0; } else c = num(x) - num(y); }
      else c = num(a) - num(b);
      switch (op) { case '=': return c === 0; case '<>': return c !== 0; case '<': return c < 0; case '>': return c > 0; case '<=': return c <= 0; default: return c >= 0; }
    }
    ev(n, sc, stmt) {
      switch (n.k) {
        case 'num': case 'str': case 'bool': return n.v;
        case 'nul': return null;
        case 'paren': return this.deref(this.ev(n.e, sc));
        case 'missing': return undefined;
        case 'named': return this.ev(n.e, sc);
        case 'withobj': { if (!sc.wobj.length) throw RT(91, 'Bloc With non défini'); return sc.wobj[sc.wobj.length - 1]; }
        case 'new': { if (n.ty.includes('dictionary')) return new DictObj(); if (n.ty === 'collection') return new CollObj(); throw RT(429, "Impossible de créer l'objet " + n.ty); }
        case 'neg': return -num(this.deref(this.ev(n.e, sc)));
        case 'not': { const v = this.deref(this.ev(n.e, sc)); return typeof v === 'boolean' ? !v : ~num(v); }
        case 'bin': return this.binop(n, sc);
        case 'id': return this.evId(n, sc, [], false, stmt);
        case 'member': { const o = this.ev(n.o, sc); const r = this.getProp(o, n.n, undefined); return r; }
        case 'call': return this.evCall(n, sc, stmt);
      }
      throw RT(0, 'Expression non prise en charge');
    }
    deref(v) { return v instanceof RangeObj ? v.value() : v; }
    binop(n, sc) {
      const op = n.op;
      if (op === 'and' || op === 'or') { const a = this.deref(this.ev(n.l, sc)); const b = this.deref(this.ev(n.r, sc)); if (typeof a === 'boolean' && typeof b === 'boolean') return op === 'and' ? a && b : a || b; return op === 'and' ? num(a) & num(b) : num(a) | num(b); }
      if (op === 'xor') { const a = this.deref(this.ev(n.l, sc)), b = this.deref(this.ev(n.r, sc)); return typeof a === 'boolean' ? a !== bool(b) : num(a) ^ num(b); }
      let a = this.ev(n.l, sc), b = this.ev(n.r, sc);
      if (op === 'is') return a === b;
      if (op === 'like') { const rx = new RegExp('^' + str(b).replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/#/g, '\\d').replace(/\[!/g, '[^') + '$', 'i'); return rx.test(str(this.deref(a))); }
      a = this.deref(a); b = this.deref(b);
      if (a instanceof XLError || b instanceof XLError) throw RT(13, 'Incompatibilité de type');
      switch (op) {
        case '&': return str(a) + str(b);
        case '+': if (typeof a === 'string' && typeof b === 'string') return a + b; return num(a) + num(b);
        case '-': return num(a) - num(b); case '*': return num(a) * num(b);
        case '/': { const d = num(b); if (d === 0) throw RT(11, 'Division par zéro'); return num(a) / d; }
        case '\\': { const d = Math.trunc(num(b)); if (d === 0) throw RT(11, 'Division par zéro'); return Math.trunc(Math.trunc(num(a)) / d); }
        case 'mod': { const d = Math.trunc(num(b)); if (d === 0) throw RT(11, 'Division par zéro'); const x = Math.trunc(num(a)); return x % d; }
        case '^': return Math.pow(num(a), num(b));
        default: return this.cmp(op, a, b);
      }
    }
    evId(n, sc, args, hasParen, stmt) {
      const l = n.l;
      const st = this.lookup(sc, l); if (st) { const v = st[l]; return v; }
      if (l in this.consts) return this.consts[l];
      const pr = this.mod.procs[l]; if (pr) return this.callProc(pr, args.map(a => a));
      const g = this.global(l, args, sc); if (g !== undefined) return g;
      if (l in CONST) return CONST[l];
      const b = BUILTIN[l]; if (b) return b(args.map(a => this.deref(a)));
      if (l === 'msgbox') { this.msg(str(this.deref(args[0]))); return 1; }
      if (l === 'inputbox') return this.inputBox(args);
      if (l === 'createobject') return BUILTIN.createobject(args);
      if (l === 'dictionary' || l === 'collection') return l === 'collection' ? new CollObj() : new DictObj();
      if (stmt === undefined && false) { }
      // variable non déclarée : Empty
      if (!hasParen && !stmt) return null;
      throw RT(35, 'Sub ou Function non définie : ' + n.n);
    }
    evCall(n, sc, stmt) {
      const c = n.callee;
      const evArgs = () => n.args.map(a => this.ev(a, sc));
      if (c.k === 'id') {
        const l = c.l; const st = this.lookup(sc, l);
        if (st) { const v = st[l]; const args = evArgs(); if (v instanceof VArr) { return v.data[v.idx(args.map(x => this.deref(x)))]; } if (v instanceof DictObj || v instanceof CollObj) return v.get('item', args); if (v instanceof RangeObj) return v.get('cells', args, this); if (v && v.get) return v.get('', args, this); throw RT(13, 'Incompatibilité de type'); }
        if (this.mod.procs[l]) { const pr = this.mod.procs[l]; const args = evArgs(); const call = args.map((a, i) => a); return this.callProc(pr, call.map(x => x instanceof RangeObj && false ? x : x)); }
        if (l === 'msgbox') { const a = evArgs(); this.msg(str(this.deref(a[0]))); return 1; }
        if (l === 'inputbox') return this.inputBox(evArgs());
        if (l === 'ubound' || l === 'lbound') { const a = evArgs(); return BUILTIN[l](a); }
        if (l === 'debug') { }
        const args = evArgs();
        const g = this.global(l, args, sc); if (g !== undefined) return g;
        const b = BUILTIN[l]; if (b) return b(args.map(a => this.deref(a)));
        if (l in this.consts) { throw RT(13, 'Incompatibilité de type'); }
        throw RT(35, 'Sub ou Function non définie : ' + c.n);
      }
      if (c.k === 'member') {
        const o = this.ev(c.o, sc); const args = evArgs();
        return this.getProp(o, c.n, args);
      }
      const v = this.ev(c, sc); const args = evArgs().map(x => this.deref(x));
      if (v instanceof VArr) return v.data[v.idx(args)]; if (v instanceof RangeObj) return v.get('cells', args, this);
      throw RT(13, 'Incompatibilité de type');
    }
  }

  function run(wb, code, opts) {
    opts = opts || {}; let I = null;
    try {
      const mod = parseModule(code);
      I = new Interp(wb, mod, opts);
      const names = Object.values(mod.procs).filter(p => !p.isF && p.params.length === 0);
      let entry = opts.entry || (names[0] && names[0].name);
      if (!entry) throw new VbaError(0, 'Aucune macro (Sub sans argument) à exécuter', 0);
      I.run(entry);
      wb.touch();
      return { ok: true, output: I.out, steps: I.steps, entry };
    } catch (e) {
      if (e instanceof Signal) { wb.touch(); return { ok: true, output: I ? I.out : [], steps: I ? I.steps : 0 }; }
      wb.touch();
      if (e instanceof VbaError) return { ok: false, error: (e.num ? 'Erreur d\'exécution ' + e.num + ' : ' : 'Erreur : ') + e.desc + (e.line ? ' (ligne ' + e.line + ')' : ''), output: I ? I.out : [] };
      return { ok: false, error: 'Erreur interne : ' + (e && e.message), output: I ? I.out : [] };
    }
  }
  function macros(code) { try { const m = parseModule(code); return Object.values(m.procs).filter(p => !p.isF && p.params.length === 0).map(p => p.name); } catch (e) { return []; } }
  function check(code) { try { parseModule(code); return null; } catch (e) { return e instanceof VbaError ? 'Ligne ' + e.line + ' : ' + e.desc : String(e.message || e); } }

  const api = { run, macros, check };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.XLVBA = api;
})(typeof window !== 'undefined' ? window : globalThis);
