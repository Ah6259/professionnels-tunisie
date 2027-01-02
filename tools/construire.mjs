// Moteur d'annuaire commun : fabrique toutes les pages du site à partir de config.json et des fiches.
//   node tools/construire.mjs        (depuis le dossier du site)
// Fiches : donnees/osm.json (robot OpenStreetMap) + manuels.json (pages publiques) + inscrits.json (inscriptions vérifiées)
//          + importes.json (fiches reprises de nos autres annuaires, pour l'annuaire qui les regroupe)
//          moins donnees/retraits.json (fiches retirées à la demande : jamais republiées).
// Ne pas modifier les pages à la main : modifier ce fichier (dans annuaires/moteur/) puis `python synchroniser.py`.
import { adresseExacte } from "./adresse.mjs";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createHash } from "crypto";
import { TN_CONTOUR, TN_DJERBA, TN_POS } from "./carte_tunisie.mjs";
import { pagesVideo } from "./page_video.mjs";
import { L2, resoudre, versions, lienLangue, liensMemeLangue } from "./langues.mjs";
import { miseAJour, enTexte, destination, JOURS_MEMOIRE } from "./adresses.mjs";   // adresses retirées (01/01/2027)
import { lireManuels } from "./manuels.mjs";   // fiches manuelles en morceaux (§ 84, 11/12/2026)

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f, defaut) => existsSync(join(root, f)) ? JSON.parse(readFileSync(join(root, f), "utf8")) : defaut;
const C = lire("config.json");
/* annuaires spécialisés LIÉS (ANN.LIEN-SPECIALISES, décision d'Ahmed du 11/12/2026) : config.annuaires_lies =
   [{url, depot, metiers: [ids], fr, ar, cat?}]. Ces métiers ne sont plus copiés ici (ni pages, ni fiches, ni puces) : un encadré bien
   visible mène à l'annuaire spécialisé avec son nombre de fiches (donnees/annuaires-lies.json, écrit par tools/importer_annuaires.py),
   et la recherche (« avocat », « comptable ») propose ce lien. Avant : « Avocats (29) » ici contre ~11 800 sur avocats.clicvia.com. */
const NB_LIES = lire("donnees/annuaires-lies.json", {});
export const LIES = (C.annuaires_lies || []).map(l => {
  const ms = C.metiers.filter(m => l.metiers.includes(m.id));
  return { ...l, hote: new URL(l.url).hostname, n: (NB_LIES[l.url] || {}).total || 0,
    mots: [l.fr, l.ar, ...ms.flatMap(m => [m.fr, m.fr_pl, m.ar, m.ar_pl, m.mots || ""])].join(" ") };
});
const SET_LIES = new Set(LIES.flatMap(l => l.metiers));
C.metiers = C.metiers.filter(m => !SET_LIES.has(m.id));
for (const k of C.categories || []) k.metiers = k.metiers.filter(id => !SET_LIES.has(id));
const URL_SITE = C.url;
const BASE = new URL(URL_SITE).pathname;                     // ex. /auto-ecoles-tunisie/

export const GOUVERNORATS = [
  ["ariana", "Ariana", "أريانة"], ["beja", "Béja", "باجة"], ["ben-arous", "Ben Arous", "بن عروس"], ["bizerte", "Bizerte", "بنزرت"],
  ["gabes", "Gabès", "قابس"], ["gafsa", "Gafsa", "قفصة"], ["jendouba", "Jendouba", "جندوبة"], ["kairouan", "Kairouan", "القيروان"],
  ["kasserine", "Kasserine", "القصرين"], ["kebili", "Kébili", "قبلي"], ["le-kef", "Le Kef", "الكاف"], ["mahdia", "Mahdia", "المهدية"],
  ["la-manouba", "La Manouba", "منوبة"], ["medenine", "Médenine", "مدنين"], ["monastir", "Monastir", "المنستير"], ["nabeul", "Nabeul", "نابل"],
  ["sfax", "Sfax", "صفاقس"], ["sidi-bouzid", "Sidi Bouzid", "سيدي بوزيد"], ["siliana", "Siliana", "سليانة"], ["sousse", "Sousse", "سوسة"],
  ["tataouine", "Tataouine", "تطاوين"], ["tozeur", "Tozeur", "توزر"], ["tunis", "Tunis", "تونس"], ["zaghouan", "Zaghouan", "زغوان"],
];
const G = Object.fromEntries(GOUVERNORATS.map(g => [g[0], g]));
const M = Object.fromEntries(C.metiers.map(m => [m.id, m]));

/* ---------------- fiches ---------------- */
const retraits = new Set(lire("donnees/retraits.json", { ids: [] }).ids || []);
const toutes = [...(lire("donnees/osm.json", { fiches: [] }).fiches || []), ...(lireManuels(root).fiches || []), ...(lire("donnees/inscrits.json", { fiches: [] }).fiches || []), ...(lire("donnees/importes.json", { fiches: [] }).fiches || [])]
  .filter(f => f && f.id && f.nom && G[f.gouvernorat] && M[f.metier] && !retraits.has(f.id));
// 12/12/2026 (Ahmed, capture de l'accueil de Pros : « !(STFOTANA DI TRIVI », « ''STE BOULANGERIE ») : signes recopiés des registres
// au début ou à la fin d'un nom (! ' " ( @ * - . , ; :) retirés à l'affichage ; l'identifiant de la fiche ne change pas. Test qui bloque.
export const nomPropre = t => String(t || "").replace(/^[^\p{L}\p{N}]+/u, "").replace(/[\s!'"«»(@*\-,;:_&\/\\]+$/u, "").trim();
// nom SANS lettre ni chiffre (« #### » du registre) = pas de vrai nom : fiche écartée (13/12/2026, 2 sociétés d'Entreprises)
for (const f of toutes) { f.nom = nomPropre(f.nom); if (f.nom_ar) f.nom_ar = nomPropre(f.nom_ar) || undefined; }
// doublons : même identifiant, ou même nom (sans accents ni casse) à moins de 300 m (point et bâtiment du même lieu dans OSM)
const vus = new Set(), gardees = [], fusions = {};   // fusions : id de la fiche fusionnée -> id de la fiche gardée (lu par test_site, 23/12/2026)
const nomN = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();
const distM = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 111000 * Math.cos(a.lat * Math.PI / 180));
// 11/12/2026 : fiches rangées par nom (avant : chaque fiche comparée à TOUTES les gardées = n² ; 107 000 sociétés d'Entreprises = des heures)
const parNom = new Map();
for (const f of toutes) {
  if (vus.has(f.id) || !f.nom) continue;
  const n0 = nomN(f.nom);
  const double = f.lat ? (parNom.get(n0) || []).find(g => g.lat && distM(g, f) < 300) : null;
  if (double) { fusions[f.id] = double.id; for (const k of ["tel", "site", "horaires", "adresse", "ville", "nom_ar"]) if (!double[k] && f[k]) double[k] = f[k];
    // § 82.9 : le jumeau garde l'adresse EXACTE si la sienne n'est qu'une ville (sinon aucun des deux n'aurait de page)
    const lieux = x => [x.ville, ...(G[x.gouvernorat] || []).slice(1)];
    if (f.adresse && !adresseExacte(double.adresse, lieux(double)) && adresseExacte(f.adresse, lieux(f))) double.adresse = f.adresse;
    continue; }
  vus.add(f.id); gardees.push(f);
  if (!parNom.has(n0)) parNom.set(n0, []);
  parNom.get(n0).push(f);
}
/* ---------------- formule Pro (règles d'Ahmed du 06/10/2026) ----------------
   donnees/pros.json : { "pros": [ { "fiche": "<id>", "formule": "pro" | "gratuite", "debut": "AAAA-MM-JJ",
     "fin_paiement": "AAAA-MM-JJ" (incluse, après réception du virement), "verifiee": "AAAA-MM-JJ",
     "description": {"fr","ar"}, "specialites": ["…"], "whatsapp": "2xxxxxxx", "horaires": "…" } ] }
   - « gratuite » = fiche vérifiée par l'établissement (badge), pour toujours.
   - « pro » = 1er mois GRATUIT à partir de « debut », puis payé par virement jusqu'à « fin_paiement ».
     Sans paiement, la fiche redevient gratuite TOUTE SEULE à la reconstruction de nuit (jamais supprimée). */
const PRO = { mois_gratuits: 1, prix_premiere_annee: 29, prix_an: 59, devise: "DT", virement: {}, ...(C.pro || {}) };
const OUVERT = process.env.PRO_OUVERT === "1" || C.inscriptions_ouvertes === true;   // PRO_OUVERT=1 : aperçu et tests seulement
const AUJ = process.env.AUJOURDHUI || new Date().toISOString().slice(0, 10);
const jourPlus = (d, mois = 0, jours = 0) => { const x = new Date(d + "T00:00:00Z"); x.setUTCMonth(x.getUTCMonth() + mois); x.setUTCDate(x.getUTCDate() + jours); return x.toISOString().slice(0, 10); };
export const ETAT_PROS = {};
for (const p of lire("donnees/pros.json", { pros: [] }).pros || []) {
  if (!p || !p.fiche) continue;
  if (p.formule === "pro" && p.debut) {
    const finEssai = jourPlus(p.debut, PRO.mois_gratuits);                     // exclue
    const actif = AUJ >= p.debut && (AUJ < finEssai || (p.fin_paiement && AUJ <= p.fin_paiement));
    const fin = p.fin_paiement && p.fin_paiement >= finEssai ? p.fin_paiement : jourPlus(finEssai, 0, -1);
    ETAT_PROS[p.fiche] = { ...p, actif, fin, essai: actif && AUJ < finEssai && !p.fin_paiement };
    if (actif && jourPlus(AUJ, 0, 10) >= fin) console.log(`ÉCHÉANCE PROCHE : formule Pro de « ${p.fiche} » jusqu'au ${fin} (prévenir le professionnel)`);
    if (!actif && AUJ > fin) console.log(`(formule Pro de « ${p.fiche} » terminée le ${fin} : fiche redevenue gratuite)`);
  } else ETAT_PROS[p.fiche] = { ...p, actif: false };
}
for (const f of gardees) {
  const p = ETAT_PROS[f.id];
  if (!p) continue;
  f.verifiee = p.verifiee || p.debut || true;
  // 03/12/2026 : position choisie par l'établissement sur la carte du formulaire (bouton activer-pro, case « position ») :
  // elle prime sur celle d'OpenStreetMap -> épingle, coordonnées JSON-LD et bouton Itinéraire, Pro ou fiche gratuite vérifiée
  if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) { f.lat = p.lat; f.lon = p.lon; }
  if (p.actif) {
    f.pro = true;
    for (const k of ["description", "specialites", "whatsapp", "horaires"]) if (p[k]) f[k] = p[k];
  }
}
// site web d'une fiche (22/10/2026) : OpenStreetMap contient parfois « nn » ou « www.exemple.com » sans https:// ;
// on complète une adresse de site plausible, on retire le reste (sinon lien cassé vers une page du site)
for (const f of gardees) if (f.site) {
  const s = String(f.site).trim().split(/[;\s]/)[0];
  f.site = /^https?:\/\/[^\s/]+\.[^\s]+/i.test(s) ? s : /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(s) ? "https://" + s : null;
}
// règle d'Ahmed (06/10/2026) : aucune fiche vide. Une fiche sans téléphone, sans WhatsApp et sans adresse
// de l'établissement n'est pas publiée (elle reste dans les données et revient toute seule dès qu'un contact est connu).
// règle renforcée (06/10/2026) : une fiche publiée a un TÉLÉPHONE, un WhatsApp ou une ADRESSE ; nom + lien seuls = fiche vide
// § 82.9 (11/12/2026) : téléphone, WhatsApp OU adresse exacte (tools/adresse.mjs) ; la ville seule ne suffit pas
export const aUnContact = f => !!(f.tel || f.whatsapp || adresseExacte(f.adresse, [f.ville, ...(G[f.gouvernorat] || []).slice(1)]) || ETAT_PROS[f.id]);
const vides = gardees.filter(f => !aUnContact(f)).length;
if (vides) console.log(`(${vides} fiche(s) sans téléphone ni adresse exacte non publiées, § 82.9)`);
/* FICHES SANS PAGE INDIVIDUELLE (A.11 d'Ahmed, 11/12/2026, annuaire des entreprises) : config.fiches_sans_page = préfixes d'identifiants
   (ex. « off-innorpi- ») ; une telle fiche SANS téléphone ni WhatsApp (ni Pro, ni vérifiée) n'a pas de page fiche/<id>/ : sa carte, dans les
   listes, montre nom, activité, adresse, source et le bouton Itinéraire. Dès qu'un téléphone arrive (inscription du pro), elle a sa page.
   But : rester sous ~1 Go (GitHub Pages) avec des dizaines de milliers de sociétés. Test qui bloque « fiches sans page » de test_site.mjs. */
const PREF_SANS_PAGE = C.fiches_sans_page || [];
export const sansPage = f => PREF_SANS_PAGE.some(p => String(f.id).startsWith(p)) && !f.tel && !f.whatsapp && !f.pro && !f.verifiee && !ETAT_PROS[f.id];
/* FICHE MAIGRE (GOOGLE.SORTI, 18/12/2026 ; plan Google B.1 du 25/11 déjà appliqué à Conférences ; § 72 plan réduit) : pros.clicvia.com
   était sorti de Google (33 affichages -> 0) avec 48 278 fiches dans son plan du site, dont la plupart sans téléphone (registre 2016) :
   plan de 50 473 adresses = AU-DESSUS de la limite de 50 000 de Google (plan entier refusé) et des dizaines de milliers de pages presque
   vides qui font juger tout le site « peu utile ». Une fiche SANS téléphone ni WhatsApp, ni Pro, ni vérifiée reste EN LIGNE pour le visiteur
   (listes, carte, itinéraire) mais en « noindex, follow » et HORS du plan du site ; elle revient seule dès qu'un téléphone arrive. */
export const ficheMaigre = f => !f.tel && !f.whatsapp && !f.pro && !f.verifiee && !ETAT_PROS[f.id];
// Itinéraire = Google Maps (Ahmed, 09/12/2026 : openstreetmap.org/directions répondait « 429 Too Many Requests »).
// TOUTE fiche a son bouton : coordonnées si on les a, sinon recherche sur l'adresse (nom, adresse, ville, gouvernorat), même approximative.
// adresse dans un lien : lettres arabes laissées telles quelles (le navigateur les code ; 2 octets au lieu de 6), seuls les signes spéciaux codés
const enLien = t => String(t).replace(/[%&#"'<>?+=\s]/g, c => /\s/.test(c) ? "+" : encodeURIComponent(c));
const itineraire = f => f.lat ? `https://www.google.com/maps/dir/?api=1&destination=${f.lat}%2C${f.lon}`
  : `https://www.google.com/maps/search/?api=1&query=${enLien([f.nom, f.adresse, f.ville, (G[f.gouvernorat] || [])[1], "Tunisie"].filter(Boolean).join(", "))}`;
/* TEL.GOOGLE (Ahmed, 19/12/2026 : « fais le bouton Google Maps sur les 6 annuaires, ça ne coûte rien ; garde la clé pour un usage permis ») :
   fiche SANS téléphone ni WhatsApp = bouton « Téléphone sur Google Maps » qui OUVRE Google Maps sur une recherche nom + ville + gouvernorat ;
   le visiteur y lit le numéro. Simple lien : aucune clé, aucun coût. Les numéros de Google ne sont JAMAIS copiés dans nos fiches
   (conditions Google Maps Platform : interdit de remplir un annuaire avec les données Places). Clic compté : clic-telgoogle@<annuaire>/<fiche>. */
export const telGoogle = f => f.tel || f.whatsapp ? "" : `https://www.google.com/maps/search/?api=1&query=${enLien([f.nom, f.ville, (G[f.gouvernorat] || [])[1], "Tunisie"].filter(Boolean).join(", "))}`;
export const FICHES = gardees.filter(aUnContact)
  .sort((a, b) => (b.pro ? 1 : 0) - (a.pro ? 1 : 0) || a.nom.localeCompare(b.nom, "fr"));
/* ---------------- 3e niveau : SPÉCIALITÉS (10/12/2026, Ahmed : « des sous-sous-catégories comme pour les médecins », « pour tous les
   métiers tous les niveaux, surtout la médecine ») : catégorie -> métier -> spécialité. Classement COMMUN aux 5 annuaires :
   tools/classement.json (médecins = liste officielle des spécialités de la CNAM, données ouvertes ; le reste : étiquettes
   OpenStreetMap + mots du nom). Une fiche est rangée seule : spécialité de la source officielle (f.specialites), nom de la source,
   étiquettes OSM gardées par le relevé (f.etiq : healthcare:speciality, cuisine, brand), mots du nom. Une fiche peut avoir
   plusieurs spécialités (traducteur anglais + italien). Une spécialité sans fiche n'est JAMAIS affichée (aucun niveau vide) ;
   elle apparaît seule dès sa 1re fiche, et la recherche du filtre la reconnaît quand même (assets/classement.json). */
const CLASSEMENT = lire("tools/classement.json", { metiers: {} }).metiers || {};
export const SPECS = Object.fromEntries(C.metiers.map(m => [m.id, (CLASSEMENT[m.id] || []).map(([id, fr, ar, mots, g]) =>
  ({ id, cle: `${m.id}.${id}`, fr, ar, mots, re: new RegExp(mots, "i"), g: g ? { fr: g[0], ar: g[1] } : null }))]));
const SPEC = Object.fromEntries(Object.values(SPECS).flat().map(s => [s.cle, s]));
const texteSpec = f => [f.nom, f.nom_ar, ...(Array.isArray(f.specialites) ? f.specialites : []), (f.source_nom || {}).fr, f.etiq].filter(Boolean).join(" ");
for (const f of FICHES) { const t = texteSpec(f); f.spec = (SPECS[f.metier] || []).filter(s => s.re.test(t)).map(s => s.cle); }

/* ---------------- outils ---------------- */
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const bi = (fr, ar) => `<span data-l="fr">${fr}</span><span data-l="ar">${ar}</span>`;
const biO = o => bi(esc(o.fr), esc(o.ar));
// § 93 (titres courts, 17/12/2026) : grand titre de l'accueil en 2 lignes voulues (config.titre_court = { fr: [ligne 1, ligne 2], ar: [...] })
// et petite phrase courte (config.intro_courte) ; titre_accueil (<title>) et intro (description arabe) ne changent pas (référencement, § 72).
// trait d'union insécable (« auto‑école » jamais coupé en « auto- / école » au téléphone)
const ligneT = l => esc(l).replace(/(\p{L})-(\p{L})/gu, "$1\u2011$2");
const titreCourt = c => c.titre_court ? bi(c.titre_court.fr.map(ligneT).join("<br>"), c.titre_court.ar.map(ligneT).join("<br>")) : biO(c.titre_accueil);
// catégories de métiers (facultatives, config.categories : [{id, fr, ar, metiers: [ids]}]) : rangée de boutons sur l'accueil,
// comme les catégories de Documents (demande d'Ahmed, 08/10/2026). Chaque métier appartient à une seule catégorie (testé).
const CATS = C.categories || [];
const catDe = id => (CATS.find(k => k.metiers.includes(id)) || {}).id || "";
// icône de chaque catégorie (jeu libre Tabler Icons, MIT ; dessins dans annuaire.js) : config.categories[].icone, sinon selon l'identifiant
const ICONE_CAT = { juridique: "scale", alimentation: "basket", restauration: "tools-kitchen-2", boutiques: "shopping-bag", maison: "hammer", auto: "car",
  tech: "device-mobile", sante: "stethoscope", beaute: "scissors", fetes: "confetti", education: "school", services: "briefcase" };
const icoCat = k => k.icone || ICONE_CAT[k.id] || "category";
const dCat = id => CATS.length ? ` data-cat="${catDe(id)}"` : "";
const ISO = t => "⁦" + t + "⁩";
const NB = "\u00a0";                                          // espace insécable (nombre + unité, « ? »)
const telLisible = t => t ? t.replace(/(\d{2})(\d{3})(\d{3})/, "$1 $2 $3") : "";
const mobile = t => !!t && /^[2459]/.test(t);                   // portables tunisiens : 2x, 4x, 5x, 9x
const V = createHash("sha256").update(["assets/clicvia-ds/clicvia-ds.css", "assets/clicvia-ds/theme.js", "assets/style.css", "assets/page.js", "assets/annuaire.js", "assets/avis.js", "tools/classement.json"]
  .map(f => existsSync(join(root, f)) ? readFileSync(join(root, f), "utf8") : "").join("") + JSON.stringify(C)).digest("hex").slice(0, 10);
const CSP = `default-src 'self'; script-src 'self' https://gc.zgo.at; style-src 'self'; font-src 'self'; img-src 'self' data: ${C.goatcounter} https://tile.openstreetmap.org; connect-src 'self' ${C.goatcounter} https://formspree.io https://api-email.clicvia.com; media-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self' https://formspree.io; upgrade-insecure-requests`;
const ICO = {
  tel: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 19z"/><path d="M9 9.5c.5 2 2.5 4 4.5 4.5l1-1.5 2 1-.5 1.5c-3 0-7-4-7-7l1.5-.5 1 2z"/>',
  carte: '<path d="M12 21s-7-6.3-7-11.5a7 7 0 0 1 14 0C19 14.7 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  site: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  heure: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  loupe: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
  retirer: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  crayon: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  ok: '<path d="M5 12l5 5 9-10"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[n]}</svg>`;
const imgMetier = (m, racine, taille = 40, paresseux = false) => `<img class="ill-metier" src="${racine}assets/metiers/${m.id}.svg" alt="" width="${taille}" height="${taille}"${paresseux ? ' loading="lazy" decoding="async"' : ""}>`;
// photo du bandeau (Wikimedia, licence libre) et son crédit : obligatoires (checklist visuelle)
const P = C.photo;
// photo réelle par métier (config.metiers[].photo, Wikimedia, licence libre) : plus de sérieux ; crédits sur la page À propos
const photoDe = m => (m && m.photo) || P;
const fondPhoto = (ph, racine) => ph ? `<img class="hero-fond" src="${racine}${esc(ph.fichier)}" alt="" width="${ph.largeur || 900}" height="${ph.hauteur || 675}">` : "";
const creditPhoto = () => P ? `<p class="credit-bas">${bi("Photos", "صور")} : Wikimedia Commons, ${bi("licences libres", "رخص حرة")} — <a href="a-propos/">${bi("auteurs et licences", "المؤلفون والرخص")}</a></p>` : "";

// SEO (08/11/2026, plan d'Ahmed pour tous les sites) : Google coupe les titres vers 60-70 caractères et les descriptions vers 160 :
// le suffixe « | nom du site » saute si le titre dépasse, puis coupe à un séparateur ; description coupée en fin de phrase
// 11/12/2026 (§ 73.6, LANGUES.LIENS) : titre <= 60 caractères (70 en arabe) SANS « … », description <= 155
function titreSeo(t, maxi = 60) {
  if (t.length <= maxi) return t;
  const i = t.lastIndexOf(" | ");
  if (i > 0 && t.length - i <= 45 && t.slice(0, i).trim().length <= maxi) return t.slice(0, i).trim();
  let base = i > 0 && t.length - i <= 45 ? t.slice(0, i).trim() : t;
  if (base.length <= maxi) return base;
  for (const sep of [" : ", " — ", " (", " – ", ", "]) { const j = base.lastIndexOf(sep, maxi); if (j >= 25) return base.slice(0, j).replace(/[\s,;:—-]+$/, ""); }
  return base.slice(0, maxi + 1).replace(/\s+\S*$/, "").replace(/[\s,;:—(-]+$/, "");
}
function descSeo(d, maxi = 155) {
  if (d.length <= maxi) return d;
  const c = d.slice(0, maxi), i = Math.max(c.lastIndexOf(". "), c.lastIndexOf("۔ "));
  return i >= 60 ? c.slice(0, i + 1) : c.slice(0, maxi - 1).replace(/\s+\S*$/, "").replace(/[\s,;:—(،-]+$/, "") + "…";
}
// ar = { titre, desc } : page DOUBLE (une adresse par langue, tools/langues.mjs) ; textes cachés écrits avec L2(fr, ar)
function tete({ titre, desc, chemin, racine, jsonld = [], ar = null, noindex = false }) {
  titre = ar ? L2(titreSeo(titre), titreSeo(ar.titre, 70)) : titreSeo(titre);
  desc = ar ? L2(descSeo(desc), descSeo(ar.desc)) : descSeo(desc);
  return `<!doctype html>
<html translate="no" lang="fr" dir="ltr" data-racine="${racine}" data-base="${BASE}" class="ds">
<head>
<meta charset="utf-8">
<meta name="google" content="notranslate">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="robots" content="${noindex ? "noindex, follow, " : ""}noai, noimageai">
<title>${esc(titre)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${URL_SITE}${chemin}">
<!--LANGUES-HEAD-->
<meta property="og:type" content="website">
<meta property="og:site_name" content="${ar ? L2(esc(C.nom.fr), esc(C.nom.ar)) : esc(C.nom.fr)}">
<meta property="og:title" content="${esc(titre)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${URL_SITE}${chemin}">
<meta property="og:locale" content="fr_FR"><meta property="og:locale:alternate" content="ar_AR">
${C.og_image ? `<meta property="og:image" content="${URL_SITE}assets/${C.og_image}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">` : ""}
<link rel="icon" href="${racine}assets/logo.svg" type="image/svg+xml">
<link rel="manifest" href="${racine}manifest.webmanifest">
<link rel="apple-touch-icon" href="${racine}assets/icons/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${ar ? L2(esc(C.court.fr), esc(C.court.ar || C.court.fr)) : esc(C.court.fr)}">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="${C.couleur}" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0A111A" media="(prefers-color-scheme: dark)">
<!-- clicvia-ds (§ 91, 15/12/2026) : design system commun de tous les sites Clicvia, police hébergée dans le site (plus de Google Fonts) -->
<link rel="preload" href="${racine}assets/clicvia-ds/fonts/figtree-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${racine}assets/clicvia-ds/clicvia-ds.css?v=${V}">
<link rel="stylesheet" href="${racine}assets/style.css?v=${V}">
<link rel="stylesheet" href="${racine}assets/couleurs.css?v=${V}"><script defer src="${racine}assets/clicvia-ds/theme.js?v=${V}"></script>
<script defer src="${racine}assets/conf.js?v=${V}"></script>
<script defer src="${racine}assets/page.js?v=${V}"></script>
<script defer src="${racine}assets/annuaire.js?v=${V}"></script>
${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, "\\u003c")}</script>`).join("\n")}
<script data-goatcounter="${C.goatcounter}/count" defer src="https://gc.zgo.at/count.js"></script>
</head>
<body>
<header class="entete" id="entete"></header>
<!--LANGUES-LIEN-->`;
}
// 17/11/2026 (20 points d'Ahmed, règle commune § 58) : liens Confidentialité / Conditions d'utilisation (pages communes de clicvia.com) déjà
// dans le HTML (lus par Google et par le contrôle en ligne sans JavaScript) ; page.js remplace ensuite ce pied par le pied complet.
const pied = `<footer id="pied" class="ds-pied"><div class="ds-pied-in"><a class="ds-signature" href="https://clicvia.com/" rel="noopener">Clicvia</a><nav><a href="https://clicvia.com/confidentialite/">${bi("Confidentialité", "الخصوصية")}</a> <a href="https://clicvia.com/conditions/">${bi("Conditions d'utilisation", "شروط الاستعمال")}</a></nav></div></footer>\n</body>\n</html>\n`;
const parMetier = id => FICHES.filter(f => f.metier === id);
const AVEC_PAGES_METIER = C.metiers.length > 1;
const sameAs = f => [...new Set([f.site, f.source === "web" ? f.source_url : null].filter(u => u && /^https:\/\//.test(u)))];
const fil = (racine, ...etapes) => `<p class="fil"><a href="${racine || "./"}">${bi("Accueil", "الرئيسية")}</a>${etapes.map(e => " › " + e).join("")}</p>`;

// badges honnêtes : « Pro » = formule payante (affichée en premier), « Vérifiée » = l'établissement a confirmé sa fiche
const badges = f => f.pro || f.verifiee ? `<span class="badges">${f.pro ? `<span class="badge pro">Pro</span>` : ""}${f.verifiee ? `<span class="badge verifiee">${svg("ok")}${bi("Vérifiée", "موثّقة")}</span>` : ""}</span>` : "";
const notePro = liste => liste.some(f => f.pro) ? `<p class="note-pro">${bi("Les fiches « Pro » sont affichées en premier : leur abonnement finance l'annuaire gratuit. Les autres fiches sont triées par nom.", "تظهر بطاقات « Pro » أولًا: اشتراكها يموّل الدليل المجاني. البطاقات الأخرى مرتبة حسب الاسم.")}</p>` : "";
const prixTexte = () => PRO.prix_premiere_annee && PRO.prix_premiere_annee !== PRO.prix_an
  ? bi(`${PRO.prix_premiere_annee} ${PRO.devise} la 1re année, puis ${PRO.prix_an} ${PRO.devise}/an`, `${ISO(PRO.prix_premiere_annee)} د.ت السنة الأولى، ثم ${ISO(PRO.prix_an)} د.ت في السنة`)
  : bi(`${PRO.prix_an} ${PRO.devise}/an`, `${ISO(PRO.prix_an)} د.ت في السنة`);

function carte(f, racine) {
  const g = G[f.gouvernorat], m = M[f.metier];
  const sp = (f.spec || []).map(k => SPEC[k]);
  const cherche = [f.nom, f.nom_ar, f.ville, f.adresse, g[1], g[2], m.fr, m.ar, m.mots, ...sp.flatMap(s => [s.fr, s.ar])].filter(Boolean).join(" ");
  const sp0 = sansPage(f);
  if (sp0) return carteSansPage(f, racine, g, m, sp, cherche);
  return `<${sp0 ? `div class="fiche-carte sans-page" data-fiche="${f.id}"` : `a class="fiche-carte${f.pro ? " pro" : ""}" href="${racine}fiche/${f.id}/"`} data-cherche="${esc(cherche)}" data-g="${f.gouvernorat}" data-m="${f.metier}"${sp.length ? ` data-s="${esc(f.spec.join(" "))}"` : ""}>
  ${imgMetier(m, racine, 34, true)}
  <span class="fc-nom">${esc(f.nom)}${f.nom_ar ? ` <span class="fc-ar" lang="ar">${esc(f.nom_ar)}</span>` : ""}</span>
  ${badges(f)}
  <span class="fc-lieu">${svg("carte")}${[f.ville, null].filter(Boolean).map(esc).join("")}${f.ville ? " · " : ""}${bi(esc(g[1]), esc(g[2]))}</span>
  ${C.metiers.length > 1 || sp.length ? `<span class="fc-metier">${sp.length ? bi(`${esc(m.fr)} · ${esc(sp[0].fr)}`, `${esc(m.ar)} · ${esc(sp[0].ar)}`) : biO({ fr: m.fr, ar: m.ar })}</span>` : ""}
  ${f.tel ? `<span class="fc-tel">${svg("tel")}<bdi dir="ltr">${telLisible(f.tel)}</bdi></span>` : ""}
  ${f.adresse ? `<span class="fc-adresse">${esc(f.adresse)}</span>` : ""}
  ${f.site || f.facebook ? `<span class="fc-web">${[f.site ? esc(f.site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, "")) : "", f.facebook ? "Facebook" : ""].filter(Boolean).join(" · ")}</span>` : ""}
  ${sp0 ? `<span class="fc-source">${bi("Source", "المصدر")} : ${biO(f.source_court || f.source_nom || { fr: f.source, ar: f.source })}</span>
  <span class="fc-actions"><a class="fc-itin" href="${esc(itineraire(f))}" rel="noopener" data-clic="itineraire">${bi("Itinéraire", "الطريق")}</a> <a class="fc-ajout" href="${racine}inscription/?fiche=${f.id}&amp;nom=${esc(enLien(f.nom))}#pro" data-inscription="fiche">${bi("C'est votre société ? Ajoutez votre téléphone", "شركتك؟ أضف رقم هاتفك")}</a></span>` : ""}
</${sp0 ? "div" : "a"}>`;
}

// 12/12/2026 (§ 84, Entreprises : 107 000 cartes x 4 listes) : carte SANS PAGE en version COURTE, sur une ligne (~1,1 Ko au lieu de 2,4) :
// pas d'icône SVG en ligne, source en une phrase, lien Itinéraire sur nom + adresse + gouvernorat.
function carteSansPage(f, racine, g, m, sp, cherche) {
  const src = f.source_court || f.source_nom || { fr: f.source, ar: f.source };
  const q = [f.nom, f.adresse, g[1]].filter(Boolean).join(", ");
  return `<div class="fiche-carte sans-page" data-fiche="${f.id}" data-cherche="${esc(cherche)}" data-g="${f.gouvernorat}" data-m="${f.metier}"${sp.length ? ` data-s="${esc(f.spec.join(" "))}"` : ""}>`
    + imgMetier(m, racine, 34, true)
    + `<span class="fc-nom">${esc(f.nom)}${f.nom_ar ? ` <span class="fc-ar" lang="ar">${esc(f.nom_ar)}</span>` : ""}</span>`
    + `<span class="fc-lieu">${f.ville && f.ville !== g[1] ? esc(f.ville) + " · " : ""}${bi(esc(g[1]), esc(g[2]))}</span>`
    + (C.metiers.length > 1 || sp.length ? `<span class="fc-metier">${sp.length ? bi(`${esc(m.fr)} · ${esc(sp[0].fr)}`, `${esc(m.ar)} · ${esc(sp[0].ar)}`) : biO({ fr: m.fr, ar: m.ar })}</span>` : "")
    + (f.adresse ? `<span class="fc-adresse">${esc(f.adresse)}</span>` : "")
    + `<span class="fc-source">${bi(`Source : ${esc(src.fr)}`, `المصدر: ${esc(src.ar || src.fr)}`)}</span>`
    + `<span class="fc-actions"><a class="fc-itin" href="https://www.google.com/maps/search/?api=1&amp;query=${esc(enLien(q))}" rel="noopener" data-clic="itineraire">${bi("Itinéraire", "الطريق")}</a> `
    + `<a class="fc-ajout" href="${racine}inscription/?fiche=${f.id}&amp;nom=${esc(enLien(f.nom))}#pro" data-inscription="fiche">${bi("C'est votre société ? Ajoutez votre téléphone", "شركتك؟ أضف رقم هاتفك")}</a></span></div>`;
}

// 08/12/2026 (Ahmed : « au lieu de ces boutons, un filtre pour trouver facilement un professionnel dans un gouvernorat, et la recherche
// en haut ») : UNE barre de filtres en haut de la liste, champs titrés comme l'Immobilier (règle « reprendre ce qui a réussi ») :
// [Rechercher] [Gouvernorat] [Catégorie] (annuaire à catégories) ou [Métier] (plusieurs métiers). Plus de rangées de boutons
// (catégories de l'accueil, métiers des pages de gouvernorat). Les pages « métier dans un gouvernorat » restent liées depuis la page
// du métier et le plan du site. Sous la barre : nombre de résultats + « Afficher 10 / 20 / 50 » (Ahmed, 08/12) ; numéros de page sous la liste.
function filtres(racine, gouvernoratFixe, liste = FICHES) {
  const nb = Object.fromEntries(C.metiers.map(m => [m.id, liste.filter(f => f.metier === m.id).length]));
  const presents = C.metiers.filter(m => nb[m.id] > 0);
  const cats = CATS.map(k => ({ ...k, n: liste.filter(f => k.metiers.includes(f.metier)).length })).filter(k => k.n > 0);
  const champ = (fr, ar, contenu, cls = "") => `<label class="champ${cls}"><span class="champ-titre">${bi(fr, ar)}</span>${contenu}</label>`;
  const opt = (v, fr, ar, extra = "") => `<option value="${esc(v)}" data-ar="${esc(ar)}"${extra}>${esc(fr)}</option>`;
  // 10/12/2026 (ANN.FILTRE, Ahmed) : CATÉGORIE -> MÉTIER (sous-catégorie), comme les annuaires de référence (secteur ->
  // rubrique, ou catégorie -> sous-catégorie). La liste « Métier » est groupée par catégorie (optgroup) ; une catégorie
  // choisie ne garde que SES métiers (annuaire.js reconstruit la liste) ; un métier choisi seul choisit aussi sa catégorie.
  // noms sans nombre (data-nfr / data-nar) et nombre (data-n) : lus par le choix en puces d'annuaire.js
  const noms = (fr, ar, n) => ` data-nfr="${esc(fr)}" data-nar="${esc(ar)}" data-n="${n}"`;
  const optM = m => opt(m.id, `${m.fr_pl} (${nb[m.id]})`, `${m.ar_pl} (${nb[m.id]})`, (CATS.length ? ` data-cat="${esc(catDe(m.id))}"` : "") + noms(m.fr_pl, m.ar_pl, nb[m.id]));
  const selCat = cats.length > 1 ? `<select id="choix-cat" aria-label="${L2("Catégorie", "الصنف")}">${opt("", "Toutes", "الكل")}${cats.map(k => opt(k.id, `${k.fr} (${k.n})`, `${k.ar} (${k.n})`, ` data-metiers="${esc(k.metiers.join(" "))}" data-ico="${esc(icoCat(k))}"` + noms(k.fr, k.ar, k.n))).join("")}</select>` : "";
  const selM = presents.length > 1 ? `<select id="choix-m" aria-label="${L2("Métier", "المهنة")}">${opt("", "Tous", "الكل")}${cats.length > 1
    ? cats.map(k => { const ms = presents.filter(m => k.metiers.includes(m.id)); return ms.length ? `<optgroup label="${esc(k.fr)}" data-ar="${esc(k.ar)}" data-cat="${esc(k.id)}">${ms.map(optM).join("")}</optgroup>` : ""; }).join("")
    : presents.map(optM).join("")}</select>` : "";
  // 3e niveau (10/12/2026) : spécialités présentes dans CETTE liste (jamais une spécialité à 0 fiche)
  const specs = presents.flatMap(m => (SPECS[m.id] || []).map(s => ({ s, m, n: liste.filter(f => f.metier === m.id && f.spec.includes(s.cle)).length })).filter(x => x.n > 0));
  const selS = specs.length ? `<select id="choix-s" aria-label="${L2("Spécialité", "الاختصاص")}">${opt("", "Toutes", "الكل")}${specs.map(({ s, m, n }) => opt(s.cle, `${s.fr} (${n})`, `${s.ar} (${n})`,
    ` data-m="${m.id}"` + noms(s.fr, s.ar, n) + (s.g ? ` data-gfr="${esc(s.g.fr)}" data-gar="${esc(s.g.ar)}"` : ""))).join("")}</select>` : "";
  // 10/12/2026 (Ahmed : « les filtres doivent être bien présentés », capture de la liste grise du téléphone) : catégorie -> métier ->
  // spécialité en PUCES (icônes Tabler) dans un panneau qui s'ouvre sous la barre, avec recherche et nombres ; les listes natives restent
  // dans la page, cachées (valeur lue par le filtre, les liens ?cat= ?m= ?s= et le visiteur simulé), jamais montrées.
  const titreChoix = cats.length > 1 ? ["Catégorie et métier", "الصنف والمهنة"] : presents.length > 1 ? ["Métier", "المهنة"] : ["Spécialité", "الاختصاص"];
  const choix = selCat || selM || selS ? `<div class="champ champ-metier"><span class="champ-titre" id="cc-titre">${bi(...titreChoix)}</span>
    <button type="button" class="cc-bouton" id="cc-bouton" aria-expanded="false" aria-controls="cc-panneau" aria-labelledby="cc-titre cc-texte"><span id="cc-texte">${bi(selCat || selS && !selM ? "Toutes" : "Tous", "الكل")}</span></button></div>
  <div class="cc-panneau" id="cc-panneau" role="region" aria-labelledby="cc-titre" hidden></div>
  <div class="cc-natifs" hidden>${selCat}${selM}${selS}</div>` : "";
  return `<div class="filtres" id="filtres"${C.metiers.length > 1 || specs.length ? ` data-classement="${racine}assets/classement.json?v=${V}"` : ""}${donneesLies()}>
  ${champ("Rechercher", "ابحث", `<span class="recherche">${svg("loupe")}<input type="search" id="recherche" autocomplete="off" enterkeyhint="search" aria-label="${L2("Rechercher", "ابحث")}"></span>`, " champ-recherche")}
  ${gouvernoratFixe ? "" : champ("Gouvernorat", "الولاية", `<select id="choix-g">${opt("", "Tous", "الكل")}${GOUVERNORATS.map(g => opt(g[0], g[1], g[2])).join("")}</select>`)}
  ${choix}
</div>
<div class="compte-ligne"><p class="compte" id="compte" aria-live="polite"></p><label class="par-page">${bi("Afficher", "عرض")} <select id="par-page">${[10, 20, 50].map(n => `<option value="${n}"${n === 20 ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>`;
}
// encadré des annuaires spécialisés liés (ANN.LIEN-SPECIALISES, 11/12/2026) : bien visible sous les filtres de l'accueil, avec le nombre
// de fiches de l'annuaire spécialisé ; caché par annuaire.js quand le visiteur filtre une autre catégorie
const milliers = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NB);
const encadreLies = () => LIES.length ? `<section class="lies" id="lies" aria-labelledby="lies-titre"><h2 id="lies-titre">${bi("Sur nos annuaires spécialisés", "في أدلّتنا المختصة")}</h2>${LIES.map(l =>
  `<a class="lie" href="${esc(l.url)}" data-lie="${esc(l.hote)}"${l.cat ? ` data-cat="${esc(l.cat)}"` : ""}><svg class="lie-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6"/><path d="M11 13l9 -9"/><path d="M15 4h5v5"/></svg><span><strong>${biO(l)}</strong><small>${l.n
    ? bi(`${milliers(l.n)} fiches sur ${esc(l.hote)}`, `${ISO(milliers(l.n))} بطاقة على ${esc(l.hote)}`) : bi(`Sur ${esc(l.hote)}`, `على ${esc(l.hote)}`)}</small></span><span class="lv-fleche" aria-hidden="true">→</span></a>`).join("")}</section>` : "";
const donneesLies = () => LIES.length ? ` data-lies="${esc(JSON.stringify(LIES.map(l => ({ u: l.url, h: l.hote, fr: l.fr, ar: l.ar, n: l.n, cat: l.cat || "", mots: l.mots }))))}"` : "";
// numéros de page sous la liste (remplis par annuaire.js)
const navPages = `<nav class="pages" id="pages" aria-label="${L2("Pages", "الصفحات")}" hidden></nav>`;

// AN.4 (25/11/2026, Ahmed) : chaque lien vers l'inscription porte data-inscription="<endroit>" : annuaire.js compte le clic
// « clic/inscription-<endroit>@<annuaire> » dans GoatCounter (séparé des contacts clic-tel / whatsapp / itinéraire)
const blocPro = (racine, endroit) => `<section class="carte pro-appel">
  <h2>${bi("Vous êtes un professionnel ?", "هل أنت مهني؟")}</h2>
  <p>${bi("Soyez trouvé par les Tunisiens qui vous cherchent. Votre fiche existe peut-être déjà : ajoutez-la, vérifiez-la ou corrigez-la gratuitement.", "اجعل التونسيين الذين يبحثون عنك يجدونك. ربما بطاقتك موجودة: أضفها أو وثّقها أو صحّحها مجانًا.")}</p>
  <div class="actions">
    <a class="btn btn-pro" href="${racine}inscription/#offres" data-inscription="${endroit}-pro">${bi("Inscription Pro : 1er mois gratuit", "تسجيل Pro: الشهر الأول مجاني")}</a>
    <a class="btn clair" href="${racine}inscription/" data-inscription="${endroit}-gratuite">${svg("crayon")}${bi("Fiche gratuite", "بطاقة مجانية")}</a>
  </div>
</section>`;

// liens vers nos autres sites gratuits (dans les deux sens : demande d'Ahmed), bien visibles, clics comptés anonymement
// lien VEDETTE (demande d'Ahmed) : en haut, dans le bandeau, avec le logo du site lié, pour qu'on le voie tout de suite
// nom du clic « lien-site/<nom> » (§ 90) : chemin de l'adresse ; adresse d'accueil (chemin vide) -> « <annuaire>-<site> »
// (16/12/2026 : 16 des 32 clics « lien-site/ » arrivaient SANS nom : liens vers https://documents.clicvia.com/ etc.)
const nomLien = url => { const u = new URL(url), p = u.pathname.replace(/^\/|\/$/g, "");
  return p || `${C.id.replace(/-tunisie$/, "")}-${u.host.split(".")[0]}`; };
// idée du robot liens-sites (16/12/2026, « fais tes idées » d'Ahmed) : page Professionnels = une ligne discrète vers nos services utiles
// aux pros. Page bilingue (lang="fr") : adresse française dans href (lue sans script, § 73), adresse arabe dans data-href-ar (page.js
// l'échange quand le visiteur passe en arabe). Clics « lien-site/<annuaire>-<site>-<page> » (§ 90, annuaire.js).
const LIENS_PROS = [["documents", "https://documents.clicvia.com/fr/contrat-de-travail/", "https://documents.clicvia.com/contrat-de-travail/", "Contrat de travail", "عقد شغل"],
  ["documents", "https://documents.clicvia.com/fr/attestation-de-travail/", "https://documents.clicvia.com/attestation-de-travail/", "Attestation de travail", "شهادة عمل"],
  ["comptes", "https://comptes.clicvia.com/", "https://comptes.clicvia.com/ar/", "Recettes et dépenses (Mes comptes)", "المداخيل والمصاريف (حساباتي)"],
  ["outils", "https://outils.clicvia.com/retenue-source/", "https://outils.clicvia.com/ar/retenue-source/", "Retenue à la source", "الخصم من المورد"]];
const liensPros = () => `<p class="note liens-pros">${bi("Gratuit aussi pour votre activité :", "مجانًا أيضًا لنشاطك:")} ${LIENS_PROS.map(([s, fr, ar, tfr, tar]) => {
  const nom = `${C.id.replace(/-tunisie$/, "")}-${s}${new URL(fr).pathname.replace(/^\/(fr\/)?|\/$/g, "").replace(/^(.)/, "-$1")}`;
  return `<a href="${fr}" data-href-ar="${ar}" rel="noopener" data-lien="${nom}">${bi(tfr, tar)}</a>`; }).join(" · ")}</p>`;
const lienVedette = racine => { const v = (C.liens || []).filter(l => l.vedette); return v.length ? `<div class="liens-vedette">${v.map(l => `<a class="lien-vedette" href="${esc(l.url)}" data-lien="${esc(nomLien(l.url))}">${l.logo ? `<img src="${racine}${esc(l.logo)}" alt="" width="36" height="36">` : ""}<span><strong>${biO(l)}</strong>${l.desc_fr ? `<small>${biO({ fr: l.desc_fr, ar: l.desc_ar || l.desc_fr })}</small>` : ""}</span><span class="lv-fleche" aria-hidden="true">→</span></a>`).join("")}</div>` : ""; }; // 20/12/2026 (Ahmed) : côte à côte, plus compact
const liensAmis = () => C.liens && C.liens.length ? `<section class="carte liens-amis"><h2>${bi("Gratuit aussi sur nos sites", "مجانًا أيضًا على مواقعنا")}</h2>${C.liens.map(l => `<a href="${esc(l.url)}" data-lien="${esc(nomLien(l.url))}"><strong>${biO(l)} →</strong>${l.desc_fr ? `<small>${biO({ fr: l.desc_fr, ar: l.desc_ar || l.desc_fr })}</small>` : ""}</a>`).join("")}</section>` : "";

// § 86 MESSAGES.SITE (20/12/2026) : annuaires qui ont LEUR adresse (<site>@clicvia.com) : « Votre avis » part d'abord au service d'e-mails
// (api-email.clicvia.com/message, table MESSAGES du Worker email-clients), Formspree en secours ; les autres restent sur Formspree.
export const MESSAGES_ANNUAIRES = ["professionnels-tunisie", "entreprises-tunisie", "auto-ecoles-tunisie", "avocats-notaires-tunisie", "comptables-tunisie", "mariage-tunisie"];
const AVIS = `<section class="carte avis" id="avis">
  <h2>${bi("Votre avis", "رأيك يهمّنا")}</h2>
  <p>${bi("Une remarque, une erreur, une idée ? Écrivez-nous : chaque message est lu.", "ملاحظة، خطأ، فكرة؟ اكتب لنا: كل رسالة تُقرأ.")}</p>
  <form class="formulaire" data-envoi="avis" action="${C.formspree}" method="POST">
    <label for="avis-message">${bi("Votre message", "رسالتك")}</label>
    <textarea id="avis-message" name="message" required maxlength="1000" rows="4"></textarea>
    <label for="avis-email">${bi("Votre e-mail (obligatoire, pour vous répondre)", "بريدك الإلكتروني (إجباري، للرد عليك)")}</label>
    <input type="email" id="avis-email" name="email" maxlength="200" autocomplete="email" required>
    <input type="hidden" name="site" value="${esc(C.nom.fr)}"><input type="hidden" name="_subject" value="Avis — ${esc(C.nom.fr)}">
    <input type="text" name="_gotcha" class="piege" tabindex="-1" autocomplete="off" aria-hidden="true">
    <button type="submit" class="btn">${bi("Envoyer", "إرسال")}</button>
    <p class="statut" role="status" aria-live="polite"></p>
  </form>
</section>`;

/* Carte de la Tunisie : une bulle par gouvernorat (taille selon le nombre de fiches), cliquable ; « actif » = gouvernorat de la page.
   Règle d'Ahmed (05/10/2026) : chaque moteur de recherche par gouvernorat a cette carte. */
function carteTunisie(racine, comptes, actif = "", lien = slug => `${racine}gouvernorat/${slug}/`) {
  const bulles = GOUVERNORATS.map(([slug, fr, ar]) => {
    const [x, y] = TN_POS[slug], n = comptes[slug] || 0;
    const r = n ? Math.round(Math.min(18, 7.5 + 2.2 * Math.sqrt(n)) * 10) / 10 : 5;
    return `<a href="${lien(slug, n)}" class="tn-b${n ? "" : " vide"}${slug === actif ? " actif" : ""}" data-gouv="${slug}"><title>${L2(esc(fr), esc(ar))} : ${n}</title><circle cx="${x}" cy="${y}" r="${slug === actif ? Math.max(r, 11) : r}"/>${n ? `<text x="${x}" y="${y}">${n}</text>` : ""}</a>`;
  }).join("");
  return `<svg class="carte-tn" viewBox="0 0 232 462" role="img" aria-label="${L2("Carte de la Tunisie par gouvernorat", "خريطة تونس حسب الولاية")}"><path class="tn-terre" d="${TN_CONTOUR}"/><ellipse class="tn-terre" cx="${TN_DJERBA[0]}" cy="${TN_DJERBA[1]}" rx="9" ry="6.5"/>${bulles}</svg>`;
}

const blocLiens = (titre, liens) => (liens || []).length ? `<section class="carte voir-aussi"><h2>${bi(esc(titre.fr), esc(titre.ar || titre.fr))}</h2><ul>${liens.map(l => `<li><a href="${esc(l.url)}" rel="noopener" target="_blank">${bi(esc(l.fr), esc(l.ar || l.fr))}</a>${l.note ? ` — ${bi(esc(l.note.fr), esc(l.note.ar || l.note.fr))}` : ""}</li>`).join("")}</ul></section>` : "";
// grande carte d'un métier (accueil) : mène à la page du métier (21/10/2026)
const carteMetier = m => `<a class="metier${m.photo ? " avec-photo" : ""}" href="metier/${m.id}/" data-m="${m.id}"${dCat(m.id)}>${m.photo ? `<img class="photo-metier" src="${esc(m.photo.fichier)}" alt="${L2(esc((m.photo.alt || {}).fr || m.fr_pl), esc((m.photo.alt || {}).ar || m.ar_pl))}" width="300" height="225" loading="lazy">` : ""}${imgMetier(m, "", 44)}<span>${biO({ fr: m.fr_pl, ar: m.ar_pl })}</span><span class="n">${FICHES.filter(f => f.metier === m.id).length}</span></a>`;
// 10/12/2026 (ANN.FILTRE) : « Tous les métiers » rangés en ARBRE catégorie -> métiers, chaque catégorie repliée (titre + nombres, § 66) ;
// les photos d'une catégorie repliée ne sont pas chargées (loading=lazy) : accueil léger au téléphone (§ 60)
const arbreMetiers = () => `<div class="arbre-metiers">${CATS.map(k => {
  const ms = C.metiers.filter(m => k.metiers.includes(m.id) && FICHES.some(f => f.metier === m.id));
  const n = FICHES.filter(f => k.metiers.includes(f.metier)).length;
  return ms.length ? `<details class="groupe-cat" data-cat="${esc(k.id)}"><summary><span class="gc-nom">${biO(k)}</span><span class="gc-n">${bi(`${ms.length}${NB}métier${ms.length > 1 ? "s" : ""} · ${n}${NB}fiches`, `${ISO(ms.length)} مهنة · ${ISO(n)} بطاقة`)}</span></summary><div class="metiers">${ms.map(carteMetier).join("")}</div></details>` : "";
}).join("")}</div>`;
/* ---------------- pages ---------------- */
const pages = {};
const compteG = Object.fromEntries(GOUVERNORATS.map(g => [g[0], FICHES.filter(f => f.gouvernorat === g[0]).length]));
const metierPl = C.metiers.length === 1 ? C.metiers[0] : (C.ensemble || { fr_pl: "professionnels", ar_pl: "مهنيين" });   // 12/12/2026 : config.ensemble (Entreprises : « entreprises »)
// ANN.CARTE (16/12/2026, Ahmed : « une carte avec l'emplacement de chaque professionnel ») : seules les fiches avec une VRAIE position
// (OpenStreetMap, position choisie par l'établissement) en Tunisie vont sur la carte ; jamais de position devinée (ni centre de ville ni
// centre de gouvernorat). Les autres restent dans les listes ; la page carte/ dit combien ont une position.
export const posOk = f => Number.isFinite(f.lat) && Number.isFinite(f.lon) && f.lat > 30.1 && f.lat < 37.6 && f.lon > 7.4 && f.lon < 11.7;
export const AVEC_POS = FICHES.filter(posOk);
const posG = Object.fromEntries(GOUVERNORATS.map(g => [g[0], AVEC_POS.filter(f => f.gouvernorat === g[0]).length]));

// accueil
// 19/11/2026 (Ahmed, CV.3 « accueils lourds ») : l'accueil de Professionnels écrivait ses 1 565 fiches (1,8 Mo) : 9 s avant d'être
// utilisable sur un téléphone moyen -> seules les PREMIERES fiches dans la page, le reste chargé au 1er geste.
// 10/12/2026 (ANN.LISTE-LEGERE, avant les 9 290 avocats de l'ONAT) : le reste n'est plus UN gros fichier de cartes (3,5 Mo) mais un
// PETIT INDEX (gouvernorat, métier, nom + ville + adresse ; les mots du métier et du gouvernorat une seule fois) pour chercher et
// compter, et les cartes en PAQUETS de 50 chargés seulement pour la page affichée (10 / 20 / 50). Même chose sur toute page à longue
// liste (gouvernorat, métier, métier dans un gouvernorat). Fichiers : assets/liste/ (accueil) ou <page>/liste/ : index.json + c<k>.json.
const PREMIERES = 24, PAQUET = 50;
const fichiersListes = {};          // chemin depuis la racine -> contenu, écrits APRÈS l'effacement des anciennes pages
// 12/12/2026 (A.18 = a d'Ahmed : « la page d'accueil ne doit pas être chargée ») : accueil = AUCUNE carte dans la page (vide=true) ;
// toutes les fiches dans l'index, chargé seulement au 1er geste (recherche, gouvernorat, métier, « Voir toutes les fiches »).
function listeHtml(liste, racine, dossier, vide = false) {
  const n0 = vide ? 0 : PREMIERES, attr = vide ? ' data-accueil="1"' : "";
  if (liste.length <= PREMIERES) return `<div class="liste protege" id="liste"${attr}>${liste.map(f => carte(f, racine)).join("\n")}</div>`;
  const reste = liste.slice(n0), base = dossier ? dossier + "liste/" : "assets/liste/";
  const index = JSON.stringify({ total: liste.length, paquet: PAQUET,
    g: Object.fromEntries([...new Set(reste.map(f => f.gouvernorat))].map(x => [x, [G[x][1], G[x][2]].join(" ")])),
    m: Object.fromEntries([...new Set(reste.map(f => f.metier))].map(x => [x, [M[x].fr, M[x].ar, M[x].mots].filter(Boolean).join(" ")])),
    // 4e case (10/12/2026) : spécialités de la fiche (« medecin.cardiologie … »), seulement si elle en a ; leurs noms dans le texte cherché
    f: reste.map(f => { const sp = f.spec || [];
      const x = [f.gouvernorat, f.metier, [f.nom, f.nom_ar, f.ville, f.adresse, ...sp.flatMap(k => [SPEC[k].fr, SPEC[k].ar])].filter(Boolean).join(" ")];
      return sp.length ? x.concat(sp.join(" ")) : x; }) });
  fichiersListes[base + "index.json"] = index;
  for (let k = 0; k * PAQUET < reste.length; k++) fichiersListes[base + `c${k}.json`] = JSON.stringify(reste.slice(k * PAQUET, (k + 1) * PAQUET).map(f => carte(f, racine).replace(/ data-cherche="[^"]*"/, "")));   // texte cherché déjà dans index.json (11/12/2026 : ~20 % de moins)
  const h = createHash("sha256").update(index).digest("hex").slice(0, 10);
  return `<div class="liste protege" id="liste" data-reste="${racine}${base}index.json?v=${h}" data-total="${liste.length}"${attr}>${liste.slice(0, n0).map(f => carte(f, racine)).join("\n")}</div>`;
}
// A.18 (12/12/2026) : à la place de la liste, une invitation à chercher + « Voir toutes les fiches » ; les fiches Pro (jusqu'à 6)
// restent visibles (bloc #vedettes, hors de #liste). annuaire.js cache les deux dès qu'un filtre est choisi.
function accueilDepart() {
  const pros = FICHES.filter(f => f.pro).slice(0, 6);
  return `<div class="depart" id="depart"><p>${bi(`Cherchez un nom, ou choisissez un gouvernorat ou un métier pour voir les fiches.`, `ابحث عن اسم، أو اختر ولاية أو مهنة لعرض البطاقات.`)}</p>`
    + `<button type="button" class="btn" id="voir-tout">${bi(`Voir toutes les fiches (${FICHES.length})`, `عرض كل البطاقات (${ISO(FICHES.length)})`)}</button></div>`
    + (pros.length ? `<section class="vedettes" id="vedettes"><h2 class="titre-section">${bi("Fiches Pro", "بطاقات Pro")}</h2><div class="liste">${pros.map(f => carte(f, "").replace('class="fiche-carte', 'class="vedette fiche-carte')).join("\n")}</div></section>` : "");
}
{
  const ld = [{ "@context": "https://schema.org", "@type": "WebSite", name: C.nom.fr, url: URL_SITE, inLanguage: ["fr", "ar"] }];
  pages[""] = tete({ titre: `${C.titre_accueil.fr} | ${C.nom.fr}`, desc: C.description, chemin: "", racine: "", jsonld: ld,
    ar: { titre: `${C.titre_accueil.ar} | ${C.nom.ar}`, desc: (C.intro || {}).ar || C.titre_accueil.ar } }) + `
<section class="hero hero-accueil">${P ? `<img class="hero-fond" src="${esc(P.fichier)}" alt="" width="${P.largeur}" height="${P.hauteur}">` : ""}<div class="wrap">
  <div class="hero-texte">
  <h1>${titreCourt(C)}</h1>
  <p class="intro">${biO(C.intro_courte || C.intro)}</p>
  <div class="hero-ligne"><p class="chiffre">${bi(`${FICHES.length.toLocaleString("fr-FR").replace(/\s/g, NB)} ${esc(metierPl.fr_pl.toLowerCase())} dans ${Object.values(compteG).filter(Boolean).length} gouvernorats`, `${ISO(FICHES.length)} ${esc(metierPl.ar_pl)} في ${ISO(Object.values(compteG).filter(Boolean).length)} ولاية`)}</p>
  <p class="lien-comment"><a href="a-propos/">${bi("Comment fonctionne le site\u00a0?", "كيف يعمل الموقع؟")}</a> · <a href="chiffres/">${bi("Chiffres du marché", "أرقام السوق")}</a></p></div>
  <p class="appel-pro"><a class="btn btn-pro" href="inscription/#offres" data-inscription="accueil-haut">${bi("Professionnel ? Inscription Pro : 1er mois gratuit", "مهني؟ تسجيل Pro: الشهر الأول مجاني")}</a></p>
  ${lienVedette("")}
  </div>
  <figure class="hero-carte">${carteTunisie("", compteG)}<figcaption>${AVEC_POS.length ? `<a href="carte/" data-bouton="carte-accueil">${bi("Grande carte", "الخريطة الكبيرة")}</a> · ` : ""}${bi("Touchez un gouvernorat", "اضغط على ولاية")}</figcaption></figure>
</div></section>
<main class="wrap">
  ${filtres("", false, FICHES)}
  ${encadreLies()}
  ${accueilDepart()}
  ${notePro(FICHES)}
  ${listeHtml(FICHES, "", "", true)}
  ${navPages}
  ${creditPhoto()}
  <p class="vide" id="aucun" hidden>${bi("Aucun résultat. Essayez un autre mot ou un autre gouvernorat.", "لا توجد نتيجة. جرّب كلمة أو ولاية أخرى.")}</p>
  ${C.metiers.length > 1 ? `<h2 class="titre-section">${bi("Tous les métiers", "كل المهن")}</h2>${CATS.length > 1 ? arbreMetiers() : `<div class="metiers">${C.metiers.filter(m => FICHES.some(f => f.metier === m.id)).map(carteMetier).join("")}</div>`}` : ""}
  ${C.metiers.length === 1 ? blocLiens({ fr: "Voir aussi", ar: "انظر أيضًا" }, C.metiers[0].liens) : "" /* annuaire à un seul métier : pas de page métier, l'organisme est sur l'accueil (22/10/2026) */}
  ${"" /* liste « Par métier » retirée le 22/10/2026 (Ahmed) : en double des cartes de métier avec photo, qui mènent aux mêmes pages */}
  <h2 class="titre-section">${bi("Par gouvernorat", "حسب الولاية")}</h2>
  <section class="carte">
    <div class="gouvernorats">${GOUVERNORATS.map(g => `<a href="gouvernorat/${g[0]}/">${bi(esc(g[1]), esc(g[2]))}<span class="n">${compteG[g[0]]}</span></a>`).join("")}</div>
  </section>
  ${blocPro("", "accueil")}
  ${liensAmis()}
  ${AVIS}
</main>
` + pied;
}

// une page par gouvernorat
for (const [slug, fr, ar] of GOUVERNORATS) {
  const liste = FICHES.filter(f => f.gouvernorat === slug);
  const titre = `${metierPl.fr_pl} à ${fr} (${liste.length}) — adresse et téléphone, gratuit | ${C.nom.fr}`;
  pages[`gouvernorat/${slug}/`] = tete({ titre, desc: `${metierPl.fr_pl} dans le gouvernorat de ${fr} : adresse, téléphone, WhatsApp et itinéraire. Annuaire gratuit en français et en arabe.`, chemin: `gouvernorat/${slug}/`, racine: "../../",
    ar: { titre: `${metierPl.ar_pl} في ولاية ${ar} (${liste.length}): العنوان والهاتف | ${C.nom.ar}`, desc: `${metierPl.ar_pl} في ولاية ${ar}: العنوان والهاتف وواتساب والمسار. دليل مجاني بالعربية والفرنسية.` } }) + `
<section class="hero hero-accueil">${fondPhoto(P, "../../")}<div class="wrap">
  <div class="hero-texte">
  ${fil("../../", bi(esc(fr), esc(ar)))}
  <h1>${bi(`${esc(metierPl.fr_pl)} à ${esc(fr)}`, `${esc(metierPl.ar_pl)} في ولاية ${esc(ar)}`)}</h1>
  <p class="intro">${bi(`${liste.length} fiche(s), triées par nom. Annuaire gratuit.`, `${ISO(liste.length)} بطاقة، مرتبة حسب الاسم. دليل مجاني.`)}</p>
  ${lienVedette("../../")}
  </div>
  <figure class="hero-carte petite">${carteTunisie("../../", compteG, slug)}<figcaption>${bi("Autres gouvernorats : touchez la carte", "ولايات أخرى: اضغط على الخريطة")}</figcaption></figure>
  ${posG[slug] ? `<p class="lien-comment"><a href="../../carte/#${slug}" data-bouton="carte-gouvernorat">${bi(`Voir sur la carte (${posG[slug]})`, `عرض على الخريطة (${ISO(posG[slug])})`)}</a></p>` : ""}
</div></section>
<main class="wrap">
  ${liste.length ? filtres("../../", true, liste) + notePro(liste) + `${listeHtml(liste, "../../", `gouvernorat/${slug}/`)}${navPages}<p class="vide" id="aucun" hidden>${bi("Aucun résultat.", "لا توجد نتيجة.")}</p>`
    : `<section class="carte appel-vide"><h2>${bi(`Soyez parmi les premiers à ${esc(fr)}`, `كن من الأوائل في ${esc(ar)}`)}</h2><p>${bi(`Aucune fiche pour l'instant dans le gouvernorat de ${esc(fr)}. Vous êtes un professionnel ici, ou vous en connaissez un ? L'ajout est gratuit.`, `لا توجد بطاقة حاليًا في ولاية ${esc(ar)}. هل أنت مهني هنا أو تعرف مهنيًا؟ الإضافة مجانية.`)}</p><a class="btn" href="../../inscription/" data-inscription="gouvernorat-vide">${bi("Ajouter une fiche gratuitement", "أضف بطاقة مجانًا")}</a></section>`}
  ${AVEC_PAGES_METIER && liste.length ? (() => { const ms = C.metiers.filter(m => liste.some(f => f.metier === m.id)); return ms.length ? `<details class="carte compact par-metier">
    <summary><h2>${bi(`Par métier à ${esc(fr)}`, `حسب المهنة في ${esc(ar)}`)} <span class="n">${ms.length}</span></h2></summary>
    <div class="gouvernorats">${ms.map(m => `<a href="../../metier/${m.id}/${slug}/">${biO({ fr: m.fr_pl, ar: m.ar_pl })}<span class="n">${liste.filter(f => f.metier === m.id).length}</span></a>`).join("")}</div>
  </details>` : ""; })() : "" /* 08/12/2026 : les boutons de métier sont remplacés par la liste « Métier » ; les liens vers « métier dans ce gouvernorat » restent ici, repliés */}
  <section class="carte">
    <h2>${bi("Autres gouvernorats", "ولايات أخرى")}</h2>
    <div class="gouvernorats">${GOUVERNORATS.filter(g => g[0] !== slug).map(g => `<a href="../../gouvernorat/${g[0]}/">${bi(esc(g[1]), esc(g[2]))}<span class="n">${compteG[g[0]]}</span></a>`).join("")}</div>
  </section>
  ${blocPro("../../", "gouvernorat")}
  ${liensAmis()}
</main>
` + pied;
}

// pages « métier » (toute la Tunisie) et « métier dans un gouvernorat » (« Plombiers à Sfax ») : c'est ce que les gens tapent
// dans Google (visibilité, 08/10/2026). Seulement les combinaisons qui ont au moins une fiche (jamais de page vide).
// liens réglables d'un métier (config.json : metiers[].liens = « Voir aussi » en haut ; metiers[].listes = [{titre, liens}] en bas),
// 21/10/2026 (Ahmed : GPAI et les sites d'annonces immobilières sur la page des agences)

// bouton de RETOUR vers un de nos sites (23/10/2026, Ahmed : depuis la page des agences immobilières, revenir facilement à
// « Immobilier Tunisie by IA ») : config.json metiers[].retour = { url, fr, ar } ; en haut de la page du métier et de ses gouvernorats
const lienRetour = m => m.retour && /^https:\/\/[a-z0-9.-]+\.clicvia\.com\//.test(m.retour.url)
  ? `<a class="lien-retour" href="${esc(m.retour.url)}" data-lien="retour"><span aria-hidden="true">←</span> ${bi(esc(m.retour.fr), esc(m.retour.ar))}</a>` : "";

/* 11/12/2026 (§ 85, A.11 / A.12, Ahmed) : PAGES MÉTIER SOIGNÉES. Un métier du config avec « soigne »: { fr, ar } (les métiers les plus
   cherchés sur Google : électricien, dentiste, plombier ; grossistes, fournisseurs…) a sur sa page (France entière et chaque gouvernorat) :
   un court texte d'introduction, la carte de la Tunisie de CE métier (bulle = nombre de fiches, touchée = la page du métier dans le
   gouvernorat) et ses principales villes (repliées, titre + nombre, § 66 ; touchée = recherche de la ville dans la liste).
   12/12/2026 (§ 60 / § 66, coordinateur) : la carte prenait un écran entier AVANT la liste sur téléphone -> section placée APRÈS la
   liste, carte repliée (<details class="carte-metier">) ; test qui bloque. */
function metierSoigne(m, slug, liste, compteMG, racine) {
  const villes = {};
  for (const f of liste) { const v = String(f.ville || "").trim(); if (v && v.length < 40) villes[v] = (villes[v] || 0) + 1; }
  const top = Object.entries(villes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr")).slice(0, 15);
  return `<section class="carte metier-soigne">
    <h2>${bi(`Où trouver des ${esc(m.fr_pl.toLowerCase())} ${slug ? "à " + esc(G[slug][1]) : "en Tunisie"}`, `أين تجد ${esc(m.ar_pl)} ${slug ? "في ولاية " + esc(G[slug][2]) : "في تونس"}`)}</h2>
    <details class="carte-metier"><summary>${bi("Carte par gouvernorat", "الخريطة حسب الولاية")} <span class="n">${Object.values(compteMG).filter(Boolean).length}</span></summary>
    <figure class="hero-carte petite">${carteTunisie(racine, compteMG, slug || "", (g, n) => n ? `${racine}metier/${m.id}/${g}/` : `${racine}gouvernorat/${g}/`)}<figcaption>${bi("Touchez un gouvernorat", "اضغط على ولاية")}</figcaption></figure></details>
    ${top.length ? `<details class="villes-metier"><summary>${bi("Principales villes", "أهم المدن")} <span class="n">${top.length}</span></summary><ul class="gouvernorats">${top.map(([v, n]) => `<li><a href="?q=${encodeURIComponent(v)}#liste" data-ville="${esc(v)}">${esc(v)}<span class="n">${n}</span></a></li>`).join("")}</ul></details>` : ""}
  </section>`;
}
// A.19 idée 5 (12-13/12/2026, Ahmed : relier les commerçants de Pros et les grossistes d'Entreprises) : config.fournisseurs =
// { url, noms: { cible: [fr, ar] }, metiers: { métier: [cible…] } } ; cible = métier (« grossiste-alimentaire ») ou métier.spécialité
// (« industrie.emballage ») de l'annuaire Entreprises. Bloc « Vous êtes boulanger ? Vos fournisseurs » sur la page du métier et sur
// chaque fiche de ce métier ; liens comptés « lien-site/fournisseurs-<cible> » (cercle économique § 67). Gratuit, rien de personnel.
const FOURN = C.fournisseurs || null;
function blocFournisseurs(m, endroit) {
  const cibles = FOURN && (FOURN.metiers || {})[m.id];
  if (!cibles || !cibles.length) return "";
  const lien = t => t.includes(".") ? `${FOURN.url}?s=${encodeURIComponent(t)}` : `${FOURN.url}metier/${t}/`;
  return `<section class="carte fournisseurs" data-endroit="${endroit}"><h2>${bi(`Vous êtes dans ce métier ? Trouvez vos fournisseurs`, `تعمل في هذه المهنة؟ اعثر على مزوّديك`)}</h2>
  <p class="doux">${bi(`Grossistes, fabricants et importateurs de toute la Tunisie, sur notre annuaire des entreprises (gratuit).`, `تجّار الجملة والمصنّعون والمورّدون في كامل تونس، في دليل الشركات (مجاني).`)}</p>
  <div class="gouvernorats">${cibles.filter(t => (FOURN.noms || {})[t]).map(t => `<a href="${esc(lien(t))}" rel="noopener" data-lien="fournisseurs-${esc(t)}">${bi(esc(FOURN.noms[t][0]), esc(FOURN.noms[t][1]))}</a>`).join("")}</div></section>`;
}
function pageMetier({ m, slug, liste, compteMG }) {
  const g = slug ? G[slug] : null, racine = slug ? "../../../" : "../../", chemin = `metier/${m.id}/${slug ? slug + "/" : ""}`;
  const lieuFr = g ? `à ${g[1]}` : "en Tunisie", lieuAr = g ? `في ولاية ${g[2]}` : "في تونس";
  const titre = `${m.fr_pl} ${lieuFr} (${liste.length}) — téléphone et adresse, gratuit | ${C.nom.fr}`;
  const autres = GOUVERNORATS.filter(x => compteMG[x[0]] && x[0] !== slug);
  return tete({ titre, desc: `${m.fr_pl} ${lieuFr} : ${liste.length} fiche(s) avec téléphone, adresse, WhatsApp et itinéraire. Annuaire gratuit en français et en arabe.`, chemin, racine,
    ar: { titre: `${m.ar_pl} ${lieuAr} (${liste.length}): الهاتف والعنوان | ${C.nom.ar}`, desc: `${m.ar_pl} ${lieuAr}: ${liste.length} بطاقة بالهاتف والعنوان وواتساب والمسار. دليل مجاني بالعربية والفرنسية.` } }) + `
<section class="hero hero-photo">${fondPhoto(photoDe(m), racine)}<div class="wrap">
  ${fil(racine, g ? `<a href="${racine}metier/${m.id}/">${biO({ fr: m.fr_pl, ar: m.ar_pl })}</a>` : biO({ fr: m.fr_pl, ar: m.ar_pl }), ...(g ? [bi(esc(g[1]), esc(g[2]))] : []))}
  <h1 class="titre-fiche">${imgMetier(m, racine, 48)}<span>${bi(`${esc(m.fr_pl)} ${esc(lieuFr)}`, `${esc(m.ar_pl)} ${esc(lieuAr)}`)}</span></h1>
  <p class="intro">${bi(`${liste.length} fiche(s), triées par nom. Annuaire gratuit.`, `${ISO(liste.length)} بطاقة، مرتبة حسب الاسم. دليل مجاني.`)}</p>
  ${m.soigne ? `<p class="intro intro-metier">${bi(esc(m.soigne.fr), esc(m.soigne.ar))}</p>` : ""}
</div></section>
<main class="wrap">
  ${lienRetour(m)}
  ${blocLiens({ fr: "Voir aussi", ar: "انظر أيضًا" }, m.liens)}
  ${filtres(racine, !!slug, liste)}${notePro(liste)}${listeHtml(liste, racine, chemin)}${navPages}<p class="vide" id="aucun" hidden>${bi("Aucun résultat.", "لا توجد نتيجة.")}</p>
  ${m.soigne ? metierSoigne(m, slug, liste, compteMG, racine) : "" /* 12/12/2026 (§ 60 / § 66) : APRÈS la liste, carte repliée : liste visible dès le 1er écran */}
  ${autres.length ? `<section class="carte">
    <h2>${bi(`${esc(m.fr_pl)} dans les autres gouvernorats`, `${esc(m.ar_pl)} في الولايات الأخرى`)}</h2>
    <div class="gouvernorats">${autres.map(x => `<a href="${racine}metier/${m.id}/${x[0]}/">${bi(esc(x[1]), esc(x[2]))}<span class="n">${compteMG[x[0]]}</span></a>`).join("")}</div>
  </section>` : ""}
  ${(m.listes || []).map(x => blocLiens(x.titre, x.liens)).join("")}
  ${blocFournisseurs(m, "metier")}
  ${blocPro(racine, "metier")}
  ${liensAmis()}
</main>
` + pied;
}
if (AVEC_PAGES_METIER) for (const m of C.metiers) {
  const toutes = parMetier(m.id);
  if (!toutes.length) continue;
  const compteMG = Object.fromEntries(GOUVERNORATS.map(x => [x[0], toutes.filter(f => f.gouvernorat === x[0]).length]));
  pages[`metier/${m.id}/`] = pageMetier({ m, slug: null, liste: toutes, compteMG });
  for (const [slug] of GOUVERNORATS) if (compteMG[slug]) pages[`metier/${m.id}/${slug}/`] = pageMetier({ m, slug, liste: toutes.filter(f => f.gouvernorat === slug), compteMG });
}

// A.19 idée 4 (13/12/2026, Ahmed) : CHIFFRES DU MARCHÉ, gratuits, sans aucun contact : nombre de fiches par métier et par gouvernorat
// (chaque nombre mène à la page « métier dans ce gouvernorat »). Page double (une adresse par langue, § 73) ; parties repliées (§ 66).
{
  const fmt = n => n.toLocaleString("fr-FR").replace(/\u202f/g, "\u00a0");
  const blocM = m => { const l = parMetier(m.id); if (!l.length) return "";
    const cg = GOUVERNORATS.map(g => [g, l.filter(f => f.gouvernorat === g[0]).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    return `<details class="chiffre-metier"><summary>${bi(esc(m.fr_pl || m.fr), esc(m.ar_pl || m.ar))} <span class="n">${fmt(l.length)}</span></summary>
    <div class="gouvernorats">${cg.map(([g, n]) => `<a href="../${AVEC_PAGES_METIER ? `metier/${m.id}/${g[0]}/` : `gouvernorat/${g[0]}/`}">${bi(esc(g[1]), esc(g[2]))}<span class="n">${fmt(n)}</span></a>`).join("")}</div></details>`; };
  const groupes = CATS.length > 1 ? CATS.map(c => { const ms = c.metiers.map(id => M[id]).filter(m => m && parMetier(m.id).length);
      if (!ms.length) return ""; const n = ms.reduce((t, m) => t + parMetier(m.id).length, 0);
      return `<details class="groupe-cat chiffres-cat"><summary>${bi(esc(c.fr), esc(c.ar || c.fr))} <span class="n">${fmt(n)}</span></summary>${ms.sort((a, b) => parMetier(b.id).length - parMetier(a.id).length).map(blocM).join("")}</details>`; }).join("")
    : C.metiers.map(blocM).join("");
  const nG = Object.values(compteG).filter(Boolean).length;
  pages["chiffres/"] = tete({ titre: `Chiffres du marché : ${metierPl.fr_pl} par gouvernorat | ${C.nom.fr}`,
    desc: `Combien de ${metierPl.fr_pl.toLowerCase()} dans chaque gouvernorat de Tunisie : ${FICHES.length} fiches comptées par métier et par gouvernorat. Gratuit.`, chemin: "chiffres/", racine: "../",
    ar: { titre: `أرقام السوق: ${metierPl.ar_pl} حسب الولاية | ${C.nom.ar}`, desc: `كم عدد ${metierPl.ar_pl} في كل ولاية تونسية: ${FICHES.length} بطاقة حسب المهنة والولاية. مجاني.` } }) + `
<section class="hero"><div class="wrap">
  ${fil("../", bi("Chiffres du marché", "أرقام السوق"))}
  <h1>${bi("Chiffres du marché", "أرقام السوق")}</h1>
  <p class="intro">${bi(`${fmt(FICHES.length)} ${esc(metierPl.fr_pl.toLowerCase())} dans ${nG} gouvernorats, comptés par métier et par gouvernorat. Touchez un métier pour voir où ils sont ; chaque nombre mène à la liste.`, `${ISO(FICHES.length)} ${esc(metierPl.ar_pl)} في ${ISO(nG)} ولاية، حسب المهنة والولاية. اضغط على مهنة لترى أين توجد؛ كل رقم يقودك إلى القائمة.`)}</p>
</div></section>
<main class="wrap">
  <section class="carte"><h2>${bi("Par gouvernorat", "حسب الولاية")}</h2>
    <div class="gouvernorats">${GOUVERNORATS.filter(g => compteG[g[0]]).sort((a, b) => compteG[b[0]] - compteG[a[0]]).map(g => `<a href="../gouvernorat/${g[0]}/">${bi(esc(g[1]), esc(g[2]))}<span class="n">${fmt(compteG[g[0]])}</span></a>`).join("")}</div></section>
  <h2 class="titre-section">${bi("Par métier", "حسب المهنة")}</h2>
  ${groupes}
  <p class="note-pro">${bi(`Nombres tirés des fiches publiées sur ce site (OpenStreetMap, listes officielles, inscriptions), mis à jour à chaque publication. Ils comptent les établissements connus, pas tous les établissements du pays.`, `أرقام مأخوذة من البطاقات المنشورة في هذا الموقع (OpenStreetMap، القوائم الرسمية، التسجيلات)، تُحدَّث مع كل نشر. هي تعدّ المؤسسات المعروفة، لا كل مؤسسات البلاد.`)}</p>
</main>
` + pied;
}

/* ANN.CARTE (16/12/2026, accord d'Ahmed) : CARTE des établissements, page double carte/ + ar/carte/ (§ 73). Modèle repris de la carte
   de Points d'eau (Leaflet chargé seulement au besoin, marqueurs ronds dessinés sur un canevas, fond OpenStreetMap, filtres qui
   redessinent) avec la copie LOCALE de Leaflet du moteur (assets/leaflet/, déjà utilisée par « Placer ma boutique »). La page ne charge
   NI Leaflet NI les positions : tout arrive au 1er geste du visiteur (bouton, toucher, défilement, touche) : § 60 / § 89.
   Positions : carte/points.json = { m: [[fr, ar]], g: [[slug, fr, ar]], p: [[lat, lon, métier, gouvernorat, nom, nom arabe, id, page 1/0]] }. */
if (AVEC_POS.length) {
  const fmt = n => n.toLocaleString("fr-FR").replace(/ /g, " ");
  // 20/12/2026 (Ahmed : « sur carte 10 résultats, dans le filtre plus de 400 ») : la carte montre AUSSI les fiches sans position, comptées
  // par gouvernorat (bulle claire au chef-lieu, « position approximative », lien vers leur liste) ; jamais un faux point à une fausse adresse.
  const mIdx = C.metiers.filter(m => FICHES.some(f => f.metier === m.id)), gIdx = GOUVERNORATS.filter(g => FICHES.some(f => f.gouvernorat === g[0]));
  const CHEFS_LIEUX = { ariana: [36.866, 10.193], beja: [36.725, 9.182], "ben-arous": [36.753, 10.219], bizerte: [37.274, 9.874], gabes: [33.882, 10.098],
    gafsa: [34.425, 8.784], jendouba: [36.501, 8.78], kairouan: [35.678, 10.096], kasserine: [35.168, 8.836], kebili: [33.705, 8.965], "le-kef": [36.182, 8.715],
    mahdia: [35.504, 11.062], "la-manouba": [36.808, 10.097], medenine: [33.354, 10.505], monastir: [35.778, 10.826], nabeul: [36.451, 10.735], sfax: [34.74, 10.76],
    "sidi-bouzid": [35.038, 9.484], siliana: [36.085, 9.371], sousse: [35.825, 10.637], tataouine: [32.929, 10.452], tozeur: [33.919, 8.134], tunis: [36.806, 10.181],
    zaghouan: [36.402, 10.143] };
  const totG = g => FICHES.filter(f => f.gouvernorat === g).length;
  const mi = Object.fromEntries(mIdx.map((m, i) => [m.id, i])), gi = Object.fromEntries(gIdx.map((g, i) => [g[0], i]));
  const R5 = x => Math.round(x * 1e5) / 1e5;
  const sansPos = {};
  for (const f of FICHES) if (!posOk(f) && gi[f.gouvernorat] !== undefined && mi[f.metier] !== undefined) { const k = gi[f.gouvernorat] + "," + mi[f.metier]; sansPos[k] = (sansPos[k] || 0) + 1; }
  const pts = JSON.stringify({ m: mIdx.map(m => [m.fr, m.ar]), g: gIdx.map(g => [g[0], g[1], g[2]]), c: gIdx.map(g => CHEFS_LIEUX[g[0]] || null),
    s: Object.entries(sansPos).map(([k, n]) => [...k.split(",").map(Number), n]),
    p: AVEC_POS.map(f => [R5(f.lat), R5(f.lon), mi[f.metier], gi[f.gouvernorat], f.nom, f.nom_ar || "", f.id, sansPage(f) ? 0 : 1]) });
  fichiersListes["carte/points.json"] = pts;
  const hp = createHash("sha256").update(pts).digest("hex").slice(0, 10), sans = FICHES.length - AVEC_POS.length;
  const nM = m => FICHES.filter(f => f.metier === m.id).length;
  pages["carte/"] = tete({ titre: `Carte des ${metierPl.fr_pl.toLowerCase()} en Tunisie | ${C.court.fr}`,
    desc: `Carte gratuite des ${metierPl.fr_pl.toLowerCase()} en Tunisie : ${AVEC_POS.length} établissements placés à leur adresse exacte, avec itinéraire. Fond OpenStreetMap.`, chemin: "carte/", racine: "../",
    ar: { titre: `خريطة ${metierPl.ar_pl} في تونس | ${C.court.ar || C.court.fr}`, desc: `خريطة مجانية لـ${metierPl.ar_pl} في تونس: ${AVEC_POS.length} مؤسسة في مكانها الدقيق مع الطريق إليها. خلفية OpenStreetMap.` } }) + `
<section class="hero"><div class="wrap">
  ${fil("../", bi("Carte", "الخريطة"))}
  <h1>${bi(`Carte des ${esc(metierPl.fr_pl.toLowerCase())}`, `خريطة ${esc(metierPl.ar_pl)}`)}</h1>
  <p class="intro">${bi(`<strong>${fmt(AVEC_POS.length)}</strong> ${AVEC_POS.length > 1 ? "points" : "point"} à l'adresse exacte.${sans ? ` Les ${fmt(sans)} autres fiches n'ont pas encore de position exacte : une <strong>bulle claire</strong> par gouvernorat les compte et ouvre leur liste (chaque fiche s'ouvre dans Google Maps).` : ""}`,
    `<strong>${ISO(AVEC_POS.length)}</strong> نقطة في العنوان الدقيق.${sans ? ` البطاقات الأخرى (${ISO(sans)}) ليس لها موقع دقيق بعد: <strong>فقاعة فاتحة</strong> في كل ولاية تعدّها وتفتح قائمتها (كل بطاقة تُفتح في خرائط Google).` : ""}`)}</p>
</div></section>
<main class="wrap">
  <section class="carte carte-annuaire" id="carte-annuaire" data-points="${BASE}carte/points.json?v=${hp}" data-n="${AVEC_POS.length}">
    <div class="ca-filtres">
      <label class="ca-choix"><span>${bi("Gouvernorat", "الولاية")}</span><select id="ca-g"><option value="">${bi(`Toute la Tunisie (${fmt(FICHES.length)})`, `كل تونس (${ISO(FICHES.length)})`)}</option>${gIdx.map(g => `<option value="${g[0]}">${bi(`${esc(g[1])} (${fmt(totG(g[0]))})`, `${esc(g[2])} (${ISO(totG(g[0]))})`)}</option>`).join("")}</select></label>
      ${mIdx.length > 1 ? `<label class="ca-choix"><span>${bi("Métier", "المهنة")}</span><select id="ca-m"><option value="">${bi("Tous les métiers", "كل المهن")}</option>${(() => {   // 20/12/2026 (Ahmed : « longue liste de métiers, difficile de trouver ») : groupés par catégorie, A→Z, comme le filtre de l'accueil
        const optC = m => `<option value="${m.id}" data-i="${mi[m.id]}">${bi(`${esc(m.fr_pl || m.fr)} (${fmt(nM(m))})`, `${esc(m.ar_pl || m.ar)} (${ISO(nM(m))})`)}</option>`;
        const az = l => [...l].sort((a, b) => (a.fr_pl || a.fr).localeCompare(b.fr_pl || b.fr, "fr"));
        const cats = CATS.map(k => ({ k, ms: az(mIdx.filter(m => k.metiers.includes(m.id))) })).filter(x => x.ms.length);
        const hors = az(mIdx.filter(m => !cats.some(x => x.ms.includes(m))));
        return cats.length > 1 ? cats.map(x => `<optgroup label="${esc(L2(x.k.fr, x.k.ar))}">${x.ms.map(optC).join("")}</optgroup>`).join("") + hors.map(optC).join("") : az(mIdx).map(optC).join("");
      })()}</select></label>` : ""}
    </div>
    <div class="ca-zone" id="ca-zone" dir="ltr"><button type="button" class="ca-ouvrir" id="ca-ouvrir"><svg class="ca-tn" viewBox="0 0 232 462" aria-hidden="true" focusable="false"><path class="tn-terre" d="${TN_CONTOUR}"/><ellipse class="tn-terre" cx="${TN_DJERBA[0]}" cy="${TN_DJERBA[1]}" rx="9" ry="6.5"/>${gIdx.map(g => `<circle class="ca-pt" cx="${TN_POS[g[0]][0]}" cy="${TN_POS[g[0]][1]}" r="${Math.min(16, 4 + Math.sqrt(posG[g[0]]) * 1.6).toFixed(1)}"/>`).join("")}</svg><span class="btn">${bi(`Afficher la carte (${AVEC_POS.length})`, `اعرض الخريطة (${ISO(AVEC_POS.length)})`)}</span></button></div>
    <p class="ca-statut" id="ca-statut" role="status" aria-live="polite"></p>
    <p class="ca-liste" id="ca-liste" hidden><a id="ca-liste-lien" href="../" data-bouton="carte-liste"></a></p>
    <p class="petit">${bi("Touchez un point pour voir le nom, la fiche et l'itinéraire. Fond de carte et positions : © contributeurs OpenStreetMap (ODbL), ou position choisie par l'établissement lui-même.", "اضغط على نقطة لترى الاسم والبطاقة والطريق. خلفية الخريطة والمواقع: © مساهمو OpenStreetMap (ODbL)، أو موقع اختارته المؤسسة نفسها.")}</p>
  </section>
  <p class="lien-comment"><a href="../chiffres/">${bi("Chiffres du marché par gouvernorat", "أرقام السوق حسب الولاية")}</a></p>
</main>
` + pied;
}

/* AN.1 (25/11/2026, Ahmed) : CONTACTS DU MOIS. donnees/contacts.json = { mois: "AAAA-MM", lu_le, fiches: { <id>: n } }, écrit le 1er du
   mois par le robot « annuaires » du dépôt projets-ahmed (annuaires/contacts_goatcounter.py : clics Appeler / WhatsApp / Itinéraire
   du mois précédent, lus dans GoatCounter). Affiché SEULEMENT si le fichier est celui du mois précédent (jamais plus vieux) et n >= 1 :
   fichier absent, périmé ou chiffre douteux = rien d'affiché, jamais un chiffre inventé. */
const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOIS_AR = ["جانفي", "فيفري", "مارس", "أفريل", "ماي", "جوان", "جويلية", "أوت", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const MOIS_PRECEDENT = (() => { const [a, m] = AUJ.slice(0, 7).split("-").map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`; })();
const CONTACTS_BRUT = lire("donnees/contacts.json", {});
export const CONTACTS = CONTACTS_BRUT && CONTACTS_BRUT.mois === MOIS_PRECEDENT && CONTACTS_BRUT.fiches && typeof CONTACTS_BRUT.fiches === "object"
  ? Object.fromEntries(Object.entries(CONTACTS_BRUT.fiches).filter(([, n]) => Number.isInteger(n) && n >= 1 && n < 100000)) : {};
if (CONTACTS_BRUT && CONTACTS_BRUT.mois && CONTACTS_BRUT.mois !== MOIS_PRECEDENT) console.log(`(contacts.json du mois ${CONTACTS_BRUT.mois} : périmé, rien d'affiché ; attendu ${MOIS_PRECEDENT})`);
const moisTexte = () => { const [a, m] = MOIS_PRECEDENT.split("-").map(Number); return { fr: `${MOIS_FR[m - 1]} ${a}`, ar: `${MOIS_AR[m - 1]} ${ISO(a)}` }; };
const contactsTexte = n => { const mo = moisTexte(); return bi(`📞 ${n}${NB}${n > 1 ? "demandes" : "demande"} de contact (appel, WhatsApp, itinéraire) par notre site en ${mo.fr}`, `📞 ${ISO(n)} طلب اتصال (مكالمة، واتساب، الطريق) عبر موقعنا في ${mo.ar}`); };
const contactsCourt = n => { const mo = moisTexte(); return bi(`📞 ${n}${NB}contact${n > 1 ? "s" : ""} par notre site en ${mo.fr}`, `📞 ${ISO(n)} طلب اتصال عبر موقعنا في ${mo.ar}`); };
/* AN.2 (25/11/2026, Ahmed) : encadré discret pour le professionnel, en haut de sa fiche (sans formule Pro, inscriptions ouvertes) ;
   les boutons Appeler / WhatsApp restent juste en dessous, visibles sans défiler sur un téléphone. */
const deFr = n => /^[AEIOUÉ]/.test(n) ? "d'" + esc(n) : /^Le /.test(n) ? "du " + esc(n.slice(3)) : "de " + esc(n);   // d'Ariana, du Kef, de Sfax
const encadrePro = (f, g) => `<div class="encadre-pro">
    <p>${bi(`C'est votre établissement${NB}? Vérifiez votre fiche gratuitement, ou passez en tête ${deFr(g[1])} avec la formule Pro.`, `هذه مؤسستك؟ وثّق بطاقتك مجانًا، أو تصدّر قائمة ولاية ${esc(g[2])} مع صيغة Pro.`)}${CONTACTS[f.id] ? ` <strong class="contacts-mois">${contactsCourt(CONTACTS[f.id])}</strong>` : ""}</p>
    <a class="btn clair" href="../../inscription/?fiche=${f.id}&amp;nom=${encodeURIComponent(f.nom)}#pro" data-inscription="fiche">${svg("ok")}${bi("Vérifier ma fiche", "وثّق بطاقتي")}</a>
  </div>`;

// une page par fiche (sauf les fiches sans page individuelle, voir sansPage)
for (const f of FICHES) {
  if (sansPage(f)) continue;
  const g = G[f.gouvernorat], m = M[f.metier];
  const ld = { "@context": "https://schema.org", "@type": C.schema || "LocalBusiness", name: f.nom, url: `${URL_SITE}fiche/${f.id}/`,
    address: { "@type": "PostalAddress", addressLocality: f.ville || g[1], addressRegion: g[1], addressCountry: "TN", ...(f.adresse ? { streetAddress: f.adresse } : {}) },
    ...(f.tel ? { telephone: "+216" + f.tel } : {}), ...(f.lat ? { geo: { "@type": "GeoCoordinates", latitude: f.lat, longitude: f.lon } } : {}),
    ...(sameAs(f).length ? { sameAs: sameAs(f) } : {}) };
  const itin = itineraire(f);
  const titre = `${f.nom} — ${m.fr} à ${f.ville || g[1]} : téléphone, adresse | ${C.nom.fr}`;
  pages[`fiche/${f.id}/`] = tete({ titre, desc: `${f.nom}, ${m.fr.toLowerCase()} à ${f.ville || g[1]} (gouvernorat de ${g[1]}) : ${f.tel ? "téléphone, " : ""}adresse et itinéraire. Annuaire gratuit.`, chemin: `fiche/${f.id}/`, racine: "../../", jsonld: [ld], noindex: ficheMaigre(f) }) + `
<section class="hero hero-photo">${fondPhoto(photoDe(m), "../../")}<div class="wrap">
  ${fil("../../", `<a href="../../gouvernorat/${g[0]}/">${bi(esc(g[1]), esc(g[2]))}</a>`)}
  <h1 class="titre-fiche">${imgMetier(m, "../../", 48)}<span>${esc(f.nom)}</span></h1>
  ${f.nom_ar ? `<p class="nom-ar" lang="ar" dir="rtl">${esc(f.nom_ar)}</p>` : ""}
  <p class="intro">${biO({ fr: m.fr, ar: m.ar })} · ${f.ville ? esc(f.ville) + " · " : ""}${bi(esc(g[1]), esc(g[2]))}</p>
  ${badges(f)}
  ${OUVERT && !f.pro ? encadrePro(f, g) : ""}
</div></section>
<main class="wrap">
  <section class="carte fiche" data-fiche="${f.id}">
    ${f.pro && f.description ? `<p class="description">${biO({ fr: f.description.fr || f.description.ar || "", ar: f.description.ar || f.description.fr || "" })}</p>` : ""}
    ${f.pro && f.specialites && f.specialites.length ? `<ul class="specialites">${f.specialites.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
    <div class="actions">
      ${f.tel ? `<a class="btn" href="tel:+216${f.tel}" data-clic="tel">${svg("tel")}${bi("Appeler", "اتصال")} <bdi dir="ltr">${telLisible(f.tel)}</bdi></a>` : ""}
      ${mobile(f.whatsapp || f.tel) ? `<a class="btn vert" href="https://wa.me/216${f.whatsapp || f.tel}" rel="noopener" data-clic="whatsapp">${svg("wa")}WhatsApp</a>` : ""}
      ${itin ? `<a class="btn clair" href="${itin}" rel="noopener" data-clic="itineraire">${svg("carte")}${bi("Itinéraire", "الطريق")}</a>` : ""}
      ${telGoogle(f) ? `<a class="btn clair" href="${esc(telGoogle(f))}" rel="noopener nofollow" data-clic="telgoogle">${svg("tel")}${bi("Téléphone sur Google Maps", "الهاتف على خرائط Google")}</a>` : ""}
    </div>
    ${!(OUVERT && !f.pro) && CONTACTS[f.id] ? `<p class="contacts-mois">${contactsTexte(CONTACTS[f.id])}</p>` : "" /* fiche sans encadré (Pro) : le chiffre est ici */}
    <dl class="infos">
      ${f.adresse ? `<dt>${bi("Adresse", "العنوان")}</dt><dd>${esc(f.adresse)}${f.ville ? ", " + esc(f.ville) : ""}</dd>` : ""}
      <dt>${bi("Gouvernorat", "الولاية")}</dt><dd>${bi(esc(g[1]), esc(g[2]))}</dd>
      ${f.horaires ? `<dt>${bi("Horaires", "التوقيت")}</dt><dd><bdi dir="ltr">${esc(f.horaires)}</bdi></dd>` : ""}
      ${f.site ? `<dt>${bi("Site", "الموقع")}</dt><dd><a href="${esc(f.site)}" rel="noopener nofollow">${esc(f.site.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</a></dd>` : ""}
      ${f.facebook && /^https:\/\/(www\.|m\.)?facebook\.com\//.test(f.facebook) ? `<dt>Facebook</dt><dd><a href="${esc(f.facebook)}" rel="noopener nofollow">${bi("Page Facebook", "صفحة فيسبوك")}</a></dd>` : ""}
      ${!f.tel ? `<dt>${bi("Téléphone", "الهاتف")}</dt><dd>${f.whatsapp ? bi("non renseigné", "غير متوفر") : bi("pas encore chez nous", "غير متوفر عندنا بعد")}</dd>` : ""}
    </dl>
    ${f.verifiee ? `<p class="source">${svg("ok")} ${bi(`Fiche vérifiée par l'établissement${typeof f.verifiee === "string" ? " le " + esc(f.verifiee) : ""}.`, `بطاقة وثّقتها المؤسسة${typeof f.verifiee === "string" ? " بتاريخ " + esc(f.verifiee) : ""}.`)}</p>` : ""}
    <p class="source">${f.source === "officiel" ? bi(`Informations issues de <a href="${esc(f.source_url)}" rel="noopener nofollow">la liste officielle publiée par ${esc((f.source_nom || {}).fr || "l'administration")}</a> (relevées le ${esc(f.releve || "")}), non vérifiées par l'établissement : appelez avant de vous déplacer.`, `معلومات مأخوذة من <a href="${esc(f.source_url)}" rel="noopener nofollow">القائمة الرسمية التي نشرتها ${esc((f.source_nom || {}).ar || "الإدارة")}</a> (بتاريخ ${esc(f.releve || "")})، لم تتحقق منها المؤسسة: اتصل قبل التنقل.`) : f.source === "web" && /^https:\/\/www\.google\.com\/maps\//.test(f.source_url || "") ? bi(`Informations publiques relevées sur <a href="${esc(f.source_url)}" rel="noopener nofollow">Google Maps</a> (le ${esc(f.releve || "")}), non vérifiées par l'établissement : appelez avant de vous déplacer.`, `معلومات عامة مأخوذة من <a href="${esc(f.source_url)}" rel="noopener nofollow">خرائط Google</a> (بتاريخ ${esc(f.releve || "")})، لم تتحقق منها المؤسسة: اتصل قبل التنقل.`)   /* 21/12/2026 (« oui publie les 149 infirmiers » d'Ahmed) : fiches gmaps-… = source Google Maps DITE telle quelle */
       : f.source === "web" ? bi(`Informations publiées par l'établissement lui-même sur <a href="${esc(f.source_url)}" rel="noopener nofollow">sa page publique</a> (relevées le ${esc(f.releve || "")}), non vérifiées par nous.`, `معلومات نشرتها المؤسسة بنفسها على <a href="${esc(f.source_url)}" rel="noopener nofollow">صفحتها العامة</a> (بتاريخ ${esc(f.releve || "")})، لم نتحقق منها.`) : f.source === "osm" ? bi(`Informations publiques issues d'<a href="${f.osm}" rel="noopener">OpenStreetMap</a> (© les contributeurs d'OpenStreetMap, licence ODbL), non vérifiées par l'établissement.`, `معلومات عامة مأخوذة من <a href="${f.osm}" rel="noopener">OpenStreetMap</a> (© المساهمون في OpenStreetMap، رخصة ODbL)، لم تتحقق منها المؤسسة.`) : bi("Fiche remplie par l'établissement et vérifiée.", "بطاقة عمّرتها المؤسسة وتم التثبت منها.")}</p>
    <div class="actions petites">
      ${"" /* « Vérifiez votre fiche gratuitement » : remplacé le 25/11/2026 par l'encadré du haut (AN.2), pas de doublon */}
      <a href="../../inscription/?fiche=${f.id}&amp;action=corriger" data-inscription="fiche-corriger">${svg("crayon")}${bi("C'est votre établissement ? Compléter ou corriger", "هذه مؤسستك؟ أكمل البطاقة أو صحّحها")}</a>
    </div>
  </section>
  ${blocFournisseurs(m, "fiche")}
  ${liensAmis()}
</main>
` + pied;
}

// inscription / correction / retrait
const VIR = PRO.virement || {};
const metierChoix = C.metiers.length > 1 ? `<label for="p-metier">${bi("Métier", "المهنة")}</label>
      <select id="p-metier" name="metier">${C.metiers.map(m => `<option value="${esc(m.fr)}" data-ar="${esc(m.ar)}">${esc(m.fr)}</option>`).join("")}</select>` : `<input type="hidden" name="metier" value="${esc(C.metiers[0].fr)}">`;
// modes de paiement (règle d'Ahmed du 06/10/2026 : visibles d'un clic sur « Paiement », avant l'inscription)
// preuve de paiement envoyée par WhatsApp (config.pro.whatsapp_preuve), sans attendre un e-mail
const WAP = PRO.whatsapp_preuve ? String(PRO.whatsapp_preuve).replace(/\D/g, "") : "";
const lienPreuve = () => WAP ? `<a class="btn vert" href="https://wa.me/216${WAP}?text=${encodeURIComponent("Bonjour, voici la preuve de paiement de la formule Pro pour : ")}" rel="noopener">${svg("wa")}${bi("Envoyer la preuve de paiement par WhatsApp", "أرسل إثبات الدفع عبر واتساب")}</a>` : "";
// paiement en 3 étapes numérotées + phrase de confiance (demande d'Ahmed, 08/10/2026 : simple, rassurant, on ne se perd pas)
const listePaiements = () => {
  const ap = PRO.autres_paiements || [], num = esc(((PRO.autres_paiements || [])[0] || {}).detail || "");
  const ios = ap.filter(p => p.iphone).map(p => `<a class="appli" href="${esc(p.iphone)}" target="_blank" rel="noopener noreferrer">${esc(p.nom)}</a>`).join(" · ");
  return `<ol class="paie-etapes">
        <li>${bi("Ouvrez l'application pour le paiement :", "افتح التطبيق للدفع:")} <span class="applis">${ap.map(p => p.android ? `<a class="appli-btn" href="${esc(p.android)}" target="_blank" rel="noopener noreferrer">${["D17", "IZI"].includes(p.nom) ? `<img src="../assets/paiement/${p.nom.toLowerCase()}.png" alt="${esc(p.nom)}" width="44" height="44">` : esc(p.nom)}</a>` : `<span class="appli-btn">${esc(p.nom)}</span>`).join("")}</span>${ios ? `<br><span class="petit">${bi("Sur iPhone :", "على آيفون:")} ${ios}</span>` : ""}</li>
        <li>${bi("Dans D17 : « Transfert d’argent » puis « Transfert rapide ». Dans IZI : « Transfert ». Tapez le numéro", "في D17: « تحويل الأموال » ثم « التحويل السريع ». في IZI: « تحويل ». أدخل الرقم")} <strong><bdi dir="ltr">${num}</bdi></strong>.<br>${bi("Montant :", "المبلغ:")} <strong>${prixTexte()}</strong><details class="aide-transfert"><summary title="Voir comment faire" aria-label="Voir comment faire">?</summary><div class="aide-images"><figure><img src="../assets/paiement/transfert-d17.svg" alt="Exemple D17 : Transfert rapide, numéro 24 321 390, montant, Envoyer" width="240" height="300" loading="lazy"><figcaption>D17</figcaption></figure><figure><img src="../assets/paiement/transfert-izi.svg" alt="Exemple IZI : Transfert, montant, numéro 24 321 390, Suivant" width="240" height="300" loading="lazy"><figcaption>IZI</figcaption></figure></div></details></li>
        <li>${bi("Motif :", "سبب الدفع:")} <strong>${bi("le nom de votre établissement", "اسم مؤسستك")}</strong>. ${bi("Puis envoyez la capture du paiement par WhatsApp (bouton vert).", "ثم أرسل لقطة الدفع عبر واتساب (الزر الأخضر).")}</li>
      </ol>
      ${VIR.rib ? `<p class="petit">${bi("Ou par virement bancaire :", "أو بتحويل بنكي:")} ${esc(VIR.titulaire || "")}${VIR.banque ? " — " + esc(VIR.banque) : ""}, RIB <bdi dir="ltr">${esc(VIR.rib)}</bdi></p>` : ""}
      <p class="paie-confiance">${bi("Vous payez directement dans l'application officielle de La Poste Tunisienne (D17) ou de Zitouna Paiement (IZI) : nous ne voyons jamais vos codes.", "تدفع مباشرة في التطبيق الرسمي للبريد التونسي (D17) أو لزيتونة للدفع (IZI): لا نطّلع أبدًا على رموزك.")}</p>`;
};
const offres = `<section class="offres" id="offres">
    <div class="offre">
      <h2>${bi("Fiche gratuite", "بطاقة مجانية")}</h2>
      <p class="prix">0 ${PRO.devise} <small>${bi("pour toujours", "دائمًا")}</small></p>
      <ul class="avantages">
        <li>${bi("Nom, adresse, téléphone, itinéraire", "الاسم، العنوان، الهاتف، الطريق")}</li>
        <li>${bi("En français et en arabe, sur votre gouvernorat", "بالعربية والفرنسية، في ولايتك")}</li>
        <li>${bi("Badge « Vérifiée » quand vous confirmez votre fiche", "شارة « موثّقة » عند تأكيد بطاقتك")}</li>
        <li>${bi("Correction à tout moment", "تصحيح في أي وقت")}</li>
      </ul>
    </div>
    <div class="offre pro">
      <p class="ruban">${bi(`${PRO.mois_gratuits} mois offert`, `${ISO(PRO.mois_gratuits)} شهر مجاني`)}</p>
      <h2>${bi("Formule Pro", "صيغة Pro")}</h2>
      <p class="prix">${prixTexte()}</p>
      <ul class="avantages masque-si-paiement">
        <li>${bi("En tête de votre gouvernorat, avec la mention « Pro »", "في أعلى قائمة ولايتك، مع إشارة « Pro »")}</li>
        <li>${bi("Description en français et en arabe, spécialités, horaires", "تقديم بالعربية والفرنسية، الاختصاصات، التوقيت")}</li>
        <li>${bi("Bouton WhatsApp direct", "زر واتساب مباشر")}</li>
        <li>${bi("Le nombre de clients qui vous ont appelé ou écrit depuis le site", "عدد الحرفاء الذين اتصلوا بك أو راسلوك عبر الموقع")}</li>
        <li><strong>${bi("Sans engagement au-delà d'un an", "دون التزام بعد السنة")}</strong></li>
      </ul>
      <p class="petit masque-si-paiement">${bi(`Le 1er mois est gratuit. Ensuite, paiement par l'un des moyens indiqués (bouton « Paiement »). Pas de renouvellement automatique : sans paiement, votre fiche redevient gratuite, elle n'est jamais supprimée.`, `الشهر الأول مجاني. بعده، الدفع بإحدى الوسائل المذكورة (زر « الدفع »). لا تجديد آلي: دون دفع تعود بطاقتك مجانية ولا تُحذف أبدًا.`)}</p>
      <details class="paiement" id="paiement"><summary class="btn clair">${bi("Paiement : voir les modes de paiement", "الدفع: طرق الدفع")}</summary>
      ${listePaiements()}
      ${lienPreuve()}
      <p class="petit">${bi("Le paiement se fait seulement après le mois gratuit. Envoyez ensuite la preuve du paiement par WhatsApp ; une facture vous est adressée.", "يتم الدفع فقط بعد الشهر المجاني. أرسل بعد ذلك إثبات الدفع عبر واتساب؛ تُرسل إليك فاتورة.")}</p>
      </details>
      ${OUVERT ? `<a class="btn" href="#pro" data-formule="pro">${bi("Je m'inscris : 1er mois gratuit", "أسجّل: الشهر الأول مجاني")}</a>` : `<p class="petit"><strong>${bi("Inscriptions Pro : ouverture prochaine.", "تسجيل Pro: يُفتح قريبًا.")}</strong></p>`}
    </div>
  </section>`;
// 03/12/2026 (Ahmed : « oui ajoute-le ») : sous l'adresse, bouton « Placer ma boutique sur la carte ». La carte (Leaflet, copie LOCALE
// assets/leaflet/, licence BSD ; tuiles OpenStreetMap, attribution visible) n'est chargée qu'au clic, par annuaire.js : accueil léger (§ 58, § 60).
// Position FACULTATIVE : les champs cachés lat / lng restent désactivés (donc NON envoyés) tant que le professionnel n'a rien choisi.
// 08/12/2026 (Ahmed : « une petite carte : le client comprendra qu'il a le choix : écrire son adresse ou placer sa position ») :
// sous l'adresse, une PETITE carte de la Tunisie (SVG de quelques Ko, aucune tuile, rien à télécharger) où le gouvernorat choisi est
// marqué ; la toucher ouvre la vraie carte (Leaflet chargé à ce moment-là seulement, § 58 / § 60).
const miniCarte = `<svg class="mini-tn" viewBox="0 0 232 462" aria-hidden="true" focusable="false"><path class="tn-terre" d="${TN_CONTOUR}"/><ellipse class="tn-terre" cx="${TN_DJERBA[0]}" cy="${TN_DJERBA[1]}" rx="9" ry="6.5"/>${GOUVERNORATS.map(([slug]) => `<circle class="mini-g" data-gouv="${slug}" cx="${TN_POS[slug][0]}" cy="${TN_POS[slug][1]}" r="7"/>`).join("")}</svg>`;
const choixPosition = id => `<div class="position" id="${id}-position" data-position>
        <button type="button" class="btn-position apercu-carte">${miniCarte}<span class="apercu-texte"><strong>${bi("Ou touchez la carte", "أو اضغط على الخريطة")}</strong> ${bi("pour placer votre boutique (facultatif)", "لتحديد مكان محلّك (اختياري)")}</span></button>
        <p class="position-ok" hidden><span>${bi("Position choisie ✓", "تم تحديد المكان ✓")}</span> <button type="button" class="lien-retirer">${bi("Retirer", "إزالة")}</button></p>
        <div class="position-boite" hidden>
          <p class="petit">${bi("Touchez la carte à l'endroit exact de votre établissement, ou déplacez l'épingle. Facultatif.", "اضغط على الخريطة في المكان الدقيق لمؤسستك، أو حرّك الدبوس. اختياري.")}</p>
          <div class="position-outils"><button type="button" class="btn clair btn-ma-position">${bi("Ma position", "موقعي")}</button><button type="button" class="btn clair btn-fermer-carte">${bi("Fermer la carte", "أغلق الخريطة")}</button></div>
          <div class="position-carte" dir="ltr"></div>
          <p class="position-statut petit" role="status" aria-live="polite"></p>
        </div>
        <input type="hidden" name="lat" value="" disabled><input type="hidden" name="lng" value="" disabled>
      </div>`;
// 08/12/2026 (Ahmed : « pourquoi deux formulaires ? le visiteur sera confondu ») : UN SEUL formulaire « Ajouter ou corriger une fiche » ;
// le professionnel coche « C'est mon établissement » : choix gratuite vérifiée / Pro + présentation + conditions (même envoi « pro » qu'avant).
const apresPro = `    <div class="apres-pro" id="apres-pro" hidden>
      <h3>${bi("Merci, votre inscription est bien reçue", "شكرًا، وصلنا تسجيلك")}</h3>
      <p>${bi("Dernière étape : ouvrez l'e-mail que nous venons de vous envoyer et touchez « Confirmer ma fiche et mon e-mail ». Votre fiche est publiée dans l'heure avec le badge « Vérifiée », puis vous recevez son lien. Pour la formule Pro, votre mois gratuit commence à la mise en ligne.", "الخطوة الأخيرة: افتح الرسالة التي أرسلناها إليك للتو واضغط « أؤكد بطاقتي وبريدي ». تُنشر بطاقتك خلال ساعة مع شارة « موثّقة »، ثم يصلك رابطها. بالنسبة لصيغة Pro، يبدأ شهرك المجاني عند النشر.")}</p>
      <p>${bi(`Pour continuer la formule Pro après le mois gratuit (`, `لمواصلة صيغة Pro بعد الشهر المجاني (`)}${prixTexte()}${bi(`), payez par le moyen de votre choix, avec pour motif le nom de votre établissement :`, `)، ادفع بالوسيلة التي تختارها، مع ذكر اسم مؤسستك كسبب للدفع:`)}</p>
      ${listePaiements()}
      ${lienPreuve()}
      <p>${bi("Après le mois gratuit, envoyez la preuve du paiement par WhatsApp. Une facture vous est adressée.", "بعد الشهر المجاني، أرسل إثبات الدفع عبر واتساب. تُرسل إليك فاتورة.")}</p>
    </div>
`;


pages["inscription/"] = tete({ titre: `Professionnels : fiche gratuite et formule Pro | ${C.nom.fr}`, desc: `Professionnel : soyez trouvé par les Tunisiens qui vous cherchent. Fiche gratuite sur ${C.nom.fr}, vérifiée par vous, en français et en arabe.`, chemin: "inscription/", racine: "../" }) + `
<section class="hero"><div class="wrap">
  ${fil("../", bi("Professionnels", "المهنيون"))}
  <h1>${bi("Gagnez en visibilité", "اكسب مزيدًا من الظهور")}</h1>
  <p class="intro accroche">${bi("Chaque jour, des Tunisiens recherchent un professionnel près de chez eux. Rendez votre profil accessible et référencé en ligne, en arabe et en français, dans votre gouvernorat, en quelques minutes.", "كل يوم، يبحث تونسيون عن مهني قريب منهم. اجعل ملفك متاحًا ومُدرجًا على الإنترنت، بالعربية والفرنسية، في ولايتك، في بضع دقائق.")}</p>
  <p class="intro">${bi(`Fiche gratuite, en français et en arabe. Déjà ${FICHES.length} établissements dans ${Object.values(compteG).filter(Boolean).length} gouvernorats.`, `بطاقة مجانية بالعربية والفرنسية. حاليًا ${ISO(FICHES.length)} مؤسسة في ${ISO(Object.values(compteG).filter(Boolean).length)} ولاية.`)}</p>
</div></section>
<main class="wrap">
  ${offres}
  ${OUVERT ? "" : `<p class="note">${bi("La vérification des fiches et la formule Pro ouvriront bientôt. En attendant, vous pouvez déjà demander gratuitement l'ajout ou la correction d'une fiche.", "توثيق البطاقات وصيغة Pro سيُفتحان قريبًا. في الأثناء يمكنك طلب إضافة بطاقة أو تصحيحها مجانًا.")}</p>`}
  <section class="carte" id="pro">
    <h2>${bi("Ajouter ou corriger une fiche (gratuit)", "إضافة بطاقة أو تصحيحها (مجانًا)")}</h2>
    <form class="formulaire" data-envoi="demande" action="${C.formspree}" method="POST">
      <fieldset class="choix-action">
        <legend>${bi("Votre demande", "طلبك")}</legend>
        <label><input type="radio" name="action" value="ajouter" checked> ${bi("Ajouter une fiche", "إضافة بطاقة")}</label>
        <label><input type="radio" name="action" value="corriger"> ${bi("Corriger une fiche", "تصحيح بطاقة")}</label>
      </fieldset>
      <input type="hidden" name="fiche" id="champ-fiche" value="">
      <p class="fiche-choisie" id="fiche-choisie" hidden></p>
      <label for="d-nom">${bi("Nom de l'établissement", "اسم المؤسسة")}</label>
      <input id="d-nom" name="etablissement" required maxlength="120">
      <label for="d-g">${bi("Gouvernorat", "الولاية")}</label>
      <select id="d-g" name="gouvernorat">${GOUVERNORATS.map(g => `<option value="${g[1]}" data-ar="${esc(g[2])}">${esc(g[1])}</option>`).join("")}</select>
      <fieldset class="champs-ajout" id="champs-ajout">
        <legend>${bi("Toutes les informations de la fiche (obligatoire pour un ajout : une fiche incomplète n'est pas publiée)", "كل معلومات البطاقة (إجبارية للإضافة: البطاقة الناقصة لا تُنشر)")}</legend>
        ${OUVERT ? `<label class="case case-moi"><input type="checkbox" name="mon_etablissement" value="oui" id="d-moi"> <span><strong>${bi("C'est mon établissement", "هذه مؤسستي")}</strong> ${bi("(fiche vérifiée, formule Pro possible)", "(بطاقة موثّقة، مع إمكانية صيغة Pro)")}</span></label>
        <fieldset class="choix-pro" id="choix-pro" disabled hidden>
          <fieldset class="choix-action">
          <legend>${bi("Formule choisie", "الصيغة المختارة")}</legend>
          <label><input type="radio" name="formule" value="gratuite" checked> ${bi("Fiche gratuite vérifiée", "بطاقة مجانية موثّقة")}</label>
          <label><input type="radio" name="formule" value="pro"> ${bi(`Formule Pro : 1er mois gratuit, puis `, `صيغة Pro: الشهر الأول مجاني، ثم `)}${prixTexte()}</label>
          </fieldset>
          <label for="d-desc">${bi("Présentation et spécialités (facultatif, formule Pro)", "التقديم والاختصاصات (اختياري، صيغة Pro)")}</label>
          <textarea id="d-desc" name="presentation" maxlength="800" rows="4"></textarea>
          <label class="case"><input type="checkbox" name="conditions" value="oui" required> ${bi(`J'accepte les <a href="../conditions/">conditions</a>.`, `أوافق على <a href="../conditions/">الشروط</a>.`)}</label>
        </fieldset>` : ""}
        <label for="d-nom-ar">${bi("Nom en arabe (facultatif)", "الاسم بالعربية (اختياري)")}</label>
        <input id="d-nom-ar" name="nom_arabe" maxlength="120" lang="ar" dir="rtl">
        ${C.metiers.length > 1 ? `<label for="d-metier">${bi("Métier", "المهنة")}</label>
        <select id="d-metier" name="metier">${C.metiers.map(m => `<option value="${esc(m.fr)}" data-ar="${esc(m.ar)}">${esc(m.fr)}</option>`).join("")}</select>` : `<input type="hidden" name="metier" value="${esc(C.metiers[0].fr)}">`}
        <label for="d-ville">${bi("Ville / délégation", "المدينة / المعتمدية")}</label>
        <input id="d-ville" name="ville" required maxlength="80">
        <label for="d-adresse">${bi("Adresse complète", "العنوان الكامل")}</label>
        <input id="d-adresse" name="adresse" required maxlength="200">
        ${choixPosition("d")}
        <label for="d-tel">${bi("Téléphone professionnel (8 chiffres)", "الهاتف المهني (8 أرقام)")}</label>
        <input id="d-tel" name="telephone" required inputmode="tel" pattern="[0-9 ]{8,11}" maxlength="11">
        <label for="d-wa">${bi("WhatsApp (facultatif)", "واتساب (اختياري)")}</label>
        <input id="d-wa" name="whatsapp" inputmode="tel" pattern="[0-9 ]{8,11}" maxlength="11">
        <label for="d-email">${bi("E-mail professionnel", "البريد الإلكتروني المهني")}</label>
        <input id="d-email" type="email" name="email" required maxlength="200" autocomplete="email">
        <label for="d-site">${bi("Site internet ou page Facebook (facultatif)", "موقع الواب أو صفحة فيسبوك (اختياري)")}</label>
        <input id="d-site" type="url" name="site_web" maxlength="200" placeholder="https://">
        <label for="d-horaires">${bi("Horaires (facultatif)", "التوقيت (اختياري)")}</label>
        <input id="d-horaires" name="horaires" maxlength="120">
        ${C.specialites && C.specialites.length ? `<fieldset class="specialites-choix"><legend>${bi("Spécialités (jusqu'à 5)", "الاختصاصات (حتى 5)")}</legend>
          ${C.specialites.map(s => `<label class="case"><input type="checkbox" name="specialites" value="${esc(s.fr)}"> ${biO(s)}</label>`).join("")}</fieldset>`
        : `<label for="d-spec">${bi("Spécialités (facultatif, jusqu'à 5)", "الاختصاصات (اختياري، حتى 5)")}</label><input id="d-spec" name="specialites" maxlength="200">`}
        <label class="case"><input type="checkbox" name="autorise" value="oui" required> ${bi("Je suis le responsable de cet établissement, ou j'ai son autorisation.", "أنا المسؤول عن هذه المؤسسة أو لديّ ترخيص منه.")}</label>
        <p class="petit">${bi(`Photo ou logo : envoyez-le par WhatsApp${WAP ? " au " + WAP.replace(/(\d{2})(\d{3})(\d{3})/, "$1 $2 $3") : ""}.`, `الصورة أو الشعار: أرسله عبر واتساب${WAP ? " على " + WAP : ""}.`)}</p>
      </fieldset>
      <fieldset class="champs-autre" id="champs-autre" disabled hidden>
        <label for="d-message">${bi("Votre demande en quelques mots (ce qu'il faut corriger, ou la raison du retrait)", "طلبك في بضع كلمات (ما يجب تصحيحه أو سبب الحذف)")}</label>
        <textarea id="d-message" name="message" required maxlength="1000" rows="4"></textarea>
        <label for="d-contact">${bi("Votre téléphone ou e-mail, pour vérifier la demande", "هاتفك أو بريدك الإلكتروني للتثبت من الطلب")}</label>
        <input id="d-contact" name="contact" required maxlength="120">
      </fieldset>
      <input type="hidden" name="site" value="${esc(C.nom.fr)}"><input type="hidden" name="_subject" value="Demande de fiche — ${esc(C.nom.fr)}" data-pro="Inscription professionnel — ${esc(C.nom.fr)}">
      <input type="text" name="_gotcha" class="piege" tabindex="-1" autocomplete="off" aria-hidden="true">
      <button type="submit" class="btn">${bi("Envoyer la demande", "إرسال الطلب")}</button>
      <p class="statut" role="status" aria-live="polite"></p>
      <p class="mention">${bi(`Vos coordonnées servent seulement à vérifier la demande ; elles ne sont pas publiées sans votre accord.${PRO.inpdp ? ` Traitement déclaré à l'INPDP (${esc(PRO.inpdp)}).` : ""}`, `تُستعمل بياناتك للتثبت من الطلب فقط ولا تُنشر دون موافقتك.${PRO.inpdp ? ` معالجة مصرّح بها لدى الهيئة الوطنية لحماية المعطيات الشخصية (${esc(PRO.inpdp)}).` : ""}`)}</p>
    </form>
    ${OUVERT ? apresPro : ""}
    <div class="apres-pro" id="apres-ajout" hidden>
      <h3>${bi("Merci, votre fiche gratuite est bien demandée", "شكرًا، وصلنا طلب بطاقتك المجانية")}</h3>
      <p>${bi("Dernière étape : ouvrez l'e-mail que nous venons de vous envoyer et touchez « Confirmer ma fiche et mon e-mail ». Elle est publiée dans l'heure, puis vous recevez son lien.", "الخطوة الأخيرة: افتح الرسالة التي أرسلناها إليك للتو واضغط « أؤكد بطاقتي وبريدي ». تُنشر خلال ساعة، ثم يصلك رابطها.")}</p>
      <h3>${bi("Et pour être vu en premier ? La formule Pro", "ولتظهر أولًا؟ صيغة Pro")}</h3>
      <p class="prix">${prixTexte()} <small>${bi(`· ${PRO.mois_gratuits} mois offert · sans engagement au-delà d'un an`, `· ${ISO(PRO.mois_gratuits)} شهر مجاني · دون التزام بعد السنة`)}</small></p>
      <ul class="avantages">
        <li>${bi("En tête de votre gouvernorat, avec la mention « Pro »", "في أعلى قائمة ولايتك، مع إشارة « Pro »")}</li>
        <li>${bi("Description en français et en arabe, spécialités, horaires, bouton WhatsApp", "تقديم بالعربية والفرنسية، الاختصاصات، التوقيت، زر واتساب")}</li>
        <li>${bi("Le nombre de clients qui vous ont appelé ou écrit depuis le site", "عدد الحرفاء الذين اتصلوا بك أو راسلوك عبر الموقع")}</li>
      </ul>
      <p><strong>${bi("Modes de paiement (après le mois gratuit) :", "طرق الدفع (بعد الشهر المجاني):")}</strong></p>
      ${listePaiements()}
      ${lienPreuve()}
      ${OUVERT ? `<a class="btn btn-pro" href="#pro" data-formule="pro">${bi("Passer à la formule Pro : 1er mois gratuit", "المرور إلى صيغة Pro: الشهر الأول مجاني")}</a>` : `<p class="petit">${bi("Inscriptions Pro : ouverture prochaine, nous vous préviendrons.", "تسجيل Pro: يُفتح قريبًا وسنعلمك.")}</p>`}
    </div>
  </section>
  ${liensPros()}
</main>
` + pied;

// page « Comment fonctionne le site ? » (a-propos/) — RÈGLE D'AHMED (25/10/2026, règle commune § 44) : elle explique CHAQUE fonction
// visible du site et est mise à jour à chaque modification visible, dans le même envoi. Test « FONCTIONS » dans tools/test_site.mjs :
// une fonction présente dans les pages mais absente d'ici = test rouge = publication bloquée. Nouvelle fonction = une ligne ici + là-bas.
const CFS = { fr: `Comment fonctionne le site${NB}?`, ar: "كيف يعمل الموقع؟" };
{
  const nbG = Object.values(compteG).filter(Boolean).length;
  const src = k => FICHES.some(f => f.source === k);
  const fonctions = [
    [true, "<strong>Recherche</strong> : tapez un nom, une ville ou un quartier ; la recherche reconnaît aussi les écritures proches (Jerba = Djerba).", "<strong>البحث</strong>: اكتب اسمًا أو مدينة أو حيًّا؛ يتعرّف البحث أيضًا على الكتابات القريبة (Jerba = Djerba)."],
    [true, "<strong>Filtre par gouvernorat</strong> : la liste « Gouvernorat » de la barre de recherche ne garde que les fiches du gouvernorat choisi.", "<strong>التصفية حسب الولاية</strong>: قائمة « الولاية » في شريط البحث تُبقي بطاقات الولاية المختارة فقط."],
    [true, "<strong>Carte de la Tunisie</strong> : touchez un gouvernorat sur la carte pour ouvrir sa page ; le nombre de fiches est écrit dans chaque bulle.", "<strong>خريطة تونس</strong>: اضغط على ولاية في الخريطة لفتح صفحتها؛ عدد البطاقات مكتوب في كل دائرة."],
    [CATS.length > 1, "<strong>Catégories et métiers</strong> : comme dans les grands annuaires, on choisit d'abord une catégorie (Alimentation, Maison et travaux, Voiture…), puis la liste « Métier ou commerce » ne propose plus que les métiers de cette catégorie (ex. Alimentation : épicerie, boulangerie, boucherie, fruits secs…). On peut aussi choisir directement un métier : sa catégorie se choisit seule. En bas de l'accueil, « Tous les métiers » range chaque métier dans sa catégorie (parties repliées : touchez une catégorie pour l'ouvrir).", "<strong>الأصناف والمهن</strong>: كما في الأدلة الكبرى، تختار أولًا صنفًا (التغذية، المنزل والأشغال، السيارة…)، ثم لا تعرض قائمة « المهنة أو المحل » إلا مهن هذا الصنف (مثلًا التغذية: العطّارة، المخابز، الجزّارون، الحمّاصة…). يمكنك أيضًا اختيار مهنة مباشرة فيُختار صنفها وحده. وفي أسفل الصفحة الرئيسية، « كل المهن » ترتّب كل مهنة في صنفها (أجزاء مطويّة: اضغط على صنف لفتحه)."],
    [LIES.length > 0, `<strong>Annuaires spécialisés</strong> : ${LIES.map(l => esc(l.fr.toLowerCase())).join(" ; ")} ont leur propre annuaire, plus complet (listes officielles des Ordres) : un encadré sous les filtres y mène avec leur nombre de fiches, et la recherche (« avocat », « comptable ») propose ce lien. Leurs fiches ne sont pas copiées ici, pour qu'il n'y ait jamais deux nombres différents.`, `<strong>الأدلة المختصة</strong>: ${LIES.map(l => esc(l.ar)).join("؛ ")} لها دليلها الخاص الأكثر اكتمالًا (القوائم الرسمية للهيئات): يقود إليه إطار تحت المرشحات مع عدد بطاقاته، ويقترح البحث (« محامي »، « محاسب ») هذا الرابط. لا تُنسخ بطاقاتها هنا حتى لا يظهر عددان مختلفان أبدًا.`],
    [CATS.length > 1 || C.metiers.length > 1 || Object.values(SPECS).some(x => x.length), "<strong>Choix en puces et spécialités</strong> : touchez le champ sous « Gouvernorat » : les catégories (avec leur icône), puis les métiers, puis les spécialités (ex. Santé > Laboratoires > Biochimie ; Banques > BIAT) s'affichent en boutons, chacun avec son nombre de fiches entre parenthèses. Une spécialité n'apparaît que si elle a au moins une fiche ; la petite recherche du panneau reconnaît aussi un mot (« cardiologue ») et dit quand il n'y a pas encore de fiche. Le classement suit les listes officielles (spécialités médicales de la CNAM) et OpenStreetMap ; chaque fiche est rangée seule d'après sa source officielle, ses étiquettes OpenStreetMap et son nom.", "<strong>الاختيار بالأزرار والاختصاصات</strong>: اضغط على الخانة تحت « الولاية »: تظهر الأصناف (مع رمزها)، ثم المهن، ثم الاختصاصات (مثلًا الصحة > المخابر > الكيمياء الحيوية؛ البنوك > البيات) في شكل أزرار، مع عدد البطاقات بين قوسين. لا يظهر اختصاص إلا إذا كانت له بطاقة واحدة على الأقل؛ ويتعرّف البحث الصغير في اللوحة على الكلمة (« طبيب قلب ») ويقول إن لم توجد بطاقة بعد. يتبع الترتيب القوائم الرسمية (اختصاصات الكنام الطبية) وOpenStreetMap؛ وتُرتَّب كل بطاقة وحدها حسب مصدرها الرسمي وعلاماتها في OpenStreetMap واسمها."],
    [true, "<strong>Chiffres du marché</strong> : la page « Chiffres du marché » (lien sous le titre de l'accueil) compte les fiches par métier et par gouvernorat ; chaque nombre mène à la liste. Gratuit, aucun contact n'y est donné.", "<strong>أرقام السوق</strong>: صفحة « أرقام السوق » (رابط تحت عنوان الصفحة الرئيسية) تعدّ البطاقات حسب المهنة والولاية؛ كل رقم يقود إلى القائمة. مجانية، ولا تُعطى فيها أي معلومات اتصال."],
    [!!FOURN, "<strong>Trouver vos fournisseurs</strong> : sur la page d'un métier de commerce ou d'artisan (boulangerie, épicerie, restaurant, plombier…) et sur ses fiches, un bloc mène aux grossistes, fabricants et importateurs utiles à ce métier sur notre annuaire des entreprises (entreprises.clicvia.com). Gratuit.", "<strong>اعثر على مزوّديك</strong>: في صفحة مهنة تجارية أو حرفية (مخبزة، عطّار، مطعم، سبّاك…) وفي بطاقاتها، قسم يقودك إلى تجّار الجملة والمصنّعين والمورّدين المفيدين لهذه المهنة في دليل الشركات (entreprises.clicvia.com). مجاني."],
    [true, "<strong>Accueil léger</strong> : l'accueil ne charge aucune fiche ; on cherche un nom, ou on choisit un gouvernorat ou un métier, et seules les fiches utiles arrivent. Le bouton « Voir toutes les fiches » montre toute la liste, page par page. Les fiches Pro restent visibles sur l'accueil.", "<strong>صفحة رئيسية خفيفة</strong>: لا تحمّل الصفحة الرئيسية أي بطاقة؛ تبحث عن اسم أو تختار ولاية أو مهنة، فتصل البطاقات المفيدة فقط. زر « عرض كل البطاقات » يعرض القائمة كاملة صفحة بصفحة. بطاقات Pro تبقى ظاهرة في الصفحة الرئيسية."],
    [true, "<strong>Français ou arabe</strong> : l'accueil, chaque gouvernorat et chaque métier ont une page en français et une page en arabe (adresse commençant par /ar/), chacune entièrement dans sa langue ; le bouton ع / Fr ou le lien « العربية / Français » sous l'en-tête mène à l'autre. Les fiches et l'espace professionnels restent sur une seule page, dans les deux langues.", "<strong>الفرنسية أو العربية</strong>: للصفحة الرئيسية ولكل ولاية ولكل مهنة صفحة بالفرنسية وصفحة بالعربية (عنوانها يبدأ بـ /ar/)، كل واحدة بلغتها كاملة؛ زر ع / Fr أو رابط « العربية / Français » تحت الشريط العلوي ينقلك إلى الأخرى. البطاقات وفضاء المهنيين في صفحة واحدة باللغتين."],
    [C.metiers.some(m => m.soigne), "<strong>Pages des métiers les plus cherchés</strong> : un court texte, la carte de la Tunisie du métier (touchez un gouvernorat) et ses principales villes (touchez une ville pour la chercher dans la liste).", "<strong>صفحات المهن الأكثر بحثًا</strong>: نص قصير وخريطة تونس للمهنة (اضغط على ولاية) وأهم مدنها (اضغط على مدينة للبحث عنها في القائمة)."],
    [PREF_SANS_PAGE.length > 0, "<strong>Sociétés du registre sans téléphone</strong> : une société reprise d'un registre officiel sans numéro de téléphone a seulement sa carte dans les listes (nom, ville, adresse, source, bouton Itinéraire). Si c'est votre société, touchez « Ajoutez votre téléphone » : dès que le numéro est ajouté, elle a sa propre page.", "<strong>شركات السجل بدون هاتف</strong>: الشركة المأخوذة من سجل رسمي بدون رقم هاتف لها بطاقة في القوائم فقط (الاسم، المدينة، العنوان، المصدر، زر الطريق). إن كانت شركتك، اضغط على « أضف هاتفك »: عند إضافة الرقم تصبح لها صفحتها الخاصة."],
    [true, "<strong>Afficher 10, 20 ou 50</strong> : choisissez combien de fiches voir à la fois, puis passez d'une page à l'autre avec les numéros sous la liste.", "<strong>عرض 10 أو 20 أو 50</strong>: اختر عدد البطاقات المعروضة في كل مرة، ثم انتقل بين الصفحات بالأرقام تحت القائمة."],
    [AVEC_PAGES_METIER, "<strong>Page de chaque métier</strong> : touchez une carte de métier pour voir ce métier dans toute la Tunisie, puis dans chaque gouvernorat.", "<strong>صفحة كل مهنة</strong>: اضغط على بطاقة مهنة لترى هذه المهنة في كامل تونس ثم في كل ولاية."],
    [true, "<strong>Fiche d'un professionnel</strong> : adresse, horaires et site quand ils sont connus, avec les boutons <strong>Appeler</strong>, <strong>WhatsApp</strong> (numéros de portable) et <strong>Itinéraire</strong> (carte OpenStreetMap).", "<strong>بطاقة المهني</strong>: العنوان والتوقيت والموقع عند توفرها، مع أزرار <strong>اتصال</strong> و<strong>واتساب</strong> (أرقام الجوال) و<strong>الطريق</strong> (خريطة OpenStreetMap)."],
    [FICHES.some(f => !f.tel && !f.whatsapp), "<strong>Téléphone sur Google Maps</strong> : quand une fiche n'a pas encore de numéro chez nous, le bouton « Téléphone sur Google Maps » ouvre Google Maps sur cet établissement, où son numéro est souvent affiché. C'est un simple lien : nous ne copions pas les numéros de Google. Si c'est votre établissement, ajoutez votre numéro avec « Compléter ou corriger ».", "<strong>الهاتف على خرائط Google</strong>: إذا لم يكن رقم البطاقة متوفرا عندنا بعد، يفتح زر « الهاتف على خرائط Google » خرائط Google على هذه المؤسسة، حيث يظهر رقمها في أغلب الأحيان. هو رابط فقط: لا ننسخ أرقام Google. إذا كانت مؤسستك، أضف رقمك عبر « أكمل البطاقة أو صحّحها »."],
    [true, "<strong>Badges</strong> : « Vérifiée » = l'établissement a confirmé sa fiche ; « Pro » = formule payante, affichée en premier. Les autres fiches sont triées par nom : nous ne classons pas les professionnels.", "<strong>الشارات</strong>: « موثّقة » = أكّدت المؤسسة بطاقتها؛ « Pro » = صيغة مدفوعة تظهر أولًا. البطاقات الأخرى مرتبة حسب الاسم: لا نرتّب المهنيين."],
    [true, "<strong>Contacts du mois</strong> : sur une fiche, le nombre de demandes de contact (Appeler, WhatsApp, Itinéraire) faites par notre site le mois précédent, compté anonymement. Rien n'est affiché sans chiffre réel du mois précédent.", "<strong>اتصالات الشهر</strong>: في البطاقة، عدد طلبات الاتصال (اتصال، واتساب، الطريق) عبر موقعنا في الشهر السابق، محسوب دون معرفة هوية أحد. لا يُعرض شيء دون رقم حقيقي للشهر السابق."],
    [OUVERT, "<strong>Encadré « C'est votre établissement ? »</strong> : en haut de chaque fiche sans formule Pro, le professionnel peut vérifier sa fiche gratuitement ou passer en tête de son gouvernorat avec la formule Pro.", "<strong>إطار « هذه مؤسستك؟ »</strong>: في أعلى كل بطاقة دون صيغة Pro، يمكن للمهني توثيق بطاقته مجانًا أو تصدّر قائمة ولايته مع صيغة Pro."],
    [true, "<strong>Corriger une fiche</strong> : sous chaque fiche, l'établissement peut demander une correction.", "<strong>تصحيح بطاقة</strong>: تحت كل بطاقة، يمكن للمؤسسة طلب التصحيح."],
    [true, "<strong>Position sur la carte</strong> : dans le formulaire de l'espace professionnels, sous l'adresse, une petite carte de la Tunisie (le gouvernorat choisi y est marqué) : la toucher ouvre une carte OpenStreetMap (chargée seulement à ce moment) ; le professionnel touche la carte, déplace l'épingle ou utilise « Ma position ». C'est facultatif : la position (latitude, longitude) n'est envoyée que s'il la choisit, et sert seulement à placer sa fiche au bon endroit (bouton Itinéraire).", "<strong>المكان على الخريطة</strong>: في استمارة فضاء المهنيين، تحت العنوان، خريطة صغيرة لتونس (الولاية المختارة معلَّمة عليها): الضغط عليها يفتح خريطة OpenStreetMap (لا تُحمَّل إلا عندها)؛ يضغط المهني على الخريطة أو يحرّك الدبوس أو يستعمل « موقعي ». هذا اختياري: لا يُرسل المكان (خط العرض، خط الطول) إلا إذا اختاره، ويُستعمل فقط لوضع بطاقته في المكان الصحيح (زر الطريق)."],
    [true, "<strong>Espace professionnels</strong> : un seul formulaire « Ajouter ou corriger une fiche » ; le professionnel coche « C'est mon établissement » pour vérifier sa fiche gratuitement ou choisir la formule Pro (bouton « Inscription Pro » en haut de chaque page).", "<strong>فضاء المهنيين</strong>: استمارة واحدة « إضافة بطاقة أو تصحيحها »؛ يختار المهني « هذه مؤسستي » لتوثيق بطاقته مجانًا أو اختيار صيغة Pro (زر « تسجيل Pro » في أعلى كل صفحة)."],
    [C.metiers.some(m => (m.liens || []).length), "<strong>Voir aussi</strong> : le lien vers l'organisme officiel de la profession (Ordre, chambre, administration).", "<strong>انظر أيضًا</strong>: رابط الهيكل الرسمي للمهنة (هيئة، غرفة، إدارة)."],
    [true, "<strong>Français et arabe</strong> : le bouton « ع » / « Fr » en haut change la langue de tout le site.", "<strong>الفرنسية والعربية</strong>: زر « ع » / « Fr » في الأعلى يغيّر لغة الموقع كله."],
    [true, "<strong>Partager</strong> : le bouton de partage en haut envoie le lien du site (avec sa vidéo de présentation) par WhatsApp ou une autre application.", "<strong>المشاركة</strong>: زر المشاركة في الأعلى يرسل رابط الموقع (مع الفيديو التقديمي) عبر واتساب أو تطبيق آخر."],
    [true, "<strong>Vidéo de présentation</strong> : une courte vidéo qui montre le site (lien en bas de l'accueil).", "<strong>الفيديو التقديمي</strong>: فيديو قصير يعرّف بالموقع (رابط في أسفل الصفحة الرئيسية)."],
    [true, "<strong>Votre avis</strong> : un formulaire en bas de l'accueil pour nous écrire ; votre e-mail sert seulement à vous répondre.", "<strong>رأيك</strong>: استمارة في أسفل الصفحة الرئيسية لمراسلتنا؛ بريدك يُستعمل فقط للرد عليك."],
    [true, "<strong>Gratuit aussi pour votre activité</strong> : sur la page Professionnels, des liens vers nos modèles de contrat et d'attestation de travail, Mes comptes (recettes et dépenses) et le calcul de la retenue à la source.", "<strong>مجانًا أيضًا لنشاطك</strong>: في صفحة المهنيين، روابط نحو نماذج عقد وشهادة العمل، حساباتي (المداخيل والمصاريف) وحساب الخصم من المورد."],
    [(C.liens || []).length > 0 || C.metiers.some(m => m.retour), "<strong>Nos autres sites gratuits</strong> : des liens vers nos autres services (documents, outils…), sur l'accueil et les pages.", "<strong>مواقعنا المجانية الأخرى</strong>: روابط نحو خدماتنا الأخرى في الصفحة الرئيسية والصفحات."],
    [true, "<strong>Installer sur le téléphone</strong> : le site peut être ajouté à l'écran d'accueil du téléphone, comme une application.", "<strong>التثبيت على الهاتف</strong>: يمكن إضافة الموقع إلى الشاشة الرئيسية للهاتف مثل تطبيق."],
  ].filter(x => x[0]);
  pages["a-propos/"] = tete({ titre: `${CFS.fr} | ${C.nom.fr}`, desc: `Comment fonctionne ${C.nom.fr} : d'où viennent les fiches (OpenStreetMap, demandes des professionnels), comment chercher, gratuit et formule Pro, vos données.`, chemin: "a-propos/", racine: "../" }) + `
<section class="hero"><div class="wrap">${fil("../", bi(CFS.fr, CFS.ar))}<h1>${bi(CFS.fr, CFS.ar)}</h1></div></section>
<main class="wrap"><section class="carte texte">
  <h2>${bi("À quoi sert le site ?".replace(" ?", NB + "?"), "ما فائدة الموقع؟")}</h2>
  <p>${bi(`${esc(C.nom.fr)} aide à trouver des ${esc(metierPl.fr_pl.toLowerCase())} partout en Tunisie : adresse, téléphone, WhatsApp et itinéraire. Aujourd'hui : ${FICHES.length}${NB}fiches dans ${nbG}${NB}gouvernorats. La consultation est gratuite et sans inscription.`, `يساعد ${esc(C.nom.ar)} على إيجاد ${esc(metierPl.ar_pl)} في كامل تونس: العنوان والهاتف وواتساب والطريق. اليوم: ${ISO(FICHES.length)} بطاقة في ${ISO(nbG)} ولاية. التصفح مجاني ودون تسجيل.`)}</p>
  <h2>${bi(`D'où viennent les fiches${NB}?`, "من أين تأتي البطاقات؟")}</h2>
  <p>${bi(`Les fiches viennent de la carte libre <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a> (© les contributeurs d'OpenStreetMap, licence ODbL)${src("officiel") ? ", de listes officielles publiées par une administration" : ""}${src("web") ? ", de la page publique de l'établissement lui-même" : ""} et des demandes des professionnels eux-mêmes. Chaque fiche affiche sa source. Les fiches ne sont pas toutes vérifiées par les établissements : appelez avant de vous déplacer.`, `تأتي البطاقات من الخريطة الحرة <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a> (© المساهمون في OpenStreetMap، رخصة ODbL)${src("officiel") ? "، ومن قوائم رسمية تنشرها إدارة" : ""}${src("web") ? "، ومن الصفحة العامة للمؤسسة نفسها" : ""}، ومن طلبات المهنيين أنفسهم. كل بطاقة تذكر مصدرها. ليست كل البطاقات موثّقة من المؤسسات: اتصل قبل التنقل.`)}</p>
  <p>${bi("Une fiche sans téléphone, sans WhatsApp et sans adresse n'est pas publiée (elle reviendra dès qu'un contact sera connu).", "البطاقة التي لا تحتوي على هاتف ولا واتساب ولا عنوان لا تُنشر (تعود حالما يُعرف وسيلة اتصال).")}</p>
  <h2>${bi(`Comment s'en servir${NB}?`, "كيف تستعمله؟")}</h2>
  <ol>
    <li>${bi(`Choisissez ${AVEC_PAGES_METIER ? "un métier, " : ""}un gouvernorat (liste ou carte), ou tapez un nom dans la recherche.`, `اختر ${AVEC_PAGES_METIER ? "مهنة أو " : ""}ولاية (القائمة أو الخريطة)، أو اكتب اسمًا في البحث.`)}</li>
    <li>${bi("Touchez une fiche pour voir l'adresse, le téléphone et les horaires.", "اضغط على بطاقة لترى العنوان والهاتف والتوقيت.")}</li>
    <li>${bi("Appelez, écrivez sur WhatsApp ou ouvrez l'itinéraire d'un seul clic.", "اتصل أو راسل عبر واتساب أو افتح الطريق بنقرة واحدة.")}</li>
  </ol>
  <h2>${bi("Ce que vous pouvez faire sur le site", "ما يمكنك فعله في الموقع")}</h2>
  <ul class="fonctions">${fonctions.map(([, fr, ar]) => `<li>${bi(fr, ar)}</li>`).join("")}</ul>
  <h2>${bi("Gratuit et formule Pro", "مجاني وصيغة Pro")}</h2>
  <p>${bi("Pour les visiteurs, tout est gratuit. Pour les professionnels, la fiche de base est gratuite pour toujours.", "كل شيء مجاني للزوار. وللمهنيين، البطاقة الأساسية مجانية دائمًا.")} ${OUVERT ? bi(`La formule Pro (${PRO.mois_gratuits === 1 ? "1er mois gratuit" : PRO.mois_gratuits + NB + "mois gratuits"}, puis `, `صيغة Pro (${PRO.mois_gratuits === 1 ? "الشهر الأول مجاني" : ISO(PRO.mois_gratuits) + " أشهر مجانية"}، ثم `) + prixTexte().replace(/(\d) (DT|د\.ت)/g, "$1" + NB + "$2").replace(/\u2069 د\.ت/g, "\u2069" + NB + "د.ت") + bi(`) place la fiche en tête de son gouvernorat avec la mention « Pro », une présentation, des spécialités et un bouton WhatsApp. Pas de renouvellement automatique : sans paiement, la fiche redevient gratuite, sans être supprimée. Voir la page <a href="../inscription/#offres">Professionnels</a>.`, `) تضع البطاقة في أعلى ولايتها مع إشارة « Pro » وتقديمًا واختصاصات وزر واتساب. لا يوجد تجديد آلي: دون دفع تعود البطاقة مجانية دون حذف. انظر صفحة <a href="../inscription/#offres">المهنيون</a>.`) : bi("La formule Pro ouvrira prochainement.", "صيغة Pro تُفتح قريبًا.")}</p>
  <h2>${bi("Données personnelles et retrait", "المعطيات الشخصية والحذف")}</h2>
  <p>${bi(`Nous ne publions que des informations professionnelles déjà publiques ou données par l'établissement. Tout établissement peut demander la correction de sa fiche depuis la page <a href="../inscription/">Professionnels</a>. Une demande de retrait (même formulaire, « Corriger une fiche ») n'est traitée qu'après avoir vérifié qu'elle vient bien de l'établissement lui-même, par un appel au numéro de la fiche : personne ne peut faire retirer la fiche d'un autre. Statistiques de visite anonymes, sans cookies (GoatCounter) : nous comptons les visites, les clics sur Appeler / WhatsApp / Itinéraire, les clics vers l'espace professionnels et les mots cherchés sans résultat, jamais qui vous êtes. Les formulaires (avis, demandes) sont envoyés seulement quand vous cliquez sur « Envoyer ».`, `لا ننشر إلا معلومات مهنية منشورة سابقًا أو قدّمتها المؤسسة. يمكن لكل مؤسسة طلب تصحيح بطاقتها من صفحة <a href="../inscription/">المهنيون</a>. لا يُعالج طلب الحذف (نفس الاستمارة، « تصحيح بطاقة ») إلا بعد التثبت من أنه صادر عن المؤسسة نفسها، باتصال بالرقم المذكور في البطاقة: لا يمكن لأحد حذف بطاقة غيره. إحصائيات زيارة مجهولة دون ملفات تعريف الارتباط (GoatCounter): نحسب الزيارات والنقرات على اتصال / واتساب / الطريق والنقرات نحو فضاء المهنيين والكلمات التي لم تُعط نتيجة، ولا نعرف أبدًا من أنت. لا تُرسل الاستمارات إلا عند الضغط على « إرسال ».`)}</p>
  <h2>${bi("Mises à jour automatiques", "تحديث آلي")}</h2>
  <p>${bi("Un robot relit OpenStreetMap chaque mois (le 1er) et refait toutes les pages, sans intervention. Si OpenStreetMap ne répond pas, les fiches précédentes sont gardées. Une fiche proposée par un visiteur est publiée automatiquement, dans l'heure, dès qu'il confirme son adresse e-mail (bouton « Confirmer ma fiche » de l'e-mail reçu) ; si son téléphone ou son nom est déjà dans l'annuaire, elle attend notre vérification. Il en va de même pour l'inscription d'un professionnel (formule gratuite ou Pro) : après sa confirmation, sa fiche est publiée avec le badge « Vérifiée » (une fiche déjà présente n'est reprise que si c'est le même téléphone), le mois offert de la formule Pro commence à la mise en ligne, et un e-mail le prévient quand son paiement est reçu.", "يعيد روبوت قراءة OpenStreetMap كل شهر (يوم 1) ويعيد بناء كل الصفحات دون تدخل. إذا لم يستجب OpenStreetMap تُحفظ البطاقات السابقة. تُنشر البطاقة التي يقترحها زائر آليًا خلال ساعة، بمجرد أن يؤكد بريده الإلكتروني (زر « أؤكد بطاقتي وبريدي » في الرسالة التي تصله)؛ وإن كان هاتفها أو اسمها موجودًا في الدليل فتنتظر تثبّتنا. وكذلك تسجيل المهني (صيغة مجانية أو Pro): بعد تأكيده تُنشر بطاقته مع شارة « موثّقة » (لا تُعتمد بطاقة موجودة إلا إذا كان الهاتف نفسه)، ويبدأ الشهر المجاني لصيغة Pro عند النشر، وتصله رسالة عند استلام دفعه.")}</p>
  <h2>${bi("Site indépendant, gratuit et non officiel", "موقع مستقل ومجاني وغير رسمي")}</h2>
  <p>${bi("Ce site n'est lié à aucune administration ni organisation professionnelle. Il fait partie des services gratuits de <a href=\"https://clicvia.com/\" rel=\"noopener\">clicvia.com</a>.", "هذا الموقع غير مرتبط بأي إدارة أو هيكل مهني. هو جزء من الخدمات المجانية لـ <a href=\"https://clicvia.com/\" rel=\"noopener\">clicvia.com</a>.")}</p>
  <h2>${bi("Crédits des photos", "حقوق الصور")}</h2>
  <ul class="credits">${[...(P && P.mosaique ? P.mosaique : [P]), ...C.metiers.map(m => m.photo)].filter(Boolean).filter((ph, i, t) => t.findIndex(x => x.source === ph.source) === i).map(ph => `<li><bdi>${esc(ph.auteur)}</bdi>, <a href="${esc(ph.licence_url)}" rel="noopener license">${esc(ph.licence)}</a>, <a href="${esc(ph.source)}" rel="noopener">Wikimedia Commons</a></li>`).join("")}</ul>
</section></main>
` + pied;
}

// conditions de la formule Pro (publiées seulement quand les inscriptions sont ouvertes)
if (OUVERT) pages["conditions/"] = tete({ titre: `Conditions pour les professionnels | ${C.nom.fr}`, desc: `Conditions de la fiche gratuite et de la formule Pro de ${C.nom.fr} : prix, mois gratuit, paiement par virement, sans renouvellement automatique.`, chemin: "conditions/", racine: "../" }) + `
<section class="hero"><div class="wrap">${fil("../", `<a href="../inscription/">${bi("Professionnels", "المهنيون")}</a>`)}<h1>${bi("Conditions pour les professionnels", "شروط المهنيين")}</h1></div></section>
<main class="wrap"><section class="carte texte">
  <h2>${bi("1. Qui vend", "1. البائع")}</h2>
  <p>${bi(`${esc(PRO.vendeur || VIR.titulaire || "L'éditeur du site")}, éditeur de ${esc(C.nom.fr)}${WAP ? ` (WhatsApp <bdi dir="ltr">${WAP}</bdi>)` : ""}.`, `${esc(PRO.vendeur || VIR.titulaire || "ناشر الموقع")}، ناشر ${esc(C.nom.ar)}.`)}</p>
  <h2>${bi("2. Fiche gratuite", "2. البطاقة المجانية")}</h2>
  <p>${bi("La fiche de base (nom, adresse, téléphone, itinéraire) est gratuite, sans limite de durée. L'établissement peut la vérifier ou la corriger à tout moment, gratuitement.", "البطاقة الأساسية (الاسم، العنوان، الهاتف، الطريق) مجانية دون حدّ زمني. يمكن للمؤسسة توثيقها أو تصحيحها في أي وقت مجانًا.")}</p>
  <h2>${bi("3. Formule Pro", "3. صيغة Pro")}</h2>
  <p>${bi(`Prix : `, `السعر: `)}${prixTexte()}${bi(`, pour 12 mois. Le ${PRO.mois_gratuits === 1 ? "1er mois est gratuit" : PRO.mois_gratuits + " premiers mois sont gratuits"} et commence à la mise en ligne de la fiche Pro. La formule Pro affiche la fiche en tête de son gouvernorat avec la mention « Pro », une présentation, des spécialités, un bouton WhatsApp et le nombre de contacts reçus depuis le site.`, `، لمدة 12 شهرًا. ${PRO.mois_gratuits === 1 ? "الشهر الأول مجاني" : "الأشهر الأولى مجانية"} ويبدأ عند نشر بطاقة Pro. تُظهر صيغة Pro البطاقة في أعلى ولايتها مع إشارة « Pro »، وتقديمًا واختصاصات وزر واتساب وعدد الاتصالات الواردة عبر الموقع.`)}</p>
  <h2>${bi("4. Paiement et renouvellement", "4. الدفع والتجديد")}</h2>
  <p>${bi("Paiement par l'un des moyens indiqués sur la page Professionnels, après le mois gratuit. Une facture est envoyée. Sans engagement au-delà d'un an : il n'y a aucun renouvellement automatique, nous vous prévenons avant la fin ; sans nouveau paiement, la fiche redevient simplement gratuite, sans être supprimée.", "الدفع بإحدى الوسائل المذكورة في صفحة المهنيين بعد الشهر المجاني. تُرسل فاتورة. دون التزام بعد السنة: لا يوجد أي تجديد آلي، نعلمك قبل النهاية؛ ودون دفع جديد تعود البطاقة مجانية ببساطة دون حذف.")}</p>
  <h2>${bi("5. Ce que nous ne promettons pas", "5. ما لا نعد به")}</h2>
  <p>${bi("Nous ne garantissons pas un nombre de clients. Nous ne classons pas les professionnels et n'écrivons jamais qu'un établissement est « le meilleur ». Les professions réglementées restent responsables du respect des règles de leur ordre ; nous pouvons refuser ou modifier un texte qui ne les respecte pas.", "لا نضمن عددًا من الحرفاء. لا نرتّب المهنيين ولا نكتب أبدًا أن مؤسسة هي « الأفضل ». تبقى المهن المنظمة مسؤولة عن احترام قواعد هيئتها؛ ويمكننا رفض أو تعديل نص لا يحترمها.")}</p>
  <h2>${bi("6. Données personnelles", "6. المعطيات الشخصية")}</h2>
  <p>${bi(`Les coordonnées envoyées servent seulement à vérifier, publier et facturer la fiche, et à vous écrire (confirmation de réception, puis lien de votre fiche publiée). Elles sont gardées dans le carnet privé de Clicvia ; les e-mails partent par notre service d'envoi (Resend). Accès, correction et suppression sur simple demande depuis la page <a href="../inscription/">Professionnels</a>.${PRO.inpdp ? ` Traitement déclaré à l'INPDP (${esc(PRO.inpdp)}).` : ""}`, `تُستعمل البيانات المرسلة فقط للتثبت من البطاقة ونشرها وفوترتها، ولمراسلتك (تأكيد الاستلام، ثم رابط بطاقتك بعد نشرها). تُحفظ في السجل الخاص لـ Clicvia، وتُرسل الرسائل عبر خدمة الإرسال لدينا (Resend). النفاذ والتصحيح والحذف بمجرد طلب من صفحة <a href="../inscription/">المهنيون</a>.${PRO.inpdp ? ` معالجة مصرّح بها لدى الهيئة الوطنية لحماية المعطيات الشخصية (${esc(PRO.inpdp)}).` : ""}`)}</p>
</section></main>
` + pied;

/* ---------------- écriture ---------------- */
// on efface les anciennes pages de fiches (une fiche retirée ne doit plus exister)
for (const dossier of ["fiche", "gouvernorat", "metier", "conditions", "ar", "carte", "relais"]) if (existsSync(join(root, dossier))) rmSync(join(root, dossier), { recursive: true, force: true });
// UNE ADRESSE PAR LANGUE (A.9, 11/12/2026, § 73 / § 73.6) : accueil, gouvernorats, métiers et métiers × gouvernorat en deux pages
// (français à l'adresse habituelle, arabe sous ar/) ; fiches, inscription, À propos : une page bilingue (bouton ع). tools/langues.mjs
export const DOUBLES = new Set(Object.keys(pages).filter(c => c === "" || c === "chiffres/" || c === "carte/" || /^(gouvernorat|metier)\//.test(c)));
const ecrire = (chemin, html) => { const d = join(root, chemin); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "index.html"), html, "utf8"); };
for (const [chemin, html] of Object.entries(pages)) {
  if (DOUBLES.has(chemin)) {
    const v = versions(html, chemin, { urlSite: URL_SITE, base: BASE, doubles: DOUBLES });
    ecrire(chemin, v.fr); ecrire("ar/" + chemin, v.ar);
  } else ecrire(chemin, liensMemeLangue(resoudre(html, "deux"), "fr", new URL(URL_SITE).host).replace("<!--LANGUES-HEAD-->", '<meta http-equiv="content-language" content="fr">').replace("<!--LANGUES-LIEN-->\n", ""));
}
// listes légères (ANN.LISTE-LEGERE, 10/12/2026) : l'ancien gros fichier et l'ancien dossier de l'accueil sont effacés, puis réécrits
for (const vieux of ["assets/liste-accueil.json", "assets/liste"]) if (existsSync(join(root, vieux))) rmSync(join(root, vieux), { recursive: true, force: true });
// classement complet du site (métiers + spécialités, même sans fiche) : lu seulement quand le visiteur cherche dans le choix en puces,
// pour reconnaître un mot (« cardiologue ») et dire « pas encore de fiche » au lieu d'une liste vide (10/12/2026)
if (C.metiers.length > 1 || Object.values(SPECS).some(x => x.length)) fichiersListes["assets/classement.json"] = JSON.stringify({
  m: C.metiers.map(m => [m.id, m.fr_pl, m.ar_pl, m.mots || ""]),
  s: C.metiers.flatMap(m => SPECS[m.id].map(x => [x.cle, x.fr, x.ar, x.mots])) });
// § 77.7 LISTES PRIVÉES POUR NOS PLATEFORMES (21/12/2026) : jamais publiées (ni nom de plateforme ni liste dans un dépôt public).
// Sur le PC seulement : RELAIS_CONFIG = fichier { plateforme: { metiers } } du dépôt privé, RELAIS_SORTIE = dossier privé où écrire.
const RELAIS = process.env.RELAIS_CONFIG && existsSync(process.env.RELAIS_CONFIG) ? JSON.parse(readFileSync(process.env.RELAIS_CONFIG, "utf8")) : {};
for (const [pf, r] of Object.entries(RELAIS)) {
  if (pf.startsWith("_") || !Array.isArray(r.metiers) || !process.env.RELAIS_SORTIE) continue;
  const liste = FICHES.filter(f => r.metiers.includes(f.metier) && !sansPage(f) && (f.tel || f.whatsapp || f.adresse || posOk(f))).map(f => ({ id: f.id, metier: f.metier,
    nom: f.nom, nom_ar: f.nom_ar || "", tel: f.tel || "", whatsapp: f.whatsapp || "", gouvernorat: f.gouvernorat || "", ville: f.ville || "",
    adresse: f.adresse || "", lat: posOk(f) ? Math.round(f.lat * 1e5) / 1e5 : null, lon: posOk(f) ? Math.round(f.lon * 1e5) / 1e5 : null, verifiee: !!f.verifiee,
    source: f.source || "", fiche: `${URL_SITE}fiche/${f.id}/` }));
  if (liste.length) { const f = join(process.env.RELAIS_SORTIE, C.id, `${pf}.json`); mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify({ annuaire: C.id, plateforme: pf, maj: new Date().toISOString().slice(0, 10), n: liste.length, fiches: liste }), "utf8"); }
}
for (const [chemin, contenu] of Object.entries(fichiersListes)) { mkdirSync(dirname(join(root, chemin)), { recursive: true }); writeFileSync(join(root, chemin), contenu, "utf8"); }
// page 404 COMMUNE (17/11/2026, outils communs/page-404 du dépôt projets-ahmed, copiée dans tools/404-modele.html et 404.js du moteur) :
// avant, GitHub montrait sa page anglaise ; celle-ci cherche d'abord l'adresse sur nos sites (« Recherche de la page… »).
writeFileSync(join(root, "404.html"), readFileSync(join(root, "tools", "404-modele.html"), "utf8")
  .replaceAll("{{NOM}}", C.nom.fr.replace(/&/g, "&amp;").replace(/</g, "&lt;")).replaceAll("{{COULEUR}}", C.couleur_fonce || C.couleur || "#2B3990")
  .replace('<script src="/404.js">', '<script src="/assets/retirees.js"></script>\n<script src="/404.js">'), "utf8");
/* ADRESSES RETIRÉES (01/01/2027, règles et mémoire dans tools/adresses.mjs) : petite page sans aucune donnée de la fiche retirée, ou (identifiant
   fait avec un nom) empreinte lue par 404.html. Jamais dans le plan du site. Annuaire chez Cloudflare (18 000 fichiers) : 500 pages au plus. */
{
  const { mem, parCode } = miseAJour({ mem: lire("donnees/adresses.json", null), depart: lire("tools/adresses-depart.json", {})[C.id] || [],
    pages: Object.keys(pages).filter(c => /^(metier|gouvernorat|carte)\//.test(c)), fiches: FICHES.filter(f => pages[`fiche/${f.id}/`]), fusions, retraits, auj: AUJ });
  const noms = Object.fromEntries(lire("config.json").metiers.map(m => [m.id, m])), ctx = { existe: c => c in pages, lies: C.annuaires_lies, nbLies: NB_LIES, parCode };
  const adr = (d, l) => d.url ? lienLangue(d.url, l) : BASE + (l === "ar" && DOUBLES.has(d.chemin) ? "ar/" : "") + d.chemin;
  const titreD = (d, l) => { const i = l === "ar" ? 1 : 0, k = ["fr_pl", "ar_pl"][i], lieu = d.g ? G[d.g][i + 1] : ["Tunisie", "تونس"][i];
    return d.neuve ? ["Voir la fiche à sa nouvelle adresse", "البطاقة في عنوانها الجديد"][i] : d.m && noms[d.m] ? `${noms[d.m][k]}${[" : ", ": "][i]}${lieu}` : d.lie ? d.lie[l]
      : d.g ? `${["Professionnels : ", "المهنيون: "][i]}${lieu}` : ["Chercher dans l'annuaire", "ابحث في الدليل"][i]; };
  const bloc = (d, l, fiche) => `<div lang="${l}" dir="${l === "ar" ? "rtl" : "ltr"}"><h1>${l === "ar" ? (fiche ? "هذه البطاقة لم تعد على الخط" : "تغيّر مكان هذه القائمة") : (fiche ? "Cette fiche n'est plus en ligne" : "Cette liste a changé de place")}</h1><p><a href="${esc(adr(d, l))}">${esc(titreD(d, l))}</a></p></div>`;
  const page = (d, l, fiche) => `<!doctype html>
<html lang="${l === "ar" ? "ar" : "fr"}" dir="${l === "ar" ? "rtl" : "ltr"}" translate="no" data-retiree><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, follow, noai, noimageai"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'"><title>${l === "ar" ? "تغيّر العنوان" : "Adresse changée"}</title><link rel="icon" href="${BASE}assets/logo.svg"><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:520px;margin:12vh auto;padding:0 20px;text-align:center}h1{font-size:21px}a{display:inline-block;padding:12px 18px;border:2px solid;border-radius:12px;font-weight:700;color:inherit}</style></head>
<body><main>${l === "deux" ? bloc(d, "fr", fiche) + bloc(d, "ar", fiche) : bloc(d, l, fiche)}</main></body></html>
`;
  const maxPages = (C.hebergement || {}).type === "cloudflare-pages" ? 500 : Infinity, h = {}, dests = [], rang = new Map();
  let n = 0;
  for (const r of mem.retirees) {
    const d = destination(r, ctx), c = r[3];
    if (c[0] === "#") { const t = JSON.stringify([adr(d, "fr"), adr(d, "ar")]); if (!rang.has(t)) { rang.set(t, dests.length); dests.push(JSON.parse(t)); } h[c.slice(1)] = rang.get(t); continue; }
    if (n >= maxPages) continue;
    n++;
    if (c.endsWith("/")) { ecrire(c, page(d, "fr", false)); ecrire("ar/" + c, page(d, "ar", false)); } else ecrire(`fiche/${c}/`, page(d, "deux", true));
  }
  writeFileSync(join(root, "assets", "retirees.json"), JSON.stringify({ d: dests, h }) + "\n", "utf8");
  mkdirSync(join(root, "donnees"), { recursive: true });
  writeFileSync(join(root, "donnees", "adresses.json"), enTexte(mem), "utf8");
  console.log(`adresses retirées : ${mem.retirees.length} gardées ${JOURS_MEMOIRE} jours (${n} petites pages noindex, ${Object.keys(h).length} par empreinte dans 404.html)`);
}
// adresse propre (11 octobre 2026, domaine clicvia.com) : fichier CNAME lu par GitHub Pages ; aucun sur l'ancienne adresse
{ const hote = new URL(C.url).host;
  if (hote !== "ah6259.github.io") writeFileSync(join(root, "CNAME"), hote + "\n", "utf8"); }
// conf.js (lu par page.js : pas de script dans les pages, la CSP l'interdit)
writeFileSync(join(root, "assets", "conf.js"), `/* FABRIQUÉ par tools/construire.mjs à partir de config.json — ne pas modifier */
window.CONF = ${JSON.stringify({ id: C.id, messages: MESSAGES_ANNUAIRES.includes(C.id), url: C.url, nom: C.nom, sous_titre: C.sous_titre, base: BASE, liens: (C.liens || []).map(l => ({ ...l, url_ar: lienLangue(l.url, "ar") })), gouvernorats: GOUVERNORATS })};
`, "utf8");
// clicvia-ds (§ 91) + mode sombre (§ 65, 15/12/2026) : --p = couleur d'identité du site ; --bandeau = la même, gardée foncée pour le
// bandeau (texte blanc) ; en sombre, --p devient une version CLAIRE de la couleur (liens et boutons lisibles sur fond foncé, texte foncé sur bouton)
const melange = (h, avec, part) => { const a = h.replace("#", "").match(/../g).map(x => parseInt(x, 16)), b = avec.replace("#", "").match(/../g).map(x => parseInt(x, 16));
  return "#" + a.map((x, i) => Math.round(x * (1 - part) + b[i] * part).toString(16).padStart(2, "0")).join("").toUpperCase(); };
writeFileSync(join(root, "assets", "couleurs.css"), `/* FABRIQUÉ par tools/construire.mjs à partir de config.json */
:root{--p:${C.couleur};--p-fonce:${C.couleur_fonce};--p-clair:${C.couleur_claire};--sur-p:#fff;--bandeau:${C.couleur};--bandeau-fonce:${C.couleur_fonce}}
@media (prefers-color-scheme:dark){:root{--p:${melange(C.couleur, "#FFFFFF", .55)};--p-fonce:${melange(C.couleur, "#FFFFFF", .7)};--p-clair:${melange(C.couleur, "#111A25", .72)};--sur-p:#0A111A;--bandeau:${melange(C.couleur, "#0A111A", .25)};--bandeau-fonce:${melange(C.couleur_fonce || C.couleur, "#0A111A", .45)}}}
`, "utf8");
writeFileSync(join(root, "manifest.webmanifest"), JSON.stringify({ id: BASE, name: C.nom.fr, short_name: C.court.fr, description: C.description,
  start_url: "./", scope: "./", display: "standalone", lang: "fr", dir: "auto", theme_color: C.couleur, background_color: "#F4F7FA",
  icons: [{ src: "assets/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "assets/icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "assets/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] }, null, 2) + "\n", "utf8");
/* PLAN DU SITE RÉDUIT (GOOGLE.SORTI, 18/12/2026, règle § 72 point 4, comme Immobilier et Conférences) : pros.clicvia.com avait 50 473
   adresses dans son plan (au-dessus de la limite de 50 000 de Google : plan ENTIER refusé) et est sorti de Google. Le plan ne garde que les
   meilleures pages : accueil, chiffres, carte, gouvernorats, métiers qui ont au moins 3 fiches (chacune avec sa page arabe), pages
   Professionnels / À propos / Conditions / vidéos. Les fiches et les pages métier × gouvernorat restent EN LIGNE (liées par les listes),
   hors du plan. Jamais une page en noindex. <lastmod> HONNÊTE : date du dernier VRAI changement de la page (empreinte sans dates, heures
   ni ?v=, mémoire donnees/lastmod.json), jamais « aujourd'hui » pour tout (Google n'y croit plus). Test « plan du site RÉDUIT ». */
const NOINDEX_SM = c => /<meta name="robots" content="noindex/.test(pages[c]);
const PAR_METIER = {}; for (const f of FICHES) PAR_METIER[f.metier] = (PAR_METIER[f.metier] || 0) + 1;
export const DANS_PLAN = c => !NOINDEX_SM(c) && !c.startsWith("fiche/") && !/^metier\/[^/]+\/[^/]+\//.test(c)
  && (!/^metier\//.test(c) || (PAR_METIER[c.split("/")[1]] || 0) >= 3);
const empreinteSm = h => createHash("sha1").update(h.replace(/\?v=[\w.-]+/g, "").replace(/\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?/g, "")
  .replace(/\d{1,2}\/\d{1,2}\/\d{4}/g, "").replace(/(?<![\d,.])\d{1,2}:\d{2}(?![\d,.])/g, "").replace(/\s+/g, "")).digest("hex").slice(0, 16);
const MEM_LM = lire("donnees/lastmod.json", {}), NOUV_LM = {};
const dateSm = c => { const e = empreinteSm(pages[c]), m = MEM_LM[c]; NOUV_LM[c] = m && m.e === e ? m : { e, d: AUJ }; return NOUV_LM[c].d; };
const lignesSm = Object.keys(pages).filter(DANS_PLAN).flatMap(p => { const j = dateSm(p);
  if (!DOUBLES.has(p)) return [`  <url><loc>${URL_SITE}${p}</loc><lastmod>${j}</lastmod></url>`];
  const alt = `<xhtml:link rel="alternate" hreflang="fr" href="${URL_SITE}${p}"/><xhtml:link rel="alternate" hreflang="ar" href="${URL_SITE}ar/${p}"/><xhtml:link rel="alternate" hreflang="x-default" href="${URL_SITE}${p}"/>`;
  return [`  <url><loc>${URL_SITE}${p}</loc><lastmod>${j}</lastmod>${alt}</url>`, `  <url><loc>${URL_SITE}ar/${p}</loc><lastmod>${j}</lastmod>${alt}</url>`]; });
mkdirSync(join(root, "donnees"), { recursive: true });
writeFileSync(join(root, "donnees", "fusions.json"), JSON.stringify(Object.fromEntries(Object.entries(fusions).sort())) + "\n", "utf8");
writeFileSync(join(root, "donnees", "lastmod.json"), JSON.stringify(NOUV_LM) + "\n", "utf8");
writeFileSync(join(root, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${lignesSm.join("\n")}
</urlset>
`, "utf8");
console.log(`plan du site RÉDUIT : ${lignesSm.length} adresses (fiches et métier × gouvernorat hors du plan ; ${Object.keys(pages).filter(NOINDEX_SM).length} fiches maigres en noindex)`);
writeFileSync(join(root, "robots.txt"), `# Assistants IA qui répondent à une question en citant leur source : bienvenus (référencement sur les IA, 13/10/2026)
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: MistralAI-User
User-agent: DuckAssistBot
Allow: /

User-agent: *
Allow: /
Sitemap: ${URL_SITE}sitemap.xml

# Robots d'intelligence artificielle et aspirateurs : non
${["GPTBot", "ClaudeBot", "Claude-Web", "anthropic-ai", "CCBot", "Google-Extended", "Applebot-Extended", "Bytespider", "Amazonbot", "Meta-ExternalAgent", "FacebookBot", "Diffbot", "Omgilibot", "cohere-ai", "ImagesiftBot", "HTTrack", "WebCopier", "WebZIP", "Offline Explorer", "wget", "SiteSnagger"].map(b => `User-agent: ${b}\nDisallow: /`).join("\n\n")}
`, "utf8");
// pages vidéo (video/ et video-pro/) tirées de la page À propos : mêmes en-tête, pied, CSP et ?v= (tools/page_video.mjs)
pagesVideo(root, {
  site: URL_SITE, logo: "assets/logo.svg", defaut: "fr",
  nom: { fr: C.nom.fr.split(" — ")[0], ar: C.nom.ar.split(" — ")[0] },
  partager: { fr: "Partager la vidéo", ar: "شارك الفيديو" },
  pages: [
    { chemin: "video/", video: "presentation", couverture: "couverture.jpg", apercu: "apercu-video.jpg", site: "",
      titre: { fr: "Vidéo de présentation", ar: "الفيديو التقديمي" },
      description: { fr: descSeo(`Vidéo de présentation : ${C.description}`), ar: `فيديو تقديمي: ${C.titre_accueil.ar}` },
      bouton: { fr: "Ouvrir le site", ar: "افتح الموقع" } },
    { chemin: "video-pro/", video: "presentation-pro", couverture: "couverture-pro.jpg", apercu: "apercu-video-pro.jpg", site: "inscription/#offres",
      titre: { fr: "Professionnels, soyez trouvés", ar: "أيها المهنيون، اجعلوا الحرفاء يجدونكم" },
      description: { fr: descSeo(`Professionnels : fiche gratuite sur ${C.nom.fr}, formule Pro avec le 1er mois offert, sans engagement au-delà d'un an.`), ar: `للمهنيين: بطاقة مجانية، وصيغة Pro مع الشهر الأول مجانًا.` },
      bouton: { fr: "Ouvrir le site", ar: "افتح الموقع" } },
  ] });
/* ---------------- visiteur simulé (règle générale d'Ahmed du 18/10/2026) ----------------
   tools/scenarios-visiteur.json, FABRIQUÉ ici à partir des vraies fiches : le robot (tools/visiteur_simule.py, outil commun à tous les
   sites) cherche comme un visiteur sur un téléphone de 390 px — par nom, par gouvernorat, par métier —, ouvre une fiche et lit ce qui
   est affiché. Dans un groupe « croissant », un filtre de plus ne peut jamais donner PLUS de résultats (sinon : anomalie). */
{
  const nbNom = new Map();
  for (const x of FICHES) { const k = nomN(x.nom); nbNom.set(k, (nbNom.get(k) || 0) + 1); }
  const uniques = FICHES.filter(f => f.tel && nbNom.get(nomN(f.nom)) === 1);
  // 12/12/2026 : nom assez distinctif pour la recherche (« @ ELLE » = « elle », trouvé aussi dans Bellevue… : 1re carte sans téléphone)
  const distinctif = f => nomN(f.nom).split(" ").filter(w => w.length >= 4 && !/^\d+$/.test(w)).join("").length >= 8;
  const f1 = uniques.find(distinctif) || uniques[0] || FICHES.find(f => f.tel);
  const sc = [];
  if (f1) {
    const g = G[f1.gouvernorat], m = M[f1.metier];
    const puces = C.metiers.filter(x => FICHES.some(f => f.metier === x.id)).length > 1;
    sc.push(
      { page: "", nom: `recherche par nom (« ${f1.nom} ») : la fiche et son téléphone s'affichent`, etapes: [{ sel: "#recherche", valeur: f1.nom }], lire: ".fiche-carte:not([hidden]) .fc-tel" },
      { page: "", nom: `recherche par nom + gouvernorat (${g[1]}) : nombre de résultats`, etapes: [{ sel: "#choix-g", valeur: g[0] }, { sel: "#recherche", valeur: f1.nom }], lire: "#compte", groupe: "gouvernorat", ordre: 1, croissant: true },
      { page: "", nom: `recherche par gouvernorat (${g[1]}) : nombre de résultats`, etapes: [{ sel: "#choix-g", valeur: g[0] }], lire: "#compte", groupe: "gouvernorat", ordre: 2, croissant: true },
      { page: "", nom: "accueil sans filtre : nombre total de fiches", lire: "#compte", groupe: "gouvernorat", ordre: 3, croissant: true });
    if (puces && AVEC_PAGES_METIER) sc.push(
      { page: `metier/${m.id}/${g[0]}/`, nom: `métier (${m.fr_pl}) + gouvernorat (${g[1]}) : nombre de résultats`, lire: "#compte", groupe: "metier", ordre: 1, croissant: true },
      { page: `metier/${m.id}/`, nom: `métier (${m.fr_pl}) dans toute la Tunisie (page du métier) : nombre de résultats`, lire: "#compte", groupe: "metier", ordre: 2, croissant: true },
      { page: "", nom: "accueil sans filtre (métiers) : nombre total de fiches", lire: "#compte", groupe: "metier", ordre: 3, croissant: true });
    // 10/12/2026 (ANN.FILTRE) : catégorie puis métier (sous-catégorie) : le métier ne donne jamais plus que sa catégorie
    if (CATS.length > 1 && catDe(m.id)) {
      const k = CATS.find(x => x.id === catDe(m.id));
      sc.push(
        { page: "", nom: `catégorie (${k.fr}) puis métier (${m.fr_pl}) : nombre de résultats`, etapes: [{ sel: "#choix-cat", valeur: k.id }, { sel: "#choix-m", valeur: m.id }], lire: "#compte", groupe: "categorie", ordre: 1, croissant: true },
        { page: "", nom: `catégorie (${k.fr}) : nombre de résultats`, etapes: [{ sel: "#choix-cat", valeur: k.id }], lire: "#compte", groupe: "categorie", ordre: 2, croissant: true },
        { page: "", nom: "accueil sans filtre (catégories) : nombre total de fiches", lire: "#compte", groupe: "categorie", ordre: 3, croissant: true });
    }
    sc.push(
      { page: `gouvernorat/${g[0]}/`, nom: `page du gouvernorat (${g[1]}) : nombre de fiches affiché`, lire: ".hero .intro" },
      { page: `fiche/${f1.id}/`, nom: `fiche d'un professionnel (${f1.nom}) : bouton « Appeler » avec le numéro`, lire: '.fiche a[data-clic="tel"]' });
    if (AVEC_PAGES_METIER) sc.push({ page: `metier/${m.id}/${g[0]}/`, nom: `page « ${m.fr_pl} à ${g[1]} » : nombre de fiches affiché`, lire: ".hero .intro" });
    // en DERNIER : la langue de la page reste en mémoire du navigateur pour les visites suivantes
    sc.push({ page: "ar/", nom: "accueil en arabe (page ar/, une adresse par langue) : page lisible, nombre de résultats", lire: "#compte" });
  }
  writeFileSync(join(root, "tools", "scenarios-visiteur.json"), JSON.stringify(sc, null, 1) + "\n", "utf8");
}
console.log(`${Object.keys(pages).length} pages (${FICHES.length} fiches, ${retraits.size} retirée(s)), version ${V}`);
