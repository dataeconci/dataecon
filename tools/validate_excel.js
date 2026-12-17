// Valide les leçons Excel : l'état initial ne doit pas passer, la solution doit passer.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'app');
const XL = require(path.join(root, 'static/js/xl_engine.js'));
const C = require(path.join(root, 'static/js/xl_check.js'));
const csv = name => { const p = path.join(root, 'static/data', name + '.csv'); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
const files = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(path.join(root, 'data/lessons')).filter(f => /^excel_/.test(f)).map(f => path.join(root, 'data/lessons', f));
let bad = 0, total = 0;
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8')); console.log('== ' + path.basename(f) + ' : ' + d.concepts.length + ' concepts');
  for (const c of d.concepts) {
    total++; const ex = c.exercice || {}; const errs = [];
    for (const k of ['id', 'titre', 'objectif', 'explication']) if (!c[k]) errs.push('champ manquant ' + k);
    for (const k of ['enonce', 'indice', 'solution_attendue']) if (!ex[k]) errs.push('exercice.' + k + ' manquant');
    if (!ex.verif || !ex.verif.length) errs.push('verif manquante');
    if (!ex.solution) errs.push('solution manquante');
    if (!errs.length) {
      try {
        const wb0 = C.buildWorkbook(ex.classeur || {}, csv);
        const r0 = C.verify(wb0, ex.verif, {});
        if (r0.ok && !(ex.verif.every(v => v.type === 'vba'))) errs.push('l\'état initial valide déjà l\'exercice');
        const wb = C.buildWorkbook(ex.classeur || {}, csv); const ctx = C.applySolution(wb, ex.solution, {});
        const r = C.verify(wb, ex.verif, ctx);
        if (!r.ok) errs.push('la solution échoue : ' + r.messages.join(' | '));
        if (ex.solution.vba && ctx.lastVba && !ctx.lastVba.ok) errs.push('VBA solution en erreur : ' + ctx.lastVba.error);
      } catch (e) { errs.push('exception ' + e.message); }
    }
    if (errs.length) { bad++; console.log('  ECHEC ' + c.id + ' : ' + errs.join(' ; ')); }
  }
}
console.log(bad ? bad + ' / ' + total + ' concepts en échec' : 'TOUS LES ' + total + ' CONCEPTS VALIDES');
process.exit(bad ? 1 : 0);
