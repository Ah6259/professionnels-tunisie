"""Nombre de fiches des annuaires LIÉS (config.annuaires_lies) -> donnees/annuaires-lies.json, lu par construire.mjs pour l'encadré.
Pour les annuaires SANS tools/importer_annuaires.py (Professionnels le fait dans sa reprise). 11/12/2026 (Entreprises <-> Professionnels).
Lit la liste publiée de chaque annuaire lié (assets/liste/index.json : « total » et métier de chaque fiche).
Panne = ancien nombre gardé (jamais un encadré à 0) ; jamais rouge pour ça (le nombre reste celui de la dernière lecture)."""
import json, pathlib, sys, time, urllib.request
# § 94 (19/12/2026) : adresse avec accents / arabe / espaces encodée avant la lecture (urllib refuse le non-ASCII).
# Bloc commun : outils communs/envoi-robot/porte94.py ; vérifié par controle_robots.py --local.
import urllib.request as _ur94  # noqa: E402
if not getattr(_ur94.Request, "_ascii94", False):
    from urllib.parse import quote as _q94

    def _req94(self, url, *a, _init=_ur94.Request.__init__, **k):
        _init(self, url if not isinstance(url, str) or url.isascii() else _q94(url, safe=":/?&=%#+,;~()!*@$[]'"), *a, **k)
    _ur94.Request.__init__ = _req94
    _ur94.Request._ascii94 = True
sys.stdout.reconfigure(encoding="utf-8")
RACINE = pathlib.Path(__file__).resolve().parent.parent
SORTIE = RACINE / "donnees" / "annuaires-lies.json"
INDEX_PUBLIE = "https://raw.githubusercontent.com/Ah6259/{depot}/main/assets/liste/index.json"
AGENT = {"User-Agent": "annuaires-tunisie/1.0 (nombre de fiches de nos propres annuaires)"}


def nombres(lies, ancien, lire=None):
    out = {}
    for l in lies:
        try:
            if lire:
                d = lire(l["depot"])
            else:
                d = None
                # § 96 (20/12/2026) : assets/liste/ n'est plus dans git -> lu sur le SITE EN LIGNE ; l'ancienne adresse du dépôt en secours
                for adr in (l["url"].rstrip("/") + "/assets/liste/index.json", INDEX_PUBLIE.format(depot=l["depot"])):
                    try:
                        with urllib.request.urlopen(urllib.request.Request(adr, headers=AGENT), timeout=60) as r:
                            d = json.loads(r.read().decode("utf-8"))
                        break
                    except Exception as e2:
                        print(f"  {adr} illisible ({e2})")
                if d is None:
                    raise RuntimeError("liste publiée illisible (site et dépôt)")
            ms = {}
            for x in d.get("f", []):
                ms[x[1]] = ms.get(x[1], 0) + 1
            total = int(d["total"])
            if total <= 0:
                raise ValueError("total vide")
            out[l["url"]] = {"total": total, "metiers": ms, "maj": time.strftime("%Y-%m-%d")}
        except Exception as e:
            if l["url"] in ancien:
                out[l["url"]] = ancien[l["url"]]
            print(f"ATTENTION : nombre de fiches de {l['depot']} illisible ({e}) : ancien nombre gardé")
    return out


if __name__ == "__main__":
    if "--test" in sys.argv:   # essai hors ligne : lecture réussie, puis panne qui garde l'ancien nombre
        ok = nombres([{"url": "https://x/", "depot": "x"}], {}, lire=lambda d: {"total": 3, "f": [["tunis", "a", ""]] * 3})
        assert ok["https://x/"]["total"] == 3 and ok["https://x/"]["metiers"] == {"a": 3}
        def panne(d): raise OSError("hors ligne")
        assert nombres([{"url": "https://x/", "depot": "x"}], ok, lire=panne) == ok
        assert nombres([{"url": "https://x/", "depot": "x"}], {}, lire=panne) == {}
        print("nombres_lies : test OK"); sys.exit(0)
    conf = json.loads((RACINE / "config.json").read_text(encoding="utf-8"))
    lies = conf.get("annuaires_lies") or []
    if not lies or (RACINE / "tools" / "importer_annuaires.py").exists():
        sys.exit(0)
    ancien = json.loads(SORTIE.read_text(encoding="utf-8")) if SORTIE.exists() else {}
    nl = nombres(lies, ancien)
    SORTIE.write_text(json.dumps(nl, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print("annuaires liés :", ", ".join(f"{u} {v['total']}" for u, v in nl.items()))
