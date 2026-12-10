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
assert not O.de_leur_cote("HTTP Error 400: Bad Request") and not O.de_leur_cote("réponse incomplète (contrôle du contenu)")
e, c, _ = O.decider({}, "candidats", False, "2026-11-22", True)
e, c, m = O.decider(e, "candidats", False, "2026-11-24", True)
assert c == 0 and "SOMMEIL" in m and e["candidats"]["panne_depuis"] == "2026-11-22", "panne de leur côté, 2 jours : en sommeil, vert"
e, c, m = O.decider(e, "candidats", False, "2026-12-22", True)
assert c == 1 and "ÉCHEC" in m, "panne de leur côté depuis 30 jours : rouge"
e, c, m = O.decider({"candidats": {"panne_depuis": "2026-11-22"}}, "candidats", False, "2026-11-24", False)
assert c == 1, "autre erreur (de notre côté) : toujours rouge après 2 jours"

# 10/12/2026 : serveurs de secours (le PC d'Ahmed est banni d'overpass-api.de) : au moins 3 serveurs, TOUS essayés en 10 essais
essayes = {O.SERVEURS[0] if i % 2 == 0 else O.SERVEURS[1 + (i // 2) % (len(O.SERVEURS) - 1)] for i in range(10)}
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
print("OK : règle de panne passagère d'OpenStreetMap (12 vérifications) + serveurs de secours + robot maj complet malgré la panne OSM")
