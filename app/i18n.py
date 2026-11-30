"""Internationalisation : français (source), anglais, arabe (écriture de droite à gauche), espagnol, portugais.
Les autres langues passent par le traducteur de page (chargé uniquement à la demande)."""
from urllib.parse import urlparse
from flask import request, redirect, url_for, make_response

LANGS = [('fr', 'Français'), ('en', 'English'), ('ar', 'العربية'), ('es', 'Español'), ('pt', 'Português')]
CODES = [c for c, _n in LANGS]
RTL = {'ar'}
OTHER = 'de,it,zh-CN,ja,ko,ru,tr,nl,pl,ro,vi,id,hi,ur,fa,he,sw,ha,yo,wo,bm,ln,mg,am,ff'

# (français, anglais, arabe, espagnol, portugais)
_ROWS = [
 ("Aller au contenu principal", "Skip to main content", "انتقل إلى المحتوى الرئيسي", "Ir al contenido principal", "Ir para o conteúdo principal"),
 ("Accueil", "Home", "الرئيسية", "Inicio", "Início"),
 ("Entreprise", "Company", "الشركة", "Empresa", "Empresa"),
 ("À Propos", "About", "من نحن", "Acerca de", "Sobre"),
 ("Carrières", "Careers", "الوظائف", "Empleo", "Carreiras"),
 ("Espace entreprise", "Business space", "فضاء الشركات", "Espacio empresa", "Espaço empresa"),
 ("Salle de formation", "Training room", "قاعة التدريب", "Sala de formación", "Sala de formação"),
 ("Messages", "Messages", "الرسائل", "Mensajes", "Mensagens"),
 ("Cours", "Courses", "الدورات", "Cursos", "Cursos"),
 ("Formation pratique", "Hands-on training", "التدريب العملي", "Formación práctica", "Formação prática"),
 ("Certifications", "Certifications", "الشهادات", "Certificaciones", "Certificações"),
 ("Données", "Data", "البيانات", "Datos", "Dados"),
 ("Modèles", "Models", "النماذج", "Modelos", "Modelos"),
 ("Abonnements", "Subscriptions", "الاشتراكات", "Suscripciones", "Assinaturas"),
 ("Administration", "Administration", "الإدارة", "Administración", "Administração"),
 ("Tableau de bord administrateur", "Admin dashboard", "لوحة تحكم المشرف", "Panel del administrador", "Painel do administrador"),
 ("Gestion des cours", "Course management", "إدارة الدورات", "Gestión de cursos", "Gestão de cursos"),
 ("Utilisateurs", "Users", "المستخدمون", "Usuarios", "Utilizadores"),
 ("Entreprises", "Companies", "الشركات", "Empresas", "Empresas"),
 ("Candidatures reçues", "Applications received", "الطلبات المستلمة", "Candidaturas recibidas", "Candidaturas recebidas"),
 ("Demandes d'abonnement", "Subscription requests", "طلبات الاشتراك", "Solicitudes de suscripción", "Pedidos de assinatura"),
 ("Paiements des certificats", "Certificate payments", "مدفوعات الشهادات", "Pagos de certificados", "Pagamentos de certificados"),
 ("Tableau de bord", "Dashboard", "لوحة التحكم", "Panel", "Painel"),
 ("Profil", "Profile", "الملف الشخصي", "Perfil", "Perfil"),
 ("Paramètres", "Settings", "الإعدادات", "Ajustes", "Definições"),
 ("Déconnexion", "Log out", "تسجيل الخروج", "Cerrar sesión", "Terminar sessão"),
 ("Connexion", "Log in", "تسجيل الدخول", "Iniciar sesión", "Entrar"),
 ("Inscription", "Sign up", "إنشاء حساب", "Registrarse", "Registar"),
 ("Langue", "Language", "اللغة", "Idioma", "Idioma"),
 ("Autres langues", "Other languages", "لغات أخرى", "Otros idiomas", "Outras línguas"),
 ("Choisissez une langue pour traduire la page", "Choose a language to translate the page", "اختر لغة لترجمة الصفحة", "Elija un idioma para traducir la página", "Escolha uma língua para traduzir a página"),
 ("Poser une question", "Ask a question", "اطرح سؤالاً", "Hacer una pregunta", "Fazer uma pergunta"),
 ("Assistant DataEcon", "DataEcon assistant", "مساعد DataEcon", "Asistente DataEcon", "Assistente DataEcon"),
 ("Assistant DataEcon.Ci", "DataEcon.Ci assistant", "مساعد DataEcon.Ci", "Asistente DataEcon.Ci", "Assistente DataEcon.Ci"),
 ("Fermer", "Close", "إغلاق", "Cerrar", "Fechar"),
 ("Réponses instantanées 24/7", "Instant answers 24/7", "إجابات فورية على مدار الساعة", "Respuestas inmediatas 24/7", "Respostas instantâneas 24/7"),
 ("Plateforme de formation en économétrie et d'analyse de données, pour les particuliers et les entreprises.", "Econometrics and data analysis training platform for individuals and businesses.", "منصة تدريب في الاقتصاد القياسي وتحليل البيانات للأفراد والشركات.", "Plataforma de formación en econometría y análisis de datos para particulares y empresas.", "Plataforma de formação em econometria e análise de dados para particulares e empresas."),
 ("Plateforme", "Platform", "المنصة", "Plataforma", "Plataforma"),
 ("Informations", "Information", "معلومات", "Información", "Informações"),
 ("Mentions légales", "Legal notice", "الإشعار القانوني", "Aviso legal", "Aviso legal"),
 ("Confidentialité", "Privacy", "الخصوصية", "Privacidad", "Privacidade"),
 ("Conditions d'utilisation", "Terms of use", "شروط الاستخدام", "Condiciones de uso", "Condições de utilização"),
 ("Contact", "Contact", "اتصل بنا", "Contacto", "Contacto"),
 ("Formulaire de contact", "Contact form", "نموذج الاتصال", "Formulario de contacto", "Formulário de contacto"),
 ("Tous droits réservés.", "All rights reserved.", "جميع الحقوق محفوظة.", "Todos los derechos reservados.", "Todos os direitos reservados."),
 ("Ce site utilise uniquement des cookies nécessaires à son fonctionnement (session et sécurité).", "This site only uses cookies required for it to work (session and security).", "يستخدم هذا الموقع ملفات تعريف الارتباط الضرورية لعمله فقط (الجلسة والأمان).", "Este sitio solo utiliza las cookies necesarias para su funcionamiento (sesión y seguridad).", "Este site utiliza apenas cookies necessários ao seu funcionamento (sessão e segurança)."),
 ("En savoir plus", "Learn more", "اعرف المزيد", "Más información", "Saber mais"),
 ("Compris", "Got it", "حسناً", "Entendido", "Entendi"),
 # accueil
 ("Formez-vous à l'", "Train in", "تعلّم", "Fórmate en", "Forme-se em"),
 ("Économétrie", "Econometrics", "الاقتصاد القياسي", "Econometría", "Econometria"),
 ("Maîtrisez les outils statistiques et économétriques pour analyser les données comme un expert", "Master statistical and econometric tools and analyse data like an expert", "أتقن الأدوات الإحصائية والاقتصادية القياسية وحلّل البيانات كخبير", "Domina las herramientas estadísticas y econométricas para analizar datos como un experto", "Domine as ferramentas estatísticas e econométricas para analisar dados como um especialista"),
 ("Accéder au tableau de bord", "Go to dashboard", "الانتقال إلى لوحة التحكم", "Ir al panel", "Ir para o painel"),
 ("Commencer gratuitement", "Start for free", "ابدأ مجاناً", "Empezar gratis", "Começar gratuitamente"),
 ("Se connecter", "Log in", "تسجيل الدخول", "Iniciar sesión", "Entrar"),
 ("Étudiants", "Students", "الطلاب", "Estudiantes", "Estudantes"),
 ("Jeux de données", "Datasets", "مجموعات البيانات", "Conjuntos de datos", "Conjuntos de dados"),
 ("Pourquoi DataEcon.Ci ?", "Why DataEcon.Ci?", "لماذا DataEcon.Ci؟", "¿Por qué DataEcon.Ci?", "Porquê a DataEcon.Ci?"),
 ("Cours structurés", "Structured courses", "دورات منظمة", "Cursos estructurados", "Cursos estruturados"),
 ("Des cours progressifs, du débutant à l'avancé, avec des exercices pratiques.", "Progressive courses from beginner to advanced, with practical exercises.", "دورات متدرجة من المبتدئ إلى المتقدم مع تمارين عملية.", "Cursos progresivos, de principiante a avanzado, con ejercicios prácticos.", "Cursos progressivos, de iniciante a avançado, com exercícios práticos."),
 ("Données réelles", "Real data", "بيانات حقيقية", "Datos reales", "Dados reais"),
 ("Téléchargez et analysez de vrais jeux de données économiques.", "Download and analyse real economic datasets.", "نزّل وحلّل مجموعات بيانات اقتصادية حقيقية.", "Descarga y analiza conjuntos de datos económicos reales.", "Descarregue e analise conjuntos de dados económicos reais."),
 ("Modèles économétriques", "Econometric models", "نماذج الاقتصاد القياسي", "Modelos econométricos", "Modelos econométricos"),
 ("Lancez des régressions, séries temporelles et visualisations en un clic.", "Run regressions, time series and visualisations in one click.", "نفّذ الانحدار والسلاسل الزمنية والتصورات بنقرة واحدة.", "Ejecuta regresiones, series temporales y visualizaciones con un clic.", "Execute regressões, séries temporais e visualizações com um clique."),
 ("Derniers cours", "Latest courses", "أحدث الدورات", "Últimos cursos", "Últimos cursos"),
 ("Voir le cours", "View course", "عرض الدورة", "Ver el curso", "Ver o curso"),
 ("Aucun cours disponible pour le moment.", "No courses available at the moment.", "لا توجد دورات متاحة حالياً.", "No hay cursos disponibles por ahora.", "Não há cursos disponíveis de momento."),
 ("Voir tous les cours", "View all courses", "عرض جميع الدورات", "Ver todos los cursos", "Ver todos os cursos"),
 # connexion
 ("Connectez-vous à votre compte DataEcon.Ci", "Log in to your DataEcon.Ci account", "سجّل الدخول إلى حسابك في DataEcon.Ci", "Inicia sesión en tu cuenta DataEcon.Ci", "Entre na sua conta DataEcon.Ci"),
 ("Nom d'utilisateur", "Username", "اسم المستخدم", "Nombre de usuario", "Nome de utilizador"),
 ("Veuillez entrer votre nom d'utilisateur.", "Please enter your username.", "يرجى إدخال اسم المستخدم.", "Introduce tu nombre de usuario.", "Introduza o seu nome de utilizador."),
 ("Entrez votre nom d'utilisateur", "Enter your username", "أدخل اسم المستخدم", "Introduce tu nombre de usuario", "Introduza o seu nome de utilizador"),
 ("Mot de passe", "Password", "كلمة المرور", "Contraseña", "Palavra-passe"),
 ("Veuillez entrer votre mot de passe.", "Please enter your password.", "يرجى إدخال كلمة المرور.", "Introduce tu contraseña.", "Introduza a sua palavra-passe."),
 ("Se souvenir de moi", "Remember me", "تذكرني", "Recuérdame", "Lembrar-me"),
 ("Mot de passe oublié ?", "Forgot your password?", "هل نسيت كلمة المرور؟", "¿Olvidaste tu contraseña?", "Esqueceu a palavra-passe?"),
 ("Pas encore de compte ?", "No account yet?", "ليس لديك حساب بعد؟", "¿Aún no tienes cuenta?", "Ainda não tem conta?"),
 ("S'inscrire gratuitement", "Sign up for free", "سجّل مجاناً", "Regístrate gratis", "Registe-se gratuitamente"),
 ("Connexion sécurisée", "Secure connection", "اتصال آمن", "Conexión segura", "Ligação segura"),
 ("Authentification", "Authentication", "المصادقة", "Autenticación", "Autenticação"),
 ("Session sécurisée", "Secure session", "جلسة آمنة", "Sesión segura", "Sessão segura"),
 ("DataEcon.Ci - Votre plateforme de formation en économétrie", "DataEcon.Ci - Your econometrics training platform", "DataEcon.Ci - منصتك للتدريب على الاقتصاد القياسي", "DataEcon.Ci - Tu plataforma de formación en econometría", "DataEcon.Ci - A sua plataforma de formação em econometria"),
 # inscription
 ("Rejoignez", "Join", "انضم إلى", "Únete a", "Junte-se à"),
 ("Créez votre compte gratuitement et commencez votre formation en économétrie dès aujourd'hui.", "Create your free account and start your econometrics training today.", "أنشئ حسابك مجاناً وابدأ تدريبك في الاقتصاد القياسي اليوم.", "Crea tu cuenta gratis y empieza hoy tu formación en econometría.", "Crie a sua conta gratuita e comece hoje a sua formação em econometria."),
 ("Du niveau débutant au niveau avancé", "From beginner to advanced level", "من المستوى المبتدئ إلى المتقدم", "De nivel principiante a avanzado", "Do nível iniciante ao avançado"),
 ("Analysez de vrais jeux de données économiques", "Analyse real economic datasets", "حلّل مجموعات بيانات اقتصادية حقيقية", "Analiza conjuntos de datos económicos reales", "Analise conjuntos de dados económicos reais"),
 ("Régression, séries temporelles, machine learning", "Regression, time series, machine learning", "الانحدار والسلاسل الزمنية والتعلم الآلي", "Regresión, series temporales, aprendizaje automático", "Regressão, séries temporais, aprendizagem automática"),
 ("Créer un compte", "Create an account", "إنشاء حساب", "Crear una cuenta", "Criar uma conta"),
 ("Rejoignez la communauté DataEcon.Ci", "Join the DataEcon.Ci community", "انضم إلى مجتمع DataEcon.Ci", "Únete a la comunidad DataEcon.Ci", "Junte-se à comunidade DataEcon.Ci"),
 ("Vous inscrivez-vous en tant que :", "You are signing up as:", "أنت تسجّل بصفتك:", "Te registras como:", "Está a registar-se como:"),
 ("Particulier", "Individual", "فرد", "Particular", "Particular"),
 ("Étudiant, chercheur, professionnel : cours, pratique, certifications et modèles", "Student, researcher, professional: courses, practice, certifications and models", "طالب أو باحث أو محترف: دورات وتطبيق وشهادات ونماذج", "Estudiante, investigador, profesional: cursos, práctica, certificaciones y modelos", "Estudante, investigador, profissional: cursos, prática, certificações e modelos"),
 ("Entreprise (TPE / PME)", "Business (small / medium)", "شركة (صغيرة / متوسطة)", "Empresa (micro / pyme)", "Empresa (micro / PME)"),
 ("Espace d'équipe : formulaires, tableaux de bord, formation, messagerie avec nos experts", "Team space: forms, dashboards, training, messaging with our experts", "فضاء للفريق: نماذج ولوحات تحكم وتدريب ومراسلة مع خبرائنا", "Espacio de equipo: formularios, paneles, formación y mensajería con nuestros expertos", "Espaço de equipa: formulários, painéis, formação e mensagens com os nossos especialistas"),
 ("Vous rejoignez une entreprise déjà inscrite ? Saisissez le code d'invitation fourni par votre responsable.", "Joining a company that is already registered? Enter the invitation code given by your manager.", "هل تنضم إلى شركة مسجلة؟ أدخل رمز الدعوة الذي قدمه لك مسؤولك.", "¿Te unes a una empresa ya registrada? Introduce el código de invitación de tu responsable.", "Vai juntar-se a uma empresa já registada? Introduza o código de convite fornecido pelo seu responsável."),
 ("Code d'invitation (facultatif)", "Invitation code (optional)", "رمز الدعوة (اختياري)", "Código de invitación (opcional)", "Código de convite (opcional)"),
 ("Nom de l'entreprise", "Company name", "اسم الشركة", "Nombre de la empresa", "Nome da empresa"),
 ("Domaine d'activité", "Business sector", "مجال النشاط", "Sector de actividad", "Setor de atividade"),
 ("Choisir...", "Choose...", "اختر...", "Elegir...", "Escolher..."),
 ("Taille", "Size", "الحجم", "Tamaño", "Dimensão"),
 ("Ville", "City", "المدينة", "Ciudad", "Cidade"),
 ("Pays", "Country", "البلد", "País", "País"),
 ("Objectif de la création du compte", "Purpose of the account", "الهدف من إنشاء الحساب", "Objetivo de la cuenta", "Objetivo da conta"),
 ("Vous pouvez en choisir plusieurs.", "You can choose several.", "يمكنك اختيار أكثر من واحد.", "Puedes elegir varios.", "Pode escolher vários."),
 ("Minimum 3 caractères, lettres et chiffres uniquement.", "At least 3 characters, letters and digits only.", "3 أحرف على الأقل، حروف وأرقام فقط.", "Mínimo 3 caracteres, solo letras y números.", "Mínimo 3 caracteres, apenas letras e números."),
 ("Email", "Email", "البريد الإلكتروني", "Correo electrónico", "E-mail"),
 ("Prénom", "First name", "الاسم الأول", "Nombre", "Nome próprio"),
 ("Nom", "Last name", "اسم العائلة", "Apellidos", "Apelido"),
 ("Téléphone", "Phone", "الهاتف", "Teléfono", "Telefone"),
 ("Format recommandé : +225 01 XX XX XX XX", "Recommended format: +225 01 XX XX XX XX", "الصيغة الموصى بها: +225 01 XX XX XX XX", "Formato recomendado: +225 01 XX XX XX XX", "Formato recomendado: +225 01 XX XX XX XX"),
 ("Minimum 6 caractères avec des lettres et des chiffres.", "At least 6 characters with letters and digits.", "6 أحرف على الأقل تتضمن حروفاً وأرقاماً.", "Mínimo 6 caracteres con letras y números.", "Mínimo 6 caracteres com letras e números."),
 ("Confirmer le mot de passe", "Confirm password", "تأكيد كلمة المرور", "Confirmar contraseña", "Confirmar palavra-passe"),
 ("J'accepte les", "I accept the", "أوافق على", "Acepto las", "Aceito as"),
 ("conditions d'utilisation", "terms of use", "شروط الاستخدام", "condiciones de uso", "condições de utilização"),
 ("et la", "and the", "و", "y la", "e a"),
 ("politique de confidentialité", "privacy policy", "سياسة الخصوصية", "política de privacidad", "política de privacidade"),
 ("Créer mon compte", "Create my account", "إنشاء حسابي", "Crear mi cuenta", "Criar a minha conta"),
 ("Vous avez déjà un compte ?", "Already have an account?", "هل لديك حساب بالفعل؟", "¿Ya tienes cuenta?", "Já tem conta?"),
 ("Sécurisé", "Secure", "آمن", "Seguro", "Seguro"),
 ("Gratuit", "Free", "مجاني", "Gratis", "Gratuito"),
 # contact
 ("Nous contacter", "Contact us", "اتصل بنا", "Contáctenos", "Contacte-nos"),
 ("Une question sur les formations, les certificats, l'espace entreprise ou une demande d'accompagnement ? Écrivez-nous, nous répondons dans les meilleurs délais.", "A question about training, certificates, the business space or a support request? Write to us and we will reply as soon as possible.", "هل لديك سؤال عن التدريب أو الشهادات أو فضاء الشركات أو طلب مرافقة؟ راسلنا وسنرد في أقرب وقت.", "¿Una pregunta sobre formaciones, certificados, el espacio empresa o una solicitud de acompañamiento? Escríbanos y responderemos lo antes posible.", "Tem uma dúvida sobre formações, certificados, o espaço empresa ou um pedido de acompanhamento? Escreva-nos e responderemos o mais depressa possível."),
 ("E-mail :", "Email:", "البريد الإلكتروني:", "Correo:", "E-mail:"),
 ("Localisation :", "Location:", "الموقع:", "Ubicación:", "Localização:"),
 ("Nom complet", "Full name", "الاسم الكامل", "Nombre completo", "Nome completo"),
 ("Adresse e-mail", "Email address", "عنوان البريد الإلكتروني", "Dirección de correo", "Endereço de e-mail"),
 ("Sujet", "Subject", "الموضوع", "Asunto", "Assunto"),
 ("Message", "Message", "الرسالة", "Mensaje", "Mensagem"),
 ("Envoyer", "Send", "إرسال", "Enviar", "Enviar"),
 # erreurs
 ("Retour à l'accueil", "Back to home", "العودة إلى الرئيسية", "Volver al inicio", "Voltar ao início"),
 ("Accès refusé", "Access denied", "تم رفض الوصول", "Acceso denegado", "Acesso negado"),
 ("Vous n'avez pas l'autorisation d'accéder à cette page.", "You are not allowed to access this page.", "ليس لديك إذن للوصول إلى هذه الصفحة.", "No tienes permiso para acceder a esta página.", "Não tem permissão para aceder a esta página."),
 ("Page introuvable", "Page not found", "الصفحة غير موجودة", "Página no encontrada", "Página não encontrada"),
 ("La page demandée n'existe pas ou a été déplacée.", "The requested page does not exist or has been moved.", "الصفحة المطلوبة غير موجودة أو تم نقلها.", "La página solicitada no existe o ha sido movida.", "A página pedida não existe ou foi movida."),
 ("Fichier trop volumineux", "File too large", "الملف كبير جداً", "Archivo demasiado grande", "Ficheiro demasiado grande"),
 ("Le fichier envoyé dépasse la taille autorisée.", "The uploaded file exceeds the allowed size.", "الملف المرسل يتجاوز الحجم المسموح.", "El archivo enviado supera el tamaño permitido.", "O ficheiro enviado excede o tamanho permitido."),
 ("Trop de requêtes", "Too many requests", "طلبات كثيرة جداً", "Demasiadas solicitudes", "Demasiados pedidos"),
 ("Veuillez patienter quelques instants avant de réessayer.", "Please wait a moment before trying again.", "يرجى الانتظار قليلاً قبل المحاولة مجدداً.", "Espera unos instantes antes de volver a intentarlo.", "Aguarde alguns instantes antes de tentar novamente."),
 ("Erreur du service", "Service error", "خطأ في الخدمة", "Error del servicio", "Erro do serviço"),
 ("Une erreur est survenue de notre côté. Réessayez dans un instant.", "An error occurred on our side. Please try again shortly.", "حدث خطأ من جانبنا. حاول مجدداً بعد قليل.", "Se ha producido un error por nuestra parte. Inténtalo de nuevo en un momento.", "Ocorreu um erro do nosso lado. Tente novamente dentro de instantes."),
 # espace entreprise (barre latérale)
 ("Vue d'ensemble", "Overview", "نظرة عامة", "Resumen", "Visão geral"),
 ("Formulaires", "Forms", "النماذج", "Formularios", "Formulários"),
 ("Tableaux de bord", "Dashboards", "لوحات التحكم", "Paneles", "Painéis"),
 ("Tâches", "Tasks", "المهام", "Tareas", "Tarefas"),
 ("Documents", "Documents", "المستندات", "Documentos", "Documentos"),
 ("Demandes de services", "Service requests", "طلبات الخدمات", "Solicitudes de servicios", "Pedidos de serviços"),
 ("Équipe", "Team", "الفريق", "Equipo", "Equipa"),
 ("Contrat de prestation (PDF)", "Service agreement (PDF)", "عقد تقديم الخدمات (PDF)", "Contrato de servicios (PDF)", "Contrato de prestação de serviços (PDF)"),
]
TR = {r[0]: {'en': r[1], 'ar': r[2], 'es': r[3], 'pt': r[4]} for r in _ROWS}


def get_lang():
    c = request.cookies.get('de_lang')
    return c if c in CODES else 'fr'


def translate(s, lang=None):
    lang = lang or get_lang()
    if lang == 'fr' or not s:
        return s
    return TR.get(s, {}).get(lang, s)


def init_i18n(app):
    @app.context_processor
    def _i18n_ctx():
        lang = get_lang()
        return {'_': (lambda s: translate(s, lang)), 'lang': lang,
                'lang_dir': 'rtl' if lang in RTL else 'ltr', 'LANGS': LANGS,
                'lang_label': dict(LANGS).get(lang, 'Français'), 'gt_languages': OTHER}

    @app.route('/langue/<code>')
    def set_lang(code):
        if code not in CODES:
            code = 'fr'
        nxt = request.args.get('next') or request.referrer or url_for('index')
        p = urlparse(nxt)
        if p.netloc and p.netloc != request.host:
            nxt = url_for('index')
        elif p.netloc:
            nxt = (p.path or '/') + ('?' + p.query if p.query else '')
        resp = make_response(redirect(nxt))
        resp.set_cookie('de_lang', code, max_age=365 * 24 * 3600, samesite='Lax', secure=request.is_secure)
        return resp
