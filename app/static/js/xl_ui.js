/* DataEcon.Ci - interface tableur (grille virtualisée, ruban, tableaux croisés, graphiques, VBA) */
(function (root) {
  'use strict';
  const XL = root.XL, VBA = root.XLVBA;
  const ROWH = 20, COLW = 80, HDRW = 40, HDRH = 20;
  const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const FILLS = [['Aucun', null], ['Jaune', '#fff2a8'], ['Vert clair', '#c6efce'], ['Rouge clair', '#ffc7ce'], ['Bleu clair', '#cfe2f3'], ['Or', '#e8d9ae'], ['Gris', '#e5e7eb'], ['Bleu marine', '#0b2a4a']];
  const TXTC = [['Noir', null], ['Rouge', '#c00000'], ['Vert', '#2e7d32'], ['Bleu', '#1f5f99'], ['Blanc', '#ffffff'], ['Or', '#8a6d1d']];
  const FMTS = [['Standard', null], ['Nombre (2 décimales)', 'num2'], ['Séparateur de milliers', 'sep0'], ['Milliers (2 décimales)', 'sep2'], ['Pourcentage', 'pct0'], ['Pourcentage (2 déc.)', 'pct2'], ['Monétaire (F CFA)', 'cfa'], ['Euro', 'eur'], ['Date courte', 'date'], ['Date longue', 'datelong'], ['Scientifique', 'sci']];
  const PAL = ['#0b2a4a', '#1f5f99', '#c2a15a', '#4f8fc6', '#8a6d1d', '#6b7f95', '#2e7d32', '#b23b3b'];
  const SIGS = { 'SOMME': '(nombre1; [nombre2]; ...) : additionne', 'MOYENNE': '(plage) : moyenne arithmétique', 'MIN': '(plage) : plus petite valeur', 'MAX': '(plage) : plus grande valeur', 'NB': '(plage) : compte les nombres', 'NBVAL': '(plage) : compte les cellules non vides', 'SI': '(test; si_vrai; si_faux)', 'SI.CONDITIONS': '(test1; val1; test2; val2; ...)', 'ET': '(test1; test2; ...)', 'OU': '(test1; test2; ...)', 'NON': '(test)', 'SIERREUR': '(valeur; valeur_si_erreur)', 'SOMME.SI': '(plage; critère; [plage_somme])', 'SOMME.SI.ENS': '(plage_somme; plage1; critère1; ...)', 'NB.SI': '(plage; critère)', 'NB.SI.ENS': '(plage1; critère1; ...)', 'MOYENNE.SI': '(plage; critère; [plage_moyenne])', 'MOYENNE.SI.ENS': '(plage_moyenne; plage1; critère1; ...)', 'RECHERCHEV': '(valeur; table; no_col; [faux])', 'RECHERCHEH': '(valeur; table; no_lig; [faux])', 'RECHERCHEX': '(valeur; plage_recherche; plage_résultat; [si_non_trouvé])', 'INDEX': '(plage; no_ligne; [no_colonne])', 'EQUIV': '(valeur; plage; [0])', 'GAUCHE': '(texte; [nb])', 'DROITE': '(texte; [nb])', 'STXT': '(texte; début; nb)', 'NBCAR': '(texte)', 'MAJUSCULE': '(texte)', 'MINUSCULE': '(texte)', 'NOMPROPRE': '(texte)', 'SUPPRESPACE': '(texte)', 'CONCAT': '(texte1; texte2; ...)', 'JOINDRE.TEXTE': '(séparateur; ignorer_vides; texte1; ...)', 'TEXTE': '(valeur; format)', 'SUBSTITUE': '(texte; ancien; nouveau)', 'TROUVE': '(cherché; texte)', 'ARRONDI': '(nombre; décimales)', 'ENT': '(nombre)', 'ABS': '(nombre)', 'MOD': '(nombre; diviseur)', 'PUISSANCE': '(nombre; puissance)', 'RACINE': '(nombre)', 'SOMMEPROD': '(matrice1; matrice2; ...)', 'MEDIANE': '(plage)', 'ECARTYPE.STANDARD': '(plage)', 'ECARTYPE.PEARSON': '(plage)', 'VAR.S': '(plage)', 'GRANDE.VALEUR': '(plage; k)', 'PETITE.VALEUR': '(plage; k)', 'RANG': '(nombre; plage; [ordre])', 'CENTILE': '(plage; k)', 'QUARTILE': '(plage; quart)', 'CORREL': '(plage_y; plage_x)', 'PENTE': '(plage_y; plage_x)', 'ORDONNEE.ORIGINE': '(plage_y; plage_x)', 'PREVISION': '(x; plage_y; plage_x)', 'DATE': '(année; mois; jour)', 'ANNEE': '(date)', 'MOIS': '(date)', 'JOUR': '(date)', 'AUJOURDHUI': '() : date du jour', 'JOURSEM': '(date; [type])', 'MOIS.DECALER': '(date; mois)', 'FIN.MOIS': '(date; mois)', 'DATEDIF': '(début; fin; "Y"|"M"|"D")', 'NB.JOURS.OUVRES': '(début; fin)', 'VPM': '(taux; npm; va)', 'VA': '(taux; npm; vpm)', 'VC': '(taux; npm; vpm)', 'VAN': '(taux; valeur1; ...)', 'TRI': '(valeurs)', 'UNIQUE': '(plage) : valeurs uniques (matrice dynamique)', 'TRIER': '(plage; [col]; [ordre])', 'FILTRE': '(plage; condition)', 'SEQUENCE': '(lignes; [colonnes]; [début]; [pas])', 'TRANSPOSE': '(plage)', 'DECALER': '(réf; lignes; colonnes)', 'INDIRECT': '(texte_réf)', 'CHOISIR': '(no; val1; val2; ...)', 'SOUS.TOTAL': '(fonction; plage) : ignore les lignes filtrées', 'SI.NON.DISP': '(valeur; valeur_si_nd)', 'ESTNUM': '(valeur)', 'ESTVIDE': '(valeur)', 'ESTERREUR': '(valeur)' };
  const FRNAMES = (() => { const m = {}; for (const [fr, en] of Object.entries(XL.frNames)) { (m[en] = m[en] || []).push(fr); } const out = []; for (const en of XL.functions) { const fr = (m[en] || []).find(x => x !== en && !/^(VAR\.P\.N|VAR\.PEARSON|MODE\.SIMPLE|RANG\.EGALITE)$/.test(x)) || en; out.push(fr); } return [...new Set(out)].sort(); })();

  function mount(host, opts) {
    opts = opts || {};
    const wb = opts.wb || new XL.Workbook(); if (!wb.sheets.length) wb.addSheet('Feuil1');
    if (!wb.pivots) wb.pivots = [];
    let cur = wb.sheets[0]; const H = opts.height || 460;
    let sel = { r1: 1, c1: 1, r2: 1, c2: 1 }, act = { r: 1, c: 1 };
    let editing = null, showF = false, clip = null, tab = opts.tab || 'accueil', dragging = null, rowsExtra = 0;
    let undo = [], redo = [];
    let vbaCode = opts.vba || 'Sub MaMacro()\n    \nEnd Sub\n';
    const listeners = [];
    const emit = () => { opts.onChange && opts.onChange(api); };

    host.innerHTML = '';
    const el = document.createElement('div'); el.className = 'xl'; el.style.setProperty('--xlh', H + 'px'); host.appendChild(el);
    el.innerHTML =
      '<div class="xl-tbar"><span class="xl-logo"><svg viewBox="0 0 24 24" width="22" height="22"><rect x="2" y="2" width="20" height="20" rx="3" fill="#107c41"/><path d="M7 7l10 10M17 7L7 17" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg></span>' +
      '<button class="xl-qa" data-a="save" title="Enregistrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#a4308a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/></svg></button><button class="xl-qa" data-a="undo" title="Annuler (Ctrl+Z)"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 8 4 12l5 4M4 12h10a6 6 0 0 1 0 8h-3"/></svg></button><button class="xl-qa" data-a="redo" title="Rétablir (Ctrl+Y)"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15 8l5 4-5 4M20 12H10a6 6 0 0 0 0 8h3"/></svg></button>' +
      '<span class="xl-dt">' + esc(opts.title || 'Classeur1 - Excel') + '</span><div class="xl-search" role="button" tabindex="0"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10" cy="10" r="6"/><path d="M15 15l5 5"/></svg> Rechercher</div><span class="xl-sp"></span><span class="xl-warn" title="Mode d\'entraînement"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M12 3 22 20H2z" fill="#ffb900" stroke="#a37a00" stroke-linejoin="round"/><path d="M12 9v5M12 16.5v.5" stroke="#3b3b3b" stroke-width="1.8" stroke-linecap="round"/></svg></span><span class="xl-avatar" title="Utilisateur">' + esc(opts.initials || 'DE') + '</span></div>' +
      '<div class="xl-tabs"></div><div class="xl-ribbon"></div>' +
      '<div class="xl-fbar"><div class="xl-nb"><input class="xl-name" value="A1" aria-label="Zone Nom" spellcheck="false"><svg class="xl-nbc" viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg></div><span class="xl-dots">&#8942;</span><button class="xl-fcancel" title="Annuler la saisie">&times;</button><button class="xl-fok" title="Valider la saisie">&#10003;</button><span class="xl-fx">fx</span><input class="xl-formula" aria-label="Barre de formule" spellcheck="false" autocomplete="off"><button class="xl-fexp" title="Développer la barre de formule"><svg viewBox="0 0 10 6" width="10" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></button></div>' +
      '<div class="xl-main"><div class="xl-corner"></div><div class="xl-colh"><div class="xl-colh-in"></div></div><div class="xl-rowh"><div class="xl-rowh-in"></div></div>' +
      '<div class="xl-body" tabindex="0"><div class="xl-sizer"></div><div class="xl-cells"></div><div class="xl-over"></div></div></div>' +
      '<div class="xl-charts" hidden></div><div class="xl-vba" hidden></div>' +
      '<div class="xl-bottom"><div class="xl-sheets"></div></div><div class="xl-status"><span class="xl-ready">Prêt</span><span class="xl-stat"></span></div><div class="xl-modal" hidden></div><div class="xl-toast" hidden></div>';
    const $ = s => el.querySelector(s);
    const body = $('.xl-body'), sizer = $('.xl-sizer'), cellsL = $('.xl-cells'), over = $('.xl-over'), colh = $('.xl-colh-in'), rowh = $('.xl-rowh-in'), nameBox = $('.xl-name'), fInput = $('.xl-formula');

    /* ---------- géométrie ---------- */
    const cw = c => (cur.colw && cur.colw[c]) || COLW;
    let colX = [0];
    function geom() { const nC = Math.min(200, Math.max(cur.maxC + 6, 30)); colX = [0]; for (let c = 1; c <= nC; c++) colX.push(colX[c - 1] + cw(c)); return nC; }
    let rowsList = null; // lignes visibles si filtre
    function totalRows() { return Math.max(cur.maxR + 60 + rowsExtra, 200); }
    function buildRows() { if (cur.hidden && cur.hidden.size) { const t = totalRows(); rowsList = []; for (let r = 1; r <= t; r++) if (!cur.hidden.has(r)) rowsList.push(r); } else rowsList = null; }
    const nRows = () => rowsList ? rowsList.length : totalRows();
    const rowAt = i => rowsList ? rowsList[i] : i + 1;
    function idxOf(r) { if (!rowsList) return r - 1; let lo = 0, hi = rowsList.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (rowsList[m] === r) return m; if (rowsList[m] < r) lo = m + 1; else hi = m - 1; } return lo; }
    function colAtX(x) { let lo = 1, hi = colX.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (colX[m] <= x) lo = m + 1; else hi = m; } return Math.max(1, x >= colX[colX.length - 1] ? colX.length - 1 : lo - (colX[lo] > x ? 1 : 0)); }
    function cellAt(e) { const rc = body.getBoundingClientRect(); const x = e.clientX - rc.left + body.scrollLeft, y = e.clientY - rc.top + body.scrollTop; let c = 1; for (let k = 1; k < colX.length; k++) { if (x >= colX[k - 1] && x < colX[k]) { c = k; break; } c = k; } const i = Math.max(0, Math.min(nRows() - 1, Math.floor(y / ROWH))); return { r: rowAt(i), c }; }
    function rect(r, c, r2, c2) { const i1 = idxOf(r), i2 = idxOf(r2 || r); return { x: colX[c - 1], y: i1 * ROWH, w: colX[(c2 || c)] - colX[c - 1], h: (i2 - i1 + 1) * ROWH }; }

    /* ---------- rendu ---------- */
    let paintQ = false; function repaint() { if (paintQ) return; paintQ = true; requestAnimationFrame(() => { paintQ = false; paint(); }); }
    function cfStyle(r, c, v) {
      for (const rule of wb.cf) {
        if (rule.sheet !== cur.name || r < rule.r1 || r > rule.r2 || c < rule.c1 || c > rule.c2) continue;
        let hit = false; const n = typeof v === 'number' ? v : null;
        switch (rule.type) {
          case 'gt': hit = n !== null && n > +rule.v1; break; case 'lt': hit = n !== null && n < +rule.v1; break;
          case 'eq': hit = (n !== null && n === +rule.v1) || String(v).toLowerCase() === String(rule.v1).toLowerCase(); break;
          case 'between': hit = n !== null && n >= +rule.v1 && n <= +rule.v2; break;
          case 'text': hit = typeof v === 'string' && v.toLowerCase().includes(String(rule.v1).toLowerCase()); break;
          case 'dup': { let k = 0; for (let rr = rule.r1; rr <= rule.r2; rr++) for (let cc = rule.c1; cc <= rule.c2; cc++) if (wb.value(cur, rr, cc) === v && v !== null) k++; hit = k > 1; break; }
          case 'top': { const vals = []; for (let rr = rule.r1; rr <= rule.r2; rr++) for (let cc = rule.c1; cc <= rule.c2; cc++) { const x = wb.value(cur, rr, cc); if (typeof x === 'number') vals.push(x); } vals.sort((a, b) => b - a); hit = n !== null && vals.length && n >= vals[Math.min(+rule.v1, vals.length) - 1]; break; }
        }
        if (hit) return { fill: rule.fill, color: rule.color };
      } return null;
    }
    function paint() {
      const nC = geom(); buildRows();
      sizer.style.width = colX[nC] + 'px'; sizer.style.height = nRows() * ROWH + 'px';
      const sl = body.scrollLeft, st = body.scrollTop, vw = body.clientWidth, vh = body.clientHeight;
      const i0 = Math.max(0, Math.floor(st / ROWH) - 1), i1 = Math.min(nRows() - 1, Math.ceil((st + vh) / ROWH) + 1);
      let c0 = 1; while (c0 < nC && colX[c0] < sl) c0++; c0 = Math.max(1, c0 - 1); let c1 = c0; while (c1 < nC && colX[c1 - 1] < sl + vw) c1++;
      wb.ensure();
      const out = [];
      for (let i = i0; i <= i1; i++) {
        const r = rowAt(i); let skipTo = 0;
        for (let c = c0; c <= c1; c++) {
          if (c <= skipTo) continue;
          const mg = mergeAt(r, c); if (mg && !(r === mg.r1 && c === mg.c1)) continue;
          const x = cur.cells.get(r * 16384 + c); const v = wb.value(cur, r, c);
          if (v === null && !(x && (x.st || x.fmt))) { out.push('<div class="xl-c" style="left:' + colX[c - 1] + 'px;top:' + i * ROWH + 'px;width:' + cw(c) + 'px"></div>'); continue; }
          let txt = showF && x && x.f ? x.f : formatV(v, x); const cf = cfStyle(r, c, v);
          const st2 = (x && x.st) || {}; const isNum = typeof v === 'number' && !(showF && x && x.f); const err = v instanceof XL.XLError;
          const al = st2.al || (err ? 'center' : isNum || typeof v === 'boolean' ? 'right' : 'left');
          let wpx = cw(c);
          if (al === 'left' && typeof v === 'string' && txt.length * 7.2 > wpx) { let k = c + 1; while (k <= nC && k < c + 12 && wpx < txt.length * 7.2 && wb.value(cur, r, k) === null && !cur.cells.get(r * 16384 + k)) { wpx += cw(k); k++; } skipTo = k - 1; }
          let s = 'left:' + colX[c - 1] + 'px;top:' + i * ROWH + 'px;width:' + wpx + 'px;text-align:' + al + ';';
          const fill = (cf && cf.fill) || st2.fill; if (fill) s += 'background:' + fill + ';'; const col = (cf && cf.color) || st2.color; if (col) s += 'color:' + col + ';';
          if (st2.b) s += 'font-weight:700;'; if (st2.i) s += 'font-style:italic;'; if (st2.u) s += 'text-decoration:underline;'; if (st2.ff) s += "font-family:'" + st2.ff + "',sans-serif;"; if (st2.size) s += 'font-size:' + (st2.size * 13 / 11).toFixed(1) + 'px;'; if (st2.wrap) s += 'white-space:normal;line-height:1.15;'; if (st2.va === 'top') s += 'line-height:14px;'; else if (st2.va === 'bot') s += 'line-height:26px;'; if (st2.ind) s += 'padding-left:' + (4 + st2.ind * 9) + 'px;'; if (st2.bd) { if (st2.bd.t) s += 'border-top:1px solid #000;'; if (st2.bd.b) s += 'border-bottom:1px solid #000;'; if (st2.bd.l) s += 'border-left:1px solid #000;'; if (st2.bd.r) s += 'border-right:1px solid #000;'; }
          if (mg) { s = s.replace(/width:[\d.]+px;/, 'width:' + (colX[mg.c2] - colX[mg.c1 - 1]) + 'px;height:' + ((mg.r2 - mg.r1 + 1) * ROWH) + 'px;z-index:1;display:flex;align-items:center;justify-content:center;white-space:normal;'); if (!fill) s += 'background:#fff;'; skipTo = mg.c2; }
          out.push('<div class="xl-c' + (err ? ' err' : '') + '" style="' + s + '">' + esc(txt) + '</div>');
        }
      }
      cellsL.innerHTML = out.join('');
      // en-têtes
      const hc = []; for (let c = c0; c <= c1; c++) { const on = c >= sel.c1 && c <= sel.c2; hc.push('<div class="xl-h' + (on ? ' on' : '') + '" data-c="' + c + '" style="left:' + colX[c - 1] + 'px;width:' + cw(c) + 'px">' + XL.colName(c) + '</div>'); }
      colh.innerHTML = hc.join(''); colh.style.transform = 'translateX(' + (-sl) + 'px)';
      const hr = []; for (let i = i0; i <= i1; i++) { const r = rowAt(i); const on = r >= sel.r1 && r <= sel.r2; hr.push('<div class="xl-h' + (on ? ' on' : '') + '" data-r="' + r + '" style="top:' + i * ROWH + 'px">' + r + '</div>'); }
      rowh.innerHTML = hr.join(''); rowh.style.transform = 'translateY(' + (-st) + 'px)';
      paintOver(); statusBar(); paintSheets();
    }
    function formatV(v, x) { return XL.formatValue(v, x ? x.fmt : null); }
    function paintOver() {
      const nC = colX.length - 1; const r2 = Math.min(sel.r2, Math.max(cur.maxR, act.r, sel.r1) + (sel.r2 > 100000 ? 0 : 0)); const c2 = Math.min(sel.c2, nC);
      const R = rect(sel.r1, sel.c1, Math.min(sel.r2, totalRows()), c2);
      let h = '<div class="xl-sel" style="left:' + R.x + 'px;top:' + R.y + 'px;width:' + R.w + 'px;height:' + R.h + 'px"></div>';
      const A = rect(act.r, act.c); h += '<div class="xl-act" style="left:' + A.x + 'px;top:' + A.y + 'px;width:' + A.w + 'px;height:' + A.h + 'px"></div>';
      if (!editing) h += '<div class="xl-fill" style="left:' + (R.x + R.w - 4) + 'px;top:' + (R.y + R.h - 4) + 'px"></div>';
      if (clip && clip.sheet === cur.name) { const C = rect(clip.r1, clip.c1, clip.r2, clip.c2); h += '<div class="xl-marq" style="left:' + C.x + 'px;top:' + C.y + 'px;width:' + C.w + 'px;height:' + C.h + 'px"></div>'; }
      const val = wb.validations.find(v => v.sheet === cur.name && act.r >= v.r1 && act.r <= v.r2 && act.c >= v.c1 && act.c <= v.c2);
      if (val && !editing) h += '<div class="xl-dd" style="left:' + (A.x + A.w - 18) + 'px;top:' + (A.y + 2) + 'px" data-dd="1">&#9662;</div>';
      const hadFocus = document.activeElement === editEl; const selStart = editEl.selectionStart, selEnd = editEl.selectionEnd;
      over.innerHTML = h; over.style.pointerEvents = 'none';
      if (editing) { over.appendChild(editEl); over.appendChild(sug); if (hadFocus) { editEl.focus(); try { editEl.setSelectionRange(selStart, selEnd); } catch (e) { } } } const dd = over.querySelector('.xl-dd'); if (dd) dd.style.pointerEvents = 'auto';
      if (dd) dd.onmousedown = ev => { ev.preventDefault(); ev.stopPropagation(); openList(val, A); };
    }
    function openList(val, A) {
      const items = val.list; let m = over.querySelector('.xl-menu'); if (m) m.remove();
      m = document.createElement('div'); m.className = 'xl-menu'; m.style.left = A.x + 'px'; m.style.top = (A.y + A.h) + 'px'; m.style.pointerEvents = 'auto';
      m.innerHTML = items.map(i => '<div data-v="' + esc(i) + '">' + esc(i) + '</div>').join(''); over.appendChild(m);
      m.onmousedown = ev => { const v = ev.target.getAttribute('data-v'); if (v !== null) { ev.preventDefault(); ev.stopPropagation(); commit(act.r, act.c, v, true); m.remove(); } };
    }
    function statusBar() {
      const vals = []; const rr2 = Math.min(sel.r2, cur.maxR || 1), cc2 = Math.min(sel.c2, cur.maxC || 1);
      for (let r = sel.r1; r <= rr2 && vals.length < 200000; r++) for (let c = sel.c1; c <= cc2; c++) { const v = wb.value(cur, r, c); if (typeof v === 'number') vals.push(v); }
      const multi = sel.r1 !== sel.r2 || sel.c1 !== sel.c2; let t = '';
      if (multi && vals.length) { const s = vals.reduce((a, b) => a + b, 0); t = 'Moyenne : ' + XL.formatValue(+(s / vals.length).toPrecision(10)) + '   Nb : ' + vals.length + '   Somme : ' + XL.formatValue(+s.toPrecision(12)); }
      $('.xl-stat').textContent = t;
    }
    function paintSheets() {
      const sh = $('.xl-sheets'); sh.innerHTML = '<span class="xl-snav"><i></i><i class="r"></i></span>' + wb.sheets.map(s => '<button class="xl-st' + (s === cur ? ' on' : '') + '" data-n="' + esc(s.name) + '">' + esc(s.name) + '</button>').join('') + (opts.locked ? '' : '<button class="xl-add" title="Nouvelle feuille"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg></button>');
    }

    /* ---------- barre de formule ---------- */
    function syncBars() { nameBox.value = sel.r1 === sel.r2 && sel.c1 === sel.c2 ? XL.addr(act.r, act.c) : XL.addr(sel.r1, sel.c1) + ':' + XL.addr(Math.min(sel.r2, cur.maxR || sel.r1), sel.c2); if (!editing) fInput.value = wb.raw(cur, act.r, act.c); if (typeof ribbonState === 'function' && el.querySelector('.xl-ribbon')) { try { ribbonState(); } catch (e) { } } }
    function setSel(r1, c1, r2, c2, keepAct) { sel = { r1: Math.min(r1, r2), c1: Math.min(c1, c2), r2: Math.max(r1, r2), c2: Math.max(c1, c2) }; if (!keepAct) act = { r: r1, c: c1 }; syncBars(); scrollTo(act.r, act.c); repaint(); }
    function scrollTo(r, c) {
      const R = rect(r, c); const vw = body.clientWidth, vh = body.clientHeight;
      if (R.x < body.scrollLeft) body.scrollLeft = R.x; else if (R.x + R.w > body.scrollLeft + vw) body.scrollLeft = R.x + R.w - vw + 4;
      if (R.y < body.scrollTop) body.scrollTop = R.y; else if (R.y + R.h > body.scrollTop + vh) body.scrollTop = R.y + R.h - vh + 4;
    }

    /* ---------- annulation ---------- */
    function record(cells, fn, label) {
      const before = cells.map(([sh, r, c]) => [sh, r, c, wb.snap(sh, r, c)]);
      fn();
      const after = cells.map(([sh, r, c]) => [sh, r, c, wb.snap(sh, r, c)]);
      undo.push({ before, after, label }); if (undo.length > 80) undo.shift(); redo = []; emit();
    }
    function apply(list) { for (const [sh, r, c, sn] of list) wb.restore(sh, r, c, sn); repaint(); syncBars(); emit(); }
    function doUndo() { const u = undo.pop(); if (!u) return; apply(u.before); redo.push(u); }
    function doRedo() { const u = redo.pop(); if (!u) return; apply(u.after); undo.push(u); }
    const regionCells = (sh, r1, c1, r2, c2) => { const o = []; for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) o.push([sh, r, c]); return o; };
    const selBounds = () => ({ r1: sel.r1, c1: sel.c1, r2: Math.min(sel.r2, Math.max(cur.maxR, sel.r1)), c2: Math.min(sel.c2, Math.max(cur.maxC, sel.c1)) });

    /* ---------- édition ---------- */
    const editEl = document.createElement('input'); editEl.className = 'xl-edit'; editEl.spellcheck = false; editEl.autocomplete = 'off';
    const sug = document.createElement('div'); sug.className = 'xl-sug'; sug.hidden = true;
    function startEdit(initial, keepText) {
      if (opts.locked) return; commitIfEditing();
      const R = rect(act.r, act.c); const raw = keepText ? wb.raw(cur, act.r, act.c) : '';
      editing = { r: act.r, c: act.c, sheet: cur };
      editEl.style.left = R.x + 'px'; editEl.style.top = R.y + 'px'; editEl.style.minWidth = Math.max(R.w, 90) + 'px'; editEl.style.height = R.h + 'px';
      editEl.value = initial !== undefined && initial !== null ? initial : raw; over.appendChild(editEl); over.appendChild(sug); editEl.style.pointerEvents = 'auto';
      fInput.value = editEl.value; editEl.focus(); if (initial === undefined || initial === null) editEl.setSelectionRange(editEl.value.length, editEl.value.length); suggest();
    }
    function endEdit() { editing = null; sug.hidden = true; if (editEl.parentNode) editEl.parentNode.removeChild(editEl); if (sug.parentNode) sug.parentNode.removeChild(sug); }
    function commitIfEditing() { if (!editing) return false; const e = editing; const v = editEl.value; endEdit(); commit(e.r, e.c, v, false, e.sheet); return true; }
    function validate(r, c, v) {
      const val = wb.validations.find(x => x.sheet === cur.name && r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2); if (!val) return true;
      if (v === '' || v === null) return true; const ok = val.list.some(i => String(i).toLowerCase() === String(v).toLowerCase());
      if (!ok) toast('La valeur saisie ne figure pas dans la liste autorisée : ' + val.list.join(' ; ')); return ok;
    }
    function commit(r, c, v, fromList, sh) {
      sh = sh || cur; if (!validate(r, c, v)) { repaint(); return; }
      record([[sh, r, c]], () => wb.set(sh, r, c, v)); syncBars(); repaint();
    }
    function suggest() {
      const t = editEl.value; if (t[0] !== '=') { sug.hidden = true; return; }
      const m = /([A-Za-zÀ-ÿ.]+)$/.exec(t.slice(0, editEl.selectionStart || t.length)); if (!m || m[1].length < 1) { sug.hidden = true; return; }
      const q = m[1].toUpperCase(); const list = FRNAMES.filter(n => n.startsWith(q)).slice(0, 7); if (!list.length) { sug.hidden = true; return; }
      sug.innerHTML = list.map(n => '<div data-n="' + n + '"><b>' + n.slice(0, q.length) + '</b>' + n.slice(q.length) + (SIGS[n] ? '<small> ' + esc(SIGS[n].split(' : ')[0]) + '</small>' : '') + '</div>').join('');
      sug.style.left = editEl.style.left; sug.style.top = (parseInt(editEl.style.top) + ROWH) + 'px'; sug.hidden = false; sug.style.pointerEvents = 'auto'; sug._q = q;
    }
    function acceptSug(n) { const pos = editEl.selectionStart; const t = editEl.value; const m = /([A-Za-zÀ-ÿ.]+)$/.exec(t.slice(0, pos)); const st = pos - m[1].length; editEl.value = t.slice(0, st) + n + '(' + t.slice(pos); const p = st + n.length + 1; editEl.setSelectionRange(p, p); fInput.value = editEl.value; suggest(); editEl.focus(); }
    sug.onmousedown = e => { const d = e.target.closest('[data-n]'); if (d) { e.preventDefault(); acceptSug(d.getAttribute('data-n')); } };
    editEl.addEventListener('input', () => { fInput.value = editEl.value; suggest(); });
    editEl.addEventListener('keydown', e => {
      if (e.key === 'Tab' && !sug.hidden) { e.preventDefault(); const f = sug.querySelector('[data-n]'); if (f) { acceptSug(f.getAttribute('data-n')); return; } }
      if (e.key === 'Enter') { e.preventDefault(); const e0 = editing; commitIfEditing(); move(e.shiftKey ? -1 : 1, 0); body.focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); commitIfEditing(); move(0, e.shiftKey ? -1 : 1); body.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); endEdit(); syncBars(); body.focus(); repaint(); }
      else if (e.key === 'F4') { e.preventDefault(); toggleAbs(); }
      else if (['ArrowUp', 'ArrowDown'].includes(e.key) && /^=.*[-+*\/(;,=&<>^]$/.test(editEl.value)) { e.preventDefault(); pointMove(e.key === 'ArrowUp' ? -1 : 1, 0); }
      else if (['ArrowLeft', 'ArrowRight'].includes(e.key) && /^=.*[-+*\/(;,=&<>^]$/.test(editEl.value)) { e.preventDefault(); pointMove(0, e.key === 'ArrowLeft' ? -1 : 1); }
    });
    let pointCell = null; function pointMove(dr, dc) { pointCell = pointCell || { r: editing.r, c: editing.c }; pointCell.r = Math.max(1, pointCell.r + dr); pointCell.c = Math.max(1, pointCell.c + dc); insertRef(XL.addr(pointCell.r, pointCell.c), true); }
    function toggleAbs() { const t = editEl.value; const pos = editEl.selectionStart; const m = /(\$?[A-Z]{1,3}\$?\d+)(?![\d(])[^A-Z\d]*$/.exec(t.slice(0, pos)); if (!m) return; const ref = m[1]; const mm = /^(\$?)([A-Z]{1,3})(\$?)(\d+)$/.exec(ref); let n; if (!mm[1] && !mm[3]) n = '$' + mm[2] + '$' + mm[4]; else if (mm[1] && mm[3]) n = mm[2] + '$' + mm[4]; else if (!mm[1] && mm[3]) n = '$' + mm[2] + mm[4]; else n = mm[2] + mm[4]; const i = t.lastIndexOf(ref, pos); editEl.value = t.slice(0, i) + n + t.slice(i + ref.length); fInput.value = editEl.value; }
    function canPoint() { return editing && /^=/.test(editEl.value) && /[-+*\/(;,=&<>^:]$/.test(editEl.value.slice(0, editEl.selectionStart || editEl.value.length)); }
    function insertRef(a, replacePrev) { const pos = editEl.selectionStart; const t = editEl.value; let pre = t.slice(0, pos); if (replacePrev) pre = pre.replace(/\$?[A-Z]{1,3}\$?\d+(:\$?[A-Z]{1,3}\$?\d+)?$/, ''); editEl.value = pre + a + t.slice(pos); const p = pre.length + a.length; editEl.setSelectionRange(p, p); fInput.value = editEl.value; editEl.focus(); }
    fInput.addEventListener('focus', () => { if (!editing && !opts.locked) { startEdit(null, true); editEl.blur(); fInput.focus(); fInput.setSelectionRange(fInput.value.length, fInput.value.length); } });
    fInput.addEventListener('input', () => { if (editing) { editEl.value = fInput.value; suggest(); } });
    fInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (editing) { editEl.value = fInput.value; commitIfEditing(); } move(1, 0); body.focus(); } else if (e.key === 'Escape') { endEdit(); syncBars(); body.focus(); repaint(); } });
    nameBox.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return; e.preventDefault(); const t = nameBox.value.trim(); const a = XL.parseAddr(t.split(':')[0]);
      const m = /^(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?$/.exec(t);
      if (m) { const p = XL.parseAddr(m[1].replace(/\$/g, '')), q = m[2] ? XL.parseAddr(m[2].replace(/\$/g, '')) : p; setSel(p.r, p.c, q.r, q.c); body.focus(); }
      else if (/^[A-Za-zÀ-ÿ_][\w.À-ÿ]*$/.test(t)) { if (wb.names[t.toUpperCase()]) { const mm = /\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(wb.names[t.toUpperCase()]); if (mm) setSel(+mm[2], XL.colNum(mm[1]), +(mm[4] || mm[2]), XL.colNum(mm[3] || mm[1])); } else { const b = selBounds(); wb.define(t, cur.name + '!' + XL.addr(b.r1, b.c1).replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2') + (b.r1 === b.r2 && b.c1 === b.c2 ? '' : ':' + XL.addr(b.r2, b.c2).replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2'))); toast('Nom « ' + t + ' » défini.'); emit(); } body.focus(); }
    });

    /* ---------- déplacements ---------- */
    function move(dr, dc, extend, jump) {
      let r = extend ? (sel.r1 === act.r ? sel.r2 : sel.r1) : act.r, c = extend ? (sel.c1 === act.c ? sel.c2 : sel.c1) : act.c;
      if (jump) {
        const has = (rr, cc) => { const v = wb.value(cur, rr, cc); return v !== null && v !== ''; };
        let nr = r + dr, nc = c + dc;
        const lim = (rr, cc) => rr >= 1 && cc >= 1 && rr <= Math.max(cur.maxR, 1) + 0 && cc <= Math.max(cur.maxC, 1);
        if (has(r, c) && lim(nr, nc) && has(nr, nc)) { while (lim(nr + dr, nc + dc) && has(nr + dr, nc + dc)) { nr += dr; nc += dc; } }
        else { while (lim(nr, nc) && !has(nr, nc)) { nr += dr; nc += dc; } if (!lim(nr, nc)) { nr = dr > 0 ? Math.max(cur.maxR, 1) : dr < 0 ? 1 : r; nc = dc > 0 ? Math.max(cur.maxC, 1) : dc < 0 ? 1 : c; } }
        r = nr; c = nc;
      } else { r += dr; c += dc; }
      r = Math.max(1, r); c = Math.max(1, Math.min(c, 16384)); if (r > totalRows() - 5) rowsExtra += 50;
      if (extend) { sel = { r1: Math.min(act.r, r), c1: Math.min(act.c, c), r2: Math.max(act.r, r), c2: Math.max(act.c, c) }; syncBars(); scrollTo(r, c); repaint(); }
      else setSel(r, c, r, c);
    }

    /* ---------- souris ---------- */
    body.addEventListener('mousedown', e => {
      if (e.target.closest('.xl-dd,.xl-menu')) return;
      const fillH = e.target.classList && e.target.classList.contains('xl-fill');
      body.focus();
      const p = cellAt(e);
      if (editing) { if (canPoint()) { e.preventDefault(); let a = XL.addr(p.r, p.c); if (e.shiftKey && pointCell) a = XL.addr(pointCell.r, pointCell.c) + ':' + a; else pointCell = { r: p.r, c: p.c }; insertRef(a, false); dragging = { point: true, from: p }; return; } commitIfEditing(); }
      pointCell = null;
      if (e.target.closest('.xl-over') && e.target.classList.contains('xl-fill')) { }
      const rc = body.getBoundingClientRect(); const x = e.clientX - rc.left + body.scrollLeft, y = e.clientY - rc.top + body.scrollTop;
      const R = rect(sel.r1, sel.c1, Math.min(sel.r2, totalRows()), Math.min(sel.c2, colX.length - 1));
      if (Math.abs(x - (R.x + R.w)) < 7 && Math.abs(y - (R.y + R.h)) < 7) { dragging = { fill: true, src: Object.assign({}, sel) }; e.preventDefault(); return; }
      if (e.shiftKey) { sel = { r1: Math.min(act.r, p.r), c1: Math.min(act.c, p.c), r2: Math.max(act.r, p.r), c2: Math.max(act.c, p.c) }; syncBars(); repaint(); }
      else { setSel(p.r, p.c, p.r, p.c); dragging = { sel: true }; }
    });
    window.addEventListener('mousemove', ev => {
      if (!dragging) return; const p = cellAt(ev);
      if (dragging.sel) { sel = { r1: Math.min(act.r, p.r), c1: Math.min(act.c, p.c), r2: Math.max(act.r, p.r), c2: Math.max(act.c, p.c) }; syncBars(); repaint(); }
      else if (dragging.fill) { const s = dragging.src; const dv = p.r > s.r2 ? p.r - s.r2 : (p.r < s.r1 ? s.r1 - p.r : 0), dh = p.c > s.c2 ? p.c - s.c2 : (p.c < s.c1 ? s.c1 - p.c : 0); if (dv >= dh) { dragging.dir = 'v'; sel = p.r >= s.r1 ? { r1: s.r1, c1: s.c1, r2: Math.max(p.r, s.r2), c2: s.c2 } : { r1: p.r, c1: s.c1, r2: s.r2, c2: s.c2 }; } else { dragging.dir = 'h'; sel = p.c >= s.c1 ? { r1: s.r1, c1: s.c1, r2: s.r2, c2: Math.max(p.c, s.c2) } : { r1: s.r1, c1: p.c, r2: s.r2, c2: s.c2 }; } repaint(); }
      else if (dragging.point && editing) { let a = XL.addr(dragging.from.r, dragging.from.c); if (p.r !== dragging.from.r || p.c !== dragging.from.c) a += ':' + XL.addr(p.r, p.c); insertRef(a, true); }
    });
    window.addEventListener('mouseup', () => { if (dragging && dragging.fill) { const s = dragging.src; const t = Object.assign({}, sel); sel = s; autofill(s, t, dragging.dir); } dragging = null; });
    body.addEventListener('dblclick', e => { const p = cellAt(e); act = { r: p.r, c: p.c }; const rc = body.getBoundingClientRect(); const x = e.clientX - rc.left + body.scrollLeft, y = e.clientY - rc.top + body.scrollTop; const R = rect(sel.r1, sel.c1, Math.min(sel.r2, totalRows()), Math.min(sel.c2, colX.length - 1)); if (Math.abs(x - (R.x + R.w)) < 7 && Math.abs(y - (R.y + R.h)) < 7) { autofillDown(); return; } startEdit(null, true); });
    body.addEventListener('scroll', () => { if (body.scrollTop + body.clientHeight > sizer.clientHeight - 60) rowsExtra += 50; repaint(); });
    $('.xl-colh').addEventListener('mousedown', e => { const h = e.target.closest('[data-c]'); if (!h) return; const c = +h.getAttribute('data-c'); const rc = h.getBoundingClientRect(); if (e.clientX > rc.right - 5) { const start = e.clientX, w0 = cw(c); const mv = ev => { cur.colw = cur.colw || {}; cur.colw[c] = Math.max(30, w0 + ev.clientX - start); repaint(); }; const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); emit(); }; window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up); return; } commitIfEditing(); sel = { r1: 1, c1: e.shiftKey ? act.c : c, r2: 1048576, c2: c }; if (!e.shiftKey) act = { r: 1, c }; syncBars(); repaint(); });
    $('.xl-colh').addEventListener('dblclick', e => { const h = e.target.closest('[data-c]'); if (!h) return; const c = +h.getAttribute('data-c'); let m = 6; for (let r = 1; r <= Math.min(cur.maxR, 2000); r++) { const t = wb.display(cur, r, c); if (t.length > m) m = t.length; } cur.colw = cur.colw || {}; cur.colw[c] = Math.min(400, m * 8 + 16); repaint(); });
    $('.xl-rowh').addEventListener('mousedown', e => { const h = e.target.closest('[data-r]'); if (!h) return; const r = +h.getAttribute('data-r'); commitIfEditing(); sel = { r1: r, c1: 1, r2: r, c2: 16384 }; act = { r, c: 1 }; syncBars(); repaint(); });
    $('.xl-corner').addEventListener('mousedown', () => { sel = { r1: 1, c1: 1, r2: 1048576, c2: 16384 }; act = { r: 1, c: 1 }; syncBars(); repaint(); });
    $('.xl-sheets').addEventListener('click', e => {
      const b = e.target.closest('.xl-st'); if (b) { commitIfEditing(); cur = wb.sheet(b.getAttribute('data-n')); sel = { r1: 1, c1: 1, r2: 1, c2: 1 }; act = { r: 1, c: 1 }; body.scrollTop = 0; body.scrollLeft = 0; rowsExtra = 0; syncBars(); renderCharts(); repaint(); return; }
      if (e.target.closest('.xl-add')) { const s = wb.addSheet(); cur = s; sel = { r1: 1, c1: 1, r2: 1, c2: 1 }; act = { r: 1, c: 1 }; syncBars(); renderCharts(); repaint(); emit(); }
    });
    $('.xl-sheets').addEventListener('dblclick', e => { const b = e.target.closest('.xl-st'); if (!b || opts.locked) return; const n = prompt('Nouveau nom de la feuille :', b.getAttribute('data-n')); if (n && !wb.sheet(n)) { const s = wb.sheet(b.getAttribute('data-n')); const old = s.name; s.name = n.trim(); wb.charts.forEach(c => { if (c.sheet === old) c.sheet = s.name; }); wb.cf.forEach(c => { if (c.sheet === old) c.sheet = s.name; }); wb.touch(); paintSheets(); repaint(); emit(); } });
    $('.xl-sheets').addEventListener('contextmenu', e => { const b = e.target.closest('.xl-st'); if (!b || opts.locked) return; e.preventDefault(); if (wb.sheets.length > 1 && confirm('Supprimer la feuille « ' + b.getAttribute('data-n') + ' » ?')) { wb.removeSheet(b.getAttribute('data-n')); cur = wb.sheets[0]; syncBars(); repaint(); emit(); } });

    /* ---------- clavier ---------- */
    body.addEventListener('keydown', e => {
      if (editing) return; const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key;
      if (ctrl && k.toLowerCase() === 'c') { e.preventDefault(); doCopy(false); return; }
      if (ctrl && k.toLowerCase() === 'x') { e.preventDefault(); doCopy(true); return; }
      if (ctrl && k.toLowerCase() === 'v') { return; } // géré par l'évènement paste
      if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); doUndo(); return; }
      if (ctrl && k.toLowerCase() === 'y') { e.preventDefault(); doRedo(); return; }
      if (ctrl && k.toLowerCase() === 'b') { e.preventDefault(); toggleStyle('b'); return; }
      if (ctrl && k.toLowerCase() === 'u') { e.preventDefault(); toggleStyle('u'); return; }
      if (ctrl && k.toLowerCase() === 'i') { e.preventDefault(); toggleStyle('i'); return; }
      if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); sel = { r1: 1, c1: 1, r2: Math.max(cur.maxR, 1), c2: Math.max(cur.maxC, 1) }; syncBars(); repaint(); return; }
      if (ctrl && k.toLowerCase() === 'd') { e.preventDefault(); fillTo('v'); return; }
      if (ctrl && k.toLowerCase() === 'r') { e.preventDefault(); fillTo('h'); return; }
      if (e.altKey && k === '=') { e.preventDefault(); autosum(); return; }
      if (k === 'ArrowDown') { e.preventDefault(); move(1, 0, e.shiftKey, ctrl); } else if (k === 'ArrowUp') { e.preventDefault(); move(-1, 0, e.shiftKey, ctrl); } else if (k === 'ArrowLeft') { e.preventDefault(); move(0, -1, e.shiftKey, ctrl); } else if (k === 'ArrowRight') { e.preventDefault(); move(0, 1, e.shiftKey, ctrl); }
      else if (k === 'Enter') { e.preventDefault(); move(e.shiftKey ? -1 : 1, 0); } else if (k === 'Tab') { e.preventDefault(); move(0, e.shiftKey ? -1 : 1); }
      else if (k === 'PageDown') { e.preventDefault(); move(20, 0); } else if (k === 'PageUp') { e.preventDefault(); move(-20, 0); }
      else if (k === 'Home') { e.preventDefault(); setSel(ctrl ? 1 : act.r, 1, ctrl ? 1 : act.r, 1); }
      else if (k === 'End' && ctrl) { e.preventDefault(); setSel(Math.max(cur.maxR, 1), Math.max(cur.maxC, 1), Math.max(cur.maxR, 1), Math.max(cur.maxC, 1)); }
      else if (k === 'F2') { e.preventDefault(); startEdit(null, true); }
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearSel(); }
      else if (k.length === 1 && !ctrl && !e.altKey) { e.preventDefault(); startEdit(k); }
    });
    el.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !editing && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !e.target.closest('.CodeMirror')) { e.preventDefault(); e.key.toLowerCase() === 'z' ? doUndo() : doRedo(); } });
    body.addEventListener('paste', e => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text'); doPaste(t); });

    /* ---------- actions cellules ---------- */
    function clearSel() { if (opts.locked) return; const b = selBounds(); record(regionCells(cur, b.r1, b.c1, b.r2, b.c2), () => { for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) wb.set(cur, r, c, ''); }); repaint(); syncBars(); }
    function doCopy(cut) { const b = selBounds(); clip = { sheet: cur.name, r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2, cut, cells: [] }; for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) clip.cells.push(wb.snap(cur, r, c)); const rows = []; for (let r = b.r1; r <= b.r2; r++) { const row = []; for (let c = b.c1; c <= b.c2; c++) row.push(wb.display(cur, r, c)); rows.push(row.join('\t')); } clip.text = rows.join('\n'); try { navigator.clipboard && navigator.clipboard.writeText(clip.text); } catch (e) { } repaint(); }
    function doPaste(text) {
      if (opts.locked) return;
      const dr = act.r, dc = act.c;
      if (clip && (text === clip.text || !text)) {
        const h = clip.r2 - clip.r1 + 1, w = clip.c2 - clip.c1 + 1; const targets = regionCells(cur, dr, dc, dr + h - 1, dc + w - 1).concat(clip.cut ? regionCells(wb.sheet(clip.sheet), clip.r1, clip.c1, clip.r2, clip.c2) : []);
        record(targets, () => { let k = 0; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { const sn = clip.cells[k++]; if (sn && sn.f) sn.f = XL.shiftRefs(sn.f, dr - clip.r1, dc - clip.c1); wb.restore(cur, dr + i, dc + j, sn ? Object.assign({}, sn) : null); } if (clip.cut) { const s = wb.sheet(clip.sheet); for (let r = clip.r1; r <= clip.r2; r++) for (let c = clip.c1; c <= clip.c2; c++) if (!(r >= dr && r < dr + h && c >= dc && c < dc + w && s === cur)) wb.restore(s, r, c, null); } });
        if (clip.cut) clip = null; sel = { r1: dr, c1: dc, r2: dr + h - 1, c2: dc + w - 1 };
      } else if (text) {
        const rows = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map(l => l.split('\t')); const h = rows.length, w = Math.max(...rows.map(r => r.length));
        record(regionCells(cur, dr, dc, dr + h - 1, dc + w - 1), () => rows.forEach((row, i) => row.forEach((v, j) => wb.set(cur, dr + i, dc + j, v)))); sel = { r1: dr, c1: dc, r2: dr + h - 1, c2: dc + w - 1 };
      }
      syncBars(); repaint();
    }
    function toggleStyle(k) { const b = selBounds(); const on = !((wb.cell(cur, act.r, act.c) || {}).st || {})[k]; styleSel({ [k]: on }); }
    function styleSel(patch) { if (opts.locked) return; const b = selBounds(); record(regionCells(cur, b.r1, b.c1, b.r2, b.c2), () => { for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) wb.setStyle(cur, r, c, { st: patch }); }); repaint(); }
    function fmtSel(f) { const b = selBounds(); record(regionCells(cur, b.r1, b.c1, b.r2, b.c2), () => { for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) wb.setStyle(cur, r, c, { fmt: f }); }); repaint(); }
    function decimals(d) { const x = wb.cell(cur, act.r, act.c) || {}; const order = [null, 'num0', 'num2']; const map = { null: 0, undefined: 0, num0: 0, num2: 2, sep0: 0, sep2: 2, pct0: 0, pct2: 2 }; const cur0 = map[x.fmt]; const n = Math.max(0, (cur0 === undefined ? 0 : cur0) + d); const pct = /^pct/.test(x.fmt || ''), sep = /^sep/.test(x.fmt || ''); fmtSel(pct ? (n >= 1 ? 'pct2' : 'pct0') : sep ? (n >= 1 ? 'sep2' : 'sep0') : (n >= 1 ? 'num2' : 'num0')); }
    function autosum(fn) { fn = fn || 'SOMME';
      const b = selBounds(); let r = act.r, c = act.c; let r1 = r - 1; while (r1 >= 1 && typeof wb.value(cur, r1, c) === 'number') r1--; r1++;
      if (r1 < r) { commit(r, c, '=' + fn + '(' + XL.addr(r1, c) + ':' + XL.addr(r - 1, c) + ')'); return; }
      let c1 = c - 1; while (c1 >= 1 && typeof wb.value(cur, r, c1) === 'number') c1--; c1++; if (c1 < c) commit(r, c, '=' + fn + '(' + XL.addr(r, c1) + ':' + XL.addr(r, c - 1) + ')'); else commit(r, c, '=' + fn + '()');
    }
    /* recopie incrémentée */
    function nextSeries(vals, k) { // vals: nombres sources; k: indice (>=0) de la cellule générée
      if (vals.length === 1) return vals[0]; const step = vals[1] - vals[0]; return vals[vals.length - 1] + step * (k + 1);
    }
    const LISTS = [['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'], ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'], ['T1', 'T2', 'T3', 'T4']];
    function autofill(s, t, dir) {
      if (opts.locked) return; const vert = dir === 'v';
      if (vert && t.r2 === s.r2 && t.r1 === s.r1 || !vert && t.c2 === s.c2 && t.c1 === s.c1) { sel = s; repaint(); return; }
      const cells = regionCells(cur, t.r1, t.c1, t.r2, t.c2);
      record(cells, () => {
        const n = vert ? s.r2 - s.r1 + 1 : s.c2 - s.c1 + 1;
        const forward = vert ? t.r2 > s.r2 : t.c2 > s.c2;
        const lines = vert ? (s.c2 - s.c1 + 1) : (s.r2 - s.r1 + 1);
        for (let L = 0; L < lines; L++) {
          const srcs = []; for (let i = 0; i < n; i++) srcs.push(vert ? [s.r1 + i, s.c1 + L] : [s.r1 + L, s.c1 + i]);
          const first = wb.cell(cur, srcs[0][0], srcs[0][1]); const nums = srcs.map(([r, c]) => { const x = wb.cell(cur, r, c); return x && !x.f && typeof x.v === 'number' ? x.v : null; });
          const allNum = nums.every(x => x !== null) && n >= 2; const total = vert ? (forward ? t.r2 - s.r2 : s.r1 - t.r1) : (forward ? t.c2 - s.c2 : s.c1 - t.c1);
          for (let k = 0; k < total; k++) {
            const tr = vert ? (forward ? s.r2 + 1 + k : s.r1 - 1 - k) : s.r1 + L, tc = vert ? s.c1 + L : (forward ? s.c2 + 1 + k : s.c1 - 1 - k);
            const si = forward ? k % n : (n - 1 - (k % n)); const [sr, sc] = srcs[si]; const sn = wb.snap(cur, sr, sc);
            if (!sn) { wb.restore(cur, tr, tc, null); continue; }
            if (sn.f) { sn.f = XL.shiftRefs(sn.f, tr - sr, tc - sc); wb.restore(cur, tr, tc, sn); continue; }
            if (allNum) { const v = forward ? nextSeries(nums, k) : nums[0] - (nums[1] - nums[0]) * (k + 1); sn.v = v; wb.restore(cur, tr, tc, sn); continue; }
            if (typeof sn.v === 'string' && n === 1) {
              const lst = LISTS.find(l => l.some(x => x.toLowerCase() === sn.v.toLowerCase()));
              if (lst) { const i = lst.findIndex(x => x.toLowerCase() === sn.v.toLowerCase()); const j = ((forward ? i + k + 1 : i - k - 1) % lst.length + lst.length) % lst.length; sn.v = lst[j]; wb.restore(cur, tr, tc, sn); continue; }
              const m = /^(.*?)(\d+)$/.exec(sn.v); if (m) { sn.v = m[1] + String(Math.max(0, +m[2] + (forward ? k + 1 : -(k + 1)))).padStart(m[2].length, '0'); wb.restore(cur, tr, tc, sn); continue; }
            }
            wb.restore(cur, tr, tc, sn);
          }
        }
      });
      sel = { r1: Math.min(s.r1, t.r1), c1: Math.min(s.c1, t.c1), r2: Math.max(s.r2, t.r2), c2: Math.max(s.c2, t.c2) }; syncBars(); repaint();
    }
    function autofillDown() { const b = selBounds(); let last = b.r2; const c = b.c1 > 1 ? b.c1 - 1 : b.c2 + 1; while (wb.value(cur, last + 1, c) !== null) last++; if (last > b.r2) autofill({ r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 }, { r1: b.r1, c1: b.c1, r2: last, c2: b.c2 }, 'v'); }
    function fillTo(dir) { const b = selBounds(); if (dir === 'v' && b.r2 > b.r1) autofill({ r1: b.r1, c1: b.c1, r2: b.r1, c2: b.c2 }, { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 }, 'v'); else if (dir === 'h' && b.c2 > b.c1) autofill({ r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c1 }, { r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 }, 'h'); }

    /* ---------- régions, tri, filtre ---------- */
    function region() {
      const multi = sel.r1 !== sel.r2 || sel.c1 !== sel.c2; if (multi) return selBounds();
      const has = (r, c) => { const v = wb.value(cur, r, c); return v !== null && v !== ''; };
      let r1 = act.r, c1 = act.c, r2 = act.r, c2 = act.c; if (!has(act.r, act.c)) return { r1, c1, r2, c2 };
      let ch = true; const any = (ra, ca, rb, cb) => { for (let r = Math.max(1, ra); r <= rb; r++) for (let c = Math.max(1, ca); c <= cb; c++) if (has(r, c)) return true; return false; };
      while (ch) { ch = false; if (r1 > 1 && any(r1 - 1, c1 - 1, r1 - 1, c2 + 1)) { r1--; ch = true; } if (c1 > 1 && any(r1 - 1, c1 - 1, r2 + 1, c1 - 1)) { c1--; ch = true; } if (any(r2 + 1, c1 - 1, r2 + 1, c2 + 1)) { r2++; ch = true; } if (any(r1 - 1, c2 + 1, r2 + 1, c2 + 1)) { c2++; ch = true; } }
      return { r1, c1, r2, c2 };
    }
    function hasHeader(g) { if (g.r2 <= g.r1) return false; let allStr = true; for (let c = g.c1; c <= g.c2; c++) if (typeof wb.value(cur, g.r1, c) !== 'string') allStr = false; if (!allStr) return false; for (let c = g.c1; c <= g.c2; c++) if (typeof wb.value(cur, g.r1 + 1, c) === 'number') return true; return false; }
    function sortRegion(g, col, asc, header) {
      const r0 = g.r1 + (header ? 1 : 0); const rows = []; for (let r = r0; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) { const sn = wb.snap(cur, r, c); if (sn && sn.f) sn.f = null; row.push({ sn, v: wb.value(cur, r, c) }); } rows.push(row); }
      const k = col - g.c1; const cmpv = (a, b) => { const x = a.v, y = b.v; if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1; if (typeof x === 'number' && typeof y === 'number') return x - y; if (typeof x === 'number') return -1; if (typeof y === 'number') return 1; return String(x).localeCompare(String(y), 'fr', { sensitivity: 'base' }); };
      const idx = rows.map((r, i) => i); idx.sort((i, j) => { const c = cmpv(rows[i][k], rows[j][k]); return (asc ? c : -c) || (i - j); });
      record(regionCells(cur, r0, g.c1, g.r2, g.c2), () => idx.forEach((ri, i) => rows[ri].forEach((cell, j) => { const sn = cell.sn ? Object.assign({}, cell.sn) : null; if (sn && sn.f === null) { delete sn.f; sn.v = cell.v; } wb.restore(cur, r0 + i, g.c1 + j, sn); })));
      repaint();
    }
    function quickSort(asc) { const g = region(); const header = hasHeader(g); sortRegion(g, Math.min(Math.max(act.c, g.c1), g.c2), asc, header); }
    function openFilter() {
      const g = region(); const hdr = true; const col = Math.min(Math.max(act.c, g.c1), g.c2); const vals = new Map();
      for (let r = g.r1 + 1; r <= g.r2; r++) { const t = wb.display(cur, r, col); vals.set(t, (vals.get(t) || 0) + 1); }
      const list = [...vals.keys()].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
      modal('Filtrer la colonne « ' + (wb.display(cur, g.r1, col) || XL.colName(col)) + ' »', '<div class="xl-fl">' + list.slice(0, 400).map((v, i) => '<label><input type="checkbox" checked data-v="' + esc(v) + '"> ' + esc(v === '' ? '(Cellules vides)' : v) + ' <small>' + vals.get(v) + '</small></label>').join('') + '</div><div class="xl-row"><label>Ou critère numérique :</label><select id="f-op"><option value="">(aucun)</option><option value="gt">supérieur à</option><option value="lt">inférieur à</option><option value="eq">égal à</option><option value="ct">contient</option></select><input id="f-val" size="10"></div>', ok => {
        const checked = new Set([...el.querySelectorAll('.xl-fl input:checked')].map(i => i.getAttribute('data-v'))); const op = $('#f-op').value, vv = $('#f-val').value;
        cur.hidden = cur.hidden || new Set();
        for (let r = g.r1 + 1; r <= g.r2; r++) { const v = wb.value(cur, r, col), t = wb.display(cur, r, col); let show = checked.has(t); if (op) { const n = typeof v === 'number' ? v : null; show = op === 'gt' ? n !== null && n > +vv : op === 'lt' ? n !== null && n < +vv : op === 'eq' ? (n !== null ? n === +vv : t.toLowerCase() === vv.toLowerCase()) : t.toLowerCase().includes(vv.toLowerCase()); } if (show) cur.hidden.delete(r); else cur.hidden.add(r); }
        wb.touch(); toast(cur.hidden.size + ' ligne(s) masquée(s) par le filtre.'); emit(); repaint();
      }, 'Appliquer');
    }
    function clearFilter() { if (cur.hidden && cur.hidden.size) { cur.hidden.clear(); wb.touch(); repaint(); emit(); } }
    function removeDuplicates() {
      const g = region(); const header = hasHeader(g) || g.r2 > g.r1; const seen = new Set(); const keep = []; for (let r = g.r1 + (header ? 1 : 0); r <= g.r2; r++) { const k = []; for (let c = g.c1; c <= g.c2; c++) { const v = wb.value(cur, r, c); k.push(typeof v === 'string' ? v.toLowerCase() : v); } const ks = JSON.stringify(k); if (!seen.has(ks)) { seen.add(ks); keep.push(r); } }
      const total = g.r2 - g.r1 + (header ? 0 : 1); const removed = total - keep.length; const snaps = keep.map(r => { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(wb.snap(cur, r, c)); return row; });
      const r0 = g.r1 + (header ? 1 : 0); record(regionCells(cur, r0, g.c1, g.r2, g.c2), () => { for (let r = r0; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) wb.restore(cur, r, c, null); snaps.forEach((row, i) => row.forEach((sn, j) => { if (sn) wb.restore(cur, r0 + i, g.c1 + j, sn); })); }); toast(removed + ' doublon(s) supprimé(s) ; ' + keep.length + ' valeur(s) unique(s) conservée(s).'); repaint();
    }
    function textToColumns() { modal('Convertir (texte en colonnes)', '<div class="xl-row"><label>Séparateur</label><select id="t-sep"><option value=";">Point-virgule</option><option value=",">Virgule</option><option value=" ">Espace</option><option value="\t">Tabulation</option><option value="-">Tiret</option><option value="/">Barre oblique</option></select></div>', () => { const sep = $('#t-sep').value; const b = selBounds(); const parts = []; let w = 0; for (let r = b.r1; r <= b.r2; r++) { const p = String(wb.value(cur, r, b.c1) === null ? '' : wb.display(cur, r, b.c1)).split(sep); parts.push(p); w = Math.max(w, p.length); } record(regionCells(cur, b.r1, b.c1, b.r2, b.c1 + w - 1), () => parts.forEach((p, i) => { for (let j = 0; j < w; j++) wb.set(cur, b.r1 + i, b.c1 + j, p[j] === undefined ? '' : p[j].trim()); })); repaint(); }, 'Terminer'); }

    /* ---------- mise en forme conditionnelle, validation, valeur cible ---------- */
    function openCF() {
      modal('Mise en forme conditionnelle', '<div class="xl-row"><label>Règle</label><select id="cf-t"><option value="gt">Supérieure à</option><option value="lt">Inférieure à</option><option value="eq">Égale à</option><option value="between">Comprise entre</option><option value="text">Le texte contient</option><option value="dup">Valeurs en double</option><option value="top">N premières valeurs</option></select></div><div class="xl-row"><label>Valeur 1</label><input id="cf-1" size="10"> <label>Valeur 2</label><input id="cf-2" size="10"></div><div class="xl-row"><label>Remplissage</label><select id="cf-f">' + FILLS.slice(1, 7).map((f, i) => '<option value="' + f[1] + '">' + f[0] + '</option>').join('') + '</select> <label>Texte</label><select id="cf-c"><option value="">Automatique</option><option value="#9c0006">Rouge foncé</option><option value="#006100">Vert foncé</option></select></div>', () => {
        const b = selBounds(); wb.cf.push({ sheet: cur.name, r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2, type: $('#cf-t').value, v1: $('#cf-1').value, v2: $('#cf-2').value, fill: $('#cf-f').value, color: $('#cf-c').value || null }); wb.touch(); repaint(); emit();
      }, 'OK');
    }
    function clearCF() { wb.cf = wb.cf.filter(r => r.sheet !== cur.name); wb.touch(); repaint(); emit(); }
    function openValidation() { modal('Validation des données (liste)', '<div class="xl-row"><label>Valeurs autorisées (séparées par des points-virgules)</label></div><div class="xl-row"><input id="v-l" size="44" placeholder="Abidjan;Daloa;Bouaké"></div>', () => { const list = $('#v-l').value.split(';').map(x => x.trim()).filter(Boolean); if (!list.length) return; const b = selBounds(); wb.validations.push({ sheet: cur.name, r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2, list }); repaint(); emit(); }, 'OK'); }
    function goalSeek() {
      modal('Valeur cible', '<div class="xl-row"><label>Cellule à définir</label><input id="g-a" size="8" value="' + XL.addr(act.r, act.c) + '"></div><div class="xl-row"><label>Valeur à atteindre</label><input id="g-v" size="8"></div><div class="xl-row"><label>Cellule à modifier</label><input id="g-c" size="8"></div>', () => {
        const A = XL.parseAddr($('#g-a').value.replace(/\$/g, '')), C = XL.parseAddr($('#g-c').value.replace(/\$/g, '')), goal = XL.parseNumberText($('#g-v').value);
        if (!A || !C || goal === null) { toast('Paramètres invalides.'); return; }
        const f = x => { wb.set(cur, C.r, C.c, x); const v = wb.value(cur, A.r, A.c); if (typeof v !== 'number') throw new Error('x'); return v - goal; };
        const before = wb.snap(cur, C.r, C.c); let x0 = typeof wb.value(cur, C.r, C.c) === 'number' ? wb.value(cur, C.r, C.c) : 1, x1 = x0 + (Math.abs(x0) > 1 ? Math.abs(x0) * 0.1 : 1), f0, f1; let ok = false;
        try { f0 = f(x0); f1 = f(x1); for (let i = 0; i < 200; i++) { if (Math.abs(f1) < 1e-9) { ok = true; break; } if (f1 === f0) break; const x2 = x1 - f1 * (x1 - x0) / (f1 - f0); x0 = x1; f0 = f1; x1 = x2; f1 = f(x1); } if (Math.abs(f1) < 1e-6) ok = true; } catch (e) { ok = false; }
        if (ok) { const after = wb.snap(cur, C.r, C.c); wb.restore(cur, C.r, C.c, before); record([[cur, C.r, C.c]], () => wb.restore(cur, C.r, C.c, after)); toast('Valeur cible trouvée : ' + XL.addr(C.r, C.c) + ' = ' + XL.numText(+(+wb.value(cur, C.r, C.c)).toPrecision(10))); } else { wb.restore(cur, C.r, C.c, before); toast('Aucune solution trouvée.'); }
        repaint(); syncBars();
      }, 'OK');
    }

    /* ---------- graphiques ---------- */
    function openChart(pre) {
      const g = region(); modal('Insérer un graphique', '<div class="xl-row"><label>Type</label><select id="ch-t"><option value="col">Histogramme (colonnes)</option><option value="bar">Barres</option><option value="line">Courbes</option><option value="pie">Secteurs</option></select></div><div class="xl-row"><label>Titre</label><input id="ch-ti" size="30"></div><p class="xl-hint">Plage utilisée : ' + XL.addr(g.r1, g.c1) + ':' + XL.addr(g.r2, g.c2) + ' (première colonne : catégories ; première ligne : noms des séries).</p>', () => {
        wb.charts.push({ sheet: cur.name, type: $('#ch-t').value, title: $('#ch-ti').value, r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2 }); renderCharts(); emit();
      }, 'Insérer'); if (pre && $('#ch-t')) $('#ch-t').value = pre;
    }
    function chartSVG(ch) {
      const sh = wb.sheet(ch.sheet); const cats = [], series = []; const hdr = typeof wb.value(sh, ch.r1, ch.c1 + 1) === 'string' || wb.value(sh, ch.r1, ch.c1 + 1) === null;
      const rs = ch.r1 + (hdr ? 1 : 0); const rEnd = Math.min(ch.r2, rs + 59); for (let r = rs; r <= rEnd; r++) cats.push(wb.display(sh, r, ch.c1));
      for (let c = ch.c1 + 1; c <= ch.c2; c++) { const vals = []; for (let r = rs; r <= rEnd; r++) { const v = wb.value(sh, r, c); vals.push(typeof v === 'number' ? v : 0); } series.push({ n: hdr ? wb.display(sh, ch.r1, c) : 'Série ' + (c - ch.c1), v: vals }); }
      const W = 460, Hh = 250; if (!series.length) return '<svg viewBox="0 0 ' + W + ' ' + Hh + '"><text x="20" y="40">Sélectionnez au moins deux colonnes.</text></svg>';
      let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" font-family="Inter,Segoe UI,sans-serif" font-size="11"><rect width="' + W + '" height="' + Hh + '" fill="#fff"/><text x="' + W / 2 + '" y="18" text-anchor="middle" font-weight="700" font-size="13" fill="#0b2a4a">' + esc(ch.title || '') + '</text>';
      if (ch.type === 'pie') { const v = series[0].v; const tot = v.reduce((a, b) => a + Math.max(0, b), 0) || 1; let a0 = -Math.PI / 2; const cx = 150, cy = 140, R = 90; v.forEach((x, i) => { const a1 = a0 + Math.max(0, x) / tot * 2 * Math.PI; const l = a1 - a0 > Math.PI ? 1 : 0; if (v.length === 1 || a1 - a0 >= 2 * Math.PI - 1e-6) s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="' + PAL[0] + '"/>'; else s += '<path d="M' + cx + ' ' + cy + 'L' + (cx + R * Math.cos(a0)) + ' ' + (cy + R * Math.sin(a0)) + 'A' + R + ' ' + R + ' 0 ' + l + ' 1 ' + (cx + R * Math.cos(a1)) + ' ' + (cy + R * Math.sin(a1)) + 'Z" fill="' + PAL[i % PAL.length] + '" stroke="#fff"/>'; s += '<rect x="280" y="' + (40 + i * 18) + '" width="10" height="10" fill="' + PAL[i % PAL.length] + '"/><text x="296" y="' + (49 + i * 18) + '">' + esc(cats[i]) + ' (' + (x / tot * 100).toFixed(1).replace('.', ',') + ' %)</text>'; a0 = a1; }); return s + '</svg>'; }
      const all = [].concat(...series.map(x => x.v)); const mx = Math.max(0, ...all), mn = Math.min(0, ...all); const x0 = 52, x1 = W - 14, y0 = 32, y1 = Hh - 56; const sc = v => y1 - (v - mn) / ((mx - mn) || 1) * (y1 - y0);
      if (ch.type === 'bar') { const n = cats.length; const bh = (y1 - y0) / n; const scx = v => x0 + (v - mn) / ((mx - mn) || 1) * (x1 - x0 - 10); cats.forEach((c, i) => { s += '<text x="' + (x0 - 4) + '" y="' + (y0 + i * bh + bh / 2 + 4) + '" text-anchor="end">' + esc(String(c).slice(0, 10)) + '</text>'; series.forEach((se, k) => { const w = scx(se.v[i]) - scx(0); s += '<rect x="' + scx(Math.min(0, se.v[i])) + '" y="' + (y0 + i * bh + 3 + k * (bh - 6) / series.length) + '" width="' + Math.abs(w) + '" height="' + (bh - 6) / series.length + '" fill="' + PAL[k % PAL.length] + '"/>'; }); }); }
      else {
        for (let t = 0; t <= 4; t++) { const v = mn + (mx - mn) * t / 4; s += '<line x1="' + x0 + '" x2="' + x1 + '" y1="' + sc(v) + '" y2="' + sc(v) + '" stroke="#e3e8ee"/><text x="' + (x0 - 4) + '" y="' + (sc(v) + 4) + '" text-anchor="end" fill="#555">' + XL.formatValue(+v.toPrecision(3)) + '</text>'; }
        const n = cats.length, gw = (x1 - x0) / n;
        if (ch.type === 'line') series.forEach((se, k) => { const pts = se.v.map((v, i) => (x0 + gw * (i + 0.5)) + ',' + sc(v)); s += '<polyline fill="none" stroke="' + PAL[k % PAL.length] + '" stroke-width="2.4" points="' + pts.join(' ') + '"/>' + se.v.map((v, i) => '<circle cx="' + (x0 + gw * (i + 0.5)) + '" cy="' + sc(v) + '" r="3" fill="' + PAL[k % PAL.length] + '"/>').join(''); });
        else series.forEach((se, k) => { const bw = gw * 0.7 / series.length; se.v.forEach((v, i) => { const x = x0 + gw * i + gw * 0.15 + k * bw; s += '<rect x="' + x + '" y="' + Math.min(sc(v), sc(0)) + '" width="' + bw + '" height="' + Math.abs(sc(v) - sc(0)) + '" fill="' + PAL[k % PAL.length] + '"/>'; }); });
        cats.forEach((c, i) => { s += '<text x="' + (x0 + gw * (i + 0.5)) + '" y="' + (y1 + 14) + '" text-anchor="middle" fill="#333">' + esc(String(c).slice(0, 9)) + '</text>'; });
      }
      series.forEach((se, k) => { s += '<rect x="' + (x0 + k * 110) + '" y="' + (Hh - 18) + '" width="10" height="10" fill="' + PAL[k % PAL.length] + '"/><text x="' + (x0 + 14 + k * 110) + '" y="' + (Hh - 9) + '">' + esc(String(se.n).slice(0, 14)) + '</text>'; });
      return s + '</svg>';
    }
    function renderCharts() {
      const box = $('.xl-charts'); const list = wb.charts.map((c, i) => [c, i]).filter(([c]) => c.sheet === cur.name);
      if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
      box.hidden = false; box.innerHTML = '<div class="xl-chh">Graphiques de la feuille « ' + esc(cur.name) + ' »</div>' + list.map(([c, i]) => '<figure class="xl-chart" data-i="' + i + '">' + chartSVG(c) + '<button class="xl-chx" title="Supprimer le graphique">&times;</button></figure>').join('');
      box.querySelectorAll('.xl-chx').forEach(b => b.onclick = () => { wb.charts.splice(+b.parentNode.getAttribute('data-i'), 1); renderCharts(); emit(); });
    }

    /* ---------- tableau croisé dynamique ---------- */
    function openPivot() {
      const g = region(); const heads = []; for (let c = g.c1; c <= g.c2; c++) heads.push(wb.display(cur, g.r1, c) || XL.colName(c));
      const opt = (sel0) => heads.map((h, i) => '<option value="' + i + '"' + (i === sel0 ? ' selected' : '') + '>' + esc(h) + '</option>').join('');
      modal('Tableau croisé dynamique', '<p class="xl-hint">Source : ' + esc(cur.name) + '!' + XL.addr(g.r1, g.c1) + ':' + XL.addr(g.r2, g.c2) + ' (première ligne : en-têtes)</p><div class="xl-row"><label>Lignes</label><select id="p-r">' + opt(0) + '</select></div><div class="xl-row"><label>Colonnes</label><select id="p-c"><option value="-1">(aucune)</option>' + opt(-1) + '</select></div><div class="xl-row"><label>Valeurs</label><select id="p-v">' + opt(Math.min(heads.length - 1, 1)) + '</select> <select id="p-a"><option value="sum">Somme</option><option value="count">Nombre</option><option value="avg">Moyenne</option><option value="max">Max</option><option value="min">Min</option></select></div>', () => {
        const rf = +$('#p-r').value, cf = +$('#p-c').value, vf = +$('#p-v').value, ag = $('#p-a').value; const rows = new Map(), cols = new Set(); const data = new Map();
        for (let r = g.r1 + 1; r <= g.r2; r++) { const rk = wb.display(cur, r, g.c1 + rf), ck = cf >= 0 ? wb.display(cur, r, g.c1 + cf) : 'Total'; const v = wb.value(cur, r, g.c1 + vf); cols.add(ck); rows.set(rk, 1); const k = rk + '\u0001' + ck; const a = data.get(k) || { s: 0, n: 0, mx: -Infinity, mn: Infinity }; if (typeof v === 'number') { a.s += v; a.mx = Math.max(a.mx, v); a.mn = Math.min(a.mn, v); } if (v !== null && v !== '') a.n++; data.set(k, a); }
        const val = a => !a ? null : ag === 'sum' ? a.s : ag === 'count' ? a.n : ag === 'avg' ? (a.n ? a.s / a.n : null) : ag === 'max' ? (a.mx === -Infinity ? null : a.mx) : (a.mn === Infinity ? null : a.mn);
        const rk = [...rows.keys()].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })), ck = [...cols].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
        const AG = { sum: 'Somme', count: 'Nombre', avg: 'Moyenne', max: 'Max', min: 'Min' }; const out = [[AG[ag] + ' de ' + heads[vf]].concat(cf >= 0 ? [heads[cf]] : [])];
        let sh = wb.sheet('TCD'); if (!sh) sh = wb.addSheet('TCD'); sh.cells.clear(); sh.maxR = 0; sh.maxC = 0;
        const T = [[AG[ag] + ' de ' + heads[vf], cf >= 0 ? 'Étiquettes de colonnes' : '']]; const h2 = ['Étiquettes de lignes'].concat(cf >= 0 ? ck : ['']).concat(cf >= 0 ? ['Total général'] : []); if (cf < 0) { h2.length = 1; h2.push(AG[ag] + ' de ' + heads[vf]); }
        const rowsOut = [h2]; const colTot = new Map(); let grand = { s: 0, n: 0, mx: -Infinity, mn: Infinity };
        const comb = (list) => { const a = { s: 0, n: 0, mx: -Infinity, mn: Infinity }; list.forEach(x => { if (!x) return; a.s += x.s; a.n += x.n; a.mx = Math.max(a.mx, x.mx); a.mn = Math.min(a.mn, x.mn); }); return a; };
        rk.forEach(r => { const row = [r]; if (cf >= 0) { ck.forEach(c => row.push(val(data.get(r + '\u0001' + c)))); row.push(val(comb(ck.map(c => data.get(r + '\u0001' + c))))); } else row.push(val(data.get(r + '\u0001Total'))); rowsOut.push(row); });
        const last = ['Total général']; if (cf >= 0) { ck.forEach(c => last.push(val(comb(rk.map(r => data.get(r + '\u0001' + c)))))); last.push(val(comb([...data.values()]))); } else last.push(val(comb([...data.values()]))); rowsOut.push(last);
        wb.bulk(sh, rowsOut, 3, 1); wb.bulk(sh, [[T[0][0]]], 1, 1);
        for (let c = 1; c <= rowsOut[0].length; c++) wb.setStyle(sh, 3, c, { st: { b: true, fill: '#cfe2f3' } }); for (let c = 1; c <= rowsOut[0].length; c++) wb.setStyle(sh, 3 + rowsOut.length - 1, c, { st: { b: true } });
        wb.pivots.push({ src: cur.name + '!' + XL.addr(g.r1, g.c1) + ':' + XL.addr(g.r2, g.c2), rows: heads[rf], cols: cf >= 0 ? heads[cf] : null, value: heads[vf], agg: ag });
        cur = sh; sel = { r1: 3, c1: 1, r2: 3, c2: 1 }; act = { r: 3, c: 1 }; syncBars(); renderCharts(); repaint(); emit(); toast('Tableau croisé dynamique créé dans la feuille « TCD ».');
      }, 'Créer');
    }

    /* ---------- fonctions ---------- */
    function openFunctions() {
      const items = FRNAMES.map(n => '<div class="xl-fn" data-n="' + n + '"><b>' + n + '</b><small>' + esc(SIGS[n] || '') + '</small></div>').join('');
      modal('Insérer une fonction', '<input id="fn-q" class="xl-fq" placeholder="Rechercher une fonction (ex. SOMME, RECHERCHE, DATE)..."><div class="xl-fl2">' + items + '</div>', () => { }, 'Fermer');
      const filter = () => { const q = $('#fn-q').value.toUpperCase(); el.querySelectorAll('.xl-fn').forEach(d => { d.style.display = d.getAttribute('data-n').includes(q) || (d.textContent.toUpperCase().includes(q)) ? '' : 'none'; }); };
      $('#fn-q').oninput = filter; $('#fn-q').focus();
      el.querySelectorAll('.xl-fn').forEach(d => d.ondblclick = () => { const n = d.getAttribute('data-n'); closeModal(); startEdit('=' + n + '('); editEl.focus(); });
    }

    /* ---------- VBA ---------- */
    let cm = null;
    function buildVba() {
      const box = $('.xl-vba'); box.innerHTML = '<div class="xl-vh"><strong>Éditeur Visual Basic (VBA)</strong><span><select class="xl-vm" title="Macro à exécuter"></select><button class="xl-b run">Exécuter la macro</button><button class="xl-b" data-x="ex">Exemple</button><button class="xl-b" data-x="close">Fermer</button></span></div><div class="xl-vb"><div class="xl-ve"></div><pre class="xl-vo" aria-live="polite">Fenêtre d\'exécution : les MsgBox et Debug.Print s\'affichent ici.</pre></div>';
      const host2 = box.querySelector('.xl-ve');
      if (window.CodeMirror) { cm = window.CodeMirror(host2, { value: vbaCode, mode: 'vbscript', lineNumbers: true, indentUnit: 4, tabSize: 4, indentWithTabs: false, lineWrapping: false, extraKeys: { Tab: c => c.replaceSelection('    ', 'end') } }); cm.on('change', () => { vbaCode = cm.getValue(); listMacros(); emit(); }); setTimeout(() => cm.refresh(), 50); }
      else { const ta = document.createElement('textarea'); ta.className = 'xl-vta'; ta.value = vbaCode; ta.spellcheck = false; ta.oninput = () => { vbaCode = ta.value; listMacros(); emit(); }; host2.appendChild(ta); box._ta = ta; }
      box.querySelector('.run').onclick = runVba; box.querySelector('[data-x=close]').onclick = () => { box.hidden = true; };
      box.querySelector('[data-x=ex]').onclick = () => setVba('Sub Exemple()\n    \' Calcule le total des ventes (colonne B x colonne C) et l\'écrit en E1\n    Dim i As Long, total As Double\n    i = 2\n    Do While Cells(i, 1).Value <> ""\n        total = total + Cells(i, 2).Value * Cells(i, 3).Value\n        i = i + 1\n    Loop\n    Range("E1").Value = total\n    MsgBox "Total : " & total\nEnd Sub\n');
      listMacros();
    }
    function listMacros() { const sel2 = $('.xl-vm'); if (!sel2) return; const ms = VBA.macros(vbaCode); const old = sel2.value; sel2.innerHTML = ms.map(m => '<option>' + esc(m) + '</option>').join('') || '<option value="">(aucune macro)</option>'; if (ms.includes(old)) sel2.value = old; }
    function setVba(code) { vbaCode = code; if (cm) cm.setValue(code); else { const ta = $('.xl-vta'); if (ta) ta.value = code; } listMacros(); }
    function runVba(entry, inputs) {
      const code = cm ? cm.getValue() : ($('.xl-vta') ? $('.xl-vta').value : vbaCode); vbaCode = code;
      const err = VBA.check(code); const outEl = $('.xl-vo'); if (err) { if (outEl) outEl.textContent = 'Erreur de compilation : ' + err; return { ok: false, error: err, output: [] }; }
      const m = typeof entry === 'string' ? entry : ($('.xl-vm') && $('.xl-vm').value);
      const before = cur.name; const cells = []; const res = VBA.run(wb, code, { entry: m || undefined, sheet: cur.name, inputs });
      if (outEl) outEl.textContent = (res.output.length ? res.output.map(o => '> ' + o).join('\n') + '\n' : '') + (res.ok ? '(macro terminée)' : res.error);
      undo = []; redo = []; api.lastVba = res; cur = wb.sheet(before) || wb.sheets[0]; renderCharts(); syncBars(); repaint(); emit(); return res;
    }

    /* ---------- fenêtres ---------- */
    function modal(title, html, onOk, okLabel) {
      const m = $('.xl-modal'); m.hidden = false; m.innerHTML = '<div class="xl-dlg" role="dialog" aria-label="' + esc(title) + '"><header>' + esc(title) + '<button class="xl-x" aria-label="Fermer">&times;</button></header><div class="xl-dbody">' + html + '</div><footer><button class="xl-b" data-k="cancel">Annuler</button><button class="xl-b run" data-k="ok">' + esc(okLabel || 'OK') + '</button></footer></div>';
      m.querySelector('.xl-x').onclick = closeModal; m.querySelector('[data-k=cancel]').onclick = closeModal; m.querySelector('[data-k=ok]').onclick = () => { try { onOk(); } finally { closeModal(); } };
    }
    function closeModal() { const m = $('.xl-modal'); m.hidden = true; m.innerHTML = ''; body.focus(); }
    let toastT = null; function toast(t) { const x = $('.xl-toast'); x.textContent = t; x.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { x.hidden = true; }, 4200); }

    /* ---------- ruban (reproduction de l'interface Excel) ---------- */
    const TABS = [['fichier', 'Fichier'], ['accueil', 'Accueil'], ['insertion', 'Insertion'], ['dessin', 'Dessin'], ['miseenpage', 'Mise en page'], ['formules', 'Formules'], ['donnees', 'Données'], ['revision', 'Révision'], ['affichage', 'Affichage'], ['aide', 'Aide'], ['dev', 'Développeur']];
    const B = '#0f6cbd', G = '#107c41', RD = '#c42b1c', DK = '#3b3b3b', GR = '#8a8a8a';
    const IC = {
      paste: '<rect x="4" y="5" width="16" height="17" rx="2" fill="#e0a85a" stroke="#8a5a1f"/><rect x="8" y="2.5" width="8" height="5" rx="1.5" fill="#9a9a9a" stroke="#555"/><rect x="9" y="10" width="12" height="12" rx="1" fill="#fff" stroke="#6b6b6b"/><path d="M11.5 14h7M11.5 17h7" stroke="#aaa"/>',
      cut: '<path d="M8 3l8 12M16 3L8 15" stroke="' + B + '" stroke-width="1.5"/><circle cx="7" cy="18" r="2.8" fill="#fff" stroke="' + B + '"/><circle cx="17" cy="18" r="2.8" fill="#fff" stroke="' + B + '"/>',
      copy: '<rect x="9" y="7" width="11" height="14" rx="1" fill="#fff" stroke="#555"/><path d="M6 17V5a1 1 0 0 1 1-1h9" stroke="#555"/><path d="M12 12h5M12 15h5M12 18h3" stroke="#a8a8a8"/>',
      brush: '<path d="M20.5 3.5l-6.5 6.5" stroke="#555" stroke-width="3"/><path d="M13.5 9.5c-3.5 0-5.5 2.2-5.5 5 0 2.2-1.8 3.2-3 4.2 4.6 1.2 10 .2 10-5.2 0-1.5-.5-3-1.5-4z" fill="#ffb900" stroke="#a37a00"/>',
      up: '<path d="M4 5h16" stroke="' + DK + '"/><path d="M4 9h10M4 13h16" stroke="#9a9a9a"/>', mid: '<path d="M4 7h16M4 17h16" stroke="#9a9a9a"/><path d="M4 12h12" stroke="' + DK + '"/>', bot: '<path d="M4 11h16M4 15h10" stroke="#9a9a9a"/><path d="M4 19h16" stroke="' + DK + '"/>',
      wrap: '<text x="2" y="10" font-size="9" font-weight="700" fill="' + DK + '" stroke="none" font-family="Segoe UI,Arial">ab</text><path d="M3 18h13a3 3 0 0 0 0-6h-2" stroke="' + B + '"/><path d="M16 9.5 13.5 12 16 14.5" stroke="' + B + '"/>',
      left: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10" stroke="' + DK + '"/>', center: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10" stroke="' + DK + '"/>', right: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10" stroke="' + DK + '"/>',
      indp: '<path d="M11 6h9M11 10h9M11 14h9M4 18h16" stroke="' + DK + '"/><path d="M4 7l4 3-4 3z" fill="' + B + '" stroke="' + B + '"/>', indm: '<path d="M11 6h9M11 10h9M11 14h9M4 18h16" stroke="' + DK + '"/><path d="M8 7l-4 3 4 3z" fill="' + B + '" stroke="' + B + '"/>',
      orient: '<text x="2" y="17" font-size="9" font-weight="700" fill="' + DK + '" stroke="none" font-family="Segoe UI,Arial" transform="rotate(-35 6 14)">ab</text><path d="M13 20l7-9M17.5 11.5H20V14" stroke="' + B + '"/>',
      merge: '<rect x="3" y="6" width="18" height="12" rx="1" fill="#fff" stroke="#555"/><path d="M7 12h10M9.5 9.5 7 12l2.5 2.5M14.5 9.5 17 12l-2.5 2.5" stroke="' + B + '"/>',
      border: '<rect x="4" y="4" width="16" height="16" fill="#fff" stroke="#555"/><path d="M12 4v16M4 12h16" stroke="#555" stroke-dasharray="1.5 2"/>',
      fill: '<path d="M6 12.5 12.5 4l7 7.5-8 7.5z" fill="#d7dee8" stroke="#44546a"/><path d="M4.5 13.5 3 18" stroke="#44546a"/><rect x="3" y="20" width="18" height="3" stroke="none" style="fill:var(--fillbar,#ffd800)"/>',
      fcolor: '<path d="M6 16.5 12 3l6 13.5M8.4 11.5h7.2" stroke="' + DK + '" stroke-width="1.9"/><rect x="3" y="19.5" width="18" height="3.5" stroke="none" style="fill:var(--colorbar,#e00000)"/>',
      acct: '<rect x="2.5" y="5.5" width="14" height="9" rx="1" fill="#a9d8a9" stroke="#2e7d32"/><circle cx="9.5" cy="10" r="2" stroke="#2e7d32"/><circle cx="15" cy="15" r="5" fill="#ffd34d" stroke="#a37a00"/><path d="M15 12.5v5" stroke="#a37a00"/>',
      pct: '<path d="M18 5 6 19" stroke="' + B + '" stroke-width="1.8"/><circle cx="7" cy="7" r="2.6" stroke="' + B + '" stroke-width="1.6"/><circle cx="17" cy="17" r="2.6" stroke="' + B + '" stroke-width="1.6"/>',
      thou: '<text x="1.5" y="16" font-size="9.5" font-weight="700" fill="' + DK + '" stroke="none" font-family="Segoe UI,Arial">000</text>',
      decm: '<text x="1" y="10" font-size="8.5" font-weight="700" fill="' + DK + '" stroke="none" font-family="Segoe UI,Arial">,0</text><path d="M21 17H9M12 14l-3 3 3 3" stroke="' + B + '" stroke-width="1.7"/>',
      decp: '<text x="1" y="10" font-size="8.5" font-weight="700" fill="' + DK + '" stroke="none" font-family="Segoe UI,Arial">,00</text><path d="M3 17h12M12 14l3 3-3 3" stroke="' + B + '" stroke-width="1.7"/>',
      cf: '<rect x="3.5" y="4.5" width="17" height="15" rx="1" fill="#fff" stroke="#555"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15M15 4.5v15" stroke="#bbb"/><rect x="4" y="5" width="5" height="4.5" fill="' + G + '" stroke="none"/><rect x="9.8" y="10" width="5" height="4.5" fill="' + RD + '" stroke="none"/><rect x="15.3" y="15" width="5" height="4.5" fill="#ffb900" stroke="none"/>',
      table: '<rect x="3.5" y="4.5" width="17" height="15" rx="1" fill="#fff" stroke="#555"/><rect x="3.5" y="4.5" width="17" height="4.5" fill="' + B + '" stroke="' + B + '"/><path d="M3.5 14h17M9.5 9v10.5M15 9v10.5" stroke="#9db8d6"/>',
      styles: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.5" fill="#fff" stroke="#555"/><rect x="5.5" y="7.5" width="13" height="4" fill="#cfe0f3" stroke="none"/><path d="M5.5 14.5h13" stroke="#aaa"/>',
      ins: '<rect x="3.5" y="4.5" width="13" height="13" fill="#fff" stroke="#555"/><path d="M3.5 11h13M10 4.5v13" stroke="#bbb"/><circle cx="17" cy="17" r="5" fill="' + G + '" stroke="none"/><path d="M17 14.3v5.4M14.3 17h5.4" stroke="#fff" stroke-width="1.6"/>',
      del: '<rect x="3.5" y="4.5" width="13" height="13" fill="#fff" stroke="#555"/><path d="M3.5 11h13M10 4.5v13" stroke="#bbb"/><circle cx="17" cy="17" r="5" fill="' + RD + '" stroke="none"/><path d="M14.8 14.8l4.4 4.4M19.2 14.8l-4.4 4.4" stroke="#fff" stroke-width="1.6"/>',
      fmt: '<rect x="3.5" y="4.5" width="13" height="13" fill="#fff" stroke="#555"/><path d="M3.5 11h13M10 4.5v13" stroke="#bbb"/><circle cx="17.5" cy="17.5" r="4" fill="#d7dee8" stroke="#44546a"/><circle cx="17.5" cy="17.5" r="1.3" fill="#44546a" stroke="none"/>',
      sigma: '<path d="M18 5H7l6 7-6 7h11" stroke="#1f3b73" stroke-width="2.2"/>',
      fillx: '<rect x="5" y="3.5" width="14" height="17" fill="#fff" stroke="#555"/><path d="M5 9h14" stroke="#bbb"/><path d="M12 11v7M8.8 14.8 12 18l3.2-3.2" stroke="' + B + '" stroke-width="1.8"/>',
      eraser: '<path d="M4 15.5 13 5.5l7 7-6.5 7H9z" fill="#f4a6c0" stroke="#a0476a"/><path d="M8 11.5l7.2 7.2" stroke="#a0476a"/>',
      sortf: '<text x="1" y="9" font-size="8.5" font-weight="700" fill="' + B + '" stroke="none" font-family="Segoe UI,Arial">A</text><text x="1" y="20" font-size="8.5" font-weight="700" fill="' + B + '" stroke="none" font-family="Segoe UI,Arial">Z</text><path d="M8.5 11v9.5M6.2 18.2 8.5 20.5l2.3-2.3" stroke="' + B + '"/><path d="M12.5 4.5h9l-3.5 5v5.5l-2 1V9.5z" fill="#d7dee8" stroke="#44546a"/>',
      search: '<circle cx="10" cy="10" r="5.5" fill="#fff" stroke="#44546a" stroke-width="1.7"/><path d="M14.3 14.3 20 20" stroke="#44546a" stroke-width="2.3"/>',
      addin: '<rect x="3.5" y="3.5" width="7.5" height="7.5" fill="#f7630c" stroke="none"/><rect x="13" y="3.5" width="7.5" height="7.5" fill="' + B + '" stroke="none"/><rect x="3.5" y="13" width="7.5" height="7.5" fill="' + G + '" stroke="none"/><rect x="13" y="13" width="7.5" height="7.5" fill="#ffb900" stroke="none"/>',
      pivot: '<rect x="3.5" y="4.5" width="17" height="15" rx="1" fill="#fff" stroke="#555"/><rect x="3.5" y="4.5" width="17" height="4" fill="' + G + '" stroke="none"/><rect x="3.5" y="8.5" width="5" height="11" fill="#bfe3cd" stroke="none"/><path d="M3.5 13h17M8.5 8.5v11" stroke="#888"/>',
      chcol: '<rect x="4" y="11" width="4" height="9" fill="' + B + '" stroke="none"/><rect x="10" y="4" width="4" height="16" fill="#f7630c" stroke="none"/><rect x="16" y="8" width="4" height="12" fill="' + G + '" stroke="none"/>', chbar: '<rect x="4" y="4" width="10" height="4" fill="' + B + '" stroke="none"/><rect x="4" y="10" width="16" height="4" fill="#f7630c" stroke="none"/><rect x="4" y="16" width="7" height="4" fill="' + G + '" stroke="none"/>', chline: '<path d="M3 18l5-7 4 3 8-10" stroke="' + B + '" stroke-width="2"/><path d="M3 21h18" stroke="#888"/>', chpie: '<circle cx="12" cy="12" r="8.5" fill="' + B + '" stroke="none"/><path d="M12 12V3.5A8.5 8.5 0 0 1 20 15z" fill="#f7630c" stroke="none"/><path d="M12 12l8 3a8.5 8.5 0 0 1-5 5z" fill="#ffb900" stroke="none"/>',
      fx: '<text x="2" y="18" font-size="16" font-style="italic" font-weight="700" fill="#1f3b73" stroke="none" font-family="Cambria Math,Times New Roman,serif">fx</text>', tag: '<path d="M4 12V5h7l9 9-7 7z" fill="#ffd34d" stroke="#a37a00"/><circle cx="8" cy="9" r="1.4" fill="#fff"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="#fff" stroke="#555"/><circle cx="12" cy="12" r="3.2" fill="' + B + '" stroke="none"/>',
      code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5" stroke="' + B + '" stroke-width="1.9"/><path d="M14 5l-4 14" stroke="#555"/>', macro: '<rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="#fff" stroke="#555"/><path d="M7 9.5l3 2.5-3 2.5M12 15h5" stroke="' + G + '" stroke-width="1.7"/>', help: '<circle cx="12" cy="12" r="9" fill="#e6f0fa" stroke="' + B + '"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17v.5" stroke="' + B + '" stroke-width="1.8"/>', kbd: '<rect x="2.5" y="6" width="19" height="12" rx="2" fill="#fff" stroke="#555"/><path d="M6 10h1M10 10h1M14 10h1M18 10h.5M7 14h10" stroke="#666" stroke-width="1.6"/>',
      data: '<ellipse cx="12" cy="6" rx="7" ry="3" fill="#cfe0f3" stroke="' + B + '"/><path d="M5 6v12c0 1.7 3 3 7 3s7-1.3 7-3V6" stroke="' + B + '"/><path d="M5 12c0 1.7 3 3 7 3s7-1.3 7-3" stroke="' + B + '"/>', dedup: '<rect x="3.5" y="3.5" width="11" height="11" fill="#fff" stroke="#555"/><rect x="9.5" y="9.5" width="11" height="11" fill="#fff" stroke="#555"/><path d="M12.5 15l2.3 2.3 4-4.6" stroke="' + G + '" stroke-width="1.8"/>', ttc: '<rect x="3.5" y="5.5" width="7" height="13" fill="#fff" stroke="#555"/><rect x="13.5" y="5.5" width="7" height="13" fill="#fff" stroke="#555"/><path d="M9.5 12h5M12.5 9.5 15 12l-2.5 2.5" stroke="' + B + '"/>', valid: '<rect x="3.5" y="5.5" width="17" height="13" rx="1" fill="#fff" stroke="#555"/><path d="M7.5 12l3 3 6-6.5" stroke="' + G + '" stroke-width="2"/>', goal: '<circle cx="12" cy="12" r="8.5" fill="#fff" stroke="' + RD + '"/><circle cx="12" cy="12" r="4.7" fill="#fff" stroke="' + RD + '"/><circle cx="12" cy="12" r="1.6" fill="' + RD + '" stroke="none"/>',
      filter: '<path d="M4 5h16l-6 7.5V19l-4 2v-8.5z" fill="#d7dee8" stroke="#44546a"/>', sortaz: '<text x="1" y="9.5" font-size="9" font-weight="700" fill="' + B + '" stroke="none" font-family="Segoe UI,Arial">A</text><text x="1" y="21" font-size="9" font-weight="700" fill="' + B + '" stroke="none" font-family="Segoe UI,Arial">Z</text><path d="M16 4v16M12.8 17 16 20.2 19.2 17" stroke="' + DK + '" stroke-width="1.7"/>', sortza: '<text x="1" y="9.5" font-size="9" font-weight="700" fill="' + B + '" stroke="none" font-family="Segoe UI,Arial">Z</text><text x="1" y="21" font-size="9" font-weight="700" fill="' + B + '" stroke="none" font-family="Segoe UI,Arial">A</text><path d="M16 4v16M12.8 17 16 20.2 19.2 17" stroke="' + DK + '" stroke-width="1.7"/>', refresh: '<path d="M19 8a8 8 0 1 0 1 6M19 3v5h-5" stroke="' + G + '" stroke-width="1.8"/>', sheet: '<rect x="4.5" y="3.5" width="15" height="17" rx="1" fill="#fff" stroke="#555"/><path d="M4.5 9h15M4.5 14.5h15M11 3.5v17" stroke="#b5b5b5"/>', gen: '<rect x="4" y="4" width="16" height="16" rx="2" fill="#f0f0f0" stroke="#999"/>',
    };
    const ic = (n, cls) => '<svg class="xl-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="#3b3b3b" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[n] || IC.gen) + '</svg>';
    const CAR = '<svg class="xl-car" viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';
    const T = (s) => esc(s);
    // bouton grand format : icône au-dessus du libellé ; m = menu déroulant ; dis = non disponible
    const big = (a, label, icon, o) => { o = o || {}; return '<button class="xl-rb big' + (o.dis ? ' dis' : '') + (o.on ? ' on' : '') + '" ' + (a ? 'data-a="' + a + '" ' : '') + (o.m ? 'data-m="' + o.m + '" ' : '') + (o.dis ? 'data-dis="1" ' : '') + 'title="' + T(o.t || label) + '">' + ic(icon, 'lg') + '<span>' + label + (o.m ? CAR : '') + '</span></button>'; };
    const sm = (a, icon, title, o) => { o = o || {}; const main = '<button class="xl-rb sm' + (o.wide ? ' wide' : '') + (o.dis ? ' dis' : '') + (o.on ? ' on' : '') + '" ' + (a ? 'data-a="' + a + '" ' : '') + (o.dis ? 'data-dis="1" ' : '') + 'title="' + T(title) + '"' + (o.id ? ' data-id="' + o.id + '"' : '') + '>' + (typeof icon === 'string' && icon.charAt(0) === '<' ? icon : ic(icon)) + (o.label ? '<span>' + o.label + '</span>' : '') + (o.m && (!a || o.wide) ? CAR : '') + '</button>'; return o.m ? (a && !o.wide ? '<span class="xl-split">' + main + '<button class="xl-rb sm cr" data-m="' + o.m + '" title="' + T(title) + '">' + CAR + '</button></span>' : main.replace('<button class="xl-rb sm', '<button data-m="' + o.m + '" class="xl-rb sm').replace(/ data-a="[^"]*"/, '') + (o.wide ? '' : '')) : main; };
    const row = (inner) => '<div class="xl-rw">' + inner + '</div>';
    const col = (inner, cls) => '<div class="xl-cl' + (cls ? ' ' + cls : '') + '">' + inner + '</div>';
    const grp = (name, inner) => '<div class="xl-g"><div class="xl-gi">' + inner + '</div><div class="xl-gn">' + name + '</div></div>';
    const sel2 = (a, list, title, w) => '<select class="xl-sel2" data-a="' + a + '" title="' + T(title) + '" style="width:' + w + 'px">' + list.map(x => '<option value="' + esc(x[1]) + '">' + esc(x[0]) + '</option>').join('') + '</select>';
    const FONTS = ['Aptos Narrow', 'Calibri', 'Arial', 'Times New Roman', 'Courier New', 'Verdana', 'Georgia'];
    const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28];
    const SW = ['#ffffff', '#000000', '#e7e6e6', '#44546a', '#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47', '#c00000', '#ff0000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0', '#fff2a8', '#c6efce', '#ffc7ce', '#cfe2f3'];
    const FNGRP = { fin: ['VPM', 'VA', 'VC', 'TRI', 'VAN', 'NPM', 'TAUX'], log: ['SI', 'SI.CONDITIONS', 'ET', 'OU', 'NON', 'SIERREUR', 'SIERREUR', 'XOR'], txt: ['GAUCHE', 'DROITE', 'STXT', 'NBCAR', 'CONCAT', 'CONCATENER', 'JOINDRE.TEXTE', 'MAJUSCULE', 'MINUSCULE', 'NOMPROPRE', 'SUPPRESPACE', 'SUBSTITUE', 'TROUVE', 'CHERCHE', 'TEXTE', 'CNUM'], dat: ['AUJOURDHUI', 'MAINTENANT', 'DATE', 'ANNEE', 'MOIS', 'JOUR', 'JOURSEM', 'DATEDIF', 'FIN.MOIS', 'NB.JOURS.OUVRES'], rech: ['RECHERCHEV', 'RECHERCHEH', 'RECHERCHEX', 'INDEX', 'EQUIV', 'DECALER', 'INDIRECT', 'LIGNE', 'COLONNE', 'UNIQUE', 'TRIER', 'FILTRE', 'SEQUENCE'], math: ['SOMME', 'SOMME.SI', 'SOMME.SI.ENS', 'SOMMEPROD', 'ARRONDI', 'ARRONDI.SUP', 'ARRONDI.INF', 'ABS', 'RACINE', 'PUISSANCE', 'MOD', 'ENT', 'ALEA', 'ALEA.ENTRE.BORNES'], stat: ['MOYENNE', 'MEDIANE', 'MODE', 'MIN', 'MAX', 'NB', 'NBVAL', 'NB.SI', 'NB.SI.ENS', 'ECARTYPE', 'VAR', 'CORREL', 'PENTE', 'RANG', 'PERCENTILE', 'QUARTILE'], rec: ['SOMME', 'MOYENNE', 'SI', 'NB.SI', 'RECHERCHEV', 'MAX', 'MIN'] };
    const fnItems = k => FNGRP[k].filter((x, i, a) => a.indexOf(x) === i && FRNAMES.includes(x)).map(n => ({ l: n, a: 'insfnname', v: n }));
    const MENUS = {
      paste: [{ l: 'Coller', a: 'paste' }, { l: 'Coller les valeurs', a: 'pastevals' }],
      borders: [{ l: 'Toutes les bordures', a: 'border', v: 'all' }, { l: 'Bordure extérieure', a: 'border', v: 'outer' }, { l: 'Bordure inférieure', a: 'border', v: 'bottom' }, { l: 'Bordure supérieure', a: 'border', v: 'top' }, { l: 'Aucune bordure', a: 'border', v: 'none' }],
      fill: [{ l: 'Aucun remplissage', a: 'fill', v: '' }].concat(SW.map(c => ({ sw: c, a: 'fill', v: c }))), color: [{ l: 'Automatique', a: 'color', v: '' }].concat(SW.map(c => ({ sw: c, a: 'color', v: c }))),
      merge: [{ l: 'Fusionner et centrer', a: 'merge' }, { l: 'Annuler la fusion', a: 'unmerge' }],
      cfm: [{ l: 'Nouvelle règle / mise en surbrillance...', a: 'cf' }, { l: 'Effacer les règles de la feuille', a: 'cfclear' }],
      tbl: [{ l: 'Bleu, style de tableau', a: 'tablestyle', v: 'bleu' }, { l: 'Vert, style de tableau', a: 'tablestyle', v: 'vert' }, { l: 'Gris, style de tableau', a: 'tablestyle', v: 'gris' }],
      cst: [{ l: 'Normal', a: 'cellstyle', v: 'normal' }, { l: 'Titre', a: 'cellstyle', v: 'titre' }, { l: 'Bon', a: 'cellstyle', v: 'bon' }, { l: 'Mauvais', a: 'cellstyle', v: 'mauvais' }, { l: 'Neutre', a: 'cellstyle', v: 'neutre' }, { l: 'Entrée', a: 'cellstyle', v: 'entree' }, { l: 'Total', a: 'cellstyle', v: 'total' }],
      insm: [{ l: 'Insérer des lignes dans la feuille', a: 'insrow' }, { l: 'Insérer des colonnes dans la feuille', a: 'inscol' }, { l: 'Insérer une feuille', a: 'addsheet' }],
      delm: [{ l: 'Supprimer des lignes de la feuille', a: 'delrow' }, { l: 'Supprimer des colonnes de la feuille', a: 'delcol' }, { l: 'Supprimer la feuille', a: 'delsheet' }],
      fmtm: [{ l: 'Largeur de colonne...', a: 'colwidth' }, { l: 'Ajuster la largeur de colonne', a: 'autowidth' }, { l: 'Renommer la feuille', a: 'rensheet' }],
      sum: [{ l: 'Somme', a: 'autosum', v: 'SOMME' }, { l: 'Moyenne', a: 'autosum', v: 'MOYENNE' }, { l: 'Nb', a: 'autosum', v: 'NB' }, { l: 'Max', a: 'autosum', v: 'MAX' }, { l: 'Min', a: 'autosum', v: 'MIN' }],
      fillm: [{ l: 'Bas (Ctrl+B)', a: 'filldown' }, { l: 'Droite (Ctrl+D)', a: 'fillright' }],
      clrm: [{ l: 'Effacer tout', a: 'clearall' }, { l: 'Effacer les formats', a: 'clearfmt' }, { l: 'Effacer le contenu', a: 'clearcont' }],
      sortm: [{ l: 'Trier de A à Z', a: 'sortasc' }, { l: 'Trier de Z à A', a: 'sortdesc' }, { l: 'Tri personnalisé...', a: 'sortdlg' }, { sep: 1 }, { l: 'Filtrer', a: 'filter' }, { l: 'Effacer le filtre', a: 'unfilter' }],
      findm: [{ l: 'Rechercher...', a: 'find' }, { l: 'Remplacer...', a: 'find' }, { l: 'Atteindre une cellule...', a: 'goto' }],
      scen: [{ l: 'Valeur cible...', a: 'goal' }],
      fin: fnItems('fin'), log: fnItems('log'), txt: fnItems('txt'), dat: fnItems('dat'), rech: fnItems('rech'), math: fnItems('math'), stat: fnItems('stat'), rec: fnItems('rec'),
      underm: [{ l: 'Souligné', a: 'underline' }], acctm: [{ l: 'F CFA', a: 'acct' }, { l: 'Euro', a: 'eurfmt' }], orientm: [],
      file: [{ l: 'Enregistrer', a: 'save' }, { l: 'Exporter la feuille en CSV', a: 'csv' }, { l: 'Informations sur le classeur', a: 'info' }],
    };
    let pop = null;
    function closePop() { if (pop) { pop.remove(); pop = null; } }
    function openPop(id, anchor) {
      const same = pop && pop.getAttribute('data-for') === id + ':' + (anchor.getAttribute('data-k') || ''); closePop(); if (same) return;
      const items = MENUS[id]; if (!items) return; pop = document.createElement('div'); pop.className = 'xl-pop' + (id === 'fill' || id === 'color' ? ' pal' : ''); pop.setAttribute('data-for', id + ':' + (anchor.getAttribute('data-k') || ''));
      const sw = items.filter(i => i.sw), oth = items.filter(i => !i.sw);
      pop.innerHTML = oth.map(i => i.sep ? '<hr>' : '<button class="xl-pi" data-a="' + i.a + '" data-v="' + esc(i.v === undefined ? '' : i.v) + '">' + esc(i.l) + '</button>').join('') + (sw.length ? '<div class="xl-sws">' + sw.map(i => '<button class="xl-swb" data-a="' + i.a + '" data-v="' + i.v + '" style="background:' + i.sw + '" title="' + i.sw + '"></button>').join('') + '</div>' : '');
      const R = anchor.getBoundingClientRect(), E = el.getBoundingClientRect(); pop.style.left = Math.max(2, Math.min(R.left - E.left, E.width - 230)) + 'px'; pop.style.top = (R.bottom - E.top + 1) + 'px'; el.appendChild(pop);
      pop.onmousedown = ev => ev.preventDefault();
      pop.onclick = ev => { const b = ev.target.closest('[data-a]'); if (!b) return; closePop(); runAction2(b.getAttribute('data-a'), b.getAttribute('data-v')); };
    }
    document.addEventListener('mousedown', e => { if (pop && !pop.contains(e.target) && !(e.target.closest && e.target.closest('[data-m],.xl-tabs'))) closePop(); });
    const ck = (a, label, on) => '<label class="xl-ck"><input type="checkbox" data-a="' + a + '"' + (on ? ' checked' : '') + '> ' + label + '</label>';
    function ribbon() {
      $('.xl-tabs').innerHTML = TABS.map(t => '<button class="xl-t' + (t[0] === tab ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>').join('') + '<button class="xl-share" data-a="share"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/></svg> Partager <svg viewBox="0 0 10 6" width="9" height="6"><path d="M1 1l4 4 4-4" fill="none" stroke="#fff" stroke-width="1.4"/></svg></button>';
      let h = '';
      const D = { dis: true };
      if (tab === 'accueil') h =
        grp('Presse-papiers', big('paste', 'Coller', 'paste', { m: 'paste' }) + col(row(sm('cut', 'cut', 'Couper (Ctrl+X)')) + row(sm('copy', 'copy', 'Copier (Ctrl+C)')) + row(sm('painter', 'brush', 'Reproduire la mise en forme')), 'r3')) +
        grp('Police', col(row(sel2('font', FONTS.map(f => [f, f]), 'Police', 132) + sel2('size', SIZES.map(s => [s, s]), 'Taille de police', 52) + sm('grow', '<b class="xl-tx">A<sup>&and;</sup></b>', 'Agrandir la police') + sm('shrink', '<b class="xl-tx sm">A<sup>&or;</sup></b>', 'Réduire la police')) +
          row(sm('bold', '<b class="xl-tx">G</b>', 'Gras (Ctrl+B)', { id: 'b' }) + sm('italic', '<i class="xl-tx">I</i>', 'Italique (Ctrl+I)', { id: 'i' }) + sm('underline', '<u class="xl-tx">S</u>', 'Souligné (Ctrl+U)', { id: 'u', m: 'underm' }) + '<span class="xl-sep"></span>' + sm('border', 'border', 'Bordures', { m: 'borders' }) + sm('fillm', 'fill', 'Couleur de remplissage', { m: 'fill' }) + sm('colorm', 'fcolor', 'Couleur de police', { m: 'color' })), 'r3 sp')) +
        grp('Alignement', col(row(sm('al-top', 'up', 'Aligner en haut', { id: 'vtop' }) + sm('al-mid', 'mid', 'Aligner au milieu', { id: 'vmid' }) + sm('al-bot', 'bot', 'Aligner en bas', { id: 'vbot' }) + '<span class="xl-sep"></span>' + sm('wrap', 'wrap', 'Renvoyer à la ligne automatiquement', { id: 'wrap' })) +
          row(sm('al-left', 'left', 'Aligner à gauche', { id: 'hleft' }) + sm('al-center', 'center', 'Centrer', { id: 'hcenter' }) + sm('al-right', 'right', 'Aligner à droite', { id: 'hright' }) + '<span class="xl-sep"></span>' + sm('merge', 'merge', 'Fusionner et centrer', { m: 'merge' })) +
          row(sm('ind-', 'indm', 'Réduire le retrait') + sm('ind+', 'indp', 'Augmenter le retrait') + '<span class="xl-sep"></span>' + sm('', 'orient', 'Orientation', { dis: true, m: 'orientm' })), 'r3')) +
        grp('Nombre', col(row(sel2('numfmt', FMTS.map(f => [f[0], f[1] || '']), 'Format de nombre', 150)) + row(sm('acct', 'acct', 'Format Comptabilité (F CFA)', { m: 'acctm' }) + sm('pct', 'pct', 'Style de pourcentage') + sm('thou', 'thou', 'Séparateur de milliers')) + row(sm('dec-', 'decm', 'Réduire les décimales') + sm('dec+', 'decp', 'Ajouter une décimale')), 'r3')) +
        grp('Styles', col(row(sm('cf', 'cf', 'Mise en forme conditionnelle', { label: 'Mise en forme conditionnelle', m: 'cfm', wide: true })) + row(sm('tablestyle', 'table', 'Mettre sous forme de tableau', { label: 'Mettre sous forme de tableau', m: 'tbl', wide: true })) + row(sm('cst', 'styles', 'Styles de cellules', { label: 'Styles de cellules', m: 'cst', wide: true })), 'r3')) +
        grp('Cellules', col(row(sm('insrow', 'ins', 'Insérer', { label: 'Insérer', m: 'insm', wide: true })) + row(sm('delrow', 'del', 'Supprimer', { label: 'Supprimer', m: 'delm', wide: true })) + row(sm('fmtx', 'fmt', 'Format', { label: 'Format', m: 'fmtm', wide: true })), 'r3')) +
        grp('Édition', col(row(sm('autosum', 'sigma', 'Somme automatique (Alt+=)', { m: 'sum' }) + sm('sortx', 'sortf', 'Trier et filtrer', { m: 'sortm' })) + row(sm('fillx', 'fillx', 'Recopier', { m: 'fillm' }) + sm('findx', 'search', 'Rechercher et sélectionner', { m: 'findm' })) + row(sm('clearx', 'eraser', 'Effacer', { m: 'clrm' })), 'r3')) +
        grp('Compléments', big('addins', 'Compléments', 'addin')) + '<button class="xl-collapse" data-a="collapse" title="Réduire le ruban">' + CAR.replace('xl-car', 'xl-car up') + '</button>';
      else if (tab === 'insertion') h = grp('Tableaux', big('pivot', 'Tableau croisé dynamique', 'pivot') + big('tablestyle', 'Tableau', 'table', { t: 'Tableau (style bleu)' }) ) + grp('Illustrations', big('', 'Images', 'gen', D) + big('', 'Formes', 'gen', D)) + grp('Graphiques', big('chart:col', 'Histogramme', 'chcol') + big('chart:bar', 'Barres', 'chbar') + big('chart:line', 'Courbes', 'chline') + big('chart:pie', 'Secteurs', 'chpie') + big('chart', 'Tous les graphiques', 'chcol')) + grp('Liens', big('', 'Lien', 'gen', D)) + grp('Texte', big('', 'Zone de texte', 'gen', D)) + grp('Feuilles', big('addsheet', 'Nouvelle feuille', 'sheet'));
      else if (tab === 'dessin') h = grp('Outils de dessin', big('', 'Sélectionner', 'gen', D) + big('', 'Stylo', 'gen', D) + big('', 'Surligneur', 'gen', D) + big('', 'Gomme', 'eraser', D)) + grp('Convertir', big('', 'Encre en forme', 'gen', D));
      else if (tab === 'miseenpage') h = grp('Thèmes', big('', 'Thèmes', 'gen', D)) + grp('Mise en page', big('', 'Marges', 'gen', D) + big('', 'Orientation', 'gen', D) + big('', 'Taille', 'gen', D) + big('', 'Zone d\'impression', 'gen', D)) + grp('Mise à l\'échelle', big('', 'Ajuster', 'gen', D)) + grp('Options de la feuille', col(row('<b class="xl-lb">Quadrillage</b>') + row(ck('grid', 'Afficher', !el.classList.contains('xl-nogrid'))) ) + col(row('<b class="xl-lb">En-têtes</b>') + row(ck('heads', 'Afficher', !el.classList.contains('xl-nohead')))));
      else if (tab === 'formules') h = grp('Bibliothèque de fonctions', big('insfn', 'Insérer une fonction', 'fx') + big('autosum', 'Somme automatique', 'sigma', { m: 'sum' }) + big('', 'Utilisées récemment', 'fx', { m: 'rec' }) + big('', 'Financier', 'acct', { m: 'fin' }) + big('', 'Logique', 'valid', { m: 'log' }) + big('', 'Texte', 'wrap', { m: 'txt' }) + big('', 'Date et heure', 'sheet', { m: 'dat' }) + big('', 'Recherche et référence', 'search', { m: 'rech' }) + big('', 'Maths et trigonométrie', 'sigma', { m: 'math' }) + big('', 'Autres fonctions', 'data', { m: 'stat' })) + grp('Noms définis', big('names', 'Gestionnaire de noms', 'tag') + big('defname', 'Définir un nom', 'tag')) + grp('Audit de formules', big('showf', showF ? 'Masquer les formules' : 'Afficher les formules', 'eye', { on: showF })) + grp('Calcul', big('recalc', 'Calculer maintenant', 'refresh') + big('', 'Options de calcul', 'gen', D));
      else if (tab === 'donnees') h = grp('Récupérer et transformer', big('', 'Obtenir des données', 'data', D) + big('', 'Actualiser tout', 'refresh', D)) + grp('Trier et filtrer', big('sortasc', 'Trier de A à Z', 'sortaz') + big('sortdesc', 'Trier de Z à A', 'sortza') + big('sortdlg', 'Trier', 'sortf') + big('filter', 'Filtrer', 'filter') + big('unfilter', 'Effacer', 'eraser') + big('', 'Avancé', 'filter', D)) + grp('Outils de données', big('ttc', 'Convertir', 'ttc') + big('dups', 'Supprimer les doublons', 'dedup') + big('valid', 'Validation des données', 'valid')) + grp('Prévisions', big('goal', 'Analyse de scénarios', 'goal', { m: 'scen' }) + big('', 'Feuille de prévision', 'chline', D)) + grp('Plan', big('', 'Grouper', 'gen', D) + big('', 'Sous-total', 'gen', D));
      else if (tab === 'revision') h = grp('Vérification', big('', 'Orthographe', 'help', D) + big('', 'Accessibilité', 'help', D)) + grp('Commentaires', big('', 'Nouveau commentaire', 'gen', D) + big('', 'Nouvelle note', 'gen', D)) + grp('Protéger', big('', 'Protéger la feuille', 'gen', D) + big('', 'Protéger le classeur', 'gen', D));
      else if (tab === 'affichage') h = grp('Affichage classeur', big('', 'Normal', 'sheet', { on: true }) + big('', 'Mise en page', 'sheet', D) + big('', 'Aperçu des sauts', 'sheet', D)) + grp('Afficher', col(row(ck('grid', 'Quadrillage', !el.classList.contains('xl-nogrid'))) + row(ck('heads', 'En-têtes', !el.classList.contains('xl-nohead'))) + row(ck('fbar', 'Barre de formule', !el.classList.contains('xl-nofbar'))))) + grp('Zoom', big('', 'Zoom', 'search', D) + big('', '100 %', 'search', D)) + grp('Fenêtre', big('', 'Figer les volets', 'gen', D) + big('', 'Nouvelle fenêtre', 'gen', D));
      else if (tab === 'aide') h = grp('Aide', big('help', 'Aide', 'help') + big('kbd', 'Raccourcis clavier', 'kbd') + big('', 'Contacter le support', 'help', D));
      else h = grp('Code', big('vba', 'Visual Basic', 'code') + big('macros', 'Macros', 'macro') + big('', 'Enregistrer une macro', 'macro', D) + big('', 'Références relatives', 'gen', D) + big('', 'Sécurité des macros', 'gen', D));
      $('.xl-ribbon').innerHTML = h; ribbonState();
    }
    function ribbonState() {
      const x = wb.cell(cur, act.r, act.c) || {}, st = x.st || {};
      const va = st.va || 'bot', ha = st.al || '';
      el.querySelectorAll('.xl-rb[data-id]').forEach(b => { const id = b.getAttribute('data-id'); let on; if (id === 'vtop') on = va === 'top'; else if (id === 'vmid') on = va === 'mid'; else if (id === 'vbot') on = va === 'bot'; else if (id === 'hleft') on = ha === 'left'; else if (id === 'hcenter') on = ha === 'center'; else if (id === 'hright') on = ha === 'right'; else on = !!st[id]; b.classList.toggle('on', on); });
      const f = el.querySelector('select[data-a=font]'); if (f) f.value = st.ff || FONTS[0]; const s = el.querySelector('select[data-a=size]'); if (s) s.value = String(st.size || 11); const n = el.querySelector('select[data-a=numfmt]'); if (n) n.value = x.fmt || '';
    }
    $('.xl-tabs').addEventListener('click', e => {
      if (e.target.closest('.xl-share')) { toast('Le partage n\'est pas disponible dans cet environnement d\'entraînement.'); return; }
      const t = e.target.closest('[data-t]'); if (!t) return; const id = t.getAttribute('data-t');
      if (id === 'fichier') { openPop('file', t); return; }
      closePop(); tab = id; ribbon();
    });
    function runAction(a, v) {
      if (opts.locked && !['copy', 'showf', 'vba'].includes(a)) { }
      switch (a) {
        case 'copy': doCopy(false); break; case 'cut': doCopy(true); break;
        case 'paste': if (clip) doPaste(clip.text); else if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(doPaste).catch(() => toast('Utilisez Ctrl+V pour coller.')); else toast('Utilisez Ctrl+V pour coller.'); break;
        case 'bold': toggleStyle('b'); break; case 'italic': toggleStyle('i'); break;
        case 'fill': styleSel({ fill: v || null }); break; case 'color': styleSel({ color: v || null }); break;
        case 'al-left': styleSel({ al: 'left' }); break; case 'al-center': styleSel({ al: 'center' }); break; case 'al-right': styleSel({ al: 'right' }); break;
        case 'numfmt': fmtSel(v || null); break; case 'dec+': decimals(1); break; case 'dec-': decimals(-1); break;
        case 'autosum': autosum(); break; case 'sortasc': quickSort(true); break; case 'sortdesc': quickSort(false); break;
        case 'sortdlg': { const g = region(); const heads = []; for (let c = g.c1; c <= g.c2; c++) heads.push(wb.display(cur, g.r1, c) || XL.colName(c)); modal('Trier', '<div class="xl-row"><label>Trier par</label><select id="s-c">' + heads.map((h, i) => '<option value="' + (g.c1 + i) + '">' + esc(h) + '</option>').join('') + '</select> <select id="s-o"><option value="1">Croissant (A &rarr; Z)</option><option value="0">Décroissant (Z &rarr; A)</option></select></div><div class="xl-row"><label><input type="checkbox" id="s-h" ' + (hasHeader(g) || g.r2 > g.r1 ? 'checked' : '') + '> Mes données ont des en-têtes</label></div>', () => sortRegion(g, +$('#s-c').value, $('#s-o').value === '1', $('#s-h').checked), 'Trier'); break; }
        case 'filter': openFilter(); break; case 'unfilter': clearFilter(); break;
        case 'cf': openCF(); break; case 'cfclear': clearCF(); break;
        case 'pivot': openPivot(); break; case 'chart': openChart(); break; case 'addsheet': { const s = wb.addSheet(); cur = s; sel = { r1: 1, c1: 1, r2: 1, c2: 1 }; act = { r: 1, c: 1 }; renderCharts(); syncBars(); repaint(); emit(); break; }
        case 'dups': removeDuplicates(); break; case 'ttc': textToColumns(); break; case 'valid': openValidation(); break; case 'goal': goalSeek(); break;
        case 'insfn': openFunctions(); break; case 'showf': showF = !showF; ribbon(); repaint(); break;
        case 'vba': { const b = $('.xl-vba'); if (b.hidden) { b.hidden = false; if (!b.firstChild) buildVba(); else if (cm) cm.refresh(); } else b.hidden = true; break; }
        case 'macros': { const ms = VBA.macros(vbaCode); if (!ms.length) { toast('Aucune macro dans l\'éditeur VBA.'); break; } const b = $('.xl-vba'); if (b.hidden) { b.hidden = false; if (!b.firstChild) buildVba(); } runVba(); break; }
      }
    }
    /* ---------- actions de l'interface Excel ---------- */
    const COLORS_TBL = { bleu: ['#1f4e79', '#ddebf7'], vert: ['#107c41', '#e2efda'], gris: ['#595959', '#ededed'] };
    const CSTYLES = { normal: {}, titre: { b: true, size: 16, color: '#1f3864' }, bon: { fill: '#c6efce', color: '#006100' }, mauvais: { fill: '#ffc7ce', color: '#9c0006' }, neutre: { fill: '#ffeb9c', color: '#9c5700' }, entree: { fill: '#ffcc99', color: '#3f3f76' }, total: { b: true, bd: { t: 1, b: 1, l: 0, r: 0 } } };
    let painter = null, lastFill = '#ffff00', lastColor = '#ff0000'; el.style.setProperty('--fillbar', '#ffff00'); el.style.setProperty('--colorbar', '#ff0000');
    function cellsRec(fn) { const b = selBounds(); record(regionCells(cur, b.r1, b.c1, b.r2, b.c2), () => { for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) fn(r, c, b); }); repaint(); }
    function doBorder(kind) { cellsRec((r, c, b) => { let e = null; if (kind === 'all') e = { t: 1, b: 1, l: 1, r: 1 }; else if (kind === 'outer') e = { t: r === b.r1 ? 1 : 0, b: r === b.r2 ? 1 : 0, l: c === b.c1 ? 1 : 0, r: c === b.c2 ? 1 : 0 }; else if (kind === 'bottom') e = { t: 0, b: r === b.r2 ? 1 : 0, l: 0, r: 0 }; else if (kind === 'top') e = { t: r === b.r1 ? 1 : 0, b: 0, l: 0, r: 0 }; wb.setStyle(cur, r, c, { st: { bd: e } }); }); }
    function mergeAt(r, c) { const m = cur.merges; if (!m) return null; for (const x of m) if (r >= x.r1 && r <= x.r2 && c >= x.c1 && c <= x.c2) return x; return null; }
    function doMerge() { const b = selBounds(); if (b.r1 === b.r2 && b.c1 === b.c2) { toast('Sélectionnez plusieurs cellules à fusionner.'); return; } cur.merges = (cur.merges || []).filter(x => x.r2 < b.r1 || x.r1 > b.r2 || x.c2 < b.c1 || x.c1 > b.c2); cur.merges.push({ r1: b.r1, c1: b.c1, r2: b.r2, c2: b.c2 }); styleSel({ al: 'center' }); }
    function doUnmerge() { const b = selBounds(); if (cur.merges) cur.merges = cur.merges.filter(x => x.r2 < b.r1 || x.r1 > b.r2 || x.c2 < b.c1 || x.c1 > b.c2); repaint(); }
    function doTable(k) { const g = region(); const [hc, bc] = COLORS_TBL[k] || COLORS_TBL.bleu; record(regionCells(cur, g.r1, g.c1, g.r2, g.c2), () => { for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) wb.setStyle(cur, r, c, { st: r === g.r1 ? { b: true, fill: hc, color: '#ffffff' } : { fill: (r - g.r1) % 2 ? bc : '#ffffff', b: false, color: null } }); }); repaint(); toast('Style de tableau appliqué à ' + XL.addr(g.r1, g.c1) + ':' + XL.addr(g.r2, g.c2) + '.'); }
    function fillDir(dir) { const b = selBounds(); record(regionCells(cur, b.r1, b.c1, b.r2, b.c2), () => { if (dir === 'v') { for (let c = b.c1; c <= b.c2; c++) { const sn = wb.snap(cur, b.r1, c); for (let r = b.r1 + 1; r <= b.r2; r++) { const k = sn ? Object.assign({}, sn) : null; if (k && k.f) k.f = XL.shiftRefs(k.f, r - b.r1, 0); wb.restore(cur, r, c, k); } } } else { for (let r = b.r1; r <= b.r2; r++) { const sn = wb.snap(cur, r, b.c1); for (let c = b.c1 + 1; c <= b.c2; c++) { const k = sn ? Object.assign({}, sn) : null; if (k && k.f) k.f = XL.shiftRefs(k.f, 0, c - b.c1); wb.restore(cur, r, c, k); } } } }); repaint(); syncBars(); }
    function clearKind(kind) { if (kind === 'cont') { clearSel(); return; } cellsRec((r, c) => { if (kind === 'all') wb.restore(cur, r, c, null); else { const x = wb.cell(cur, r, c); if (x) { x.st = undefined; x.fmt = null; wb.touch(); } } }); syncBars(); }
    function fixF(f, s, axis, at, n) {
      return f.split(/("[^"]*")/).map((seg, i) => i % 2 ? seg : seg.replace(/((?:'[^']+'|[A-Za-zÀ-ÿ_][\w.À-ÿ]*)!)?(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Za-z])/g, (m, sp, a1, cc, a2, rr) => {
        const target = sp ? sp.slice(0, -1).replace(/^'|'$/g, '') : s.name; if (target !== cur.name) return m;
        let c = XL.colNum(cc), r = +rr;
        if (axis === 'r') { if (n > 0) { if (r >= at) r += n; } else if (r >= at) r = Math.max(at, r + n); } else { if (n > 0) { if (c >= at) c += n; } else if (c >= at) c = Math.max(at, c + n); }
        return (sp || '') + a1 + XL.colName(c) + a2 + r;
      })).join('');
    }
    function shiftSheet(axis, at, n) {
      if (opts.locked) return;
      for (const s of wb.sheets) { for (const [k, x] of s.cells) if (x.f) { const nf = fixF(x.f, s, axis, at, n); if (nf !== x.f) { x.f = nf; try { x.ast = XL.parse(nf.slice(1)); } catch (e) { } } } }
      const old = [...cur.cells]; cur.cells.clear(); cur.maxR = 0; cur.maxC = 0;
      for (const [k, x] of old) { const r = Math.floor(k / 16384), c = k % 16384; let nr = r, nc = c; if (axis === 'r') { if (r >= at) { if (n < 0 && r < at - n) continue; nr = r + n; } } else if (c >= at) { if (n < 0 && c < at - n) continue; nc = c + n; } cur.cells.set(nr * 16384 + nc, x); if (nr > cur.maxR) cur.maxR = nr; if (nc > cur.maxC) cur.maxC = nc; }
      if (axis === 'c' && cur.colw) { const nw = {}; for (const kk of Object.keys(cur.colw)) { const c = +kk; if (c >= at) { if (n < 0 && c < at - n) continue; nw[c + n] = cur.colw[kk]; } else nw[c] = cur.colw[kk]; } cur.colw = nw; }
      if (cur.hidden && cur.hidden.size) cur.hidden.clear();
      undo = []; redo = []; wb.touch(); syncBars(); repaint(); emit();
    }
    function insDel(axis, n) { const b = selBounds(); const k = axis === 'r' ? b.r2 - b.r1 + 1 : b.c2 - b.c1 + 1; shiftSheet(axis, axis === 'r' ? b.r1 : b.c1, n * k); toast((n > 0 ? 'Insertion' : 'Suppression') + ' effectuée (l\'historique d\'annulation est réinitialisé).'); }
    function findDlg() {
      modal('Rechercher et remplacer', '<div class="xl-row"><label>Rechercher</label><input id="f-q" size="26"></div><div class="xl-row"><label>Remplacer par</label><input id="f-r" size="26"></div><div class="xl-row"><button class="xl-b" id="f-n">Suivant</button> <button class="xl-b" id="f-a">Remplacer tout</button> <span id="f-m" class="xl-hint"></span></div>', () => { }, 'Fermer');
      $('#f-q').focus(); let pos = { r: act.r, c: act.c };
      const hit = (r, c, q) => { const raw = wb.raw(cur, r, c), d = wb.display(cur, r, c); return String(raw).toLowerCase().includes(q) || String(d).toLowerCase().includes(q); };
      $('#f-n').onclick = () => { const q = $('#f-q').value.toLowerCase(); if (!q) return; const R = Math.max(cur.maxR, 1), C = Math.max(cur.maxC, 1); let r = pos.r, c = pos.c; for (let k = 0; k < R * C; k++) { c++; if (c > C) { c = 1; r++; } if (r > R) r = 1; if (hit(r, c, q)) { pos = { r, c }; setSel(r, c, r, c); $('#f-m').textContent = 'Trouvé en ' + XL.addr(r, c); return; } } $('#f-m').textContent = 'Aucune cellule trouvée.'; };
      $('#f-a').onclick = () => { const q = $('#f-q').value; if (!q) return; const rep = $('#f-r').value; let n = 0; const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'); record(regionCells(cur, 1, 1, Math.max(cur.maxR, 1), Math.max(cur.maxC, 1)), () => { for (let r = 1; r <= cur.maxR; r++) for (let c = 1; c <= cur.maxC; c++) { const raw = wb.raw(cur, r, c); re.lastIndex = 0; if (raw !== '' && re.test(String(raw))) { re.lastIndex = 0; wb.set(cur, r, c, String(raw).replace(re, rep)); n++; } } }); repaint(); syncBars(); $('#f-m').textContent = n + ' remplacement(s).'; };
    }
    function csvExport() { const rows = []; for (let r = 1; r <= cur.maxR; r++) { const line = []; for (let c = 1; c <= cur.maxC; c++) { const t = wb.display(cur, r, c); line.push(/[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t); } rows.push(line.join(';')); } const blob = new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = cur.name + '.csv'; document.body.appendChild(a); a.click(); a.remove(); }
    function namesDlg() { const ks = Object.keys(wb.names); modal('Gestionnaire de noms', ks.length ? '<table class="xl-tb"><tr><th>Nom</th><th>Fait référence à</th></tr>' + ks.map(k => '<tr><td>' + esc(k.toLowerCase()) + '</td><td>' + esc(wb.names[k]) + '</td></tr>').join('') + '</table>' : '<p>Aucun nom défini. Sélectionnez une plage puis utilisez « Définir un nom ».</p>', () => { }, 'Fermer'); }
    function defNameDlg() { const b = selBounds(); modal('Nouveau nom', '<div class="xl-row"><label>Nom</label><input id="n-n" size="22"></div><p class="xl-hint">Fait référence à la sélection : ' + XL.addr(b.r1, b.c1) + (b.r1 === b.r2 && b.c1 === b.c2 ? '' : ':' + XL.addr(b.r2, b.c2)) + '</p>', () => { const t = $('#n-n').value.trim(); if (!/^[A-Za-zÀ-ÿ_][\w.À-ÿ]*$/.test(t) || XL.parseAddr(t)) { toast('Nom invalide.'); return; } const ab = x => x.replace(/^([A-Z]+)(\d+)$/, '$$$1$$$2'); wb.define(t, cur.name + '!' + ab(XL.addr(b.r1, b.c1)) + (b.r1 === b.r2 && b.c1 === b.c2 ? '' : ':' + ab(XL.addr(b.r2, b.c2)))); emit(); toast('Nom « ' + t + ' » défini.'); }, 'OK'); }
    function runAction2(a, v) {
      if (a && a.indexOf('chart:') === 0) { openChart(a.slice(6)); return; }
      switch (a) {
        case 'font': styleSel({ ff: v }); break;
        case 'size': styleSel({ size: +v }); break;
        case 'grow': case 'shrink': { const s = +(((wb.cell(cur, act.r, act.c) || {}).st || {}).size || 11); let i = SIZES.indexOf(s); if (i < 0) i = SIZES.findIndex(x => x >= s); if (i < 0) i = 3; styleSel({ size: SIZES[Math.max(0, Math.min(SIZES.length - 1, i + (a === 'grow' ? 1 : -1)))] }); ribbonState(); break; }
        case 'underline': toggleStyle('u'); ribbonState(); break;
        case 'bold': case 'italic': runAction(a, v); ribbonState(); break;
        case 'wrap': toggleStyle('wrap'); ribbonState(); break;
        case 'border': doBorder(v || 'all'); break;
        case 'fill': case 'color': if (a === 'fill') { lastFill = v || null; el.style.setProperty('--fillbar', v || 'transparent'); styleSel({ fill: v || null }); } else { lastColor = v || null; el.style.setProperty('--colorbar', v || '#000000'); styleSel({ color: v || null }); } break;
        case 'fillm': styleSel({ fill: lastFill }); break; case 'colorm': styleSel({ color: lastColor }); break;
        case 'eurfmt': fmtSel('eur'); break;
        case 'collapse': el.classList.toggle('xl-rcol'); break;
        case 'al-top': styleSel({ va: 'top' }); break; case 'al-mid': styleSel({ va: 'mid' }); break; case 'al-bot': styleSel({ va: 'bot' }); break;
        case 'ind+': case 'ind-': { const n = +(((wb.cell(cur, act.r, act.c) || {}).st || {}).ind || 0); styleSel({ ind: Math.max(0, Math.min(8, n + (a === 'ind+' ? 1 : -1))), al: 'left' }); break; }
        case 'merge': doMerge(); break; case 'unmerge': doUnmerge(); break;
        case 'acct': fmtSel('cfa'); break; case 'pct': fmtSel('pct0'); break; case 'thou': fmtSel('sep0'); break;
        case 'numfmt': fmtSel(v || null); ribbonState(); break;
        case 'painter': if (!painter) { const x = wb.cell(cur, act.r, act.c) || {}; painter = { st: Object.assign({}, x.st || {}), fmt: x.fmt || null }; toast('Format copié : sélectionnez la plage de destination, puis cliquez de nouveau sur « Reproduire la mise en forme ».'); } else { const p = painter; painter = null; cellsRec((r, c) => { const x = wb.cell(cur, r, c, true); x.st = Object.assign({}, p.st); x.fmt = p.fmt; wb.touch(); }); } break;
        case 'tablestyle': doTable(v || 'bleu'); break;
        case 'cellstyle': { if (v === 'normal') cellsRec((r, c) => { const x = wb.cell(cur, r, c); if (x) { x.st = undefined; wb.touch(); } }); else if (CSTYLES[v]) styleSel(CSTYLES[v]); break; }
        case 'insrow': insDel('r', 1); break; case 'inscol': insDel('c', 1); break; case 'delrow': insDel('r', -1); break; case 'delcol': insDel('c', -1); break;
        case 'delsheet': if (wb.sheets.length > 1 && confirm('Supprimer la feuille « ' + cur.name + ' » ?')) { wb.removeSheet(cur.name); cur = wb.sheets[0]; syncBars(); repaint(); emit(); } else toast('Un classeur doit contenir au moins une feuille.'); break;
        case 'colwidth': { const w = prompt('Largeur de colonne (en pixels) pour la sélection :', cw(act.c)); if (w && +w >= 20) { cur.colw = cur.colw || {}; const b = selBounds(); for (let c = b.c1; c <= b.c2; c++) cur.colw[c] = Math.min(600, +w); repaint(); emit(); } break; }
        case 'autowidth': { const b = selBounds(); cur.colw = cur.colw || {}; for (let c = b.c1; c <= b.c2; c++) { let m = 6; for (let r = 1; r <= Math.min(cur.maxR, 2000); r++) { const t = wb.display(cur, r, c); if (t.length > m) m = t.length; } cur.colw[c] = Math.min(400, m * 7.5 + 16); } repaint(); emit(); break; }
        case 'rensheet': { const n = prompt('Nouveau nom de la feuille :', cur.name); if (n && n.trim() && !wb.sheet(n.trim())) { const old = cur.name; cur.name = n.trim(); wb.charts.forEach(c => { if (c.sheet === old) c.sheet = cur.name; }); wb.cf.forEach(c => { if (c.sheet === old) c.sheet = cur.name; }); wb.touch(); paintSheets(); repaint(); emit(); } break; }
        case 'autosum': autosum(v || 'SOMME'); break;
        case 'filldown': fillDir('v'); break; case 'fillright': fillDir('h'); break;
        case 'clearall': clearKind('all'); break; case 'clearfmt': clearKind('fmt'); break; case 'clearcont': clearKind('cont'); break;
        case 'find': findDlg(); break;
        case 'goto': { const t = prompt('Atteindre la cellule (ex. B12 ou A1:C9) :', ''); if (t) { nameBox.value = t; nameBox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); } break; }
        case 'insfnname': startEdit('=' + v + '('); editEl.focus(); break;
        case 'names': namesDlg(); break; case 'defname': defNameDlg(); break;
        case 'recalc': wb.touch(); repaint(); toast('Calcul terminé.'); break;
        case 'grid': el.classList.toggle('xl-nogrid', !(v === true || v === 'true')); ribbon(); break;
        case 'heads': el.classList.toggle('xl-nohead', !(v === true || v === 'true')); ribbon(); break;
        case 'fbar': el.classList.toggle('xl-nofbar', !(v === true || v === 'true')); ribbon(); break;
        case 'addins': modal('Compléments', '<p>Aucun complément n\'est installé dans cet environnement d\'entraînement. Les fonctionnalités standard d\'Excel sont disponibles dans les onglets du ruban.</p>', () => { }, 'Fermer'); break;
        case 'help': modal('Aide', '<p><b>Saisie</b> : cliquez sur une cellule et tapez ; Entrée valide, Échap annule, F2 modifie la cellule active.</p><p><b>Formules</b> : commencez par =. Les noms de fonctions peuvent être saisis en français (SOMME, SI, RECHERCHEV...) ; une liste d\'aide apparaît pendant la saisie.</p><p><b>Recopie</b> : glissez la poignée au coin de la cellule pour recopier ou prolonger une série.</p><p><b>VBA</b> : onglet Développeur, bouton Visual Basic.</p>', () => { }, 'Fermer'); break;
        case 'kbd': modal('Raccourcis clavier', '<table class="xl-tb"><tr><td>Ctrl+C / Ctrl+X / Ctrl+V</td><td>Copier / Couper / Coller</td></tr><tr><td>Ctrl+Z / Ctrl+Y</td><td>Annuler / Rétablir</td></tr><tr><td>Ctrl+B / Ctrl+I / Ctrl+U</td><td>Gras / Italique / Souligné</td></tr><tr><td>Alt+=</td><td>Somme automatique</td></tr><tr><td>F2</td><td>Modifier la cellule</td></tr><tr><td>Ctrl+Flèches</td><td>Aller au bord de la plage</td></tr><tr><td>Ctrl+A</td><td>Tout sélectionner</td></tr></table>', () => { }, 'Fermer'); break;
        case 'save': toast('Classeur enregistré dans votre session de travail.'); break;
        case 'csv': csvExport(); break;
        case 'info': modal('Informations', '<p>Classeur : ' + wb.sheets.length + ' feuille(s) ; feuille active « ' + esc(cur.name) + ' » : ' + cur.maxR + ' ligne(s) et ' + cur.maxC + ' colonne(s) utilisées.</p>', () => { }, 'Fermer'); break;
        case 'share': break;
        case 'undo': doUndo(); break; case 'redo': doRedo(); break;
        default: runAction(a, v);
      }
    }
    $('.xl-ribbon').addEventListener('click', e => {
      const d = e.target.closest('[data-dis]'); if (d) { toast('Cette commande n\'est pas disponible dans cet environnement d\'entraînement.'); return; }
      const m = e.target.closest('[data-m]'); if (m) { e.preventDefault(); openPop(m.getAttribute('data-m'), m); return; }
      const b = e.target.closest('button[data-a]'); if (b) { closePop(); runAction2(b.getAttribute('data-a'), b.getAttribute('data-v')); }
    });
    $('.xl-ribbon').addEventListener('change', e => { const s = e.target.closest('select[data-a]'); if (s) { runAction2(s.getAttribute('data-a'), s.value); body.focus(); return; } const c = e.target.closest('input[type=checkbox][data-a]'); if (c) runAction2(c.getAttribute('data-a'), c.checked); });
    $('.xl-tbar').addEventListener('click', e => { if (e.target.closest('.xl-search')) { openFunctions(); return; } const b = e.target.closest('[data-a]'); if (b) runAction2(b.getAttribute('data-a')); });
    $('.xl-fcancel').addEventListener('click', () => { if (editing) editEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    $('.xl-fexp').addEventListener('click', () => el.classList.toggle('xl-fexpand'));
    $('.xl-fok').addEventListener('click', () => { if (editing) commitIfEditing(); body.focus(); });

    /* ---------- API ---------- */
    function load(json) { const w = XL.Workbook.fromJSON(json); wb.sheets = w.sheets; wb.names = w.names; wb.charts = w.charts; wb.cf = w.cf; wb.validations = w.validations; wb.pivots = w.pivots; wb.touch(); cur = wb.sheets[0]; sel = { r1: 1, c1: 1, r2: 1, c2: 1 }; act = { r: 1, c: 1 }; undo = []; redo = []; rowsExtra = 0; body.scrollTop = 0; body.scrollLeft = 0; renderCharts(); syncBars(); repaint(); }
    const api = {
      wb, el, repaint, load, toJSON: () => wb.toJSON(), setVba, getVba: () => (cm ? cm.getValue() : ($('.xl-vta') ? $('.xl-vta').value : vbaCode)), runVba,
      get current() { return cur; }, select: (a) => { const p = XL.parseAddr(a); if (p) setSel(p.r, p.c, p.r, p.c); }, openVba: () => { const b = $('.xl-vba'); if (b.hidden) runAction('vba'); },
      undo: doUndo, redo: doRedo, focus: () => body.focus(), toast,
      switchSheet(name) { const s = wb.sheet(name); if (s) { cur = s; renderCharts(); syncBars(); repaint(); } },
    };
    const fitW = () => el.classList.toggle('xl-narrow', el.clientWidth < 1180); fitW(); if (window.ResizeObserver) new ResizeObserver(fitW).observe(el); window.addEventListener('resize', fitW);
    ribbon(); paintSheets(); renderCharts(); syncBars(); paint(); window.addEventListener('resize', repaint);
    if (opts.vbaOpen) { runAction('vba'); }
    return api;
  }
  root.XLUI = { mount };
})(typeof window !== 'undefined' ? window : globalThis);
