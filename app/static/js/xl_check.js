/* DataEcon.Ci - vérification des exercices Excel (navigateur et Node) */
(function (root) {
  'use strict';
  const XL = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./xl_engine.js') : root.XL;
  const VBA = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./xl_vba.js') : root.XLVBA;

  /* ---------- CSV ---------- */
  function parseCSV(text, maxRows) {
    const rows = []; let row = [], f = '', q = false; const n = text.length; const sep = (text.slice(0, 500).split(';').length > text.slice(0, 500).split(',').length) ? ';' : ',';
    for (let i = 0; i < n; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(f); f = ''; }
      else if (ch === '\n') { row.push(f); f = ''; rows.push(row); row = []; if (maxRows && rows.length > maxRows) break; }
      else if (ch !== '\r') f += ch;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  /* ---------- construction d'un classeur à partir d'une définition ---------- */
  function buildWorkbook(def, csvLoader) {
    const wb = new XL.Workbook();
    const feuilles = (def && def.feuilles) || [];
    for (const f of feuilles) {
      const s = wb.addSheet(f.nom);
      for (const [a, v] of Object.entries(f.cellules || {})) { const p = XL.parseAddr(a); if (p) wb.set(s, p.r, p.c, v); }
      for (const [a, fm] of Object.entries(f.fmt || {})) { const p = XL.parseAddr(a); if (p) wb.setStyle(s, p.r, p.c, { fmt: fm }); }
      for (const [a, st] of Object.entries(f.style || {})) { const p = XL.parseAddr(a); if (p) wb.setStyle(s, p.r, p.c, { st }); }
      for (const [c, w] of Object.entries(f.largeurs || {})) { s.colw[XL.colNum(c)] = w; }
    }
    if (def && def.donnees) {
      const d = def.donnees; const name = d.feuille || 'Données'; const s = wb.sheet(name) || wb.addSheet(name);
      const text = csvLoader(d.fichier);
      if (text) { const rows = parseCSV(text, (d.lignes || 5000) + 1); wb.bulk(s, rows, d.ligne || 1, d.colonne || 1); }
    }
    if (!wb.sheets.length) wb.addSheet('Feuil1');
    return wb;
  }

  /* ---------- normalisation des formules (FR -> EN) ---------- */
  function normFormula(f) { if (!f) return ''; return String(f).replace(/\$/g, '').replace(/([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9.]*)\(/g, (m, n) => (XL.frNames[n.toUpperCase()] || n.toUpperCase()) + '('); }
  const same = (a, b) => (typeof a === 'string' && typeof b === 'string') ? a.trim().toLowerCase() === b.trim().toLowerCase() : a === b;
  function numEq(a, b, tol) { if (typeof a !== 'number' || typeof b !== 'number') return false; const t = tol === undefined ? 1e-6 : tol; return Math.abs(a - b) <= Math.max(t, Math.abs(b) * 1e-9); }
  function rangeOf(a) { const m = /^\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?$/.exec(String(a).trim()); if (!m) return null; return { r1: +m[2], c1: XL.colNum(m[1]), r2: +(m[4] || m[2]), c2: XL.colNum(m[3] || m[1]) }; }

  /* ---------- vérification ---------- */
  function verify(wb, verif, ctx) {
    ctx = ctx || {}; const msgs = []; let ok = true;
    const fail = m => { ok = false; msgs.push(m); };
    for (const v of verif || []) {
      try {
        const sh = wb.sheet(v.feuille || (wb.sheets[0] && wb.sheets[0].name)); const t = v.type;
        if (!t || t === 'cellule') {
          if (!sh) { fail('La feuille « ' + v.feuille + ' » est introuvable.'); continue; }
          if (v.plage) {
            const R = rangeOf(v.plage); let bad = 0; let k = 0;
            for (let r = R.r1; r <= R.r2; r++) for (let c = R.c1; c <= R.c2; c++) { const exp = v.valeurs[k++]; const got = wb.value(sh, r, c); if (!(typeof exp === 'number' ? numEq(got, exp, v.tol) : same(got === null ? '' : got, exp))) bad++; }
            if (bad) fail('La plage ' + v.plage + ' ne contient pas les valeurs attendues (' + bad + ' cellule(s) à revoir).');
            continue;
          }
          const p = XL.parseAddr(v.cellule); const lab = v.cellule; const got = wb.value(sh, p.r, p.c); const x = wb.cell(sh, p.r, p.c);
          if (v.non_vide && (got === null || got === '')) { fail('La cellule ' + lab + ' est vide.'); continue; }
          if (got instanceof XL.XLError) { fail('La cellule ' + lab + ' affiche une erreur (' + got.code + ').'); continue; }
          if (v.valeur !== undefined) { const good = typeof v.valeur === 'number' ? numEq(got, v.valeur, v.tol) : same(got, v.valeur); if (!good) { fail('La cellule ' + lab + ' ne contient pas le résultat attendu.'); continue; } }
          if (v.texte_contient !== undefined) { if (!(typeof got === 'string' && got.toLowerCase().includes(String(v.texte_contient).toLowerCase()))) { fail('La cellule ' + lab + ' ne contient pas le texte attendu.'); continue; } }
          if (v.formule !== undefined) { if (!x || !x.f) { fail('La cellule ' + lab + ' doit contenir une formule (pas une valeur saisie à la main).'); continue; } if (!new RegExp(v.formule, 'i').test(normFormula(x.f))) { fail('La formule de la cellule ' + lab + ' n\'utilise pas la fonction ou la méthode demandée.'); continue; } }
          if (v.format) { const f = x && x.fmt; const good = f === v.format || (v.format === 'pct' && /^pct/.test(f || '')) || (v.format === 'date' && /^date/.test(f || '')) || (v.format === 'sep' && /^sep/.test(f || '')) || (v.format === 'num' && /^(num|sep)/.test(f || '')); if (!good) { fail('Le format de nombre de la cellule ' + lab + ' n\'est pas celui demandé.'); continue; } }
          if (v.style) { const st = (x && x.st) || {}; for (const [k, val] of Object.entries(v.style)) { if (val === true ? !st[k] : st[k] !== val) { fail('La mise en forme de la cellule ' + lab + ' n\'est pas celle demandée.'); break; } } }
        } else if (t === 'graphique') {
          const l = wb.charts.filter(c => !v.feuille || c.sheet === v.feuille); if (!l.length) fail('Aucun graphique n\'a été inséré' + (v.feuille ? ' dans la feuille « ' + v.feuille + ' »' : '') + '.'); else if (v.genre && !l.some(c => c.type === v.genre)) fail('Le type de graphique inséré n\'est pas celui demandé.');
        } else if (t === 'tcd') {
          const l = wb.pivots || []; if (!l.length) fail('Aucun tableau croisé dynamique n\'a été créé.'); else { const okp = l.some(p => (!v.lignes || p.rows === v.lignes) && (!v.colonnes || p.cols === v.colonnes) && (!v.valeur || p.value === v.valeur) && (!v.agg || p.agg === v.agg)); if (!okp) fail('Le tableau croisé dynamique ne correspond pas aux champs demandés (lignes, colonnes, valeurs, fonction de synthèse).'); }
        } else if (t === 'filtre') {
          if (!sh || !sh.hidden || !sh.hidden.size) fail('Aucun filtre n\'est appliqué.'); else if (v.masquees !== undefined && sh.hidden.size !== v.masquees) fail('Le filtre appliqué ne masque pas les lignes attendues.');
        } else if (t === 'cf') {
          const l = wb.cf.filter(r => !v.feuille || r.sheet === v.feuille); if (!l.length) fail('Aucune règle de mise en forme conditionnelle n\'est définie.'); else if (v.regle && !l.some(r => r.type === v.regle)) fail('Le type de règle de mise en forme conditionnelle n\'est pas celui demandé.');
        } else if (t === 'validation') {
          const l = wb.validations.filter(r => !v.feuille || r.sheet === v.feuille); if (!l.length) fail('Aucune validation de données n\'est définie.');
        } else if (t === 'nom') {
          if (!wb.names[String(v.nom).toUpperCase()]) fail('Le nom « ' + v.nom + ' » n\'est pas défini.');
        } else if (t === 'feuille') {
          if (!wb.sheet(v.nom)) fail('La feuille « ' + v.nom + ' » n\'existe pas.');
        } else if (t === 'tri') {
          const R = rangeOf(v.plage); let good = true, prev = null; for (let r = R.r1; r <= R.r2; r++) { const x = wb.value(sh, r, R.c1); if (prev !== null && x !== null) { const c = typeof x === 'number' && typeof prev === 'number' ? x - prev : String(x).localeCompare(String(prev), 'fr', { sensitivity: 'base' }); if (v.ordre === 'desc' ? c > 0 : c < 0) { good = false; break; } } if (x !== null) prev = x; }
          if (!good) fail('La plage ' + v.plage + ' n\'est pas triée dans l\'ordre demandé.');
        } else if (t === 'vba') {
          const L = ctx.lastVba; if (!L || !L.ok) fail('Exécutez votre macro sans erreur avant de valider.'); else if (v.sortie_contient !== undefined && !L.output.join('\n').toLowerCase().includes(String(v.sortie_contient).toLowerCase())) fail('La macro n\'affiche pas le message attendu.');
          if (v.code_contient) { const code = (ctx.vbaCode || '').toLowerCase(); for (const kw of [].concat(v.code_contient)) if (!new RegExp(kw, 'i').test(code)) { fail('Votre macro n\'utilise pas une instruction attendue (' + kw.replace(/\\/g, '') + ').'); break; } }
        }
      } catch (e) { fail('Vérification impossible : ' + (e && e.message)); }
    }
    return { ok, messages: msgs };
  }

  /* ---------- actions programmatiques (solutions, correcteurs) ---------- */
  function applyAction(wb, a, ctx) {
    const sh = wb.sheet(a.feuille || wb.sheets[0].name);
    switch (a.type) {
      case 'graphique': { const R = rangeOf(a.plage); wb.charts.push({ sheet: sh.name, type: a.genre || 'col', title: a.titre || '', r1: R.r1, c1: R.c1, r2: R.r2, c2: R.c2 }); break; }
      case 'tcd': { wb.pivots.push({ src: a.plage, rows: a.lignes, cols: a.colonnes || null, value: a.valeur, agg: a.agg || 'sum' }); if (!wb.sheet('TCD')) wb.addSheet('TCD'); break; }
      case 'filtre': { const R = rangeOf(a.plage); const col = XL.colNum(a.colonne); sh.hidden = sh.hidden || new Set(); for (let r = R.r1 + 1; r <= R.r2; r++) { const v = wb.value(sh, r, col); const keep = (a.valeurs || []).some(x => same(v, x)); if (!keep) sh.hidden.add(r); } wb.touch(); break; }
      case 'cf': { const R = rangeOf(a.plage); wb.cf.push({ sheet: sh.name, r1: R.r1, c1: R.c1, r2: R.r2, c2: R.c2, type: a.regle, v1: a.v1, v2: a.v2, fill: a.fill || '#ffc7ce', color: null }); wb.touch(); break; }
      case 'validation': { const R = rangeOf(a.plage); wb.validations.push({ sheet: sh.name, r1: R.r1, c1: R.c1, r2: R.r2, c2: R.c2, list: a.liste }); break; }
      case 'nom': wb.define(a.nom, a.ref); break;
      case 'feuille': if (!wb.sheet(a.nom)) wb.addSheet(a.nom); break;
      case 'style': { const R = rangeOf(a.plage); for (let r = R.r1; r <= R.r2; r++) for (let c = R.c1; c <= R.c2; c++) wb.setStyle(sh, r, c, { st: a.style, fmt: a.fmt }); break; }
      case 'format': { const R = rangeOf(a.plage); for (let r = R.r1; r <= R.r2; r++) for (let c = R.c1; c <= R.c2; c++) wb.setStyle(sh, r, c, { fmt: a.fmt }); break; }
      case 'tri': {
        const R = rangeOf(a.plage); const k = XL.colNum(a.colonne) - R.c1; const rows = []; for (let r = R.r1 + (a.entete === false ? 0 : 1); r <= R.r2; r++) { const row = []; for (let c = R.c1; c <= R.c2; c++) row.push({ v: wb.value(sh, r, c), sn: wb.snap(sh, r, c) }); rows.push(row); }
        rows.sort((x, y) => { const p = x[k].v, q = y[k].v; const c = typeof p === 'number' && typeof q === 'number' ? p - q : String(p).localeCompare(String(q), 'fr', { sensitivity: 'base' }); return a.ordre === 'desc' ? -c : c; });
        rows.forEach((row, i) => row.forEach((cell, j) => { const sn = cell.sn ? Object.assign({}, cell.sn) : null; if (sn && sn.f) { delete sn.f; sn.v = cell.v; } wb.restore(sh, R.r1 + (a.entete === false ? 0 : 1) + i, R.c1 + j, sn); })); break;
      }
      case 'supprimer_doublons': { const R = rangeOf(a.plage); const seen = new Set(); const keep = []; for (let r = R.r1 + 1; r <= R.r2; r++) { const k = []; for (let c = R.c1; c <= R.c2; c++) { const v = wb.value(sh, r, c); k.push(typeof v === 'string' ? v.toLowerCase() : v); } const s = JSON.stringify(k); if (!seen.has(s)) { seen.add(s); keep.push(r); } } const snaps = keep.map(r => { const row = []; for (let c = R.c1; c <= R.c2; c++) row.push(wb.snap(sh, r, c)); return row; }); for (let r = R.r1 + 1; r <= R.r2; r++) for (let c = R.c1; c <= R.c2; c++) wb.restore(sh, r, c, null); snaps.forEach((row, i) => row.forEach((sn, j) => { if (sn) wb.restore(sh, R.r1 + 1 + i, R.c1 + j, sn); })); break; }
      case 'vba': { const res = VBA.run(wb, a.code, { entry: a.macro, sheet: sh.name }); if (ctx) { ctx.lastVba = res; ctx.vbaCode = a.code; } break; }
      default: throw new Error('action inconnue : ' + a.type);
    }
  }
  function applySolution(wb, sol, ctx) {
    ctx = ctx || {};
    for (const [fe, cells] of Object.entries((sol && sol.cellules) || {})) { const s = wb.sheet(fe) || wb.addSheet(fe); for (const [a, v] of Object.entries(cells)) { const p = XL.parseAddr(a); wb.set(s, p.r, p.c, v); } }
    for (const a of (sol && sol.actions) || []) applyAction(wb, a, ctx);
    if (sol && sol.vba) { const res = VBA.run(wb, sol.vba, { entry: sol.executer, inputs: sol.entrees }); ctx.lastVba = res; ctx.vbaCode = sol.vba; }
    return ctx;
  }

  const api = { parseCSV, buildWorkbook, verify, applyAction, applySolution, normFormula };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.XLCheck = api;
})(typeof window !== 'undefined' ? window : globalThis);
