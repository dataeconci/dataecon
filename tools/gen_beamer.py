#!/usr/bin/env python3
"""Génère un paquet Beamer (.tex) par cours à partir de app/data/lessons/<outil>_<niveau>.json."""
import json, re, sys, os, glob
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOMS = {'python': 'Python', 'r': 'R', 'sql': 'SQL', 'tableau': 'Tableau', 'powerbi': 'Power BI', 'smartpls': 'SmartPLS', 'excel': 'Excel'}
NIV = {'debutant': 'Débutant', 'intermediaire': 'Intermédiaire', 'avance': 'Avancé'}
SYM = {'→': r'$\rightarrow$', '←': r'$\leftarrow$', '≥': r'$\geq$', '≤': r'$\leq$', '≠': r'$\neq$', '×': r'$\times$', '≈': r'$\approx$',
       '–': '--', '—': '---', '’': "'", '‘': "'", '“': '``', '”': "''", '…': r'\ldots{}', '\u00a0': '~', '\u202f': '~', '²': r'$^2$', '³': r'$^3$',
       'β': r'$\beta$', 'α': r'$\alpha$', 'σ': r'$\sigma$', 'μ': r'$\mu$', 'ρ': r'$\rho$', 'λ': r'$\lambda$', 'ε': r'$\varepsilon$', '∑': r'$\sum$', '√': r'$\sqrt{}$',
       '€': 'EUR', '•': r'$\bullet$', '✓': 'ok', '✔': 'ok', 'œ': r'\oe{}', 'Œ': r'\OE{}', '°': r'$^\circ$', '±': r'$\pm$', '÷': r'$\div$', '∈': r'$\in$', 'π': r'$\pi$', 'Δ': r'$\Delta$', 'θ': r'$\theta$', 'χ': r'$\chi$', 'γ': r'$\gamma$', 'η': r'$\eta$', 'τ': r'$\tau$', 'ω': r'$\omega$', 'φ': r'$\varphi$'}

def esc(t):
    out = []
    for ch in t:
        if ch in SYM: out.append(SYM[ch]); continue
        m = {'\\': r'\textbackslash{}', '&': r'\&', '%': r'\%', '$': r'\$', '#': r'\#', '_': r'\_', '{': r'\{', '}': r'\}', '~': r'\textasciitilde{}', '^': r'\textasciicircum{}', '<': r'\textless{}', '>': r'\textgreater{}', '|': r'\textbar{}'}
        if ch in m: out.append(m[ch])
        elif ord(ch) < 0x250 or ch in '\n ': out.append(ch)
        else: out.append('?')
    return ''.join(out)

def inline(t):
    parts = re.split(r'(`[^`]+`)', t)
    res = []
    for p in parts:
        if p.startswith('`') and p.endswith('`') and len(p) > 2:
            res.append(r'\texttt{' + esc(p[1:-1]) + '}')
        else:
            q = esc(p)
            q = re.sub(r'\*\*(.+?)\*\*', r'\\textbf{\1}', q)
            q = re.sub(r'(?<!\w)\*(?!\s)(.+?)(?<!\s)\*(?!\w)', r'\\emph{\1}', q)
            res.append(q)
    return ''.join(res)

def blocs(texte):
    """Découpe l'explication en blocs (paragraphes ou listes)."""
    out = []
    for para in re.split(r'\n\s*\n', texte.strip()):
        lines = [l for l in para.split('\n') if l.strip()]
        if lines and all(re.match(r'\s*([-*•]|\d+[.)])\s+', l) for l in lines):
            out.append(('liste', [re.sub(r'^\s*([-*•]|\d+[.)])\s+', '', l) for l in lines]))
        else:
            out.append(('para', ' '.join(l.strip() for l in lines)))
    return out

def poids(b):
    return len(b[1]) if b[0] == 'para' else sum(len(x) + 25 for x in b[1])

def pages_texte(texte, limite=720):
    pages, cur, n = [], [], 0
    for b in blocs(texte):
        w = poids(b)
        if cur and n + w > limite:
            pages.append(cur); cur, n = [], 0
        cur.append(b); n += w
    if cur: pages.append(cur)
    return pages

def rend(bs):
    s = []
    for b in bs:
        if b[0] == 'para': s.append(inline(b[1]) + '\n\n')
        else: s.append('\\begin{itemize}\n' + ''.join('\\item ' + inline(x) + '\n' for x in b[1]) + '\\end{itemize}\n')
    return ''.join(s)

def code_frame(titre, code, lang):
    lignes = code.strip('\n').split('\n')
    lignes = [l[:105] for l in lignes][:15]
    corps = '\n'.join(lignes)
    import unicodedata
    def ok(ch):
        if ch in 'éèàêçùîôÉ' or ord(ch) < 128: return ch
        r = {'→': '->', '←': '<-', '≥': '>=', '≤': '<=', '≠': '!=', '²': '^2', '·': '.', '×': 'x', '–': '-', '—': '-', '’': "'", '“': '"', '”': '"', '…': '...', '\u00a0': ' '}.get(ch)
        if r is not None: return r
        return unicodedata.normalize('NFKD', ch).encode('ascii', 'ignore').decode() or '?'
    corps = ''.join(ok(ch) for ch in corps)
    corps = corps.replace('\\end{lstlisting}', '')
    return '\\begin{frame}[fragile]{%s}\n\\begin{lstlisting}\n%s\n\\end{lstlisting}\n\\end{frame}\n' % (titre, corps)

def titre_court(t, n=62):
    t = re.sub(r'\s+', ' ', t).strip()
    return esc(t if len(t) <= n else t[:n - 1].rstrip() + '...')

def deck(outil, niveau):
    d = json.load(open(os.path.join(ROOT, 'app/data/lessons/%s_%s.json' % (outil, niveau)), encoding='utf-8'))
    nom, niv = NOMS[outil], NIV[niveau]
    s = ['\\documentclass[aspectratio=169,11pt]{beamer}', '\\input{dataecon_preamble.tex}',
         '\\title{%s}\\subtitle{Niveau : %s}' % (esc(d.get('titre', nom + ' ' + niv)), esc(niv)), '\\begin{document}',
         '\\begin{frame}[plain]\\titlepage\\end{frame}']
    desc = d.get('description', '')
    s.append('\\begin{frame}{Présentation du cours}\n\\small ' + inline(desc) + '\n\n\\vspace{4mm}\\objectifs{%d notions, chacune suivie d\'un exercice pratique corrigé automatiquement sur la plateforme.}\n\\end{frame}' % len(d['concepts']))
    # plan en deux colonnes
    tit = [c['titre'] for c in d['concepts']]
    half = (len(tit) + 1) // 2
    def col(lst, off): return '\\begin{enumerate}\\setcounter{enumi}{%d}\\footnotesize\n' % off + ''.join('\\item ' + titre_court(x, 46) + '\n' for x in lst) + '\\end{enumerate}'
    s.append('\\begin{frame}{Plan du cours}\n\\begin{columns}[T]\\column{.5\\textwidth}' + col(tit[:half], 0) + '\\column{.5\\textwidth}' + col(tit[half:], half) + '\\end{columns}\n\\end{frame}')
    lang = 'VBA' if outil == 'excel' else nom
    for i, c in enumerate(d['concepts'], 1):
        t = '%d. %s' % (i, c['titre'])
        pgs = pages_texte(c.get('explication', ''), 900)
        for k, pg in enumerate(pgs, 1):
            suf = '' if len(pgs) == 1 else ' (%d/%d)' % (k, len(pgs))
            tete = ('\\objectifs{%s}\n' % inline(c.get('objectif', ''))) if k == 1 and c.get('objectif') else ''
            s.append('\\begin{frame}{%s}\n%s\\normalsize\n%s\\end{frame}' % (titre_court(t, 60 - len(suf)) + suf, tete, rend(pg)))
        if c.get('code_exemple'):
            s.append(code_frame(titre_court('Exemple : ' + c['titre'], 62), c['code_exemple'], lang))
        ex = c.get('exercice') or {}
        if ex.get('enonce'):
            body = '\\begin{block}{Exercice pratique}\\normalsize ' + inline(ex['enonce'][:620]) + '\\end{block}'
            if ex.get('indice'): body += '\n\\begin{exampleblock}{Indice}\\normalsize ' + inline(ex['indice'][:300]) + '\\end{exampleblock}'
            if c.get('question_reflexion'): body += '\n\\retenir{%s}' % inline(c['question_reflexion'][:400])
            s.append('\\begin{frame}{%s}\n' % titre_court('Pratique : ' + c['titre'], 60) + body + '\n\\end{frame}')
    s.append('\\sectionframe{}{Fin du cours}')
    s.append('\\begin{frame}{Pour aller plus loin}\n\\objectifs{Pratiquez chaque notion dans l\'environnement interactif de DataEcon.Ci, puis passez l\'examen pour obtenir votre certificat.}\n\\end{frame}')
    s.append('\\end{document}')
    out = os.path.join(ROOT, 'beamer/decks/%s_%s.tex' % (outil, niveau))
    open(out, 'w', encoding='utf-8').write('\n'.join(s))
    return out

if __name__ == '__main__':
    cibles = sys.argv[1:] or [os.path.basename(f)[:-5] for f in sorted(glob.glob(os.path.join(ROOT, 'app/data/lessons/*.json')))]
    for c in cibles:
        o, n = c.split('_'); print(deck(o, n))
