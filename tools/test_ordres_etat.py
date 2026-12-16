"""Test (sans réseau) de l'état des listes officielles (import_ordres.py), après la panne du 10/12/2026 :
le robot maj de Professionnels était ROUGE dès le 1er jour parce que la source oat (Ordre des Architectes) n'avait jamais réussi,
à cause d'un certificat intermédiaire que www.oat.tn n'envoie pas (Linux / GitHub le refusent, Windows non).
Vérifie : 1) une source neuve en panne n'est PAS rouge avant 40 jours, mais l'est après ; 2) une réussite efface la panne ;
3) le certificat intermédiaire Sectigo joint est bien chargé (vérification TLS gardée)."""
import datetime
import json
import os
import pathlib
import sys
import tempfile

OUTILS = pathlib.Path(__file__).resolve().parent
tmp = pathlib.Path(tempfile.mkdtemp())
(tmp / "donnees").mkdir()
(tmp / "config.json").write_text(json.dumps({"id": "essai", "metiers": [{"id": "architecte"}]}), encoding="utf-8")
os.chdir(tmp)
sys.argv = [sys.argv[0]]
sys.path.insert(0, str(OUTILS))
import import_ordres as M  # noqa: E402

J = datetime.date(2026, 12, 10)
# 1) règle du vrai retard
assert not M.en_retard(None, J), "source jamais essayée : pas rouge"
assert not M.en_retard({"panne": "10/12/2026", "essai_depuis": "2026-12-10"}, J), "source neuve en panne depuis 0 jour : pas rouge"
assert not M.en_retard({"essai_depuis": "2026-11-01"}, J), "source neuve en panne depuis 39 jours : pas rouge"
assert M.en_retard({"essai_depuis": "2026-10-30"}, J), "source neuve en panne depuis 41 jours : ROUGE"
assert not M.en_retard({"reussi": "2026-11-15", "panne": "10/12/2026"}, J), "réussie il y a 25 jours puis panne : pas rouge"
assert M.en_retard({"reussi": "2026-10-01"}, J), "réussie il y a 70 jours : ROUGE"

# 2) passage complet : source jamais réussie qui tombe en panne -> pas de sortie rouge, essai_depuis noté ; puis réussite
def en_panne():
    raise RuntimeError("certificate verify failed")


def marche():
    return [{"id": "off-x-1", "source": "officiel", "metier": "architecte", "nom": "Essai", "gouvernorat": "tunis"}]


M.SOURCES = {"essai": {"x": en_panne}}
M.PREFIXES = {**M.PREFIXES, "x": "off-x-"}
M.AUJOURDHUI = J
M.principal()   # sortirait (SystemExit 1) si la panne du jour était comptée comme un retard
e = json.loads((tmp / "donnees" / "etat-ordres.json").read_text(encoding="utf-8"))["x"]
assert e.get("essai_depuis") == "2026-12-10" and "reussi" not in e, e
M.AUJOURDHUI = datetime.date(2027, 1, 25)   # 46 jours de panne : vrai retard -> rouge
try:
    M.principal()
    raise AssertionError("46 jours sans relevé réussi : le robot devait être rouge")
except SystemExit as s:
    assert s.code == 1
M.SOURCES = {"essai": {"x": marche}}
M.principal()
e = json.loads((tmp / "donnees" / "etat-ordres.json").read_text(encoding="utf-8"))["x"]
assert e == {"reussi": "2027-01-25", "nombre": 1}, f"réussite : panne effacée ({e})"

# 2 bis) 16/12/2026 (OECT) : liste FIGÉE = jamais relevée, fiches gardées, jamais rouge même après 40 jours
M.SOURCES = {"essai": {"x": en_panne}}
M.FIGEES = {"x": "essai"}
M.AUJOURDHUI = datetime.date(2027, 6, 1)   # 127 jours sans relevé
M.principal()   # sortirait (SystemExit 1) si la liste figée était comptée comme un retard
import manuels as MX  # noqa: E402
assert any(f["id"] == "off-x-1" for f in MX.lire(tmp / "donnees")["fiches"]), "liste figée : la fiche off-x-1 doit être gardée"
M.FIGEES = {}

# 3) certificat intermédiaire de www.oat.tn joint et chargé
pems = list((OUTILS / "certificats").glob("*.crt"))
assert pems, "tools/certificats/*.crt absent : le relevé de www.oat.tn échouerait sur GitHub"
sujets = " ".join(str(c.get("subject")) for c in M.CONTEXTE_TLS.get_ca_certs())
assert "Sectigo Public Server Authentication CA DV R36" in sujets, "intermédiaire Sectigo R36 non chargé dans le contexte TLS"
assert M.CONTEXTE_TLS.verify_mode == M.ssl.CERT_REQUIRED and M.CONTEXTE_TLS.check_hostname, "vérification TLS désactivée : interdit"
print("OK : état des listes officielles (rouge seulement pour un vrai retard) + certificat de www.oat.tn (10 vérifications)")
