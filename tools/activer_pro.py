"""Active un professionnel (formule Pro, mois gratuit, paiement reçu, fiche vérifiée) — sans PC.
Lancé par le bouton « Activer un Pro » de GitHub (.github/workflows/activer-pro.yml, depuis l'application GitHub du téléphone),
ou à la main :  python tools/activer_pro.py --action paye --fiche <id> [--mois 12]
Actions :
  essai     → formule Pro, 1er mois gratuit à partir d'aujourd'hui
  paye      → paiement reçu : Pro prolongé de N mois (12 par défaut) à partir de la fin actuelle (ou d'aujourd'hui)
  verifiee  → fiche gratuite vérifiée par l'établissement (badge « Vérifiée »)
  arret     → fin de la formule Pro (la fiche redevient gratuite, jamais supprimée)
  refusee   → fiche proposée par un visiteur REFUSÉE (07/12/2026) : seulement notée dans le carnet de Clicvia (--telephone), rien ne change sur le site
Carnet des fiches proposées (07/12/2026) : si la variable PREVENIR est donnée (robot activer-pro), le script y écrit l'état à envoyer au
carnet (publiee + lien de la fiche, ou refusee) ; tools/prevenir_fiche.py l'envoie APRÈS la publication -> e-mail n° 2 au visiteur.
Nouvelle fiche (le pro n'est pas encore dans l'annuaire) : laisser --fiche vide et donner --nom, --metier, --gouvernorat,
--ville, --telephone → la fiche est créée dans donnees/inscrits.json (source « inscrit »).
Position (03/12/2026, facultative) : --position "36.80654,10.18157" (latitude,longitude copiées de l'e-mail du formulaire,
champs lat et lng) → gardée dans donnees/pros.json (et dans la nouvelle fiche) : la fiche reçoit son épingle et son bouton
Itinéraire. Format faux ou endroit hors de Tunisie = refus clair, rien n'est modifié. Vide = comme avant."""
import argparse, datetime, json, os, pathlib, re, sys, unicodedata

sys.stdout.reconfigure(encoding="utf-8")
RACINE = pathlib.Path(__file__).resolve().parent.parent
CONF = json.loads((RACINE / "config.json").read_text(encoding="utf-8"))
GOUV = ["ariana", "beja", "ben-arous", "bizerte", "gabes", "gafsa", "jendouba", "kairouan", "kasserine", "kebili", "le-kef", "mahdia",
        "la-manouba", "medenine", "monastir", "nabeul", "sfax", "sidi-bouzid", "siliana", "sousse", "tataouine", "tozeur", "tunis", "zaghouan"]


def slug(t):
    t = unicodedata.normalize("NFD", str(t or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def lire(nom, defaut):
    if nom == "manuels.json" and (RACINE / "donnees" / "manuels" / "index.json").exists():   # fiches en morceaux (§ 84, tools/manuels.py)
        sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
        import manuels
        return manuels.lire(RACINE / "donnees")
    p = RACINE / "donnees" / nom
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else defaut


def ecrire(nom, d):
    (RACINE / "donnees" / nom).write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")


def plus_mois(d, n):
    a, m = d.year + (d.month - 1 + n) // 12, (d.month - 1 + n) % 12 + 1
    jours = [31, 29 if a % 4 == 0 and (a % 100 or a % 400 == 0) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]
    return datetime.date(a, m, min(d.day, jours))


TUNISIE = (30.1, 37.6, 7.4, 11.7)          # même cadre que le formulaire (assets/annuaire.js)


def lire_position(texte):
    """« 36.80654,10.18157 » -> (36.80654, 10.18157) ; vide -> None ; sinon refus clair (sys.exit, rien n'est modifié)."""
    t = str(texte or "").strip()
    if not t:
        return None
    m = re.fullmatch(r"\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;/ ]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?", t)
    if not m:
        sys.exit(f"Position « {t} » refusée : écrivez latitude,longitude avec des POINTS pour les décimales, "
                 "ex. 36.80654,10.18157 (champs lat et lng de l'e-mail du formulaire). Rien n'a été modifié.")
    la, lo = round(float(m.group(1)), 5), round(float(m.group(2)), 5)
    if not (TUNISIE[0] < la < TUNISIE[1] and TUNISIE[2] < lo < TUNISIE[3]):
        sys.exit(f"Position « {t} » refusée : cet endroit n'est pas en Tunisie (latitude d'abord, puis longitude, "
                 "ex. 36.80654,10.18157). Rien n'a été modifié.")
    return la, lo


def toutes_fiches():
    ids = set()
    for f in ["osm.json", "manuels.json", "inscrits.json", "importes.json"]:
        ids |= {x.get("id") for x in lire(f, {"fiches": []}).get("fiches", [])}
    return ids


def fiche_par_id(fiche):
    for f in ["osm.json", "manuels.json", "inscrits.json", "importes.json"]:
        for x in lire(f, {"fiches": []}).get("fiches", []):
            if x.get("id") == fiche:
                return x
    return {}


def prevenir(etat, telephone, fiche="", fin=""):
    """État pour le carnet des fiches proposées, envoyé après la publication par tools/prevenir_fiche.py (robot activer-pro)."""
    chemin = os.environ.get("PREVENIR")
    tel = re.sub(r"\D", "", str(telephone or ""))[-8:]
    if not chemin or len(tel) != 8:
        return
    d = {"annuaire": CONF["id"], "telephone": tel, "etat": etat}
    if etat in ("publiee", "pro_paye"):
        d.update({"fiche": fiche, "lien": CONF["url"].rstrip("/") + "/fiche/" + fiche + "/"})
    if etat == "pro_paye":                    # 08/12/2026 : paiement reçu -> e-mail n° 3 « formule Pro active jusqu'au … »
        d["fin"] = fin
    pathlib.Path(chemin).write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8", newline="\n")
    print(f"Carnet des fiches proposées : {etat} ({tel}) à envoyer après la publication")


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--action", required=True, choices=["essai", "paye", "verifiee", "arret", "refusee"])
    a.add_argument("--fiche", default="")
    a.add_argument("--mois", type=int, default=12)
    # adresse, whatsapp, horaires, site, nom_ar : seulement par le robot fiches-confirmees (§ 79, 07/12/2026), pas par le bouton
    for k in ["nom", "metier", "gouvernorat", "ville", "telephone", "position", "adresse", "whatsapp", "horaires", "site", "nom_ar", "description"]:
        a.add_argument("--" + k, default="")
    o = a.parse_args()
    auj = datetime.date.today()
    if o.action == "refusee":                  # rien ne change sur le site : seulement le carnet
        if len(re.sub(r"\D", "", o.telephone)[-8:]) != 8:
            sys.exit("refusee : donnez le téléphone (8 chiffres) de la fiche proposée")
        prevenir("refusee", o.telephone)
        print("refusee → noté pour le carnet (aucun changement sur le site)")
        return
    fiche = o.fiche.strip()
    pos = lire_position(o.position)            # contrôlée AVANT toute écriture

    if not fiche:  # nouvelle fiche donnée par le pro
        metiers = {m["id"]: m for m in CONF["metiers"]}
        met = next((i for i, m in metiers.items() if slug(o.metier) in (i, slug(m["fr"]), slug(m.get("fr_pl", "")))), None)
        gouv = slug(o.gouvernorat)
        tel = re.sub(r"\D", "", o.telephone)[-8:]
        manque = [n for n, v in [("nom", o.nom.strip()), ("métier", met), ("gouvernorat", gouv in GOUV), ("téléphone (8 chiffres)", len(tel) == 8)] if not v]
        if manque:
            sys.exit("Impossible de créer la fiche, il manque : " + ", ".join(manque) + f". Métiers possibles : {', '.join(metiers)}")
        fiche = f"ins-{gouv}-{slug(o.nom)[:40]}"
        ins = lire("inscrits.json", {"fiches": []})
        if not any(f["id"] == fiche for f in ins["fiches"]):
            site_web = o.site.strip() if re.match(r"^https?://[^\s\"'<>]+$", o.site.strip()) else None
            ins["fiches"].append({"id": fiche, "source": "inscrit", "metier": met, "nom": o.nom.strip(), "nom_ar": o.nom_ar.strip() or None, "gouvernorat": gouv,
                                  "ville": o.ville.strip() or None, "adresse": o.adresse.strip() or None, "tel": tel, "site": site_web,
                                  "horaires": o.horaires.strip() or None,
                                  "lat": pos[0] if pos else None, "lon": pos[1] if pos else None, "releve": auj.strftime("%d/%m/%Y")})
            ecrire("inscrits.json", ins)
            print(f"Nouvelle fiche créée : {fiche}")
    elif fiche not in toutes_fiches():
        sys.exit(f"Fiche « {fiche} » introuvable. Copiez l'identifiant depuis l'adresse de la fiche (…/fiche/<identifiant>/).")

    pros = lire("pros.json", {"pros": []})
    p = next((x for x in pros["pros"] if x["fiche"] == fiche), None)
    if not p:
        p = {"fiche": fiche}; pros["pros"].append(p)
    p.setdefault("verifiee", auj.isoformat())
    wa = re.sub(r"\D", "", o.whatsapp)[-8:]
    if len(wa) == 8:
        p["whatsapp"] = wa
    if o.description.strip() and not p.get("description"):   # présentation de l'inscription pro (08/12/2026) ; jamais écrasée
        p["description"] = o.description.strip()[:800]
    if pos:                                    # position choisie par l'établissement : prime sur celle d'OpenStreetMap
        p["lat"], p["lon"] = pos
        print(f"Position de la fiche : {pos[0]},{pos[1]}")
    if o.action == "verifiee":
        p.setdefault("formule", "gratuite")
    elif o.action == "essai":
        p.update({"formule": "pro", "debut": auj.isoformat()}); p.pop("fin_paiement", None)
    elif o.action == "paye":
        p["formule"] = "pro"; p.setdefault("debut", auj.isoformat())
        # les mois payés commencent après le mois gratuit en cours ou après la période déjà payée
        fin_essai = plus_mois(datetime.date.fromisoformat(p["debut"]), int((CONF.get("pro") or {}).get("mois_gratuits", 1)))
        fin = max([auj, fin_essai] + ([datetime.date.fromisoformat(p["fin_paiement"])] if p.get("fin_paiement") else []))
        p["fin_paiement"] = plus_mois(fin, o.mois).isoformat()
    elif o.action == "arret":
        p["formule"] = "gratuite"; p.pop("debut", None); p.pop("fin_paiement", None)
    ecrire("pros.json", pros)
    print(f"{o.action} → {json.dumps(p, ensure_ascii=False)}")
    if o.action == "paye":
        prevenir("pro_paye", o.telephone or fiche_par_id(fiche).get("tel"), fiche, p["fin_paiement"])
    elif o.action != "arret":
        prevenir("publiee", o.telephone or fiche_par_id(fiche).get("tel"), fiche)


if __name__ == "__main__":
    main()
