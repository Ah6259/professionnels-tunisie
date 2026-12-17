"""Robot de nuit (moteur d'annuaire commun) : relève dans OpenStreetMap les professionnels des métiers du site,
gouvernorat par gouvernorat, et écrit donnees/osm.json.
  python tools/releve_osm.py            (depuis le dossier du site)
Données OSM : licence ODbL, crédit « © les contributeurs d'OpenStreetMap » affiché sur chaque page.
Prudence : si le relevé ramène beaucoup moins de fiches que la fois précédente (panne du serveur), on garde
l'ancien fichier et on sort en erreur (le robot GitHub échoue et prévient Ahmed par e-mail)."""
import json
import pathlib
import re
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import osm  # noqa: E402
from osm import requete, reste, noter, panne_en_cours, de_leur_cote, morceaux_en_echec  # noqa: E402
import datetime  # noqa: E402
import os  # noqa: E402

RACINE = pathlib.Path(__file__).resolve().parent.parent
CONF = json.loads((RACINE / "config.json").read_text(encoding="utf-8"))
SORTIE = RACINE / "donnees" / "osm.json"

# les 24 gouvernorats (code ISO 3166-2, slug du site, nom FR, nom AR)
GOUVERNORATS = [
    ("TN-12", "ariana", "Ariana", "أريانة"), ("TN-31", "beja", "Béja", "باجة"), ("TN-13", "ben-arous", "Ben Arous", "بن عروس"),
    ("TN-23", "bizerte", "Bizerte", "بنزرت"), ("TN-81", "gabes", "Gabès", "قابس"), ("TN-71", "gafsa", "Gafsa", "قفصة"),
    ("TN-32", "jendouba", "Jendouba", "جندوبة"), ("TN-41", "kairouan", "Kairouan", "القيروان"), ("TN-42", "kasserine", "Kasserine", "القصرين"),
    ("TN-73", "kebili", "Kébili", "قبلي"), ("TN-33", "le-kef", "Le Kef", "الكاف"), ("TN-53", "mahdia", "Mahdia", "المهدية"),
    ("TN-14", "la-manouba", "La Manouba", "منوبة"), ("TN-82", "medenine", "Médenine", "مدنين"), ("TN-52", "monastir", "Monastir", "المنستير"),
    ("TN-21", "nabeul", "Nabeul", "نابل"), ("TN-61", "sfax", "Sfax", "صفاقس"), ("TN-43", "sidi-bouzid", "Sidi Bouzid", "سيدي بوزيد"),
    ("TN-34", "siliana", "Siliana", "سليانة"), ("TN-51", "sousse", "Sousse", "سوسة"), ("TN-83", "tataouine", "Tataouine", "تطاوين"),
    ("TN-72", "tozeur", "Tozeur", "توزر"), ("TN-11", "tunis", "Tunis", "تونس"), ("TN-22", "zaghouan", "Zaghouan", "زغوان"),
]
PAR_ISO = {g[0]: g for g in GOUVERNORATS}
ETIQ_SPEC = ("healthcare:speciality", "cuisine", "brand", "operator", "shop", "craft", "sport", "wholesale")   # wholesale : grossistes eaux / boissons (ANN.GROSSISTES, 11/12/2026)


def filtres():
    """Une ligne Overpass par étiquette OSM de chaque métier, ex. nwr["amenity"="driving_school"](area.g);"""
    lignes = []
    for m in CONF["metiers"]:
        for etiquette in m["osm"]:
            k, v = etiquette.split("=", 1)
            lignes.append((m["id"], k, v, f'nwr["{k}"="{v}"](area.g);'))
        if m.get("noms"):   # expression du nom (ex. « auto[ -]?[ée]cole|مدرسة سياقة ») : établissements mal étiquetés
            lignes.append((m["id"], "name", "~" + m["noms"], f'nwr["name"~"{m["noms"]}",i](area.g);'))
    return lignes


def affiner(metier, nom, metiers=None):
    """02/12/2026 (Ahmed : « liste des boutiques de pièces détachées par catégorie ») : métier PRÉCIS d'après le nom. Un métier peut
    avoir "affiner": {"de": ["pieces-auto", …], "noms": "casse|occasion|…"} : une fiche rangée dans un des métiers « de » (par son
    étiquette OSM, ex. shop=car_parts) dont le nom correspond va dans ce métier (ex. « Super casse » -> pièces d'occasion). Le premier
    métier de config.json qui correspond l'emporte. Aussi utilisé pour reclasser les fiches déjà relevées (même règle partout)."""
    for m in (metiers if metiers is not None else CONF["metiers"]):
        a = m.get("affiner")
        if a and metier in a["de"] and re.search(a["noms"], nom or "", re.I):
            return m["id"]
    return metier


def telephone(t):
    """Garde un numéro tunisien lisible (8 chiffres), avec l'indicatif pour les liens. Sinon None."""
    if not t:
        return None
    t = t.split(";")[0]
    chiffres = re.sub(r"\D", "", t)
    if chiffres.startswith("00216"):
        chiffres = chiffres[5:]
    elif chiffres.startswith("216") and len(chiffres) == 11:
        chiffres = chiffres[3:]
    if len(chiffres) != 8:
        return None
    return chiffres


# 17/12/2026 (relevé en panne depuis le 10/12 pour auto-écoles, mariage, professionnels : la GROSSE requête « toute la Tunisie, 24
# gouvernorats, toutes les étiquettes + recherche par le nom » était refusée par les serveurs saturés, alors qu'une petite passait) :
# le relevé est fait en 24 MORCEAUX, un par gouvernorat (requête légère, [timeout:90], quelques secondes chacune), avec une pause
# polie entre deux morceaux. Un morceau en échec est réessayé une 2e fois à la fin du passage, puis noté dans etat-osm.json
# (morceaux_en_echec) et réessayé EN PREMIER au passage suivant ; ses anciennes fiches sont gardées, les morceaux réussis sont
# enregistrés tout de suite. Même résultat qu'avant : mêmes fiches, même format (test dans test_osm_panne.py).
PAUSE_S = 2            # pause polie entre deux morceaux
ESSAIS_MORCEAU = 5     # un essai par serveur pour un morceau, puis on passe au suivant (2e tour à la fin)
MARGE_S = 90           # on ne commence plus de morceau quand il reste moins que ça du budget (osm.py)


def morceaux():
    """Les morceaux du relevé : un par gouvernorat (code ISO), les 24 = toute la Tunisie."""
    return [g[0] for g in GOUVERNORATS]


def requete_morceau(iso, lignes=None):
    union = "".join(x[3] for x in (lignes if lignes is not None else filtres()))
    return (f'[out:json][timeout:90];area["ISO3166-2"="{iso}"]["admin_level"="4"]->.g;.g out tags;'
            f'({union});out center tags;')


def fiches_de(elements, lignes, gouv):
    """Fiches d'une réponse Overpass (fonction pure) ; gouv = (iso, slug, nom, nom_ar)."""
    fiches = {}
    for e in elements:
        if e["type"] == "area":
            continue
        t = e.get("tags", {})
        metier = next((m for m, k, val, _ in lignes if (t.get(k) == val) or (val.startswith("~") and re.search(val[1:], t.get(k) or "", re.I))), None)
        nom = (t.get("name:fr") or t.get("name") or "").strip()
        if not metier or not nom:
            continue                       # sans nom : pas de fiche (rien d'utile à montrer)
        metier = affiner(metier, nom + " " + (t.get("name:ar") or "") + " " + (t.get("name") or ""))
        lat = e.get("lat") or e.get("center", {}).get("lat")
        lon = e.get("lon") or e.get("center", {}).get("lon")
        ident = f"osm-{e['type'][0]}{e['id']}"
        fiches[ident] = {
            "id": ident, "source": "osm", "metier": metier,
            "nom": nom, "nom_ar": (t.get("name:ar") or "").strip() or None,
            "gouvernorat": gouv[1],
            "ville": (t.get("addr:city") or t.get("addr:place") or t.get("addr:suburb") or "").strip() or None,
            "adresse": " ".join(x for x in [t.get("addr:housenumber"), t.get("addr:street")] if x) or None,
            "tel": telephone(t.get("phone") or t.get("contact:phone") or t.get("contact:mobile")),
            "site": (t.get("website") or t.get("contact:website") or "").strip() or None,
            "horaires": (t.get("opening_hours") or "").strip() or None,
            "lat": round(lat, 6) if lat else None, "lon": round(lon, 6) if lon else None,
            "osm": f"https://www.openstreetmap.org/{e['type']}/{e['id']}",
        }
        # 10/12/2026 (3e niveau, spécialités) : étiquettes qui rangent la fiche dans tools/classement.json (spécialité médicale,
        # cuisine, marque) ; gardées seulement si présentes
        etiq = " ".join(f"{k}={t[k]}" for k in ETIQ_SPEC if t.get(k))
        if etiq:
            fiches[ident]["etiq"] = etiq
    return list(fiches.values())


def releve(en_premier=(), interroger=None, pause=PAUSE_S, temps_ok=None):
    """Relevé morceau par morceau. Renvoie ({iso: [fiches]} des morceaux réussis, {iso: erreur} des morceaux en échec).
    en_premier = morceaux en échec au passage précédent (essayés d'abord). interroger(iso, q) remplace la requête (tests).
    Budget épuisé : un morceau non essayé compte en échec s'il l'était déjà (ou si le relevé est complet, en_premier vide) ; un
    morceau réussi récemment et non refait ce soir n'est PAS un échec (17/12, essai GitHub : 5 morceaux sur 24 en 20 min) : la liste
    des morceaux en échec se vide en quelques nuits et le relevé repasse au vert."""
    temps_ok = temps_ok or (lambda: reste() >= MARGE_S)
    L = filtres()
    ordre = [i for i in en_premier if i in PAR_ISO] + [i for i in morceaux() if i not in en_premier]

    def un(iso):
        q = requete_morceau(iso, L)
        verif = lambda d: [e.get("tags", {}).get("ISO3166-2") for e in d.get("elements", []) if e["type"] == "area"] == [iso]  # noqa: E731
        d = interroger(iso, q) if interroger else requete(q, essais=ESSAIS_MORCEAU, verifier=verif, pause_max=20, delai=100)
        return fiches_de(d["elements"], L, PAR_ISO[iso])

    reussis, echecs = {}, {}
    for tour in (1, 2):
        a_faire = ordre if tour == 1 else [i for i in ordre if i in echecs]
        if tour == 2 and a_faire:
            print(f"2e tour pour {len(a_faire)} morceau(x) en échec : {', '.join(a_faire)}", flush=True)
            time.sleep(min(30 * pause, max(0, reste() - MARGE_S)))
        for iso in a_faire:
            if not temps_ok():
                if iso in echecs or not en_premier or iso in en_premier:
                    echecs.setdefault(iso, f"budget de {int(osm.BUDGET // 60)} min dépassé")
                continue
            try:
                reussis[iso] = un(iso)
                echecs.pop(iso, None)
                print(f"  morceau {iso} ({PAR_ISO[iso][2]}) : {len(reussis[iso])} fiches", flush=True)
            except Exception as e:
                echecs[iso] = str(e)
                print(f"  morceau {iso} ({PAR_ISO[iso][2]}) EN ÉCHEC : {str(e)[:160]}", flush=True)
            time.sleep(pause)
    return reussis, echecs


def fusionner(anciennes, reussis):
    """Fonction pure : fiches des morceaux réussis + anciennes fiches des gouvernorats NON relevés (morceau en échec gardé à part).
    Une fiche présente dans deux gouvernorats (sur la limite) n'est gardée qu'une fois (le dernier dans l'ordre des gouvernorats)."""
    faits = {PAR_ISO[i][1] for i in reussis}
    fiches = {f["id"]: f for f in anciennes if f.get("gouvernorat") not in faits}
    for g in GOUVERNORATS:
        for f in reussis.get(g[0], []):
            fiches.pop(f["id"], None)
            fiches[f["id"]] = f
    return sorted(fiches.values(), key=lambda f: (f["gouvernorat"], f["nom"].lower()))


def sortie_github(fait):
    """Dit au robot si un relevé a été fait (les étapes pages / tests / publication ne tournent qu'alors)."""
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8", newline="\n") as f:
            f.write(f"fait={1 if fait else 0}\n")


def attendu():
    """Passage quotidien (02/11/2026) : relevé seulement le 1er du mois, ou pour réessayer après une panne passagère."""
    return datetime.date.today().day == 1 or panne_en_cours(RACINE, "releve")


def main():
    if os.environ.get("SEULEMENT_SI_ATTENDU") and not attendu():
        print("Pas de relevé aujourd'hui (le 1er du mois, ou le lendemain d'une panne d'OpenStreetMap).")
        sortie_github(False)
        return 0
    sortie_github(False)
    ancien = json.loads(SORTIE.read_text(encoding="utf-8")) if SORTIE.exists() else {"fiches": []}
    # 12/12/2026 (maj de Professionnels rouge : 502 / 504 / délai / page vide sur les 4 serveurs) : panne DU CÔTÉ des serveurs
    # Overpass = EN SOMMEIL (osm.decider, 30 jours) comme candidats-metiers ; une autre erreur garde la règle des 2 jours.
    # 17/12/2026 : relevé en 24 morceaux (un par gouvernorat) ; les morceaux réussis sont enregistrés, les autres gardent l'ancien.
    reussis, echecs = releve(en_premier=morceaux_en_echec(RACINE, "releve"))
    erreurs = list(echecs.values())
    if not reussis:
        print("OpenStreetMap indisponible (aucun morceau relevé), ancien fichier gardé.")
        return noter(RACINE, "releve", False, leur_cote=all(de_leur_cote(x) for x in erreurs), morceaux=echecs)
    fiches = fusionner(ancien.get("fiches", []), reussis)
    avant = len(ancien.get("fiches", []))
    if avant >= 10 and len(fiches) < avant * 0.5:
        print(f"ÉCHEC : {len(fiches)} fiches au lieu de {avant} (chute suspecte), ancien fichier gardé.")
        return 1
    SORTIE.parent.mkdir(exist_ok=True)
    SORTIE.write_text(json.dumps({"source": "OpenStreetMap (ODbL)", "fiches": fiches}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    par_g = {}
    for f in fiches:
        par_g[f["gouvernorat"]] = par_g.get(f["gouvernorat"], 0) + 1
    print(f"{len(fiches)} fiches (avant : {avant}) :", ", ".join(f"{g} {n}" for g, n in sorted(par_g.items())))
    sortie_github(True)
    if echecs:
        print(f"{len(reussis)} morceaux relevés sur {len(morceaux())} ; en échec (anciennes fiches gardées, réessayés en premier au "
              f"prochain passage) : {', '.join(sorted(echecs))}")
        return noter(RACINE, "releve", False, leur_cote=all(de_leur_cote(x) for x in erreurs), morceaux=echecs)
    return noter(RACINE, "releve", True, morceaux=[])


if __name__ == "__main__":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    sys.exit(main())
