"""Test (sans réseau) de la source INNORPI / RNE de import_ordres.py (11/12/2026, décision d'Ahmed) : sociétés seulement, champs publiés
limités (dénomination FR / AR, activité, adresse du siège, gouvernorat), JAMAIS gérant ni bénéficiaires, source affichée, grossistes
eaux / boissons / alimentaire rangés au 3e niveau, gouvernorats « تونس 1 » / « بنعروس » / vide reconnus."""
import json
import os
import pathlib
import re
import sys
import tempfile

OUTILS = pathlib.Path(__file__).resolve().parent
tmp = pathlib.Path(tempfile.mkdtemp())
(tmp / "donnees").mkdir()
(tmp / "config.json").write_text(json.dumps({"id": "essai", "metiers": [{"id": "grossiste"}]}), encoding="utf-8")
os.chdir(tmp)
sys.argv = [sys.argv[0]]
sys.path.insert(0, str(OUTILS))
import import_ordres as M  # noqa: E402

CSV = "\ufeffN_REGISTRE,NOM_SOCIETE_FR,NOM_SOCIETE_AR,NOM_COMMERCIAL_FR,NOM_COMMERCIAL_AR,ADRESSE,CODE_JURIDICTION,DATE_ENREGISTREMENT,DETAIL_ACTIVITE_AR,FORME_JURIDIQUE,GOUVERNORAT_AR,GERANT\n" \
    "0356232003,SOCIETE EAU SARL,شركة الماء,EAU PLUS,ماء بلس,ع6نهج غانة المنزه الثامن,3,25/10/2003,تجارة المياه المعدنية بالجملة,ذات مسؤولية محدودة,تونس 1,Ali Ben Salah\n" \
    "107882004,BOISSONS SUD,,,,شارع المنجي سليم القيروان,10,29/01/2004,توزيع المشروبات الغازية بالجملة,ذات مسؤولية محدودة,بنعروس,Sami X\n" \
    "1104961996,,شركة مديني وابنائه,,شركة المديني وابنائه,شارع الحبيب بورقيبة عمدون باجة,99,11/01/1985,تجارة المواد الغذائية بالجملة,ذات مسؤولية محدودة,,Y\n" \
    "2024852009,ELEC,,,,طريق راس جدير بنقردان,20,16/03/2009,التجارة بالجملة للمواد الكهربائية,غير ذلك,مدنين,Z\n" \
    "2024852010,CAFE X,,,,نهج 1,20,16/03/2009,تجارة المياه المعدنية بالتفصيل,غير ذلك,مدنين,Z\n"
f = M.source_innorpi(lambda: CSV)
assert [x["metier"] for x in f] == ["grossiste"] * 3, f"seuls les 3 grossistes eaux / boissons / alimentaire : {f}"
assert [x["gouvernorat"] for x in f] == ["tunis", "ben-arous", "beja"], [x["gouvernorat"] for x in f]
texte = json.dumps(f, ensure_ascii=False)
assert not re.search(r"Ali Ben Salah|Sami X|GERANT|gerant|N_REGISTRE|0356232003|DATE_ENREGISTREMENT|FORME_JURIDIQUE", texte), "jamais gérant, n° ni colonnes en trop"
assert set(f[0]) == {"id", "source", "metier", "nom", "nom_ar", "gouvernorat", "ville", "adresse", "tel", "site", "horaires", "lat", "lon",
                     "specialites", "source_url", "releve", "source_nom", "source_court"}, sorted(f[0])
assert all(x["source_nom"]["fr"].startswith("l'INNORPI / RNE") and "2016" in x["source_nom"]["fr"] for x in f), "source affichée"
assert f[0]["nom"] == "EAU PLUS" and f[0]["nom_ar"] == "ماء بلس" and f[2]["nom"] == "شركة المديني وابنائه"
assert all(x["id"].startswith("off-innorpi-") and x["tel"] is None for x in f)
assert "innorpi" not in M.EN_ATTENTE and "innorpi" in M.SOURCES["professionnels-tunisie"], "INNORPI activée dans Professionnels (Ahmed, 11/12/2026)"
# rangement au 3e niveau (classement commun)
K = {x[0]: re.compile(x[3], re.I) for x in json.loads((OUTILS / "classement.json").read_text(encoding="utf-8"))["metiers"]["grossiste"]}
assert K["eaux"].search(f[0]["specialites"][0]) and K["boissons"].search(f[1]["specialites"][0]) and K["alimentaire"].search(f[2]["specialites"][0])
print("test_innorpi : TOUT PASSE")
# 11/12/2026 : chevrons du registre (« STE X <ENSEIGNE> ») jamais dans une page (titre de fiche trop long, robot tests de Professionnels rouge)
assert M.nom_innorpi("STE DE DISTIBUTION PROD HYGIEN <SODIPH>") == "STE DE DISTIBUTION PROD HYGIEN « SODIPH »", M.nom_innorpi("STE <X>")
assert "<" not in M.nom_innorpi("A < B >") and ">" not in M.nom_innorpi("A < B >") and M.nom_innorpi("  ") is None
print("test_innorpi : chevrons retirés des noms")
# 12/12/2026 (lot 3 de Pros + anti-doublon Pros / Entreprises, coordinateur) : une société du registre va dans UN SEUL des deux
# annuaires ; seule exception voulue : les grossistes (cartes sans page dans Entreprises, fiches dans Pros, décision du 11/12)
ACTS = ["أشغال كهرباء البناء", "كهرباء البناءات", "اشغال الكهرباء", "سباكة", "اشغال السباكة", "الترصيص الصحي",
        "بيع التجهيزات الصحية بالجملة", "بيع التجهيزات الصحية", "التجارة بالجملة للمواد الكهربائية", "بيع المعدات الكهربائية",
        "تجارة المياه المعدنية بالجملة", "مطعم", "وكالة أسفار", "صنع الملابس", "استيراد وتصدير", "مخبزة", "إعلامية"]
attendu = {"أشغال كهرباء البناء": "electricien", "كهرباء البناءات": "electricien", "اشغال الكهرباء": "electricien",
           "سباكة": "plombier", "اشغال السباكة": "plombier", "الترصيص الصحي": "plombier"}
for a in ACTS:
    p = M.classer_innorpi(a, M.INNORPI_ACTIVITES)
    e = M.classer_innorpi(a, M.INNORPI_ENTREPRISES, M.INNORPI_PROS_SEULS)
    if a in attendu:
        assert p == attendu[a] and e is None, f"{a} : Pros {p} / Entreprises {e} (travaux = Pros seulement)"
    assert not (p and e) or p == "grossiste", f"doublon Pros ({p}) et Entreprises ({e}) pour « {a} »"
for a in ("بيع التجهيزات الصحية", "التجارة بالجملة للمواد الكهربائية", "بيع المعدات الكهربائية"):
    assert M.classer_innorpi(a, M.INNORPI_ACTIVITES) not in ("electricien", "plombier"), f"vendeur « {a} » : pas un artisan"
print("test_innorpi : lot 3 (électriciens, plombiers) et aucun doublon Pros / Entreprises")
assert M.nom_innorpi("' COG DISTRIBUTION ' S A R L") == "COG DISTRIBUTION S A R L", M.nom_innorpi("' COG DISTRIBUTION ' S A R L")
assert M.nom_innorpi('"ALPHA"') == "ALPHA" and M.nom_innorpi("L'ETOILE DU SUD") == "L'ETOILE DU SUD"
print("test_innorpi : guillemets de tête retirés des noms (12/12/2026)")
