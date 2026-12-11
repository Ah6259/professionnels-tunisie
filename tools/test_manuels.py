"""Test sans réseau des fiches manuelles en morceaux (tools/manuels.py, règle § 84, 11/12/2026) — robots tests et maj.
Aller-retour exact (mêmes clés, même ordre), ancien fichier unique lu puis remplacé, une fiche toujours dans le même morceau,
morceaux d'un ancien découpage retirés, et les VRAIES données du site : aucun morceau au-dessus de LIMITE_MO."""
import json
import pathlib
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import manuels as M  # noqa: E402

with tempfile.TemporaryDirectory() as t:
    d = pathlib.Path(t)
    contenu = {"maj": "2026-12-11", "fiches": [{"id": f"off-x-{i}", "nom": f"Société {i}", "metier": "grossiste"} for i in range(500)]}
    (d / "manuels.json").write_text(json.dumps(contenu, ensure_ascii=False), encoding="utf-8")
    assert M.lire(d) == contenu, "ancien fichier unique lu tel quel"
    M.ecrire(d, contenu)
    assert not (d / "manuels.json").exists() and (d / "manuels" / "index.json").exists(), "fichier unique remplacé par le dossier"
    assert M.lire(d) == contenu, "aller-retour exact (clés, ordre)"
    assert len(list((d / "manuels").glob("fiches-*.json"))) == M.NB_MORCEAUX
    k = M.morceau("off-x-7", M.NB_MORCEAUX)
    assert any(f["id"] == "off-x-7" for f in json.loads((d / "manuels" / f"fiches-{k:02d}.json").read_text(encoding="utf-8"))["fiches"])
    contenu["fiches"] = contenu["fiches"][::-1][:300]
    M.ecrire(d, contenu, nb=4)
    assert M.lire(d) == contenu and len(list((d / "manuels").glob("fiches-*.json"))) == 4, "nouvel ordre, moins de fiches, 4 morceaux"

# vraies données du site (lancé depuis le dossier du site)
reel = pathlib.Path("donnees") / "manuels"
if (reel / "index.json").exists():
    index = json.loads((reel / "index.json").read_text(encoding="utf-8"))
    gros = [(p.name, p.stat().st_size) for p in reel.glob("fiches-*.json") if p.stat().st_size > M.LIMITE_MO * 1e6]
    assert not gros, f"morceau(x) au-dessus de {M.LIMITE_MO} Mo : {gros} -> augmenter nb_morceaux"
    assert len(index["ordre"]) == len(M.lire("donnees")["fiches"]), "index et morceaux d'accord"
    print(f"test_manuels : {len(index['ordre'])} fiches en {index['nb_morceaux']} morceaux, le plus gros {max(index['tailles'].values()) / 1e6:.1f} Mo")
print("test_manuels : TOUT PASSE")
