"""Requêtes OpenStreetMap (Overpass) prudentes : plusieurs serveurs, nouvelles tentatives, pause entre les essais.
Données OSM sous licence ODbL : crédit « © les contributeurs d'OpenStreetMap » obligatoire sur le site."""
import json
import os
import time
import urllib.parse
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

SERVEURS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"]   # un serveur en panne est simplement sauté
# 17/12/2026 (relevé en panne depuis le 10/12) : essai du PC : overpass-api.de « at capacity » (502 ; il écrit aussi que l'usage
# automatique n'est pas prévu), kumi et private.coffee renvoient une page d'erreur (base absente), mail.ru répond parfois (504 sinon),
# overpass.openstreetmap.fr refuse (403) tout agent qui se dit « robot » (vérifié : même requête acceptée sans ce mot) : c'est un refus
# voulu des robots, respecté (pas dans la liste, jamais contourné). Le serveur qui a répondu en dernier est essayé EN PREMIER (BON),
# puis les autres chacun leur tour (fini « le principal un essai sur deux »).
# 19/11/2026 (robot candidats-metiers rouge depuis le 17/11) : overpass.openstreetmap.fr répond toujours 403 à nos robots (retiré) ; les
# autres serveurs secondaires étaient surchargés (504) alors que overpass-api.de répondait encore (lent) : le serveur PRINCIPAL est
# réessayé un essai sur deux (essais 1, 3, 5…), les secondaires entre deux. (Remplacé le 17/12/2026 : voir BON ci-dessous.)
AGENT = "annuaires-tunisie/1.0 (sites gratuits pour la Tunisie ; robot de nuit)"


# 21/10/2026 : serveurs lents -> jusqu'à 3 x 10 essais de 3 min = près de 2 h ; le robot était COUPÉ par GitHub à 30 min, sans
# message ni données gardées proprement. Budget TOTAL de temps (20 min par défaut, OSM_BUDGET_S) : ensuite on s'arrête et on le dit.
DEBUT = time.monotonic()
BUDGET = float(os.environ.get("OSM_BUDGET_S") or 1200)


def reste():
    """Secondes restantes du budget de temps des requêtes OpenStreetMap."""
    return BUDGET - (time.monotonic() - DEBUT)


BON = 0   # index du dernier serveur qui a répondu (essayé en premier)


def serveur(i):
    """Serveur de l'essai i (0, 1, 2…) : le dernier qui a répondu, puis les autres chacun leur tour."""
    return SERVEURS[(BON + i) % len(SERVEURS)]


def requete(q, essais=10, verifier=None, pause_max=60, delai=180):
    global BON
    erreurs = {}
    for i in range(essais):
        if reste() < 30:
            raise RuntimeError(f"Overpass trop lent : budget de {int(BUDGET // 60)} min dépassé ({'; '.join(erreurs.values())})")
        url = serveur(i)
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                                         headers={"User-Agent": AGENT, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=min(delai, max(10, reste()))) as r:
                d = json.loads(r.read().decode("utf-8"))
            remarque = str(d.get("remark", ""))
            if "error" in remarque.lower() or "timed out" in remarque.lower():   # réponse tronquée par le serveur
                raise RuntimeError("réponse incomplète : " + remarque[:120])
            if verifier and not verifier(d):
                raise RuntimeError("réponse incomplète (contrôle du contenu)")
            BON = SERVEURS.index(url)
            return d
        except Exception as e:  # 429 / 504 / coupure : on attend puis on change de serveur
            erreurs[url.split('/')[2]] = f"{url.split('/')[2]} : {str(e)[:100]}"
            print(f"  essai {i + 1} ({url.split('/')[2]}) : {str(e)[:120]}", flush=True)
            if i + 1 < essais:
                time.sleep(max(0, min(pause_max, 8 * (i + 1), reste() - 30)))
    # toutes les erreurs (une par serveur) : de_leur_cote() reconnaît une panne des serveurs même si l'un d'eux a refusé (403)
    raise RuntimeError(f"Overpass indisponible après {essais} essais : {'; '.join(erreurs.values())}")


# ---------------------------------------------------------------------------------------------------------------------------
# Panne passagère d'OpenStreetMap (02/11/2026 : les 5 serveurs Overpass en panne en même temps, robot candidats-metiers rouge).
# Règle commune (source en panne) : une panne courte n'est PAS une alerte ; l'ancien fichier est gardé, la date du début de la
# panne est notée dans donnees/etat-osm.json (enregistré par le robot) et un nouvel essai a lieu au passage suivant ;
# le robot devient ROUGE seulement si la panne dure depuis plus de 2 jours (PANNE_MAX_JOURS).
PANNE_MAX_JOURS = 2
# 24/11/2026 (règle § 55.6, candidats-metiers rouge : les serveurs Overpass publics répondaient 502 / 504 / délai dépassé depuis le
# 22/11) : une panne DU CÔTÉ des serveurs (5xx, délai dépassé, budget de temps épuisé à attendre) ne se répare pas chez nous ; la
# source est EN SOMMEIL jusqu'à SOMMEIL_MAX_JOURS (ancien fichier gardé, essai à chaque passage, retour seul) : journal sans rouge.
# Toute autre erreur (requête refusée 4xx, réponse incomplète…) garde la règle des 2 jours.
SOMMEIL_MAX_JOURS = 30


def de_leur_cote(erreur):
    """Vrai si l'erreur vient des serveurs Overpass eux-mêmes (surcharge, panne, lenteur) — fonction pure, testée."""
    m = str(erreur).lower()
    return any(x in m for x in ("http error 5", "gateway", "timed out", "budget de", "temporarily unavailable", "connection reset",
                                "remote end closed", "expecting value"))   # 12/12/2026 : page vide / non JSON d'un serveur surchargé


def decider(etat, robot, reussi, aujourdhui, leur_cote=False):
    """Fonction pure (testée). etat = contenu de etat-osm.json ; aujourdhui = date ISO.
    leur_cote = panne des serveurs Overpass eux-mêmes (de_leur_cote) : en sommeil jusqu'à SOMMEIL_MAX_JOURS.
    Renvoie (nouvel état, code de sortie 0/1, message)."""
    import datetime as _dt
    etat = {k: dict(v) for k, v in (etat or {}).items()}
    e = etat.setdefault(robot, {})
    if reussi:
        e["reussi"], e["panne_depuis"] = aujourdhui, None
        return etat, 0, "relevé réussi"
    debut = e.get("panne_depuis") or aujourdhui
    e["panne_depuis"] = debut
    jours = (_dt.date.fromisoformat(aujourdhui) - _dt.date.fromisoformat(debut)).days
    if leur_cote and jours < SOMMEIL_MAX_JOURS:
        return etat, 0, (f"EN SOMMEIL : serveurs OpenStreetMap en panne de leur côté depuis le {debut} ({jours} jours) : ancien fichier "
                         f"gardé, nouvel essai à chaque passage, retour seul (rouge après {SOMMEIL_MAX_JOURS} jours)")
    if jours >= PANNE_MAX_JOURS:
        return etat, 1, f"ÉCHEC : OpenStreetMap indisponible depuis le {debut} ({jours} jours) : à réparer"
    return etat, 0, (f"PANNE PASSAGÈRE d'OpenStreetMap (depuis le {debut}) : ancien fichier gardé, nouvel essai au prochain passage "
                     f"(rouge seulement après {PANNE_MAX_JOURS} jours)")


def noter(racine, robot, reussi, leur_cote=False, morceaux=None):
    """Met à jour donnees/etat-osm.json et renvoie le code de sortie du robot (0 = vert).
    morceaux = morceaux du relevé en échec (17/12/2026) : notés, réessayés EN PREMIER au passage suivant (morceaux_en_echec)."""
    import datetime as _dt
    chemin = os.path.join(racine, "donnees", "etat-osm.json")
    try:
        with open(chemin, encoding="utf-8") as f:
            etat = json.load(f)
    except (OSError, ValueError):
        etat = {}
    etat, code, message = decider(etat, robot, reussi, _dt.date.today().isoformat(), leur_cote)
    if morceaux is not None:
        etat[robot]["morceaux_en_echec"] = sorted(morceaux) or None
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(etat, ensure_ascii=False, indent=1, sort_keys=True) + "\n")
    print(("::error::" if code else "::warning::" if not reussi else "") + message, flush=True)
    return code


def panne_en_cours(racine, robot):
    """Vrai si le dernier essai de ce robot a échoué (un nouvel essai est attendu)."""
    try:
        with open(os.path.join(racine, "donnees", "etat-osm.json"), encoding="utf-8") as f:
            return bool(json.load(f).get(robot, {}).get("panne_depuis"))
    except (OSError, ValueError):
        return False


def morceaux_en_echec(racine, robot):
    """Morceaux du relevé en échec au dernier passage (à réessayer en premier)."""
    try:
        with open(os.path.join(racine, "donnees", "etat-osm.json"), encoding="utf-8") as f:
            return list(json.load(f).get(robot, {}).get("morceaux_en_echec") or [])
    except (OSError, ValueError):
        return []
