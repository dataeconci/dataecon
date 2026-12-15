# -*- coding: utf-8 -*-
"""Fusionne un lot de questions dans app/data/exams/<outil>_<niveau>.json après validation.
Usage : python3 merge_exam.py <outil>_<niveau> lot.json
lot.json = {"questions": [...nouveaux QCM...], "ouvertes": [...questions rédigées...]}
Idempotent : les ids déjà présents sont remplacés."""
import json, os, sys
D = os.path.join(os.path.dirname(__file__), '..', 'app', 'data', 'exams')


def check(lot):
    err = []
    for q in lot.get('questions', []):
        if not (isinstance(q.get('id'), str) and q['id'].startswith('q') and q.get('question') and q.get('theme') and q.get('explication')): err.append(('qcm champs', q.get('id')))
        o = q.get('options', [])
        if len(o) != 4 or len(set(map(str, o))) != 4: err.append(('qcm options', q.get('id')))
        if not isinstance(q.get('correct'), int) or not 0 <= q['correct'] < 4: err.append(('qcm correct', q.get('id')))
        q.setdefault('code', '')
    for q in lot.get('ouvertes', []):
        if not (isinstance(q.get('id'), str) and q['id'].startswith('o') and q.get('question') and q.get('theme') and len(q.get('modele', '')) > 40): err.append(('ouverte champs', q.get('id')))
        mk = q.get('mots_cles', [])
        if not (3 <= len(mk) <= 7) or not all(isinstance(g, str) and g.strip() for g in mk): err.append(('ouverte mots_cles', q.get('id')))
    return err


if __name__ == '__main__':
    key, lot_path = sys.argv[1], sys.argv[2]
    lot = json.load(open(lot_path, encoding='utf-8'))
    err = check(lot)
    if err: raise SystemExit('Erreurs : %s' % err[:10])
    path = os.path.join(D, key + '.json'); d = json.load(open(path, encoding='utf-8'))
    for champ in ('questions', 'ouvertes'):
        cur = {q['id']: q for q in d.get(champ, [])}
        for q in lot.get(champ, []): cur[q['id']] = q
        d[champ] = list(cur.values())
    json.dump(d, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(key, 'QCM', len(d['questions']), 'ouvertes', len(d['ouvertes']))
