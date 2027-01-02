// Test des ADRESSES RETIRÉES (tools/adresses.mjs, 01/01/2027) : données inventées, puis pages vraiment fabriquées. Lancé par test_site.mjs
// (donc avant chaque publication des 6 annuaires) ; seul : node tools/test_adresses.mjs (données inventées seulement).
import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { miseAJour, destination, code, sansNom, enTexte, GOUV, MAX_RETIREES, MAX_PAR_JOUR } from "./adresses.mjs";

export function testInvente(check) {
  const F = (id, metier, gouvernorat, nom, tel) => ({ id, metier, gouvernorat, nom, tel });
  const A = [F("osm-n1", "coiffeur", "tunis", "Salon Un", "71000001"), F("web-tunis-prenom-inventé", "coiffeur", "tunis", "Prenom Inventé", "71000002"),
    F("osm-n3", "garage", "gafsa", "Garage Trois", "76000003"), F("osm-n4", "garage", "sfax", "Garage Quatre", null), F("osm-n5", "coiffeur", "sfax", "Salon Cinq", "74000005"), F("osm-n8", "coiffeur", "sfax", "Salon Huit", "74000008")];
  const P1 = ["metier/coiffeur/", "metier/coiffeur/tunis/", "metier/coiffeur/sfax/", "metier/garage/", "metier/garage/gafsa/", "metier/garage/sfax/", "metier/avocat/", "metier/avocat/monastir/", "gouvernorat/gafsa/"];
  const m1 = miseAJour({ mem: null, pages: P1, fiches: A, auj: "2027-01-01" }).mem;
  check("adresses retirées : rien de retiré à la première construction", m1.retirees.length === 0);
  const B = [A[3], F("osm-w55", "coiffeur", "sfax", "Salon 5 rénové", "74 000 005"), F("osm-n9", "coiffeur", "tunis", "Salon Neuf", "71000009"), F("osm-w88", "coiffeur", "sfax", "Salon Huit", "74000008")];
  const P2 = ["metier/coiffeur/", "metier/coiffeur/tunis/", "metier/coiffeur/sfax/", "gouvernorat/gafsa/", "gouvernorat/sfax/"];
  const r2 = miseAJour({ mem: JSON.parse(enTexte(m1)), pages: P2, fiches: B, retraits: new Set(["osm-n8"]), auj: "2027-01-02" }), par = Object.fromEntries(r2.mem.retirees.map(r => [r[3], r]));
  const ctx = { existe: c => P2.includes(c), lies: [{ url: "https://avocats.clicvia.com/", metiers: ["avocat", "notaire"] }], nbLies: { "https://avocats.clicvia.com/": { metiers: { avocat: 9 } } }, parCode: r2.parCode };
  const va = c => { const d = par[c] && destination(par[c], ctx); return d ? d.url || d.chemin : "ABSENTE"; };
  check("adresses retirées : fiche -> métier + gouvernorat ; métier disparu -> gouvernorat ; sinon accueil", va("osm-n1") === "metier/coiffeur/tunis/" && va("osm-n3") === "gouvernorat/gafsa/" && destination(["", "x", "y", "osm-n7", ""], ctx).chemin === "");
  check("adresses retirées : identifiant changé (même téléphone) -> la nouvelle fiche", va("osm-n5") === "fiche/osm-w55/");
  check("adresses retirées : retrait DEMANDÉ -> jamais vers une autre fiche du même établissement", va("osm-n8") === "metier/coiffeur/sfax/");
  check("adresses retirées : rubrique passée dans un annuaire lié -> cet annuaire, même gouvernorat ; métier sans fiche là-bas -> son accueil",
    va("metier/avocat/monastir/") === "https://avocats.clicvia.com/metier/avocat/?g=monastir" && va("metier/avocat/") === "https://avocats.clicvia.com/metier/avocat/" && destination(["", "notaire", "tunis", "osm-n7", ""], ctx).url === "https://avocats.clicvia.com/");
  const t = enTexte(r2.mem);
  check("adresses retirées : aucun nom ni téléphone dans la mémoire (identifiant avec un nom = empreinte)", !/prenom|invent|salon|garage (trois|un)|7[146] ?000/i.test(t) && par[code("web-tunis-prenom-inventé")] && code("web-tunis-prenom-inventé")[0] === "#" && va(code("web-tunis-prenom-inventé")) === "metier/coiffeur/tunis/");
  check("adresses retirées : identifiants sans nom reconnus, tout le reste est caché", ["osm-n12", "an-off-onat-9000011625", "co-off-oect-11139", "off-mj-notaire-le-kef-31b12ae7", "off-oat-A878552191200", "off-cnam-medecin-ariana-368390d7", "an-web-mj-traducteur-kebili-1", "im-agence-tn"].every(sansNom)
    && !["co-web-monastir-oect-prenom-nom", "gmaps-notaire-tunis-maitre-nom", "web-tunis-nom", "web-mj-nom", "off-oect-nom", "co-web-gafsa-oect-aac", "off-onat-nom-31"].some(sansNom));
  const r3 = miseAJour({ mem: r2.mem, pages: P2, fiches: [...B, A[0]], auj: "2027-01-03" }).mem;
  check("adresses retirées : une fiche revenue n'est plus retirée ; les autres gardent leur date", !r3.retirees.some(r => r[3] === "osm-n1") && r3.retirees.length === r2.mem.retirees.length - 1 && r3.retirees.every(r => r[0] === "2027-01-02"));
  check("adresses retirées : oubliées après un an", miseAJour({ mem: r3, pages: P2, fiches: [...B, A[0]], auj: "2028-01-05" }).mem.retirees.length === 0);
  const gros = miseAJour({ mem: null, pages: [], fiches: Array.from({ length: 9000 }, (_, i) => F("osm-n" + i, "a", "tunis", "N" + i)), auj: "2027-01-01" }).mem, j1 = miseAJour({ mem: gros, pages: [], fiches: [], auj: "2027-01-02" }).mem;
  check(`adresses retirées : au plus ${MAX_PAR_JOUR} nouvelles par jour et ${MAX_RETIREES} en tout`, j1.retirees.length === MAX_PAR_JOUR
    && miseAJour({ mem: { ...gros, retirees: gros.vivantes["a/tunis"].split(" ").slice(0, 4999).map((x, i) => ["2027-01-01", "a", "tunis", "osm-n9" + i + "99999", ""]) }, pages: [], fiches: [], auj: "2027-01-02" }).mem.retirees.length === MAX_RETIREES);
}

// pages fabriquées : chaque adresse retirée a sa page (ou son empreinte), noindex, hors du plan, sans contact, vers une page qui existe
export function testPages(check, root, C) {
  const lire = f => readFileSync(join(root, f), "utf8"), ici = new URL(C.url).pathname;
  if (!check("adresses retirées : mémoire donnees/adresses.json et assets/retirees.json fabriquées (moins de 10 Mo)", existsSync(join(root, "donnees/adresses.json")) && existsSync(join(root, "assets/retirees.json")) && lire("donnees/adresses.json").length < 10e6)) return;
  const texte = lire("donnees/adresses.json"), mem = JSON.parse(texte), J = JSON.parse(lire("assets/retirees.json")), sm = lire("sitemap.xml"), pb = [], lies = (C.annuaires_lies || []).map(l => l.url);
  const existe = u => { if (!u.startsWith("/")) return lies.some(x => u === x || (u.startsWith(x) && new RegExp(`^(ar/)?metier/[a-z-]+/(\\?g=(${GOUV}))?$`).test(u.slice(x.length))) || u === x + "ar/"); const f = decodeURI(u.slice(ici.length).split("?")[0]); return existsSync(join(root, f, "index.html")) && !/data-retiree/.test(lire(join(f, "index.html"))); };
  const sansContact = h => !/tel:|wa\.me|application\/ld\+json|(?<!\d)[2-79]\d ?\d{3} ?\d{3}(?!\d)/.test(h);
  const max = (C.hebergement || {}).type === "cloudflare-pages" ? 500 : Infinity; let n = 0;
  for (const [, , , c] of mem.retirees) {
    if (c[0] === "#") { const d = J.d[J.h[c.slice(1)]]; if (!d || !d.every(existe)) pb.push(c); continue; }
    if (++n > max) continue;
    for (const p of c.endsWith("/") ? [c, "ar/" + c] : [`fiche/${c}/`]) {
      if (!existsSync(join(root, p, "index.html"))) { pb.push(p + " absente"); continue; }
      const x = lire(p + "index.html"), liens = [...x.matchAll(/<a href="([^"]+)"/g)].map(m => m[1].replace(/&amp;/g, "&"));
      if (!x.includes('content="noindex, follow, noai, noimageai"') || !x.includes("data-retiree") || x.length > 2600 || !sansContact(x.replace(/<a href="[^"]+"/g, "")) || sm.includes(`<loc>${C.url}${p}</loc>`)) pb.push(p + " contenu");
      if (liens.length !== (c.endsWith("/") ? 1 : 2) || !liens.every(existe)) pb.push(p + " lien " + liens);
      if (c.endsWith("/") && (p[0] === "a" ? /lang="fr"|n'est plus|Cette liste/.test(x) : /[؀-ۿ]/.test(x))) pb.push(p + " langue");
    }
  }
  check(`adresses retirées (${mem.retirees.length}) : page noindex sans contact, hors du plan, même langue, vers une page qui existe (${pb.slice(0, 4).join(" ; ")})`, pb.length === 0);
  const cles = [...Object.values(mem.vivantes).flatMap(l => l.split(" ").map(x => x.split("=")[0])), ...mem.retirees.map(r => r[3])].filter(c => c[0] !== "#" && !c.endsWith("/"));
  check("adresses retirées : aucun identifiant fait avec un nom écrit en clair dans la mémoire", cles.every(sansNom));
  // le robot qui publie enregistre la mémoire : « git add -A » de maj.yml après les tests, et le fichier n'est pas ignoré par git
  const maj = join(root, ".github/workflows/maj.yml"), ign = join(root, ".gitignore");
  check("adresses retirées : la mémoire est enregistrée par le robot maj (git add -A, donnees/ pas dans .gitignore)", (!existsSync(maj) || /^\s*git add (-A|.*donnees\/adresses\.json)\s*$/m.test(readFileSync(maj, "utf8")))
    && (!existsSync(ign) || !/^\/?donnees(\/(adresses\.json|\*)?)?\s*$/m.test(readFileSync(ign, "utf8"))));
  check("adresses retirées : 404.html lit les empreintes avant la recherche commune", lire("404.html").indexOf("/assets/retirees.js") > 0 && lire("404.html").indexOf("/assets/retirees.js") < lire("404.html").indexOf("/404.js") && existsSync(join(root, "assets/retirees.js")));
}
if (process.argv[1] && /test_adresses\.mjs$/.test(process.argv[1])) {
  let ko = 0; testInvente((n, c) => { console.log((c ? "ok    " : "ÉCHEC ") + n); ko += !c; return c; });
  process.exit(ko ? 1 : 0);
}
