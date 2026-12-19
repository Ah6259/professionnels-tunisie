"""APII : annuaire officiel des entreprises industrielles (tunisieindustrie.nat.tn) -> fiches des annuaires, au même format que
source_innorpi() de import_ordres.py (règle § 82 ; autorisation de l'APII obtenue par Ahmed le 12/12/2026).

Ce que publie l'APII : les établissements industriels actifs de 10 emplois et plus (~4 519). Recherche publique par gouvernorat
(30 entreprises par page, pages suivantes dans la même session), puis une fiche par entreprise (dbi.asp?action=result&ident=N).

SOCIÉTÉS SEULEMENT : seules ces lignes de la fiche sont lues -> dénomination, raison sociale, secteur, activités, produits, adresse
usine, gouvernorat, délégation, téléphone siège/usine, URL. JAMAIS la ligne « Responsable » (nom d'une personne), ni e-mail, fax,
capital, emploi, partenaires (liste blanche LIGNES ci-dessous ; toute autre ligne est ignorée).

Politesse : 1 requête toutes les 2 s au plus (PAUSE), User-Agent honnête, 3 essais avec attente croissante si coupure, cache local
(une page = un fichier) : un relevé coupé reprend où il s'était arrêté.

  python tools/source_apii.py --cache DOSSIER --sortie fichier.json [--priorite-basse] [--gouvernorats 22,03]
  python tools/source_apii.py --joignable   (un seul appel : le site de l'APII répond-il d'ici ? oui/non, jamais rouge)
  source_apii(lire=None, cache=None, gouvernorats=None, metiers=None, journal=None, filtre=None, classer=None, budget=None)
     lire(cle) -> HTML (essai sans réseau ; cle = « liste-<code gouvernorat>-<page> » ou « fiche-<ident> »)
     metiers   : identifiants de métiers du site (config.json) ; une fiche dont le métier n'y est pas est laissée de côté.
     filtre    : filtre(ligne de la liste) -> vrai/faux, AVANT de lire la fiche (Professionnels : seulement les menuiseries, ~100 fiches).
     classer   : classer(secteur, activite, produits) -> métier du site ou None (metier_apii par défaut).
     vues      : liste remplie avec TOUTES les lignes des listes (nom, gouvernorat, activité), avant le filtre.
     budget    : secondes de réseau au plus pour les fiches ; dépassé -> EnCours (le cache garde ce qui est lu, la suite au prochain
                 passage du robot ; cache du robot = actions/cache, 12/12/2026). Fichiers du cache plus vieux que AGE_CACHE jours relus.
"""
import datetime
import hashlib
import html as htmlmod
import http.cookiejar
import json
import os
import pathlib
import re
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

APII_URL = "https://www.tunisieindustrie.nat.tn/fr/dbi.asp"
AGENT = {"User-Agent": "annuaires-tunisie/1.0 (releve de l'annuaire officiel APII, avec autorisation ; clicvia.com)"}
PAUSE = 2.0
RELEVE = datetime.date.today().strftime("%d/%m/%Y")
# codes du formulaire de recherche de l'APII -> identifiant du gouvernorat dans le moteur
GOUV_APII = {"22": "ariana", "03": "beja", "23": "ben-arous", "02": "bizerte", "09": "gabes", "07": "gafsa", "04": "jendouba",
             "11": "kairouan", "06": "kasserine", "21": "kebili", "05": "le-kef", "15": "mahdia", "24": "la-manouba", "08": "medenine",
             "14": "monastir", "13": "nabeul", "10": "sfax", "17": "sidi-bouzid", "16": "siliana", "12": "sousse", "20": "tataouine",
             "19": "tozeur", "01": "tunis", "18": "zaghouan"}
GOUV_FR = {"ariana": "Ariana", "beja": "Béja", "ben-arous": "Ben Arous", "bizerte": "Bizerte", "gabes": "Gabès", "gafsa": "Gafsa",
           "jendouba": "Jendouba", "kairouan": "Kairouan", "kasserine": "Kasserine", "kebili": "Kébili", "le-kef": "Le Kef",
           "mahdia": "Mahdia", "la-manouba": "La Manouba", "medenine": "Médenine", "monastir": "Monastir", "nabeul": "Nabeul",
           "sfax": "Sfax", "sidi-bouzid": "Sidi Bouzid", "siliana": "Siliana", "sousse": "Sousse", "tataouine": "Tataouine",
           "tozeur": "Tozeur", "tunis": "Tunis", "zaghouan": "Zaghouan"}
NOM_GOUV = {re.sub(r"[^a-z]", "", v.lower().replace("é", "e").replace("è", "e")): k for k, v in GOUV_FR.items()} | {"manouba": "la-manouba"}
# liste blanche des lignes de la fiche (jamais « Responsable »)
LIGNES = {"denomination": "nom", "raison sociale": "raison", "secteur": "secteur", "activites": "activite", "produits": "produits",
          "adresse usine": "adresse", "gouvernorat": "gouv", "delegation": "delegation", "telephone siege/usine": "tel", "url": "url"}
AGE_CACHE = 20   # jours : un relevé (tous les 28 jours) ne reprend jamais une page du relevé précédent


class EnCours(RuntimeError):
    """Relevé pas fini dans le temps donné : ce n'est pas une panne, la suite au prochain passage (cache gardé)."""


SOURCE_COURT = {"fr": "annuaire des entreprises industrielles (APII)", "ar": "دليل المؤسسات الصناعية (APII)"}
SOURCE_NOM = {"fr": "l'APII (Agence de Promotion de l'Industrie et de l'Innovation), annuaire des entreprises industrielles",
              "ar": "وكالة النهوض بالصناعة والتجديد، دليل المؤسسات الصناعية"}


def sans_accents(t):
    return "".join(c for c in unicodedata.normalize("NFD", t or "") if unicodedata.category(c) != "Mn")


def propre(t):
    t = re.sub(r"\s+", " ", htmlmod.unescape(str(t or "")).replace("\xa0", " ")).strip(" -,;.")
    return t or None


def texte(h):
    return propre(re.sub(r"<[^>]+>", " ", h or ""))


def telephone(v):
    for morceau in re.split(r"[/;,]", str(v or "")):
        chiffres = re.sub(r"\D", "", morceau)
        if chiffres.startswith("216") and len(chiffres) == 11:
            chiffres = chiffres[3:]
        if len(chiffres) == 8 and chiffres[0] in "234579":
            return chiffres
    return None


def court_hash(*parts):
    return hashlib.sha1("|".join(parts).encode("utf-8")).hexdigest()[:8]


def gouv_nom(t):
    return NOM_GOUV.get(re.sub(r"[^a-z]", "", sans_accents(t or "").lower()))


def lire_liste(h):
    """Page de résultats -> (nombre de pages, [{ident, nom, activite, tel, gouv}])."""
    m = re.search(r"Page <b>\d+</b> de <b>(\d+)</b>", h)
    pages = int(m.group(1)) if m else (1 if "Enregistrement" in h else 0)
    lignes = []
    for ident, corps in re.findall(r"ident=(\d+)'\"\s*>(.*?)</tr>", h, re.S):
        c = [texte(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", corps, re.S)]
        if len(c) >= 4:
            lignes.append({"ident": ident, "nom": c[0], "activite": c[1], "tel": c[2], "gouv": c[3]})
    return pages, lignes


def lire_fiche(h):
    """Fiche signalétique -> seulement les lignes de LIGNES (liste blanche)."""
    i = h.find("Fiche signal")
    f = {}
    for lib, val in re.findall(r"<td[^>]*>\s*<b>(.*?)</b>\s*</td>\s*<td[^>]*>(.*?)</td>", h[i:] if i >= 0 else h, re.S):
        cle = re.sub(r"\s+", " ", sans_accents(texte(lib) or "").lower()).strip()
        if cle in LIGNES:
            if LIGNES[cle] == "url":
                u = re.search(r'href="(https?://[^"]+)"', val)
                f["url"] = u.group(1) if u else None
            else:
                f[LIGNES[cle]] = texte(val)
    return f


def metier_apii(secteur, activite, produits):
    s = sans_accents(secteur or "").lower()
    if "textile" in s or "cuir" in s:
        return "textile-habillement"
    if "bois" in s and re.search(r"meuble|ameublement|mobilier", sans_accents(f"{activite} {produits}").lower()):
        return "meubles"
    return "industrie"


COURRIEL = re.compile(r"[\w.%+-]+@[\w-]+(\.[\w-]+)+|\b(e-?mail|fax)\s*:?", re.I)


def sans_courriel(t):
    """12/12/2026 : une fiche de l'APII avait l'e-mail écrit DANS l'adresse (« stechnobeton@… , 5180 KSOUR ESSEF ») -> jamais d'e-mail publié."""
    return propre(COURRIEL.sub(" ", t)) if t else t


def adresse_lisible(a):
    """« RTE NEBHANA - 5080 - TEBOULBA » -> « RTE NEBHANA, 5080 TEBOULBA »."""
    a = propre(sans_courriel(a))
    if not a:
        return None
    a = re.sub(r"\s+-\s+(\d{4})\s+-\s+", r", \1 ", a)
    return re.sub(r"\s+-\s+", ", ", a)


class Reseau:
    """Session HTTP polie : cookies (pages suivantes), pause, essais, cache disque."""

    def __init__(self, cache=None):
        self.cache = pathlib.Path(cache) if cache else None
        if self.cache:
            self.cache.mkdir(parents=True, exist_ok=True)
        self.ouvreur = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.dernier = 0.0
        self.requetes = 0

    def en_cache(self, cle):
        f = self.cache / f"{cle}.html" if self.cache else None
        if not f or not f.exists() or time.time() - f.stat().st_mtime > AGE_CACHE * 86400:
            return None
        return f.read_text(encoding="utf-8")

    def garder(self, cle, h):
        if self.cache:   # seulement la partie utile de la page (~10 Ko au lieu de ~140 Ko : menus et scripts du site retirés)
            i, j = h.find("<div class='entry'>"), h.find("La banque de donn")
            (self.cache / f"{cle}.html").write_text(h[i:j] if 0 <= i < j else h, encoding="utf-8", newline="\n")

    def obtenir(self, url, donnees=None, essais=3):
        err = None
        for i in range(essais):
            attente = PAUSE - (time.time() - self.dernier)
            if attente > 0:
                time.sleep(attente)
            try:
                req = urllib.request.Request(url, data=urllib.parse.urlencode(donnees).encode() if donnees else None, headers=AGENT)
                with self.ouvreur.open(req, timeout=90) as r:
                    b = r.read()
                self.dernier = time.time()
                self.requetes += 1
                return b.decode("cp1252", "replace")
            except Exception as e:  # coupure, 5xx : on attend puis on réessaie
                self.dernier = time.time()
                err = e
                time.sleep(10 * (i + 1))
        raise RuntimeError(f"{url} : {err}")


def source_apii(lire=None, cache=None, gouvernorats=None, metiers=None, journal=None, filtre=None, classer=None, budget=None, vues=None):
    net = None if lire else Reseau(cache)
    dire = journal or (lambda *_: None)
    classer = classer or metier_apii
    debut = time.time()

    def page_liste(code, page):
        cle = f"liste-{code}-{page}"
        if lire:
            return lire(cle)
        h = net.en_cache(cle)
        if h is None:
            raise KeyError(cle)
        return h

    entreprises = {}
    for code in gouvernorats or GOUV_APII:
        g_voulu = GOUV_APII[code]
        if lire:
            pages, lignes = lire_liste(page_liste(code, 1))
            for p in range(2, pages + 1):
                lignes += lire_liste(page_liste(code, p))[1]
        else:
            h1 = net.en_cache(f"liste-{code}-1")
            pages = lire_liste(h1)[0] if h1 else None
            manque = pages is None or any(net.en_cache(f"liste-{code}-{p}") is None for p in range(2, pages + 1))
            if manque:   # la session de l'APII garde la recherche : on la refait, puis les pages qui manquent
                h1 = net.obtenir(APII_URL, {"action": "search", "Gouvernorat": code})
                net.garder(f"liste-{code}-1", h1)
                pages = lire_liste(h1)[0]
                for p in range(2, pages + 1):
                    if net.en_cache(f"liste-{code}-{p}") is None:
                        h = net.obtenir(f"{APII_URL}?action=search&pagenum={p}")
                        if any(gouv_nom(x["gouv"]) not in (g_voulu, None) for x in lire_liste(h)[1]):
                            raise RuntimeError(f"APII : page {p} de {code} ne correspond plus à la recherche (session perdue)")
                        net.garder(f"liste-{code}-{p}", h)
            lignes = []
            for p in range(1, pages + 1):
                lignes += lire_liste(net.en_cache(f"liste-{code}-{p}"))[1]
        dire(f"{GOUV_FR[g_voulu]} : {len(lignes)} entreprises ({pages} pages)")
        for x in lignes:
            if vues is not None:   # toutes les lignes de la liste (nom, gouvernorat, activité), même celles laissées à l'autre annuaire
                vues.append({"nom": x["nom"], "gouvernorat": gouv_nom(x["gouv"]) or g_voulu, "activite": x["activite"]})
            if filtre is None or filtre(x):
                entreprises.setdefault(x["ident"], x | {"code": code})

    fiches = []
    for n, (ident, x) in enumerate(entreprises.items(), 1):
        cle = f"fiche-{ident}"
        if lire:
            h = lire(cle)
        else:
            h = net.en_cache(cle)
            if h is None:
                if budget is not None and time.time() - debut > budget:
                    reste = sum(1 for i in entreprises if net.en_cache(f"fiche-{i}") is None)
                    raise EnCours(f"relevé en cours : {len(entreprises) - reste} fiches lues sur {len(entreprises)}, suite au prochain passage")
                try:
                    h = net.obtenir(f"{APII_URL}?action=result&ident={ident}")
                except RuntimeError as e:
                    # fiche cassée côté APII (HTTP 500 permanent, ex. ident=710) : notée et sautée,
                    # jamais tout le relevé arrêté ; pas gardée en cache -> réessayée au prochain relevé
                    if "HTTP Error 4" not in str(e) and "HTTP Error 5" not in str(e):
                        raise   # vraie coupure réseau : on arrête (relance plus tard)
                    net.sautees = getattr(net, "sautees", 0) + 1
                    dire(f"fiche {ident} sautée : {e}")
                    continue
                net.garder(cle, h)
        if n % 200 == 0:
            dire(f"fiches : {n} / {len(entreprises)}")
        f = lire_fiche(h)
        nom = sans_courriel(f.get("nom") or f.get("raison") or x["nom"])
        g = gouv_nom(f.get("gouv")) or gouv_nom(x["gouv"]) or GOUV_APII[x["code"]]
        activite = f.get("activite") or x["activite"]
        metier = classer(f.get("secteur"), activite, f.get("produits"))
        if not metier or metiers is not None and metier not in metiers:
            continue
        if not nom or not g:
            continue
        specialites = [sans_courriel(s) for s in (activite, f.get("produits")) if sans_courriel(s)]
        if f.get("secteur") and "textile" not in sans_accents(f["secteur"]).lower():
            specialites.append(f["secteur"])   # « Industries agro-alimentaires » -> 3e niveau agroalimentaire, etc.
        deleg = propre(f.get("delegation"))
        fiches.append({"id": f"off-apii-{court_hash(ident)}", "source": "officiel", "metier": metier,
                       "nom": nom, "nom_ar": None, "gouvernorat": g, "ville": deleg.title() if deleg else GOUV_FR[g],
                       "adresse": adresse_lisible(f.get("adresse")), "tel": telephone(f.get("tel") or x["tel"]),
                       "site": site_existant(f.get("url")) if net else f.get("url"), "horaires": None, "lat": None, "lon": None,
                       "specialites": specialites, "source_url": APII_URL, "releve": RELEVE,
                       "source_court": SOURCE_COURT, "source_nom": SOURCE_NOM})
    if net:
        dire(f"requêtes envoyées à l'APII : {net.requetes}, fiches sautées (erreur de l'APII) : {getattr(net, 'sautees', 0)}")
        if getattr(net, "sautees", 0) > max(20, len(entreprises) // 20):
            raise RuntimeError(f"trop de fiches sautées ({net.sautees}) : site de l'APII en panne ?")
    return fiches


_DNS = {}


def site_existant(url):
    """16/12/2026 (contrôle complet § 63, cliquer_tout.mjs : « www.2a2m.tn » introuvable) : le site d'une entreprise n'est gardé que si son
    nom de domaine existe encore (une recherche DNS par domaine, gardée en mémoire) ; sinon pas de lien mort sur la fiche."""
    if not url:
        return url
    import socket
    hote = urllib.parse.urlparse(url if "://" in url else "http://" + url).hostname
    if not hote:
        return None
    if hote not in _DNS:
        try:
            socket.getaddrinfo(hote, 80)
            _DNS[hote] = True
        except (socket.gaierror, UnicodeError, OSError):
            _DNS[hote] = False
    return url if _DNS[hote] else None


def joignable():
    """Un seul appel (recherche du gouvernorat de Tozeur, la plus petite) : oui/non."""
    try:
        h = Reseau().obtenir(APII_URL, {"action": "search", "Gouvernorat": "19"}, essais=1)
        pages, lignes = lire_liste(h)
        return bool(lignes), f"{len(lignes)} entreprises sur la 1re page ({pages} page(s))"
    except Exception as e:
        return False, str(e)[:200]


if __name__ == "__main__":
    a = sys.argv
    if "--joignable" in a:
        ok, detail = joignable()
        print(f"APII joignable : {'oui' if ok else 'non'} ({detail})")
        sys.exit(0)
    if "--priorite-basse" in a and os.name == "nt":
        import ctypes
        ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x40)   # IDLE : PC fluide
    cache = a[a.index("--cache") + 1] if "--cache" in a else None
    sortie = pathlib.Path(a[a.index("--sortie") + 1]) if "--sortie" in a else None
    gouvs = a[a.index("--gouvernorats") + 1].split(",") if "--gouvernorats" in a else None
    res = source_apii(cache=cache, gouvernorats=gouvs, journal=lambda m: print(m, flush=True))
    print(f"{len(res)} fiches, {sum(1 for x in res if x['tel'])} avec téléphone", flush=True)
    if sortie:
        sortie.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
