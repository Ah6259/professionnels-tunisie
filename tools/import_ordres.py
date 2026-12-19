"""Listes OFFICIELLES des Ordres et organismes -> fiches de l'annuaire (règle § 82, ANN.ORDRES, oui d'Ahmed du 10/12/2026).
  python tools/import_ordres.py            (depuis le dossier du site ; robot maj.yml : relevé seulement si le dernier a plus de 28 jours)
  python tools/import_ordres.py --force    (relevé tout de suite)
  python tools/import_ordres.py --force --seulement ona,cnam-labos   (seulement ces sources ; les autres gardent leurs fiches)
  python tools/import_ordres.py --hors-ligne DOSSIER   (essai avec des fichiers déjà téléchargés, sans réseau)

Sources (choisies par config.json -> id de l'annuaire) :
  avocats-notaires-tunisie : Ordre national des avocats (avocat.org.tn/annuaire, tableau public, 20 avocats par page ; actif depuis le 10/12/2026, ANN.LISTE-LEGERE)
                             + ministère de la Justice : tableaux des notaires (عدول الإشهاد), huissiers (عدول منفذون),
                               traducteurs assermentés (PDF par tribunal de 1re instance, justice.gov.tn id=367, 366, 369)
  comptables-tunisie       : Ordre des Experts Comptables (oect.org.tn, recherche publique de l'annuaire des membres)
                             + 10/12 (ANN.METIERS, oui d'Ahmed) : experts judiciaires (id=472), liquidateurs / mandataires / syndics (id=281),
                               médecins légistes et du dommage corporel (id=282) -> EN ATTENTE des métiers expert-judiciaire, liquidateur,
                               medecin-legiste dans config.json (METIERS_SOURCE : rien n'est relevé, rien n'est rouge avant)
  professionnels-tunisie   : Ordre des Architectes (oat.tn, « Tableau de l'Ordre », PDF publié chaque année, architectes libéraux)
                             + Office National de l'Artisanat (artisanat.nat.tn, liste des entreprises artisanales, ~520) -> cadeaux-artisanat
                             + CNAM, prestataires conventionnés (catalog.data.gov.tn, licence ouverte, août 2023, sans téléphone) :
                               laboratoires d'analyses (cnam-labos) ; médecins, dentistes, kinés, pharmacies (cnam, ~19 000, actif depuis le 11/12/2026)
                             + APII (12/12/2026) : seulement les menuiseries (bois -> menuisier, métalliques -> aluminium-vitrerie)
  entreprises-tunisie      : INNORPI / RNE (registre du commerce 2016) + APII, annuaire des entreprises industrielles (tunisieindustrie.nat.tn,
                             autorisation écrite de l'APII du 12/12/2026, preuve annuaires/preuves/2026-12-12/) : industrie, textile, meubles
  (Professionnels reçoit aussi les fiches officielles des 4 autres annuaires par tools/importer_annuaires.py.)
Refusées ou impossibles (10/12/2026) : Ordre des Comptables CCT (cct.tn répond 406 aux robots : on ne force pas),
  Ordre des médecins (site en panne, 503), pharmaciens CNOPT (aucune liste publique), médecins dentistes (annuaire en JavaScript
  sans liste lisible), ATTT auto-écoles (espace réservé, aucune liste publique).

Les fiches vont dans donnees/manuels.json avec source = "officiel", source_nom {fr, ar}, source_url, releve (le moteur affiche
« liste officielle publiée par … »). Identifiants STABLES « off-<source>-… » (un retrait dans donnees/retraits.json reste retiré).
Doublons évités : même téléphone qu'une fiche existante (OSM, page publique, inscrits, reprises) ou même nom dans le même
gouvernorat -> la fiche officielle n'est pas ajoutée (deux associés d'un même cabinet officiel gardent chacun leur fiche). Pas d'e-mail repris (seulement nom, ville, adresse, téléphone).
Prudence : une source en panne ou qui donne moins de la moitié des fiches de la fois précédente garde ses anciennes fiches.
État : donnees/etat-ordres.json (date du dernier relevé réussi par source)."""
import datetime
import hashlib
import html as htmlmod
import io
import json
import pathlib
import re
import ssl
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
# § 94 (19/12/2026) : adresse avec accents / arabe / espaces encodée avant la lecture (urllib refuse le non-ASCII).
# Bloc commun : outils communs/envoi-robot/porte94.py ; vérifié par controle_robots.py --local.
import urllib.request as _ur94  # noqa: E402
if not getattr(_ur94.Request, "_ascii94", False):
    from urllib.parse import quote as _q94

    def _req94(self, url, *a, _init=_ur94.Request.__init__, **k):
        _init(self, url if not isinstance(url, str) or url.isascii() else _q94(url, safe=":/?&=%#+,;~()!*@$[]'"), *a, **k)
    _ur94.Request.__init__ = _req94
    _ur94.Request._ascii94 = True

RACINE = pathlib.Path.cwd()
CONF = json.loads((RACINE / "config.json").read_text(encoding="utf-8"))
DONNEES = RACINE / "donnees"
MANUELS = DONNEES / "manuels.json"
ETAT = DONNEES / "etat-ordres.json"
AGENT = {"User-Agent": "annuaires-tunisie/1.0 (releve mensuel des listes officielles ; clicvia.com)"}
AUJOURDHUI = datetime.date.today()
RELEVE = AUJOURDHUI.strftime("%d/%m/%Y")
FORCE = "--force" in sys.argv
HORS_LIGNE = pathlib.Path(sys.argv[sys.argv.index("--hors-ligne") + 1]) if "--hors-ligne" in sys.argv else None
JOURS = 28
# 12/12/2026 : relevé APII en plusieurs nuits (~15 pour Entreprises) : il COMMENCE 14 jours après le dernier relevé réussi pour finir
# bien avant les 40 jours du rouge (un relevé complet environ toutes les 4 semaines, comme les autres listes).
JOURS_SOURCE = {"apii": 14}
RETARD_MAX = 40   # jours sans relevé réussi (ou depuis le 1er essai d'une source jamais relevée) avant le rouge
# 10/12/2026 (robot maj de Professionnels rouge) : www.oat.tn n'envoie pas le certificat intermédiaire Sectigo (chaîne incomplète). Windows
# le télécharge seul (le relevé marchait sur le PC), Linux / GitHub NON -> « CERTIFICATE_VERIFY_FAILED », 0 architecte jamais relevé.
# Les intermédiaires manquants des sites officiels sont joints dans tools/certificats/*.crt (vérification TLS gardée, jamais désactivée).
CONTEXTE_TLS = ssl.create_default_context()
for _pem in sorted((pathlib.Path(__file__).resolve().parent / "certificats").glob("*.crt")):
    CONTEXTE_TLS.load_verify_locations(str(_pem))

GOUV = {  # nom (fr/ar, sans accents, minuscules) -> identifiant du moteur
    "ariana": "ariana", "beja": "beja", "ben arous": "ben-arous", "benarous": "ben-arous", "binarous": "ben-arous", "bizerte": "bizerte",
    "gabes": "gabes", "gafsa": "gafsa", "jendouba": "jendouba", "kairouan": "kairouan", "kairoan": "kairouan", "kasserine": "kasserine",
    "kasrine": "kasserine", "gasrine": "kasserine", "kebili": "kebili", "le kef": "le-kef", "kef": "le-kef", "mahdia": "mahdia",
    "la manouba": "la-manouba", "manouba": "la-manouba", "la mannouba": "la-manouba", "mannouba": "la-manouba", "medenine": "medenine",
    "mednine": "medenine", "monastir": "monastir", "nabeul": "nabeul", "grombalia": "nabeul", "grombelia": "nabeul", "sfax": "sfax",
    "sidi bouzid": "sidi-bouzid", "sidibouzid": "sidi-bouzid", "siliana": "siliana", "seliena": "siliana", "silana": "siliana",
    "sousse": "sousse", "tataouine": "tataouine", "tozeur": "tozeur", "tunis": "tunis", "zaghouan": "zaghouan", "zagouan": "zaghouan",
    "zagwen": "zaghouan",
    "أريانة": "ariana", "اريانة": "ariana", "باجة": "beja", "بن عروس": "ben-arous", "بنزرت": "bizerte", "قابس": "gabes", "قفصة": "gafsa",
    "جندوبة": "jendouba", "القيروان": "kairouan", "القصرين": "kasserine", "قبلي": "kebili", "الكاف": "le-kef", "المهدية": "mahdia",
    "منوبة": "la-manouba", "مدنين": "medenine", "المنستير": "monastir", "نابل": "nabeul", "صفاقس": "sfax", "سيدي بوزيد": "sidi-bouzid",
    "سليانة": "siliana", "سوسة": "sousse", "تطاوين": "tataouine", "توزر": "tozeur", "تونس": "tunis", "زغوان": "zaghouan",
}
GOUV_FR = {"ariana": "Ariana", "beja": "Béja", "ben-arous": "Ben Arous", "bizerte": "Bizerte", "gabes": "Gabès", "gafsa": "Gafsa",
           "jendouba": "Jendouba", "kairouan": "Kairouan", "kasserine": "Kasserine", "kebili": "Kébili", "le-kef": "Le Kef",
           "mahdia": "Mahdia", "la-manouba": "La Manouba", "medenine": "Médenine", "monastir": "Monastir", "nabeul": "Nabeul",
           "sfax": "Sfax", "sidi-bouzid": "Sidi Bouzid", "siliana": "Siliana", "sousse": "Sousse", "tataouine": "Tataouine",
           "tozeur": "Tozeur", "tunis": "Tunis", "zaghouan": "Zaghouan"}


def sans_accents(t):
    return "".join(c for c in unicodedata.normalize("NFD", t or "") if unicodedata.category(c) != "Mn")


def gouvernorat(nom):
    n = re.sub(r"[^\w ]", " ", sans_accents(nom).lower())
    n = re.sub(r"\s+", " ", n).strip()
    return GOUV.get(n) or GOUV.get(n.replace("ة", "ه")) or next((v for k, v in GOUV.items() if k == n.replace(" ", "")), None)


def telephone(*valeurs):
    for v in valeurs:
        for morceau in re.split(r"[/\n;,]|\s{2,}", str(v or "")):
            chiffres = re.sub(r"\D", "", morceau)
            if chiffres.startswith("216") and len(chiffres) == 11:
                chiffres = chiffres[3:]
            if len(chiffres) == 8 and chiffres[0] in "234579":
                return chiffres
    return None


def propre(t):
    t = re.sub(r"\s+", " ", str(t or "")).strip(" -,;")
    return t or None


def cle_nom(t):
    t = sans_accents(t or "").lower()
    t = re.sub(r"\b(m(r|me|lle)|ste|sté|cabinet|maitre|me|dr)\b\.?", " ", t)
    t = t.replace("ة", "ه").replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ى", "ي")
    return " ".join(sorted(re.findall(r"\w+", t)))


def court_hash(*parts):
    return hashlib.sha1("|".join(parts).encode("utf-8")).hexdigest()[:8]


def lire_url(url, binaire=False, essais=3):
    if HORS_LIGNE:
        f = HORS_LIGNE / hashlib.sha1(url.encode()).hexdigest()
        if f.exists():
            b = f.read_bytes()
            return b if binaire else b.decode("utf-8", "replace")
        raise RuntimeError(f"hors ligne : {url} absent")
    err = None
    for i in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90, context=CONTEXTE_TLS) as r:
                b = r.read()
            return b if binaire else b.decode("utf-8", "replace")
        except Exception as e:  # réseau, 5xx : on réessaie
            err = e
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"{url} : {err}")


# ---------- textes arabes des PDF du ministère (ordre visuel inversé) ----------
LTR = re.compile(r"[0-9A-Za-z][0-9A-Za-z .,/'°-]*[0-9A-Za-z]|[0-9A-Za-z]")


def arabe(t):
    if t is None:
        return ""
    lignes = []
    for ligne in t.split("\n"):
        r = ligne[::-1]   # inverser AVANT de décomposer les ligatures (ﻷ = lam + alef, sinon « األول » au lieu de « الأول »)
        r = unicodedata.normalize("NFKC", r).replace("ھ", "ه").replace("ی", "ي").replace("ک", "ك")
        r = r.translate(str.maketrans("()", ")("))   # parenthèses retournées par l'inversion
        r = LTR.sub(lambda m: m.group(0)[::-1], r)
        r = re.sub(r"ا([أإآ])ل", r"ال\1", r)   # ligature lam-alef écrite à l'envers dans certains PDF : « األول » -> « الأول »
        lignes.append(r.strip())
    return " ".join(l for l in lignes if l)


ENTETES = {"tel": "ارقام الهاتف", "adresse": "العنوان", "tribunal": "المحكمة", "circ": "الدائرة", "lieu": "مكان العمل",
           "specialite": "الاختصاص", "nom": "الاسم واللقب", "num": "ع/ر"}


def colonnes(entete):
    """Index des colonnes utiles d'après la ligne d'en-tête (cellules None = colonnes fusionnées ignorées)."""
    res = {}
    for i, c in enumerate(entete):
        if c is None:
            continue
        a = arabe(c).replace("أ", "ا").replace("لا", "لا")
        if "هاتف" in a:
            res["tel"] = i
        elif "عنوان" in a:
            res["adresse"] = i
        elif "اسم" in a or "لقب" in a:
            res["nom"] = i
        elif "اختصاص" in a or "ختصاص" in a:
            res["specialite"] = i
    return res if {"tel", "adresse", "nom"} <= set(res) else None


def lire_pdf_justice(octets):
    import pdfplumber
    lignes, cols = [], None
    with pdfplumber.open(io.BytesIO(octets)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for r in table:
                    if "(cid:" in "".join(c or "" for c in r):
                        return []  # police illisible : PDF ignoré (pas de fiche fausse)
                    c2 = colonnes(r)
                    if c2:
                        cols = c2
                        continue
                    if not cols or len(r) <= max(cols.values()):
                        continue
                    nom = arabe(r[cols["nom"]])
                    if not nom or len(nom) < 4:
                        continue
                    lignes.append({"nom": nom, "adresse": arabe(r[cols["adresse"]]), "tel": r[cols["tel"]] or "",
                                   "specialite": arabe(r[cols["specialite"]]) if "specialite" in cols else None})
    return lignes


JUSTICE = {  # métier -> page qui liste les PDF par tribunal
    "notaire": "https://www.justice.gov.tn/index.php?id=367",
    "huissier": "https://www.justice.gov.tn/index.php?id=366",
    "traducteur": "https://www.justice.gov.tn/index.php?id=369",
}
MJ_NOM = {"fr": "le ministère de la Justice", "ar": "وزارة العدل"}


def gouv_fichier(nom):
    n = re.sub(r"^(n_|nh_|nh-|inter_|inter-|n-)", "", nom.lower())
    n = re.sub(r"[\d_-]+", " ", n.replace(".pdf", "")).strip()
    for mot in [n] + n.split():
        g = gouvernorat(mot)
        if g:
            return g
    for k, v in GOUV.items():
        if k.replace(" ", "") in n.replace(" ", "") and k.isascii():
            return v
    return None


def source_justice(metier):
    page = lire_url(JUSTICE[metier])
    pdfs = sorted(set(re.findall(r'href="([^"]+\.pdf)"', page)))
    pdfs = [p for p in pdfs if "/tableau" in p or "/interpretes_assermentes/tableau" in p or metier == "notaire" and "tableau_notaire" in p]
    fiches, vus = [], set()
    for p in pdfs:
        url = urllib.parse.urljoin("https://www.justice.gov.tn/", htmlmod.unescape(p))
        g = gouv_fichier(url.rsplit("/", 1)[-1])
        if not g:
            print(f"  {metier} : gouvernorat inconnu pour {url} (ignoré)")
            continue
        try:
            lignes = lire_pdf_justice(lire_url(url, binaire=True))
        except Exception as e:
            print(f"  {metier} : {url} illisible ({e})")
            continue
        for l in lignes:
            cle = (cle_nom(l["nom"]), g)
            if cle in vus:
                continue
            vus.add(cle)
            fiches.append({"id": f"off-mj-{metier}-{g}-{court_hash(cle_nom(l['nom']))}", "source": "officiel", "metier": metier,
                           "nom": l["nom"], "nom_ar": None, "gouvernorat": g, "ville": GOUV_FR[g], "adresse": propre(l["adresse"]),
                           "tel": telephone(l["tel"]), "site": None, "horaires": None, "lat": None, "lon": None,
                           "source_url": url, "releve": RELEVE, "source_nom": MJ_NOM,
                           **({"specialites": [l["specialite"]]} if l.get("specialite") else {})})
    return fiches


def source_onat():
    """Tableau de l'Ordre national des avocats : page Inertia (JSON dans data-page), 20 avocats par page."""
    fiches, page, derniere = [], 1, 1
    while page <= derniere:
        h = lire_url(f"https://avocat.org.tn/annuaire?page={page}")
        m = re.search(r'data-page="([^"]*)"', h)
        if not m:
            raise RuntimeError(f"page {page} sans données")
        a = json.loads(htmlmod.unescape(m.group(1)))["props"]["avocats"]
        derniere = a["last_page"]
        for x in a["data"]:
            g = gouvernorat((x.get("gouvernorat") or {}).get("intitule_fr") or "") or gouvernorat((x.get("section") or {}).get("intitule_fr") or "")
            nom = propre(x.get("nom_complet_ar") or x.get("nom_complet"))
            if not g or not nom or not x.get("matricule"):
                continue
            adresse = " ".join(p for p in [propre(x.get("adresse")), propre(x.get("code_postal")), propre(x.get("ville"))] if p)
            mat = re.sub(r"\D", "", x["matricule"].split("-")[0])
            fiches.append({"id": f"off-onat-{mat}", "source": "officiel", "metier": "avocat", "nom": nom, "nom_ar": None,
                           "gouvernorat": g, "ville": propre(x.get("ville")) or GOUV_FR[g], "adresse": adresse or None,
                           "tel": telephone(x.get("tel1"), x.get("gsm"), x.get("tel2"), x.get("gsm2")), "site": None, "horaires": None,
                           "lat": None, "lon": None, "source_url": f"https://avocat.org.tn/annuaire/{urllib.parse.quote(x['matricule'])}",
                           "releve": RELEVE, "source_nom": {"fr": "l'Ordre national des avocats de Tunisie", "ar": "الهيئة الوطنية للمحامين بتونس"}})
        page += 1
        time.sleep(0.5)  # politesse : un appel toutes les ~1 s
    return fiches


def source_oect():
    url = "https://oect.org.tn/wp-admin/admin-ajax.php?action=recherche_json&per_page=500&nom=&prenom=&email=&tel=&adresse=&gouvernorat=&conseil=&type=&annee=&etat=&alpha=&page={}"
    items, page = [], 1
    while True:
        d = json.loads(lire_url(url.format(page)))["data"]
        items += d["items"]
        if len(items) >= d["total"] or not d["items"]:
            break
        page += 1
        time.sleep(1)
    fiches = []
    for x in items:
        if (x.get("Etat") or "").strip() != "Inscrit":
            continue
        g = gouvernorat(x.get("Ville") or "")
        # Type "False" = expert-comptable (prénom + nom) ; "True" = société d'expertise (son nom est dans « Prenom »)
        nom = propre(f"{x.get('Prenom') or ''} {x.get('Nom') or ''}".title() if x.get("Type") == "False" else f"{x.get('Nom') or ''} {x.get('Prenom') or ''}")
        if not g or not nom:
            continue
        fiches.append({"id": f"off-oect-{re.sub(r'[^0-9A-Za-z]', '', str(x.get('Matricule') or x.get('ID')))}", "source": "officiel",
                       "metier": "comptable", "nom": nom, "nom_ar": None, "gouvernorat": g, "ville": GOUV_FR[g],
                       "adresse": propre(x.get("Adresse")), "tel": telephone(x.get("Tel")), "site": None, "horaires": None, "lat": None,
                       "lon": None, "source_url": "https://www.oect.org.tn/fr/annuaire",
                       "releve": RELEVE, "source_nom": {"fr": "l'Ordre des Experts Comptables de Tunisie", "ar": "هيئة الخبراء المحاسبين بالبلاد التونسية"}})
    return fiches


def source_oat():
    import pdfplumber
    accueil = lire_url("https://www.oat.tn/")
    liens = re.findall(r'href="([^"]*/oat24/files/OAT(\d{4})\.pdf)"', accueil)
    if not liens:
        raise RuntimeError("tableau de l'Ordre introuvable sur oat.tn")
    lien = max(liens, key=lambda l: l[1])[0]
    url = urllib.parse.urljoin("https://www.oat.tn/", lien)
    fiches, section = [], None
    with pdfplumber.open(io.BytesIO(lire_url(url, binaire=True))) as pdf:
        for page in pdf.pages:
            m = re.search(r"^\s*(\d)\s*-\s*Architectes", page.extract_text() or "", re.M)
            if m:
                section = m.group(1)
            if section != "1":  # 1 = architectes libéraux (cabinet ouvert au public) ; les autres sections : salariés, fonctionnaires
                continue
            for table in page.extract_tables():
                for r in table:
                    if len(r) < 7 or not r[1] or not re.match(r"^[A-Z]\d{6,}", r[1] or ""):
                        continue
                    nom = re.sub(r"^(Mme|Mr|Mlle)\s+", "", propre(r[2]) or "")
                    g = gouvernorat(r[4] or "")
                    if not nom or not g:
                        continue
                    fiches.append({"id": f"off-oat-{r[1].strip()}", "source": "officiel", "metier": "architecte", "nom": nom, "nom_ar": None,
                                   "gouvernorat": g, "ville": propre((r[3] or "").rsplit(" - ", 1)[-1]) or GOUV_FR[g],
                                   "adresse": propre(r[3]), "tel": telephone(r[5], r[6]), "site": None, "horaires": None, "lat": None,
                                   "lon": None, "source_url": url, "releve": RELEVE,
                                   "source_nom": {"fr": "l'Ordre des Architectes de Tunisie", "ar": "هيئة المهندسين المعماريين بالبلاد التونسية"}})
    return fiches


# ---------- 10/12/2026 (ANN.METIERS) : auxiliaires de justice dont les PDF utilisent des polices « (cid:N) » ----------
def dedoubler(mot):
    """Lettres écrites 2, 3 ou 4 fois (texte en gras dans le PDF) : « ففتتااههللاا » -> « فتاهلا »."""
    for k in (4, 3, 2):
        if len(mot) >= 2 * k and len(mot) % k == 0 and all(len(set(mot[i:i + k])) == 1 for i in range(0, len(mot), k)):
            return mot[::k]
    return mot


def nettoyer_cid(c):
    if c is None:
        return None
    c = re.sub(r"\(cid:\d+\)", " ", c).replace("ـ", "")
    return "\n".join(" ".join(dedoubler(m) for m in l.split()) for l in c.split("\n"))


NOM_AR_PROPRE = re.compile(r"[ء-ي]{2,}( [ء-ي]{2,})+")   # un mot d'une seule lettre = lettre perdue à la lecture
ADRESSE_PROPRE = re.compile(r"[ء-ي0-9 ,./°()'-]+")


def adresse_lisible(a):
    """Adresse gardée seulement si aucune lettre n'a été mal lue (lettres latines parasites, mots aux lettres doublées)."""
    a = propre(a)
    if not a or not ADRESSE_PROPRE.fullmatch(a) or any(re.search(r"(..)\1", m) and len(m) > 5 or re.fullmatch(r"(.)\1|.", m)
                                                       for m in a.split() if not m.isdigit() and m not in "-/.,"):
        return None
    return a


def gouv_texte(t):
    """Dernier nom de gouvernorat (en arabe) cité dans une adresse."""
    meilleur, pos = None, -1
    for k, v in GOUV.items():
        if not k.isascii():
            i = (t or "").rfind(k)
            if i > pos:
                meilleur, pos = v, i
    return meilleur


def lam_alef(t):
    """Ligatures lues à l'envers dans ces PDF : « امل » -> « الم » (début de mot), « اال » -> « الا », « جالل » -> « جلال » (fin de mot)."""
    t = re.sub(r"(^| )امل", r"\1الم", t or "")
    t = re.sub(r"(^| )اال", r"\1الا", t)
    return re.sub(r"(\S)الل(?= |$)", r"\1لال", t)


def lire_pdf_auxiliaires(octets):
    """Tableaux du ministère : en-tête cherché, colonnes nom / adresse / téléphone / spécialité / cour d'appel ; polices cid nettoyées."""
    import pdfplumber
    lignes, cols, specialite = [], None, None
    with pdfplumber.open(io.BytesIO(octets)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for r in table:
                    r = [nettoyer_cid(c) for c in r]
                    c2 = colonnes(r)
                    if c2:
                        cols = c2
                        cols.update({"circ": i for i, c in enumerate(r) if c and "استئناف" in arabe(c)})
                        continue
                    if not cols:
                        continue
                    r = r + [None] * 3
                    pris, ici = set(), {}
                    for k in ("nom", "tel", "adresse", "specialite", "circ"):   # cellule fusionnée : valeur parfois une colonne à côté de l'en-tête
                        if k in cols:
                            i = next((j for j in (cols[k], cols[k] - 1, cols[k] + 1) if 0 <= j < len(r) and r[j] and j not in pris), cols[k])
                            ici[k] = i
                            pris.add(i)
                    nom = lam_alef(arabe(r[ici["nom"]]))
                    if "specialite" in ici and r[ici["specialite"]]:
                        specialite = propre(arabe(r[ici["specialite"]]))
                    if not nom or not NOM_AR_PROPRE.fullmatch(nom):
                        continue   # nom mal lu (lettre perdue ou remplacée par un signe) : fiche non reprise plutôt que fausse
                    autres = [c for i, c in enumerate(r) if i not in (ici["nom"], ici["adresse"])]
                    lignes.append({"nom": nom, "adresse": lam_alef(arabe(r[ici["adresse"]])),
                                   "tel": telephone(r[ici["tel"]], *autres) or "",
                                   "specialite": specialite if "specialite" in ici else None,
                                   "circ": arabe(r[ici["circ"]]) if "circ" in ici else None})
    return lignes


AUXILIAIRES = {  # source -> (page du ministère, mot dans le nom des PDF, métier, préfixe, spécialité par PDF)
    "mj-expert": ("https://www.justice.gov.tn/index.php?id=472", "experts_judiciaires/", "expert-judiciaire", None),
    "mj-liquidateur": ("https://www.justice.gov.tn/index.php?id=281", "Liquidateurs_administrateurs_judiciaires/", "liquidateur",
                       {"mosafine": "مصف ومؤتمن عدلي", "falsa": "أمين فلسة ومتصرف قضائي"}),
    "mj-legiste": ("https://www.justice.gov.tn/index.php?id=282", "Medecins_legistes", "medecin-legiste",
                   {"med_legiste": "طب شرعي", "med-": "تقدير الضرر البدني"}),
}


def source_auxiliaires(nom_source):
    page_url, dossier, metier, specs = AUXILIAIRES[nom_source]
    page = lire_url(page_url)
    pdfs = sorted({p for p in re.findall(r'href="([^"]+\.pdf)"', page) if dossier in p
                   and not re.search(r"/(L_|A_|D_|loi|Arrete|manuel)", p, re.I)})
    if specs:
        pdfs = [p for p in pdfs if any(k in p.rsplit("/", 1)[-1] for k in specs)]
    fiches, index = [], {}
    for p in pdfs:
        url = urllib.parse.urljoin("https://www.justice.gov.tn/", htmlmod.unescape(p))
        fichier = url.rsplit("/", 1)[-1]
        g_fichier = gouv_fichier(fichier) if metier == "expert-judiciaire" else None
        spec_pdf = next((v for k, v in (specs or {}).items() if k in fichier), None)
        try:
            lignes = lire_pdf_auxiliaires(lire_url(url, binaire=True))
        except Exception as e:
            print(f"  {metier} : {url} illisible ({e})")
            continue
        for l in lignes:
            g = g_fichier or gouv_texte(l["adresse"]) or gouvernorat(l.get("circ") or "")
            if not g:
                continue
            spec = l.get("specialite") or spec_pdf
            cle = (cle_nom(l["nom"]), g)
            if cle in index:   # même personne dans deux listes (mandataire ET syndic) : une fiche, deux spécialités
                f = index[cle]
                if spec and spec not in f.setdefault("specialites", []):
                    f["specialites"].append(spec)
                continue
            f = {"id": f"off-{nom_source}-{g}-{court_hash(cle_nom(l['nom']))}", "source": "officiel", "metier": metier,
                 "nom": l["nom"], "nom_ar": None, "gouvernorat": g, "ville": GOUV_FR[g], "adresse": adresse_lisible(l["adresse"]),
                 "tel": telephone(l["tel"]), "site": None, "horaires": None, "lat": None, "lon": None,
                 "source_url": url, "releve": RELEVE, "source_nom": MJ_NOM, **({"specialites": [spec]} if spec else {})}
            index[cle] = f
            fiches.append(f)
    return fiches


# ---------- CNAM : prestataires de soins conventionnés (portail national des données ouvertes, licence ouverte) ----------
CNAM_URL = "https://catalog.data.gov.tn/dataset/liste-des-prestataires-de-soins-conventionnes"
CNAM_API = "https://catalog.data.gov.tn/api/3/action/datastore_search?resource_id=f4493093-7a8d-4424-86dc-a5347fba0686&limit=1000&offset={}&filters={}"
# Cliniques NON reprises : la CNAM les note au nom de chaque médecin conventionné (une clinique = plusieurs fausses fiches).
CNAM_METIER = {"LABORATOIRE D'ANALYSES": "laboratoire",
               "CABINET MEDICAL INDIVIDUEL": "medecin", "CABINET MEDICAL DE GROUPE": "medecin", "CABINET DE CHIRURGIE DENTAIRE": "dentiste",
               "CABINET DE KINESITHERAPIE": "kinesitherapeute", "OFFICINE DE JOUR": "pharmacie", "OFFICINE DE NUIT": "pharmacie"}
CNAM_SPECIALITE = {"MEDECIN DENTISTE": "dentiste", "PHYSIOTHERAPIE": "kinesitherapeute"}   # la spécialité prime sur la catégorie
CNAM_NOM = {"laboratoire": ("Laboratoire d'analyses", "مخبر تحاليل"), "medecin": ("Dr", "د."),
            "dentiste": ("Dr", "د."), "kinesitherapeute": ("Kinésithérapeute", "مختص في العلاج الطبيعي"), "pharmacie": ("Pharmacie", "صيدلية")}


def source_cnam(metiers_voulus):
    fiches = []
    for cat, metier_cat in CNAM_METIER.items():
        if metier_cat not in metiers_voulus and not (metier_cat == "medecin" and metiers_voulus & {"dentiste", "kinesitherapeute"}):
            continue
        offset = 0
        while True:
            d = json.loads(lire_url(CNAM_API.format(offset, urllib.parse.quote(json.dumps({"CATEGORIE_PRESTATAIRE": cat})))))["result"]
            for x in d["records"]:
                metier = CNAM_SPECIALITE.get(x.get("SPECIALITE"), metier_cat)   # 2 882 dentistes notés « cabinet médical individuel »
                if metier not in metiers_voulus:
                    continue
                g = gouvernorat(x.get("GOUVERNORAT") or "")
                personne = propre(f"{x.get('PRENOM') or ''} {x.get('NOM') or ''}".title())
                if not g or not personne:
                    continue
                avant = CNAM_NOM[metier][0]
                nom = f"{avant} {personne}" if avant else personne
                cp = str(x.get("CODE_POSTAL") or "").split(".")[0]
                adresse = " ".join(p for p in [propre((x.get("ADRESSE") or "").title()), cp if cp.isdigit() else None,
                                               propre((x.get("LOCALITE") or "").title())] if p)
                spec = propre((x.get("SPECIALITE") or "").capitalize())
                fiches.append({"id": f"off-cnam-{metier}-{g}-{court_hash(cle_nom(personne), adresse)}", "source": "officiel", "metier": metier,
                               "nom": nom, "nom_ar": None, "gouvernorat": g, "ville": propre((x.get("LOCALITE") or "").title()) or GOUV_FR[g],
                               "adresse": adresse or None, "tel": None, "site": None, "horaires": None, "lat": None, "lon": None,
                               "source_url": CNAM_URL, "releve": RELEVE,
                               "source_nom": {"fr": "la CNAM (prestataires conventionnés, données ouvertes publiées en 2023)",
                                              "ar": "الصندوق الوطني للتأمين على المرض (مقدمو الخدمات الصحية المتعاقدون، بيانات مفتوحة 2023)"},
                               **({"specialites": [spec]} if spec and metier in ("medecin", "laboratoire", "dentiste", "pharmacie", "kinesitherapeute") else {})})
            offset += 1000
            if offset >= d.get("total", 0) or not d["records"]:
                break
            time.sleep(1)
    return fiches


# ---------- Office National de l'Artisanat : liste des entreprises artisanales (artisanat.nat.tn) ----------
def source_ona():
    fiches, start, vus = [], 0, set()
    while True:
        h = lire_url(f"https://artisanat.nat.tn/annuaire/ets?view=artisants&start={start}")
        corps = h[h.find("<tbody"):h.find("</tbody>")]
        rangs = re.findall(r"<tr>(.*?)</tr>", corps, re.S)
        nouveaux = 0
        for rg in rangs:
            c = [propre(htmlmod.unescape(re.sub(r"<[^>]+>", " ", x))) for x in re.findall(r"<td[^>]*>(.*?)</td>", rg, re.S)]
            if len(c) < 8 or not (c[0] or "").isdigit() or c[0] in vus:
                continue
            vus.add(c[0])
            nouveaux += 1
            g = gouvernorat(c[5] or "") or gouv_texte(c[4] or "")
            if not g or not c[1]:
                continue
            fiches.append({"id": f"off-ona-{c[0]}", "source": "officiel", "metier": "cadeaux-artisanat", "nom": c[1], "nom_ar": None,
                           "gouvernorat": g, "ville": GOUV_FR[g], "adresse": c[4], "tel": telephone(c[6], c[7]), "site": None,
                           "horaires": None, "lat": None, "lon": None,
                           "source_url": f"https://artisanat.nat.tn/annuaire/ets?view=artisant&id={c[0]}", "releve": RELEVE,
                           "source_nom": {"fr": "l'Office National de l'Artisanat", "ar": "الديوان الوطني للصناعات التقليدية"},
                           **({"specialites": [re.sub(r"\s+-\s+([^-]+)$", lambda m: "" if gouvernorat(m.group(1)) else m.group(0), c[3])]}
                              if c[3] else {})})
        if not nouveaux or start > 5000:
            break
        start += 20
        time.sleep(1)
    return fiches


# ---------- INNORPI / RNE : registre du commerce, personnes morales (données ouvertes, 2016) ----------
# 11/12/2026 (Ahmed : « publier les sociétés de l'INNORPI maintenant », accord INNORPI + RNE) : SOCIÉTÉS seulement (le fichier ne contient
# que des personnes morales) ; champs publiés = dénomination FR / AR, activité, adresse du siège, gouvernorat. JAMAIS gérant ni bénéficiaires
# (colonnes absentes du fichier, et toute colonne inconnue est ignorée). Pas de téléphone : publiée seulement avec une adresse exacte (§ 82.9).
# D'abord les GROSSISTES (activité « بالجملة » : eaux, boissons, alimentaire) ; INNORPI_ACTIVITES s'élargira sur décision d'Ahmed.
INNORPI_URL = "https://catalog.data.gov.tn/dataset/tn-persones-morales"
INNORPI_CSV = ("https://catalog.data.gov.tn/dataset/30dd0ce6-1ec6-499e-b705-41b77a9b9578/resource/"
               "5354cc7d-e555-455d-9259-f002c18d2a9b/download/pmrcc.csv")
INNORPI_ACTIVITES = {"grossiste": r"بالجملة.*(مياه|ماء|مشروب|غازي|غذائي|مواد البناء)|(مياه|ماء|مشروب|غازي|غذائي|مواد البناء).*بالجملة",
                     # lot 1 (« oui » d'Ahmed, A.8, 11/12/2026) ; l'ordre compte : le 1er métier qui correspond l'emporte
                     "pieces-auto": r"قطع (ال)?غيار",
                     "patisserie": r"مرطبات|حلويات",
                     "restaurant": r"(^|\s)(ال)?مطعم|المطاعم",
                     "agence-voyage": r"وكال(ة|ات) (ال)?(أ|ا)سفار|وكالة سياحية|وكالة سفر",
                     "location-voiture": r"كراء (ال)?سيارات",
                     # lot 2 (11/12/2026, suite du « oui » d'Ahmed : informatique, bureaux d'études, formation, matériaux, cafés, boulangeries,
                     # agences immobilières) ; matériaux de construction en gros = grossiste (expression ci-dessus)
                     "informatique": r"(ال)?إعلامي|(ال)?اعلامي|برمجي|حواسيب|الحاسوب",
                     "bureau-etudes": r"مكتب (ال)?دراسات|دراسات فنية|دراسات هندسية|هندسة مدنية",
                     "centre-formation": r"تكوين",
                     "cafe": r"مقهى|مقاهي",
                     "boulangerie": r"مخبزة|مخابز",
                     "agence-immobiliere": r"وكالة عقارية|وساطة عقارية|وكالة للعقارات",
                     # lot 3 (12/12/2026, « tous les métiers possibles » d'Ahmed ; Pros : 1 électricien, 4 plombiers) : TRAVAUX seulement,
                     # les vendeurs (بيع / تجارة / بالجملة / توريد) restent dans Entreprises
                     "electricien": r"^(?!.*(بيع|تجارة|بالجملة|توريد)).*((أشغال|اشغال|تركيب|تمديد|إنجاز|انجاز|أعمال|اعمال)\s+(ال)?كهرباء"
                                    r"|الكهرباء العامة|كهرباء عامة|كهرباء البناء|الكهرباء المنزلية|تركيبات كهربائية|التركيبات الكهربائية)",
                     "plombier": r"^(?!.*(بيع|تجارة|بالجملة|توريد)).*(ترصيص|سباكة|القنوات الصحية|(أشغال|اشغال|تركيب)\s+(ال)?(تجهيزات|أدوات|ادوات) (ال)?صحية)"}
# 11/12/2026 (A.10 option B + A.11 solution 1, Ahmed) : 6e annuaire « Annuaire des entreprises Tunisie » (entreprises.clicvia.com) =
# le RESTE du registre (lot 3). Les métiers déjà publiés par Professionnels (lots 1-2, sauf les grossistes) n'y vont pas ; les grossistes
# vont dans les deux (dans Entreprises : carte seulement, sans page, tant qu'il n'y a pas de téléphone). L'ordre compte (1er qui correspond).
INNORPI_PROS_SEULS = {k: v for k, v in INNORPI_ACTIVITES.items() if k != "grossiste"}
ALIM = r"(غذائي|مياه|ماء|مشروب|غازي|حليب|ألبان|البان|قهوة|سكر|حبوب|خضر|غلال|لحوم|دواجن|أسماك|اسماك|زيت|توابل|عجين)"
INNORPI_ENTREPRISES = {
    "grossiste-alimentaire": rf"(بالجملة|الجملة).*{ALIM}|{ALIM}.*(بالجملة|الجملة)",
    "grossiste": r"بالجملة|الجملة",
    "import-export": r"توريد|تصدير|تجارة (ال)?دولية|التجارة الدولية|التجارة العالمية|تجارة عالمية|مصدرة كليا",
    "fournisseur": r"تزويد|توزيع|مزود",
    "centre-appel": r"مركز نداء|مراكز النداء|مركز اتصال",
    "promoteur-immobilier": r"بعث العقاري|باعث عقاري|بعث عقاري|الترقية العقارية|ترقية عقارية|باعث عقارى",
    "entreprise-btp": r"مقاول|أشغال|اشغال|الأشغال|الاشغال",
    "transport-marchandises": r"نقل (ال)?بضائع|نقل (ال)?سلع|نقل المحروقات|الشحن",
    "nettoyage": r"تنظيف",
    "peche": r"الصيد البحري|صيد بحري|منتوجات البحر|منتجات البحر|أسماك|الاسماك|الأسماك",
    "agriculture": r"فلاحي|فلاحة|الفلاحة|زراع|خضر|غلال|تربية (ال)?(ماشية|دواجن|أبقار|الأبقار)|زيت الزيتون|زياتين|مشاتل",
    "maintenance-industrielle": r"صيانة صناعية|الصيانة الصناعية|صيانة (ال)?معدات|صيانة (ال)?آلات|صيانة (ال)?الات",
    "textile-habillement": r"خياطة|الخياطة|صناعة (ال)?ملابس|صنع (ال)?ملابس|النسيج|نسيج|الأحذية|الاحذية|أحذية|احذية",
    "materiel-medical": r"(ال)?طبية|شبه طبية|شبه الطبية",
    "cosmetique-parfumerie": r"تجميل|عطور|العطور",
    "commerce-vetements": r"ملابس|الملابس|ألبسة|البسة",
    "meubles": r"أثاث|اثاث|الاثاث|الأثاث|مفروشات",
    "materiaux-quincaillerie": r"حديدية|مواد (ال)?بناء|العقاقير|عقاقير|(ال)?مواد (ال)?صحية|الدهن|دهانات",
    "travaux-electricite": r"كهرباء|الكهرباء|كهربائية|الكهربائية",
    "entretien-vehicules": r"صيانة (ال)?سيارات|ميكانيك|إصلاح (ال)?سيارات|اصلاح (ال)?سيارات",
    "publicite-evenementiel": r"إشهار|اشهار|الإشهار|الاشهار|تظاهرات|السمعي البصري|اتصال وتسويق",
    "conseil": r"استشار|دراسات|مساعدة فنية|تدقيق",
    "industrie": r"صناعة|صنع|تصنيع|تحويل",
    "alimentation-generale": r"(ال)?مواد (ال)?غذائية",
    "commerce-divers": r"بيع|تجارة|التجارة|شراء",
}
INNORPI_CHAMPS = ("N_REGISTRE", "NOM_SOCIETE_FR", "NOM_SOCIETE_AR", "NOM_COMMERCIAL_FR", "NOM_COMMERCIAL_AR", "ADRESSE",
                  "DETAIL_ACTIVITE_AR", "GOUVERNORAT_AR")   # seules colonnes lues


def gouv_innorpi(g, adresse):
    """« تونس 1 », « سوسة 2 », « إريانة », « بنعروس », « سيدي بو زيد » -> identifiant ; vide : gouvernorat cité dans l'adresse."""
    n = re.sub(r"[0-9]", " ", g or "").replace("إ", "ا").replace("أ", "ا")
    n = re.sub(r"\s+", " ", n).strip()
    n = {"بنعروس": "بن عروس", "سيدي بو زيد": "سيدي بوزيد"}.get(n, n)
    return gouvernorat(n) or gouvernorat(n.replace("ا", "أ", 1)) or gouv_texte(adresse or "")


def nom_innorpi(t):
    """« STE X <ENSEIGNE> » -> « STE X « ENSEIGNE » » : les chevrons < > du registre ne vont jamais dans une page (titre trop long, 11/12/2026)."""
    t = re.sub(r"<\s*([^<>]*?)\s*>", r"« \1 »", propre(t) or "")
    t = re.sub(r"\s+", " ", t.replace("<", " ").replace(">", " ")).strip()
    t = re.sub(r"^[.\-_,;:*/\s]+", "", t).strip()   # « ..ABOU GHAZALA » -> « ABOU GHAZALA » (points de tête du registre)
    m = re.fullmatch(r"(['\"`’])\s*(.+?)\s*\1\s*(.*)", t)   # 12/12/2026 : « ' COG DISTRIBUTION ' S A R L » -> « COG DISTRIBUTION S A R L »
    if m:
        t = (m.group(2) + " " + m.group(3)).strip()
    return re.sub(r"^['\"`’\s]+|['\"`’\s]+$", "", t).strip() or None


def classer_innorpi(act, activites, exclure=None):
    """Métier d'une activité du registre pour un site (None = pas pour ce site). Même règle que source_innorpi (testée)."""
    if exclure and any(re.search(r, act) for r in exclure.values()):
        return None
    return next((m for m, r in activites.items() if re.search(r, act)), None)


def source_innorpi(lire=None, activites=None, exclure=None):
    """activites : métiers -> expression (INNORPI_ACTIVITES par défaut) ; exclure : expressions dont l'activité est laissée à un autre site."""
    activites = activites or INNORPI_ACTIVITES
    import csv
    import io
    texte = lire() if lire else lire_url(INNORPI_CSV)
    fiches, vus = [], set()
    for x in csv.DictReader(io.StringIO(texte.lstrip("\ufeff"))):
        x = {k: (x.get(k) or "") for k in INNORPI_CHAMPS}
        act = propre(x["DETAIL_ACTIVITE_AR"]) or ""
        metier = classer_innorpi(act, activites, exclure)
        if not metier:
            continue
        reg = re.sub(r"\D", "", x["N_REGISTRE"])
        nom_fr = nom_innorpi(x["NOM_COMMERCIAL_FR"]) or nom_innorpi(x["NOM_SOCIETE_FR"])
        nom_ar = nom_innorpi(x["NOM_COMMERCIAL_AR"]) or nom_innorpi(x["NOM_SOCIETE_AR"])
        adresse = propre(x["ADRESSE"])
        g = gouv_innorpi(x["GOUVERNORAT_AR"], adresse)
        if not reg or reg in vus or not g or not (nom_fr or nom_ar) or not adresse:
            continue
        vus.add(reg)
        fiches.append({"id": f"off-innorpi-{court_hash(reg)}", "source": "officiel", "metier": metier,
                       "nom": nom_fr or nom_ar, "nom_ar": nom_ar if nom_fr else None, "gouvernorat": g, "ville": GOUV_FR[g],
                       "adresse": adresse, "tel": None, "site": None, "horaires": None, "lat": None, "lon": None,
                       "specialites": [act], "source_url": INNORPI_URL, "releve": RELEVE,
                       "source_court": {"fr": "registre du commerce (INNORPI / RNE, 2016)", "ar": "السجل التجاري (2016)"},
                       "source_nom": {"fr": "l'INNORPI / RNE (registre du commerce, données 2016)",
                                      "ar": "المعهد الوطني للمواصفات والملكية الصناعية / السجل الوطني للمؤسسات (بيانات 2016)"}})
    return fiches


SOURCES = {
    "avocats-notaires-tunisie": {"onat": source_onat, "mj-notaire": lambda: source_justice("notaire"),
                                 "mj-huissier": lambda: source_justice("huissier"), "mj-traducteur": lambda: source_justice("traducteur"),
                                 "mj-expert": lambda: source_auxiliaires("mj-expert"),
                                 "mj-liquidateur": lambda: source_auxiliaires("mj-liquidateur"),
                                 "mj-legiste": lambda: source_auxiliaires("mj-legiste")},
    "comptables-tunisie": {"oect": source_oect},
    "professionnels-tunisie": {"oat": source_oat, "ona": source_ona,
                               "cnam-labos": lambda: source_cnam({"laboratoire"}),
                               "cnam": lambda: source_cnam({"medecin", "dentiste", "kinesitherapeute", "pharmacie"}),
                               "apii": lambda: source_apii_site(True),   # avant l'INNORPI : l'APII prime sur les doublons
                               "innorpi": source_innorpi},
    "entreprises-tunisie": {"apii": lambda: source_apii_site(False),
                            "innorpi": lambda: source_innorpi(activites=INNORPI_ENTREPRISES, exclure=INNORPI_PROS_SEULS)},
}
# ---------- APII : annuaire officiel des entreprises industrielles (12/12/2026, autorisation écrite de l'APII obtenue par Ahmed) ----------
# Relevé par tools/source_apii.py (sociétés seulement : jamais Responsable, e-mail, fax, capital, emploi). ~4 500 fiches à 1 requête / 2 s :
# le robot lit au plus APII_BUDGET minutes par nuit (12 par défaut) et reprend la nuit suivante grâce au cache APII_CACHE (actions/cache) ;
# un relevé pas fini n'est PAS une panne (anciennes fiches gardées ; rouge seulement après 40 jours sans relevé réussi, comme les autres).
# Une société dans UN SEUL annuaire : ce qui est clairement travaux / artisans (menuiseries) va dans Professionnels, tout le reste dans
# Entreprises. Doublon avec l'INNORPI (même nom + même gouvernorat) : UNE fiche, l'APII prime (téléphone, adresse récente) ; le nom arabe
# du registre est repris s'il manque.
APII_PROS = {"menuisier": r"charpentes et (de )?menuiseries", "aluminium-vitrerie": r"menuiseries et fermetures metalliques"}


def classer_apii_pros(activite):
    """Métier de Professionnels d'une activité de l'APII (1re activité seulement), sinon None (-> Entreprises)."""
    premiere = sans_accents(activite or "").lower().split(" - ")[0]
    return next((m for m, r in APII_PROS.items() if re.search(r, premiere)), None)


def source_apii_site(pour_pros):
    import os
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
    import source_apii as APII
    cache = os.path.expanduser(os.environ["APII_CACHE"]) if os.environ.get("APII_CACHE") else None
    budget = float(os.environ.get("APII_BUDGET", "12")) * 60
    if os.environ.get("GITHUB_ENV") and not HORS_LIGNE:   # le robot garde le cache (reprise la nuit suivante)
        with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8", newline="\n") as e:
            e.write("APII_CACHE_SAVE=1\n")
    if pour_pros:
        filtre = lambda x: bool(classer_apii_pros(x["activite"]))   # noqa: E731 (~100 fiches lues au lieu de 4 500)
        classer = lambda s, a, p: classer_apii_pros(a)   # noqa: E731
    else:
        filtre = lambda x: not classer_apii_pros(x["activite"])   # noqa: E731
        classer = lambda s, a, p: None if classer_apii_pros(a) else APII.metier_apii(s, a, p)   # noqa: E731
    vues = []
    try:
        fiches = APII.source_apii(cache=cache, filtre=filtre, classer=classer, budget=budget, vues=vues,
                                  journal=lambda m: print(f"  apii : {m}", flush=True))
    except APII.EnCours as e:
        raise ReleveEnCours(str(e))
    # sociétés de l'APII rangées dans l'AUTRE annuaire : gardées ici (fichier) pour écarter leurs doublons du registre INNORPI, même les
    # nuits sans relevé APII (une société dans UN SEUL annuaire, l'APII prime)
    autre = sorted({(cle_nom(v["nom"]), v["gouvernorat"]) for v in vues if not filtre(v)})
    if fiches:
        APII_AUTRE.write_text(json.dumps({"releve": RELEVE, "cles": autre}, ensure_ascii=False, separators=(",", ":")) + "\n",
                              encoding="utf-8", newline="\n")
    return fiches


APII_AUTRE = DONNEES / "apii-autre-annuaire.json"


class ReleveEnCours(RuntimeError):
    """Relevé long pas fini ce soir (APII) : suite au prochain passage, pas une panne."""


# Métiers de chaque source : une source dont AUCUN métier n'est encore dans config.json attend (pas relevée, pas rouge).
METIERS_SOURCE = {"mj-expert": {"expert-judiciaire"}, "mj-liquidateur": {"liquidateur"}, "mj-legiste": {"medecin-legiste"}}
# Sources prêtes mais EN ATTENTE (10/12/2026) : trop de fiches pour l'accueil actuel du moteur (toute la liste est chargée au 1er geste :
# 9 290 avocats = ~12 Mo et ~150 000 éléments sur un téléphone, contre la règle § 60). À activer (retirer d'ici) quand le moteur n'affichera
# que la page visible (ANN.LISTE-LEGERE de la liste de travail). Le relevé a été essayé : 9 290 avocats lus, 5 935 nouveaux après doublons.
# 10/12/2026 : ONAT ACTIVÉ (liste légère du moteur en place : petit index + paquets de 50 cartes pour la page affichée).
# 11/12/2026 : CNAM ACTIVÉE dans Professionnels (« CNAM oui dans Pros », Ahmed ; ANN.CNAM) : spécialité officielle gardée -> 3e niveau.
EN_ATTENTE = {}
# 16/12/2026 (Ahmed : « n'écris pas, et garde la liste en attendant ») : liste FIGÉE = fiches gardées telles quelles, plus relevée, jamais rouge.
# (EN_ATTENTE ne convient pas : ses fiches off- seraient retirées.) Retirer la ligne pour reprendre le relevé (ex. autorisation écrite).
FIGEES = {"oect": "nouveau site de l'OECT : collecte automatisée interdite (CGU) et /livewire/ fermé aux robots ; liste du 10/12/2026 gardée"}
PREFIXES = {"onat": "off-onat-", "mj-notaire": "off-mj-notaire-", "mj-huissier": "off-mj-huissier-", "mj-traducteur": "off-mj-traducteur-",
            "oect": "off-oect-", "oat": "off-oat-", "mj-expert": "off-mj-expert-", "mj-liquidateur": "off-mj-liquidateur-",
            "mj-legiste": "off-mj-legiste-", "ona": "off-ona-",
            "cnam-labos": ("off-cnam-laboratoire-",),
            "cnam": ("off-cnam-medecin-", "off-cnam-dentiste-", "off-cnam-kinesitherapeute-", "off-cnam-pharmacie-"), "innorpi": "off-innorpi-", "apii": "off-apii-"}
SEULEMENT = set(sys.argv[sys.argv.index("--seulement") + 1].split(",")) if "--seulement" in sys.argv else None


def en_retard(e, aujourdhui):
    """Vrai retard (10/12/2026) : plus de RETARD_MAX jours depuis le dernier relevé réussi ; pour une source JAMAIS relevée, depuis son
    1er essai (« essai_depuis »). Avant : une source neuve en panne passagère était rouge dès le 1er jour (oat, 10/12/2026)."""
    e = e or {}
    depuis = e.get("reussi") or e.get("essai_depuis")
    if not depuis:
        return False   # jamais essayée : le relevé de ce passage l'essaie (et note essai_depuis s'il échoue)
    return (aujourdhui - datetime.date.fromisoformat(depuis)).days > RETARD_MAX


def lire_json(p, defaut):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return defaut


def principal():
    test = RACINE / "tools" / "test_site.mjs"
    if test.exists() and '"zzzzqqq"' in test.read_text(encoding="utf-8"):
        # 10/12/2026 : le test « recherche sans résultat » tape « zzzzqqq », qui « au son » devient « zk » et TROUVE les nouvelles fiches
        # (Zekri, Zakaria…) -> test rouge, publication bloquée. Relevé suspendu tant que le test n'utilise pas un mot vraiment absent.
        print("Listes officielles : en attente de la correction du test « zzzzqqq » de tools/test_site.mjs (moteur)")
        return
    sources = {k: v for k, v in SOURCES.get(CONF.get("id"), {}).items() if k not in EN_ATTENTE}
    for k in SOURCES.get(CONF.get("id"), {}):
        if k in EN_ATTENTE:
            print(f"{k} : en attente ({EN_ATTENTE[k]})")
    if not sources:
        print(f"{CONF.get('id')} : aucune liste officielle à relever")
        return
    etat = lire_json(ETAT, {})
    metiers = {m["id"] for m in CONF["metiers"]}
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
    import manuels as MORCEAUX   # fiches découpées en morceaux (§ 84, 11/12/2026)
    manuels = MORCEAUX.lire(DONNEES)
    anciennes = manuels["fiches"]
    autres = [f for f in anciennes if not f["id"].startswith("off-")]
    officielles = {k: [f for f in anciennes if f["id"].startswith(p)] for k, p in PREFIXES.items() if k in sources}
    attente_metier = set()
    for nom, fonction in sources.items():
        if METIERS_SOURCE.get(nom) and not (METIERS_SOURCE[nom] & metiers):
            print(f"{nom} : en attente du métier {', '.join(sorted(METIERS_SOURCE[nom]))} dans config.json (ANN.METIERS)")
            attente_metier.add(nom)
            continue
        if nom in FIGEES:
            print(f"{nom} : liste figée, fiches gardées ({FIGEES[nom]})")
            continue
        if SEULEMENT is not None and nom not in SEULEMENT:
            continue   # --seulement a,b : les autres sources gardent leurs fiches sans relevé
        dernier = (etat.get(nom) or {}).get("reussi")
        jours = JOURS_SOURCE.get(nom, JOURS)
        if not FORCE and dernier and (AUJOURDHUI - datetime.date.fromisoformat(dernier)).days < jours:
            print(f"{nom} : relevé du {dernier}, prochain dans {jours - (AUJOURDHUI - datetime.date.fromisoformat(dernier)).days} jour(s)")
            continue
        try:
            nouvelles = [f for f in fonction() if f["metier"] in metiers]
        except ReleveEnCours as e:
            print(f"{nom} : {e} -> anciennes fiches gardées")
            etat[nom] = {**(etat.get(nom) or {}), "en_cours": RELEVE, "avance": str(e)[:200]}
            etat[nom].setdefault("essai_depuis", AUJOURDHUI.isoformat())
            continue
        except Exception as e:
            print(f"{nom} : PANNE ({e}) -> anciennes fiches gardées")
            etat[nom] = {**(etat.get(nom) or {}), "panne": RELEVE, "erreur": str(e)[:200]}
            etat[nom].setdefault("essai_depuis", AUJOURDHUI.isoformat())
            continue
        avant = len(officielles[nom])
        if avant and len(nouvelles) < avant / 2:
            print(f"{nom} : {len(nouvelles)} fiches contre {avant} la dernière fois (chute de plus de moitié) -> anciennes gardées")
            etat[nom] = {**(etat.get(nom) or {}), "panne": RELEVE, "erreur": f"chute {avant} -> {len(nouvelles)}"}
            etat[nom].setdefault("essai_depuis", AUJOURDHUI.isoformat())
            continue
        anciens_releves = {f["id"]: f.get("releve") for f in officielles[nom]}
        par_id = {a["id"]: a for a in officielles[nom]}
        for f in nouvelles:   # date de 1re apparition gardée si la fiche n'a pas changé (pas de faux « mis à jour »)
            ancienne = par_id.get(f["id"])
            if nom == "apii" and ancienne and ancienne.get("nom_ar") and not f.get("nom_ar"):
                f["nom_ar"] = ancienne["nom_ar"]   # nom arabe repris du registre INNORPI lors d'une fusion : gardé d'un relevé à l'autre
            if ancienne and {k: v for k, v in ancienne.items() if k != "releve"} == {k: v for k, v in f.items() if k != "releve"}:
                f["releve"] = anciens_releves[f["id"]]
        officielles[nom] = nouvelles
        etat[nom] = {"reussi": AUJOURDHUI.isoformat(), "nombre": len(nouvelles)}   # « en_cours », « panne » effacés
        print(f"{nom} : {len(nouvelles)} fiches lues (avant : {avant})")
    # doublons : contre les fiches existantes (OSM, pages publiques, inscrits, reprises) puis entre listes officielles
    existantes = autres + lire_json(DONNEES / "osm.json", {"fiches": []})["fiches"] + lire_json(DONNEES / "inscrits.json", {"fiches": []})["fiches"] \
        + lire_json(DONNEES / "importes.json", {"fiches": []})["fiches"]
    tels = {(f.get("metier"), telephone(f.get("tel"))) for f in existantes if telephone(f.get("tel"))}
    noms = {(f.get("metier"), cle_nom(f.get("nom")), f.get("gouvernorat")) for f in existantes} | \
           {(f.get("metier"), cle_nom(f.get("nom_ar")), f.get("gouvernorat")) for f in existantes if f.get("nom_ar")}
    r = lire_json(DONNEES / "retraits.json", {})
    retraits = set(r.get("ids", []) if isinstance(r, dict) else r)
    gardees, ids, doublons, fusions = [], set(), 0, 0
    apii = {(cle_nom(f["nom"]), f["gouvernorat"]): f for f in officielles.get("apii", [])}
    autre_annuaire = {tuple(c) for c in lire_json(APII_AUTRE, {}).get("cles", [])} if "apii" in sources else set()
    laissees = 0
    for nom in sources:
        for f in officielles.get(nom, []):
            if nom != "apii" and f["id"].startswith("off-innorpi-") and f["metier"] != "grossiste" \
                    and (cle_nom(f["nom"]), f["gouvernorat"]) in autre_annuaire:
                laissees += 1   # société de l'APII publiée par l'autre annuaire (grossistes : exception voulue, dans les deux)
                continue
            if nom != "apii" and f["id"].startswith("off-innorpi-") and (cle_nom(f["nom"]), f["gouvernorat"]) in apii:
                a = apii[(cle_nom(f["nom"]), f["gouvernorat"])]   # même société dans l'APII : une seule fiche, l'APII prime
                cle = cle_nom(f["nom"])
                if not a.get("nom_ar") and f.get("nom_ar") and (" " in cle or len(cle) >= 6):   # nom trop court (« ELLE ») : pas de nom arabe repris
                    a["nom_ar"] = f["nom_ar"]
                fusions += 1
                continue
            t = telephone(f.get("tel"))
            k = (f["metier"], cle_nom(f["nom"]), f["gouvernorat"])
            if f["id"] in ids or (t and (f["metier"], t) in tels) or k in noms:
                doublons += 1
                continue
            ids.add(f["id"])   # même téléphone DANS une liste officielle = même cabinet (associés, société) : chacun garde sa fiche
            noms.add(k)
            gardees.append(f)
    manuels["fiches"] = autres + gardees
    MORCEAUX.ecrire(DONNEES, manuels)
    ETAT.write_text(json.dumps(etat, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    vieilles = [n for n in sources if n not in attente_metier and n not in FIGEES and (SEULEMENT is None or n in SEULEMENT) and en_retard(etat.get(n), AUJOURDHUI)]
    for n in sources:   # panne en cours mais pas encore un vrai retard : dit dans le journal, sans rouge
        if n not in vieilles and (etat.get(n) or {}).get("panne"):
            print(f"::warning::{n} : panne depuis le {etat[n]['panne']} ({etat[n].get('erreur', '')[:120]}), anciennes fiches gardées ; "
                  f"rouge seulement après {RETARD_MAX} jours sans relevé réussi")
    joignables = sum(1 for f in gardees if f.get("tel") or f.get("adresse"))
    if fusions or laissees:
        print(f"APII / INNORPI : {fusions} sociétés dans les deux listes -> une seule fiche (APII) ; "
              f"{laissees} laissées à l'autre annuaire (APII)")
    print(f"Listes officielles : {len(gardees)} fiches gardées ({joignables} avec téléphone ou adresse), {doublons} doublons écartés, "
          f"retraits respectés : {len([f for f in gardees if f['id'] in retraits])} (le moteur les cache)")
    if vieilles:   # jamais d'échec en silence : une liste non relevée depuis plus de 40 jours rend le robot rouge
        print(f"::error::Listes officielles sans relevé réussi depuis plus de {RETARD_MAX} jours : {', '.join(vieilles)}")
        sys.exit(1)


if __name__ == "__main__":
    principal()
