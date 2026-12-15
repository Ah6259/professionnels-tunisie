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
  const fr = resoudre(uneLangue(html, "fr"), "fr")
    .replace("<!--LANGUES-HEAD-->", tete.replace("%L", "fr")).replace("<!--LANGUES-LIEN-->", lien("fr"))
    .replace('<html translate="no" lang="fr" dir="ltr"', `<html translate="no" lang="fr" dir="ltr" data-fixe="fr" data-accueil="${base}"`);
  let ar = resoudre(uneLangue(html, "ar"), "ar")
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
