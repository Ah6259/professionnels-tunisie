// UNE ADRESSE PAR LANGUE (A.9 d'Ahmed, 11/12/2026 ; règles communes § 73 et § 73.6, contrôle complet points 11 et 16).
// L'accueil, les gouvernorats, les métiers et les métiers × gouvernorat existent en DEUX pages : français à l'adresse habituelle,
// arabe sous « ar/ » (même chemin). Chaque page n'a qu'UNE langue, textes cachés compris (title, meta, aria-label, alt) ; elles sont
// reliées par un vrai lien <a hreflang> lisible sans script, <link rel="alternate" hreflang> et le plan du site (xhtml:link).
// Les fiches, l'inscription et « Comment fonctionne le site ? » restent en une seule page bilingue (bouton ع).
// Les pages arabes RÉUTILISENT les petits index et paquets de cartes des pages françaises (aucune copie) : <base href> vers la page
// française + liens et adresses de données réécrits en chemins absolus.
//
// Écriture dans construire.mjs : bi(fr, ar) = <span data-l="fr">…</span><span data-l="ar">…</span> (textes visibles) ;
// L2(fr, ar) = marque invisible pour les attributs et le <head> (U+2063 fr U+2064 ar U+2063).
export const L2 = (fr, ar) => `⁣${fr}⁤${ar}⁣`;
const MARQUE = /⁣([^⁣⁤]*)⁤([^⁣]*)⁣/g;

// marques résolues : "fr", "ar" ou "deux" (pages bilingues : « fr · ar »)
export function resoudre(html, l) {
  return html.replace(MARQUE, (_, fr, ar) => l === "fr" ? fr : l === "ar" ? ar : (fr === ar ? fr : `${fr} · ${ar}`));
}

// retire les <span data-l="<autre langue>">…</span> (avec ce qu'ils contiennent, spans imbriqués compris) et déballe <span data-l="l">…</span>
export function uneLangue(html, l) {
  let out = "", i = 0;
  const ouvre = /<span data-l="(fr|ar)">/g;
  for (let m; (m = ouvre.exec(html));) {
    out += html.slice(i, m.index);
    // fin du span : compter les <span …> et </span>
    let j = ouvre.lastIndex, prof = 1;
    const tag = /<span\b[^>]*>|<\/span>/g; tag.lastIndex = j;
    let t;
    while (prof && (t = tag.exec(html))) { prof += t[0] === "</span>" ? -1 : 1; }
    const fin = t ? t.index : html.length, apres = t ? tag.lastIndex : html.length;
    if (m[1] === l) out += uneLangue(html.slice(j, fin), l);   // gardé, déballé (et nettoyé dedans)
    i = apres; ouvre.lastIndex = apres;
  }
  return out + html.slice(i);
}

// § 73 (16/12/2026, robot liens-sites : 80 liens d'annuaires dans la mauvaise langue) : un lien vers un AUTRE de nos sites mène à la
// version de la MÊME LANGUE que la page. Documents : arabe à la racine, français sous /fr/ ; les autres : français à la racine, arabe
// sous /ar/ ; annuaires : seuls l'accueil, les gouvernorats, les métiers et les chiffres ont une page arabe. Site absent = laissé tel quel.
const AR_SOUS_AR = new Set(["clicvia.com", "www.clicvia.com", "immobilier.clicvia.com", "prix-eau.clicvia.com", "hygiene.clicvia.com",
  "concours.clicvia.com", "appels-offres.clicvia.com", "tendances.clicvia.com", "code.clicvia.com", "outils.clicvia.com",
  "voiture.clicvia.com", "comptes.clicvia.com", "eau.clicvia.com"]);
const ANNUAIRES = new Set(["pros.clicvia.com", "auto-ecoles.clicvia.com", "avocats.clicvia.com", "comptables.clicvia.com",
  "mariage.clicvia.com", "entreprises.clicvia.com"]);
const FR_SOUS_FR = new Set(["documents.clicvia.com"]);
export function lienLangue(url, l, ici = "") {
  let u;
  try { u = new URL(url); } catch (e) { return url; }
  // 21/12/2026 (défaut lien-pros-langue) : une recherche « ?s= » d'un AUTRE annuaire garde sa langue (sa page arabe a les mêmes filtres)
  if (u.protocol !== "https:" || u.host === ici || (u.search && !ANNUAIRES.has(u.host))) return url;
  const p = u.pathname, a = p.startsWith("/ar/") || p === "/ar", f = p.startsWith("/fr/") || p === "/fr";
  if (FR_SOUS_FR.has(u.host)) {
    if (l === "fr" && !f) u.pathname = "/fr" + (a ? p.slice(3) : p);
    else if (l === "ar" && f) u.pathname = p.slice(3) || "/";
  } else if (AR_SOUS_AR.has(u.host) || (ANNUAIRES.has(u.host) && /^\/(?:ar\/)?(?:(?:gouvernorat|metier|chiffres)\/.*)?$/.test(p))) {
    if (l === "ar" && !a) u.pathname = "/ar" + p;
    else if (l === "fr" && a) u.pathname = p.slice(3) || "/";
  } else return url;
  return u.href;
}
// toutes les adresses absolues href="https://…clicvia.com/…" d'une page -> même langue que la page
export const liensMemeLangue = (html, l, ici) => html.replace(/(<a\b[^>]*?\shref=")(https:\/\/[^"]+)"/g, (t, a, u) => `${a}${lienLangue(u, l, ici)}"`);

// chemin relatif -> chemin absolu du site (résolu depuis la page française)
function absolu(u, pageUrl) {
  if (!u || /^(?:[a-z][a-z0-9+.-]*:|#|\/\/|\/|data:|\?)/i.test(u)) return u;
  const x = new URL(u, pageUrl);
  return x.pathname + x.search + x.hash;
}

/* Deux versions d'une page double. chemin = « » (accueil), « gouvernorat/tunis/ », « metier/x/ », « metier/x/tunis/ ».
   doubles = Set des chemins qui ont une version arabe (liens internes vers eux -> version de la même langue). */
export function versions(html, chemin, { urlSite, base, doubles }) {
  const urlFr = urlSite + chemin, urlAr = urlSite + "ar/" + chemin;
  const tete = `<meta http-equiv="content-language" content="%L">
<link rel="alternate" hreflang="fr" href="${urlFr}"><link rel="alternate" hreflang="ar" href="${urlAr}"><link rel="alternate" hreflang="x-default" href="${urlFr}">`;
  const lien = l => l === "fr"
    ? `<p class="autre-langue wrap"><a href="${base}ar/${chemin}" hreflang="ar" lang="ar" dir="rtl">العربية</a></p>`
    : `<p class="autre-langue wrap"><a href="${base}${chemin}" hreflang="fr" lang="fr" dir="ltr">Français</a></p>`;
  const ici = new URL(urlSite).host;
  const fr = liensMemeLangue(resoudre(uneLangue(html, "fr"), "fr"), "fr", ici)
    .replace("<!--LANGUES-HEAD-->", tete.replace("%L", "fr")).replace("<!--LANGUES-LIEN-->", lien("fr"))
    .replace('<html translate="no" lang="fr" dir="ltr"', `<html translate="no" lang="fr" dir="ltr" data-fixe="fr" data-accueil="${base}"`);
  let ar = liensMemeLangue(resoudre(uneLangue(html, "ar"), "ar"), "ar", ici)
    .replace('<html translate="no" lang="fr" dir="ltr"', `<html translate="no" lang="ar" dir="rtl" data-fixe="ar" data-accueil="${base}ar/"`)
    .replace(/<meta property="og:locale" content="fr_FR"><meta property="og:locale:alternate" content="ar_AR">/, '<meta property="og:locale" content="ar_AR"><meta property="og:locale:alternate" content="fr_FR">')
    .replace(`<link rel="canonical" href="${urlFr}">`, `<link rel="canonical" href="${urlAr}">`)
    .replace(`<meta property="og:url" content="${urlFr}">`, `<meta property="og:url" content="${urlAr}">`)
    // listes : texte arabe dans la liste elle-même (le français est retiré)
    .replace(/(<option\b[^>]*?) data-ar="([^"]*)"([^>]*)>[^<]*<\/option>/g, (_, a, t, b) => `${a} data-ar="${t}"${b}>${t}</option>`)
    .replace(/<optgroup label="[^"]*" data-ar="([^"]*)"/g, '<optgroup label="$1" data-ar="$1"');
  // pages arabes : chaque adresse relative devient absolue (résolue depuis la page française), et un lien vers une page double
  // mène à sa version arabe
  ar = ar.replace(/\b(href|src|data-reste|data-classement)="([^"]*)"/g, (tout, att, u) => {
    if (att === "href" && /^[#?]/.test(u)) return `${att}="${base}ar/${chemin}${u}"`;   // <base> : ancre et ?filtre restent sur la page arabe
    const a = absolu(u, urlFr);
    if (att === "href" && a && a.startsWith(base)) {
      const rel = a.slice(base.length).replace(/[?#].*$/, ""), suite = a.slice(base.length + rel.length);
      if (doubles.has(rel)) return `${att}="${base}ar/${rel}${suite}"`;
    }
    return `${att}="${a}"`;
  }).replace(/url\(([^)'"]+)\)/g, (_, u) => `url(${absolu(u, urlFr)})`);
  // ajoutés APRÈS la réécriture (ils visent exprès la page française)
  ar = ar.replace("<!--LANGUES-HEAD-->", tete.replace("%L", "ar")).replace("<!--LANGUES-LIEN-->", lien("ar"))
    .replace(/<meta charset="utf-8">/, `<meta charset="utf-8">\n<base href="${base}${chemin}">`)
    // clicvia-ds (§ 91) : la page arabe précharge SA police (Noto Kufi Arabic)
    .replace(/fonts\/figtree-latin\.woff2" as="font"/, 'fonts/noto-kufi-arabic.woff2" as="font"');
  return { fr, ar };
}
