"""Liste des MÉTIERS qui existent en Tunisie dans OpenStreetMap, pour la routine « un nouveau métier par jour » (20/10/2026).

Pourquoi : la routine cloud `professionnels-nouveau-metier` interrogeait elle-même OpenStreetMap (Overpass), mais le réseau du
cloud de Claude bloque ces serveurs depuis le 08/10/2026 : aucun métier ajouté et « À VOIR PAR AHMED » chaque matin. Le robot
GitHub, lui, joint Overpass : il prépare chaque nuit cette liste (donnees/candidats-metiers.json), la routine la lit.

Pour chaque étiquette craft=… / office=… / shop=… présente en Tunisie : nombre de lieux, nombre de lieux JOIGNABLES (téléphone,
site ou e-mail), déjà dans l'annuaire ou non, santé (indiqué pour information : la santé est permise depuis le 22/10/2026). Les plus joignables d'abord.
"""
import datetime as dt
import json
import os
import re
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
sys.path.insert(0, ICI)
import osm as O      # noqa: E402

CLES = ("craft", "office", "shop", "healthcare", "amenity")
# 10/12/2026 (ANN.METIERS, Ahmed : « tout métier, artisan ou commerce ») : aussi healthcare=* et les amenity=* qui sont des commerces
# ou des services qu'on appelle (restaurant, café, vétérinaire, banque, hammam…) et, depuis le 10/12/2026 (« écoles oui » d'Ahmed), crèches, cours de langues,
# de soutien, de musique et centres de formation ; pas les bancs, parkings, écoles publiques (amenity=school : privées par leur nom) ni administrations
AMENITES = ("restaurant|cafe|fast_food|ice_cream|veterinary|bank|bureau_de_change|money_transfer|internet_cafe|public_bath|car_wash|fuel|"
            "pharmacy|doctors|dentist|clinic|driving_school|events_venue|wedding_venue|car_rental|vehicle_inspection|laundry|studio|hookah_lounge|"
            "kindergarten|childcare|language_school|prep_school|music_school|training|dancing_school")
SANTE = {"shop=chemist", "shop=medical_supply", "shop=hearing_aids", "shop=herbalist", "shop=nutrition_supplements",
         "office=physician", "office=therapist", "craft=dental_technician", "office=medical", "shop=pharmacy"}
# pas des métiers qu'on appelle (administrations, ambassades, sociétés, associations, partis, lieux de culte)
PAS_UN_METIER = {"office=government", "office=diplomatic", "office=company", "office=ngo", "office=association", "office=political_party",
                 "office=religion", "office=administrative", "office=yes", "office=quango", "office=union"}
CONTACT = ("phone", "contact:phone", "mobile", "contact:mobile", "website", "contact:website", "email", "contact:email",
           "contact:facebook", "facebook")
# 19/11/2026 (robot rouge depuis le 17/11 : les serveurs Overpass surchargés refusaient la demande « tout le pays d'un coup », 502 / 504 sur
# 10 essais, alors qu'une petite demande passait encore en 30 s) : la Tunisie est lue en 4 BANDES (sud, ouest, nord, est), chacune limitée
# au pays (area), puis les lieux sont réunis sans doublon (un lieu sur une limite de bande n'est compté qu'une fois).
BANDES = ("36.3,7.5,37.6,11.7", "35.2,7.5,36.3,11.7", "33.8,7.5,35.2,11.7", "30.2,7.5,33.8,11.7")
REQUETE = '[out:json][timeout:120];area["ISO3166-1"="TN"][admin_level=2]->.tn;nwr{filtre}({bande})(area.tn);out tags;'
FILTRE = lambda cle: f'["amenity"~"^({AMENITES})$"]' if cle == "amenity" else f'["{cle}"]'


def compter(elements, cle):
    """{"cle=valeur": [nombre, joignables, publiables]} (fonction pure)."""
    c = {}
    for e in elements:
        t = e.get("tags") or {}
        v = (t.get(cle) or "").strip().lower()
        if not v or v in ("yes", "no") or ";" in v:
            continue
        x = c.setdefault(f"{cle}={v}", [0, 0, 0])
        x[0] += 1
        x[1] += any(t.get(k) for k in CONTACT)
        # 10/12/2026 : PUBLIABLES = ce que le site publie vraiment (nom + téléphone tunisien à 8 chiffres ou adresse), règle « aucune fiche vide »
        tel = re.sub(r"\D", "", (t.get("phone") or t.get("contact:phone") or t.get("contact:mobile") or "").split(";")[0])
        tel = tel[5:] if tel.startswith("00216") else tel[3:] if tel.startswith("216") and len(tel) == 11 else tel
        adr = " ".join(z for z in (t.get("addr:housenumber"), t.get("addr:street")) if z).strip()
        x[2] += bool((t.get("name:fr") or t.get("name") or "").strip() and (len(tel) == 8 or len(adr) > 5))
    return c


def main():
    config = json.load(open(os.path.join(RACINE, "config.json"), encoding="utf-8"))
    deja = {t for m in config["metiers"] for t in m.get("osm") or []}
    tout = {}
    for cle in CLES:
        lieux = {}
        for bande in BANDES:
            try:
                d = O.requete(REQUETE.format(filtre=FILTRE(cle), bande=bande), verifier=lambda d: "elements" in d)
            except RuntimeError as e:   # panne d'OpenStreetMap (02/11/2026) : ancienne liste gardée, rouge seulement après 2 jours
                print("OpenStreetMap indisponible :", e, flush=True)
                return O.noter(RACINE, "candidats", False, O.de_leur_cote(e))   # serveurs en panne de leur côté : en sommeil (24/11/2026)
            for el in d["elements"]:
                lieux[(el.get("type"), el.get("id"))] = el
        tout.update(compter(list(lieux.values()), cle))
        print(f"{cle} : {len(lieux)} lieux en Tunisie ({len(BANDES)} bandes)")
    candidats = sorted(({"osm": t, "lieux": n, "joignables": j, "publiables": p, "deja": t in deja, "sante": t in SANTE,
                         "pas_un_metier": t in PAS_UN_METIER} for t, (n, j, p) in tout.items()),
                       key=lambda x: (-max(x["joignables"], x["publiables"]), -x["lieux"], x["osm"]))
    sortie = {"maj": dt.date.today().isoformat(), "source": "© les contributeurs d'OpenStreetMap (ODbL)", "candidats": candidats}
    with open(os.path.join(RACINE, "donnees", "candidats-metiers.json"), "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(sortie, ensure_ascii=False, indent=0) + "\n")
    libres = [c for c in candidats if not c["deja"] and not c["pas_un_metier"] and max(c["joignables"], c["publiables"]) >= 5]
    print(f"{len(candidats)} métiers trouvés ; {len(libres)} absents de l'annuaire avec au moins 5 lieux joignables : "
          + ", ".join(f"{c['osm']} ({c['joignables']})" for c in libres[:8]))
    return O.noter(RACINE, "candidats", True)


if __name__ == "__main__":
    sys.exit(main())
