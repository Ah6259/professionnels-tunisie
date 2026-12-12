"""Test sans réseau de tools/source_apii.py (annuaire officiel des entreprises industrielles de l'APII, autorisation du 12/12/2026).
Les deux extraits ci-dessous sont de VRAIES pages de tunisieindustrie.nat.tn enregistrées le 11/12/2026 (recherche « SOMOBAS » et fiche
ident=3754), copiées telles quelles ; seules les valeurs des lignes « Responsable » (nom d'une personne) et « E-mail » ont été remplacées, pour qu'aucun nom
de personne ne soit dans le dépôt public. Vérifie : sociétés seulement (jamais responsable, e-mail, fax, capital, emploi), champs au format
de source_innorpi(), gouvernorat, délégation, téléphone, adresse exacte, métier rangé dans le classement commun, politesse du relevé."""
import json
import pathlib
import re
import sys

OUTILS = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(OUTILS))
import source_apii as A  # noqa: E402

# tunisieindustrie.nat.tn/fr/dbi.asp (POST action=search, Denomination=SOMOBAS), 11/12/2026 : tableau des résultats
LISTE = """<table class="one" border="0">
  <tr>
    <td width="100%" class="tabtd"><b>1 Enregistrement(s) trouvé(s)</b></td>
  </tr>
  <tr>
    <td width="100%" class="tabtd">Page <b>1</b> de <b>1</b> Cliquer sur l'une des entreprises pour avoir plus de détails</td>
  </tr>  
</table>
<table class="one" border="0">
 <tr><td align="right" width="100%" height="35"  class="tabtd" >
    
    <img border="0" src="images/dbibtbackdis.gif">
    
    <img border="0" src="images/dbibtnextdis.gif">
    
  </td>
  </tr>
</table>

<table class="one" border="0">
  <tr>
   <TD class="v-tab" width="27%"><b>Dénomination</b></td> 
   <TD class="v-tab" width="28%"><b>Activités</b></td>
   <TD class="v-tab" width="25%"><b>Tél. </b>siège/usine</td>
    
   <TD class="v-tab" width="10%"><b>&nbsp;Gouvernorat</b></td>
   
  </tr>
  
<tr class='v-tabtr' onmouseover="this.style.backgroundColor='#F1BFBC'" onmouseout="this.style.backgroundColor=''" style="cursor:pointer" onclick="document.location.href='dbi.asp?action=result&ident=3754'">   
    <td width="27%" height="25"><b>SOMOBAS</b></td>
    <td width="28%" height="25">Fabrication d'articles chaussants en mailles.</td>
    <td width="25%" height="25">(216) - 73 492 774</td>
    
    <td width="10%" height="25">Monastir</td>
   
  </tr>
  
 
</table>
<table class="one" border="0">
 <tr><td align="right" width="100%" height="35"  class="tabtd">
    
    <img border="0" src="images/dbibtbackdis.gif">
    
    <img border="0" src="images/dbibtnextdis.gif">
    
  </td>
  </tr>
</table>
 
 
<p>
<br>
<ul>
"""

# tunisieindustrie.nat.tn/fr/dbi.asp?action=result&ident=3754, 11/12/2026 : fiche signalétique (ligne Responsable remplacée)
FICHE = """Fiche signalétique de l'entreprise </h3>
<table class="one" border="0">
 <tr class="v-tabtr">
    <td width="30%" height="25"><b>Dénomination</b></td>
    <td width="70%" height="25">SOMOBAS&nbsp;</td>
 </tr>
  <tr>
    <td width="30%" height="25"><b>Raison Sociale</b></td>
    <td width="70%" height="25">STE MODERNE DE BAS&nbsp;</td>
  </tr>
 <tr class="v-tabtr">
    <td width="30%" height="25"><b>Responsable</b></td>
    <td width="70%" height="25">[nom du responsable retiré de l'extrait]&nbsp;</td>
  <tr>
    <td width="30%" height="25"><b>Secteur</b></td>
    <td width="70%" height="25">Industries textiles et habillement</td>
    </tr>
  <tr  class="v-tabtr">
    <td width="30%" height="25"><b>Activités</b></td>
    <td width="70%" height="25">Fabrication d'articles chaussants en mailles.&nbsp;</td>
    </tr>
 <tr>
    <td width="30%" height="25"><b>Produits</b></td>
    <td width="70%" height="25">Chaussettes, bas, collants.&nbsp;</td>
  </tr>
  <tr  class="v-tabtr">
    <td width="30%" height="25"><b>Adresse usine</b></td>
    <td width="70%" height="25">RTE NEBHANA - 5080 - TEBOULBA&nbsp;</td>
  </tr>
 <tr>
    <td width="30%" height="25"><b>District</b></td>
    <td width="70%" height="25">Troisième district : Kairouan, Kasserine, Mahdia, Monastir, Sousse et Siliana</td>
  </tr>
 <tr class="v-tabtr">
    <td width="30%" height="25"><b>Gouvernorat</b></td>
    <td width="70%" height="25">Monastir&nbsp;</td>
  </tr>
  <tr>
    <td width="30%" height="25"> <b>Délégation </b></td>
    <td width="70%" height="25">Teboulba&nbsp;</td>
  </tr>
 <tr class="v-tabtr">
    <td width="30%" height="25"><b>Téléphone siège/usine</b></td>
    <td width="70%" height="25">(216) - 73 492 774&nbsp;</td>
  </tr>
  <tr>
    <td width="30%" height="25"><b>Fax siège/usine</b></td>
    <td width="70%" height="25">(216) - 73 493 008&nbsp;</td>
  </tr>
 <tr class="v-tabtr">
    <td width="30%"height="25"><b>E-mail</b></td>
    <td width="70%" height="25"><a href="mailto:contact@exemple-societe.tn">contact@exemple-societe.tn</a>&nbsp;</td>
  </tr>
  <tr>
    <td width="30%" height="25"><b>URL</b></td>
    <td width="70%" height="25"><a href="" target="blank"></a>&nbsp;</td>
  </tr>
 <tr class="v-tabtr">
    <td width="30%" height="25"><b>Régime</b></td>
    <td width="70%" height="25">Non totalement exportatrice&nbsp;</td>
  <tr>
    <td width="30%" height="25"><b>Pays du Participant 
    Etranger </b></td>
    <td width="70%" height="25">&nbsp;</td>
  </tr>
 <tr class="v-tabtr">
    <td width="30%" height="25"><b>Entrée en production</b></td>
    <td width="70%" height="25">29/01/1997&nbsp;</td>
   </tr>"""

PAGES = {"liste-14-1": LISTE, "fiche-3754": FICHE}
f = A.source_apii(lire=PAGES.__getitem__, gouvernorats=["14"])
assert len(f) == 1, f
x = f[0]
assert set(x) == {"id", "source", "metier", "nom", "nom_ar", "gouvernorat", "ville", "adresse", "tel", "site", "horaires", "lat", "lon",
                  "specialites", "source_url", "releve", "source_nom", "source_court"}, sorted(x)   # mêmes champs que source_innorpi()
assert x["id"].startswith("off-apii-") and x["source"] == "officiel"
assert x["nom"] == "SOMOBAS" and x["nom_ar"] is None
assert x["gouvernorat"] == "monastir" and x["ville"] == "Teboulba", (x["gouvernorat"], x["ville"])
assert x["tel"] == "73492774", x["tel"]
assert x["adresse"] == "RTE NEBHANA, 5080 TEBOULBA", x["adresse"]
assert x["metier"] == "textile-habillement" and x["site"] is None
assert x["specialites"][0].startswith("Fabrication d'articles chaussants") and "Chaussettes, bas, collants" in x["specialites"]
assert x["source_url"] == A.APII_URL and x["source_nom"]["fr"].startswith("l'APII") and x["source_court"]["ar"]
texte = json.dumps(f, ensure_ascii=False)
assert not re.search(r"responsable|Responsable|exemple-societe|mailto|@|73 493 008|73493008|700 000|Capital|Emploi|Rachid", texte), \
    "jamais responsable, e-mail, fax, capital ni emploi"
assert "Responsable" in FICHE, "l'extrait contient bien la ligne Responsable (preuve qu'elle est écartée)"
# adresse exacte au sens de tools/adresse.mjs (§ 82.9) : route + chiffres
assert re.search(r"\b(rue|av|avenue|route|rte|km)\b", x["adresse"], re.I) and re.search(r"\d", x["adresse"])
# métier filtré par le site : un site sans « textile-habillement » ne reçoit pas la fiche
assert A.source_apii(lire=PAGES.__getitem__, gouvernorats=["14"], metiers={"industrie"}) == []
# rangement des secteurs de l'APII
assert A.metier_apii("Industries du cuir et de la chaussure", "Fabrication de chaussures", "") == "textile-habillement"
assert A.metier_apii("Industries du bois, du liège et de l'ameublement", "Fabrication de meubles de bureau", "") == "meubles"
assert A.metier_apii("Industries du bois, du liège et de l'ameublement", "Sciage du bois", "") == "industrie"
assert A.metier_apii("Industries agro-alimentaires", "Fabrication de pâtes", "") == "industrie"
CL = json.loads((OUTILS / "classement.json").read_text(encoding="utf-8"))["metiers"]
for m in ("industrie", "textile-habillement", "meubles"):
    assert m in CL, f"métier {m} absent du classement commun"
agro = {s[0]: re.compile(s[3], re.I) for s in CL["industrie"]}["agroalimentaire"]
assert agro.search("Industries agro-alimentaires"), "secteur agro rangé au 3e niveau agroalimentaire"
# e-mail écrit dans l'adresse de l'usine (vu le 12/12/2026) : retiré
assert A.adresse_lisible("societe.x@gmail.com, 5180 - KSOUR ESSEF") == "5180 KSOUR ESSEF" or "@" not in A.adresse_lisible("societe.x@gmail.com, 5180 - KSOUR ESSEF")
assert "@" not in (A.sans_courriel("Produits : briques - contact x.y@topnet.tn") or "")
# téléphones à deux numéros et gouvernorats
assert A.telephone("(216) - 72 599 310 / 72 599 090") == "72599310" and A.telephone("(216) - ") is None
assert A.gouv_nom("Le kef") == "le-kef" and A.gouv_nom("Medenine") == "medenine" and A.gouv_nom("Manouba") == "la-manouba"
assert len(A.GOUV_APII) == 24 and set(A.GOUV_APII.values()) == set(A.GOUV_FR)
# politesse
assert A.PAUSE >= 2 and "Mozilla" not in A.AGENT["User-Agent"] and "clicvia" in A.AGENT["User-Agent"]
assert "responsable" not in A.LIGNES and "e-mail" not in A.LIGNES

# ---- 12/12/2026 : branchement dans import_ordres.py (Professionnels + Entreprises) ----
import datetime  # noqa: E402
import os  # noqa: E402
import tempfile  # noqa: E402
tmp = pathlib.Path(tempfile.mkdtemp())
(tmp / "donnees").mkdir()
(tmp / "config.json").write_text(json.dumps({"id": "entreprises-tunisie", "metiers": [{"id": m} for m in
                                 ("industrie", "textile-habillement", "meubles", "grossiste")]}), encoding="utf-8")
os.chdir(tmp)
sys.argv = [sys.argv[0], "--force"]
os.environ.pop("GITHUB_ENV", None)
import import_ordres as M  # noqa: E402
# répartition : une société dans UN SEUL annuaire (menuiseries -> Professionnels, le reste -> Entreprises)
assert M.classer_apii_pros("Fabrication de charpentes et de menuiseries - Meubles de cuisine") == "menuisier"
assert M.classer_apii_pros("Menuiseries et fermetures métalliques") == "aluminium-vitrerie"
assert M.classer_apii_pros("Constructions métalliques - Menuiseries et fermetures métalliques") is None, "1re activité seulement"
assert M.classer_apii_pros("Fabrication de pâtes alimentaires") is None
for act in ("Menuiseries et fermetures métalliques", "Fabrication de charpentes et de menuiseries", "Confection de vêtements",
            "Fabrication de pâtes alimentaires", "Sièges - Meubles N.C.A"):
    pros = M.classer_apii_pros(act)
    ent = None if M.classer_apii_pros(act) else A.metier_apii("Industries diverses", act, "")
    assert bool(pros) != bool(ent), f"« {act} » : Pros {pros} / Entreprises {ent} -> exactement un annuaire"
for m in M.APII_PROS:
    assert m in CL, f"métier Pros {m} absent du classement commun"
assert list(M.SOURCES["entreprises-tunisie"])[0] == "apii" and "apii" in M.SOURCES["professionnels-tunisie"]
assert list(M.SOURCES["professionnels-tunisie"]).index("apii") < list(M.SOURCES["professionnels-tunisie"]).index("innorpi"), "l'APII prime"
assert M.PREFIXES["apii"] == "off-apii-"


def fiche(i, nom, metier, g, **k):
    return {"id": i, "source": "officiel", "metier": metier, "nom": nom, "nom_ar": None, "gouvernorat": g, "ville": "X",
            "adresse": "1 rue X", "tel": None, **k}


APII_F = [fiche("off-apii-1", "SOMOBAS", "textile-habillement", "monastir", tel="73492774", adresse="RTE NEBHANA, 5080 TEBOULBA")]
INNO_F = [fiche("off-innorpi-1", "SOMOBAS", "grossiste", "monastir", nom_ar="سوموباس", adresse="ancienne adresse"),
          fiche("off-innorpi-2", "SOMOBAS", "grossiste", "sfax"),     # même nom, AUTRE gouvernorat : gardée
          fiche("off-innorpi-3", "AUTRE STE", "grossiste", "monastir")]
M.SOURCES = {"entreprises-tunisie": {"apii": lambda: [dict(f) for f in APII_F], "innorpi": lambda: [dict(f) for f in INNO_F]}}
M.FORCE = True
M.principal()
sys.path.insert(0, str(OUTILS))
import manuels as MORCEAUX  # noqa: E402
res = {f["id"]: f for f in MORCEAUX.lire(tmp / "donnees")["fiches"]}
assert "off-innorpi-1" not in res and "off-apii-1" in res, sorted(res)   # doublon : une seule fiche, celle de l'APII
assert res["off-apii-1"]["tel"] == "73492774" and res["off-apii-1"]["adresse"].startswith("RTE NEBHANA"), "l'APII prime"
assert res["off-apii-1"]["nom_ar"] == "سوموباس", "nom arabe du registre repris"
assert "off-innorpi-2" in res and "off-innorpi-3" in res
# relevé long pas fini (budget de la nuit dépassé) : pas une panne, anciennes fiches gardées, pas rouge
def en_cours():
    raise M.ReleveEnCours("relevé en cours : 300 fiches lues sur 4500")
M.SOURCES = {"entreprises-tunisie": {"apii": en_cours, "innorpi": lambda: [dict(f) for f in INNO_F]}}
M.principal()
e = json.loads((tmp / "donnees" / "etat-ordres.json").read_text(encoding="utf-8"))["apii"]
assert e.get("en_cours") and e.get("reussi") and "panne" not in e, e
assert "off-apii-1" in {f["id"] for f in MORCEAUX.lire(tmp / "donnees")["fiches"]}, "anciennes fiches APII gardées"
# budget dépassé dans source_apii -> EnCours (jamais une panne)
cache = tmp / "cache"
cache.mkdir()
(cache / "liste-14-1.html").write_text(LISTE, encoding="utf-8")
try:
    A.source_apii(cache=cache, gouvernorats=["14"], budget=-1)
    raise AssertionError("budget dépassé : EnCours attendu")
except A.EnCours as x:
    assert "0 fiches lues sur 1" in str(x), x
# filtre AVANT de lire la fiche (Professionnels : seulement les menuiseries) : aucune requête pour les autres
assert A.source_apii(cache=cache, gouvernorats=["14"], filtre=lambda x: False, budget=-1) == []
# cache trop vieux (relevé précédent) : relu
vieux = cache / "liste-14-1.html"
os.utime(vieux, (0, 0))
assert A.Reseau(cache).en_cache("liste-14-1") is None
# jamais Responsable, e-mail, fax, capital, emploi dans les fiches écrites
tout = " ".join(p.read_text(encoding="utf-8") for p in (tmp / "donnees").rglob("*.json"))
_m = re.search(r"responsable|e-?mail|\bfax|capital|\bemploi", tout, re.I)
assert not _m, f"champ interdit dans les fiches : {_m and tout[max(0, _m.start() - 60):_m.end() + 20]}"
# toutes les lignes de la liste sont vues (même filtrées) : sert à écarter les doublons de l'autre annuaire
vues = []
assert A.source_apii(lire=PAGES.__getitem__, gouvernorats=["14"], filtre=lambda x: False, vues=vues) == []
assert vues == [{"nom": "SOMOBAS", "gouvernorat": "monastir", "activite": "Fabrication d'articles chaussants en mailles"}], vues
# société APII publiée par l'AUTRE annuaire : son doublon du registre INNORPI n'est pas gardé ici (grossistes : exception voulue)
M.APII_AUTRE.write_text(json.dumps({"releve": "12/12/2026", "cles": [[M.cle_nom("MENUISERIE X"), "monastir"],
                                                                     [M.cle_nom("AUTRE STE"), "monastir"]]}), encoding="utf-8")
INNO_F.append(fiche("off-innorpi-4", "MENUISERIE X", "industrie", "monastir"))
M.SOURCES = {"entreprises-tunisie": {"apii": lambda: [dict(f) for f in APII_F], "innorpi": lambda: [dict(f) for f in INNO_F]}}
M.principal()
res = {f["id"] for f in MORCEAUX.lire(tmp / "donnees")["fiches"]}
assert "off-innorpi-4" not in res, "société de l'autre annuaire (APII) : pas de doublon ici"
assert "off-innorpi-3" in res, "grossiste : exception voulue, gardé dans les deux"
print("test_source_apii : TOUT PASSE")
