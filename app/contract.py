"""Contrat de prestation de services et d'accès à la plateforme - offre Entreprise (PDF, 6 pages maximum)."""
import io
import os
from datetime import date

from flask import send_file, request, abort
from flask_login import login_required, current_user
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import cm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_JUSTIFY, TA_CENTER
from reportlab.platypus import (Flowable, PageBreak, BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table, TableStyle,
                                Image, KeepTogether, FrameBreak)

NAVY = colors.HexColor('#0b2a4a')
STEEL = colors.HexColor('#1f5f99')
GOLD = colors.HexColor('#c2a15a')
IMG = os.path.join(os.path.dirname(__file__), 'static', 'images')

SIGNATAIRE = os.environ.get('CONTRACT_SIGNATORY', 'Innocent GAN KADOH')
FONCTION = os.environ.get('CONTRACT_SIGNATORY_TITLE', 'Directeur Général (CEO)')
LIGNE = '.' * 38


def _styles():
    base = ParagraphStyle('b', fontName='Helvetica', fontSize=10.4, leading=14.2, alignment=TA_JUSTIFY, spaceAfter=3.5)
    return {
        'b': base,
        'h': ParagraphStyle('h', parent=base, fontName='Helvetica-Bold', fontSize=11, textColor=NAVY, spaceBefore=8, spaceAfter=3, alignment=0),
        'title': ParagraphStyle('t', parent=base, fontName='Helvetica-Bold', fontSize=14.5, leading=18, textColor=NAVY, alignment=TA_CENTER, spaceAfter=2),
        'sub': ParagraphStyle('s', parent=base, fontSize=9.5, textColor=STEEL, alignment=TA_CENTER, spaceAfter=6),
        'small': ParagraphStyle('sm', parent=base, fontSize=9.2, leading=12, alignment=0, textColor=colors.HexColor('#334155')),
        'c': ParagraphStyle('c', parent=base, alignment=TA_CENTER),
    }


def _articles(S):
    h, b = S['h'], S['b']
    A = []
    cnt = [0]

    def art(t, *paras):
        if t.startswith('Article'):
            cnt[0] += 1
            t = 'Article %d - %s' % (cnt[0], t.split(' - ', 1)[1])
        A.append(Paragraph(t, h))
        for p in paras:
            A.append(Paragraph(p, b))

    art("Préambule",
        "DataEcon.Ci est une plateforme de formation en économétrie et d'analyse de données qui propose aux entreprises un espace de travail "
        "collaboratif (formulaires, tableaux de bord interactifs, salle de formation, messagerie, tâches, documents) ainsi que des prestations "
        "de formation, d'analyse de données et de consulting. Le Client souhaite bénéficier de ces services dans les conditions ci-après.")
    art("Article 1 - Objet",
        "Le présent contrat définit les conditions dans lesquelles DataEcon.Ci fournit au Client l'accès à l'Espace entreprise de la plateforme et "
        "les prestations associées. Il complète les Conditions d'utilisation et la Politique de confidentialité publiées sur le site, que le Client déclare avoir lues. "
        "En cas de contradiction, le présent contrat prévaut.")
    art("Article 2 - Services",
        "<b>2.1 Espace entreprise.</b> Création d'un espace propre au Client, gestion d'une équipe avec rôles (propriétaire, administrateur, membre), "
        "création de formulaires et collecte de réponses, import de données (CSV, Excel), tableaux de bord interactifs, tâches, partage de documents, annonces et messagerie avec DataEcon.Ci.<br/>"
        "<b>2.2 Formation.</b> Salle de formation en ligne, parcours assignés à l'équipe avec suivi de progression, sessions planifiées, certificats délivrés après examen.<br/>"
        "<b>2.3 Analyse de données et consulting.</b> Prestations ponctuelles sur demande, précisées par un devis ou un bon de commande signé indiquant le périmètre, les livrables, les délais et le prix.")
    art("Article 3 - Durée",
        "Le contrat prend effet à la date de dernière signature pour une durée de douze (12) mois. Il se renouvelle par tacite reconduction pour des périodes identiques, "
        "sauf dénonciation par écrit (courriel avec accusé de réception) au moins trente (30) jours avant l'échéance.")
    art("Article 4 - Conditions financières",
        "L'accès de base à l'Espace entreprise est fourni selon l'offre en vigueur au jour de la signature. Les prestations de l'article 2.3 et les formations sur mesure "
        "sont facturées selon le devis accepté. Les paiements s'effectuent par Wave ou virement dans un délai de trente (30) jours à compter de la facture. "
        "Les certificats sont soumis aux frais indiqués sur la plateforme au moment de la demande. Tout retard de paiement, après mise en demeure restée sans effet pendant "
        "huit (8) jours, peut entraîner la suspension des services et des pénalités de 1 % par mois de retard. Les prix s'entendent hors taxes éventuelles.")
    art("Article 5 - Obligations de DataEcon.Ci",
        "DataEcon.Ci s'engage à fournir les services avec diligence et selon les règles de l'art (obligation de moyens), à assurer un support par la messagerie intégrée, "
        "à sauvegarder régulièrement les données, à isoler les données de chaque entreprise et à informer le Client de toute interruption planifiée. "
        "La plateforme est accessible en continu sous réserve des opérations de maintenance et des aléas techniques.")
    art("Article 6 - Obligations du Client",
        "Le Client désigne ses utilisateurs autorisés, reste responsable de leurs actes et de la confidentialité de leurs identifiants, fournit des informations exactes et "
        "s'interdit tout usage illicite, toute tentative d'accès aux données d'autres clients et toute revente des contenus. Il garantit que les données qu'il importe "
        "ou collecte via les formulaires sont licites et qu'il a informé les personnes concernées de leur traitement et, lorsque la loi l'exige, recueilli leur consentement.")
    art("Article 7 - Données et protection des données personnelles",
        "Le Client demeure propriétaire de ses données. DataEcon.Ci les traite uniquement pour fournir les services, sur instruction du Client, et ne les vend ni ne les cède. "
        "Les données de l'Espace entreprise sont accessibles aux seuls membres de l'entreprise et, pour les besoins du service demandé, à l'équipe DataEcon.Ci. "
        "Les bases importées pour une analyse ponctuelle sont supprimées après la remise du rapport ; les autres données sont conservées pendant la durée du contrat puis supprimées "
        "dans un délai de trente (30) jours après son terme, le Client pouvant en demander l'export préalable. Chaque partie respecte la loi ivoirienne n° 2013-450 du 19 juin 2013 relative "
        "à la protection des données à caractère personnel. DataEcon.Ci notifie sans délai excessif toute violation de données affectant le Client et prend les mesures de sécurité appropriées.")
    art("Article 0 - Sous-traitance",
        "DataEcon.Ci peut recourir à des prestataires techniques (hébergement, envoi de courriels, sauvegarde) strictement nécessaires au service. Ils sont tenus à des obligations de confidentialité "
        "et de sécurité au moins équivalentes à celles du présent contrat. DataEcon.Ci reste responsable à l'égard du Client de l'exécution des services sous-traités.")
    art("Article 0 - Formation et certificats",
        "Les formations suivies par les membres de l'équipe donnent lieu à un suivi de progression visible des administrateurs de l'Espace entreprise. Un certificat n'est délivré qu'après réussite à l'examen du cours, "
        "dans le respect des règles de la plateforme (deux tentatives, puis un délai d'un mois après deux échecs). Chaque certificat est vérifiable en ligne par son code.")
    art("Article 0 - Suspension",
        "DataEcon.Ci peut suspendre immédiatement un accès en cas d'usage frauduleux, de menace pour la sécurité de la plateforme ou de violation des Conditions d'utilisation, après en avoir informé le Client dès que possible. "
        "La suspension prend fin dès que la cause a disparu.")
    art("Article 8 - Propriété intellectuelle",
        "La plateforme, les cours, exercices, modèles, logiciels, marques et logos restent la propriété exclusive de DataEcon.Ci. Le Client bénéficie d'un droit d'usage personnel, "
        "non exclusif et non transférable, pour la durée du contrat. Les rapports et livrables remis au Client peuvent être utilisés librement pour ses besoins internes ; "
        "leur diffusion à des tiers sous le nom de DataEcon.Ci requiert un accord écrit.")
    art("Article 0 - Références commerciales",
        "Sauf refus écrit du Client, DataEcon.Ci peut mentionner le nom et le logo du Client comme référence. Le Client peut retirer cet accord à tout moment par simple courriel.")
    art("Article 9 - Confidentialité",
        "Chaque partie garde confidentielles les informations non publiques reçues de l'autre et ne les utilise que pour l'exécution du contrat. Cette obligation dure cinq (5) ans après la fin du contrat. "
        "Elle ne s'applique pas aux informations publiques ou dont la loi ou une autorité impose la communication.")
    art("Article 10 - Responsabilité",
        "DataEcon.Ci ne répond que des dommages directs résultant d'un manquement prouvé à ses obligations, dans la limite des sommes effectivement payées par le Client au cours des douze (12) "
        "derniers mois. Elle n'est pas responsable des dommages indirects (perte d'exploitation, de clientèle ou d'image), ni des décisions prises par le Client sur la base des analyses fournies, "
        "qui sont une aide à la décision. Aucune partie n'est responsable d'un retard ou d'une inexécution dus à un cas de force majeure.")
    art("Article 11 - Résiliation",
        "En cas de manquement grave d'une partie non réparé quinze (15) jours après mise en demeure par écrit, l'autre partie peut résilier le contrat de plein droit, sans préjudice de dommages-intérêts. "
        "À la fin du contrat, l'accès à l'Espace entreprise est fermé et l'article 7 s'applique. Les sommes dues pour les prestations réalisées restent exigibles.")
    art("Article 12 - Dispositions générales",
        "Le contrat constitue l'accord complet des parties. Toute modification fait l'objet d'un avenant écrit signé. Il ne peut être cédé sans accord écrit préalable. "
        "Si une clause est déclarée nulle, les autres restent applicables. Les notifications se font par courriel aux adresses indiquées ci-dessous.")
    art("Article 13 - Droit applicable et litiges",
        "Le contrat est soumis au droit ivoirien. Les parties recherchent d'abord une solution amiable dans un délai de trente (30) jours à compter de la notification du différend. "
        "À défaut, les juridictions compétentes de Côte d'Ivoire sont seules compétentes.")
    art("Article 0 - Annexes",
        "Les annexes font partie intégrante du contrat : Annexe 1 (Conditions particulières) et Annexe 2 (Niveau de service, sécurité et réversibilité).")
    return A


def _annexes(S, W):
    h, b, sm = S['h'], S['b'], S['small']
    out = [PageBreak(), Paragraph("ANNEXE 1 - CONDITIONS PARTICULIÈRES", S['title']), Paragraph("À compléter et à signer par les deux parties", S['sub'])]
    rows = [
        ("Services souscrits", "[   ] Espace entreprise (équipe, formulaires, données, tableaux de bord, tâches, documents)<br/>"
                               "[   ] Salle de formation en ligne et suivi de l'équipe<br/>[   ] Formation sur mesure<br/>"
                               "[   ] Analyse de données<br/>[   ] Consulting"),
        ("Nombre d'utilisateurs prévus", LIGNE),
        ("Date de début des services", "____ / ____ / ________"),
        ("Durée initiale", "12 mois, renouvelable (article 3)"),
        ("Montant des prestations (FCFA, hors taxes)", LIGNE),
        ("Périodicité et modalités de paiement", "[   ] Paiement unique   [   ] Mensuel   [   ] Trimestriel<br/>[   ] Wave   [   ] Virement bancaire"),
        ("Interlocuteur du Client (nom, fonction, courriel)", LIGNE + "<br/>" + LIGNE),
        ("Interlocuteur de DataEcon.Ci", "%s - dataeconci@gmail.com" % SIGNATAIRE),
        ("Objectifs et livrables attendus", LIGNE + "<br/>" + LIGNE + "<br/>" + LIGNE),
        ("Stipulations particulières", LIGNE + "<br/>" + LIGNE),
    ]
    t = Table([[Paragraph("<b>%s</b>" % a, sm), Paragraph(c, sm)] for a, c in rows], colWidths=[5.6 * cm, W - 3.6 * cm - 5.6 * cm])
    t.setStyle(TableStyle([('BOX', (0, 0), (-1, -1), .6, colors.HexColor('#cbd5e1')), ('INNERGRID', (0, 0), (-1, -1), .3, colors.HexColor('#e2e8f0')),
                           ('BACKGROUND', (0, 0), (0, -1), colors.HexColor('#f1f5f9')), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                           ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5)]))
    out += [t, Spacer(1, 10), Paragraph("ANNEXE 2 - NIVEAU DE SERVICE, SÉCURITÉ ET RÉVERSIBILITÉ", S['title']), Spacer(1, 4)]
    for ttl, txt in [
        ("1. Support", "Le support est assuré par la messagerie intégrée à l'Espace entreprise et par courriel, les jours ouvrés. DataEcon.Ci s'efforce de répondre à toute demande dans un délai de deux (2) jours ouvrés."),
        ("2. Disponibilité et maintenance", "Les opérations de maintenance sont planifiées et annoncées dans l'Espace entreprise lorsqu'elles entraînent une interruption. DataEcon.Ci met en oeuvre les moyens raisonnables pour assurer l'accès continu au service."),
        ("3. Sécurité", "Connexions chiffrées, mots de passe stockés sous forme chiffrée, isolement des données de chaque entreprise, accès administrateur restreint et tracé, sauvegardes régulières, suppression des bases importées pour analyse après remise du rapport."),
        ("4. Réversibilité", "À la fin du contrat, et sur demande écrite formulée dans les quinze (15) jours, DataEcon.Ci remet au Client l'export de ses données (réponses de formulaires en CSV, jeux de données importés, documents déposés). Les données sont ensuite supprimées conformément à l'article 7."),
        ("5. Évolution des services", "DataEcon.Ci peut faire évoluer la plateforme pour l'améliorer ; elle n'en retire pas de fonctionnalité essentielle en cours de contrat sans proposer une solution équivalente."),
    ]:
        out += [Paragraph(ttl, h), Paragraph(txt, b)]
    return out


def _hf(canvas, doc):
    canvas.saveState()
    w, h = A4
    if doc.page > 1:
        try:
            canvas.drawImage(os.path.join(IMG, 'logo.png'), 1.8 * cm, h - 1.75 * cm, width=2.5 * cm, height=1.34 * cm, mask='auto')
        except Exception:
            pass
        canvas.setFont('Helvetica', 8)
        canvas.setFillColor(colors.HexColor('#52606d'))
        canvas.drawRightString(w - 1.8 * cm, h - 1.2 * cm, "Contrat de prestation de services - Offre Entreprise")
        canvas.setStrokeColor(GOLD)
        canvas.setLineWidth(1)
        canvas.line(1.8 * cm, h - 1.95 * cm, w - 1.8 * cm, h - 1.95 * cm)
    canvas.setStrokeColor(colors.HexColor('#cbd5e1'))
    canvas.setLineWidth(.5)
    canvas.line(1.8 * cm, 1.45 * cm, w - 1.8 * cm, 1.45 * cm)
    canvas.setFont('Helvetica', 7.5)
    canvas.setFillColor(colors.HexColor('#52606d'))
    canvas.drawString(1.8 * cm, 1.0 * cm, "DataEcon.Ci - Daloa, Côte d'Ivoire")
    canvas.drawCentredString(w / 2, 1.0 * cm, "Paraphes : DataEcon.Ci ______   Client ______")
    canvas.drawRightString(w - 1.8 * cm, 1.0 * cm, "Page %d" % doc.page)
    canvas.restoreState()


class _SigStamp(Flowable):
    """Signature manuscrite avec le cachet apposé par-dessus."""
    def __init__(self, sig, stamp, w=7.6 * cm, h=3.9 * cm):
        super().__init__()
        self.sig, self.stamp, self.width, self.height = sig, stamp, w, h

    def draw(self):
        c = self.canv
        c.drawImage(self.sig, 0.2 * cm, 0.9 * cm, width=5.2 * cm, height=2.26 * cm, mask='auto')
        if os.path.exists(self.stamp):
            c.drawImage(self.stamp, 3.4 * cm, 0.0, width=3.9 * cm, height=3.9 * cm, mask='auto')


def build_contract(org=None, ref=None):
    S = _styles()
    buf = io.BytesIO()
    doc = BaseDocTemplate(buf, pagesize=A4, leftMargin=1.8 * cm, rightMargin=1.8 * cm, topMargin=2.3 * cm, bottomMargin=1.9 * cm,
                          title="Contrat de prestation de services - DataEcon.Ci", author="DataEcon.Ci")
    W, H = A4
    first = Frame(1.8 * cm, 1.9 * cm, W - 3.6 * cm, H - 1.9 * cm - 1.6 * cm, id='f1', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    later = Frame(1.8 * cm, 1.9 * cm, W - 3.6 * cm, H - 1.9 * cm - 2.4 * cm, id='f2', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate(id='first', frames=[first], onPage=_hf, autoNextPageTemplate='rest'),
                          PageTemplate(id='rest', frames=[later], onPage=_hf)])

    st = []
    logo = Image(os.path.join(IMG, 'logo.png'), width=4.4 * cm, height=2.36 * cm)
    head = Table([[logo, [Paragraph("CONTRAT DE PRESTATION DE SERVICES<br/>ET D'ACCÈS À LA PLATEFORME", S['title']),
                          Paragraph("Offre Entreprise - TPE / PME", S['sub'])]]], colWidths=[5 * cm, W - 3.6 * cm - 5 * cm])
    head.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('LINEBELOW', (0, 0), (-1, 0), 1.4, GOLD),
                              ('BOTTOMPADDING', (0, 0), (-1, -1), 6), ('LEFTPADDING', (0, 0), (0, 0), 0)]))
    st += [head, Spacer(1, 4)]
    ref_txt = ref or ("Réf. : DE-ENT-%s-______" % date.today().year)
    st.append(Paragraph("<b>%s</b>" % ref_txt, S['small']))
    st.append(Spacer(1, 3))
    st.append(Paragraph("ENTRE LES SOUSSIGNÉS", S['h']))
    st.append(Paragraph("<b>DataEcon.Ci</b>, plateforme de formation et d'analyse de données, établie à Daloa (Côte d'Ivoire), représentée par "
                        "<b>M. %s</b>, %s, ci-après « <b>DataEcon.Ci</b> » ou « le Prestataire », d'une part," % (SIGNATAIRE, FONCTION), S['b']))
    n = (org.name if org else None)
    loc = ', '.join(x for x in [(org.city if org else None), (org.country if org else None)] if x)
    cli = [["Dénomination", n or LIGNE], ["Forme juridique / N° RCCM", LIGNE], ["Adresse", loc or LIGNE],
           ["Représentée par (nom et fonction)", LIGNE], ["Courriel / Téléphone", LIGNE]]
    t = Table([[Paragraph("<b>%s</b>" % a, S['small']), Paragraph(b_, S['small'])] for a, b_ in cli], colWidths=[5.2 * cm, W - 3.6 * cm - 5.2 * cm])
    t.setStyle(TableStyle([('BOX', (0, 0), (-1, -1), .6, colors.HexColor('#cbd5e1')), ('INNERGRID', (0, 0), (-1, -1), .3, colors.HexColor('#e2e8f0')),
                           ('BACKGROUND', (0, 0), (0, -1), colors.HexColor('#f1f5f9')), ('TOPPADDING', (0, 0), (-1, -1), 2.5), ('BOTTOMPADDING', (0, 0), (-1, -1), 2.5)]))
    st += [Paragraph("<b>Et</b> l'entreprise désignée ci-dessous, ci-après « le <b>Client</b> », d'autre part :", S['b']), t, Spacer(1, 2),
           Paragraph("Il a été convenu ce qui suit.", S['b'])]
    st += _articles(S)
    st += _annexes(S, W)

    # --- signatures ---
    left = [Paragraph("<b>Pour DataEcon.Ci</b>", S['b']), Paragraph("%s<br/>%s" % (SIGNATAIRE, FONCTION), S['small']), Spacer(1, 2),
            _SigStamp(os.path.join(IMG, 'signature.png'), os.path.join(IMG, 'cachet.png'))]
    right = [Paragraph("<b>Pour le Client</b>", S['b']), Paragraph("Nom et fonction du signataire : ____________________", S['small']), Spacer(1, 2),
             Paragraph("Date : ____ / ____ / ________", S['small']), Spacer(1, 2)]
    box = Table([[Paragraph("Signature et cachet de l'entreprise<br/>(précédés de la mention « Lu et approuvé »)", S['small'])]],
                colWidths=[W / 2 - 2.0 * cm], rowHeights=[3.45 * cm])
    box.setStyle(TableStyle([('BOX', (0, 0), (-1, -1), .8, colors.HexColor('#94a3b8')), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                             ('TEXTCOLOR', (0, 0), (-1, -1), colors.HexColor('#94a3b8'))]))
    right.append(box)
    sigtab = Table([[left, right]], colWidths=[(W - 3.6 * cm) / 2] * 2)
    sigtab.setStyle(TableStyle([('VALIGN', (0, 0), (-1, -1), 'TOP'), ('LEFTPADDING', (0, 0), (-1, -1), 0)]))
    st.append(KeepTogether([Spacer(1, 8), Paragraph("SIGNATURES DES PARTIES", S['h']), Paragraph("Fait à ______________________, le ____ / ____ / ________, en deux (2) exemplaires originaux, un pour chaque partie.", S['b']),
                            Spacer(1, 4), sigtab]))
    doc.build(st)
    buf.seek(0)
    return buf


def init_contract(app, Organization):
    @app.route('/contrat-entreprise.pdf')
    def contract_blank():
        return send_file(build_contract(), mimetype='application/pdf', download_name='DataEcon_contrat_entreprise.pdf',
                         as_attachment=request.args.get('dl') == '1')

    @app.route('/entreprise/contrat')
    @login_required
    def ent_contract():
        if not current_user.org_id:
            abort(403)
        org = Organization.query.get_or_404(current_user.org_id)
        ref = "Réf. : DE-ENT-%s-%04d" % (date.today().year, org.id)
        return send_file(build_contract(org, ref), mimetype='application/pdf',
                         download_name='DataEcon_contrat_%s.pdf' % ''.join(c for c in org.name if c.isalnum())[:30],
                         as_attachment=request.args.get('dl') == '1')
