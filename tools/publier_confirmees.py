"""Publication AUTOMATIQUE des fiches proposées et CONFIRMÉES par e-mail (règle commune § 79, 07/12/2026, « 2 fais » d'Ahmed).

Robot .github/workflows/fiches-confirmees.yml (chaque heure) :
  1. lit le carnet de Clicvia (https://api-email.clicvia.com/carnet, jeton FICHES_JETON) : fiches de CET annuaire à l'état « confirmee »
     (le visiteur a cliqué « Confirmer ma fiche » dans l'e-mail n° 1) ;
  2. pour chacune :
     - téléphone (ou WhatsApp) déjà dans l'annuaire, ou même identifiant de fiche (même nom dans le même gouvernorat), ou métier /
       gouvernorat inconnu -> PAS publiée : état « attente » + e-mail à Ahmed seul (il décide avec activer-pro : verifiee ou refusee) ;
     - sinon : tools/activer_pro.py --action verifiee (nouvelle fiche dans donnees/inscrits.json, badge « Vérifiée ») ;
  3. écrit la liste des fiches publiées (variable PREVENIR) : après pages + tests + publication, tools/prevenir_fiche.py envoie « publiee »
     au carnet -> e-mail n° 2 au visiteur (lien de sa fiche + formule Pro), Ahmed en copie.
Journal PUBLIC (dépôt public) : seulement des références F-XXXXXX et des nombres, jamais un nom, un téléphone ou un e-mail.
Sortie : code 1 si le carnet est illisible ou si un état n'a pas pu être envoyé (jamais d'échec en silence) ; GITHUB_OUTPUT publiees=oui/non.
"""
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.request

ICI = pathlib.Path(__file__).resolve().parent
RACINE = ICI.parent
API = os.environ.get("FICHES_API", "https://api-email.clicvia.com")
UA = "clicvia-annuaires/1.0"
sys.path.insert(0, str(ICI))
import activer_pro as AP  # noqa: E402
# § 94 (19/12/2026) : adresse avec accents / arabe / espaces encodée avant la lecture (urllib refuse le non-ASCII).
# Bloc commun : outils communs/envoi-robot/porte94.py ; vérifié par controle_robots.py --local.
import urllib.request as _ur94  # noqa: E402
if not getattr(_ur94.Request, "_ascii94", False):
    from urllib.parse import quote as _q94

    def _req94(self, url, *a, _init=_ur94.Request.__init__, **k):
        _init(self, url if not isinstance(url, str) or url.isascii() else _q94(url, safe=":/?&=%#+,;~()!*@$[]'"), *a, **k)
    _ur94.Request.__init__ = _req94
    _ur94.Request._ascii94 = True


def appel(methode, chemin, jeton, corps=None):
    req = urllib.request.Request(API + chemin, method=methode, data=json.dumps(corps).encode() if corps is not None else None,
                                 headers={"Authorization": "Bearer " + jeton, "Content-Type": "application/json", "User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode() or "{}")


def numeros_connus():
    """Téléphones et WhatsApp (8 derniers chiffres) de toutes les fiches de l'annuaire et des pros."""
    vus = set()
    for nom in ["osm.json", "manuels.json", "inscrits.json", "importes.json"]:
        for f in AP.lire(nom, {"fiches": []}).get("fiches", []):
            for k in ("tel", "whatsapp", "telephone"):
                for morceau in re.split(r"[;,/]", str(f.get(k) or "")):
                    n = re.sub(r"\D", "", morceau)[-8:]
                    if len(n) == 8:
                        vus.add(n)
    for p in AP.lire("pros.json", {"pros": []}).get("pros", []):
        n = re.sub(r"\D", "", str(p.get("whatsapp") or ""))[-8:]
        if len(n) == 8:
            vus.add(n)
    return vus


def tels_de(fiche):
    return {re.sub(r"\D", "", m)[-8:] for k in ("tel", "whatsapp", "telephone") for m in re.split(r"[;,/]", str(fiche.get(k) or ""))} - {""}


def decision(entree, connus, ids):
    """(« publier », arguments d'activer_pro) ou (« attente », raison). Rien n'est écrit ici."""
    f = entree.get("fiche") or {}
    tel = re.sub(r"\D", "", str(f.get("telephone") or ""))[-8:]
    wa = re.sub(r"\D", "", str(f.get("whatsapp") or ""))[-8:]
    if len(tel) != 8:
        return "attente", "téléphone illisible"
    # 08/12/2026 : inscription PROFESSIONNELLE (type « pro ») : formule Pro = 1er mois offert à la mise en ligne (action essai)
    action = "essai" if f.get("type") == "pro" and f.get("formule") == "pro" else "verifiee"
    if action == "essai" and str(f.get("fiche_existante") or "") in ids:
        p = next((x for x in AP.lire("pros.json", {"pros": []}).get("pros", []) if x.get("fiche") == f.get("fiche_existante")), {})
        if p.get("formule") == "pro":
            return "attente", "cette fiche a déjà la formule Pro (ne pas remettre son mois offert)"
    existante = str(f.get("fiche_existante") or "")
    if existante:                              # le pro réclame une fiche DÉJÀ sur le site : publiée seule si c'est le même téléphone
        if existante not in ids:
            return "attente", "fiche réclamée introuvable"
        siens = tels_de(AP.fiche_par_id(existante))
        if not siens:
            return "attente", "fiche réclamée sans téléphone à comparer"
        if tel not in siens and wa not in siens:
            return "attente", "fiche réclamée avec un autre téléphone"
        return "publier", ["--action", action, "--fiche", existante, "--telephone", tel, "--whatsapp", wa,
                           "--description", str(f.get("presentation") or "")]
    if tel in connus or (len(wa) == 8 and wa in connus):
        return "attente", "téléphone déjà dans l'annuaire"
    metiers = {m["id"]: m for m in AP.CONF["metiers"]}
    met = next((i for i, m in metiers.items() if AP.slug(f.get("metier")) in (i, AP.slug(m["fr"]), AP.slug(m.get("fr_pl", "")))), None)
    gouv = AP.slug(f.get("gouvernorat"))
    if not met:
        return "attente", "métier inconnu dans cet annuaire"
    if gouv not in AP.GOUV:
        return "attente", "gouvernorat inconnu"
    nom = str(f.get("etablissement") or "").strip()
    if not nom:
        return "attente", "nom vide"
    if f"ins-{gouv}-{AP.slug(nom)[:40]}" in ids:
        return "attente", "même nom déjà dans ce gouvernorat"
    pos = f"{f['lat']},{f['lng']}" if f.get("lat") and f.get("lng") else ""
    args = ["--action", action, "--nom", nom, "--metier", met, "--gouvernorat", gouv, "--ville", str(f.get("ville") or ""),
            "--telephone", tel, "--adresse", str(f.get("adresse") or ""), "--whatsapp", wa, "--horaires", str(f.get("horaires") or ""),
            "--site", str(f.get("site_web") or ""), "--nom_ar", str(f.get("nom_arabe") or ""), "--position", pos,
            "--description", str(f.get("presentation") or "")]
    return "publier", args


def main():
    jeton = os.environ.get("FICHES_JETON", "")
    sortie = os.environ.get("GITHUB_OUTPUT")
    prevenir = os.environ.get("PREVENIR")

    def dire_sortie(oui):
        if sortie:
            with open(sortie, "a", encoding="utf-8", newline="\n") as s:
                s.write(f"publiees={'oui' if oui else 'non'}\n")

    if len(jeton) < 32:
        print("ÉCHEC : secret FICHES_JETON absent du dépôt")
        dire_sortie(False)
        return 1
    try:
        carnet = appel("GET", "/carnet", jeton).get("fiches", [])
    except Exception as e:
        print(f"ÉCHEC : carnet illisible ({type(e).__name__})")
        dire_sortie(False)
        return 1
    a_traiter = [x for x in carnet if x.get("annuaire") == AP.CONF["id"] and x.get("etat") == "confirmee"]
    print(f"Fiches confirmées à traiter : {len(a_traiter)}")
    connus, ids, publiees, echecs = numeros_connus(), AP.toutes_fiches(), [], 0
    for entree in a_traiter:
        quoi, x = decision(entree, connus, ids)
        if quoi == "attente":
            try:
                appel("POST", "/fiche-etat", jeton, {"annuaire": AP.CONF["id"], "ref": entree["ref"], "etat": "attente", "raison": x})
                print(f"{entree['ref']} : en attente d'Ahmed ({x}) — e-mail envoyé à Ahmed")
            except Exception as e:
                echecs += 1
                print(f"ÉCHEC {entree['ref']} : état « attente » pas envoyé ({type(e).__name__})")
            continue
        fichier = pathlib.Path(os.environ.get("RUNNER_TEMP", "/tmp")) / f"prevenir-{entree['ref']}.json"
        r = subprocess.run([sys.executable, str(ICI / "activer_pro.py"), *x], capture_output=True, text=True,
                           env={**os.environ, "PREVENIR": str(fichier), "PYTHONUTF8": "1"}, cwd=str(RACINE))
        if r.returncode != 0 or not fichier.exists():
            echecs += 1
            print(f"ÉCHEC {entree['ref']} : activer_pro a refusé (code {r.returncode})")
            continue
        d = json.loads(fichier.read_text(encoding="utf-8"))
        publiees.append(d)
        connus.add(d["telephone"])
        ids.add(d["fiche"])
        print(f"{entree['ref']} : fiche créée ({d['fiche']}), publiée après les tests")
    if prevenir and publiees:
        pathlib.Path(prevenir).write_text(json.dumps(publiees, ensure_ascii=False), encoding="utf-8", newline="\n")
    dire_sortie(bool(publiees))
    return 1 if echecs else 0


if __name__ == "__main__":
    sys.exit(main())
