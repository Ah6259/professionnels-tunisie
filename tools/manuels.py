"""Fiches « manuelles » (pages publiques + listes officielles des Ordres, INNORPI…) DÉCOUPÉES en morceaux (règle commune § 84, 11/12/2026).

Avant : un seul fichier donnees/manuels.json (36,5 Mo le 11/12/2026 dans Professionnels avec l'INNORPI, alerte à 40 Mo, GitHub refuse 100 Mo).
Maintenant (modèle « stock_annonces » de l'Immobilier) : dossier donnees/manuels/
- index.json        : tout sauf la liste des fiches, l'ORDRE des fiches (« ordre » : identifiants) et la taille de chaque morceau (« tailles ») ;
- fiches-NN.json    : {"fiches": [...]} ; une fiche va TOUJOURS dans le même morceau (crc32 de son identifiant % nb_morceaux).
lire() rend EXACTEMENT l'ancien contenu du fichier unique (mêmes clés, même ordre). Sans dossier : l'ancien donnees/manuels.json est lu.
TOUT programme qui lit ou écrit ces fiches passe par lire() / ecrire() (Python) ou lireManuels() de tools/manuels.mjs (Node).
Limites : LIMITE_MO (test qui bloque : tools/test_manuels.py et test_site.mjs), ALERTE_MO (message dans le journal du robot).
"""
import json
import pathlib
import zlib

NB_MORCEAUX = 16          # 16 morceaux de ~2,5 Mo pour 40 Mo de fiches ; plus de morceaux = changer « nb_morceaux » de l'index
LIMITE_MO = 40            # un morceau au-dessus : test ROUGE (bien avant les 100 Mo refusés par GitHub)
ALERTE_MO = 20            # un morceau au-dessus : avertissement du robot -> doubler nb_morceaux


def dossier(donnees):
    return pathlib.Path(donnees) / "manuels"


def lire(donnees):
    d, ancien = dossier(donnees), pathlib.Path(donnees) / "manuels.json"
    if not (d / "index.json").exists():
        return json.loads(ancien.read_text(encoding="utf-8")) if ancien.exists() else {"fiches": []}
    index = json.loads((d / "index.json").read_text(encoding="utf-8"))
    par_id = {}
    for k in range(index.get("nb_morceaux", NB_MORCEAUX)):
        p = d / f"fiches-{k:02d}.json"
        if p.exists():
            for f in json.loads(p.read_text(encoding="utf-8")).get("fiches", []):
                par_id[f["id"]] = f
    out = {k: v for k, v in index.items() if k not in ("ordre", "tailles", "nb_morceaux", "format")}
    out["fiches"] = [par_id[i] for i in index.get("ordre", []) if i in par_id]
    return out


def morceau(ident, n):
    return zlib.crc32(str(ident).encode("utf-8")) % n


def ecrire(donnees, contenu, nb=None):
    d = dossier(donnees)
    d.mkdir(parents=True, exist_ok=True)
    ancien_index = json.loads((d / "index.json").read_text(encoding="utf-8")) if (d / "index.json").exists() else {}
    n = nb or ancien_index.get("nb_morceaux", NB_MORCEAUX)
    fiches = contenu.get("fiches", [])
    parts = [[] for _ in range(n)]
    for f in fiches:
        parts[morceau(f["id"], n)].append(f)
    tailles = {}
    for k, liste in enumerate(parts):
        texte = json.dumps({"fiches": liste}, ensure_ascii=False, indent=1) + "\n"
        (d / f"fiches-{k:02d}.json").write_text(texte, encoding="utf-8", newline="\n")
        tailles[f"fiches-{k:02d}.json"] = len(texte.encode("utf-8"))
    for p in d.glob("fiches-*.json"):   # morceaux d'un ancien découpage plus large
        if p.name not in tailles:
            p.unlink()
    index = {k: v for k, v in contenu.items() if k != "fiches"}
    index.update({"format": "morceaux (tools/manuels.py)", "nb_morceaux": n, "ordre": [f["id"] for f in fiches], "tailles": tailles})
    (d / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=0) + "\n", encoding="utf-8", newline="\n")
    ancien = pathlib.Path(donnees) / "manuels.json"
    if ancien.exists():
        ancien.unlink()   # plus de fichier unique : le dossier fait foi
    gros = [k for k, t in tailles.items() if t > ALERTE_MO * 1e6]
    if gros:
        print(f"::warning::manuels : morceau(x) de plus de {ALERTE_MO} Mo ({', '.join(gros)}) -> doubler nb_morceaux (tools/manuels.py)")
    return tailles
