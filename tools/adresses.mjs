// ADRESSES RETIRÉES (01/01/2027, robot « liens-visites » : 16 adresses de pros.clicvia.com ouvertes par des visiteurs donnaient « Page introuvable »).
// Une adresse publiée qui disparaît (fiche retirée, identifiant changé, métier passé dans un annuaire spécialisé, rubrique devenue vide) mène
// pendant JOURS_MEMOIRE jours à la liste la plus proche qui EXISTE : nouvelle fiche si l'identifiant a seulement changé, sinon métier +
// gouvernorat, métier, annuaire spécialisé, gouvernorat, accueil. Page minuscule « noindex, follow », hors du plan du site, même langue.
// MÉMOIRE donnees/adresses.json, écrite à chaque construction et enregistrée par le robot maj (« git add -A » après les tests) :
//   pages    = rubriques publiées aujourd'hui ; vivantes = { "métier/gouvernorat": "code=clé …" } des fiches qui ont une page aujourd'hui ;
//   retirees = [date, métier, gouvernorat, code ou adresse, code de la nouvelle fiche].
// AUCUNE DONNÉE PERSONNELLE : un identifiant fait avec un NOM (« web-tunis-prenom-nom ») n'est jamais écrit : seulement « # » + 12 signes de son
// empreinte. Sans l'adresse en clair, pas de page possible : 404.html (assets/retirees.js) reconnaît l'empreinte et renvoie vers la liste.
// Les identifiants sans nom (numéro OpenStreetMap, code d'un registre, site d'une agence) ont leur vraie petite page.
// Départ : tools/adresses-depart.json (adresses disparues AVANT cette mémoire, tirées de l'historique git le 01/01/2027).
import { createHash } from "crypto";

export const JOURS_MEMOIRE = 365, MAX_RETIREES = 5000, MAX_PAR_JOUR = 3000;
const h = (t, n) => createHash("sha256").update(String(t)).digest("hex").slice(0, n);
export const GOUV = "ariana|beja|ben-arous|bizerte|gabes|gafsa|jendouba|kairouan|kasserine|kebili|le-kef|mahdia|la-manouba|medenine|monastir|nabeul|sfax|sidi-bouzid|siliana|sousse|tataouine|tozeur|tunis|zaghouan";
// identifiants SANS nom de personne (liste fermée : tout le reste est considéré comme un nom)
const SANS_NOM = new RegExp(`^(?:(?:ae|an|co|ma)-)?(?:osm-[nwr]\\d+|off-[a-z]{2,8}-[A-Za-z]?\\d+|off-[a-z]{2,8}(?:-[a-z]+)?(?:-(?:${GOUV}))?-[0-9a-f]{8}|web-mj-[a-z]+-(?:${GOUV})-\\d+)$|^im-[a-z0-9-]+$`);
export const sansNom = id => SANS_NOM.test(id);
export const code = id => sansNom(id) ? id : "#" + h(id, 12);
const nomN = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();
// clé qui reconnaît le même établissement sous un autre identifiant (effacée dès que la fiche est retirée)
export const cle = f => (f.tel ? h("t" + String(f.tel).replace(/\D/g, "").slice(-8), 6) : "") + "." + h("n" + nomN(f.nom), 6);
const jourMoins = (d, n) => new Date(Date.parse(d + "T00:00:00Z") - n * 864e5).toISOString().slice(0, 10);

/* mem = ancienne mémoire (ou null), depart = adresses de départ de CET annuaire, pages = rubriques publiées, fiches = fiches qui ont une page,
   fusions = { id fusionné: id gardé }, retraits = Set des ids retirés À LA DEMANDE (jamais menés vers une autre fiche), auj = AAAA-MM-JJ */
export function miseAJour({ mem, depart = [], pages, fiches, fusions = {}, retraits = new Set(), auj }) {
  const vivantes = {}, parCode = new Map(), P = new Set(pages);
  for (const f of fiches) { const c = code(f.id); parCode.set(c, f); (vivantes[`${f.metier}/${f.gouvernorat}`] ??= []).push([c, cle(f)]); }
  const demandes = new Set([...retraits].map(code)), fus = Object.fromEntries(Object.entries(fusions).map(([a, b]) => [code(a), code(b)]));
  const memeQue = (k, mg) => {                       // même téléphone, sinon même nom, dans le même métier et gouvernorat : une SEULE possible
    const [t, n] = k.split("."), l = vivantes[mg] || [];
    for (const test of [x => t && x.split(".")[0] === t, x => n && x.split(".")[1] === n]) { const r = l.filter(([, x]) => test(x)); if (r.length === 1) return r[0][0]; }
    return "";
  };
  const connues = new Map();
  const ajoute = r => { const a = connues.get(r[3]); if (!a || a[0] < r[0]) connues.set(r[3], r); };
  for (const r of [...depart, ...((mem || {}).retirees || [])]) ajoute(r);
  const nouvelles = [];
  for (const p of (mem || {}).pages || []) if (!P.has(p)) nouvelles.push([auj, "", "", p, ""]);
  for (const [mg, l] of Object.entries((mem || {}).vivantes || {})) for (const x of l.split(" ")) {
    const [c, k = "."] = x.split("=");
    if (c && !parCode.has(c)) nouvelles.push([auj, ...mg.split("/"), c, demandes.has(c) ? "" : fus[c] || memeQue(k, mg)]);
  }
  nouvelles.slice(0, MAX_PAR_JOUR).forEach(ajoute);
  const limite = jourMoins(auj, JOURS_MEMOIRE);
  const retirees = [...connues.values()].filter(r => r[0] >= limite && !parCode.has(r[3]) && !P.has(r[3]))
    .map(r => [r[0], r[1], r[2], r[3], demandes.has(r[3]) ? "" : r[4] || ""])
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : a[3] < b[3] ? -1 : 1)).slice(0, MAX_RETIREES);
  return { mem: { pages: [...P].sort(), vivantes: Object.fromEntries(Object.entries(vivantes).sort(([a], [b]) => a < b ? -1 : 1).map(([k, l]) => [k, l.map(x => x.join("=")).sort().join(" ")])), retirees }, parCode };
}
// une ligne par rubrique et par adresse retirée : les différences de git restent petites
export const enTexte = m => `{"pages":${JSON.stringify(m.pages)},\n"vivantes":{\n${Object.entries(m.vivantes).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n")}\n},\n"retirees":[\n${m.retirees.map(r => JSON.stringify(r)).join(",\n")}\n]}\n`;

/* destination d'une adresse retirée : { chemin } sur ce site, ou { url } dans un annuaire lié. existe(chemin) = page publiée aujourd'hui.
   lies = config.annuaires_lies ; nbLies = donnees/annuaires-lies.json (métier lié seulement s'il a des fiches là-bas) */
export function destination(r, { existe, lies = [], nbLies = {}, parCode }) {
  let [, m, g, c, vers] = r;
  const neuve = vers && parCode.get(vers);
  if (neuve) return { chemin: `fiche/${neuve.id}/`, neuve: true };
  const p = /^(metier|gouvernorat)\/([^/]+)\/(?:([^/]+)\/)?$/.exec(c);
  if (p) { if (p[1] === "metier") { m = p[2]; g = p[3] || ""; } else { m = ""; g = p[2]; } }
  if (m && g && existe(`metier/${m}/${g}/`)) return { chemin: `metier/${m}/${g}/`, m, g };
  const l = m && lies.find(x => x.metiers.includes(m));
  // « ?g= » : la page du métier de l'annuaire lié (elle existe : il y a des fiches) filtrée sur le gouvernorat (annuaire.js)
  if (l) return ((nbLies[l.url] || {}).metiers || {})[m] > 0 ? { url: `${l.url}metier/${m}/${g ? "?g=" + g : ""}`, m, g } : { url: l.url, lie: l };
  if (m && existe(`metier/${m}/`)) return { chemin: `metier/${m}/`, m };
  if (g && existe(`gouvernorat/${g}/`)) return { chemin: `gouvernorat/${g}/`, g };
  return { chemin: "" };
}
