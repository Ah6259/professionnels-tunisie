# Professionnels Tunisie — annuaire (professionnels-tunisie)

## EN TOUT PREMIER (24/11/2026, problème vu par Ahmed)
- La mémoire générale, les « update workflow » et le journal de TOUS les sites sont dans le dépôt PRIVÉ **`Ah6259/projets-ahmed`**
  (le dépôt général), PAS ici. Une session ouverte sur ce seul dépôt ne voit donc pas le dernier travail d'Ahmed (le 24/11, une session
  a répondu « dernier update workflow : 22/11 » alors qu'il y en avait deux le jour même dans projets-ahmed).
- **Au début de CHAQUE session, avant de répondre quoi que ce soit** : si `../projets-ahmed` n'existe pas, le brancher
  (`add_repo` Ah6259/projets-ahmed, puis `git clone --depth 30 https://github.com/Ah6259/projets-ahmed ../projets-ahmed`) ; sinon `git pull` ;
  puis `python3 "debut de session.py" annuaires` dans `../projets-ahmed` et en résumer le résultat à Ahmed.
- « Dernier workflow / dernière mise à jour » = regarder `git log` de projets-ahmed ET de ce dépôt (toutes branches), jamais un seul.

> **Ce site** : https://ah6259.github.io/professionnels-tunisie/ — annuaire gratuit qui REGROUPE les métiers de nos 4 annuaires
> spécialisés (auto-écoles, avocats/notaires/huissiers/traducteurs, comptables/conseillers fiscaux, mariage) et ajoute 13 métiers
> d'artisans et de services. Couleur vert sobre (#2E6B4E), icône mallette. Les 4 annuaires spécialisés continuent à vivre séparément.
> **Écoles privées, enseignement supérieur privé, centres de formation, cours de langues et de soutien AJOUTÉS le 10/12/2026 (« écoles oui » d'Ahmed ; avant : pas de cours particuliers ; mots étude / cours privé ajoutés (Ahmed 10/12))**. **Santé ajoutée le 22/10/2026 (décision d'Ahmed)** : médecins, dentistes, cliniques et chirurgie,
> pharmacies (catégorie « Santé », avec les opticiens) ; liens vers l'Ordre et les sites médicaux connus en « Voir aussi ».
> Étape suivante prévue : notre propre liste de médecins classée par spécialité (les spécialités sont rarement dans OpenStreetMap).

Fichier lu par Claude Code au début de chaque session. **Dépôt PUBLIC : rien de personnel ni de secret, jamais le nom d'un concurrent.**
Répondre à Ahmed **en français**, simplement. Règles communes : `../../regles communes a tous les sites.md`.

## Métiers (config.json, une étiquette OpenStreetMap par ligne)
- Repris de nos annuaires (mêmes identifiants) : auto-ecole, avocat, notaire, huissier, traducteur, comptable, conseiller-fiscal,
  salle-des-fetes, photographe, traiteur, patisserie, coiffure-beaute.
- Ajoutés ici : plombier (`craft=plumber`), electricien (`craft=electrician`), menuisier (`craft=carpenter`, `craft=joiner`),
  aluminium-vitrerie (`craft=window_construction`, `craft=glaziery`), peintre (`craft=painter`), climatisation (`craft=hvac`,
  `shop=air_conditioning`), serrurier (`craft=locksmith`, `shop=locksmith`), mecanicien (`shop=car_repair`), pneus (`shop=tyres`),
  reparation-telephone (`craft=electronics_repair`, `shop=mobile_phone`), informatique (`shop=computer`, `office=it`),
  architecte (`office=architect`), demenagement (`office=moving_company`).
- Images des métiers : `assets/metiers/<id>.svg` (48 × 48, fond pastel, aplats, accent doré) ; celles des 12 métiers repris viennent
  des annuaires d'origine.

- **Catégories** (`config.json` → `categories`, 08/10/2026 ; 12 catégories et filtre à deux niveaux depuis le 10/12/2026, voir plus bas). Chaque métier est dans UNE seule catégorie (testé) :
  tout nouveau métier doit être ajouté à une catégorie (ou à une nouvelle catégorie, nom FR + AR).
- **Un nouveau métier par jour** (demande d'Ahmed, 08/10/2026) : routine cloud `professionnels-nouveau-metier` (2h30, heure de
  Tunis, avant le relevé OpenStreetMap de 3h40). Elle choisit un métier absent, vérifie dans OpenStreetMap qu'il existe en Tunisie
  avec assez de fiches joignables, l'ajoute (étiquettes OSM, noms FR + AR, mots de recherche, catégorie, image SVG), teste et
  publie. Écoles privées, formation, cours de langues et de soutien permis depuis le 10/12/2026 (« écoles oui » d'Ahmed), comme la santé depuis le 22/10/2026 ; les écoles PUBLIQUES restent exclues (pas un commerce).
  Depuis le 22/10/2026, elle cherche aussi l'ORGANISME de la profession (lien `"organisme": true` ou `"organisme_aucun"`, voir le
  CLAUDE.md du moteur).
  **15/12/2026 : un fichier COMMUN (`tools/classement.json`, `assets/`, `tools/*`) ne se change JAMAIS dans ce dépôt** : il vient du moteur
  (`annuaires/moteur/` du dépôt projets-ahmed) et le robot `annuaires.yml` refuse d'écraser un changement fait ici (robot rouge le 15/12,
  « ecole-musique »). Métier qui demande une entrée dans classement.json : l'écrire dans `annuaires/moteur/tools/classement.json` de
  projets-ahmed si la session y a accès ; sinon le noter dans le journal de nuit (« classement.json du moteur : ajouter … ») et prendre un autre métier.
  **09/12/2026 (ANN.CROISSANCE, plainte d'Ahmed : rien d'ajouté depuis le 29/10)** : la liste `donnees/candidats-metiers.json` n'a plus
  aucun candidat à 10 fiches joignables ou plus, sauf supermarché (34) et vêtements (16), refusés chaque nuit comme « pas des métiers
  qu'on appelle » alors que boulangerie, boucherie, pâtisserie, électronique sont déjà là. RÈGLE : un commerce de proximité qu'on
  appelle ou où l'on se rend (supermarché, vêtements, meubles, librairie, assurance…) EST accepté ; seuil abaissé à **5 fiches
  joignables** (au lieu de 10) quand plus aucun candidat n'atteint 10 ; seuls `pas_un_metier: true` (ambassades, administrations,
  sociétés, associations) restent refusés. Le relevé OpenStreetMap (`maj.yml`) tourne maintenant CHAQUE NUIT (plus seulement le 1er).

- **10/12/2026 (ANN.METIERS + ANN.FILTRE, « oui » d'Ahmed)** : Professionnels contient TOUT métier, artisan ou commerce qu'OpenStreetMap connaît
  en Tunisie avec au moins 5 fiches PUBLIABLES (nom + téléphone ou adresse). Liste des métiers ajoutés ce jour : voir `config.json` (et
  `liste de ce qu'on va developper.md`, ANN.METIERS). `tools/candidats_metiers.py` lit maintenant aussi `healthcare=*` et les `amenity=*`
  qui sont des commerces (restaurant, café, vétérinaire, banque, hammam…) et compte les `publiables` (ce que le site publie vraiment).
  **Arbre des catégories** (`config.json` → `categories`, filtre Catégorie -> « Métier ou commerce » du moteur) : Juridique, comptable et
  assurance ; Alimentation ; Restaurants, cafés et hôtels ; Magasins et boutiques ; Maison et travaux ; Voiture et transport ; Téléphone et
  informatique ; Santé ; Beauté et bien-être ; Fêtes et mariage ; Éducation et formation (crèches, écoles privées, supérieur privé, formation,
  langues, soutien ; 10/12/2026) ; Services du quotidien. **Tout nouveau métier va dans UNE de ces
  catégories** (test qui bloque) ; nouvelle catégorie seulement si aucune ne convient (nom FR + AR). « Hammas » (fruits secs) : reconnus
  aussi par leur NOM (`affiner` du métier fruits-secs) quand OpenStreetMap les range en épicerie / kiosque / confiserie / bazar.
  **Consigne de la routine `professionnels-nouveau-metier`** : candidat = `max(joignables, publiables) >= 5`, pas `pas_un_metier` ;
  photo par `tools/photo_metier.py`, image `assets/metiers/<id>.svg` À PARTIR D'UNE ICÔNE TABLER (MIT) sur fond pastel + trait doré
  (jamais dessinée à la main), organisme § 42, catégorie de l'arbre ci-dessus.

## D'où viennent les fiches
1. `donnees/osm.json` : robot OpenStreetMap (`tools/releve_osm.py`, moteur commun).
2. `donnees/importes.json` : **reprise de NOS 4 annuaires** par `tools/importer_annuaires.py` (propre à ce site) : télécharge
   `manuels.json`, `osm.json` et `retraits.json` des dépôts publics Ah6259/<annuaire>, garde les métiers de config.json, préfixe
   les identifiants (`ae-`, `an-`, `co-`, `ma-`), ignore les fiches retirées là-bas, les objets OSM déjà relevés ici et les pages déjà
   dans manuels.json. Si un dépôt ne répond pas, ses anciennes fiches sont gardées. Le script complète aussi les sites OSM saisis
   sans « https:// ».
3. `donnees/manuels.json` : fiches « web » relevées le 06/10/2026 sur la **page publique de l'établissement lui-même** (Facebook,
   site) : nom, gouvernorat, lien de la page, date. Jamais d'annuaire concurrent ni d'agrégateur, ni RNE, ni Google Maps.
   Liste de travail gardée hors dépôt : `annuaires/preuves/2026-10-06/professionnels-tunisie__releve_pages_publiques.tsv`.
4. `donnees/retraits.json` : fiches retirées à la demande (jamais republiées).

## Couverture
`node tools/couverture.mjs` : tableau métier × gouvernorat (objectif : au moins 3 fiches partout). Les gouvernorats de l'intérieur
et du Sud (Béja, Jendouba, Kasserine, Kébili, Siliana, Sidi Bouzid, Tozeur, Zaghouan…) manquent encore de fiches d'artisans.

## Robots (sans PC)
- `maj.yml` le 1er de chaque mois (02h40 UTC, décision d'Ahmed du 10/10/2026 ; aussi à chaque modification de `config.json` et à la main) : relevé OSM → reprise des 4 annuaires (étape présente aussi dans le maj.yml du moteur, sans
  effet sur les sites qui n'ont pas `tools/importer_annuaires.py`) → pages → tests → publication. `tests.yml` à chaque modification.
- **18/10/2026 (VS.8, règle commune du 15/10)** : `maj.yml` ENREGISTRE (commit + push avec 5 essais) `donnees/osm.json` (+ `importes.json`) juste après le relevé, AVANT les pages et les tests ; les pages ne sont publiées que si les tests passent. Tout dans le même robot (un seul robot en attente par groupe de concurrence). Le `maj.yml` n'est PAS copié par `synchroniser.py` : le même fichier est dans les 5 annuaires, à modifier partout pareil.
- Le moteur commun (`annuaires/moteur/`) est copié ici par `python annuaires/synchroniser.py` (CLAUDE.md et README.md jamais écrasés).
  Ne pas modifier les fichiers du moteur dans ce dossier.

## Tests
`node tools/construire.mjs` puis `node tools/test_site.mjs` → **TOUT PASSE** (jsdom : `npm install --no-save --no-package-lock jsdom`).

## Professionnels
`inscriptions_ouvertes: true` depuis le 06/10/2026 (accord de l'INPDP obtenu par Ahmed, `config.pro.inpdp_accord` ; paiement D17, IZI, Wafacash, preuve par WhatsApp). Formule Pro : 29 DT la 1re année puis 59 DT/an
(`config.json` → `pro`), 1er mois offert, sans renouvellement automatique.

- **Vidéos de présentation** (06/10/2026) : `assets/video/presentation.mp4` (visiteurs) et `presentation-pro.mp4` (professionnels), 1080 × 1920, + couvertures et aperçus 1200 × 630 (`apercu-video*.jpg`). Musique de fond : J. S. Bach, Aria des Variations Goldberg (enregistrement Musopen, CC0, Wikimedia Commons ; preuve dans le dossier privé `videos (outil)/preuves musique/`). Pages **`video/`** et **`video-pro/`** fabriquées par `tools/page_video.mjs` (appelé par construire.mjs, à partir de À propos : mêmes en-tête, pied, CSP) avec og:video / og:image. Le bouton « Partager » envoie un LIEN : la page vidéo (video-pro/ sur inscription/) + l'adresse du site dans le texte, jamais le fichier. Tests dans test_site.mjs.
  Pour refaire les vidéos : `python fabriquer.py <id-du-site>` dans le dossier PRIVÉ du PC `videos (outil)/`.

- **Adresse depuis le 11/10/2026 : https://pros.clicvia.com/** (config.json « url » ; le moteur écrit le fichier CNAME, préfixe GoatCounter /professionnels-tunisie). Ligne DNS `CNAME pros → ah6259.github.io` nuage gris. L'ancienne adresse ah6259.github.io/professionnels-tunisie/ redirige seule.

- **Visiteur simulé (18/10/2026, règle générale d'Ahmed : signaler les problèmes AVANT le visiteur réel)** : `python3 tools/visiteur_simule.py`
  (outil COMMUN à tous les sites, copie identique, ne pas le modifier ici) — liens/images internes morts, puis Chrome à 390 px : page plus
  large que l'écran, image cassée, « NaN / undefined », page vide. Scénarios `tools/scenarios-visiteur.json` FABRIQUÉS par construire.mjs
  à partir des vraies fiches : recherche par nom, par gouvernorat, par métier (un filtre de plus ne donne jamais plus de résultats), page
  d'un gouvernorat, fiche avec son bouton « Appeler », accueil en arabe. Lancé par `tests.yml` et `maj.yml` (étape « Visiteur simule »).
  1re anomalie trouvée : en-tête trop large sur téléphone (Mariage 395 px, Professionnels 417 px) → corrigé dans style.css du moteur.

- **Lieux officiels (18/10/2026, règle commune § 11.11)** : test_site.mjs vérifie dans les deux sens que la liste « Gouvernorat » (accueil, formulaires, pages, carte) = les 24 gouvernorats de La Poste, rien d'autre (les annuaires ne filtrent pas par délégation ; « ville » = texte libre) ; la carte de l'accueil entoure le gouvernorat choisi dans le filtre (annuaire.js).
- 18/10/2026 : recherche « au son » (Jerba = Djerba, Houmt = Houmet, Qairouan = Kairouan, lettres doublées…), même calcul pour ce qu'on tape et pour la liste ; test de paires d'écritures.

- **19/10/2026 — Visiteur simulé : contrôle des ESPACES (§ 29)** : cases gouvernorat / métier, le nombre était COLLÉ au nom (« Traducteurs66 ») ou SORTAIT de la case (« Photographes 46 ») → corrigé dans style.css du moteur (le nombre passe sous un nom trop long) ; 0 anomalie.

- **RÈGLE D'AHMED (25/10/2026, règle commune § 44) : la page « Comment fonctionne le site ? » (`a-propos/`, FR + AR) est mise à jour à CHAQUE
  modification visible, dans le même envoi.** Elle est fabriquée par le moteur commun (bloc « Comment fonctionne le site ? » de
  `tools/construire.mjs`, à modifier dans `annuaires/moteur/` du dépôt projets-ahmed) ; lien sur l'accueil (`.lien-comment`) et dans le pied
  de page de toutes les pages (`assets/page.js`). Test « FONCTIONS » dans `tools/test_site.mjs` : une fonction présente dans les pages mais
  absente de la page = test rouge = publication bloquée ; nouvelle fonction = une ligne dans `FONCTIONS` + son explication.

- **27/10/2026 — agences immobilières des réseaux (« oui » d'Ahmed)** : `tools/importer_annuaires.py` reprend aussi les agences Tecnocasa
  (78) et Century 21 (12) de https://immobilier.clicvia.com/donnees/agences.json : identifiant `im-<id_reseau>` (tecnocasa-tugm1,
  century21-century-21-alliance…) car plusieurs agences partagent le site du réseau ; doublon jugé par le NUMÉRO seulement ; gouvernorat
  « manouba » du site immobilier = « la-manouba » ici (sinon fiche sans page = test rouge) ; « Infinity / NaN / undefined » dans un nom
  écrit en capitales (le visiteur simulé les prend pour un bug : publication bloquée par « Century 21 Infinity »). Page des agences :
  135 fiches. Liste « Sites d'annonces immobilières » : + Mubawab, Menzili, Dari (Plany) ; Tunisiapromo et Location Vacance non mis
  (leurs sites refusent les robots : le contrôle des liens les croirait morts). Lancer la mise à jour à la main : Actions -> maj -> Run.

- **03/12/2026 — position sur la carte** (moteur commun) : bouton « Placer ma boutique sur la carte » sous l'adresse des formulaires professionnels ; Leaflet local chargé au clic, tuiles OpenStreetMap ; lat / lng envoyés seulement si le pro les choisit. Détail : CLAUDE.md du moteur (annuaires/moteur/ de projets-ahmed).

- **16/12/2026 — carte des établissements** (moteur commun, ANN.CARTE) : page `carte/` + `ar/carte/` avec chaque fiche qui a une vraie position (OpenStreetMap ou position choisie par l'établissement) ; Leaflet local et positions chargés au 1er geste ; fiches sans position jamais placées (comptées sur la page). Détail : CLAUDE.md du moteur.

## 18/12/2026 — GOOGLE.SORTI (défaut « google-sorti-pros ») : cause trouvée et réparée dans le moteur commun
- Cause : depuis le 12/12 le plan du site avait 50 473 adresses (48 278 fiches, surtout registre INNORPI/RNE 2016 sans téléphone) :
  au-dessus de la limite de 50 000 de Google = plan ENTIER refusé ; des dizaines de milliers de pages presque vides (« téléphone non
  renseigné ») sur un domaine que Google juge neuf ; lastmod = date du jour partout. Accueil « Explorée, non indexée » depuis le 23/10.
- Réparé dans le moteur commun (`tools/construire.mjs`, les 6 annuaires, § 72 point 4) : plan du site RÉDUIT (accueil, chiffres, carte,
  gouvernorats, métiers ≥ 3 fiches, + pages arabes ; fiches et métier × gouvernorat en ligne mais hors du plan), fiche maigre (sans
  téléphone, WhatsApp, Pro ni vérification) en « noindex, follow », lastmod honnête (`donnees/lastmod.json`). Tests qui bloquent dans
  `tools/test_site.mjs`, vérifiés par sabotage. Geste d'Ahmed : B.GSC.SORTIS (renvoyer le plan du site + demander l'indexation).

## 20/12/2026 — métier « Infirmier » (demande d'Ahmed)
- `infirmier` (catégorie Santé, OSM `healthcare=nurse`, `healthcare=infirmier`) : pas d'Ordre des infirmiers en Tunisie, pas de liste publique.
- 8 fiches `medtn-infirmier-*` (donnees/manuels, source « web », lien de la page d'origine) reprises d'un annuaire médical AVEC L'ACCORD
  de son éditeur selon Ahmed (exception à la règle « jamais d'annuaire concurrent » ; preuve écrite demandée : SANG.ACCORD dans projets-ahmed).
- Prépare le futur site « prise de sang à domicile » (étude dans projets-ahmed) : les infirmiers s'inscrivent gratuitement ici.
