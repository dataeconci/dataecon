/* DataEcon.Ci - moteur de tableur (formules françaises et anglaises, tableaux dynamiques) */
(function (root) {
  'use strict';

  class XLError { constructor(code) { this.code = code; } toString() { return this.code; } }
  const E = c => new XLError(c);
  const ERR = { DIV0: '#DIV/0!', NA: '#N/A', VALUE: '#VALUE!', REF: '#REF!', NAME: '#NAME?', NUM: '#NUM!' };
  class Ref { constructor(sheet, r1, c1, r2, c2) { this.sheet = sheet; this.r1 = Math.min(r1, r2); this.c1 = Math.min(c1, c2); this.r2 = Math.max(r1, r2); this.c2 = Math.max(c1, c2); } }
  class Arr { constructor(rows) { this.rows = rows; } get h() { return this.rows.length; } get w() { return this.rows.length ? this.rows[0].length : 0; } }

  function colName(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  function colNum(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n; }
  const addr = (r, c) => colName(c) + r;
  function parseAddr(a) { const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(a); return m ? { r: +m[2], c: colNum(m[1]) } : null; }
  const key = (r, c) => r * 16384 + c;

  /* ---------- dates ---------- */
  const serial = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 86400000) + 25569;
  const fromSerial = n => new Date(Math.round((n - 25569) * 86400000));
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  function fmtDate(n, long) { const d = fromSerial(n); const p = x => String(x).padStart(2, '0'); if (long) return JOURS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MOIS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); return p(d.getUTCDate()) + '/' + p(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear(); }

  /* ---------- conversions ---------- */
  function toNum(v, strict) {
    if (v instanceof XLError) throw v;
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'string') { const n = parseNumberText(v); if (n === null) throw E(ERR.VALUE); return n; }
    throw E(ERR.VALUE);
  }
  function parseNumberText(s) {
    let t = String(s).trim().replace(/[\s\u00a0\u202f]/g, '');
    if (t === '') return null;
    let pct = false;
    if (t.endsWith('%')) { pct = true; t = t.slice(0, -1); }
    if (t.indexOf(',') >= 0 && t.indexOf('.') < 0) t = t.replace(',', '.');
    else if (t.indexOf(',') >= 0 && t.indexOf('.') >= 0) t = t.replace(/,/g, '');
    if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return null;
    const n = parseFloat(t);
    return pct ? n / 100 : n;
  }
  function toStr(v) {
    if (v instanceof XLError) throw v;
    if (v === null || v === undefined) return '';
    if (typeof v === 'boolean') return v ? 'VRAI' : 'FAUX';
    if (typeof v === 'number') return numText(v);
    return String(v);
  }
  function numText(n) {
    if (!isFinite(n)) return String(n);
    let s = String(+n.toPrecision(15));
    if (/e/i.test(s)) s = String(n);
    return s.replace('.', ',');
  }
  function toBool(v) {
    if (v instanceof XLError) throw v;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (v === null || v === undefined || v === '') return false;
    const t = String(v).toUpperCase();
    if (t === 'VRAI' || t === 'TRUE') return true;
    if (t === 'FAUX' || t === 'FALSE') return false;
    throw E(ERR.VALUE);
  }

  /* ---------- tokenizer ---------- */
  const REF_RE = /^(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?$/;
  function tokenize(src) {
    const dec = src.indexOf(';') >= 0;
    const toks = []; let i = 0; const n = src.length;
    while (i < n) {
      const ch = src[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (ch === '"') { let j = i + 1, s = ''; while (j < n) { if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += src[j++]; } if (j >= n) throw E(ERR.VALUE); toks.push({ t: 'str', v: s }); i = j + 1; continue; }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] || '')) || (ch === ',' && dec && /[0-9]/.test(src[i + 1] || '') && !(toks.length && /^(num|ref)$/.test(toks[toks.length - 1].t)))) {
        let j = i; let s = '';
        while (j < n && (/[0-9]/.test(src[j]) || src[j] === '.' || (src[j] === ',' && dec))) { s += src[j]; j++; }
        if (/[eE]/.test(src[j] || '') && /[0-9+-]/.test(src[j + 1] || '')) { s += src[j]; j++; if (/[+-]/.test(src[j])) { s += src[j]; j++; } while (/[0-9]/.test(src[j] || '')) { s += src[j]; j++; } }
        toks.push({ t: 'num', v: parseFloat(s.replace(',', '.')) }); i = j; continue;
      }
      if (ch === "'" ) { const j = src.indexOf("'", i + 1); if (j < 0) throw E(ERR.REF); const sh = src.slice(i + 1, j).replace(/''/g, "'"); i = j + 1; if (src[i] !== '!') throw E(ERR.REF); i++; const m = /^(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?/.exec(src.slice(i)); if (!m) throw E(ERR.REF); toks.push({ t: 'ref', sheet: sh, a: m[1], b: m[2] }); i += m[0].length; continue; }
      if (/[A-Za-zÀ-ÿ_$]/.test(ch) || (/[0-9]/.test(ch))) {
        let j = i; while (j < n && /[A-Za-zÀ-ÿ0-9_.$]/.test(src[j])) j++;
        let id = src.slice(i, j);
        if (src[j] === '!') {  // feuille sans espace
          const sh = id; i = j + 1; const m = /^(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?|^(\$?[A-Za-z]{1,3}):(\$?[A-Za-z]{1,3})|^(\$?\d+):(\$?\d+)/.exec(src.slice(i));
          if (!m) throw E(ERR.REF);
          if (m[1]) toks.push({ t: 'ref', sheet: sh, a: m[1], b: m[2] }); else if (m[3]) toks.push({ t: 'cols', sheet: sh, a: m[3], b: m[4] }); else toks.push({ t: 'rows', sheet: sh, a: m[5], b: m[6] });
          i += m[0].length; continue;
        }
        if (src[j] === ':' && /^\$?[A-Za-z]{1,3}$/.test(id) && /^:\$?[A-Za-z]{1,3}(?![A-Za-z0-9(])/.test(src.slice(j))) { const m = /^:(\$?[A-Za-z]{1,3})/.exec(src.slice(j)); toks.push({ t: 'cols', a: id, b: m[1] }); i = j + m[0].length; continue; }
        if (src[j] === ':' && /^\$?\d+$/.test(id) && /^:\$?\d+(?![A-Za-z0-9(])/.test(src.slice(j))) { const m = /^:(\$?\d+)/.exec(src.slice(j)); toks.push({ t: 'rows', a: id, b: m[1] }); i = j + m[0].length; continue; }
        // ref cellule avec :
        if (REF_RE.test(id) && src[j] !== '(') {
          if (src[j] === ':') { const m = /^:(\$?[A-Za-z]{1,3}\$?\d+)/.exec(src.slice(j)); if (m) { toks.push({ t: 'ref', a: id, b: m[1] }); i = j + m[0].length; continue; } }
          toks.push({ t: 'ref', a: id }); i = j; continue;
        }
        if (/^[0-9.]+$/.test(id)) { toks.push({ t: 'num', v: parseFloat(id) }); i = j; continue; }
        const up = id.toUpperCase();
        if (src[j] === '(') { toks.push({ t: 'fn', v: id }); i = j + 1; toks.push({ t: '(' }); continue; }
        if (up === 'VRAI' || up === 'TRUE') { toks.push({ t: 'bool', v: true }); i = j; continue; }
        if (up === 'FAUX' || up === 'FALSE') { toks.push({ t: 'bool', v: false }); i = j; continue; }
        toks.push({ t: 'name', v: id }); i = j; continue;
      }
      if (ch === '#') { const m = /^#(DIV\/0!|N\/A|VALEUR!|VALUE!|REF!|NAME\?|NOM\?|NUM!)/i.exec(src.slice(i)); if (m) { toks.push({ t: 'err', v: m[0].toUpperCase() }); i += m[0].length; continue; } throw E(ERR.NAME); }
      const two = src.slice(i, i + 2);
      if (two === '<>' || two === '<=' || two === '>=') { toks.push({ t: 'op', v: two }); i += 2; continue; }
      if ('+-*/^&=<>%'.indexOf(ch) >= 0) { toks.push({ t: 'op', v: ch }); i++; continue; }
      if (ch === '(') { toks.push({ t: '(' }); i++; continue; }
      if (ch === ')') { toks.push({ t: ')' }); i++; continue; }
      if (ch === ';') { toks.push({ t: 'sep' }); i++; continue; }
      if (ch === ',') { toks.push({ t: dec ? 'num0' : 'sep' }); i++; continue; }
      if (ch === '{' || ch === '}') { toks.push({ t: ch }); i++; continue; }
      throw E(ERR.NAME);
    }
    return toks;
  }

  /* ---------- parser ---------- */
  function parse(src) {
    const toks = tokenize(src); let p = 0;
    const peek = () => toks[p]; const nxt = () => toks[p++];
    const isOp = (...o) => peek() && peek().t === 'op' && o.indexOf(peek().v) >= 0;
    function cmp() { let l = cat(); while (isOp('=', '<>', '<', '>', '<=', '>=')) { const op = nxt().v; l = { t: 'bin', op, l, r: cat() }; } return l; }
    function cat() { let l = add(); while (isOp('&')) { nxt(); l = { t: 'bin', op: '&', l, r: add() }; } return l; }
    function add() { let l = mul(); while (isOp('+', '-')) { const op = nxt().v; l = { t: 'bin', op, l, r: mul() }; } return l; }
    function mul() { let l = pow(); while (isOp('*', '/')) { const op = nxt().v; l = { t: 'bin', op, l, r: pow() }; } return l; }
    function pow() { let l = unary(); while (isOp('^')) { nxt(); l = { t: 'bin', op: '^', l, r: unary() }; } return l; }
    function unary() { if (isOp('-', '+')) { const op = nxt().v; const e = unary(); return op === '-' ? { t: 'un', e } : e; } return post(); }
    function post() { let e = primary(); while (isOp('%')) { nxt(); e = { t: 'pct', e }; } return e; }
    function primary() {
      const k = nxt(); if (!k) throw E(ERR.VALUE);
      if (k.t === 'num') return { t: 'num', v: k.v };
      if (k.t === 'str') return { t: 'str', v: k.v };
      if (k.t === 'bool') return { t: 'bool', v: k.v };
      if (k.t === 'err') return { t: 'err', v: k.v };
      if (k.t === 'ref') return { t: 'ref', sheet: k.sheet, a: k.a, b: k.b };
      if (k.t === 'cols') return { t: 'cols', sheet: k.sheet, a: k.a, b: k.b };
      if (k.t === 'rows') return { t: 'rows', sheet: k.sheet, a: k.a, b: k.b };
      if (k.t === 'name') return { t: 'name', v: k.v };
      if (k.t === '(') { const e = cmp(); if (!peek() || nxt().t !== ')') throw E(ERR.VALUE); return e; }
      if (k.t === '{') { const rows = [[]]; for (;;) { const e = cmp(); rows[rows.length - 1].push(e); const s = nxt(); if (!s) throw E(ERR.VALUE); if (s.t === '}') break; if (s.t === 'sep' || s.t === 'num0') continue; throw E(ERR.VALUE); } return { t: 'lit', rows }; }
      if (k.t === 'fn') {
        nxt(); const args = [];
        if (peek() && peek().t === ')') { nxt(); return { t: 'call', n: k.v, args }; }
        for (;;) {
          if (peek() && (peek().t === 'sep' || peek().t === ')')) args.push({ t: 'empty' }); else args.push(cmp());
          const s = nxt(); if (!s) throw E(ERR.VALUE);
          if (s.t === ')') break; if (s.t === 'sep') continue; throw E(ERR.VALUE);
        }
        return { t: 'call', n: k.v, args };
      }
      throw E(ERR.VALUE);
    }
    const tree = cmp(); if (p < toks.length) throw E(ERR.VALUE);
    return tree;
  }

  /* ---------- critères (SOMME.SI...) ---------- */
  function makeCrit(c) {
    if (c instanceof XLError) throw c;
    if (typeof c === 'number' || typeof c === 'boolean') return v => (typeof v === 'number' || typeof v === 'boolean') && +v === +c;
    let s = c === null ? '' : String(c), op = '=';
    const m = /^(<>|<=|>=|=|<|>)(.*)$/s.exec(s);
    if (m) { op = m[1]; s = m[2]; }
    const n = parseNumberText(s);
    const wild = /[*?]/.test(s);
    const rx = wild ? new RegExp('^' + s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/~\*/g, '\u0001').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\u0001/g, '\\*') + '$', 'i') : null;
    return v => {
      if (n !== null && s.trim() !== '') {
        if (typeof v === 'number') { return op === '=' ? v === n : op === '<>' ? v !== n : op === '<' ? v < n : op === '>' ? v > n : op === '<=' ? v <= n : v >= n; }
        if (op === '<>') return true; return false;
      }
      const t = v === null || v === undefined ? '' : (typeof v === 'string' ? v : toStr(v));
      if (op === '=') return rx ? rx.test(t) : t.toLowerCase() === s.toLowerCase();
      if (op === '<>') return rx ? !rx.test(t) : t.toLowerCase() !== s.toLowerCase();
      if (typeof v !== 'string') return false;
      const a = t.toLowerCase(), b = s.toLowerCase();
      return op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b;
    };
  }

  /* ---------- classeur ---------- */
  class Workbook {
    constructor() { this.sheets = []; this.names = {}; this.version = 0; this._cache = null; this.spills = []; this.charts = []; this.pivots = []; this.validations = []; this.cf = []; this.listeners = []; this.calcDepth = 0; }
    sheet(name) { const n = String(name).toLowerCase(); return this.sheets.find(s => s.name.toLowerCase() === n) || null; }
    addSheet(name) { if (!name) { let i = this.sheets.length + 1; while (this.sheet('Feuil' + i)) i++; name = 'Feuil' + i; } const s = { name, cells: new Map(), colw: {}, maxR: 0, maxC: 0, filter: null, freeze: false }; this.sheets.push(s); this.touch(); return s; }
    removeSheet(name) { const i = this.sheets.findIndex(s => s.name === name); if (i >= 0 && this.sheets.length > 1) { this.sheets.splice(i, 1); this.touch(); } }
    touch() { this.version++; this._cache = null; this.spills = []; }
    parseInput(txt) {
      if (typeof txt === 'number' || typeof txt === 'boolean') return { v: txt };
      let t = String(txt === null || txt === undefined ? '' : txt);
      if (t === '') return null;
      if (t[0] === '=' && t.length > 1) return { f: t };
      if (t[0] === "'") return { v: t.slice(1), text: true };
      const n = parseNumberText(t); if (n !== null) { const o = { v: n }; if (/%\s*$/.test(t)) o.fmt = 'pct2'; return o; }
      const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t.trim()); if (iso) return { v: serial(+iso[1], +iso[2], +iso[3]), fmt: 'date' };
      const dm = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t.trim()); if (dm) { return { v: serial(+dm[3], +dm[2], +dm[1]), fmt: 'date' }; }
      const up = t.trim().toUpperCase(); if (up === 'VRAI' || up === 'TRUE') return { v: true }; if (up === 'FAUX' || up === 'FALSE') return { v: false };
      return { v: t };
    }
    cell(sh, r, c, create) {
      const s = typeof sh === 'string' ? this.sheet(sh) : sh; if (!s) return null;
      const k = key(r, c); let x = s.cells.get(k);
      if (!x && create) { x = {}; s.cells.set(k, x); if (r > s.maxR) s.maxR = r; if (c > s.maxC) s.maxC = c; }
      return x || null;
    }
    set(sh, r, c, txt) {
      const s = typeof sh === 'string' ? this.sheet(sh) : sh;
      const p = this.parseInput(txt); const k = key(r, c);
      if (!p) { const old = s.cells.get(k); if (old && (old.st || old.fmt)) { delete old.f; delete old.v; delete old.text; } else s.cells.delete(k); this.touch(); return; }
      const x = this.cell(s, r, c, true); delete x.f; delete x.v; delete x.text;
      if (p.f) { x.f = p.f; try { x.ast = parse(p.f.slice(1)); x.perr = null; } catch (e) { x.ast = null; x.perr = e instanceof XLError ? e : E(ERR.NAME); } }
      else { x.v = p.v; if (p.text) x.text = true; if (p.fmt && !x.fmt) x.fmt = p.fmt; delete x.ast; }
      this.touch();
    }
    setStyle(sh, r, c, patch) { const x = this.cell(sh, r, c, true); if (patch.fmt !== undefined) x.fmt = patch.fmt; if (patch.st) x.st = Object.assign({}, x.st || {}, patch.st); this.touch(); }
    raw(sh, r, c) { const x = this.cell(sh, r, c); if (!x) return ''; if (x.f) return x.f; if (x.v === undefined || x.v === null) return ''; if (x.text) return "'" + x.v; return typeof x.v === 'number' ? numText(x.v) : toStr(x.v); }
    snap(sh, r, c) { const x = this.cell(sh, r, c); return x ? { f: x.f, v: x.v, text: x.text, fmt: x.fmt, nf: x.nf, st: x.st ? Object.assign({}, x.st) : undefined } : null; }
    restore(sh, r, c, sn) {
      const s = typeof sh === 'string' ? this.sheet(sh) : sh; const k = key(r, c);
      if (!sn) s.cells.delete(k);
      else { const x = {}; for (const p of ['f', 'v', 'text', 'fmt', 'nf']) if (sn[p] !== undefined) x[p] = sn[p]; if (sn.st) x.st = Object.assign({}, sn.st); if (x.f) { try { x.ast = parse(x.f.slice(1)); } catch (e) { x.perr = e instanceof XLError ? e : E(ERR.NAME); } } s.cells.set(k, x); if (r > s.maxR) s.maxR = r; if (c > s.maxC) s.maxC = c; }
      this.touch();
    }
    bulk(sh, rows, r0, c0) {
      const s = typeof sh === 'string' ? this.sheet(sh) : sh; r0 = r0 || 1; c0 = c0 || 1;
      rows.forEach((row, i) => row.forEach((val, j) => { const p = this.parseInput(val); if (!p) return; const x = {}; if (p.f) { x.f = p.f; try { x.ast = parse(p.f.slice(1)); } catch (e) { x.perr = E(ERR.NAME); } } else { x.v = p.v; if (p.text) x.text = true; if (p.fmt) x.fmt = p.fmt; } s.cells.set(key(r0 + i, c0 + j), x); if (r0 + i > s.maxR) s.maxR = r0 + i; if (c0 + j > s.maxC) s.maxC = c0 + j; }));
      this.touch();
    }
    toJSON() {
      return { sheets: this.sheets.map(s => ({ name: s.name, colw: s.colw, hidden: s.hidden ? [...s.hidden] : [], cells: [...s.cells].map(([k, x]) => { const o = {}; for (const p of ['f', 'v', 'text', 'fmt', 'nf', 'st']) if (x[p] !== undefined) o[p] = x[p]; return [Math.floor(k / 16384), k % 16384, o]; }) })), names: this.names, charts: this.charts, cf: this.cf, validations: this.validations, pivots: this.pivots || [] };
    }
    static fromJSON(j) {
      const wb = new Workbook(); wb.names = j.names || {}; wb.charts = j.charts || []; wb.cf = j.cf || []; wb.validations = j.validations || []; wb.pivots = j.pivots || [];
      for (const sj of j.sheets) { const s = wb.addSheet(sj.name); s.colw = sj.colw || {}; s.hidden = new Set(sj.hidden || []); for (const [r, c, o] of sj.cells) wb.restore(s, r, c, o); }
      wb.touch(); return wb;
    }
    ensure() {
      if (this._cache) return;
      this._cache = new Map(); this.spills = [];
      const run = () => { for (const s of this.sheets) for (const [k, x] of s.cells) if (x.f) this.evalCell(s, Math.floor(k / 16384), k % 16384); };
      run();
      if (this.spills.length) { const keep = this.spills.slice(); const sp = new Map(); for (const [k, v] of this._cache) if (v && v.spill) sp.set(k, v); this._cache = sp; this.spills = keep; run(); }
    }
    evalCell(s, r, c) {
      const ck = s.name + '|' + key(r, c); const x = s.cells.get(key(r, c));
      const hit = this._cache.get(ck);
      if (hit !== undefined) { if (hit.pending) return E(ERR.REF); return hit.v; }
      if (!x || !x.f) return x && x.v !== undefined ? x.v : null;
      if (x.perr) { this._cache.set(ck, { v: x.perr }); return x.perr; }
      this._cache.set(ck, { pending: true });
      let v = this.evalNode(x.ast, { sheet: s, r, c });
      if (v instanceof Ref) v = this.refToArr(v);
      let out = v, sp = false;
      if (v instanceof Arr) {
        if (v.h === 1 && v.w === 1) out = v.rows[0][0];
        else if (v.h === 0) out = E(ERR.VALUE);
        else { out = v.rows[0][0]; sp = true; this.spills.push({ sheet: s.name, r, c, h: v.h, w: v.w, rows: v.rows }); }
      }
      if (out === undefined) out = null;
      this._cache.set(ck, { v: out, spill: sp });
      return out;
    }
    spillAt(sheetName, r, c) { for (const sp of this.spills) { if (sp.sheet === sheetName && r >= sp.r && r < sp.r + sp.h && c >= sp.c && c < sp.c + sp.w && !(r === sp.r && c === sp.c)) return sp; } return null; }
    value(sh, r, c) {
      const s = typeof sh === 'string' ? this.sheet(sh) : sh; if (!s) return E(ERR.REF);
      this.ensure();
      const x = s.cells.get(key(r, c));
      if (x) {
        if (x.f) return this.evalCell(s, r, c);
        if (x.v !== undefined) return x.v;
      }
      const sp = this.spillAt(s.name, r, c);
      if (sp) { const v = sp.rows[r - sp.r][c - sp.c]; return v === undefined ? null : v; }
      return null;
    }
    isSpill(sh, r, c) { this.ensure(); return !!this.spillAt(typeof sh === 'string' ? sh : sh.name, r, c); }
    refToArr(ref) { const rows = []; for (let r = ref.r1; r <= ref.r2; r++) { const row = []; for (let c = ref.c1; c <= ref.c2; c++) row.push(this.value(ref.sheet, r, c)); rows.push(row); } return new Arr(rows); }
    usedBounds(ref) {  // limite les plages entières à la zone utilisée
      const s = this.sheet(ref.sheet); if (!s) return ref;
      return new Ref(ref.sheet, ref.r1, ref.c1, Math.min(ref.r2, Math.max(s.maxR, ref.r1)), Math.min(ref.c2, Math.max(s.maxC, ref.c1)));
    }
    display(sh, r, c) {
      const x = this.cell(sh, r, c); const v = this.value(sh, r, c);
      return formatValue(v, x ? x.fmt : null);
    }
    define(name, refText) { this.names[name.toUpperCase()] = refText; this.touch(); }

    /* ----- évaluation ----- */
    resolveRef(n, ctx) {
      let sh = n.sheet ? this.sheet(n.sheet) : ctx.sheet; if (!sh) throw E(ERR.REF);
      if (n.t === 'ref') { const a = parseAddr(n.a); const b = n.b ? parseAddr(n.b) : a; if (!a || !b) throw E(ERR.REF); return new Ref(sh.name, a.r, a.c, b.r, b.c); }
      if (n.t === 'cols') { const a = colNum(n.a.replace('$', '')), b = colNum(n.b.replace('$', '')); return this.usedBounds(new Ref(sh.name, 1, a, 1048576, b)); }
      const a = +n.a.replace('$', ''), b = +n.b.replace('$', ''); return new Ref(sh.name, a, 1, b, Math.max(sh.maxC, 1));
    }
    evalNode(n, ctx) {
      try { return this._ev(n, ctx); } catch (e) { if (e instanceof XLError) return e; throw e; }
    }
    sc(v) { // déréférencement scalaire
      if (v instanceof Ref) { if (v.r1 === v.r2 && v.c1 === v.c2) return this.value(v.sheet, v.r1, v.c1); const a = this.refToArr(v); return a.rows[0][0]; }
      if (v instanceof Arr) return v.rows[0][0];
      return v;
    }
    _ev(n, ctx) {
      switch (n.t) {
        case 'num': case 'str': case 'bool': return n.v;
        case 'empty': return null;
        case 'err': return E(n.v.replace('VALEUR!', 'VALUE!').replace('NOM?', 'NAME?'));
        case 'ref': case 'cols': case 'rows': return this.resolveRef(n, ctx);
        case 'name': { const d = this.names[n.v.toUpperCase()]; if (!d) throw E(ERR.NAME); const m = /^(?:'?([^'!]+)'?!)?(\$?[A-Z]+\$?\d+)(?::(\$?[A-Z]+\$?\d+))?$/i.exec(d); if (!m) throw E(ERR.NAME); return this.resolveRef({ t: 'ref', sheet: m[1], a: m[2], b: m[3] }, ctx); }
        case 'lit': return new Arr(n.rows.map(r => r.map(e => this.sc(this._ev(e, ctx)))));
        case 'un': { const v = this._ev(n.e, ctx); if (v instanceof Ref || v instanceof Arr) return this.mapArr(v, x => -toNum(x)); return -toNum(v); }
        case 'pct': { const v = this._ev(n.e, ctx); if (v instanceof Ref || v instanceof Arr) return this.mapArr(v, x => toNum(x) / 100); return toNum(v) / 100; }
        case 'bin': return this.binary(n.op, this._ev(n.l, ctx), this._ev(n.r, ctx));
        case 'call': return this.call(n, ctx);
      }
      throw E(ERR.VALUE);
    }
    mapArr(v, f) { const a = v instanceof Ref ? this.refToArr(v) : v; return new Arr(a.rows.map(r => r.map(x => { try { return f(x); } catch (e) { if (e instanceof XLError) return e; throw e; } }))); }
    binary(op, a, b) {
      const ar = a instanceof Ref || a instanceof Arr, br = b instanceof Ref || b instanceof Arr;
      if (ar || br) {
        const A = ar ? (a instanceof Ref ? this.refToArr(a) : a) : null, B = br ? (b instanceof Ref ? this.refToArr(b) : b) : null;
        const h = Math.max(A ? A.h : 1, B ? B.h : 1), w = Math.max(A ? A.w : 1, B ? B.w : 1);
        const rows = [];
        for (let i = 0; i < h; i++) { const row = []; for (let j = 0; j < w; j++) {
          const x = A ? (A.rows[A.h === 1 ? 0 : i] || [])[A.w === 1 ? 0 : j] : a, y = B ? (B.rows[B.h === 1 ? 0 : i] || [])[B.w === 1 ? 0 : j] : b;
          let r; try { r = this.binary(op, x === undefined ? E(ERR.NA) : x, y === undefined ? E(ERR.NA) : y); } catch (e) { if (e instanceof XLError) r = e; else throw e; } row.push(r); } rows.push(row); }
        return new Arr(rows);
      }
      if (a instanceof XLError) throw a; if (b instanceof XLError) throw b;
      switch (op) {
        case '+': return toNum(a) + toNum(b);
        case '-': return toNum(a) - toNum(b);
        case '*': return toNum(a) * toNum(b);
        case '/': { const d = toNum(b); if (d === 0) throw E(ERR.DIV0); return toNum(a) / d; }
        case '^': { const r = Math.pow(toNum(a), toNum(b)); if (!isFinite(r)) throw E(ERR.NUM); return r; }
        case '&': return toStr(a) + toStr(b);
        default: {
          const rank = v => typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : typeof v === 'boolean' ? 3 : 0;
          let x = a, y = b;
          if (x === null) x = typeof y === 'string' ? '' : typeof y === 'boolean' ? false : 0;
          if (y === null) y = typeof x === 'string' ? '' : typeof x === 'boolean' ? false : 0;
          let c;
          if (rank(x) !== rank(y)) c = rank(x) - rank(y);
          else if (typeof x === 'string') { const p = x.toLowerCase(), q = y.toLowerCase(); c = p < q ? -1 : p > q ? 1 : 0; }
          else c = x < y ? -1 : x > y ? 1 : 0;
          return op === '=' ? c === 0 : op === '<>' ? c !== 0 : op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0;
        }
      }
    }
    call(n, ctx) {
      const name = FR[n.n.toUpperCase().replace(/^_XLFN\./, '').replace(/^_XLWS\./, '')] || n.n.toUpperCase().replace(/^_XLFN\./, '');
      const lazy = LAZY[name];
      if (lazy) return lazy(this, n.args, ctx);
      const fn = FN[name]; if (!fn) throw E(ERR.NAME);
      const args = n.args.map(a => this._ev(a, ctx));
      return fn.call(this, args, ctx);
    }
    flat(v, opts) { // valeurs d'un argument (plage, tableau ou scalaire)
      if (v instanceof Ref) { const r = this.usedBounds(v); const out = []; const sh = this.sheet(r.sheet); const maxR = Math.min(r.r2, Math.max(sh.maxR, r.r1) + 5000); for (let i = r.r1; i <= r.r2; i++) for (let j = r.c1; j <= r.c2; j++) out.push(this.value(r.sheet, i, j)); return out; }
      if (v instanceof Arr) return [].concat(...v.rows);
      return [v];
    }
    nums(args) {
      const out = [];
      for (const a of args) {
        if (a instanceof Ref || a instanceof Arr) { for (const x of this.flat(a)) { if (x instanceof XLError) throw x; if (typeof x === 'number') out.push(x); } }
        else { if (a === null) continue; out.push(toNum(a)); }
      }
      return out;
    }
    flatAll(args) { return [].concat(...args.map(x => this.flat(x))); }
    arr(v) { return v instanceof Ref ? this.refToArr(v) : v instanceof Arr ? v : new Arr([[v]]); }
  }

  /* ---------- formats ---------- */
  function group(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f'); }
  function fixed(n, d) { const neg = n < 0; const s = Math.abs(n).toFixed(d); const [i, f] = s.split('.'); return (neg && +s !== 0 ? '-' : '') + group(i) + (f ? ',' + f : ''); }
  function formatValue(v, fmt) {
    if (v === null || v === undefined) return '';
    if (v instanceof XLError) return v.code;
    if (typeof v === 'boolean') return v ? 'VRAI' : 'FAUX';
    if (typeof v === 'string') return v;
    switch (fmt) {
      case 'num0': return Math.round(v).toString();
      case 'num2': return v.toFixed(2).replace('.', ',');
      case 'sep0': return fixed(v, 0);
      case 'sep2': return fixed(v, 2);
      case 'pct0': return Math.round(v * 100) + ' %';
      case 'pct2': return (v * 100).toFixed(2).replace('.', ',') + ' %';
      case 'cfa': return fixed(v, 0) + ' F CFA';
      case 'eur': return fixed(v, 2) + ' \u20ac';
      case 'date': return fmtDate(v);
      case 'datelong': return fmtDate(v, true);
      case 'sci': return v.toExponential(2).replace('.', ',');
      default: { if (Math.abs(v) >= 1e11 || (Math.abs(v) < 1e-9 && v !== 0)) return v.toExponential(5).replace('.', ','); return numText(+v.toPrecision(10)); }
    }
  }
  function textFmt(v, f) {
    f = String(f);
    if (/[jdmay]/i.test(f) && !/^[#0]/.test(f)) {
      const d = fromSerial(toNum(v)); const p = (x, n) => String(x).padStart(n, '0');
      return f.replace(/jjjj|dddd/gi, JOURS[d.getUTCDay()]).replace(/aaaa|yyyy/gi, d.getUTCFullYear()).replace(/aa|yy/gi, p(d.getUTCFullYear() % 100, 2)).replace(/mmmm/g, MOIS[d.getUTCMonth()]).replace(/mmm/g, MOIS[d.getUTCMonth()].slice(0, 4) + '.').replace(/jj|dd/gi, p(d.getUTCDate(), 2)).replace(/(^|[^a-z])mm(?![a-z])/g, (m, a) => a + p(d.getUTCMonth() + 1, 2));
    }
    const n = toNum(v);
    const pct = /%/.test(f); const val = pct ? n * 100 : n;
    const dm = /[.,](0+)/.exec(f.replace(/%/g, '')); const dec = dm ? dm[1].length : 0;
    const thou = /#[\s,\u202f]#{0,}0|#,##|# ##/.test(f);
    let s = Math.abs(val).toFixed(dec); let [i, fr] = s.split('.');
    const zi = (/^[^.,]*?(0+)(?:[.,]|$)/.exec(f.replace(/[^0#.,]/g, '')) || [])[1]; if (zi && i.length < zi.length) i = i.padStart(zi.length, '0');
    if (thou) i = group(i);
    return (val < 0 ? '-' : '') + i + (fr ? ',' + fr : '') + (pct ? ' %' : '');
  }

  /* ---------- fonctions ---------- */
  const FR = {};
  function alias(en, ...frs) { for (const f of frs) FR[f.toUpperCase()] = en; }
  const FN = {}, LAZY = {};
  const crit2 = (wb, rangeArgs, pairs) => {
    const n = (() => { const r = rangeArgs; return wb.flat(r).length; })();
    return n;
  };
  function matchAll(wb, pairs) { // pairs: [rangeArg, criterion]  -> tableau booléen
    let mask = null;
    for (let i = 0; i < pairs.length; i += 2) {
      const vals = wb.flat(pairs[i]); const f = makeCrit(wb.sc(pairs[i + 1]));
      if (mask && mask.length !== vals.length) throw E(ERR.VALUE);
      const m = vals.map(f); mask = mask ? mask.map((x, k) => x && m[k]) : m;
    }
    return mask;
  }
  FN.SUM = function (a) { return this.nums(a).reduce((x, y) => x + y, 0); }; alias('SUM', 'SOMME');
  FN.AVERAGE = function (a) { const v = this.nums(a); if (!v.length) throw E(ERR.DIV0); return v.reduce((x, y) => x + y, 0) / v.length; }; alias('AVERAGE', 'MOYENNE');
  FN.MIN = function (a) { const v = this.nums(a); return v.length ? Math.min(...v) : 0; };
  FN.MAX = function (a) { const v = this.nums(a); return v.length ? Math.max(...v) : 0; };
  FN.COUNT = function (a) { let k = 0; for (const x of a) { if (x instanceof Ref || x instanceof Arr) k += this.flat(x).filter(v => typeof v === 'number').length; else if (x !== null && (typeof x === 'number' || parseNumberText(String(x)) !== null)) k++; } return k; }; alias('COUNT', 'NB');
  FN.COUNTA = function (a) { let k = 0; for (const x of a) k += this.flat(x).filter(v => v !== null && v !== '').length; return k; }; alias('COUNTA', 'NBVAL');
  FN.COUNTBLANK = function (a) { return this.flat(a[0]).filter(v => v === null || v === '').length; }; alias('COUNTBLANK', 'NB.VIDE');
  const rnd = (x, d, mode) => { const f = Math.pow(10, d); const y = x * f; const e = 1e-9 * Math.max(1, Math.abs(y)); return (mode === 'up' ? (y < 0 ? Math.floor(y + e) : Math.ceil(y - e)) : mode === 'down' ? (y < 0 ? Math.ceil(y - e) : Math.floor(y + e)) : Math.sign(y) * Math.round(Math.abs(y) + e)) / f; };
  FN.ROUND = function (a) { return rnd(toNum(this.sc(a[0])), toNum(this.sc(a[1])), 'n'); }; alias('ROUND', 'ARRONDI');
  FN.ROUNDUP = function (a) { return rnd(toNum(this.sc(a[0])), toNum(this.sc(a[1])), 'up'); }; alias('ROUNDUP', 'ARRONDI.SUP');
  FN.ROUNDDOWN = function (a) { return rnd(toNum(this.sc(a[0])), toNum(this.sc(a[1])), 'down'); }; alias('ROUNDDOWN', 'ARRONDI.INF');
  FN.TRUNC = function (a) { return rnd(toNum(this.sc(a[0])), a[1] === undefined ? 0 : toNum(this.sc(a[1])), 'down'); }; alias('TRUNC', 'TRONQUE');
  FN.INT = function (a) { return Math.floor(toNum(this.sc(a[0]))); }; alias('INT', 'ENT');
  FN.ABS = function (a) { return Math.abs(toNum(this.sc(a[0]))); };
  FN.MOD = function (a) { const x = toNum(this.sc(a[0])), y = toNum(this.sc(a[1])); if (y === 0) throw E(ERR.DIV0); return x - y * Math.floor(x / y); };
  FN.POWER = function (a) { return Math.pow(toNum(this.sc(a[0])), toNum(this.sc(a[1]))); }; alias('POWER', 'PUISSANCE');
  FN.SQRT = function (a) { const x = toNum(this.sc(a[0])); if (x < 0) throw E(ERR.NUM); return Math.sqrt(x); }; alias('SQRT', 'RACINE');
  FN.EXP = function (a) { return Math.exp(toNum(this.sc(a[0]))); };
  FN.LN = function (a) { const x = toNum(this.sc(a[0])); if (x <= 0) throw E(ERR.NUM); return Math.log(x); };
  FN.LOG = function (a) { const x = toNum(this.sc(a[0])); if (x <= 0) throw E(ERR.NUM); return Math.log(x) / Math.log(a[1] === undefined ? 10 : toNum(this.sc(a[1]))); };
  FN.LOG10 = function (a) { return Math.log10(toNum(this.sc(a[0]))); };
  FN.PI = function () { return Math.PI; };
  FN.SIGN = function (a) { return Math.sign(toNum(this.sc(a[0]))); }; alias('SIGN', 'SIGNE');
  FN.FACT = function (a) { let n = Math.floor(toNum(this.sc(a[0]))), r = 1; if (n < 0) throw E(ERR.NUM); for (let i = 2; i <= n; i++) r *= i; return r; };
  FN.CEILING = function (a) { const s = toNum(this.sc(a[1])); return s === 0 ? 0 : Math.ceil(toNum(this.sc(a[0])) / s - 1e-12) * s; }; alias('CEILING', 'PLAFOND');
  FN.FLOOR = function (a) { const s = toNum(this.sc(a[1])); return s === 0 ? 0 : Math.floor(toNum(this.sc(a[0])) / s + 1e-12) * s; }; alias('FLOOR', 'PLANCHER');
  FN.PRODUCT = function (a) { return this.nums(a).reduce((x, y) => x * y, 1); }; alias('PRODUCT', 'PRODUIT');
  FN.RAND = function () { return Math.random(); }; alias('RAND', 'ALEA');
  FN.RANDBETWEEN = function (a) { const lo = Math.ceil(toNum(this.sc(a[0]))), hi = Math.floor(toNum(this.sc(a[1]))); return lo + Math.floor(Math.random() * (hi - lo + 1)); }; alias('RANDBETWEEN', 'ALEA.ENTRE.BORNES');
  FN.SUMPRODUCT = function (a) {
    const arrs = a.map(x => this.arr(x)); const h = arrs[0].h, w = arrs[0].w; let t = 0;
    for (const A of arrs) if (A.h !== h || A.w !== w) throw E(ERR.VALUE);
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { let p = 1; for (const A of arrs) { const v = A.rows[i][j]; if (v instanceof XLError) throw v; p *= typeof v === 'number' ? v : (typeof v === 'boolean' ? 0 : 0); } t += p; }
    return t;
  }; alias('SUMPRODUCT', 'SOMMEPROD');
  FN.SUMIF = function (a) { const vals = this.flat(a[0]), f = makeCrit(this.sc(a[1])), sv = a[2] !== undefined ? this.flat(a[2]) : vals; let t = 0; vals.forEach((v, i) => { if (f(v) && typeof sv[i] === 'number') t += sv[i]; }); return t; }; alias('SUMIF', 'SOMME.SI');
  FN.SUMIFS = function (a) { const sv = this.flat(a[0]); const m = matchAll(this, a.slice(1)); let t = 0; sv.forEach((v, i) => { if (m[i] && typeof v === 'number') t += v; }); return t; }; alias('SUMIFS', 'SOMME.SI.ENS');
  FN.COUNTIF = function (a) { const f = makeCrit(this.sc(a[1])); return this.flat(a[0]).filter(f).length; }; alias('COUNTIF', 'NB.SI');
  FN.COUNTIFS = function (a) { return matchAll(this, a).filter(Boolean).length; }; alias('COUNTIFS', 'NB.SI.ENS');
  FN.AVERAGEIF = function (a) { const vals = this.flat(a[0]), f = makeCrit(this.sc(a[1])), sv = a[2] !== undefined ? this.flat(a[2]) : vals; let t = 0, k = 0; vals.forEach((v, i) => { if (f(v) && typeof sv[i] === 'number') { t += sv[i]; k++; } }); if (!k) throw E(ERR.DIV0); return t / k; }; alias('AVERAGEIF', 'MOYENNE.SI');
  FN.AVERAGEIFS = function (a) { const sv = this.flat(a[0]); const m = matchAll(this, a.slice(1)); let t = 0, k = 0; sv.forEach((v, i) => { if (m[i] && typeof v === 'number') { t += v; k++; } }); if (!k) throw E(ERR.DIV0); return t / k; }; alias('AVERAGEIFS', 'MOYENNE.SI.ENS');
  FN.MAXIFS = function (a) { const sv = this.flat(a[0]); const m = matchAll(this, a.slice(1)); const x = sv.filter((v, i) => m[i] && typeof v === 'number'); return x.length ? Math.max(...x) : 0; }; alias('MAXIFS', 'MAX.SI.ENS');
  FN.MINIFS = function (a) { const sv = this.flat(a[0]); const m = matchAll(this, a.slice(1)); const x = sv.filter((v, i) => m[i] && typeof v === 'number'); return x.length ? Math.min(...x) : 0; }; alias('MINIFS', 'MIN.SI.ENS');
  FN.SUBTOTAL = function (a) { const f = toNum(this.sc(a[0])) % 100; const map = { 1: 'AVERAGE', 2: 'COUNT', 3: 'COUNTA', 4: 'MAX', 5: 'MIN', 6: 'PRODUCT', 7: 'STDEV', 9: 'SUM', 8: 'STDEV.P', 10: 'VAR', 11: 'VAR.P' }; const args = a.slice(1).map(x => { if (x instanceof Ref) { const sh = this.sheet(x.sheet); if (sh && sh.hidden && sh.hidden.size) { const rows = []; for (let r = x.r1; r <= x.r2; r++) { if (sh.hidden.has(r)) continue; const row = []; for (let c = x.c1; c <= x.c2; c++) row.push(this.value(x.sheet, r, c)); rows.push(row); } return new Arr(rows); } } return x; }); return FN[map[f]].call(this, args); }; alias('SUBTOTAL', 'SOUS.TOTAL');
  FN.ROW = function (a, ctx) { if (a[0] instanceof Ref) return a[0].r1; return ctx.r; }; alias('ROW', 'LIGNE');
  FN.COLUMN = function (a, ctx) { if (a[0] instanceof Ref) return a[0].c1; return ctx.c; }; alias('COLUMN', 'COLONNE');
  FN.ROWS = function (a) { return this.arr(a[0]).h; }; alias('ROWS', 'LIGNES');
  FN.COLUMNS = function (a) { return this.arr(a[0]).w; }; alias('COLUMNS', 'COLONNES');
  FN.NA = function () { throw E(ERR.NA); };
  FN.TRUE = () => true; FN.FALSE = () => false; alias('TRUE', 'VRAI'); alias('FALSE', 'FAUX');

  /* logique (évaluation paresseuse) */
  LAZY.IF = (wb, a, ctx) => { const c = wb.sc(wb._ev(a[0], ctx)); if (c instanceof XLError) throw c; if (toBool(c)) return a[1] ? wb._ev(a[1], ctx) : true; return a[2] ? wb._ev(a[2], ctx) : false; }; alias('IF', 'SI');
  LAZY.IFS = (wb, a, ctx) => { for (let i = 0; i + 1 < a.length; i += 2) if (toBool(wb.sc(wb._ev(a[i], ctx)))) return wb._ev(a[i + 1], ctx); throw E(ERR.NA); }; alias('IFS', 'SI.CONDITIONS');
  LAZY.IFERROR = (wb, a, ctx) => { const v = wb.evalNode(a[0], ctx); const s = v instanceof Ref ? wb.sc(v) : v; if (s instanceof XLError) return wb._ev(a[1], ctx); return v; }; alias('IFERROR', 'SIERREUR');
  LAZY.IFNA = (wb, a, ctx) => { const v = wb.evalNode(a[0], ctx); const s = v instanceof Ref ? wb.sc(v) : v; if (s instanceof XLError && s.code === ERR.NA) return wb._ev(a[1], ctx); return v; }; alias('IFNA', 'SI.NON.DISP');
  LAZY.SWITCH = (wb, a, ctx) => { const x = wb.sc(wb._ev(a[0], ctx)); let i = 1; for (; i + 1 < a.length; i += 2) { if (wb.binary('=', x, wb.sc(wb._ev(a[i], ctx)))) return wb._ev(a[i + 1], ctx); } if (i < a.length) return wb._ev(a[i], ctx); throw E(ERR.NA); }; alias('SWITCH', 'SI.MULTIPLE');
  LAZY.AND = (wb, a, ctx) => { let r = true; for (const x of a) { const v = wb._ev(x, ctx); for (const y of wb.flat(v)) { if (y === null || y === '') continue; if (!toBool(y)) r = false; } } return r; }; alias('AND', 'ET');
  LAZY.OR = (wb, a, ctx) => { let r = false; for (const x of a) { const v = wb._ev(x, ctx); for (const y of wb.flat(v)) { if (y === null || y === '') continue; if (toBool(y)) r = true; } } return r; }; alias('OR', 'OU');
  FN.NOT = function (a) { return !toBool(this.sc(a[0])); }; alias('NOT', 'NON');
  FN.XOR = function (a) { return this.flatAll(a).filter(x => toBool(x)).length % 2 === 1; };

  /* texte */
  const S = (wb, v) => toStr(wb.sc(v));
  FN.LEFT = function (a) { return S(this, a[0]).slice(0, a[1] === undefined ? 1 : toNum(this.sc(a[1]))); }; alias('LEFT', 'GAUCHE');
  FN.RIGHT = function (a) { const s = S(this, a[0]); const n = a[1] === undefined ? 1 : toNum(this.sc(a[1])); return n === 0 ? '' : s.slice(-n); }; alias('RIGHT', 'DROITE');
  FN.MID = function (a) { const s = S(this, a[0]); const st = toNum(this.sc(a[1])); if (st < 1) throw E(ERR.VALUE); return s.substr(st - 1, toNum(this.sc(a[2]))); }; alias('MID', 'STXT');
  FN.LEN = function (a) { return S(this, a[0]).length; }; alias('LEN', 'NBCAR');
  FN.UPPER = function (a) { return S(this, a[0]).toUpperCase(); }; alias('UPPER', 'MAJUSCULE');
  FN.LOWER = function (a) { return S(this, a[0]).toLowerCase(); }; alias('LOWER', 'MINUSCULE');
  FN.PROPER = function (a) { return S(this, a[0]).toLowerCase().replace(/(^|[^a-zà-ÿ])([a-zà-ÿ])/g, (m, p, c) => p + c.toUpperCase()); }; alias('PROPER', 'NOMPROPRE');
  FN.TRIM = function (a) { return S(this, a[0]).replace(/\s+/g, ' ').trim(); }; alias('TRIM', 'SUPPRESPACE');
  FN.CLEAN = function (a) { return S(this, a[0]).replace(/[\x00-\x1f]/g, ''); }; alias('CLEAN', 'EPURAGE');
  FN.CONCAT = function (a) { return this.flatAll(a).map(v => toStr(v)).join(''); };
  FN.CONCATENATE = function (a) { return a.map(v => S(this, v)).join(''); }; alias('CONCATENATE', 'CONCATENER');
  FN.TEXTJOIN = function (a) { const d = S(this, a[0]); const ig = toBool(this.sc(a[1])); let v = this.flatAll(a.slice(2)); if (ig) v = v.filter(x => x !== null && x !== ''); return v.map(x => toStr(x)).join(d); }; alias('TEXTJOIN', 'JOINDRE.TEXTE');
  FN.TEXT = function (a) { return textFmt(this.sc(a[0]), S(this, a[1])); }; alias('TEXT', 'TEXTE');
  FN.VALUE = function (a) { const v = this.sc(a[0]); if (typeof v === 'number') return v; const n = parseNumberText(toStr(v)); if (n === null) throw E(ERR.VALUE); return n; }; alias('VALUE', 'CNUM');
  FN.FIND = function (a) { const i = S(this, a[1]).indexOf(S(this, a[0]), a[2] === undefined ? 0 : toNum(this.sc(a[2])) - 1); if (i < 0) throw E(ERR.VALUE); return i + 1; }; alias('FIND', 'TROUVE');
  FN.SEARCH = function (a) { const i = S(this, a[1]).toLowerCase().indexOf(S(this, a[0]).toLowerCase(), a[2] === undefined ? 0 : toNum(this.sc(a[2])) - 1); if (i < 0) throw E(ERR.VALUE); return i + 1; }; alias('SEARCH', 'CHERCHE');
  FN.SUBSTITUTE = function (a) { const s = S(this, a[0]), f = S(this, a[1]), r = S(this, a[2]); if (a[3] === undefined) return f === '' ? s : s.split(f).join(r); let k = toNum(this.sc(a[3])), i = -1; while (k-- > 0) { i = s.indexOf(f, i + 1); if (i < 0) return s; } return s.slice(0, i) + r + s.slice(i + f.length); }; alias('SUBSTITUTE', 'SUBSTITUE');
  FN.REPLACE = function (a) { const s = S(this, a[0]); const st = toNum(this.sc(a[1])) - 1, n = toNum(this.sc(a[2])); return s.slice(0, st) + S(this, a[3]) + s.slice(st + n); }; alias('REPLACE', 'REMPLACER');
  FN.REPT = function (a) { return S(this, a[0]).repeat(Math.max(0, toNum(this.sc(a[1])))); };
  FN.EXACT = function (a) { return S(this, a[0]) === S(this, a[1]); }; alias('EXACT', 'EXACT');
  FN.CHAR = function (a) { return String.fromCharCode(toNum(this.sc(a[0]))); }; alias('CHAR', 'CAR');
  FN.CODE = function (a) { return S(this, a[0]).charCodeAt(0); };
  FN.T = function (a) { const v = this.sc(a[0]); return typeof v === 'string' ? v : ''; };
  FN.N = function (a) { const v = this.sc(a[0]); return typeof v === 'number' ? v : typeof v === 'boolean' ? +v : 0; };
  FN.TEXTSPLIT = function (a) { const s = S(this, a[0]), d = S(this, a[1]); return new Arr([s.split(d)]); }; alias('TEXTSPLIT', 'FRACTIONNER.TEXTE');

  /* info */
  FN.ISNUMBER = function (a) { return typeof this.sc(a[0]) === 'number'; }; alias('ISNUMBER', 'ESTNUM');
  FN.ISTEXT = function (a) { return typeof this.sc(a[0]) === 'string'; }; alias('ISTEXT', 'ESTTEXTE');
  FN.ISBLANK = function (a) { return this.sc(a[0]) === null; }; alias('ISBLANK', 'ESTVIDE');
  FN.ISERROR = function (a) { return this.sc(a[0]) instanceof XLError; }; alias('ISERROR', 'ESTERREUR');
  FN.ISNA = function (a) { const v = this.sc(a[0]); return v instanceof XLError && v.code === ERR.NA; }; alias('ISNA', 'ESTNA');
  FN.ISLOGICAL = function (a) { return typeof this.sc(a[0]) === 'boolean'; }; alias('ISLOGICAL', 'ESTLOGIQUE');
  FN.ISEVEN = function (a) { return toNum(this.sc(a[0])) % 2 === 0; }; alias('ISEVEN', 'EST.PAIR');
  FN.ISODD = function (a) { return Math.abs(toNum(this.sc(a[0]))) % 2 === 1; }; alias('ISODD', 'EST.IMPAIR');

  /* recherche */
  const eqv = (x, y) => (typeof x === 'string' && typeof y === 'string') ? x.toLowerCase() === y.toLowerCase() : x === y;
  function cmpv(x, y) { if (typeof x === 'string' && typeof y === 'string') { const p = x.toLowerCase(), q = y.toLowerCase(); return p < q ? -1 : p > q ? 1 : 0; } return x < y ? -1 : x > y ? 1 : 0; }
  function lookupIdx(wb, key, vec, mode) {
    if (mode === 0) { const wild = typeof key === 'string' && /[*?]/.test(key); const f = wild ? makeCrit(key) : null; for (let i = 0; i < vec.length; i++) { if (wild ? f(vec[i]) : eqv(vec[i], key)) return i; } return -1; }
    if (mode === 1) { let best = -1; for (let i = 0; i < vec.length; i++) { const v = vec[i]; if (v === null || typeof v !== typeof key) continue; if (cmpv(v, key) <= 0) best = i; else break; } return best; }
    let best = -1; for (let i = 0; i < vec.length; i++) { const v = vec[i]; if (v === null || typeof v !== typeof key) continue; if (cmpv(v, key) >= 0) best = i; else break; } return best;
  }
  FN.VLOOKUP = function (a) {
    const key = this.sc(a[0]); const T = this.arr(a[1]); const ci = toNum(this.sc(a[2])); const approx = a[3] === undefined ? true : toBool(this.sc(a[3]));
    if (ci < 1 || ci > T.w) throw E(ERR.REF);
    if (key instanceof XLError) throw key;
    const col = T.rows.map(r => r[0]); const i = lookupIdx(this, key, col, approx ? 1 : 0); if (i < 0) throw E(ERR.NA); return T.rows[i][ci - 1];
  }; alias('VLOOKUP', 'RECHERCHEV');
  FN.HLOOKUP = function (a) {
    const key = this.sc(a[0]); const T = this.arr(a[1]); const ri = toNum(this.sc(a[2])); const approx = a[3] === undefined ? true : toBool(this.sc(a[3]));
    if (ri < 1 || ri > T.h) throw E(ERR.REF);
    const i = lookupIdx(this, key, T.rows[0], approx ? 1 : 0); if (i < 0) throw E(ERR.NA); return T.rows[ri - 1][i];
  }; alias('HLOOKUP', 'RECHERCHEH');
  FN.XLOOKUP = function (a) {
    const key = this.sc(a[0]); const L = this.arr(a[1]), R = this.arr(a[2]); const mm = a[4] === undefined || a[4] === null ? 0 : toNum(this.sc(a[4]));
    const vec = L.w === 1 ? L.rows.map(r => r[0]) : L.rows[0]; let i;
    if (mm === 0) i = lookupIdx(this, key, vec, 0); else if (mm === -1) { i = lookupIdx(this, key, vec, 0); if (i < 0) { let best = -1; vec.forEach((v, k) => { if (typeof v === typeof key && v <= key && (best < 0 || v > vec[best])) best = k; }); i = best; } } else if (mm === 1) { i = lookupIdx(this, key, vec, 0); if (i < 0) { let best = -1; vec.forEach((v, k) => { if (typeof v === typeof key && v >= key && (best < 0 || v < vec[best])) best = k; }); i = best; } } else i = lookupIdx(this, key, vec, 0);
    if (i < 0) { if (a[3] !== undefined && a[3] !== null) return this.sc(a[3]); throw E(ERR.NA); }
    if (L.w === 1) return R.w === 1 ? R.rows[i][0] : new Arr([R.rows[i]]);
    return R.h === 1 ? R.rows[0][i] : new Arr(R.rows.map(r => [r[i]]));
  }; alias('XLOOKUP', 'RECHERCHEX');
  FN.MATCH = function (a) {
    const key = this.sc(a[0]); const v = this.flat(a[1]); const mt = a[2] === undefined ? 1 : toNum(this.sc(a[2]));
    const i = lookupIdx(this, key, v, mt === 0 ? 0 : mt > 0 ? 1 : -1); if (i < 0) throw E(ERR.NA); return i + 1;
  }; alias('MATCH', 'EQUIV');
  FN.XMATCH = function (a) { const i = lookupIdx(this, this.sc(a[0]), this.flat(a[1]), 0); if (i < 0) throw E(ERR.NA); return i + 1; }; alias('XMATCH', 'EQUIVX');
  FN.INDEX = function (a) {
    const T = this.arr(a[0]); let r = a[1] === undefined || a[1] === null ? 0 : toNum(this.sc(a[1])), c = a[2] === undefined || a[2] === null ? 0 : toNum(this.sc(a[2]));
    if (T.h === 1 && a[2] === undefined) { c = r; r = 1; }
    if (r < 0 || c < 0 || r > T.h || c > T.w) throw E(ERR.REF);
    if (r === 0 && c === 0) return T;
    if (r === 0) return new Arr(T.rows.map(x => [x[c - 1]]));
    if (c === 0) return new Arr([T.rows[r - 1]]);
    return T.rows[r - 1][c - 1];
  }; alias('INDEX', 'INDEX');
  FN.CHOOSE = function (a) { const i = toNum(this.sc(a[0])); if (i < 1 || i >= a.length) throw E(ERR.VALUE); return a[Math.floor(i)]; }; alias('CHOOSE', 'CHOISIR');
  FN.LOOKUP = function (a) { const key = this.sc(a[0]); const v = this.flat(a[1]); const r = a[2] !== undefined ? this.flat(a[2]) : v; const i = lookupIdx(this, key, v, 1); if (i < 0) throw E(ERR.NA); return r[i]; }; alias('LOOKUP', 'RECHERCHE');
  FN.OFFSET = function (a, ctx) { const R = a[0]; if (!(R instanceof Ref)) throw E(ERR.VALUE); const dr = toNum(this.sc(a[1])), dc = toNum(this.sc(a[2])); const h = a[3] !== undefined && a[3] !== null ? toNum(this.sc(a[3])) : R.r2 - R.r1 + 1, w = a[4] !== undefined && a[4] !== null ? toNum(this.sc(a[4])) : R.c2 - R.c1 + 1; return new Ref(R.sheet, R.r1 + dr, R.c1 + dc, R.r1 + dr + h - 1, R.c1 + dc + w - 1); }; alias('OFFSET', 'DECALER');
  FN.INDIRECT = function (a, ctx) { const t = S(this, a[0]); const m = /^(?:'?([^'!]+)'?!)?(\$?[A-Za-z]+\$?\d+)(?::(\$?[A-Za-z]+\$?\d+))?$/.exec(t); if (!m) { const d = this.names[t.toUpperCase()]; if (d) return this._ev({ t: 'name', v: t }, ctx); throw E(ERR.REF); } return this.resolveRef({ t: 'ref', sheet: m[1], a: m[2], b: m[3] }, ctx); }; alias('INDIRECT', 'INDIRECT');
  FN.TRANSPOSE = function (a) { const T = this.arr(a[0]); const rows = []; for (let j = 0; j < T.w; j++) rows.push(T.rows.map(r => r[j])); return new Arr(rows); }; alias('TRANSPOSE', 'TRANSPOSE');
  FN.UNIQUE = function (a) { const T = this.arr(a[0]); const seen = new Set(), rows = []; for (const r of T.rows) { const k = JSON.stringify(r.map(x => typeof x === 'string' ? x.toLowerCase() : x)); if (!seen.has(k)) { seen.add(k); rows.push(r); } } return new Arr(rows); }; alias('UNIQUE', 'UNIQUE');
  FN.SORT = function (a) { const T = this.arr(a[0]); const ci = a[1] === undefined || a[1] === null ? 1 : toNum(this.sc(a[1])); const ord = a[2] === undefined || a[2] === null ? 1 : toNum(this.sc(a[2])); const rows = T.rows.slice().sort((x, y) => ord * cmpv(x[ci - 1] === null ? '' : x[ci - 1], y[ci - 1] === null ? '' : y[ci - 1])); return new Arr(rows); }; alias('SORT', 'TRIER');
  FN.SORTBY = function (a) { const T = this.arr(a[0]); const by = this.flat(a[1]); const ord = a[2] === undefined ? 1 : toNum(this.sc(a[2])); const idx = T.rows.map((r, i) => i).sort((i, j) => ord * cmpv(by[i], by[j])); return new Arr(idx.map(i => T.rows[i])); }; alias('SORTBY', 'TRIERPAR');
  FN.FILTER = function (a) { const T = this.arr(a[0]); const inc = this.flat(a[1]); const rows = T.rows.filter((r, i) => { const v = inc[i]; if (v instanceof XLError) throw v; return v === true || (typeof v === 'number' && v !== 0); }); if (!rows.length) { if (a[2] !== undefined) return this.sc(a[2]); throw E(ERR.NA); } return new Arr(rows); }; alias('FILTER', 'FILTRE');
  FN.SEQUENCE = function (a) { const h = toNum(this.sc(a[0])), w = a[1] === undefined || a[1] === null ? 1 : toNum(this.sc(a[1])), s = a[2] === undefined || a[2] === null ? 1 : toNum(this.sc(a[2])), st = a[3] === undefined || a[3] === null ? 1 : toNum(this.sc(a[3])); const rows = []; let k = s; for (let i = 0; i < h; i++) { const r = []; for (let j = 0; j < w; j++) { r.push(k); k += st; } rows.push(r); } return new Arr(rows); };
  FN.TAKE = function (a) { const T = this.arr(a[0]); const n = toNum(this.sc(a[1])); return new Arr(n >= 0 ? T.rows.slice(0, n) : T.rows.slice(n)); }; alias('TAKE', 'PRENDRE');

  /* dates */
  FN.TODAY = function () { const d = new Date(); return serial(d.getFullYear(), d.getMonth() + 1, d.getDate()); }; alias('TODAY', 'AUJOURDHUI');
  FN.NOW = function () { const d = new Date(); return serial(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; }; alias('NOW', 'MAINTENANT');
  FN.DATE = function (a) { let y = toNum(this.sc(a[0])), m = toNum(this.sc(a[1])), d = toNum(this.sc(a[2])); return Math.round(Date.UTC(y, m - 1, d) / 86400000) + 25569; };
  FN.YEAR = function (a) { return fromSerial(toNum(this.sc(a[0]))).getUTCFullYear(); }; alias('YEAR', 'ANNEE');
  FN.MONTH = function (a) { return fromSerial(toNum(this.sc(a[0]))).getUTCMonth() + 1; }; alias('MONTH', 'MOIS');
  FN.DAY = function (a) { return fromSerial(toNum(this.sc(a[0]))).getUTCDate(); }; alias('DAY', 'JOUR');
  FN.WEEKDAY = function (a) { const d = fromSerial(toNum(this.sc(a[0]))).getUTCDay(); const t = a[1] === undefined ? 1 : toNum(this.sc(a[1])); return t === 2 ? (d === 0 ? 7 : d) : t === 3 ? (d + 6) % 7 : d + 1; }; alias('WEEKDAY', 'JOURSEM');
  FN.EDATE = function (a) { const d = fromSerial(toNum(this.sc(a[0]))); const m = toNum(this.sc(a[1])); const y = d.getUTCFullYear(), mo = d.getUTCMonth() + m; const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(); return Math.round(Date.UTC(y, mo, Math.min(d.getUTCDate(), last)) / 86400000) + 25569; }; alias('EDATE', 'MOIS.DECALER');
  FN.EOMONTH = function (a) { const d = fromSerial(toNum(this.sc(a[0]))); const m = toNum(this.sc(a[1])); return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m + 1, 0) / 86400000) + 25569; }; alias('EOMONTH', 'FIN.MOIS');
  FN.DAYS = function (a) { return toNum(this.sc(a[0])) - toNum(this.sc(a[1])); }; alias('DAYS', 'JOURS');
  FN.DATEVALUE = function (a) { const t = S(this, a[0]); const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t.trim()); if (!m) throw E(ERR.VALUE); return serial(+m[3], +m[2], +m[1]); }; alias('DATEVALUE', 'DATEVAL');
  FN.DATEDIF = function (a) { const d1 = fromSerial(toNum(this.sc(a[0]))), d2 = fromSerial(toNum(this.sc(a[1]))); const u = S(this, a[2]).toUpperCase(); if (d2 < d1) throw E(ERR.NUM); let m = (d2.getUTCFullYear() - d1.getUTCFullYear()) * 12 + d2.getUTCMonth() - d1.getUTCMonth(); if (d2.getUTCDate() < d1.getUTCDate()) m--; if (u === 'Y') return Math.floor(m / 12); if (u === 'M') return m; if (u === 'D') return Math.round((d2 - d1) / 86400000); throw E(ERR.NUM); };
  FN.NETWORKDAYS = function (a) { let s = toNum(this.sc(a[0])), e = toNum(this.sc(a[1])); const sg = s <= e ? 1 : -1; let k = 0; for (let d = Math.floor(s); sg > 0 ? d <= e : d >= e; d += sg) { const w = fromSerial(d).getUTCDay(); if (w !== 0 && w !== 6) k++; } return k * sg; }; alias('NETWORKDAYS', 'NB.JOURS.OUVRES');

  /* statistiques */
  const sorted = v => v.slice().sort((x, y) => x - y);
  FN.MEDIAN = function (a) { const v = sorted(this.nums(a)); if (!v.length) throw E(ERR.NUM); const m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }; alias('MEDIAN', 'MEDIANE');
  FN.MODE = function (a) { const v = this.nums(a); const c = new Map(); let best = null, bc = 1; for (const x of v) { const k = (c.get(x) || 0) + 1; c.set(x, k); if (k > bc) { bc = k; best = x; } } if (best === null) throw E(ERR.NA); return best; }; alias('MODE', 'MODE'); FN['MODE.SNGL'] = FN.MODE; alias('MODE', 'MODE.SIMPLE');
  const mean = v => v.reduce((x, y) => x + y, 0) / v.length;
  const variance = (v, p) => { const m = mean(v); return v.reduce((s, x) => s + (x - m) * (x - m), 0) / (v.length - (p ? 0 : 1)); };
  FN.VAR = function (a) { const v = this.nums(a); if (v.length < 2) throw E(ERR.DIV0); return variance(v, false); }; FN['VAR.S'] = FN.VAR; alias('VAR', 'VAR.S'); alias('VAR', 'VARIANCE');
  FN['VAR.P'] = function (a) { const v = this.nums(a); if (!v.length) throw E(ERR.DIV0); return variance(v, true); }; alias('VAR.P', 'VAR.P.N', 'VAR.PEARSON');
  FN.STDEV = function (a) { return Math.sqrt(FN.VAR.call(this, a)); }; FN['STDEV.S'] = FN.STDEV; alias('STDEV', 'ECARTYPE', 'ECARTYPE.STANDARD', 'STDEV.S');
  FN['STDEV.P'] = function (a) { return Math.sqrt(FN['VAR.P'].call(this, a)); }; alias('STDEV.P', 'ECARTYPE.PEARSON');
  const lg = (v, k, big) => { if (k < 1 || k > v.length) throw E(ERR.NUM); return big ? sorted(v)[v.length - k] : sorted(v)[k - 1]; };
  FN.LARGE = function (a) { return lg(this.nums([a[0]]), toNum(this.sc(a[1])), true); }; alias('LARGE', 'GRANDE.VALEUR');
  FN.SMALL = function (a) { return lg(this.nums([a[0]]), toNum(this.sc(a[1])), false); }; alias('SMALL', 'PETITE.VALEUR');
  FN.RANK = function (a) { const x = toNum(this.sc(a[0])); const v = this.nums([a[1]]); const asc = a[2] !== undefined && toNum(this.sc(a[2])) !== 0; if (!v.includes(x)) throw E(ERR.NA); return 1 + v.filter(y => asc ? y < x : y > x).length; }; FN['RANK.EQ'] = FN.RANK; alias('RANK', 'RANG', 'RANK.EQ', 'RANG.EGALITE');
  const pct = (v, p) => { const s = sorted(v); const r = p * (s.length - 1); const lo = Math.floor(r), hi = Math.ceil(r); return s[lo] + (s[hi] - s[lo]) * (r - lo); };
  FN.PERCENTILE = function (a) { const p = toNum(this.sc(a[1])); if (p < 0 || p > 1) throw E(ERR.NUM); return pct(this.nums([a[0]]), p); }; FN['PERCENTILE.INC'] = FN.PERCENTILE; alias('PERCENTILE', 'CENTILE', 'CENTILE.INCLURE', 'PERCENTILE.INC');
  FN.QUARTILE = function (a) { const q = toNum(this.sc(a[1])); if (q < 0 || q > 4) throw E(ERR.NUM); return pct(this.nums([a[0]]), q / 4); }; FN['QUARTILE.INC'] = FN.QUARTILE; alias('QUARTILE', 'QUARTILE.INCLURE', 'QUARTILE.INC');
  const pair = (wb, a) => { const y = wb.flat(a[0]), x = wb.flat(a[1]); const X = [], Y = []; for (let i = 0; i < Math.min(x.length, y.length); i++) if (typeof x[i] === 'number' && typeof y[i] === 'number') { X.push(x[i]); Y.push(y[i]); } return [Y, X]; };
  FN.CORREL = function (a) { const [Y, X] = pair(this, a); const mx = mean(X), my = mean(Y); let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < X.length; i++) { sxy += (X[i] - mx) * (Y[i] - my); sxx += (X[i] - mx) ** 2; syy += (Y[i] - my) ** 2; } if (!sxx || !syy) throw E(ERR.DIV0); return sxy / Math.sqrt(sxx * syy); }; alias('CORREL', 'COEFFICIENT.CORRELATION');
  FN.SLOPE = function (a) { const [Y, X] = pair(this, a); const mx = mean(X), my = mean(Y); let sxy = 0, sxx = 0; for (let i = 0; i < X.length; i++) { sxy += (X[i] - mx) * (Y[i] - my); sxx += (X[i] - mx) ** 2; } if (!sxx) throw E(ERR.DIV0); return sxy / sxx; }; alias('SLOPE', 'PENTE');
  FN.INTERCEPT = function (a) { const [Y, X] = pair(this, a); return mean(Y) - FN.SLOPE.call(this, a) * mean(X); }; alias('INTERCEPT', 'ORDONNEE.ORIGINE');
  FN.RSQ = function (a) { return Math.pow(FN.CORREL.call(this, a), 2); }; alias('RSQ', 'COEFFICIENT.DETERMINATION');
  FN.FORECAST = function (a) { const x = toNum(this.sc(a[0])); const r = [a[1], a[2]]; return FN.INTERCEPT.call(this, r) + FN.SLOPE.call(this, r) * x; }; FN['FORECAST.LINEAR'] = FN.FORECAST; alias('FORECAST', 'PREVISION', 'PREVISION.LINEAIRE', 'FORECAST.LINEAR');
  const ncdf = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  FN['NORM.DIST'] = function (a) { const x = toNum(this.sc(a[0])), m = toNum(this.sc(a[1])), s = toNum(this.sc(a[2])); const cum = toBool(this.sc(a[3])); const z = (x - m) / s; return cum ? ncdf(z) : Math.exp(-z * z / 2) / (s * Math.sqrt(2 * Math.PI)); }; alias('NORM.DIST', 'LOI.NORMALE.N', 'NORMDIST');
  FN['NORM.S.DIST'] = function (a) { return ncdf(toNum(this.sc(a[0]))); }; alias('NORM.S.DIST', 'LOI.NORMALE.STANDARD.N');

  /* finance */
  FN.PMT = function (a) { const r = toNum(this.sc(a[0])), n = toNum(this.sc(a[1])), pv = toNum(this.sc(a[2])), fv = a[3] === undefined ? 0 : toNum(this.sc(a[3])), t = a[4] === undefined ? 0 : toNum(this.sc(a[4])); if (r === 0) return -(pv + fv) / n; const f = Math.pow(1 + r, n); return -(r * (pv * f + fv)) / ((1 + r * t) * (f - 1)); }; alias('PMT', 'VPM');
  FN.PV = function (a) { const r = toNum(this.sc(a[0])), n = toNum(this.sc(a[1])), p = toNum(this.sc(a[2])), fv = a[3] === undefined ? 0 : toNum(this.sc(a[3])), t = a[4] === undefined ? 0 : toNum(this.sc(a[4])); if (r === 0) return -(fv + p * n); const f = Math.pow(1 + r, n); return -(fv + p * (1 + r * t) * (f - 1) / r) / f; }; alias('PV', 'VA');
  FN.FV = function (a) { const r = toNum(this.sc(a[0])), n = toNum(this.sc(a[1])), p = toNum(this.sc(a[2])), pv = a[3] === undefined ? 0 : toNum(this.sc(a[3])), t = a[4] === undefined ? 0 : toNum(this.sc(a[4])); if (r === 0) return -(pv + p * n); const f = Math.pow(1 + r, n); return -(pv * f + p * (1 + r * t) * (f - 1) / r); }; alias('FV', 'VC');
  FN.NPER = function (a) { const r = toNum(this.sc(a[0])), p = toNum(this.sc(a[1])), pv = toNum(this.sc(a[2])), fv = a[3] === undefined ? 0 : toNum(this.sc(a[3])); if (r === 0) return -(pv + fv) / p; return Math.log((p - fv * r) / (p + pv * r)) / Math.log(1 + r); }; alias('NPER', 'NPM');
  FN.NPV = function (a) { const r = toNum(this.sc(a[0])); const v = this.nums(a.slice(1)); return v.reduce((s, x, i) => s + x / Math.pow(1 + r, i + 1), 0); }; alias('NPV', 'VAN');
  FN.IRR = function (a) { const v = this.nums([a[0]]); let g = a[1] === undefined ? 0.1 : toNum(this.sc(a[1])); for (let k = 0; k < 100; k++) { let f = 0, d = 0; v.forEach((x, i) => { f += x / Math.pow(1 + g, i); d -= i * x / Math.pow(1 + g, i + 1); }); if (!d) break; const ng = g - f / d; if (Math.abs(ng - g) < 1e-10) return ng; g = ng; } throw E(ERR.NUM); }; alias('IRR', 'TRI');
  FN.RATE = function (a) { const n = toNum(this.sc(a[0])), p = toNum(this.sc(a[1])), pv = toNum(this.sc(a[2])), fv = a[3] === undefined ? 0 : toNum(this.sc(a[3])); let r = 0.1; for (let k = 0; k < 200; k++) { const f = Math.pow(1 + r, n); const y = pv * f + p * (f - 1) / r + fv; const dy = (pv * n * Math.pow(1 + r, n - 1) + p * (n * Math.pow(1 + r, n - 1) * r - (f - 1)) / (r * r)); const nr = r - y / dy; if (Math.abs(nr - r) < 1e-12) return nr; r = nr <= -0.99 ? -0.5 : nr; } throw E(ERR.NUM); }; alias('RATE', 'TAUX');
  FN.SLN = function (a) { return (toNum(this.sc(a[0])) - toNum(this.sc(a[1]))) / toNum(this.sc(a[2])); }; alias('SLN', 'AMORLIN');

  const lowerNames = {}; for (const k of Object.keys(FN)) lowerNames[k] = 1;

  function shiftRefs(f, dr, dc) { return f.split(/("[^"]*")/).map((seg, i) => i % 2 ? seg : seg.replace(/(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z])/g, (m, a1, col, a2, row) => (a1 ? a1 + col : colName(Math.max(1, colNum(col) + dc))) + a2 + (a2 ? row : String(Math.max(1, +row + dr))))).join(''); }
  const api = { shiftRefs, Workbook, Ref, Arr, XLError, ERR, colName, colNum, addr, parseAddr, key, parse, formatValue, textFmt, serial, fromSerial, fmtDate, numText, parseNumberText, toNum, toStr, makeCrit, functions: Object.keys(FN).concat(Object.keys(LAZY)), frNames: FR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.XL = api;
})(typeof window !== 'undefined' ? window : globalThis);
