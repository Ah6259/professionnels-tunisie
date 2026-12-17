"""Test de la règle « panne passagère d'OpenStreetMap » (osm.decider) : vert 2 jours, rouge ensuite, retour au vert après réussite."""
import os
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import osm as O  # noqa: E402

e, c, _ = O.decider({}, "maj", False, "2026-11-02")
assert c == 0 and e["maj"]["panne_depuis"] == "2026-11-02", "1er jour de panne : vert"
e, c, _ = O.decider(e, "maj", False, "2026-11-03")
assert c == 0 and e["maj"]["panne_depuis"] == "2026-11-02", "2e jour : vert, date de début gardée"
e, c, m = O.decider(e, "maj", False, "2026-11-04")
assert c == 1 and "ÉCHEC" in m, "panne depuis 2 jours : rouge"
e, c, _ = O.decider(e, "maj", True, "2026-11-05")
assert c == 0 and e["maj"]["panne_depuis"] is None and e["maj"]["reussi"] == "2026-11-05", "réussite : panne effacée"
e2, _, _ = O.decider(e, "candidats", False, "2026-11-05")
assert e2["maj"]["panne_depuis"] is None, "chaque robot a son propre état"
# 24/11/2026 : panne DU CÔTÉ des serveurs (502 / 504 / délai) = en sommeil 30 jours, sans rouge ; puis rouge
assert O.de_leur_cote("Overpass trop lent : budget de 20 min dépassé (HTTP Error 502: Bad Gateway)")
assert O.de_leur_cote("HTTP Error 504: Gateway Time-out") and O.de_leur_cote("The read operation timed out")
assert O.de_leur_cote("Overpass indisponible après 10 essais : Expecting value: line 1 column 1 (char 0)")   # page vide (12/12/2026)
assert not O.de_leur_cote("HTTP Error 400: Bad Request") and not O.de_leur_cote("réponse incomplète (contrôle du contenu)")
e, c, _ = O.decider({}, "candidats", False, "2026-11-22", True)
e, c, m = O.decider(e, "candidats", False, "2026-11-24", True)
assert c == 0 and "SOMMEIL" in m and e["candidats"]["panne_depuis"] == "2026-11-22", "panne de leur côté, 2 jours : en sommeil, vert"
e, c, m = O.decider(e, "candidats", False, "2026-12-22", True)
assert c == 1 and "ÉCHEC" in m, "panne de leur côté depuis 30 jours : rouge"
e, c, m = O.decider({"candidats": {"panne_depuis": "2026-11-22"}}, "candidats", False, "2026-11-24", False)
assert c == 1, "autre erreur (de notre côté) : toujours rouge après 2 jours"

# 10/12/2026 : serveurs de secours (le PC d'Ahmed est banni d'overpass-api.de) : au moins 3 serveurs, TOUS essayés en 10 essais
# 17/12/2026 : le dernier serveur qui a répondu d'abord, puis les autres : chacun essayé en len(SERVEURS) essais, d'où qu'on parte
for _bon in range(len(O.SERVEURS)):
    O.BON = _bon
    assert {O.serveur(i) for i in range(len(O.SERVEURS))} == set(O.SERVEURS), "un serveur Overpass n'est jamais essayé"
O.BON = 0
essayes = {O.serveur(i) for i in range(10)}
assert len(O.SERVEURS) >= 3 and essayes == set(O.SERVEURS), f"serveurs Overpass de secours non essayés : {set(O.SERVEURS) - essayes}"
assert any("kumi" in s or "private.coffee" in s for s in O.SERVEURS), "serveur de secours overpass.kumi.systems / private.coffee absent"

# 10/12/2026 : panne OSM (fait = 0) ne doit plus sauter la reprise, les listes officielles, les pages, les tests ni la publication
import pathlib  # noqa: E402
yml = (pathlib.Path(__file__).resolve().parent.parent / ".github" / "workflows" / "maj.yml").read_text(encoding="utf-8")
etapes = {b.split("\n", 1)[0].strip(): b for b in yml.split("      - name: ")[1:]}
def etape(debut):
    return next(v for k, v in etapes.items() if k.startswith(debut))
assert "outputs.fait == '1'" not in yml, "une étape de maj.yml dépend encore du seul relevé OSM (fait == 1)"
for nom in ("Reprise des fiches", "Listes officielles des Ordres", "Enregistrer les données", "Pages"):
    assert "if:" not in etape(nom).split("run:")[0], f"étape « {nom} » conditionnelle : elle doit tourner même si OSM est en panne"
for nom in ("Tests", "Visiteur simule", "Publier les pages"):
    assert "steps.chg.outputs.change == 'oui'" in etape(nom), f"étape « {nom} » : doit tourner dès que quelque chose a changé"
chg = etape("Quelque chose a-t-il change")
assert "steps.releve.outputs.fait" in chg and "steps.donnees.outputs.enregistre" in chg and "git status --porcelain" in chg
assert 'OSM_ROUGE=1' in etape("Relevé OpenStreetMap") and "sys.exit" not in etape("Garde du releve"), "la panne OSM arrête encore le robot"
import re  # noqa: E402
assert int(re.search(r"timeout-minutes: (\d+)", yml).group(1)) >= 45, "maj.yml : moins de 45 min, coupé si OSM prend ses 20 min + tests"
assert "if: always()" in etape("OpenStreetMap en panne trop longtemps") and "OSM_ROUGE" in etape("OpenStreetMap en panne trop longtemps")
# 10/12/2026 (défauts croissance-autoecoles / croissance-mariage : rien d'ajouté depuis le 23/10) : le relevé OSM nocturne marchait,
# mais ne cherchait que les étiquettes (49 auto-écoles, inchangées) ; les établissements mal étiquetés mais bien nommés (« Pâtisserie X »
# en shop=bakery, « Salon de coiffure » sans étiquette…) étaient ignorés. Un annuaire SANS liste officielle (import_ordres.py) cherche
# donc aussi PAR LE NOM : chaque métier a son expression "noms" (valide, jamais vide), reprise dans la requête Overpass.
import json  # noqa: E402
_site = pathlib.Path(__file__).resolve().parent.parent
_conf = json.loads((_site / "config.json").read_text(encoding="utf-8"))
_ordres = (pathlib.Path(__file__).resolve().parent / "import_ordres.py")
_officiel = _ordres.exists() and f'"{_conf.get("id")}": {{' in _ordres.read_text(encoding="utf-8").split("SOURCES = {", 1)[-1].split("\n}", 1)[0]
for _m in _conf["metiers"]:
    if _m.get("noms"):
        _rx = re.compile(_m["noms"], re.I)
        assert not _rx.search(""), f"métier {_m['id']} : expression « noms » qui trouve n'importe quoi"
        assert "\\" not in _m["noms"] and '"' not in _m["noms"], f"métier {_m['id']} : « noms » avec \\ ou guillemet (requête Overpass cassée)"
    elif not _officiel and _conf.get("id") != "professionnels-tunisie" and _m.get("osm"):
        raise AssertionError(f"métier {_m['id']} : pas d'expression « noms » alors que l'annuaire n'a que OpenStreetMap (ANN.CROISSANCE, 10/12/2026)")
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
print("OK : règle de panne passagère d'OpenStreetMap (12 vérifications) + serveurs de secours + robot maj complet malgré la panne OSM")

# 12/12/2026 : le relevé des annuaires passe bien « de leur côté » à noter() (sinon rouge après 2 jours pour une panne des serveurs)
_src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "releve_osm.py"), encoding="utf-8").read()
assert _src.count("leur_cote=all(de_leur_cote(x) for x in erreurs)") == 2, "releve_osm.py : panne des serveurs Overpass = en sommeil"


# 17/12/2026 (relevé en panne depuis le 10/12 : la grosse requête « toute la Tunisie » refusée, une petite passait) : relevé en
# MORCEAUX, un par gouvernorat. Tests qui bloquent : (1) découpage complet = les 24 gouvernorats, toute la Tunisie, chacun avec sa
# requête légère ; (2) un morceau en échec : ses anciennes fiches gardées à part, les morceaux réussis enregistrés, l'échec noté et
# réessayé EN PREMIER au passage suivant.
import releve_osm as R  # noqa: E402
TUNISIE = {"TN-11", "TN-12", "TN-13", "TN-14", "TN-21", "TN-22", "TN-23", "TN-31", "TN-32", "TN-33", "TN-34", "TN-41", "TN-42",
           "TN-43", "TN-51", "TN-52", "TN-53", "TN-61", "TN-71", "TN-72", "TN-73", "TN-81", "TN-82", "TN-83"}
assert set(R.morceaux()) == TUNISIE and len(R.morceaux()) == 24, f"découpage incomplet : manque {TUNISIE - set(R.morceaux())}"
for _iso in R.morceaux():
    _q = R.requete_morceau(_iso)
    assert f'area["ISO3166-2"="{_iso}"]' in _q and "(area.g)" in _q and "[timeout:" in _q and "out center tags" in _q, f"requête {_iso}"
    assert all(x[3] in _q for x in R.filtres()), f"morceau {_iso} : un métier / une étiquette manque dans la requête"
_L = R.filtres()
_m, _k, _v, _ = _L[0]
_tag = {"name": "Essai " + _m} if _v.startswith("~") else {_k: _v, "name": "Essai " + _m}


def _rep(iso, n):
    return {"elements": [{"type": "area", "id": 1, "tags": {"ISO3166-2": iso}}] +
            [{"type": "node", "id": int(iso[3:]) * 100 + j, "lat": 36.0, "lon": 10.0, "tags": dict(_tag)} for j in range(n)]}


_vus = []


def _faux(iso, q):
    _vus.append(iso)
    if iso == "TN-11":
        raise RuntimeError("HTTP Error 504: Gateway Time-out")
    return _rep(iso, 2)


_ok, _ko = R.releve(interroger=_faux, pause=0)
assert set(_ok) == TUNISIE - {"TN-11"} and set(_ko) == {"TN-11"}, "morceaux réussis / en échec mal comptés"
assert _vus.count("TN-11") == 2, "un morceau en échec doit être réessayé une 2e fois à la fin du passage"
_anciennes = [{"id": "osm-n1", "gouvernorat": "tunis", "nom": "Ancienne Tunis"}, {"id": "osm-n2", "gouvernorat": "sfax", "nom": "Ancienne Sfax"}]
_f = R.fusionner(_anciennes, _ok)
assert any(f["id"] == "osm-n1" for f in _f), "morceau en échec (Tunis) : ses anciennes fiches doivent être gardées"
assert not any(f["id"] == "osm-n2" for f in _f), "morceau réussi (Sfax) : l'ancienne liste doit être remplacée par le relevé"
assert len(_f) == 1 + 2 * 23 and len({f["id"] for f in _f}) == len(_f), "fusion : fiches perdues ou en double"
assert all(f["gouvernorat"] == R.PAR_ISO[f"TN-{f['id'][5:7]}"][1] for f in _f if f["id"] != "osm-n1"), "fiche rangée dans le mauvais gouvernorat"
_vus.clear()
R.releve(en_premier=["TN-11"], interroger=_faux, pause=0)
assert _vus[0] == "TN-11", "le morceau en échec au passage précédent doit être réessayé EN PREMIER"
# budget de temps épuisé après 2 morceaux : un morceau déjà en échec non refait reste en échec ; un morceau réussi la veille non refait
# n'est PAS un échec (sinon la liste ne se vide jamais) ; relevé complet (aucun échec noté) : tout morceau non fait est en échec
def _budget(n):
    c = [0]
    def ok():
        c[0] += 1
        return c[0] <= n
    return ok


_ok, _ko = R.releve(en_premier=["TN-11", "TN-61", "TN-12"], interroger=lambda i, q: _rep(i, 1), pause=0, temps_ok=_budget(2))
assert set(_ok) == {"TN-11", "TN-61"} and set(_ko) == {"TN-12"}, f"budget épuisé, reprise : {sorted(_ko)}"
_ok, _ko = R.releve(interroger=lambda i, q: _rep(i, 1), pause=0, temps_ok=_budget(2))
assert len(_ok) == 2 and len(_ko) == 22, "relevé complet coupé par le budget : les morceaux non faits doivent être en échec"
import tempfile  # noqa: E402
with tempfile.TemporaryDirectory() as _d:
    O.noter(_d, "releve", False, leur_cote=True, morceaux={"TN-11": "504"})
    assert O.morceaux_en_echec(_d, "releve") == ["TN-11"], "morceau en échec non noté dans etat-osm.json"
    O.noter(_d, "releve", True, morceaux=[])
    assert O.morceaux_en_echec(_d, "releve") == [], "relevé complet : liste des morceaux en échec non vidée"
print("OK : relevé OSM en 24 morceaux (toute la Tunisie), morceau en échec gardé à part et réessayé en premier")
