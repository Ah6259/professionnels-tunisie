"""Carnet des fiches proposées par les visiteurs (07/12/2026, « fais » d'Ahmed) — dernière étape du robot activer-pro.

Lit l'état écrit par activer_pro.py (variable PREVENIR) et l'envoie au service commun https://api-email.clicvia.com/fiche-etat
(jeton FICHES_JETON, secret du dépôt) :
  publiee -> attend que la page de la fiche réponde en ligne, puis le service passe la fiche « publiée » dans le carnet et envoie
             au visiteur l'e-mail n° 2 (lien de sa fiche + formule Pro), Ahmed en copie ;
  refusee -> la fiche est notée « refusée » dans le carnet (aucun e-mail).
Aucune fiche proposée avec ce téléphone dans le carnet (fiche ajoutée autrement) : une ligne au journal, rien d'autre.
Sortie : code 1 si le jeton manque ou si le service refuse (le robot devient rouge : jamais d'échec en silence).
"""
import json
import os
import pathlib
import sys
import time
import urllib.error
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

API = "https://api-email.clicvia.com/fiche-etat"
UA = "clicvia-annuaires/1.0"


def page_en_ligne(lien, essais=30, pause=10):
    for _ in range(essais):
        try:
            with urllib.request.urlopen(urllib.request.Request(lien + "?v=" + str(time.time()), headers={"User-Agent": UA}), timeout=20) as r:
                if r.status == 200:
                    return True
        except Exception:
            pass
        time.sleep(pause)
    return False


def main():
    chemin = os.environ.get("PREVENIR", "")
    if not chemin or not pathlib.Path(chemin).exists():
        print("Carnet des fiches proposées : rien à envoyer")
        return 0
    jeton = os.environ.get("FICHES_JETON", "")
    if len(jeton) < 32:
        print("ÉCHEC : secret FICHES_JETON absent du dépôt (carnet des fiches proposées non mis à jour)")
        return 1
    brut = json.loads(pathlib.Path(chemin).read_text(encoding="utf-8"))
    code = 0
    for d in (brut if isinstance(brut, list) else [brut]):    # liste : robot fiches-confirmees (§ 79) ; un seul : activer-pro
        code |= envoyer(d, jeton)
    return code


def envoyer(d, jeton):
    if d.get("etat") == "publiee" and not page_en_ligne(d["lien"]):
        print(f"ÉCHEC : la page {d['lien']} ne répond pas encore : e-mail n° 2 pas envoyé (relancer activer-pro avec la même fiche)")
        return 1
    req = urllib.request.Request(API, data=json.dumps(d).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": "Bearer " + jeton, "User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            rep = json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        print(f"ÉCHEC : le service a refusé ({e.code} {e.read().decode(errors='replace')[:200]})")
        return 1
    n = rep.get("trouvees", 0)
    if not n:
        print("Carnet : aucune fiche de ce téléphone dans le carnet (fiche ajoutée autrement) : aucun e-mail")
    else:
        print(f"Carnet : {n} fiche(s) proposée(s) -> {d['etat']}" + {"publiee": " ; e-mail n° 2 envoyé au visiteur (Ahmed en copie)",
              "pro_paye": " ; e-mail n° 3 « formule Pro active » envoyé (Ahmed en copie)"}.get(d["etat"], ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
