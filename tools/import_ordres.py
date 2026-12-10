"""Listes OFFICIELLES des Ordres et organismes -> fiches de l'annuaire (règle § 82, ANN.ORDRES, oui d'Ahmed du 10/12/2026).
  python tools/import_ordres.py            (depuis le dossier du site ; robot maj.yml : relevé seulement si le dernier a plus de 28 jours)
  python tools/import_ordres.py --force    (relevé tout de suite)
  python tools/import_ordres.py --hors-ligne DOSSIER   (essai avec des fichiers déjà téléchargés, sans réseau)

Sources (choisies par config.json -> id de l'annuaire) :
  avocats-notaires-tunisie : Ordre national des avocats (avocat.org.tn/annuaire, tableau public, 20 avocats par page ; EN ATTENTE, voir EN_ATTENTE)
                             + ministère de la Justice : tableaux des notaires (عدول الإشهاد), huissiers (عدول منفذون),
                               traducteurs assermentés (PDF par tribunal de 1re instance, justice.gov.tn id=367, 366, 369)
  comptables-tunisie       : Ordre des Experts Comptables (oect.org.tn, recherche publique de l'annuaire des membres)
  professionnels-tunisie   : Ordre des Architectes (oat.tn, « Tableau de l'Ordre », PDF publié chaque année, architectes libéraux)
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
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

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
            with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90) as r:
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
                       "lon": None, "source_url": "https://www.oect.org.tn/recherche-annuaire-des-membres-de-lordre-des-experts-comptables-de-tunisie/",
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


SOURCES = {
    "avocats-notaires-tunisie": {"onat": source_onat, "mj-notaire": lambda: source_justice("notaire"),
                                 "mj-huissier": lambda: source_justice("huissier"), "mj-traducteur": lambda: source_justice("traducteur")},
    "comptables-tunisie": {"oect": source_oect},
    "professionnels-tunisie": {"oat": source_oat},
}
# Sources prêtes mais EN ATTENTE (10/12/2026) : trop de fiches pour l'accueil actuel du moteur (toute la liste est chargée au 1er geste :
# 9 290 avocats = ~12 Mo et ~150 000 éléments sur un téléphone, contre la règle § 60). À activer (retirer d'ici) quand le moteur n'affichera
# que la page visible (ANN.LISTE-LEGERE de la liste de travail). Le relevé a été essayé : 9 290 avocats lus, 5 935 nouveaux après doublons.
EN_ATTENTE = {"onat": "ANN.LISTE-LEGERE : accueil du moteur à alléger avant 9 290 fiches de plus"}
PREFIXES = {"onat": "off-onat-", "mj-notaire": "off-mj-notaire-", "mj-huissier": "off-mj-huissier-", "mj-traducteur": "off-mj-traducteur-",
            "oect": "off-oect-", "oat": "off-oat-"}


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
    manuels = lire_json(MANUELS, {"fiches": []})
    anciennes = manuels["fiches"]
    autres = [f for f in anciennes if not f["id"].startswith("off-")]
    officielles = {k: [f for f in anciennes if f["id"].startswith(p)] for k, p in PREFIXES.items() if k in sources}
    for nom, fonction in sources.items():
        dernier = (etat.get(nom) or {}).get("reussi")
        if not FORCE and dernier and (AUJOURDHUI - datetime.date.fromisoformat(dernier)).days < JOURS:
            print(f"{nom} : relevé du {dernier}, prochain dans {JOURS - (AUJOURDHUI - datetime.date.fromisoformat(dernier)).days} jour(s)")
            continue
        try:
            nouvelles = [f for f in fonction() if f["metier"] in metiers]
        except Exception as e:
            print(f"{nom} : PANNE ({e}) -> anciennes fiches gardées")
            etat[nom] = {**(etat.get(nom) or {}), "panne": RELEVE, "erreur": str(e)[:200]}
            continue
        avant = len(officielles[nom])
        if avant and len(nouvelles) < avant / 2:
            print(f"{nom} : {len(nouvelles)} fiches contre {avant} la dernière fois (chute de plus de moitié) -> anciennes gardées")
            etat[nom] = {**(etat.get(nom) or {}), "panne": RELEVE, "erreur": f"chute {avant} -> {len(nouvelles)}"}
            continue
        anciens_releves = {f["id"]: f.get("releve") for f in officielles[nom]}
        for f in nouvelles:   # date de 1re apparition gardée si la fiche n'a pas changé (pas de faux « mis à jour »)
            ancienne = next((a for a in officielles[nom] if a["id"] == f["id"]), None)
            if ancienne and {k: v for k, v in ancienne.items() if k != "releve"} == {k: v for k, v in f.items() if k != "releve"}:
                f["releve"] = anciens_releves[f["id"]]
        officielles[nom] = nouvelles
        etat[nom] = {"reussi": AUJOURDHUI.isoformat(), "nombre": len(nouvelles)}
        print(f"{nom} : {len(nouvelles)} fiches lues (avant : {avant})")
    # doublons : contre les fiches existantes (OSM, pages publiques, inscrits, reprises) puis entre listes officielles
    existantes = autres + lire_json(DONNEES / "osm.json", {"fiches": []})["fiches"] + lire_json(DONNEES / "inscrits.json", {"fiches": []})["fiches"] \
        + lire_json(DONNEES / "importes.json", {"fiches": []})["fiches"]
    tels = {(f.get("metier"), telephone(f.get("tel"))) for f in existantes if telephone(f.get("tel"))}
    noms = {(f.get("metier"), cle_nom(f.get("nom")), f.get("gouvernorat")) for f in existantes} | \
           {(f.get("metier"), cle_nom(f.get("nom_ar")), f.get("gouvernorat")) for f in existantes if f.get("nom_ar")}
    r = lire_json(DONNEES / "retraits.json", {})
    retraits = set(r.get("ids", []) if isinstance(r, dict) else r)
    gardees, ids, doublons = [], set(), 0
    for nom in sources:
        for f in officielles.get(nom, []):
            t = telephone(f.get("tel"))
            k = (f["metier"], cle_nom(f["nom"]), f["gouvernorat"])
            if f["id"] in ids or (t and (f["metier"], t) in tels) or k in noms:
                doublons += 1
                continue
            ids.add(f["id"])   # même téléphone DANS une liste officielle = même cabinet (associés, société) : chacun garde sa fiche
            noms.add(k)
            gardees.append(f)
    manuels["fiches"] = autres + gardees
    MANUELS.write_text(json.dumps(manuels, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    ETAT.write_text(json.dumps(etat, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    vieilles = [n for n in sources if not (etat.get(n) or {}).get("reussi")
                or (AUJOURDHUI - datetime.date.fromisoformat(etat[n]["reussi"])).days > 40]
    joignables = sum(1 for f in gardees if f.get("tel") or f.get("adresse"))
    print(f"Listes officielles : {len(gardees)} fiches gardées ({joignables} avec téléphone ou adresse), {doublons} doublons écartés, "
          f"retraits respectés : {len([f for f in gardees if f['id'] in retraits])} (le moteur les cache)")
    if vieilles:   # jamais d'échec en silence : une liste non relevée depuis plus de 40 jours rend le robot rouge
        print(f"::error::Listes officielles sans relevé réussi depuis plus de 40 jours : {', '.join(vieilles)}")
        sys.exit(1)


if __name__ == "__main__":
    principal()
