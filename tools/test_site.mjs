// Tests du moteur d'annuaire (obligatoires avant toute publication) :  node tools/test_site.mjs
// Fichiers fabriqués, sécurité, liens, fiches retirées, crédit OpenStreetMap, comportement dans un faux navigateur (jsdom).
import { adresseExacte } from "./adresse.mjs";
import { readFileSync, existsSync, readdirSync, statSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createHash } from "crypto";
import { createRequire } from "module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = f => readFileSync(join(root, f), "utf8");
const { versions: versionsTest, lienLangue } = await import("./langues.mjs");
let ko = 0, ok = 0;
const check = (nom, cond) => { if (cond) { ok++; } else { ko++; console.log("ÉCHEC " + nom); } return !!cond; };
const C = JSON.parse(lire("config.json"));
// métiers tenus par un annuaire spécialisé lié (config.annuaires_lies, 11/12/2026) : retirés ici comme dans construire.mjs
const METIERS_CONF = C.metiers, SET_LIES0 = new Set((C.annuaires_lies || []).flatMap(l => l.metiers));
C.metiers = C.metiers.filter(m => !SET_LIES0.has(m.id));
for (const k of C.categories || []) k.metiers = k.metiers.filter(id => !SET_LIES0.has(id));
const BASE = new URL(C.url).pathname;

// adresses RETIRÉES (01/01/2027, tools/adresses.mjs) : petites pages à part, vérifiées par tools/test_adresses.mjs, jamais comptées ci-dessous
const RETIREES = new Set(existsSync(join(root, "donnees/adresses.json")) ? JSON.parse(lire("donnees/adresses.json")).retirees.map(r => (r[3].endsWith("/") ? r[3] : `fiche/${r[3]}/`) + "index.html") : []);
{ const t = await import("./test_adresses.mjs"); t.testInvente(check); t.testPages(check, root, JSON.parse(lire("config.json"))); }
const aUnePage = f => !RETIREES.has(`fiche/${f.id}/index.html`) && existsSync(join(root, `fiche/${f.id}/index.html`));
// toutes les pages fabriquées
const pages = [];
(function parcourir(d) {
  for (const n of readdirSync(join(root, d))) {
    if (["node_modules", ".git", "tools", "donnees", "assets"].includes(n) || (!d && n === "ar")) continue;
    const p = d ? d + "/" + n : n;
    if (statSync(join(root, p)).isDirectory()) parcourir(p); else if (n === "index.html" && !RETIREES.has(p)) pages.push(p);
  }
})("");
// pages ARABES (une adresse par langue, A.9 du 11/12/2026) : ar/<chemin de la page française>
const pagesAr = pages.map(p => "ar/" + p).filter(p => existsSync(join(root, p)));
const osm = JSON.parse(lire("donnees/osm.json")).fiches;
const retraits = existsSync(join(root, "donnees/retraits.json")) ? JSON.parse(lire("donnees/retraits.json")).ids : [];
const { lireManuels, taillesManuels } = await import("./manuels.mjs");
const manuels = lireManuels(root).fiches || [];   // en morceaux depuis le 11/12/2026 (§ 84, tools/manuels.py)
// § 84 (11/12/2026) : aucun fichier de données au-dessus de 40 Mo ; fiches manuelles en morceaux cohérents avec leur index
{ const gros = [];
  (function voir(d) { for (const n of readdirSync(join(root, d))) { const p = d + "/" + n; if (statSync(join(root, p)).isDirectory()) voir(p); else if (statSync(join(root, p)).size > 40e6) gros.push(`${p} ${(statSync(join(root, p)).size / 1e6).toFixed(1)} Mo`); } })("donnees");
  const t = taillesManuels(root), idx = existsSync(join(root, "donnees/manuels/index.json")) ? JSON.parse(lire("donnees/manuels/index.json")) : null;
  check(`§ 84 : aucun fichier de données > 40 Mo, fiches manuelles en morceaux (${gros.join(", ")})`, !gros.length
    && (!idx || (Object.values(t).every(x => x >= 0) && !existsSync(join(root, "donnees/manuels.json")) && idx.ordre.length === manuels.length && new Set(idx.ordre).size === idx.ordre.length))); }
const inscrits = existsSync(join(root, "donnees/inscrits.json")) ? JSON.parse(lire("donnees/inscrits.json")).fiches : [];
const prosIds = existsSync(join(root, "donnees/pros.json")) ? (JSON.parse(lire("donnees/pros.json")).pros || []).map(p => p.fiche) : [];
const GV = { ariana: ["Ariana", "أريانة"], beja: ["Béja", "باجة"], "ben-arous": ["Ben Arous", "بن عروس"], bizerte: ["Bizerte", "بنزرت"], gabes: ["Gabès", "قابس"],
  gafsa: ["Gafsa", "قفصة"], jendouba: ["Jendouba", "جندوبة"], kairouan: ["Kairouan", "القيروان"], kasserine: ["Kasserine", "القصرين"], kebili: ["Kébili", "قبلي"],
  "le-kef": ["Le Kef", "الكاف"], mahdia: ["Mahdia", "المهدية"], "la-manouba": ["La Manouba", "منوبة"], medenine: ["Médenine", "مدنين"], monastir: ["Monastir", "المنستير"],
  nabeul: ["Nabeul", "نابل"], sfax: ["Sfax", "صفاقس"], "sidi-bouzid": ["Sidi Bouzid", "سيدي بوزيد"], siliana: ["Siliana", "سليانة"], sousse: ["Sousse", "سوسة"],
  tataouine: ["Tataouine", "تطاوين"], tozeur: ["Tozeur", "توزر"], tunis: ["Tunis", "تونس"], zaghouan: ["Zaghouan", "زغوان"] };
// § 82.9 (11/12/2026) : téléphone, WhatsApp OU adresse exacte ; ville seule sans téléphone = pas de fiche
const contact = f => !!(f.tel || f.whatsapp || adresseExacte(f.adresse, [f.ville, ...(GV[f.gouvernorat] || [])]) || prosIds.includes(f.id));
check("§ 82.9 : une adresse exacte suffit (sans téléphone), la ville / le gouvernorat / le code postal seuls ne suffisent pas",
  adresseExacte("12 rue de Marseille", ["Tunis"]) && adresseExacte("شارع الحبيب بورقيبة عمدون", ["باجة"]) && adresseExacte("Route de Gabès km 4, Sfax", ["Sfax"]) && adresseExacte("rue 4853", ["سيدي حسين", "Tunis"])
  && !adresseExacte("Sfax", ["Sfax", "صفاقس"]) && !adresseExacte("La Marsa, Tunis", ["La Marsa", "Tunis"]) && !adresseExacte("Sfax 3000", ["Sfax"])
  && !adresseExacte("صفاقس", ["Sfax", "صفاقس"]) && !adresseExacte("", ["Tunis"]) && !adresseExacte("Tunisie", []));
const sansContact = [...osm, ...manuels, ...inscrits, ...(existsSync(join(root, "donnees/importes.json")) ? JSON.parse(lire("donnees/importes.json")).fiches : [])].filter(f => !retraits.includes(f.id) && !contact(f));
const importes = existsSync(join(root, "donnees/importes.json")) ? JSON.parse(lire("donnees/importes.json")).fiches : [];
// métiers du site seulement (ceux d'un annuaire spécialisé lié ne sont pas publiés ici, ANN.LIEN-SPECIALISES 11/12/2026)
const METIERS_SITE = new Set(C.metiers.map(m => m.id));
const attendues = [...osm, ...manuels, ...inscrits, ...importes].filter(f => !retraits.includes(f.id) && contact(f) && METIERS_SITE.has(f.metier));
const fichesPages = pages.filter(p => p.startsWith("fiche/"));
// 11/12/2026 (A.11, Ahmed) : fiches SANS page individuelle (option fiches_sans_page du config, préfixes d'id) : fiche d'un registre
// (INNORPI) sans téléphone ni WhatsApp ni formule -> carte dans les listes seulement ; elle a sa page dès qu'un téléphone arrive
const PREF_SP = C.fiches_sans_page || [];
const FICHES_PROS = new Set(((existsSync(join(root, "donnees/pros.json")) ? JSON.parse(lire("donnees/pros.json")).pros : []) || []).filter(p => p && p.fiche).map(p => p.fiche));
const sansPageVoulu = f => PREF_SP.some(p => String(f.id).startsWith(p)) && !f.tel && !f.whatsapp && !f.pro && !f.verifiee && !FICHES_PROS.has(f.id);
const attPage = attendues.filter(f => !sansPageVoulu(f)), attSP = attendues.filter(sansPageVoulu);
// cartes sans page publiées (accueil + paquets de la liste légère)
const nbSP = (lire("index.html").match(/class="fiche-carte sans-page"/g) || []).length
  + (existsSync(join(root, "assets/liste")) ? readdirSync(join(root, "assets/liste")).filter(n => /^c\d+\.json$/.test(n)).reduce((t, n) => t + (lire(`assets/liste/${n}`).match(/fiche-carte sans-page/g) || []).length, 0) : 0);
const nbListe = fichesPages.length + nbSP;
const catDe0 = id => ((C.categories || []).find(k => k.metiers.includes(id)) || {}).id || "";
const parMetierPage = id => existsSync(join(root, `metier/${id}/index.html`));

// -- structure
// 11/12/2026 (§ 85) : chaque métier « soigne » du config a, sur sa page (et en arabe sur ar/), son texte, SA carte (bulles vers
// metier/<id>/<gouvernorat>/) et ses principales villes (repliées) ; un texte trop long (> 320 caractères) est refusé
for (const m of C.metiers.filter(x => x.soigne)) {
  const ch = `metier/${m.id}/index.html`, h = existsSync(join(root, ch)) ? lire(ch) : "", har = existsSync(join(root, "ar/" + ch)) ? lire("ar/" + ch) : "";
  const echap = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  check(`page métier soignée (${m.fr_pl}) : texte court, carte du métier, principales villes, en français et en arabe`,
    m.soigne.fr && m.soigne.ar && m.soigne.fr.length <= 320 && m.soigne.ar.length <= 320 && h.includes(echap(m.soigne.fr)) && har.includes(echap(m.soigne.ar))
    && new RegExp(`href="[^"]*metier/${m.id}/[a-z-]+/" class="tn-b`).test(h) && /<details class="villes-metier">/.test(h) && /<details class="villes-metier">/.test(har));
  // 12/12/2026 (§ 60 / § 66) : sur téléphone la liste est visible dès le 1er écran : section du métier APRÈS la liste, carte repliée
  check(`page métier soignée (${m.fr_pl}) : liste avant la carte, carte repliée`, [h, har].every(x => {
    const iL = x.indexOf('id="liste"'), iS = x.indexOf('class="carte metier-soigne"');
    return iL > 0 && iS > iL && /<details class="carte-metier"><summary>/.test(x) && !/<details class="carte-metier" open/.test(x); }));
}
check("accueil, à propos, professionnels et 24 pages de gouvernorat", ["index.html", "a-propos/index.html", "inscription/index.html"].every(p => pages.includes(p)) && pages.filter(p => p.startsWith("gouvernorat/")).length === 24);
// -- lieux (règle commune § 11.11, 18/10/2026) : la liste des gouvernorats proposée est EXACTEMENT celle de La Poste (24),
//    dans les deux sens : toutes les officielles présentes ET rien d'autre (aucune exception admise dans les annuaires)
{ const OFFICIELS = ["ariana", "beja", "ben arous", "bizerte", "gabes", "gafsa", "jendouba", "kairouan", "kasserine", "kebili", "kef", "mahdia",
    "manouba", "medenine", "monastir", "nabeul", "sfax", "sidi bouzid", "siliana", "sousse", "tataouine", "tozeur", "tunis", "zaghouan"];
  const norm = s => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/-/g, " ").replace(/^(la|le) /, "").trim();
  const memes = l => { const n = l.map(norm); return n.length === 24 && new Set(n).size === 24 && OFFICIELS.every(o => n.includes(o)) && n.every(x => OFFICIELS.includes(x)); };
  const acc = lire("index.html"), ins = lire("inscription/index.html");
  const opts = (h, id) => { const m = h.match(new RegExp(`<select id="${id}"[^>]*>([\\s\\S]*?)</select>`)); return m ? [...m[1].matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].filter(o => o[1]).map(o => [o[1], o[2]]) : null; };
  const g = opts(acc, "choix-g");
  check("lieux : la liste « Gouvernorat » de l'accueil = les 24 gouvernorats officiels, rien d'autre (valeurs et noms)", !!g && memes(g.map(o => o[0])) && memes(g.map(o => o[1])));
  check("lieux : les pages de gouvernorat = les 24 officiels, rien d'autre", memes(pages.filter(p => /^gouvernorat\/[^/]+\/index\.html$/.test(p)).map(p => p.split("/")[1])));
  check("lieux : le formulaire de fiche (unique depuis le 08/12/2026) propose les 24 gouvernorats officiels, rien d'autre", ["d-g"].every(id => { const o = opts(ins, id); return !!o && memes(o.map(x => x[1])); }));
  check("lieux : la carte de l'accueil a une bulle par gouvernorat officiel, rien d'autre", memes([...acc.matchAll(/class="tn-b[^"]*" data-gouv="([^"]+)"/g)].map(m => m[1])));
  check("lieux : chaque page « métier dans un gouvernorat » est dans un gouvernorat officiel", pages.filter(p => /^metier\/[^/]+\/[^/]+\/index\.html$/.test(p)).every(p => OFFICIELS.includes(norm(p.split("/")[2])))); }
check(`une page par fiche (au plus ${attPage.length} : doublons fusionnés), aucune fiche retirée publiée`, fichesPages.length <= attPage.length && fichesPages.length >= attPage.length * 0.8 && retraits.every(id => !existsSync(join(root, "fiche", id))));
check("au moins une fiche (le relevé OpenStreetMap a fonctionné)", attendues.length > 0);
{
  const vides = fichesPages.filter(p => { const h = lire(p); return !/href="tel:\+216/.test(h) && !/wa\.me\/216/.test(h) && !/<dt><span data-l="fr">Adresse<\/span>/.test(h) && !/badge pro/.test(h); });
  check(`aucune fiche vide : chaque fiche publiée a un téléphone, un WhatsApp ou une adresse (règle d'Ahmed)${vides.length ? " — " + vides.slice(0, 3).join(", ") : ""}`, !vides.length);
}
// 23/12/2026 : fiche fusionnée avec son jumeau à moins de 300 m (ex. hôtel Google Maps + même hôtel OpenStreetMap) = une seule page, celle du jumeau
const FUSIONS = existsSync(join(root, "donnees", "fusions.json")) ? JSON.parse(lire("donnees/fusions.json")) : {};
{ const perdues = Object.entries(FUSIONS).filter(([id, g]) => manuels.some(f => f.id === id && contact(f) && !sansPageVoulu(f)) && !existsSync(join(root, "fiche", g, "index.html")));
  check(`fiche fusionnée avec son jumeau : le jumeau a bien sa page (sinon le lieu disparaîtrait en silence)${perdues.length ? " — " + perdues.slice(0, 3).map(e => e.join(" -> ")).join(", ") : ""}`, !perdues.length); }
{ const fauxSrc = manuels.filter(f => !(["web", "officiel"].includes(f.source) && /^https?:\/\//.test(f.source_url || "") && f.releve && (!contact(f) || sansPageVoulu(f) || FUSIONS[f.id] || (existsSync(join(root, "fiche", f.id, "index.html")) &&
    lire(`fiche/${f.id}/index.html`).includes(f.source === "web" ? (/^https:\/\/www\.google\.com\/maps\//.test(f.source_url) ? "Google Maps</a>" : "sa page publique") : "la liste officielle publiée par")))));   // 23/12/2026 : le test NOMME les fiches fautives (avant : ÉCHEC sans nom = 2e construction de 10 min)
check(`fiches « web » (page publique de l'établissement) et « officiel » (liste d'une administration) : lien, date de relevé et bonne mention de la source sur la fiche${fauxSrc.length ? " — " + fauxSrc.slice(0, 3).map(f => f.id).join(", ") : ""}`, !fauxSrc.length); }   // 21/12/2026 : fiches gmaps-… = « relevées sur Google Maps »

// -- chaque page
const ldOk = s => [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].every(m => { try { JSON.parse(m[1]); return true; } catch { return false; } });
let pbSecu = [], pbSeo = [], pbLiens = [];
for (const p of [...pages, ...pagesAr]) {
  const s = lire(p);
  const scripts = [...s.matchAll(/<script(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)];
  if (!s.includes('http-equiv="Content-Security-Policy"') || scripts.some(m => m[1].trim()) || /\son[a-z]+=/i.test(s.replace(/<script[\s\S]*?<\/script>/g, "")) || /style="/.test(s)) pbSecu.push(p);
  if (!/<title>[^<]{10,}<\/title>/.test(s) || !/name="description" content="[^"]{30,}"/.test(s) || !s.includes('rel="canonical"') || !ldOk(s)) pbSeo.push(p);
  const dossier = p.replace(/index\.html$/, "");
  for (const m of s.matchAll(/href="([^"#?:]+)(?:[?#][^"]*)?"/g)) {
    const h = m[1]; if (h.startsWith("//")) continue;
    const cible = h.startsWith("/") ? join(root, h.slice(BASE.length).split("&amp;")[0]) : join(root, dossier, h.split("&amp;")[0]);
    if (!existsSync(cible) && !existsSync(join(cible, "index.html"))) pbLiens.push(`${p} → ${h}`);
  }
}
check(`sécurité : CSP, aucun script en ligne, aucun on…= ni style="" (${pbSecu.slice(0, 3).join(", ")})`, !pbSecu.length);
// vidéos de présentation : présentes, ≤ 8 Mo (WhatsApp), format vertical 9:16, couverture JPEG ; CSP media-src ; jamais en cache
function tailleVideo(buf) {
  for (let i = buf.indexOf("tkhd"); i > 0; i = buf.indexOf("tkhd", i + 4)) {
    const v = buf[i + 4], base = i + 8 + (v === 1 ? 32 : 20) + 8 + 2 + 2 + 2 + 2 + 36;
    const w = buf.readUInt32BE(base) / 65536, h = buf.readUInt32BE(base + 4) / 65536;
    if (w && h) return [w, h];
  }
  return [0, 0];
}
// piste son (musique de fond CC0) : présente (mp4a) et débit > 0 (lu dans la boîte esds)
function debitSon(buf) {
  const i = buf.indexOf("esds"); if (i < 0 || buf.indexOf("soun") < 0 || buf.indexOf("mp4a") < 0) return 0;
  let j = i + 8; const lng = () => { while (buf[j] & 0x80) j++; j++; };
  if (buf[j] !== 0x03) return 0; j++; lng(); j += 3;
  if (buf[j] !== 0x04) return 0; j++; lng();
  return Math.max(buf.readUInt32BE(j + 5), buf.readUInt32BE(j + 9));
}
for (const nom of ["presentation", "presentation-pro"]) {
  const f = join(root, "assets", "video", nom + ".mp4"), ok = existsSync(f);
  const buf = ok ? readFileSync(f) : Buffer.alloc(0), [vw, vh] = ok ? tailleVideo(buf) : [0, 0];
  check(`vidéo ${nom}.mp4 : présente, ≤ 8 Mo, 1080 × 1920 (9:16) (${(buf.length / 1e6).toFixed(1)} Mo, ${vw} × ${vh})`, ok && buf.length <= 8e6 && vw === 1080 && vh === 1920);
  check(`vidéo ${nom}.mp4 : piste son présente (musique de fond), débit > 0`, ok && debitSon(buf) > 0);
  const couv = join(root, "assets", "video", nom.replace("presentation", "couverture") + ".jpg");
  check(`vidéo ${nom} : image de couverture JPEG`, existsSync(couv) && readFileSync(couv).subarray(0, 2).toString("hex") === "ffd8");
}
check("CSP : media-src 'self' (vidéo) sur l'accueil", /media-src 'self'/.test(lire("index.html")));
check("service worker : les vidéos .mp4 ne sont jamais mises en cache", lire("sw.js").includes('/\\.mp4$/i.test(url.pathname)) return'));
// pages vidéo (video/, video-pro/) : lecteur, gros bouton vers le site, aperçu WhatsApp / Facebook (og:video, og:image), sitemap
for (const [chemin, mp4, cible] of [["video/", "presentation", '"../"'], ["video-pro/", "presentation-pro", '"../inscription/#offres"']]) {
  const f = join(root, chemin, "index.html"), h = existsSync(f) ? readFileSync(f, "utf8") : "";
  check(`page ${chemin} : lecteur vidéo, bouton « Ouvrir le site », bouton Partager`, /<video class="video-lecteur" controls playsinline preload="metadata"[^>]*poster="\.\.\/assets\/video\/couverture/.test(h)
    && h.includes(`src="../assets/video/${mp4}.mp4"`) && h.includes(`class="btn-video-site" href=${cible}`) && h.includes("data-partager-video") && h.includes('data-var="افتح الموقع"'));
  check(`page ${chemin} : og:type video.other, og:video (mp4 1080 × 1920), og:image 1200 × 630, canonique`,
    h.includes('<meta property="og:type" content="video.other">') && h.includes(`<meta property="og:video:secure_url" content="${C.url}assets/video/${mp4}.mp4">`)
    && h.includes('<meta property="og:video:type" content="video/mp4">') && h.includes('<meta property="og:video:height" content="1920">')
    && /<meta property="og:image" content="[^"]*apercu-video[^"]*\.jpg">/.test(h) && h.includes('<meta property="og:image:width" content="1200">')
    && h.includes(`<link rel="canonical" href="${C.url}${chemin}">`) && existsSync(join(root, "assets/video", (chemin === "video/" ? "apercu-video" : "apercu-video-pro") + ".jpg")));
  check(`page ${chemin} : même CSP (media-src) et même en-tête / pied que les autres pages`, /media-src 'self'/.test(h) && h.includes('id="entete"') && h.includes('id="pied"'));
  check(`page ${chemin} : dans le sitemap`, lire("sitemap.xml").includes(`<loc>${C.url}${chemin}</loc>`));
}
check(`référencement : titre, description, canonique, JSON-LD valide (${pbSeo.slice(0, 3).join(", ")})`, !pbSeo.length);
check(`liens internes vers des fichiers existants (${pbLiens.slice(0, 3).join(" ; ")})`, !pbLiens.length);

// -- fiches
// 21/10/2026 : la 1re fiche attendue peut être un doublon fusionné (sans page) : prendre la 1re qui a une page
const f0 = attendues.find(f => aUnePage(f)) || attendues[0];
const s0 = lire(`fiche/${f0.id}/index.html`);
check("fiche : crédit OpenStreetMap (ODbL) et lien corriger", /OpenStreetMap/.test(s0) && /ODbL/.test(s0) && s0.includes("action=corriger"));
// 17/11/2026 (Ahmed) : plus AUCUN bouton « Retirer cette fiche » (un concurrent pouvait demander le retrait de la fiche d'un autre) ;
// un retrait n'est traité qu'après vérification auprès de l'établissement (À propos). Bloqué ici sur toutes les fiches et le formulaire.
// 17/11/2026 : compteur GoatCounter en « defer » APRÈS page.js (qui pose le préfixe du site) : en « async » il partait parfois avant,
// la visite était comptée « /fiche/… » sans préfixe et son lien dans les statistiques donnait « Page introuvable » sur clicvia.com.
check("compteur GoatCounter lancé APRÈS page.js (defer, préfixe du site toujours posé)", /data-goatcounter="[^"]+" defer src=/.test(lire("index.html")) && !/data-goatcounter="[^"]+" async/.test(lire("index.html")));
// 17/11/2026 (20 points d'Ahmed, règle commune § 58) : page 404 du site (qui cherche l'adresse avant de dire « introuvable ») et liens
// Confidentialité / Conditions d'utilisation (pages communes clicvia.com) dans le pied de TOUTES les pages (HTML) et dans le pied de page.js.
check("page 404 du site (404.html + 404.js qui cherche la page) et liens Confidentialité / Conditions dans le pied de toutes les pages",
  existsSync(join(root, "404.html")) && lire("404.html").includes(C.nom.fr.replace(/&/g, "&amp;")) && lire("404.html").includes('src="/404.js"') &&
  existsSync(join(root, "404.js")) && lire("404.js").includes("Recherche de la page") &&
  pages.every(p => { const h = lire(p); return h.includes('href="https://clicvia.com/confidentialite/"') && h.includes('href="https://clicvia.com/conditions/"'); }) &&
  /clicvia\.com\/ar\/confidentialite\//.test(lire("assets/page.js")) && /clicvia\.com\/ar\/conditions\//.test(lire("assets/page.js")));
check("aucun bouton ni choix « Retirer » (fiches + formulaire)", fichesPages.every(p => !/action=retirer|Retirer cette fiche/.test(lire(p))) && !/value="retirer"|Retirer une fiche/.test(lire("inscription/index.html")));
// doublons fusionnés par la construction (même nom à moins de 300 m) : une fiche sans page doit avoir un jumeau publié
const nomN = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, " ").trim();
const distM = (a, b) => Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 111000 * Math.cos(a.lat * Math.PI / 180));
// TEL.GOOGLE (19/12/2026, Ahmed) : fiche sans téléphone ni WhatsApp = bouton « Téléphone sur Google Maps » (recherche, aucune clé) ;
// fiche avec téléphone = pas de ce bouton ; jamais de clé Google (key=) dans une page
{ const sansTel = fichesPages.filter(p => !/data-clic="tel"/.test(lire(p)) && !/data-clic="whatsapp"/.test(lire(p))).slice(0, 200);
  const avecTel = fichesPages.filter(p => /data-clic="tel"/.test(lire(p))).slice(0, 200);
  check("fiche sans téléphone : bouton « Téléphone sur Google Maps » (recherche Google Maps, sans clé) ; fiche avec téléphone : pas de ce bouton",
    sansTel.every(p => /<a class="btn clair" href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=[^"]+" rel="noopener nofollow" data-clic="telgoogle">/.test(lire(p)))
    && avecTel.every(p => !/data-clic="telgoogle"/.test(lire(p)))
    && fichesPages.slice(0, 400).every(p => !/maps[^"]*[?&](amp;)?key=/.test(lire(p)))); }
// 09/12/2026 (Ahmed) : CHAQUE fiche a un bouton Itinéraire vers Google Maps (coordonnées, ou adresse si pas de coordonnées) ; plus jamais openstreetmap.org/directions
check("chaque fiche : bouton Itinéraire vers Google Maps (même sans coordonnées), jamais openstreetmap.org/directions",
  fichesPages.every(p => { const s = lire(p); return /data-clic="itineraire"/.test(s) && /href="https:\/\/www\.google\.com\/maps\/(dir|search)\/\?api=1&amp;|href="https:\/\/www\.google\.com\/maps\/(dir|search)\/\?api=1&/.test(s) && !s.includes("openstreetmap.org/directions"); }));
const publiees = [...osm, ...manuels, ...inscrits, ...importes].filter(aUnePage);
const avecPage = attendues.filter(aUnePage);
const sansPage = attPage.filter(f => !aUnePage(f));
check(`fiches sans page (A.11) : aucune fiche de registre sans téléphone n'a de page, chacune a sa carte dans la liste (${nbSP} / au plus ${attSP.length})`,
  attSP.every(f => !aUnePage(f)) && nbSP <= attSP.length && nbSP >= attSP.length * 0.8 && (PREF_SP.length || nbSP === 0));
if (attSP.length) {
  const ex = [lire("index.html"), ...(existsSync(join(root, "assets/liste")) ? readdirSync(join(root, "assets/liste")).filter(n => /^c\d+\.json$/.test(n)).map(n => JSON.parse(lire(`assets/liste/${n}`)).join("\n")) : [])]
    .join("\n").match(/<div class="fiche-carte sans-page"[\s\S]*?<\/div>/);
  check("fiches sans page : la carte n'est pas un lien vers une page, montre la source, un bouton Itinéraire Google Maps et « Ajoutez votre téléphone » (formulaire avec la fiche)",
    !!ex && !/href="[^"]*fiche\//.test(ex[0]) && /fc-source/.test(ex[0]) && /data-clic="itineraire"/.test(ex[0]) && /href="https:\/\/www\.google\.com\/maps\/(dir|search)\//.test(ex[0])
    && /inscription\/\?fiche=[^"&]+&amp;nom=/.test(ex[0]));
  // une fiche de registre avec un téléphone a sa page (dès que le téléphone arrive)
  const avecTel = attendues.filter(f => PREF_SP.some(p => String(f.id).startsWith(p)) && (f.tel || f.whatsapp));
  check("fiches sans page : une fiche du même registre AVEC téléphone a bien sa page", avecTel.filter(aUnePage).length >= avecTel.length * 0.8);
}
check("fiche : toute fiche sans page est un doublon fusionné (même nom à moins de 300 m d'une fiche publiée)", sansPage.every(f => f.lat && publiees.some(g => g.lat && nomN(g.nom) === nomN(f.nom) && distM(g, f) < 300)));
check("fiche : téléphone en lien tel:+216 et WhatsApp seulement pour un portable", avecPage.filter(f => f.tel).every(f => { const s = lire(`fiche/${f.id}/index.html`); return s.includes(`tel:+216${f.tel}`) && (s.includes(`wa.me/216${f.tel}`) === /^[2459]/.test(f.tel)); }));
// 21/10/2026 (Ahmed : « ajouter leur site web ou bien Facebook et leur adresse ») : carte de la liste = adresse + site / Facebook ;
// fiche = lien Facebook cliquable (seulement une vraie adresse facebook.com)
{ const avecAdr = avecPage.find(f => f.adresse), avecFb = [...osm, ...manuels, ...inscrits, ...importes].filter(aUnePage).find(f => f.facebook);
  const acc = lire("index.html") + (avecAdr ? lire(`gouvernorat/${avecAdr.gouvernorat}/index.html`) : "");
  check("carte de la liste : adresse et site / Facebook affichés quand la fiche les a ; fiche : lien Facebook",
    (!avecAdr || acc.includes(`<span class="fc-adresse">`)) && (!avecFb || lire(`fiche/${avecFb.id}/index.html`).includes(`href="${avecFb.facebook.replace(/&/g, "&amp;")}"`))); }
// 22/10/2026 (Ahmed : « faire pareil pour les autres professions [...] et pour chaque métier que le robot va ajouter ») :
// chaque métier a l'ORGANISME de sa profession (ordre, chambre, fédération, administration) dans metiers[].liens avec "organisme": true,
// ou, si aucun site officiel vérifiable n'existe, "organisme_aucun": "JJ/MM/AAAA : raison" (la recherche a été faite).
{
  const sansOrg = C.metiers.filter(m => !(m.liens || []).some(l => l.organisme && /^https:\/\//.test(l.url) && l.fr && /[؀-ۿ]/.test(l.ar || "")) && !/^\d\d\/\d\d\/20\d\d : ./.test(m.organisme_aucun || ""));
  check(`organisme de la profession cherché pour chaque métier (lien "organisme": true, ou "organisme_aucun": "date : raison") ${sansOrg.map(m => m.id).join(" ")}`, !sansOrg.length);
  const orgs = C.metiers.flatMap(m => (m.liens || []).filter(l => l.organisme).map(l => [m.id, l.url]));
  // 10/12/2026 : un métier sans aucune fiche publiée n'a pas de page (elle viendra avec la 1re fiche) : contrôlé seulement s'il a sa page
  check("organismes affichés : sur la page du métier, ou sur l'accueil d'un annuaire à un seul métier", orgs.filter(([id]) => C.metiers.length === 1 || existsSync(join(root, `metier/${id}/index.html`))).every(([id, u]) => lire(C.metiers.length === 1 ? "index.html" : `metier/${id}/index.html`).includes(`href="${u.replace(/&/g, "&amp;")}"`)));
}
// 21/10/2026 (Ahmed : « dans la page des agences ajoute aussi GPAI.tn ») : liens « Voir aussi » d'un métier (config.json : metiers[].liens)
{ const mL = C.metiers.find(m => (m.liens || []).length && parMetierPage(m.id));
  check("page d'un métier : liens « Voir aussi » du réglage (ex. GPAI pour les agences immobilières)",
    !mL || [...mL.liens, ...(mL.listes || []).flatMap(x => x.liens)].every(l => lire(`metier/${mL.id}/index.html`).includes(`href="${l.url}"`))); }
// 23/10/2026 (Ahmed) : bouton de RETOUR vers un de nos sites (agences -> Immobilier Tunisie by IA) ; ?q= / ?g= d'un lien lus par la page
{ const mR = C.metiers.filter(m => m.retour && parMetierPage(m.id));
  check("page d'un métier : bouton de retour (config metiers[].retour) en haut de la page du métier ET de ses gouvernorats",
    mR.every(m => { const pg = [`metier/${m.id}/index.html`, ...readdirSync(join(root, `metier/${m.id}`)).filter(x => existsSync(join(root, `metier/${m.id}/${x}/index.html`)) && !RETIREES.has(`metier/${m.id}/${x}/index.html`)).map(x => `metier/${m.id}/${x}/index.html`)];
      return pg.every(p => new RegExp(`class="lien-retour" href="${m.retour.url.replace(/[.\/]/g, "\\$&")}"`).test(lire(p))); }));
  const aj = lire("assets/annuaire.js");
  check("recherche : un lien ?q=<texte>&g=<gouvernorat> (venu de l'Immobilier) remplit la recherche et filtre le gouvernorat",
    /depart\.get\("q"\)/.test(aj) && /gLien/.test(aj)); }
check("fiche : JSON-LD du bon type (" + (C.schema || "LocalBusiness") + ")", s0.includes(`"@type":"${C.schema || "LocalBusiness"}"`));
check("« gratuit » dans le titre ou la description de l'accueil et des gouvernorats", [lire("index.html"), lire("gouvernorat/tunis/index.html")].every(s => /<title>[^<]*gratuit|name="description" content="[^"]*gratuit/i.test(s)));
check("à propos : sources OpenStreetMap / ODbL, retrait, statistiques sans cookies", /ODbL/.test(lire("a-propos/index.html")) && /retrait/i.test(lire("a-propos/index.html")) && /GoatCounter/.test(lire("a-propos/index.html")));
check("inscriptions : formulaire de demande (ajout / correction), envoi Formspree, mention des données", /value="corriger"/.test(lire("inscription/index.html")) && lire("inscription/index.html").includes(C.formspree) && /ne sont pas publiées/.test(lire("inscription/index.html")));

// -- checklist visuelle obligatoire (règle d'Ahmed du 05/10/2026 : aucun site « basique »)
const P = C.photo || {};
check("photo du bandeau : fichier présent (≤ 200 Ko) ; § 97 : ligne « Photos : Wikimedia Commons » en bas de l'accueil (lien a-propos/), crédit complet (licence) sur a-propos/",
  !!P.fichier && existsSync(join(root, P.fichier)) && statSync(join(root, P.fichier)).size <= 200 * 1024 && P.auteur && P.licence && P.licence_url && /commons\.wikimedia\.org/.test(P.source || "") &&
  lire("index.html").includes(P.fichier) && /class="credit-bas"[^]*?Wikimedia Commons[^]*?href="a-propos\/"/.test(lire("index.html")) && lire("a-propos/index.html").includes(P.licence));
check("image en couleur pour chaque métier (assets/metiers/<id>.svg), affichée sur les fiches",
  C.metiers.every(m => existsSync(join(root, "assets/metiers", m.id + ".svg")) && /<svg[\s\S]*viewBox/.test(lire("assets/metiers/" + m.id + ".svg"))) && s0.includes("assets/metiers/" + f0.metier + ".svg"));
if (C.categories) {
  const ids = C.categories.flatMap(k => k.metiers);
  check(`catégories de métiers : chaque métier dans UNE seule catégorie (${C.categories.length} catégories, ${C.metiers.length} métiers), noms FR + AR`,
    C.metiers.every(m => ids.filter(i => i === m.id).length === 1) && ids.every(i => C.metiers.some(m => m.id === i)) &&
    C.categories.every(k => k.id && k.fr && /[؀-ۿ]/.test(k.ar || "") && k.metiers.length));
  check("catégories de métiers : liste « Catégorie » dans la barre de filtres de l'accueil (08/12/2026)", ((lire("index.html").match(/<select id="choix-cat"[^>]*>[\s\S]*?<\/select>/) || [""])[0].match(/<option value="[^"]+" data-ar=/g) || []).length >= 2);
}
const photosM = C.metiers.filter(m => m.photo);
// règle d'Ahmed : une vraie photo par métier (oubli relevé le 09/10/2026 : architecte, déménagement, aluminium sans photo)
check(`chaque métier a sa vraie photo (tools/photo_metier.py) ${C.metiers.filter(m => !m.photo).map(m => m.id).join(" ")}`, photosM.length === C.metiers.length);
check(`photos réelles par métier (${photosM.length}/${C.metiers.length}) : fichier ≤ 160 Ko, licence complète, crédit sur À propos, affichée sur la tuile du métier et les fiches`,
  photosM.every(m => existsSync(join(root, m.photo.fichier)) && statSync(join(root, m.photo.fichier)).size <= 160 * 1024 && m.photo.auteur && m.photo.licence && m.photo.licence_url && /commons\.wikimedia\.org/.test(m.photo.source || "") &&
    lire("a-propos/index.html").includes(m.photo.source.replace(/&/g, "&amp;")) && (C.metiers.length === 1 || !lire("index.html").includes(`class="metier avec-photo" href="metier/${m.id}/" data-m="${m.id}"`) && !lire("index.html").includes(`class="metier" href="metier/${m.id}/" data-m="${m.id}"`) || lire("index.html").includes(`src="${m.photo.fichier}"`))) &&
  lire("a-propos/index.html").includes("Crédits des photos"));
check("image d'aperçu WhatsApp : fichier JPEG < 250 Ko déclaré dans les pages",
  !!C.og_image && existsSync(join(root, "assets", C.og_image)) && statSync(join(root, "assets", C.og_image)).size < 250 * 1024 && lire("index.html").includes("assets/" + C.og_image));

check("carte de la Tunisie EN HAUT (bandeau) : accueil (24 bulles cliquables) et page de gouvernorat (le sien en surbrillance)", /class="hero-carte"/.test(lire("index.html")) && /class="hero-carte petite"/.test(lire("gouvernorat/sfax/index.html")) &&
  (lire("index.html").match(/class="tn-b[^"]*" data-gouv=/g) || []).length === 24 && lire("index.html").includes('href="gouvernorat/tunis/" class="tn-b') &&
  /class="tn-b[^"]*actif[^"]*" data-gouv="sfax"/.test(lire("gouvernorat/sfax/index.html")));

// -- consigne sécurité commune
const rob = lire("robots.txt");
check("robots.txt : tous les robots d'IA et aspirateurs de la consigne refusés, moteurs de recherche autorisés",
  ["GPTBot", "ClaudeBot", "Claude-Web", "anthropic-ai", "CCBot", "Google-Extended", "Applebot-Extended", "Bytespider", "Amazonbot", "Meta-ExternalAgent", "FacebookBot", "Diffbot", "Omgilibot", "cohere-ai", "ImagesiftBot", "HTTrack", "WebCopier", "WebZIP", "Offline Explorer", "wget", "SiteSnagger"].every(b => rob.includes("User-agent: " + b + "\nDisallow: /")) && !rob.includes("User-agent: Googlebot\nDisallow"));
check("anti-copie : meta noai sur chaque page, script de protection (copie, clic droit), listes protégées", pages.every(p => /content="(noindex, follow, )?noai, noimageai"/.test(lire(p))) && /addEventListener\("copy"/.test(lire("assets/page.js")) && /contextmenu/.test(lire("assets/page.js")) && lire("index.html").includes('class="liste protege"'));
const SECRETS = /(AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}|[0-9a-z._%+-]+@(yahoo|gmail|hotmail|outlook)\.[a-z]+)/i;
check("aucun secret ni adresse e-mail privée dans le site", ![...pages, "config.json", "assets/page.js", "assets/annuaire.js", "assets/conf.js"].some(f => SECRETS.test(lire(f))));

check("Votre avis : e-mail obligatoire (15/10/2026) et confirmation dans la carte (avis-merci)", /<input type="email" id="avis-email" name="email" maxlength="200" autocomplete="email" required>/.test(lire("index.html"))
  && /obligatoire, pour vous répondre/.test(lire("index.html")) && /function merciAvis\(/.test(lire("assets/annuaire.js")) && /Merci ! Votre avis a bien été envoyé/.test(lire("assets/annuaire.js")));
// § 86 MESSAGES.SITE (20/12/2026) : « Votre avis » -> adresse de l'annuaire (pros@, entreprises@) par le service d'e-mails, Formspree en secours
{ const AVEC = ["professionnels-tunisie", "entreprises-tunisie", "auto-ecoles-tunisie", "avocats-notaires-tunisie", "comptables-tunisie", "mariage-tunisie"].includes(C.id), js = lire("assets/annuaire.js"), acc = lire("index.html");
  check(`§ 86 : « Votre avis » ${AVEC ? "envoyé d'abord à l'adresse de l'annuaire (service d'e-mails), Formspree en secours" : "reste sur Formspree (pas encore d'adresse propre)"}`,
    lire("assets/conf.js").includes(`"messages":${AVEC}`) && /api-email\.clicvia\.com\/message/.test(js) && /if \(!rep \|\| !rep\.ok\) rep = await fetch\(f\.action/.test(js)
    && /connect-src[^;"]*https:\/\/api-email\.clicvia\.com/.test(acc)); }
check("arabe : le champ anti-robot des formulaires garde 1 px de large (sinon la page arabe est décalée à droite)", /\.formulaire input\.piege[^}]*width:1px/.test(lire("assets/style.css")));
// DESIGN.1 (05/12/2026, règle § 77) : liens du pied de page et « Voir aussi » assez hauts pour le doigt (contrôle commun D6 : 24 px au moins)
{ const css = lire("assets/style.css").replace(/\/\*[\s\S]*?\*\//g, "");
  check("DESIGN.1 : liens du pied de page à 44 px à toucher (ils faisaient 22 px)", /footer nav a\{[^}]*min-height:44px[^}]*display:inline-flex/.test(css));
  check("DESIGN.1 : liens « Voir aussi » d'au moins 24 px à toucher", /\.voir-aussi li a\{[^}]*display:inline-block[^}]*min-height:(2[4-9]|[3-9]\d)px/.test(css)); }
// clicvia-ds (§ 91, lot 1 du 15/12/2026) + mode sombre (§ 65) : design system commun chargé AVANT style.css, police hébergée dans le site
// (plus de Google Fonts : page + CSP), <html class="ds">, couleur d'identité --p + version sombre, pied signé Clicvia, sélecteur de langue commun
{ const acc = lire("index.html"), ar = existsSync(join(root, "ar/index.html")) ? lire("ar/index.html") : acc, css = lire("assets/style.css").replace(/\/\*[\s\S]*?\*\//g, ""),
    coul = lire("assets/couleurs.css"), pjs = lire("assets/page.js");
  check("clicvia-ds (§ 91) : module chargé avant style.css, <html class=\"ds\">, police hébergée (aucun Google Fonts, CSP font-src 'self')",
    /<link rel="stylesheet" href="[^"]*assets\/clicvia-ds\/clicvia-ds\.css\?v=\w+">\n<link rel="stylesheet" href="[^"]*assets\/style\.css/.test(acc) && /<html [^>]*class="ds"/.test(acc)
    && ![acc, ar].some(h => /fonts\.(googleapis|gstatic)\.com/.test(h)) && /font-src 'self'/.test(acc)
    && ["clicvia-ds.css", "fonts/figtree-latin.woff2", "fonts/noto-kufi-arabic.woff2"].every(f => existsSync(join(root, "assets/clicvia-ds", f))));
  check("clicvia-ds (§ 91) : la page arabe précharge Noto Kufi Arabic, la page française Figtree", /figtree-latin\.woff2" as="font"/.test(acc) && (ar === acc || /noto-kufi-arabic\.woff2" as="font"/.test(ar)));
  check("mode sombre (§ 65) : couleurs.css a une version sombre de --p (claire) et un texte foncé sur bouton ; meta color-scheme",
    /--p:#[0-9A-Fa-f]{6}/.test(coul) && /prefers-color-scheme:dark\)\{:root\{--p:#[0-9A-F]{6}[^}]*--sur-p:#0A111A/.test(coul) && /<meta name="color-scheme" content="light dark">/.test(acc));
  check("mode sombre (§ 65) : plus aucune surface blanche fixe dans style.css (jetons --carte / --ds-*), polices du module",
    !/background:#fff\b/i.test(css.replace(/@media \(prefers-color-scheme:dark\)\{[\s\S]*?\n\}/g, "")) && !/"Noto Kufi Arabic"|Figtree,/.test(css));
  check("clicvia-ds (§ 91) : pied signé Clicvia (.ds-pied / .ds-signature) et sélecteur de langue commun (.ds-langues)",
    /class="ds-signature"/.test(pjs) && /class="ds-langues"/.test(pjs) && /<footer id="pied" class="ds-pied">/.test(acc));
  // 21/12/2026 (§ 100) : bouton sombre/clair chargé, placé dans la rangée des boutons (sinon « header nav » = le sélecteur de langue :
  // bouton glissé entre « ع » et le bord, espaces inégaux, 6 annuaires rouges) ; version ?v= suit aussi theme.js
  check("§ 100 : theme.js chargé, bouton placé dans .entete-boutons (data-theme-place), jamais dans le sélecteur de langue",
    /assets\/clicvia-ds\/theme\.js\?v=/.test(acc) && existsSync(join(root, "assets/clicvia-ds/theme.js"))
    && /class="entete-boutons" data-theme-place>/.test(pjs)); }
check("un élément caché (attribut hidden) reste toujours caché, même avec un style d'affichage", /\[hidden\]\{display:none!important\}/.test(lire("assets/style.css")));
// 08/12/2026 (Ahmed : « au lieu de ces boutons, un filtre ; la recherche en haut ») : UNE barre de filtres titrée en haut de la liste,
// plus aucune rangée de boutons de métier ou de catégorie ; chaque choix de la liste « Métier » / « Catégorie » a au moins une fiche.
check("filtres : barre unique en haut (Rechercher + Gouvernorat sur l'accueil), plus de boutons de catégorie ni de métier",
  pages.filter(p => p === "index.html" || p.startsWith("gouvernorat/") || p.startsWith("metier/")).every(p => { const h = lire(p);
    return !/class="(puce|cat|cats)"/.test(h) && (!h.includes('id="liste"') || (h.indexOf('id="filtres"') > 0 && h.indexOf('id="filtres"') < h.indexOf('id="liste"') && /class="champ-titre"/.test(h) && h.includes('id="pages"'))); })
  && lire("index.html").includes('id="choix-g"'));
check("filtres : chaque choix « Métier » d'une page de gouvernorat a au moins une fiche (jamais un choix à 0 résultat)",
  pages.filter(p => p.startsWith("gouvernorat/")).every(p => { const h = listeComplete(lire, p), sel = (h.match(/<select id="choix-m"[^>]*>[\s\S]*?<\/select>/) || [""])[0];
    return [...sel.matchAll(/<option value="([^"]+)"/g)].every(m => new RegExp(`class="fiche-carte[^"]*"[^>]*data-m="${m[1]}"`).test(h)); }));
if (C.metiers.length > 1 && !(C.categories || []).length) check("filtres : page de gouvernorat avec plusieurs métiers -> liste « Métier » ; aucune liste « Par métier » en double",
  pages.filter(p => /^gouvernorat\/[^/]+\/index\.html$/.test(p)).every(p => { const h = listeComplete(lire, p), ms = new Set([...h.matchAll(/class="fiche-carte[^"]*"[^>]*data-m="([^"]+)"/g)].map(m => m[1]));
    return ms.size < 2 || h.includes('id="choix-m"'); }) && !/>Par métier</.test(lire("index.html")));
check("lien vedette vers notre site partenaire EN HAUT (bandeau de l'accueil et des gouvernorats), avec son logo", (C.liens || []).filter(l => l.vedette).every(l => { const a = lire("index.html"), g = lire("gouvernorat/tunis/index.html"); return a.indexOf('class="lien-vedette"') > 0 && a.indexOf('class="lien-vedette"') < a.indexOf("</section>") && g.includes('class="lien-vedette"') && (!l.logo || (existsSync(join(root, l.logo)) && a.includes(l.logo))); }));
check("liens vers nos autres sites : encadré « Gratuit aussi sur nos sites » sur l'accueil, clic compté", !C.liens || !C.liens.length || (/Gratuit aussi sur nos sites/.test(lire("index.html")) && C.liens.every(l => lire("index.html").includes(`href="${lienLangue(l.url, "fr")}" data-lien=`) && lire("ar/index.html").includes(`href="${lienLangue(l.url, "ar")}" data-lien=`))));   // § 73 : adresse de la langue de la page
check("arabe : aucun élément placé loin hors de l'écran (sinon la page arabe s'affiche blanche sur téléphone)", !/(left|right)\s*:\s*-\d{3,}px/.test(lire("assets/style.css")));
check("doublons : pas deux fiches au même nom à moins de 300 m", (() => {
  const L = fichesPages.map(p => { const m = lire(p).match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/); try { return JSON.parse(m[1]); } catch { return null; } }).filter(x => x && x.geo);
  for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
    const A = L[a], B = L[b];
    if (A.name.toLowerCase().trim() !== B.name.toLowerCase().trim()) continue;
    const d = Math.hypot((A.geo.latitude - B.geo.latitude) * 111000, (A.geo.longitude - B.geo.longitude) * 111000 * Math.cos(A.geo.latitude * Math.PI / 180));
    if (d < 300) return false;
  }
  return true; })());

// -- fichiers du site
const man = JSON.parse(lire("manifest.webmanifest"));
check("manifeste : id unique du site, icônes présentes", man.id === BASE && man.icons.every(i => existsSync(join(root, i.src))) && existsSync(join(root, "assets/icons/apple-touch-icon.png")) && existsSync(join(root, "assets/logo.svg")));
const sm = lire("sitemap.xml");
const estNoindex = p => /<meta name="robots" content="noindex/.test(lire(p));
/* GOOGLE.SORTI (18/12/2026, § 72 point 4) : plan du site RÉDUIT = accueil, chiffres, carte, gouvernorats, métiers (≥ 3 fiches), pages
   fixes ; JAMAIS une fiche, une page métier × gouvernorat ni une page en noindex ; toute page du plan existe ; fiche maigre (sans
   téléphone, WhatsApp, Pro ni vérification) en « noindex, follow » ; lastmod honnête gardé dans donnees/lastmod.json.
   Vérifié par sabotage le 18/12 (fiche remise dans le plan / fiche maigre sans noindex = rouge). */
{
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replace(C.url, ""));
  check(`plan du site RÉDUIT (${locs.length} adresses) : ni fiche, ni métier × gouvernorat, au plus 400 adresses`,
    locs.length >= 2 && locs.length <= 400 && !locs.some(l => /^(ar\/)?fiche\//.test(l) || /^(ar\/)?metier\/[^/]+\/[^/]+\//.test(l)));
  check("plan du site : chaque adresse existe, aucune en noindex, l'accueil et les gouvernorats y sont",
    locs.every(l => existsSync(join(root, l, "index.html")) && !/<meta name="robots" content="noindex/.test(lire(l + "index.html")))
    && locs.includes("") && locs.some(l => l.startsWith("gouvernorat/")));
  const maigres = pages.filter(p => p.startsWith("fiche/") && !lire(p).includes('href="tel:') && !lire(p).includes('data-clic="whatsapp"') && !/class="badge (pro|verifiee)"/.test(lire(p)));
  check(`fiches maigres (${maigres.length}) : toutes en « noindex, follow »`, maigres.every(p => lire(p).includes('<meta name="robots" content="noindex, follow, noai, noimageai">')));
  check("fiches avec téléphone : jamais en noindex", pages.filter(p => p.startsWith("fiche/") && lire(p).includes('href="tel:')).every(p => !estNoindex(p)));
  check("lastmod honnête : mémoire donnees/lastmod.json pour chaque page du plan", existsSync(join(root, "donnees/lastmod.json"))
    && locs.filter(l => !/^(ar|video)/.test(l)).every(l => JSON.parse(lire("donnees/lastmod.json"))[l]));
}
/* UNE ADRESSE PAR LANGUE (A.9 d'Ahmed, 11/12/2026 ; règles communes § 73 et § 73.6 ; contrôle complet points 11 et 16) :
   accueil, gouvernorats, métiers, métiers × gouvernorat = page française + page arabe ar/ ; chaque page une seule langue, textes cachés
   compris ; vrai <a hreflang> sans script ; content-language ; titres <= 60 (70 en arabe) sans « … », descriptions <= 155 ; plan xhtml:link ;
   la page arabe réutilise les index et paquets de cartes de la page française (aucune copie). */
{
  const DBL = pages.filter(p => p === "index.html" || p === "chiffres/index.html" || p === "carte/index.html" || /^(gouvernorat|metier)\//.test(p));
  const AR = /[\u0600-\u06ff]/, LAT = /[A-Za-zÀ-ÿ]{3,}/g, MARQUES = /^(Pro|WhatsApp|Clicvia|OpenStreetMap|Facebook|Google|[A-Z]{2,6})$/;   // sigles (OBD, CNAM, BIAT) admis
  const caches = h => [...h.matchAll(/<title>([^<]*)<\/title>|<meta (?:name|property)="(?:description|og:title|og:description|og:site_name|apple-mobile-web-app-title)" content="([^"]*)"|\s(?:aria-label|alt|title|placeholder)="([^"]*)"|<optgroup label="([^"]*)"/g)].map(m => m[1] || m[2] || m[3] || m[4] || "");
  const titreDe = h => ((h.match(/<title>([^<]*)<\/title>/) || [])[1] || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const descDe = h => ((h.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  const pb = [];
  for (const p of DBL) {
    const ch = p.replace(/index\.html$/, ""), fr = lire(p), ap = "ar/" + p;
    if (!existsSync(join(root, ap))) { pb.push(`${ap} absente`); continue; }
    const ar = lire(ap), ufr = C.url + ch, uar = C.url + "ar/" + ch;
    const alt = h => h.includes(`<link rel="alternate" hreflang="fr" href="${ufr}">`) && h.includes(`<link rel="alternate" hreflang="ar" href="${uar}">`) && h.includes(`<link rel="alternate" hreflang="x-default" href="${ufr}">`);
    if (!/<html [^>]*lang="fr" dir="ltr"/.test(fr) || !fr.includes('<meta http-equiv="content-language" content="fr">') || !alt(fr)) pb.push(`${p} : lang / content-language / alternate`);
    if (!/<html [^>]*lang="ar" dir="rtl"/.test(ar) || !ar.includes('<meta http-equiv="content-language" content="ar">') || !alt(ar) || !ar.includes(`<link rel="canonical" href="${uar}">`)) pb.push(`${ap} : lang / content-language / alternate / canonique`);
    if (!fr.includes(`<a href="${BASE}ar/${ch}" hreflang="ar"`) || !ar.includes(`<a href="${BASE}${ch}" hreflang="fr"`)) pb.push(`${p} : lien <a hreflang> sans script vers l'autre langue`);
    if (/data-l="ar"/.test(fr) || caches(fr).some(t => AR.test(t))) pb.push(`${p} : arabe dans la page française (${caches(fr).find(t => AR.test(t)) || "data-l"})`);
    const latin = t => (t.match(LAT) || []).filter(x => !MARQUES.test(x));
    if (/data-l="fr"/.test(ar) || caches(ar).some(t => latin(t).length)) pb.push(`${ap} : français dans la page arabe (${caches(ar).find(t => latin(t).length) || "data-l"})`);
    const [tf, ta] = [titreDe(fr), titreDe(ar)];
    if (tf.length > 60 || ta.length > 70 || /…|\.\.\./.test(tf + ta) || descDe(fr).length > 155 || descDe(ar).length > 155 || descDe(fr).length < 40 || descDe(ar).length < 40) pb.push(`${p} : titre ${tf.length} / ${ta.length}, description ${descDe(fr).length} / ${descDe(ar).length}`);
    // aucune copie : la page arabe lit les index et paquets de la page française (adresse absolue)
    const rf = (fr.match(/data-reste="([^"?]+)/) || [])[1], ra = (ar.match(/data-reste="([^"?]+)/) || [])[1];
    if (rf && ra !== new URL(rf, ufr).pathname) pb.push(`${ap} : index de liste ${ra} ≠ celui de la page française`);
    const blocs = [ufr, uar].map(u => (sm.match(new RegExp(`<url><loc>${u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</loc>[^\n]*`)) || [""])[0]);
    if (sm.includes(`<loc>${ufr}</loc>`) && (!sm.includes('xmlns:xhtml="http://www.w3.org/1999/xhtml"') || !blocs.every(b => b.includes(`hreflang="fr" href="${ufr}"`) && b.includes(`hreflang="ar" href="${uar}"`) && b.includes('hreflang="x-default"')))) pb.push(`${p} : plan du site sans xhtml:link fr / ar / x-default`);   // seulement les pages du plan RÉDUIT (§ 72)
    if (pb.length > 8) break;
  }
  check(`une adresse par langue : ${DBL.length} pages françaises + ${pagesAr.length} pages arabes ar/, une seule langue chacune (textes cachés compris), <a hreflang> sans script, content-language, titres et descriptions courts, plan xhtml:link (${pb.slice(0, 4).join(" ; ")})`,
    DBL.length > 0 && pagesAr.length === DBL.length && !pb.length);
  // pages restées bilingues (fiches, inscription…) : content-language, titre <= 60 sans « … », description <= 155, aucune marque de langue oubliée
  const reste = pages.filter(p => !DBL.includes(p)).filter(p => { const h = lire(p), t = titreDe(h);
    return !h.includes('<meta http-equiv="content-language" content="fr">') || t.length > 60 || /…/.test(t) || descDe(h).length > 155; });
  check(`autres pages : content-language, titre <= 60 sans « … », description <= 155 (${reste.slice(0, 3).join(", ")})`, !reste.length);
  // § 77.7 (21/12/2026) : les listes pour nos plateformes restent PRIVÉES : aucun dossier relais/ ni tools/relais.json dans le site public
  check("aucune liste de plateforme publiée (§ 77.7)", !existsSync(join(root, "relais")) && !existsSync(join(root, "tools/relais.json")));
  // § 73.7 (21/12/2026, défaut lien-pros-langue) : une page arabe ne mène jamais à un AUTRE annuaire en français (recherches ?s= comprises)
  const annu = /href="https:\/\/(?:pros|entreprises|auto-ecoles|avocats|comptables|mariage)\.clicvia\.com\/(?!ar\/)(?:\?|metier\/|gouvernorat\/|")/;
  const arFr = pagesAr.filter(p => annu.test(lire(p).replace(new RegExp(`href="${String(C.url || "-").replace(/[.\/]/g, "\\$&")}`, "g"), "")));
  check(`pages arabes : liens vers nos autres annuaires en arabe (§ 73.7) ${arFr.slice(0, 2).join(", ")}`, !arFr.length
    && lienLangue("https://entreprises.clicvia.com/?s=a.b", "ar") === "https://entreprises.clicvia.com/ar/?s=a.b");
  check("aucune marque de langue oubliée (\\u2063, <!--LANGUES-…-->) dans les pages", ![...pages, ...pagesAr].some(p => /\u2063|\u2064|<!--LANGUES-/.test(lire(p))));
  // sabotage : l'outil de découpe ne laisse jamais l'autre langue
  check("outil de découpe (tools/langues.mjs) : spans imbriqués, marques et réécriture des liens", (() => {
    const h = '<html translate="no" lang="fr" dir="ltr" data-racine="../../"><head><meta charset="utf-8"><title>\u2063Bonjour\u2064مرحبا\u2063</title><link rel="canonical" href="https://x.clicvia.com/gouvernorat/tunis/">\n<!--LANGUES-HEAD--></head><body><header id="entete"></header>\n<!--LANGUES-LIEN--><p><span data-l="fr">A <span class="n">1</span></span><span data-l="ar">ب <span class="n">1</span></span></p><a href="../../metier/x/">m</a><a href="../../fiche/y/">f</a><a href="#z">z</a></body></html>';
    const v = versionsTest(h, "gouvernorat/tunis/", { urlSite: "https://x.clicvia.com/", base: "/", doubles: new Set(["gouvernorat/tunis/", "metier/x/"]) });
    return v.fr.includes("<title>Bonjour</title>") && !AR.test(v.fr.replace(/<a href="\/ar\/gouvernorat\/tunis\/"[^<]*<\/a>/, "").replace(/<link[^>]*>/g, ""))
      && v.ar.includes("<title>مرحبا</title>") && !/>A </.test(v.ar) && v.ar.includes('href="/ar/metier/x/"') && v.ar.includes('href="/fiche/y/"') && v.ar.includes('href="/ar/gouvernorat/tunis/#z"')
      && v.ar.includes('<base href="/gouvernorat/tunis/">') && v.ar.includes('<a href="/gouvernorat/tunis/" hreflang="fr"');
  })());
}
// § 73 (16/12/2026, robot liens-sites) : un lien vers un AUTRE de nos sites = même langue que la page (Documents : français sous /fr/,
// arabe à la racine ; les autres : arabe sous /ar/) ; § 90 : jamais un data-lien vide (clic « lien-site/ » sans nom)
{
  const ICI = new URL(C.url).host, mal = [], vides = [];
  for (const p of [...pages, ...pagesAr]) {
    const h = lire(p), l = (h.match(/<html[^>]*\blang="(fr|ar)"/) || [])[1] || "fr";
    for (const m of h.matchAll(/<a\b[^>]*?\shref="(https:\/\/[^"]+)"/g)) if (lienLangue(m[1], l, ICI) !== m[1]) mal.push(`${p} -> ${m[1]}`);
    if (/\sdata-lien=""/.test(h)) vides.push(p);
  }
  check(`§ 73 : liens vers nos autres sites dans la langue de la page (${mal.length} : ${mal.slice(0, 3).join(" ; ")})`, !mal.length);
  check(`§ 90 : aucun data-lien vide (${vides.slice(0, 3).join(", ")})`, !vides.length);
  { const ins0 = lire("inscription/index.html"), m = [...((ins0.match(/<p class="note liens-pros">([\s\S]*?)<\/p>/) || [])[1] || "").matchAll(/<a href="([^"]+)" data-href-ar="([^"]+)"[^>]*data-lien="([^"]*)"/g)];
    check("page Professionnels : ligne « Gratuit aussi pour votre activité » (4 liens, adresse FR dans href, arabe dans data-href-ar, clics nommés <annuaire>-<site>…)",
      m.length === 4 && m.every(x => lienLangue(x[1], "fr") === x[1] && lienLangue(x[2], "ar") === x[2] && x[1] !== x[2] && /^[a-z-]+-(documents|comptes|outils)(-[a-z0-9-]+)?$/.test(x[3]))
      && /a\[data-href-ar\]/.test(lire("assets/page.js"))); }
  check("§ 73 : lienLangue (Documents /fr/, autres /ar/, annuaires : pages doubles seulement, même site et adresse inconnue inchangés)",
    lienLangue("https://documents.clicvia.com/divorce/", "fr") === "https://documents.clicvia.com/fr/divorce/"
    && lienLangue("https://documents.clicvia.com/fr/divorce/", "ar") === "https://documents.clicvia.com/divorce/"
    && lienLangue("https://clicvia.com/conditions/", "ar") === "https://clicvia.com/ar/conditions/"
    && lienLangue("https://code.clicvia.com/ar/examen/", "fr") === "https://code.clicvia.com/examen/"
    && lienLangue("https://avocats.clicvia.com/", "ar") === "https://avocats.clicvia.com/ar/"
    && lienLangue("https://avocats.clicvia.com/fiche/x/", "ar") === "https://avocats.clicvia.com/fiche/x/"
    && lienLangue("https://visa.clicvia.com/", "ar") === "https://visa.clicvia.com/"
    && lienLangue("https://clicvia.com/", "ar", "clicvia.com") === "https://clicvia.com/"
    && lienLangue("https://www.osm.org/", "ar") === "https://www.osm.org/");
}
// A.19 idée 4 (13/12/2026) : page « Chiffres du marché » : total = nombre de fiches, chaque nombre mène à une page qui existe,
// aucun téléphone ni lien tel:, version arabe ar/chiffres/, lien depuis l'accueil
{ const h = lire("chiffres/index.html"), liensC = [...h.matchAll(/<a href="\.\.\/((?:metier|gouvernorat)\/[^"]+)">/g)].map(x => x[1]);
  check("chiffres du marché : page FR + AR, liée depuis l'accueil, nombres -> pages qui existent, aucun contact", existsSync(join(root, "ar/chiffres/index.html")) && lire("index.html").includes('href="chiffres/"')
    && liensC.length > 0 && liensC.every(l => existsSync(join(root, l, "index.html"))) && !/tel:|wa\.me|fc-tel/.test(h)); }
// ANN.CARTE (16/12/2026) : carte des établissements. Les fiches avec une VRAIE position en Tunisie (et seulement elles) sont dans
// carte/points.json ; aucune position inventée ; page FR + AR ; ni Leaflet ni positions dans la page (chargés au 1er geste, § 60 / § 89) ;
// compte affiché = compte du fichier ; liens « Voir sur la carte » des gouvernorats seulement s'ils ont des positions.
{ const toutes0 = [...osm, ...manuels], avecPos = toutes0.filter(f => Number.isFinite(f.lat) && Number.isFinite(f.lon)).map(f => f.id);
  if (!existsSync(join(root, "carte/index.html"))) check("carte : page absente alors que des fiches ont une position", !avecPos.length);
  else {
    const h = lire("carte/index.html"), ha = lire("ar/carte/index.html"), P = JSON.parse(lire("carte/points.json"));
    const ids = new Set(P.p.map(p => p[6])), connues = new Map(toutes0.map(f => [f.id, f]));
    const exact = P.p.every(p => { const f = connues.get(p[6]); return !f || (Math.abs(f.lat - p[0]) < 1e-4 && Math.abs(f.lon - p[1]) < 1e-4); });
    const n = +(h.match(/data-n="(\d+)"/) || [])[1];
    check(`carte : ${P.p.length} positions = compte affiché, toutes en Tunisie, exactes (fiche source), aucune fiche sans position, aucune en double`,
      P.p.length === n && n > 0 && ids.size === P.p.length && exact && P.p.every(p => p[0] > 30.1 && p[0] < 37.6 && p[1] > 7.4 && p[1] < 11.7 && P.m[p[2]] && P.g[p[3]] && p[4])
      && P.p.every(p => { const f = connues.get(p[6]); return !f || (Number.isFinite(f.lat) && Number.isFinite(f.lon)); }));
    // ni moins : toute page de fiche avec des coordonnées (JSON-LD GeoCoordinates) en Tunisie est sur la carte
    const oubliees = readdirSync(join(root, "fiche")).filter(id => { const x = lire(`fiche/${id}/index.html`), m = x.match(/"latitude":([\d.-]+),"longitude":([\d.-]+)/);
      return m && +m[1] > 30.1 && +m[1] < 37.6 && +m[2] > 7.4 && +m[2] < 11.7 && !ids.has(id); });
    check(`carte : toute fiche publiée avec une position est sur la carte (${oubliees.slice(0, 3).join(", ")})`, !oubliees.length);
    check("carte : ni Leaflet ni positions dans la page (chargés au 1er geste), FR + AR, liée depuis l'accueil, attribution OpenStreetMap",
      !/leaflet|tile\.openstreetmap/i.test(h.replace(/<p class="petit">[\s\S]*?<\/p>/, "").replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "")) && !/points\.json"/.test(h) && /data-points="[^"]*carte\/points\.json\?v=\w+"/.test(h)
      && /lang="ar"/.test(ha) && lire("index.html").includes('href="carte/"') && /OpenStreetMap/.test(h) && /OpenStreetMap/.test(ha));
    const gs = readdirSync(join(root, "gouvernorat")).filter(g => !RETIREES.has(`gouvernorat/${g}/index.html`)), mauvais = gs.filter(g => { const x = lire(`gouvernorat/${g}/index.html`), lien = x.includes(`carte/#${g}"`);
      return lien !== P.p.some(p => P.g[p[3]][0] === g); });
    check(`carte : lien « Voir sur la carte » sur un gouvernorat seulement s'il a des positions (${mauvais.slice(0, 3).join(", ")})`, !mauvais.length);
  }
}
// A.19 idée 5 (13/12/2026) : config.fournisseurs -> chaque métier listé existe ici, chaque cible a son nom FR + AR et mène à
// entreprises.clicvia.com (métier ou ?s=métier.spécialité) ; le bloc est sur la page du métier ; jamais vers Prix des Eaux
if (C.fournisseurs) { const F = C.fournisseurs, ids = new Set(C.metiers.map(m => m.id));
  const ks = Object.keys(F.metiers || {}), cibles = [...new Set(Object.values(F.metiers || {}).flat())];
  check("fournisseurs (A.19 idée 5) : métiers connus, cibles nommées FR + AR, liens vers entreprises.clicvia.com seulement",
    /^https:\/\/entreprises\.clicvia\.com\/$/.test(F.url) && ks.length > 0 && ks.every(k => ids.has(k)) && cibles.every(t => /^[a-z-]+(\.[a-z-]+)?$/.test(t) && (F.noms[t] || []).length === 2 && F.noms[t].every(Boolean)));
  const k0 = ks.find(k => existsSync(join(root, `metier/${k}/index.html`)));
  check("fournisseurs : bloc « Trouvez vos fournisseurs » sur la page du métier, liens comptés, rien vers Prix des Eaux", !!k0 && (() => { const h = lire(`metier/${k0}/index.html`);
    return h.includes('class="carte fournisseurs"') && (h.match(/data-lien="fournisseurs-/g) || []).length === F.metiers[k0].length && !/prix-eau/.test(h.split('class="carte fournisseurs"')[1].split("</section>")[0]); })());
}
// 12/12/2026 (Ahmed) : aucun nom de fiche ne commence par un signe recopié des registres (« !(STFOTANA », « ''STE BOULANGERIE »)
check("noms propres : aucun nom de fiche ne commence ni ne finit par un signe (! ' \" ( @ …)", (() => { const h = accueilComplet(lire);
  const noms = [...h.matchAll(/<span class="fc-nom">([^<]*)/g)].map(m => m[1].trim());
  return noms.length > 0 && noms.every(n => /^[\p{L}\p{N}]/u.test(n) && !/[!'"(@*\-,;:]$|&quot;$|&#39;$/u.test(n)); })());
// liste complète d'une page = la page + toutes les cartes des paquets chargés à la demande (liste légère, ANN.LISTE-LEGERE du 10/12/2026 :
// <page>/liste/index.json + c<k>.json ; accueil : assets/liste/)
function listeComplete(L, p) {
  let h = L(p); const r = (h.match(/id="liste" data-reste="([^"?]+)/) || [])[1];
  if (r) { const base = r.replace(/^(\.\.\/)+/, "").replace(/index\.json$/, ""), i = JSON.parse(L(base + "index.json"));
    for (let k = 0; k * i.paquet < i.f.length; k++) h += "\n" + JSON.parse(L(base + `c${k}.json`)).join("\n"); }
  return h;
}
function accueilComplet(L) { return listeComplete(L, "index.html"); }
// pages « métier » et « métier dans un gouvernorat » (visibilité Google, 08/10/2026)
if (C.metiers.length > 1) {
  const paires = {};
  for (const [, g, m] of accueilComplet(lire).matchAll(/class="fiche-carte[^"]*" (?:href|data-fiche)="[^"]*"(?: data-cherche="[^"]*")? data-g="([^"]+)" data-m="([^"]+)"/g)) paires[m + "/" + g] = (paires[m + "/" + g] || 0) + 1;
  const metiersAvec = [...new Set(Object.keys(paires).map(k => k.split("/")[0]))];
  const pagesMG = pages.filter(p => /^metier\/[^/]+\/[^/]+\/index\.html$/.test(p));
  check(`pages « métier » (${metiersAvec.length}) et « métier dans un gouvernorat » (${Object.keys(paires).length}) : une par combinaison qui a des fiches, jamais de page vide, HORS du plan du site (plan réduit, § 72, 18/12/2026)`,
    metiersAvec.length > 1 && metiersAvec.every(m => pages.includes(`metier/${m}/index.html`)) && pagesMG.length === Object.keys(paires).length &&
    Object.entries(paires).every(([k, n]) => pages.includes(`metier/${k}/index.html`) && (listeComplete(lire, `metier/${k}/index.html`).match(/class="fiche-carte/g) || []).length === n && !sm.includes(`<loc>${C.url}metier/${k}/</loc>`)));
  const [k0] = Object.keys(paires), m0 = C.metiers.find(m => m.id === k0.split("/")[0]), p0 = lire(`metier/${k0}/index.html`);
  check("page « métier dans un gouvernorat » : titre « <métier> à <gouvernorat> », FR + AR, liens vers les autres gouvernorats de ce métier",
    p0.includes(`<title>${m0.fr_pl} à `) && /<title>[^<]*[\u0600-\u06ff]/.test(lire(`ar/metier/${k0}/index.html`)) && p0.includes(`href="../../../metier/${m0.id}/"`));
  check("liens internes : l'accueil mène aux pages métier, chaque gouvernorat à ses pages « métier dans ce gouvernorat »",
    metiersAvec.every(m => lire("index.html").includes(`href="metier/${m}/"`)) && lire(`gouvernorat/${k0.split("/")[1]}/index.html`).includes(`href="../../metier/${k0}/"`));
}
{ const web = attendues.find(f => f.source === "web" && /^https:\/\//.test(f.source_url || "") && aUnePage(f));
  if (web) check("données Google de la fiche : lien « sameAs » vers la page du professionnel lui-même", lire(`fiche/${web.id}/index.html`).includes(`"sameAs":["${web.source_url}`) || lire(`fiche/${web.id}/index.html`).includes(JSON.stringify(web.source_url))); }
check("robots.txt : moteurs autorisés, robots d'IA refusés, plan du site", /Allow: \//.test(lire("robots.txt")) && /GPTBot[\s\S]*Disallow: \//.test(lire("robots.txt")) && lire("robots.txt").includes("sitemap.xml"));
check("service worker : portée du site, caches propres au site", /PREFIXE/.test(lire("sw.js")) && /startsWith\(PREFIXE\)/.test(lire("sw.js")));

// -- aucun concurrent cité (empreintes, pour ne pas écrire leurs noms dans un dépôt public)
const INTERDITS = new Set("307804f8a9e7bd48 8b30fe9b5db7797d 04dcb0d6d0e1cf09 41203aefbaa81d72 bcdb95fe1947c378 9637c0327a8cede8 bab1c2c81c93ac98 bcf950015754248a e4a62b35a8e5d6c2 261d1c911c05f428 a60b2df220c8f10e 7a7fa591155e1ddf 0d27b5e9a89a7130 91566e9abbb02832 05f0fa025a3b026b 87838d7d30f0653a 5415e774c52855a1 5835225ddbea8004 e2cbdee30c0107da e907a5ee176e59be".split(" "));
const INTERDITS_DOM = new Set("5d2ae528dda2bff3 e7d3434bfa09866c bac2e4bd95794e67 f8b6c6201a5d83e5 d0b96f4152cb3bef 89209bfe25390a67".split(" "));
const emp = m => createHash("sha256").update(m).digest("hex").slice(0, 16);
const publics = [...pages, "config.json", "README.md", "CLAUDE.md", "assets/page.js", "assets/annuaire.js"].filter(f => existsSync(join(root, f)));
const cites = publics.filter(f => { const s = lire(f).toLowerCase(); return (s.match(/[a-z0-9-]+/g) || []).some(m => INTERDITS.has(emp(m))) || (s.match(/[a-z0-9-]+\.[a-z]{2,4}/g) || []).some(m => INTERDITS_DOM.has(emp(m))); });
check(`aucun nom de concurrent sur le site ni dans le dépôt${cites.length ? " — " + cites.join(", ") : ""}`, !cites.length);


// -- 10/12/2026 (Ahmed) : 3e niveau (spécialités) pour TOUS les métiers, toutes les spécialités médicales ; filtres en PUCES
{ const K = JSON.parse(lire("tools/classement.json")).metiers;
  // métiers sans 3e niveau utile (une seule sorte) : liste fermée, tout autre métier DOIT avoir ses spécialités
  const SANS_3E = ["medecin-legiste", "liquidateur", "visite-technique", "pompes-funebres"];
  check(`classement : chaque métier a son 3e niveau (spécialités) dans tools/classement.json — sans : ${C.metiers.filter(m => !K[m.id] && !SANS_3E.includes(m.id)).map(m => m.id).join(" ")}`,
    C.metiers.every(m => K[m.id] || SANS_3E.includes(m.id)));
  let lisibles = true;
  for (const v of Object.values(K)) for (const x of v) { try { new RegExp(x[3], "i"); } catch { lisibles = false; } if (!x[0] || !x[1] || !/[؀-ۿ]/.test(x[2] || "")) lisibles = false; }
  check("classement : chaque spécialité a un identifiant, un nom FR, un nom AR et une expression lisible", lisibles && Object.values(K).every(v => new Set(v.map(x => x[0])).size === v.length));
  // 11/12/2026 (ANN.GROSSISTES, « grossistes oui », Ahmed) : grossistes eaux et boissons gazeuses, à côté des grossistes alimentaires
  { const gr = K.grossiste || [], re = id => { const x = gr.find(y => y[0] === id); return x ? new RegExp(x[3], "i") : null; };
    const eaux = re("eaux"), bo = re("boissons");
    check("classement : grossistes eaux, boissons gazeuses et alimentaires (eau / water / مياه ; boisson / gazeuse / soda / beverage / مشروبات)",
      !!re("alimentaire") && !!eaux && !!bo && ["Dépôt des eaux", "Eau minérale en gros", "water", "wholesale=water", "توزيع المياه"].every(t => eaux.test(t))
      && !["Bureau", "Nouveau dépôt", "Gâteaux"].some(t => eaux.test(t)) && ["Boissons gazeuses", "soda", "wholesale=beverages", "shop=beverages", "مشروبات غازية"].every(t => bo.test(t)));
    // Prix des Eaux ne parle jamais de ses fournisseurs (confidentialité) : aucun lien entre ce site et les annuaires
    check("confidentialité : aucun lien vers prix-eau.clicvia.com dans l'annuaire", ![...pages.slice(0, 2000), "config.json"].some(f => /prix-eau\.clicvia\.com/.test(lire(f)))); }
  // spécialités médicales officielles (CNAM, données ouvertes, preuve annuaires/preuves/2026-12-10/) : chacune trouve sa place
  const CNAM = ["ANATOMIE PATHOLOGIQUE", "ANESTHESIE & ANESTHESIE REANIMATION", "BIOPHYSIQUE ET MEDECINE NUCLEAIRE", "CARDIOLOGIE", "CHIRURGIE CARCINOLOGIE",
    "CHIRURGIE CARDIO-VASCULAIRE & PERIPHERIQUE", "CHIRURGIE GENERALE", "CHIRURGIE ORTHOPEDIQUE", "CHIRURGIE PEDIATRIQUE", "CHIRURGIE PLASTIQUE & REPARATRICE",
    "DERMATOLOGIE", "ENDOCRINOLOGIE", "GASTRO-ENTEROLOGIE", "GYNECOLOGIE-OBSTETRIQUE", "HEMATOLOGIE CLINIQUE", "HISTO-EMBRYOLOGIE", "MALADIES INFECTIEUSES",
    "MEDECINE CARCINOLOGIQUE", "MEDECINE INTERNE", "MEDECINE PHYSIQUE", "NEPHROLOGIE", "NEURO-CHIRURGIE", "NEUROLOGIE", "NUTRITION", "O.R.L.", "OPHTALMOLOGIE",
    "PEDIATRIE", "PNEUMO-PHTISIOLOGIE", "PSYCHIATRIE", "PSYCHIATRIE INFANTILE", "RADIOLOGIE (DIAGNOSTIC)", "RADIOTHERAPIE", "REANIMATION MEDICALE", "RHUMATOLOGIE",
    "STOMATOLOGIE ET CHIRURGIE MAXILLO-FACIALE", "UROLOGIE", "MEDECINE GENERALE", "MEDECINE DE FAMILLE", "MEDECINE DU TRAVAIL", "MEDECINE D'URGENCE",
    "PHYSIOLOGIE & EXPLORATION FONCTIONNELLE", "BIOLOGIE CLINIQUE", "BIOCHIMIE", "BACTERIOLOGIE & MICROBIOLOGIE", "HEMATOLOGIE BIOLOGIQUE"];
  const med = (K.medecin || []).map(x => new RegExp(x[3], "i"));
  const perdues = CNAM.filter(l => l !== "HISTO-EMBRYOLOGIE" && !med.some(r => r.test(l)));
  check(`classement : toutes les spécialités médicales officielles (CNAM) ont leur place chez les médecins (${(K.medecin || []).length}) — perdues : ${perdues.join(", ")}`, !perdues.length && (K.medecin || []).length >= 40);
  check("classement : la cardiologie est reconnue (« Cardiologie » officielle, « cardiologue » du nom, healthcare:speciality=cardiology d'OpenStreetMap)",
    ["Cardiologie", "Dr X cardiologue", "healthcare:speciality=cardiology"].every(t => (K.medecin || []).find(x => x[0] === "cardiologie") && new RegExp(K.medecin.find(x => x[0] === "cardiologie")[3], "i").test(t)));
}
check("filtres en puces : jamais de liste native MONTRÉE pour catégorie / métier / spécialité (cachées dans .cc-natifs, un bouton à la place)",
  pages.filter(p => /^(index\.html|gouvernorat\/[^/]+\/index\.html|metier\/[^/]+\/index\.html)$/.test(p)).every(p => { const h = lire(p);
    const sels = [...h.matchAll(/<select id="choix-(cat|m|s)"/g)];
    return !sels.length || (/<div class="cc-natifs" hidden>(<select id="choix-(cat|m|s)"[\s\S]*?<\/select>)+<\/div>/.test(h) && h.includes('id="cc-bouton"') && h.includes('aria-controls="cc-panneau"')); }));
// -- dans un faux navigateur
let JSDOM;
try { ({ JSDOM } = createRequire(import.meta.url)("jsdom")); } catch { try { ({ JSDOM } = await import("jsdom")); } catch { JSDOM = null; } }
if (!JSDOM) { console.log("(jsdom absent : npm install --no-save --no-package-lock jsdom) — tests navigateur sautés"); }
else {
  const ouvrir = async (p, query = "") => {
    const html = lire(p).replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, "");
    const dom = new JSDOM(html, { runScripts: "outside-only", url: C.url + p.replace(/index\.html$/, "") + query });
    const w = dom.window, envois = [];
    w.goatcounter = { count: o => envois.push(o.path) };
    // fetch du faux navigateur : lit le fichier du site (reste de la liste de l'accueil, 19/11/2026)
    w.fetch = async u => { const f = String(u).split("?")[0].replace(/^(\.\.\/)+/, ""); return existsSync(join(root, f)) ? { ok: true, json: async () => JSON.parse(lire(f)) } : { ok: false, status: 404 }; };
    for (const js of ["assets/conf.js", "assets/page.js", "assets/annuaire.js"]) w.eval(lire(js));
    await new Promise(r => setTimeout(r, 50));
    return { w, d: w.document, envois };
  };
  let { w, d } = await ouvrir("index.html");
  // ANN.CARTE (16/12/2026) : rien chargé avant un geste ; bouton -> carte avec un rond par position ; filtre gouvernorat ; nom échappé ;
  // clics nommés (§ 90) bouton/<annuaire>-carte-ouvrir et clic-itineraire@<annuaire>/<fiche>
  if (existsSync(join(root, "carte/index.html"))) {
    const o = await ouvrir("carte/index.html"), lus = [], P = JSON.parse(lire("carte/points.json"));
    const f0 = o.w.fetch; o.w.fetch = async u => { lus.push(String(u)); return f0(u); };
    const ronds = [], faux = { _c: null,
      map: () => { const m = { setView: () => m, fitBounds: () => m, attributionControl: { setPrefix: () => {} }, on: () => m }; return m; },
      tileLayer: () => ({ addTo: () => {} }), canvas: () => ({}),
      layerGroup: () => ({ addTo() { return this; }, clearLayers: () => { ronds.length = 0; } }),
      circleMarker: (ll, opt) => { const r = { ll, opt, bindPopup(fn) { r.fn = fn; return r; }, addTo() { ronds.push(r); return r; } }; return r; } };
    await new Promise(r => setTimeout(r, 30));
    const avant = lus.length + (o.d.querySelector('script[src*="leaflet"]') ? 1 : 0) + (o.d.getElementById("ca-statut").textContent ? 1 : 0) + (o.d.getElementById("ca-ouvrir") ? 0 : 1);
    o.w.L = faux;
    o.d.getElementById("ca-ouvrir").dispatchEvent(new o.w.Event("click", { bubbles: true }));
    await Promise.race([o.w.CARTE_ANNUAIRE.demarrer(), new Promise(r => setTimeout(r, 2000))]); await new Promise(r => setTimeout(r, 20));
    check(`carte (navigateur) : rien chargé avant le 1er geste, puis un rond par position (${ronds.length} / ${P.p.length})`, avant === 0 && lus.some(u => u.includes("carte/points.json")) && ronds.length === P.p.length);
    const sel = o.d.getElementById("ca-g"), g1 = P.g[P.p[0][3]][0];
    sel.value = g1; sel.dispatchEvent(new o.w.Event("change", { bubbles: true }));
    check("carte (navigateur) : le filtre gouvernorat ne garde que ses positions", ronds.length === P.p.filter(p => P.g[p[3]][0] === g1).length && ronds.length > 0);
    const r0 = ronds[0] || { fn: () => o.d.createElement("div"), ll: [0, 0] }, b = r0.fn(), it = b.querySelector('a[data-clic="itineraire"]') || o.d.createElement("a");
    check("carte (navigateur) : bulle = nom en texte (jamais du HTML), lien fiche, itinéraire vers la position exacte", !b.querySelector("script,img") && (b.querySelector("strong") || {}).textContent > ""
      && it.href.includes(`destination=${r0.ll[0]}%2C${r0.ll[1]}`) && (!b.querySelector('a[data-bouton="carte-fiche"]') || /\/fiche\/[\w-]+\/$/.test(b.querySelector('a[data-bouton="carte-fiche"]').href)));
    o.d.body.appendChild(b); it.addEventListener("click", e => e.preventDefault()); it.dispatchEvent(new o.w.Event("click", { bubbles: true }));
    check("carte (navigateur) : clics nommés § 90 (bouton/<annuaire>-carte-ouvrir, clic-itineraire@<annuaire>/<fiche>)",
      o.envois.includes(`bouton/${C.id}-carte-ouvrir`) && o.envois.some(e => e.startsWith(`clic-itineraire@${C.id}/`)));
  }
  check("accueil : en-tête et pied fabriqués (nom du site, crédit OpenStreetMap)", d.getElementById("entete").textContent.includes(C.nom.fr) && /OpenStreetMap/.test(d.getElementById("pied").textContent));
  // nombre de fiches trouvées (liste légère : les cartes hors de la page affichée ne sont pas toutes chargées) ; tic = attendre les paquets
  const visibles = () => +d.getElementById("liste").dataset.n, tic = () => new Promise(r => setTimeout(r, 30));
  // 19/11/2026 (accueil léger, CV.3) : au départ seulement les premières fiches, mais le VRAI total affiché ; « Voir les N fiches » charge le reste
  // A.18 (12/12/2026, Ahmed : « la page d'accueil ne doit pas être chargée ») : avant tout geste, aucune fiche montrée ni chargée ;
  // invitation à chercher + vrai total ; « Voir toutes les fiches » montre la liste
  { const l = d.getElementById("liste"), dep = d.getElementById("depart"); await tic();
    check("A.18 accueil sans liste : aucune carte dans la page ni chargée avant un geste, invitation à chercher, vrai total",
      l.hidden && l.dataset.accueil === "1" && !!dep && !dep.hidden && (nbListe <= 24 || !(lire("index.html").match(/class="fiche-carte/g) || []).length && !d.querySelector("#liste .fiche-carte"))
      && d.getElementById("compte").textContent.startsWith(String(nbListe)) && visibles() === nbListe && d.getElementById("pages").hidden);
    d.getElementById("voir-tout").dispatchEvent(new w.Event("click", { bubbles: true })); await new Promise(r => setTimeout(r, 50));
    check("A.18 : « Voir toutes les fiches » montre la liste et cache l'invitation", !l.hidden && dep.hidden && d.querySelectorAll("#liste .fiche-carte:not([hidden]):not(.hors-page)").length > 0);
  }
  { const reste = d.getElementById("liste").dataset.reste;
    if (nbListe > 24) {
      const ix = JSON.parse(lire("assets/liste/index.json"));
      check("liste légère : aucune carte dans l'accueil (A.18), un petit index (assets/liste/index.json) et des paquets de cartes, vrai total affiché",
        !!reste && (lire("index.html").match(/class="fiche-carte/g) || []).length === 0 && d.getElementById("compte").textContent.startsWith(String(nbListe)) && !!d.querySelector('#pages button[data-page="2"]')
        && ix.total === nbListe && ix.f.length === nbListe && !existsSync(join(root, "assets/liste-accueil.json")));
      d.querySelector('#pages button[data-page="2"]').dispatchEvent(new w.Event("click", { bubbles: true }));
      await new Promise(r => setTimeout(r, 50));
    } else check("petit annuaire : toutes les fiches dans l'accueil, pas de fichier à charger", !reste && !existsSync(join(root, "assets/liste")));
  }
  check("accueil : toutes les fiches trouvées (après la page 2 si la liste est longue)", visibles() === nbListe);
  // 08/12/2026 (Ahmed : « afficher les fiches par 10, 20 ou 50 comme le veut le visiteur ») : seulement la page choisie est montrée
  { const montrees = () => [...d.querySelectorAll("#liste .fiche-carte")].filter(c => !c.hidden && !c.classList.contains("hors-page"));
    const par = d.getElementById("par-page"), nav = d.getElementById("pages");
    for (const n of [10, 50, 20]) {
      par.value = String(n); par.dispatchEvent(new w.Event("change")); await tic();
      check(`pages : « Afficher ${n} » montre ${n} fiches au plus, page 1, et le bon nombre de numéros de page`,
        montrees().length === Math.min(n, nbListe) && (nbListe <= n ? nav.hidden : !!nav.querySelector('button[data-page="1"].on') && nav.querySelectorAll("button[data-page]").length >= 2));
    }
    if (nbListe > 20) {
      const premiere = montrees()[0];
      nav.querySelector('button[data-page="2"]').dispatchEvent(new w.Event("click", { bubbles: true })); await tic();
      check("liste légère : la page 2 est montrée avec ses cartes chargées à la demande, dans l'ordre de la liste", montrees().length === Math.min(20, nbListe - 20) && montrees().every((c, i, a) => !i || a[i - 1].compareDocumentPosition(c) & 4));
      check("pages : la page 2 montre les fiches suivantes (aucune de la page 1)", montrees().length > 0 && !montrees().includes(premiere) && !!nav.querySelector('button[data-page="2"].on'));
      d.getElementById("recherche").value = ""; d.getElementById("recherche").dispatchEvent(new w.Event("input"));
      check("pages : un filtre changé ramène à la page 1", !!nav.querySelector('button[data-page="1"].on'));
    } }
  // 21/10/2026 (Ahmed) : chaque grande carte de métier mène à la page du métier (comme la liste « Par métier ») ;
  // plus de petits boutons de métier en double sur l'accueil
  { const cartesM = [...d.querySelectorAll("a.metier[data-m]")];
    if (cartesM.length) {
      check("accueil : chaque grande carte de métier mène à la page de ce métier (qui existe)", cartesM.every(a => a.getAttribute("href") === `metier/${a.dataset.m}/` && existsSync(join(root, `metier/${a.dataset.m}/index.html`))));
      check("accueil : pas de petits boutons de métier en double (seulement les cartes avec image)", !d.querySelector(".puce"));
      cartesM[0].dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true }));
      check("accueil : un clic sur une carte de métier ne cache aucune fiche (c'est un lien, pas un filtre)", visibles() === nbListe);
    } }
  { const sel = d.getElementById("choix-cat"), o = sel && [...sel.options].find(x => x.value);
    if (o) {
      const k = o.value, dans = new Set(C.categories.find(x => x.id === k).metiers);
      sel.value = k; sel.dispatchEvent(new w.Event("change")); await tic();
      const nCat = visibles(), vis = [...d.querySelectorAll("#liste .fiche-carte")].filter(c => !c.hidden);
      const metiersVis = [...d.querySelectorAll("a.metier[data-m]")].filter(a => !a.hidden);
      check("accueil : la liste « Catégorie » ne garde que les métiers et les fiches de cette catégorie", vis.length > 0 && vis.every(c => dans.has(c.dataset.m)) && metiersVis.length > 0 && metiersVis.every(a => dans.has(a.dataset.m)));
      // 10/12/2026 (ANN.FILTRE) : la liste « Métier » ne propose plus que les métiers de la catégorie choisie
      const sm = d.getElementById("choix-m"), opts = sm ? [...sm.options].filter(x => x.value) : [];
      check("filtre catégorie -> métier : la catégorie choisie ne laisse que SES métiers dans la liste « Métier »", !!sm && opts.length > 0 && opts.every(x => dans.has(x.value)));
      if (opts.length) {
        sm.value = opts[0].value; sm.dispatchEvent(new w.Event("change")); await tic();
        const v2 = [...d.querySelectorAll("#liste .fiche-carte")].filter(c => !c.hidden);
        check("filtre catégorie -> métier : le métier choisi ne garde que ses fiches", v2.length > 0 && visibles() <= nCat && v2.every(c => c.dataset.m === opts[0].value));
        sm.value = ""; sm.dispatchEvent(new w.Event("change"));
      }
      sel.value = ""; sel.dispatchEvent(new w.Event("change"));
      check("accueil : « Toutes les catégories » montre tout de nouveau", visibles() === nbListe && [...d.querySelectorAll("a.metier[data-m]")].every(a => !a.hidden));
      const groupes = sm ? [...sm.querySelectorAll("optgroup")] : [];
      check("filtre catégorie -> métier : sans catégorie, la liste « Métier » montre TOUS les métiers présents, groupés par catégorie", groupes.length === [...sel.options].filter(x => x.value).length
        && new Set([...sm.options].filter(x => x.value).map(x => x.value)).size === new Set([...accueilComplet(lire).matchAll(/class="fiche-carte[^"]*"[^>]*data-m="([^"]+)"/g)].map(x => x[1])).size);
      const autre = [...sm.options].find(x => x.value && !dans.has(x.value));
      if (autre) { sm.value = autre.value; sm.dispatchEvent(new w.Event("change"));
        check("filtre catégorie -> métier : un métier choisi seul choisit aussi sa catégorie", sel.value === C.categories.find(x => x.metiers.includes(autre.value)).id && sm.value === autre.value);
        sel.value = ""; sel.dispatchEvent(new w.Event("change")); sm.value = ""; sm.dispatchEvent(new w.Event("change")); }
      check("arbre « Tous les métiers » : une partie repliée par catégorie (titre + nombres, § 66), chaque métier présent dedans",
        d.querySelectorAll("details.groupe-cat").length === groupes.length && !/<details class="groupe-cat"[^>]* open/.test(lire("index.html")) && [...d.querySelectorAll("details.groupe-cat")].every(x => x.querySelector("summary .gc-n") && x.querySelector("a.metier")));
    } }
  // 10/12/2026 (Ahmed) : choix en PUCES : catégorie (icône) -> métier -> spécialité, nombres entre parenthèses, aucune puce à (0)
  { const bt = d.getElementById("cc-bouton"), pan = d.getElementById("cc-panneau");
    if (bt) {
      bt.dispatchEvent(new w.Event("click", { bubbles: true })); await tic();
      const puces = () => [...pan.querySelectorAll(".cc-puce")];
      check("puces : le bouton ouvre le panneau (aria-expanded), avec une recherche et des puces à nombre entre parenthèses, jamais (0)",
        !pan.hidden && bt.getAttribute("aria-expanded") === "true" && !!pan.querySelector("input.cc-q[aria-label]") && puces().length >= 2
        && puces().every(b => /\([\d\u00a0]+\)$/.test(b.textContent.trim()) && !/\(0\)$/.test(b.textContent.trim()) && b.hasAttribute("aria-pressed")));
      const sc = d.getElementById("choix-cat"), sm = d.getElementById("choix-m"), ss = d.getElementById("choix-s");
      if (sc) {
        const pc = puces().filter(b => b.dataset.niv === "cat" && b.dataset.v);
        check("puces : une puce par catégorie présente, chacune avec son icône", pc.length === [...sc.options].filter(o => o.value).length && pc.every(b => b.querySelector("svg.cc-ico path")));
        pc[0].dispatchEvent(new w.Event("click", { bubbles: true })); await tic();
        const dans = new Set(C.categories.find(x => x.id === pc[0].dataset.v).metiers);
        check("puces : toucher une catégorie la choisit (liste cachée + fiches) et montre SES métiers en puces", sc.value === pc[0].dataset.v
          && puces().filter(b => b.dataset.niv === "m" && b.dataset.v).every(b => dans.has(b.dataset.v)) && [...d.querySelectorAll("#liste .fiche-carte")].filter(c => !c.hidden).every(c => dans.has(c.dataset.m)));
      }
      // spécialité : un métier qui en a -> ses spécialités en puces -> le filtre ne garde que ses fiches
      if (ss && [...ss.options].some(o => o.value)) {
        const o = [...ss.options].find(x => x.value), m = o.dataset.m;
        if (sm) { const bm = () => puces().find(b => b.dataset.niv === "m" && b.dataset.v === m);
          if (!bm() && sc) { sc.value = catDe0(m); sc.dispatchEvent(new w.Event("change")); await tic(); }
          if (bm()) { bm().dispatchEvent(new w.Event("click", { bubbles: true })); await tic(); } }
        const bs = puces().find(b => b.dataset.niv === "s" && b.dataset.v === o.value);
        check("puces : le métier choisi montre ses spécialités (3e niveau)", !!bs);
        if (bs) { bs.dispatchEvent(new w.Event("click", { bubbles: true })); await tic(); await tic();
          const vis = [...d.querySelectorAll("#liste .fiche-carte")].filter(c => !c.hidden && !c.classList.contains("hors-page"));
          check("puces : la spécialité choisie ne garde que ses fiches, ferme le panneau et s'écrit sur le bouton", ss.value === o.value && visibles() === +o.dataset.n
            && vis.length > 0 && vis.every(c => (c.dataset.s || "").split(" ").includes(o.value)) && pan.hidden && bt.textContent.includes(o.dataset.nfr)); }
      }
      if (pan.hidden) { bt.dispatchEvent(new w.Event("click", { bubbles: true })); await tic(); }
      const q = pan.querySelector(".cc-q"); q.value = "xqzxqzxqz"; q.dispatchEvent(new w.Event("input")); await tic(); await tic();
      check("puces : un mot inconnu dans la recherche du panneau = message, jamais une liste vide", !!pan.querySelector(".cc-rien") && !puces().length);
      q.value = "cardiologue"; q.dispatchEvent(new w.Event("input")); await tic(); await tic();
      check("puces : « cardiologue » est reconnu (puce Cardiologie, ou « pas encore de fiche » qui nomme la Cardiologie)",
        C.metiers.every(m => m.id !== "medecin") || puces().some(b => b.dataset.v === "medecin.cardiologie") || /Cardiologie/.test((pan.querySelector(".cc-rien") || {}).textContent || ""));
      q.value = ""; q.dispatchEvent(new w.Event("input"));
      const ef = pan.querySelector(".cc-effacer"); if (!ef.hidden) { ef.dispatchEvent(new w.Event("click", { bubbles: true })); await tic(); }
      check("puces : « Effacer » remet tout (toutes les fiches)", visibles() === nbListe && (!sc || !sc.value) && (!sm || !sm.value) && (!ss || !ss.value));
      pan.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      check("puces : Échap ferme le panneau", pan.hidden && bt.getAttribute("aria-expanded") === "false");
    } }
  // 11/12/2026 (ANN.LIEN-SPECIALISES, décision d'Ahmed) : métiers tenus par un annuaire spécialisé = lien bien visible, jamais copiés ici
  { const LIES = C.annuaires_lies || [];
    if (LIES.length) {
      const setL = new Set(LIES.flatMap(l => l.metiers)), nbL = existsSync(join(root, "donnees/annuaires-lies.json")) ? JSON.parse(lire("donnees/annuaires-lies.json")) : {};
      const ix = existsSync(join(root, "assets/liste/index.json")) ? JSON.parse(lire("assets/liste/index.json")) : { f: [] };
      const imp = existsSync(join(root, "donnees/importes.json")) ? JSON.parse(lire("donnees/importes.json")).fiches : [];
      check("annuaires liés : aucune fiche, page ou puce de leurs métiers ici (ni copie dans importes.json)",
        !pages.some(p => [...setL].some(m => p.startsWith(`metier/${m}/`))) && !ix.f.some(x => setL.has(x[1])) && !imp.some(f => setL.has(f.metier))
        && ![...d.querySelectorAll("#liste .fiche-carte")].some(c => setL.has(c.dataset.m)) && ![...d.querySelectorAll("#choix-m option")].some(o => setL.has(o.value)));
      const boite = d.getElementById("lies");
      check("annuaires liés : encadré visible sous les filtres, un lien par annuaire avec son nombre de fiches",
        !!boite && !boite.hidden && LIES.every(l => { const a = boite.querySelector(`a.lie[href="${l.url}"]`); const n = (nbL[l.url] || {}).total;
          return a && !a.hidden && (!n || a.textContent.replace(/\s/g, "").includes(String(n))); })
        // 12/12/2026 (tests de Pros rouges à l'ajout d'Entreprises) : un annuaire lié tout neuf n'a pas encore son nombre (écrit par le
        // robot maj) -> lien affiché SANS nombre, pas d'échec ; seul un nombre pour un annuaire qui n'est plus lié est refusé
        && Object.keys(nbL).every(u => LIES.some(l => l.url === u)));
      const ch = d.getElementById("recherche");
      for (const l of LIES) {
        const mot = (METIERS_CONF.find(m => m.id === l.metiers[0]) || {}).fr || l.fr.split(/[ ,]/)[0];
        ch.value = mot.toLowerCase(); ch.dispatchEvent(new w.Event("input")); await tic();
        const a = boite.querySelector(`a.lie[href="${l.url}"]`);
        check(`annuaires liés : la recherche « ${ch.value} » met en avant le lien vers ${l.url}`, !boite.hidden && !a.hidden && a.classList.contains("lie-trouve"));
        const bt = d.getElementById("cc-bouton"), pan = d.getElementById("cc-panneau");
        if (bt) { if (pan.hidden) { bt.dispatchEvent(new w.Event("click", { bubbles: true })); await tic(); }
          const q = pan.querySelector(".cc-q"); q.value = ch.value; q.dispatchEvent(new w.Event("input")); await tic(); await tic();
          check(`annuaires liés : la recherche du panneau « ${q.value} » propose le lien vers ${l.url}`, !!pan.querySelector(`a.cc-lie[href="${l.url}"]`) && !pan.querySelector(".cc-rien"));
          q.value = ""; q.dispatchEvent(new w.Event("input")); pan.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }
      }
      ch.value = ""; ch.dispatchEvent(new w.Event("input")); await tic();
      const cl = LIES.find(l => l.cat), sc = d.getElementById("choix-cat");
      if (cl && sc) { sc.value = cl.cat; sc.dispatchEvent(new w.Event("change")); await tic();
        const bt = d.getElementById("cc-bouton"), pan = d.getElementById("cc-panneau"); bt.dispatchEvent(new w.Event("click", { bubbles: true })); await tic();
        check("annuaires liés : leur catégorie choisie montre aussi leurs liens en puces", !!pan.querySelector(`a.cc-lie[href="${cl.url}"]`));
        pan.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); sc.value = ""; sc.dispatchEvent(new w.Event("change")); await tic(); }
    } }
  { const sg = d.getElementById("choix-g"), j = sg && sg.parentNode.querySelector(".sj-bouton");
    check("liste « Gouvernorat » : notre liste (reprise de l'Immobilier) à la place de la liste grise du téléphone", !!j && sg.classList.contains("sj-cache") && j.getAttribute("aria-haspopup") === "listbox");
    if (j) { j.dispatchEvent(new w.Event("click", { bubbles: true })); const ch = [...sg.parentNode.querySelectorAll(".sj-choix")];
      check("liste « Gouvernorat » : 25 choix (Tous + 24), un choix change le filtre", ch.length === 25 && (ch[1].dispatchEvent(new w.Event("click", { bubbles: true })), sg.value === sg.options[1].value));
      sg.value = ""; sg.dispatchEvent(new w.Event("change")); await tic(); } }
  const g = attendues[0].gouvernorat;
  d.getElementById("choix-g").value = g; d.getElementById("choix-g").dispatchEvent(new w.Event("change")); await tic();
  check("accueil : le filtre par gouvernorat ne garde que ce gouvernorat", visibles() > 0 && [...d.querySelectorAll("#liste .fiche-carte")].filter(c => !c.hidden).every(c => c.dataset.g === g));
  check("accueil : la carte suit le filtre (le gouvernorat choisi, et lui seul, est entouré sur la carte — règle § 11.11)", (() => { const a = [...d.querySelectorAll(".carte-tn .tn-b.actif")]; return a.length === 1 && a[0].dataset.gouv === g; })());
  { const ch = d.getElementById("recherche"), sel = d.getElementById("choix-g"); sel.value = ""; sel.dispatchEvent(new w.Event("change"));
    const nb = t => { ch.value = t; ch.dispatchEvent(new w.Event("input")); return visibles(); };
    // même résultat pour deux écritures d'un même nom (règle § 11.11, 18/10/2026 : Jerba = Djerba) ; et une vraie ville d'une fiche,
    // écrite autrement (lettre doublée), trouve les mêmes fiches
    const v = (attendues.find(f => /[a-z]{4,}/i.test(f.ville || "")) || {}).ville || "";
    const paires = [["Djerba", "Jerba"], ["Hammamet", "Hamamet"], ["Kairouan", "Qairouan"], ["Houmet Souk", "Houmt Souk"], ["El Ghazala", "Ghazela"], ["Hammamet", "Hammmamet"]]
      .concat(v ? [[v, v.replace(/([bcdfgklmnprst])/i, "$1$1")]] : []);
    const diff = paires.filter(([x, y]) => nb(x) !== nb(y));
    check("recherche « au son » : deux écritures d'un même lieu donnent le même nombre de fiches " + JSON.stringify(diff), !diff.length && (!v || nb(v) > 0));
    ch.value = ""; ch.dispatchEvent(new w.Event("input")); sel.value = g; sel.dispatchEvent(new w.Event("change")); }
  const champ = d.getElementById("recherche"); champ.value = "xqzxqzxqz"; champ.dispatchEvent(new w.Event("input"));
  check("accueil : recherche sans résultat → message « Aucun résultat »", visibles() === 0 && !d.getElementById("aucun").hidden);
  check("recherche sans résultat : comptée pour le relevé des demandes (événement recherche-vide@<annuaire>/mot, une fois par mot)", /recherche-vide@\$\{/.test(lire("assets/annuaire.js")) && /cherches\.has\(mot\)/.test(lire("assets/annuaire.js")));
  d.querySelector(".langue").dispatchEvent(new w.Event("click"));
  { const b = d.querySelector("#entete .partager"); let ouvert = "";
    w.open = u => { ouvert = u; }; if (b) { b.dispatchEvent(new w.Event("click")); await new Promise(r => setTimeout(r, 20)); }
    check("bouton Partager dans l'en-tête : ouvre WhatsApp avec le lien de la page (si pas de partage du téléphone)", !!b && ouvert.startsWith("https://wa.me/?text=") && decodeURIComponent(ouvert).includes(C.url)); }
  // Partager (demande d'Ahmed) : un LIEN vers la page vidéo + l'adresse du site ; jamais de fichier
  {
    const essai = async (page, { share = true } = {}) => {
      const o = await ouvrir(page); const n = o.w.navigator, j = { partages: [], telecharges: [], ouvert: "" };
      if (share) {
        Object.defineProperty(n, "canShare", { configurable: true, value: () => true });
        Object.defineProperty(n, "share", { configurable: true, value: async x => { j.partages.push(x); } });
      }
      o.w.fetch = async u => { j.telecharges.push(String(u)); return { ok: true }; };
      o.w.open = u => { j.ouvert = u; };
      o.d.querySelector("#entete .partager").dispatchEvent(new o.w.Event("click"));
      await new Promise(r => setTimeout(r, 60));
      const mc = o.d.getElementById("lien-copie"); j.copie = mc && !mc.hidden ? mc.textContent : "";
      return j;
    };
    let j = await essai("index.html"); const p0 = j.partages[0] || {};
    check("Partager : lien vers la page vidéo (url) + adresse du site dans le texte, aucun fichier",
      p0.url === C.url + "video/" && String(p0.text).includes(C.url) && !p0.files && !j.telecharges.length);
    j = await essai("inscription/index.html");
    check("Partager (espace professionnels) : page video-pro/ + lien vers l'inscription", (j.partages[0] || {}).url === C.url + "video-pro/" && String(j.partages[0].text).includes(C.url + "inscription/"));
    j = await essai("index.html", { share: false });
    check("Partager sans menu de partage : WhatsApp avec la page vidéo et l'adresse du site",
      j.ouvert.startsWith("https://wa.me/?text=") && decodeURIComponent(j.ouvert).includes(C.url + "video/") && !j.telecharges.length);
    check("Partager sur ordinateur (sans menu de partage) : le lien est aussi copié et un message « Lien copié » le dit (point 17, 11/12/2026)", /Lien copié|تم نسخ الرابط/.test(j.copie));
    const v = await ouvrir("video/index.html");
    for (let k = 0; k < 40 && !v.d.querySelector(".video-lecteur"); k++) await new Promise(r => setTimeout(r, 25));
    check("page vidéo : le lien « Vidéo de présentation » de l'accueil mène à la page vidéo", (await (async () => { const a = await ouvrir("index.html"); await new Promise(r => setTimeout(r, 60)); const l = a.d.querySelector("#lien-video a"); return l && l.getAttribute("href") === BASE + "video/"; })()));
    check("page vidéo : en arabe, le bouton devient « افتح الموقع »", (() => { v.d.documentElement.lang = "ar"; v.d.dispatchEvent(new v.w.Event("langue")); return true; })() && await new Promise(r => setTimeout(() => r(v.d.querySelector(".btn-video-site").textContent === "افتح الموقع"), 60)));
  }
  { const html = lire("index.html").replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, "");
    const dom = new JSDOM(html, { runScripts: "outside-only", url: C.url, beforeParse(x) { x.localStorage.setItem("langue", "en"); } });
    for (const js of ["assets/conf.js", "assets/page.js", "assets/annuaire.js"]) dom.window.eval(lire(js));
    await new Promise(r => setTimeout(r, 50));
    check("mémoire du navigateur partagée avec un autre site (langue « en ») : la page reste en fr ou ar, jamais vide", ["fr", "ar"].includes(dom.window.document.documentElement.lang)); }
  { const enMemoire = (() => { try { return w.localStorage.getItem("langue"); } catch (e) { return ""; } })(), a = await ouvrir("ar/index.html");
    check("accueil : bouton de langue → page arabe ar/ (choix gardé), de droite à gauche, en arabe",
      enMemoire === "ar" && a.d.documentElement.lang === "ar" && a.d.documentElement.dir === "rtl" && /[\u0600-\u06ff]/.test(a.d.getElementById("entete").textContent)); }
  const fTel = attendues.find(f => f.tel) || attendues[0];
  ({ w, d } = await ouvrir(`fiche/${fTel.id}/index.html`));
  const r = await ouvrir(`fiche/${fTel.id}/index.html`);
  const bouton = r.d.querySelector("[data-clic]");
  if (bouton) { bouton.addEventListener("click", e => e.preventDefault()); bouton.dispatchEvent(new r.w.MouseEvent("click", { bubbles: true })); }
  check("fiche : un clic (appel / WhatsApp / itinéraire) est compté anonymement, avec l'annuaire (clic-<type>@<annuaire>/<fiche>, AN.1)", !bouton || r.envois.some(e => e === `clic-${bouton.dataset.clic}@${C.id}/${fTel.id}`));
  // AN.4 (25/11/2026) : clics vers l'inscription comptés selon l'endroit, jamais mêlés aux contacts
  { const clic = (o, el) => { if (!el) return false; el.addEventListener("click", e => e.preventDefault()); el.dispatchEvent(new o.w.MouseEvent("click", { bubbles: true })); return true; };
    const ent = r.d.querySelector("#entete .entete-pro");
    check("AN.4 : bouton doré de l'en-tête -> clic compté « clic/inscription-entete@<annuaire> »", clic(r, ent) && r.envois.includes(`clic/inscription-entete@${C.id}`));
    const enc = r.d.querySelector(".encadre-pro a[data-inscription]");
    if (C.inscriptions_ouvertes === true) check("AN.4 : bouton de l'encadré d'une fiche -> « clic/inscription-fiche@<annuaire> », pas un contact (aucun clic-reclamer)",
      clic(r, enc) && r.envois.includes(`clic/inscription-fiche@${C.id}`) && !r.envois.some(e => /^clic-reclamer/.test(e)));
    const a = await ouvrir("index.html"), b = a.d.querySelector('.pro-appel a[data-inscription="accueil-pro"]');
    check("AN.4 : bouton Pro du bas de l'accueil -> « clic/inscription-accueil-pro@<annuaire> »", clic(a, b) && a.envois.includes(`clic/inscription-accueil-pro@${C.id}`));
    const LIEUX = /^(entete|pied|fiche|fiche-corriger|accueil-haut|gouvernorat-vide|(accueil|gouvernorat|metier)-(pro|gratuite))$/;
    const html = pages.filter(p => /^(index\.html|gouvernorat\/|metier\/|fiche\/)/.test(p)).slice(0, 600).map(lire).join("\n");
    const liens = [...html.matchAll(/<a [^>]*href="[^"]*inscription\/[^"]*"[^>]*>/g)].map(m => m[0]);
    const sans = liens.filter(l => !/data-inscription="([^"]+)"/.test(l) || !LIEUX.test(l.match(/data-inscription="([^"]+)"/)[1]));
    check(`AN.4 : chaque lien vers l'inscription (accueil, gouvernorats, métiers, fiches) porte un endroit connu${sans.length ? " — " + sans[0] : ""}`, liens.length > 0 && !sans.length);
    check("AN.4 : le lien « Professionnels » du pied de page est compté (pied)", /data-inscription="pied"/.test(lire("assets/page.js"))); }
  const ins = await ouvrir("inscription/index.html", `?fiche=${f0.id}&action=retirer`);
  check("professionnels : ancien lien « retirer » -> fiche pré-remplie et « corriger » choisi", ins.d.getElementById("champ-fiche").value === f0.id && ins.d.querySelector('input[name="action"][value="corriger"]').checked);
  {
    const v = await ouvrir("inscription/index.html");
    const appels = [];
    v.w.fetch = async (u, o) => { appels.push([String(u), o]); return { ok: true }; };
    const fd = v.d.querySelector('form[data-envoi="demande"]');
    const remplir = (n, x) => { const e = fd.querySelector(`[name="${n}"]`); if (e) e.value = x; };
    remplir("etablissement", "Atelier essai"); remplir("ville", "Sfax"); remplir("adresse", "Route de Tunis"); remplir("telephone", "98123456"); remplir("email", "pro@exemple.tn");
    fd.dispatchEvent(new v.w.Event("submit", { bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 50));
    const ap = v.d.getElementById("apres-ajout");
    check("§ 79 : après l'envoi, la page demande de confirmer la fiche par l'e-mail (« Confirmer ma fiche »)", /Confirmer ma fiche/.test(v.d.getElementById("apres-ajout").textContent));
    check("ajout gratuit envoyé : l'offre Pro (prix, avantages, sans engagement) et les modes de paiement s'affichent aussitôt", !!ap && !ap.hidden && /(Virement bancaire|D17|IZI|Wafacash)/.test(ap.textContent) && /sans engagement/.test(ap.textContent));
    check("30/11/2026 : fiche proposée par un visiteur comptée avec l'action et l'annuaire (envoi-demande-ajouter@<annuaire>, lu par le tableau de bord)", v.envois.includes(`envoi-demande-ajouter@${C.id}`));
    // 07/12/2026 : fiche proposée -> carnet de Clicvia + e-mail « Merci d'avoir fait confiance à Clicvia » (service commun api-email.clicvia.com/fiche)
    const af = appels.find(([u]) => u === "https://api-email.clicvia.com/fiche");
    let jf = {}; try { jf = JSON.parse(af[1].body); } catch (e) { /* vide */ }
    check("07/12/2026 : fiche proposée envoyée au carnet de Clicvia (api-email.clicvia.com/fiche, JSON : annuaire, langue, établissement, gouvernorat + arabe, ville, téléphone, e-mail)",
      !!af && af[1].method === "POST" && af[1].keepalive === true && jf.annuaire === C.id && jf.langue === "fr" && jf.etablissement === "Atelier essai" && jf.ville === "Sfax"
      && jf.telephone === "98123456" && jf.email === "pro@exemple.tn" && !!jf.gouvernorat && !!jf.gouvernorat_ar && "piege" in jf);
    check("07/12/2026 : Formspree envoyé AVANT le carnet (Formspree reste la voie principale)", appels.length >= 2 && !/api-email/.test(appels[0][0]));
    check("07/12/2026 : CSP de la page Professionnels autorise api-email.clicvia.com (connect-src)", /connect-src[^;]*https:\/\/api-email\.clicvia\.com/.test(lire("inscription/index.html")));
    check("07/12/2026 : « Données personnelles » dit que les coordonnées sont gardées dans le carnet de Clicvia et qu'on vous écrit (Resend)",
      C.inscriptions_ouvertes !== true || /carnet privé de Clicvia/.test(lire("conditions/index.html")));
  }
  check("ancien lien retrait : seul le message court est demandé (formulaire complet désactivé)", ins.d.getElementById("champs-ajout").disabled && !ins.d.getElementById("champs-autre").disabled);
  const aj = await ouvrir("inscription/index.html");
  const req = n => { const e = aj.d.querySelector(`#champs-ajout [name="${n}"]`); return !!e && e.required; };
  check("ajout d'une fiche : formulaire complet obligatoire (ville, adresse, téléphone, e-mail, autorisation), comme une inscription pro",
    !aj.d.getElementById("champs-ajout").disabled && aj.d.getElementById("champs-autre").disabled && ["ville", "adresse", "telephone", "email", "autorise"].every(req) && !!aj.d.querySelector('#champs-ajout [name="whatsapp"]') && !!aj.d.querySelector('#champs-ajout [name="horaires"]'));
}

// -- espace professionnels et formule Pro (règles d'Ahmed du 06/10/2026)
{
  const ins = lire("inscription/index.html");
  check("bouton « Inscription Pro » visible dans l'en-tête de chaque page, vers les prix et avantages", /class="entete-pro" href="\$\{racine\}inscription\/#offres"/.test(lire("assets/page.js")) && lire("index.html").includes('href="inscription/#offres"') && /class="appel-pro"><a class="btn btn-pro" href="inscription\/#offres"/.test(lire("index.html")));
  check("paiement : D17 et IZI mènent à leurs applications officielles (Google Play + iPhone), mode d'emploi du transfert, plus de Wafacash (pas de compte, décision d'Ahmed du 08/10/2026)",
    !/Wafacash/i.test(ins) && ins.includes('href="https://play.google.com/store/apps/details?id=tn.mobipost"') && ins.includes('href="https://play.google.com/store/apps/details?id=tn.izi.consumer"') &&
    ins.includes("apps.apple.com/tn/app/digipostbank-d17/id1475640303") && ins.includes("apps.apple.com/tn/app/izi/id1603653941") && /Transfert rapide/.test(ins));
  check("paiement : logos D17 / IZI dans les boutons, étape 2 pour les deux applications, bouton « ? » avec les deux écrans d'exemple", ["d17.png", "izi.png", "transfert-d17.svg", "transfert-izi.svg"].every(f => existsSync(join(root, "assets/paiement", f))) && /class="appli-btn"[^>]*><img src="\.\.\/assets\/paiement\/d17\.png"/.test(lire("inscription/index.html")) && /class="aide-transfert"/.test(lire("inscription/index.html")) && /Transfert d’argent/.test(lire("inscription/index.html")));
  check("paiement simple et rassurant (règle commune du 08/10/2026) : 3 étapes numérotées, phrase de confiance, et la description de l'offre se cache quand « Paiement » est ouvert",
    /<ol class="paie-etapes">(\s*<li>[\s\S]*?<\/li>){3}\s*<\/ol>/.test(ins) && /class="paie-confiance"/.test(ins) && /class="avantages masque-si-paiement"/.test(ins) &&
    lire("assets/style.css").includes(":has(> details.paiement[open]) > .masque-si-paiement{display:none}"));
  check("bouton « Paiement » : modes de paiement visibles d'un clic avant l'inscription (virement ou D17 / IZI / Wafacash + montant)", /<details class="paiement" id="paiement"><summary[^>]*>[\s\S]*Paiement[\s\S]*(Virement bancaire|D17|IZI|Wafacash)[\s\S]*Montant/.test(ins));
  check("page Inscription Pro : accroche « Gagnez en visibilité » + profil référencé en arabe et en français, dans le gouvernorat", /Gagnez en visibilité/.test(ins) && /Rendez votre profil accessible et référencé en ligne, en arabe et en français, dans votre gouvernorat/.test(ins));
  check("professionnels : offre gratuite + formule Pro avec 1er mois gratuit et prix affichés", /class="offre pro"/.test(ins) && /mois offert/.test(ins) && /pour toujours/.test(ins) && /jamais supprimée/.test(ins) && /Sans engagement au-delà d'un an/.test(ins));
  if (C.inscriptions_ouvertes !== true) check("inscriptions fermées (pas de déclaration INPDP) : ni formulaire Pro, ni coordonnées de paiement, ni page conditions",
    !/id="choix-pro"/.test(ins) && !/id="apres-pro"/.test(ins) && !existsSync(join(root, "conditions", "index.html")));
  else check("inscriptions ouvertes : accord ou déclaration INPDP noté, au moins un moyen de paiement, WhatsApp pour la preuve", !!(C.pro && (C.pro.inpdp || C.pro.inpdp_accord) && ((C.pro.virement && C.pro.virement.rib) || (C.pro.autres_paiements || []).length) && C.pro.whatsapp_preuve));
  // simulation complète dans une copie temporaire : inscriptions ouvertes, un Pro en essai, un Pro expiré, une fiche vérifiée
  const { mkdtempSync, cpSync, writeFileSync, rmSync } = await import("fs");
  const { tmpdir } = await import("os");
  const { execFileSync } = await import("child_process");
  const tmp = mkdtempSync(join(tmpdir(), "annuaire-pro-"));
  try {
    cpSync(root, tmp, { recursive: true, filter: s => !/[\\/](node_modules|\.git)([\\/]|$)/.test(s.slice(root.length)) });
    // 11/12/2026 (robot tests de Professionnels coupé : la simulation reconstruit le site 8 fois et, avec ~18 000 fiches, une construction
    // dépasse 8 min) : la COPIE garde les 3 fiches testées + 40 autres fiches par gouvernorat. Mêmes vérifications, données réduites.
    // les 3 fiches testées ont une page (une fiche sans page, A.11, ou un doublon fusionné n'en a pas)
    const choix3 = attendues.filter(f => !retraits.includes(f.id) && !sansPageVoulu(f) && aUnePage(f)).slice(0, 3);
    { const garde = new Set(choix3.map(f => f.id)), parG = {};
      // fiches manuelles en morceaux : la copie réduite les réécrit en un petit fichier unique (lu de la même façon)
      if (existsSync(join(tmp, "donnees/manuels/index.json"))) { writeFileSync(join(tmp, "donnees/manuels.json"), JSON.stringify(lireManuels(tmp))); rmSync(join(tmp, "donnees/manuels"), { recursive: true, force: true }); }
      for (const nomF of ["osm", "manuels", "inscrits", "importes"]) {
        const p = join(tmp, "donnees", nomF + ".json"); if (!existsSync(p)) continue;
        const d = JSON.parse(readFileSync(p, "utf8"));
        d.fiches = (d.fiches || []).filter(f => garde.has(f.id) || (parG[f.gouvernorat] = (parG[f.gouvernorat] || 0) + 1) <= 40);
        writeFileSync(p, JSON.stringify(d)); } }
    const ids = choix3.map(f => f.id);
    const [idEssai, idFini, idVerif] = ids;
    const essaiNom = attendues.find(f => f.id === idEssai).nom;
    writeFileSync(join(tmp, "donnees/pros.json"), JSON.stringify({ pros: [
      { fiche: idEssai, formule: "pro", debut: "2026-10-01", description: { fr: "Présentation test", ar: "تقديم تجريبي" }, specialites: ["Spécialité test"], whatsapp: "98000000" },
      { fiche: idFini, formule: "pro", debut: "2026-06-01" },
      { fiche: idVerif, formule: "gratuite", verifiee: "2026-10-02", lat: 36.81234, lon: 10.17654 } ] }));
    const cfg = JSON.parse(readFileSync(join(tmp, "config.json"), "utf8"));
    cfg.pro = { ...(cfg.pro || {}), virement: { titulaire: "SUARL TEST", banque: "Banque test", rib: "00 000 0000000000000 00" }, autres_paiements: [{ nom: "D17", detail: "99 999 999" }] };
    writeFileSync(join(tmp, "config.json"), JSON.stringify(cfg));
    execFileSync(process.execPath, [join(tmp, "tools/construire.mjs")], { env: { ...process.env, PRO_OUVERT: "1", AUJOURDHUI: "2026-10-15" }, stdio: "pipe" });
    const L = f => readFileSync(join(tmp, f), "utf8");
    const accueil = accueilComplet(L), gEssai = attendues.find(f => f.id === idEssai).gouvernorat;
    const ordre = [...L(`gouvernorat/${gEssai}/index.html`).matchAll(/href="\.\.\/\.\.\/fiche\/([^/]+)\//g)].map(m => m[1]);
    check("Pro en mois gratuit : en tête de son gouvernorat, badge « Pro », note honnête sur l'ordre", ordre[0] === idEssai && /class="badge pro"/.test(accueil) && /note-pro/.test(L(`gouvernorat/${gEssai}/index.html`)));
    const fe = L(`fiche/${idEssai}/index.html`);
    check("fiche Pro : présentation, spécialités, WhatsApp de la formule", fe.includes("Présentation test") && fe.includes("Spécialité test") && fe.includes("wa.me/21698000000"));
    const ff = L(`fiche/${idFini}/index.html`);
    check("Pro non payé après le mois gratuit : redevient gratuite TOUTE SEULE, sans être supprimée", !/class="badge pro"/.test(ff) && accueil.includes(`class="fiche-carte" href="fiche/${idFini}/"`) && ff.includes(attendues.find(f => f.id === idFini).nom.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")));
    check("position venue du bouton activer-pro (pros.json) : bouton Itinéraire et JSON-LD vers ces coordonnées", L(`fiche/${idVerif}/index.html`).includes("google.com/maps/dir/?api=1&destination=36.81234%2C10.17654") && /"latitude":36.81234,"longitude":10.17654/.test(L(`fiche/${idVerif}/index.html`)));
    check("fiche vérifiée gratuite : badge « Vérifiée » et date", /badge verifiee/.test(L(`fiche/${idVerif}/index.html`)) && L(`fiche/${idVerif}/index.html`).includes("le 2026-10-02"));
    const io = L("inscription/index.html");
    check("inscriptions ouvertes : formulaire Pro (formule, cases d'autorisation et de conditions), page conditions sans renouvellement automatique",
      /id="choix-pro"/.test(io) && /name="formule" value="pro"/.test(io) && /name="autorise"[^>]*required/.test(io) && /name="conditions"[^>]*required/.test(io) && /aucun renouvellement automatique/.test(L("conditions/index.html")));
    check("coordonnées de paiement (virement + D17) dans le bouton « Paiement » de l'offre Pro ET dans la confirmation après l'envoi", ["00 000 0000000000000 00", "D17", "99 999 999"].every(x => io.slice(io.indexOf('<details class="paiement"'), io.indexOf("paie-confiance")).includes(x)) && /<div class="apres-pro" id="apres-pro" hidden>[\s\S]*00 000 0000000000000 00/.test(io) && /href="#pro"/.test(io));
    check("fiche non Pro : lien « Vérifiez votre fiche gratuitement » vers le formulaire Pro", L(`fiche/${idVerif}/index.html`).includes(`inscription/?fiche=${idVerif}&amp;nom=`));
    // AN.2 (25/11/2026) : encadré du professionnel EN HAUT de la fiche (sous le nom), à la place de l'ancien lien du bas
    { const fv = L(`fiche/${idVerif}/index.html`), gv = attendues.find(f => f.id === idVerif).gouvernorat;
      const gNom = { "ariana": "Ariana", "beja": "Béja", "ben-arous": "Ben Arous", "bizerte": "Bizerte", "gabes": "Gabès", "gafsa": "Gafsa", "jendouba": "Jendouba", "kairouan": "Kairouan", "kasserine": "Kasserine", "kebili": "Kébili", "le-kef": "Le Kef", "mahdia": "Mahdia", "la-manouba": "La Manouba", "medenine": "Médenine", "monastir": "Monastir", "nabeul": "Nabeul", "sfax": "Sfax", "sidi-bouzid": "Sidi Bouzid", "siliana": "Siliana", "sousse": "Sousse", "tataouine": "Tataouine", "tozeur": "Tozeur", "tunis": "Tunis", "zaghouan": "Zaghouan" }[gv];
      const enc = (fv.match(/<div class="encadre-pro">[\s\S]*?<\/div>/) || [""])[0];
      check("AN.2 : fiche sans formule Pro -> encadré dans le bandeau, sous le nom (avant les boutons Appeler / WhatsApp), FR + AR, gouvernorat cité, vrai bouton vers le formulaire Pro (nom pré-rempli)",
        !!enc && fv.indexOf('class="encadre-pro"') > fv.indexOf('class="titre-fiche"') && fv.indexOf('class="encadre-pro"') < fv.indexOf("<main") &&
        enc.includes(`passez en tête ${/^[AEIOUÉ]/.test(gNom) ? "d'" + gNom : gNom === "Le Kef" ? "du Kef" : "de " + gNom} avec la formule Pro`) && /تصدّر قائمة ولاية/.test(enc) && /<a class="btn clair" href="\.\.\/\.\.\/inscription\/\?fiche=[^"&]+&amp;nom=[^"]+#pro" data-inscription="fiche">/.test(enc));
      check("AN.2 : l'ancien lien « Vérifiez votre fiche gratuitement » du bas a disparu (pas de doublon), « Compléter ou corriger » reste", !/data-clic="reclamer"/.test(fv) && (fv.match(/Vérifiez votre fiche gratuitement/g) || []).length === 1 && /action=corriger/.test(fv));
      check("AN.2 : fiche Pro -> pas d'encadré", !/class="encadre-pro"/.test(fe)); }
    // AN.1 (25/11/2026) : contacts du mois (données inventées) ; AUJOURDHUI 2026-10-15 -> mois précédent = septembre 2026
    { const idC = ids[2], idSans = ids[1];
      const construire = (contenu, jour = "2026-10-15") => { writeFileSync(join(tmp, "donnees/contacts.json"), JSON.stringify(contenu));
        execFileSync(process.execPath, [join(tmp, "tools/construire.mjs")], { env: { ...process.env, PRO_OUVERT: "1", AUJOURDHUI: jour }, stdio: "pipe" }); };
      construire({ mois: "2026-09", fiches: { [idC]: 12, [idEssai]: 1, [idSans]: 0 } });
      const fc = L(`fiche/${idC}/index.html`), fp = L(`fiche/${idEssai}/index.html`), fs0 = L(`fiche/${idSans}/index.html`);
      check("AN.1 : chiffre du mois précédent dans l'encadré de la fiche (FR + AR), une seule fois",
        /<div class="encadre-pro">[\s\S]*📞 12\u00a0contacts par notre site en septembre 2026[\s\S]*<\/div>/.test(fc) && fc.includes("طلب اتصال عبر موقعنا في سبتمبر") && (fc.match(/📞/g) || []).length === 2);
      check("AN.1 : fiche Pro (sans encadré) -> phrase complète sous les boutons (singulier juste)", fp.includes('<p class="contacts-mois">') && fp.includes("📞 1\u00a0demande de contact (appel, WhatsApp, itinéraire) par notre site en septembre 2026"));
      check("AN.1 : 0 contact ou fiche absente du fichier -> rien d'affiché", !/📞|contacts-mois/.test(fs0));
      construire({ mois: "2026-08", fiches: { [idC]: 12 } });
      check("AN.1 : fichier périmé (mois d'avant le mois précédent) -> rien d'affiché", !/contacts-mois|📞/.test(L(`fiche/${idC}/index.html`)));
      construire({ mois: "2026-10", fiches: { [idC]: 12 } });
      check("AN.1 : mois en cours (pas fini) -> rien d'affiché", !/contacts-mois|📞/.test(L(`fiche/${idC}/index.html`)));
      construire({ mois: "2026-09", fiches: { [idC]: "12" } });
      check("AN.1 : chiffre illisible -> rien d'affiché (jamais inventé)", !/📞/.test(L(`fiche/${idC}/index.html`)));
      construire({ mois: "2026-12", fiches: { [idC]: 4 } }, "2027-01-03");
      check("AN.1 : janvier -> décembre de l'année d'avant", L(`fiche/${idC}/index.html`).includes("décembre 2026"));
      rmSync(join(tmp, "donnees/contacts.json"));
      execFileSync(process.execPath, [join(tmp, "tools/construire.mjs")], { env: { ...process.env, PRO_OUVERT: "1", AUJOURDHUI: "2026-10-15" }, stdio: "pipe" });
      check("AN.1 : pas de fichier contacts -> rien d'affiché, pages construites", !/📞/.test(L(`fiche/${idC}/index.html`)) && /class="encadre-pro"/.test(L(`fiche/${idC}/index.html`))); }
    check("jamais « meilleur » dans l'espace professionnels", !/meilleur/i.test(io.replace(/n'écrivons jamais qu'un établissement est « le meilleur »/g, "")) && !/meilleur/i.test(L("conditions/index.html").replace(/« le meilleur »/g, "")));
    if (JSDOM) {
      const html = io.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, "");
      const dom = new JSDOM(html, { runScripts: "outside-only", url: C.url + `inscription/?fiche=${idEssai}&nom=${encodeURIComponent(essaiNom)}#pro` });
      const w = dom.window, envois = [];
      w.goatcounter = { count: o => envois.push(o.path) };
      const appelsP = [];
      w.fetch = async (u, o) => { appelsP.push([String(u), o]); return { ok: true }; };
      for (const js of ["assets/conf.js", "assets/page.js", "assets/annuaire.js"]) w.eval(L(js));
      await new Promise(r => setTimeout(r, 50));
      const d = w.document, form = d.querySelector('form[data-envoi="pro"]');
      // 08/12/2026 (Ahmed : « pourquoi deux formulaires ? ») : UN formulaire ; « Vérifier ma fiche » (#pro) coche « C'est mon établissement »
      check("formulaire unique : un seul formulaire de fiche sur la page, « C'est mon établissement » cochée par le lien de la fiche, choix Pro visible",
        d.querySelectorAll('form[data-envoi="pro"], form[data-envoi="demande"]').length === 1 && !!form && d.getElementById("d-moi").checked && !d.getElementById("choix-pro").hidden && !d.getElementById("choix-pro").disabled);
      check("formulaire Pro : fiche et nom pré-remplis depuis le lien de la fiche", d.getElementById("champ-fiche").value === idEssai && d.getElementById("d-nom").value === essaiNom);
      d.getElementById("d-moi").checked = false; d.getElementById("d-moi").dispatchEvent(new w.Event("change"));
      check("formulaire unique : case décochée -> simple demande (choix Pro caché et non envoyé)", form.dataset.envoi === "demande" && d.getElementById("choix-pro").disabled && !new w.FormData(form).has("formule"));
      d.getElementById("d-moi").checked = true; d.getElementById("d-moi").dispatchEvent(new w.Event("change"));
      check("confirmation cachée avant l'envoi", d.getElementById("apres-pro").hidden);
      form.querySelector('input[value="pro"]').checked = true;
      form.dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
      await new Promise(r => setTimeout(r, 50));
      check("après l'envoi : confirmation + coordonnées de paiement visibles, envoi compté (formule pro)", !d.getElementById("apres-pro").hidden && form.hidden && envois.includes(`envoi-pro-pro@${C.id}`));
      // 08/12/2026 (« oui fais le » d'Ahmed) : l'inscription professionnelle entre dans le circuit § 79 (carnet + e-mail « Confirmer ma fiche »)
      const apP = appelsP.find(([u]) => u === "https://api-email.clicvia.com/fiche");
      let jp = {}; try { jp = JSON.parse(apP[1].body); } catch (e) { /* vide */ }
      check("08/12/2026 : inscription professionnelle envoyée au carnet (type pro, formule Pro, fiche déjà sur le site, annuaire)",
        !!apP && jp.type === "pro" && jp.formule === "pro" && jp.fiche_existante === idEssai && jp.annuaire === C.id && jp.etablissement === essaiNom && "presentation" in jp);
      check("08/12/2026 : après l'inscription pro, la page demande de toucher « Confirmer ma fiche » (publication dans l'heure, badge Vérifiée)",
        /Confirmer ma fiche/.test(d.getElementById("apres-pro").textContent) && /dans l'heure/.test(d.getElementById("apres-pro").textContent));
    }
  } catch (e) { check("simulation de la formule Pro : " + e.message, false); }
  finally { rmSync(tmp, { recursive: true, force: true }); }
}

// 25/10/2026 (RÈGLE D'AHMED, règle commune § 44 : « la page Comment fonctionne le site doit être mise à jour chaque fois qu'on modifie
// le site ») : chaque fonction visible (repère dans les pages ou le code) doit être expliquée dans a-propos/ ; nouvelle fonction = une ligne
// ici + son explication dans la page (construire.mjs, bloc « Comment fonctionne le site ? »)
{ const ap = lire("a-propos/index.html"), acc = lire("index.html"), pjs = lire("assets/page.js"), ajs = lire("assets/annuaire.js");
  const fiches = fichesPages.slice(0, 400).map(lire).join("\n"), ins = lire("inscription/index.html");
  const autres = pages.filter(p => p.startsWith("metier/") || p.startsWith("gouvernorat/")).map(lire).join("\n");
  const FONCTIONS = [
    ["inscription professionnelle confirmée par e-mail (08/12/2026)", /id="choix-pro"/.test(ins), /inscription d'un professionnel \(formule gratuite ou Pro\)/],
    ["chiffres du marché (A.19 idée 4, 13/12/2026)", existsSync(join(root, "chiffres/index.html")), /Chiffres du marché<\/strong>[\s\S]*par métier et par gouvernorat/],
    ["trouver vos fournisseurs (A.19 idée 5, 13/12/2026)", /class="carte fournisseurs"/.test(autres), /Trouver vos fournisseurs<\/strong>[\s\S]*entreprises\.clicvia\.com/],
    ["accueil léger sans liste (A.18, 12/12/2026)", /id="voir-tout"/.test(acc), /Accueil léger<\/strong>[\s\S]*Voir toutes les fiches/],
    ["recherche (aussi « au son »)", /id="recherche"/.test(acc), /Recherche<\/strong>[\s\S]*Jerba = Djerba/],
    ["filtre par gouvernorat", /id="choix-g"/.test(acc), /Filtre par gouvernorat/],
    ["carte de la Tunisie", /class="carte-tn"/.test(acc), /Carte de la Tunisie/],
    ["catégories de métiers -> métiers (10/12/2026)", /id="choix-cat"/.test(acc), /Catégories et métiers<\/strong>[\s\S]*Métier ou commerce/],
    ["annuaires spécialisés liés (11/12/2026)", /class="lies"/.test(acc), /Annuaires spécialisés<\/strong>[\s\S]*jamais deux nombres/],
    ["choix en puces et spécialités (10/12/2026)", /id="cc-bouton"/.test(acc), /Choix en puces et spécialités<\/strong>[\s\S]*CNAM/],
    ["pages par métier", existsSync(join(root, "metier")), /Page de chaque métier/],
    ["une adresse par langue, pages ar/ (11/12/2026)", existsSync(join(root, "ar/index.html")), /Français ou arabe<\/strong>[\s\S]*\/ar\//],
    ["bouton Appeler", /data-clic="tel"/.test(fiches), /Appeler/],
    ["bouton WhatsApp", /data-clic="whatsapp"/.test(fiches), /WhatsApp<\/strong>/],
    ["bouton Itinéraire", /data-clic="itineraire"/.test(fiches), /Itinéraire<\/strong>/],
    ["badges Vérifiée / Pro", /Vérifiée/.test(ins), /« Vérifiée »[\s\S]*« Pro »/],
    ["corriger ou retirer une fiche", /action=retirer/.test(fiches), /Corriger ou retirer une fiche/],
    ["espace professionnels et formule Pro", /id="offres"/.test(ins), /Espace professionnels[\s\S]*formule Pro/],
    ["« Voir aussi » (organisme de la profession)", /class="carte voir-aussi"/.test(acc + autres), /Voir aussi<\/strong>/],
    ["français et arabe", /class="langue"/.test(pjs), /Français et arabe/],
    ["bouton Partager", /class="partager"/.test(pjs), /Partager<\/strong>/],
    ["vidéo de présentation", existsSync(join(root, "video/index.html")), /Vidéo de présentation/],
    ["Votre avis", /id="avis"/.test(acc), /Votre avis<\/strong>/],
    ["services utiles aux pros sur la page Professionnels (16/12/2026)", /class="note liens-pros"/.test(ins), /Gratuit aussi pour votre activité<\/strong>/],
    ["liens vers nos autres sites", /liens-amis|lien-vedette|lien-retour/.test(acc + autres), /Nos autres sites gratuits/],
    ["installation sur le téléphone", existsSync(join(root, "manifest.webmanifest")) && existsSync(join(root, "sw.js")), /écran d'accueil/],
    ["mise à jour automatique (robot du 1er du mois)", existsSync(join(root, ".github/workflows/maj.yml")), /chaque mois \(le 1er\)/],
    ["statistiques anonymes (GoatCounter, recherches sans résultat)", /recherche-vide@/.test(ajs), /GoatCounter[\s\S]*mots cherchés sans résultat/],
    ["clics vers l'espace professionnels comptés (AN.4)", /data-inscription/.test(ajs), /clics vers l'espace professionnels/],
    ["contacts du mois sur la fiche (AN.1)", /contacts\.json/.test(lire("tools/construire.mjs")), /Contacts du mois<\/strong>[\s\S]*mois précédent/],
    ["position sur la carte (formulaires professionnels)", /data-position/.test(ins), /Position sur la carte<\/strong>[\s\S]*facultatif/],
    ["encadré « C'est votre établissement ? » (AN.2)", /class="encadre-pro"/.test(fiches), /Encadré « C'est votre établissement/],
    ["pages des métiers les plus cherchés (§ 85)", C.metiers.some(m => m.soigne), /Pages des métiers les plus cherchés<\/strong>[\s\S]*principales villes/],
    ["fiches de registre sans téléphone sans page (A.11)", (C.fiches_sans_page || []).length > 0, /Sociétés du registre sans téléphone<\/strong>[\s\S]*sa propre page/],
    ["publication automatique après confirmation de l'e-mail (§ 79)", existsSync(join(root, ".github/workflows/fiches-confirmees.yml")), /Confirmer ma fiche/]];
  const manque = FONCTIONS.filter(([, sur, re]) => sur && !re.test(ap)).map(([n]) => n);
  check(`page « Comment fonctionne le site ? » à jour : chaque fonction du site y est expliquée (${FONCTIONS.filter(f => f[1]).length} fonctions)` + (manque.length ? " — manque : " + manque.join(", ") : ""),
    manque.length === 0);
  check("page « Comment fonctionne le site ? » : titre h1 (FR + AR), lien sur l'accueil et dans le pied de page de toutes les pages",
    /<h1><span data-l="fr">Comment fonctionne le site\u00a0\?<\/span><span data-l="ar">كيف يعمل الموقع؟<\/span><\/h1>/.test(ap)
    && /class="lien-comment"><a href="a-propos\/">/.test(acc) && /a-propos\/">\$\{T\("Comment fonctionne le site/.test(pjs) && /<footer id="pied"[ >]/.test(acc) && /<footer id="pied"[ >]/.test(ap)); }

// 03/12/2026 (Ahmed : « oui ajoute-le ») : « Placer ma boutique sur la carte » sous l'adresse des formulaires professionnels.
// Bouton FR + AR, Leaflet (copie locale, BSD) jamais dans les pages (chargé au clic seulement), lat / lng envoyés SEULEMENT si choisis.
{ const ins = lire("inscription/index.html");
  const blocs = [...ins.matchAll(/<input id="([pd])-adresse"[^>]*>\s*<div class="position" id="\1-position" data-position>/g)].map(m => m[1]);
  // 08/12/2026 (Ahmed : « une petite carte ») : une PETITE carte de la Tunisie (SVG, aucune tuile) à toucher, sous l'adresse, FR + AR
  check("carte de position : petite carte à toucher sous l'adresse du formulaire unique, FR + AR, sans image à télécharger",
    blocs.length === 1 && blocs[0] === "d" && /<button type="button" class="btn-position apercu-carte"><svg class="mini-tn"/.test(ins)
    && (ins.match(/class="mini-g"/g) || []).length === 24 && /<span data-l="fr">Ou touchez la carte<\/span><span data-l="ar">أو اضغط على الخريطة<\/span>/.test(ins));
  check("carte de position : champs lat / lng cachés et désactivés au départ (rien envoyé sans choix)",
    (ins.match(/<input type="hidden" name="lat" value="" disabled><input type="hidden" name="lng" value="" disabled>/g) || []).length === blocs.length);
  check("carte de position : Leaflet copié localement (licence BSD) et jamais chargé par une page (seulement au clic)",
    ["leaflet.js", "leaflet.css", "LICENSE"].every(f => existsSync(join(root, "assets/leaflet", f))) && /BSD 2-Clause/.test(lire("assets/leaflet/LICENSE"))
    && pages.every(p => !/assets\/leaflet\//.test(lire(p))));
  check("carte de position : CSP img-src autorise seulement en plus les tuiles OpenStreetMap", /img-src 'self' data: \S+ https:\/\/tile\.openstreetmap\.org;/.test(ins) && !/unpkg|cdnjs|jsdelivr/.test(ins));
  if (JSDOM) {
    const ouvrirIns = async (fauxL) => {
      const html = ins.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, "");
      const dom = new JSDOM(html, { runScripts: "outside-only", url: C.url + "inscription/" });
      const w = dom.window; w.goatcounter = { count: () => {} }; w.fetch = async () => ({ ok: true });
      if (fauxL) w.L = fauxL;
      for (const js of ["assets/conf.js", "assets/page.js", "assets/annuaire.js"]) w.eval(lire(js));
      await new Promise(r => setTimeout(r, 50));
      return { w, d: w.document };
    };
    let { w, d } = await ouvrirIns();
    const donnees = () => new w.FormData(d.querySelector('form[data-envoi="demande"]'));
    check("carte de position : Leaflet pas chargé avant le clic", !d.querySelector('script[src*="leaflet"]') && !d.querySelector('link[href*="leaflet"]'));
    check("carte de position : sans choix, ni lat ni lng dans l'envoi du formulaire", !donnees().has("lat") && !donnees().has("lng"));
    d.querySelector("#d-position .btn-position").dispatchEvent(new w.Event("click"));
    await new Promise(r => setTimeout(r, 20));
    check("carte de position : le clic charge Leaflet (copie locale du site) et ouvre la carte",
      /assets\/leaflet\/leaflet\.js/.test((d.querySelector('script[src*="leaflet"]') || {}).src || "") && !d.querySelector("#d-position .position-boite").hidden);
    // faux Leaflet : on simule le toucher de la carte
    const ev = {}, faux = { map: () => ({ setView() { return this; }, attributionControl: { setPrefix() {} }, on(n, f) { ev[n] = f; }, invalidateSize() {} }),
      tileLayer: () => ({ addTo() {} }), control: { zoom: () => ({ addTo() { return this; }, remove() {} }) }, divIcon: () => ({}),
      marker: () => ({ addTo() { return this; }, on() {}, setLatLng() {}, getElement: () => null, remove() {} }) };
    ({ w, d } = await ouvrirIns(faux));
    d.querySelector("#d-position .btn-position").dispatchEvent(new w.Event("click"));
    await new Promise(r => setTimeout(r, 20));
    if (ev.click) ev.click({ latlng: { lat: 36.8065432, lng: 10.1815678 } });
    const fd = donnees();
    check("carte de position : après le choix, lat / lng arrondis à 5 décimales envoyés avec le formulaire, « Position choisie ✓ » visible",
      fd.get("lat") === "36.80654" && fd.get("lng") === "10.18157" && !d.querySelector("#d-position .position-ok").hidden);
    d.querySelector(".langue").dispatchEvent(new w.Event("click"));
    check("carte de position : en arabe, aria-label de la carte et message en arabe (une langue par page)",
      /الخريطة/.test(d.querySelector("#d-position .position-carte").getAttribute("aria-label") || "") && /الدبوس/.test(d.querySelector("#d-position .position-statut").textContent));
    d.querySelector("#d-position .lien-retirer").dispatchEvent(new w.Event("click"));
    check("carte de position : « Retirer » enlève lat / lng de l'envoi", !donnees().has("lat") && !donnees().has("lng") && d.querySelector("#d-position .position-ok").hidden);
  } }

// 03/12/2026 : position choisie sur la carte du formulaire -> bouton activer-pro (case « position ») -> tools/activer_pro.py --position.
// Format et Tunisie contrôlés AVANT toute écriture (refus clair, rien modifié) ; vide = comme avant ; position gardée dans pros.json.
{ const { mkdtempSync, mkdirSync, cpSync, writeFileSync, rmSync } = await import("fs");
  const { tmpdir } = await import("os");
  const { spawnSync } = await import("child_process");
  const PY = process.platform === "win32" ? "python" : "python3";
  const tmp = mkdtempSync(join(tmpdir(), "annuaire-pos-"));
  try {
    mkdirSync(join(tmp, "tools")); mkdirSync(join(tmp, "donnees"));
    cpSync(join(root, "tools/activer_pro.py"), join(tmp, "tools/activer_pro.py")); cpSync(join(root, "config.json"), join(tmp, "config.json"));
    const id0 = attendues[0].id, m0 = C.metiers[0].id;
    writeFileSync(join(tmp, "donnees/osm.json"), JSON.stringify({ fiches: [{ id: id0, nom: "Essai", metier: m0, gouvernorat: "tunis", lat: 36.8, lon: 10.1 }] }));
    const lancer = (...a) => spawnSync(PY, [join(tmp, "tools/activer_pro.py"), ...a], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } });
    const pros = () => existsSync(join(tmp, "donnees/pros.json")) ? JSON.parse(readFileSync(join(tmp, "donnees/pros.json"), "utf8")).pros : [];
    let r = lancer("--action", "verifiee", "--fiche", id0, "--position", "48.85837,2.29448");
    check("activer-pro : position hors de Tunisie refusée clairement, rien modifié", r.status !== 0 && /pas en Tunisie/.test(r.stderr + r.stdout) && !pros().length);
    r = lancer("--action", "verifiee", "--fiche", id0, "--position", "36,80654 10,18157");
    check("activer-pro : position au mauvais format (virgules décimales) refusée clairement, rien modifié", r.status !== 0 && /refusée/.test(r.stderr + r.stdout) && !pros().length);
    r = lancer("--action", "verifiee", "--fiche", id0, "--position", "");
    check("activer-pro : position vide = comme avant (fiche vérifiée, aucune position)", r.status === 0 && pros().length === 1 && !("lat" in pros()[0]));
    r = lancer("--action", "essai", "--fiche", id0, "--position", " 36.8065432, 10.1815678 ");
    check("activer-pro : position valide gardée dans pros.json, arrondie à 5 décimales", r.status === 0 && pros()[0].lat === 36.80654 && pros()[0].lon === 10.18157);
    r = lancer("--action", "essai", "--nom", "Nouvelle fiche test", "--metier", m0, "--gouvernorat", "sfax", "--ville", "Sfax", "--telephone", "74000000", "--position", "34.74001,10.76002");
    const ins = JSON.parse(readFileSync(join(tmp, "donnees/inscrits.json"), "utf8")).fiches;
    check("activer-pro : nouvelle fiche créée avec la position (lat / lon)", r.status === 0 && ins.length === 1 && ins[0].lat === 34.74001 && ins[0].lon === 10.76002);
    // 07/12/2026 : carnet des fiches proposées (variable PREVENIR) -> état envoyé après la publication par tools/prevenir_fiche.py
    const prev = join(tmp, "prevenir.json");
    const lancerP = (...a) => spawnSync(PY, [join(tmp, "tools/activer_pro.py"), ...a], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", PREVENIR: prev } });
    r = lancerP("--action", "verifiee", "--nom", "Atelier carnet", "--metier", m0, "--gouvernorat", "sfax", "--ville", "Sfax", "--telephone", "98 123 456");
    let pv = existsSync(prev) ? JSON.parse(readFileSync(prev, "utf8")) : {};
    check("activer-pro : fiche publiée -> état « publiee » pour le carnet (annuaire, téléphone, lien de la fiche)", r.status === 0 && pv.etat === "publiee" && pv.telephone === "98123456"
      && pv.annuaire === C.id && pv.lien === C.url.replace(/\/$/, "") + "/fiche/" + pv.fiche + "/" && /^ins-sfax-/.test(pv.fiche));
    rmSync(prev, { force: true });
    const avantIns = readFileSync(join(tmp, "donnees/inscrits.json"), "utf8"), avantPros = readFileSync(join(tmp, "donnees/pros.json"), "utf8");
    r = lancerP("--action", "refusee", "--telephone", "22111333");
    pv = existsSync(prev) ? JSON.parse(readFileSync(prev, "utf8")) : {};
    check("activer-pro : « refusee » -> état « refusee » pour le carnet, RIEN modifié sur le site", r.status === 0 && pv.etat === "refusee" && pv.telephone === "22111333"
      && readFileSync(join(tmp, "donnees/inscrits.json"), "utf8") === avantIns && readFileSync(join(tmp, "donnees/pros.json"), "utf8") === avantPros);
    rmSync(prev, { force: true });
    r = lancerP("--action", "refusee", "--telephone", "12");
    check("activer-pro : « refusee » sans téléphone de 8 chiffres refusé clairement", r.status !== 0 && !existsSync(prev));
    const yml = readFileSync(join(root, ".github/workflows/activer-pro.yml"), "utf8");
    check("activer-pro.yml : choix « refusee » et dernière étape prevenir_fiche.py (jeton FICHES_JETON) APRÈS la publication",
      /options: \[essai, paye, verifiee, arret, refusee\]/.test(yml) && yml.indexOf("prevenir_fiche.py") > yml.indexOf("name: Publier") && /FICHES_JETON: \$\{\{ secrets\.FICHES_JETON \}\}/.test(yml));
    // prevenir_fiche.py : sans jeton = rouge (jamais d'échec en silence) ; sans état = rien à faire
    cpSync(join(root, "tools/prevenir_fiche.py"), join(tmp, "tools/prevenir_fiche.py"));
    writeFileSync(prev, JSON.stringify({ annuaire: C.id, telephone: "22111333", etat: "refusee" }));
    r = spawnSync(PY, [join(tmp, "tools/prevenir_fiche.py")], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", PREVENIR: prev, FICHES_JETON: "" } });
    check("prevenir_fiche.py : jeton absent = robot rouge avec un message clair", r.status === 1 && /FICHES_JETON/.test(r.stdout));
    r = spawnSync(PY, [join(tmp, "tools/prevenir_fiche.py")], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1", PREVENIR: join(tmp, "absent.json") } });
    check("prevenir_fiche.py : rien à envoyer = vert", r.status === 0 && /rien à envoyer/.test(r.stdout));
    // § 79 (07/12/2026) : publication automatique des fiches confirmées par e-mail — décisions SANS réseau
    cpSync(join(root, "tools/publier_confirmees.py"), join(tmp, "tools/publier_confirmees.py"));
    const g0 = "Sfax", met0 = C.metiers[0].fr;
    const cas = [
      ["nouvelle", { etablissement: "Atelier Neuf Essai", metier: met0, gouvernorat: g0, ville: "Sfax", adresse: "Rue 1", telephone: "55 444 333", whatsapp: "", lat: "34.74", lng: "10.76" }],
      ["tel-connu", { etablissement: "Autre Essai", metier: met0, gouvernorat: g0, ville: "Sfax", telephone: "98123456" }],
      ["wa-connu", { etablissement: "Autre Essai 2", metier: met0, gouvernorat: g0, ville: "Sfax", telephone: "55000001", whatsapp: "98 123 456" }],
      ["meme-nom", { etablissement: "Atelier carnet", metier: met0, gouvernorat: g0, ville: "Sfax", telephone: "55000002" }],
      ["metier-inconnu", { etablissement: "Essai 3", metier: "Astronaute", gouvernorat: g0, ville: "Sfax", telephone: "55000003" }],
      ["gouv-inconnu", { etablissement: "Essai 4", metier: met0, gouvernorat: "Paris", ville: "Paris", telephone: "55000004" }]];
    // 08/12/2026 : inscription PROFESSIONNELLE (type pro) : fiche déjà sur le site reprise seulement avec le même téléphone ; formule Pro -> essai
    const idCarnet = (JSON.parse(readFileSync(join(tmp, "donnees/inscrits.json"), "utf8")).fiches.find(f => f.nom === "Atelier carnet") || {}).id;
    const pro = (x) => ({ type: "pro", formule: "gratuite", etablissement: "Pro Essai", metier: met0, gouvernorat: g0, adresse: "Rue 2", presentation: "Spécialiste essai", ...x });
    cas.push(["pro-meme-tel", pro({ telephone: "98 123 456", fiche_existante: idCarnet })],
      ["pro-autre-tel", pro({ telephone: "55000009", fiche_existante: idCarnet })],
      ["pro-introuvable", pro({ telephone: "55000010", fiche_existante: "fiche-qui-n-existe-pas" })],
      ["pro-essai-nouvelle", pro({ etablissement: "Pro Nouveau Essai", telephone: "55000011", formule: "pro" })],
      ["pro-deja-pro", pro({ telephone: "55000012", formule: "pro", fiche_existante: id0 })]);
    const code = "import json,sys; sys.path.insert(0, sys.argv[1]); import publier_confirmees as P; cas=json.loads(sys.argv[2]); c=P.numeros_connus(); i=P.AP.toutes_fiches(); " +
      "print(json.dumps({n: P.decision({'fiche': f}, c, i) for n, f in cas}))";
    r = spawnSync(PY, ["-c", code, join(tmp, "tools"), JSON.stringify(cas)], { encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } });
    let dec = {}; try { dec = JSON.parse(r.stdout.trim().split(String.fromCharCode(10)).pop()); } catch (e) { /* vide */ }
    check("§ 79 : fiche confirmée nouvelle -> publiée par activer_pro verifiee avec adresse, position, gouvernorat en identifiant",
      dec.nouvelle?.[0] === "publier" && dec.nouvelle[1].includes("verifiee") && dec.nouvelle[1].includes("Rue 1") && dec.nouvelle[1].includes("sfax") && dec.nouvelle[1].includes("34.74,10.76"));
    check("§ 79 : téléphone ou WhatsApp déjà dans l'annuaire -> attente (Ahmed décide)", dec["tel-connu"]?.[0] === "attente" && dec["wa-connu"]?.[0] === "attente");
    check("§ 79 : même nom dans le même gouvernorat -> attente (jamais une fiche existante écrasée)", dec["meme-nom"]?.[0] === "attente");
    check("§ 79 : métier ou gouvernorat inconnu -> attente", dec["metier-inconnu"]?.[0] === "attente" && dec["gouv-inconnu"]?.[0] === "attente");
    const argsMT = dec["pro-meme-tel"]?.[1] || [];
    check("08/12/2026 : inscription pro sur une fiche déjà sur le site avec le MÊME téléphone -> publiée (verifiee, --fiche, présentation), jamais une 2e fiche",
      !!idCarnet && dec["pro-meme-tel"]?.[0] === "publier" && argsMT.includes("verifiee") && argsMT[argsMT.indexOf("--fiche") + 1] === idCarnet && argsMT.includes("Spécialiste essai") && !argsMT.includes("--nom"));
    check("08/12/2026 : inscription pro sur une fiche avec un AUTRE téléphone, ou fiche introuvable -> attente (Ahmed décide)",
      dec["pro-autre-tel"]?.[0] === "attente" && dec["pro-introuvable"]?.[0] === "attente");
    check("08/12/2026 : formule Pro choisie -> publiée en « essai » (1er mois offert à la mise en ligne), même sans ville",
      dec["pro-essai-nouvelle"]?.[0] === "publier" && dec["pro-essai-nouvelle"][1].includes("essai") && !dec["pro-essai-nouvelle"][1].includes("verifiee"));
    check("08/12/2026 : fiche déjà en formule Pro -> attente (le mois offert n'est jamais redonné)", dec["pro-deja-pro"]?.[0] === "attente");
    // paiement reçu (activer-pro paye) -> état pro_paye + date de fin pour l'e-mail n° 3 ; présentation gardée
    r = lancerP("--action", "paye", "--fiche", idCarnet, "--mois", "12");
    pv = existsSync(prev) ? JSON.parse(readFileSync(prev, "utf8")) : {};
    const pCarnet = pros().find(x => x.fiche === idCarnet) || {};
    check("08/12/2026 : paiement reçu (paye) -> état « pro_paye » pour le carnet avec la date de fin et le lien (e-mail n° 3 « formule Pro active »)",
      r.status === 0 && pv.etat === "pro_paye" && pv.fin === pCarnet.fin_paiement && /^\d{4}-\d{2}-\d{2}$/.test(pv.fin || "") && pv.lien === C.url.replace(/\/$/, "") + "/fiche/" + idCarnet + "/");
    rmSync(prev, { force: true });
    r = lancer("--action", "verifiee", "--fiche", idCarnet, "--description", "Présentation essai");
    const r2 = lancer("--action", "verifiee", "--fiche", idCarnet, "--description", "Autre texte");
    check("08/12/2026 : --description gardée dans pros.json, jamais écrasée ensuite", r.status === 0 && r2.status === 0 && (pros().find(x => x.fiche === idCarnet) || {}).description === "Présentation essai");
    // la publication réelle par activer_pro reprend adresse, WhatsApp, site, horaires
    r = lancer("--action", "verifiee", "--nom", "Atelier Complet", "--metier", m0, "--gouvernorat", "sfax", "--ville", "Sfax", "--telephone", "55666777",
      "--adresse", "Route de Gabès km 2", "--whatsapp", "55 666 778", "--horaires", "8h-18h", "--site", "javascript:alert(1)");
    const nf = JSON.parse(readFileSync(join(tmp, "donnees/inscrits.json"), "utf8")).fiches.find(f => f.nom === "Atelier Complet") || {};
    const pf = pros().find(p => p.fiche === nf.id) || {};
    check("§ 79 : la fiche publiée garde adresse, horaires, WhatsApp ; un site web dangereux (javascript:) est refusé", r.status === 0 && nf.adresse === "Route de Gabès km 2"
      && nf.horaires === "8h-18h" && nf.site === null && pf.whatsapp === "55666778");
    const ymlC = readFileSync(join(root, ".github/workflows/fiches-confirmees.yml"), "utf8");
    check("§ 79 : robot fiches-confirmees chaque heure ; pages, tests, publication et e-mail n° 2 seulement s'il y a des fiches publiées",
      /cron: "\d+ \* \* \* \*"/.test(ymlC) && (ymlC.match(/if: steps\.carnet\.outputs\.publiees == 'oui'/g) || []).length >= 5
      && ymlC.indexOf("prevenir_fiche.py") > ymlC.indexOf("name: Publier") && /group: maj-site/.test(ymlC));
    const pc = readFileSync(join(root, "tools/publier_confirmees.py"), "utf8");
    check("§ 79 : journal public sans données personnelles (publier_confirmees.py n'affiche ni nom, ni téléphone, ni e-mail)",
      !/print\([^)]*(etablissement|telephone|email|\["fiche"\]\[)/.test(pc) && !/print\(r\.(stdout|stderr)/.test(pc));
  } catch (e) { check("activer-pro --position : " + e.message, false); }
  finally { rmSync(tmp, { recursive: true, force: true }); } }

// § 93 (17/12/2026) : titre court de l'accueil en 2 lignes voulues (≤ 8 mots), phrase dessous ≤ 14 mots, <title> inchangé (titre_accueil)
if (C.titre_court) {
  check("§ 93 : titre de l'accueil coupé sans mot seul sur une ligne au téléphone (.hero h1 en text-wrap:balance)",
    /\.hero h1\{[^}]*text-wrap:balance/.test(lire("assets/style.css")));
  const mots = t => t.split(/\s+/).filter(m => /[\p{L}\p{N}]/u.test(m)).length;
  const esc0 = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  for (const [l, page] of [["fr", "index.html"], ["ar", "ar/index.html"]]) {
    if (!existsSync(join(root, page))) continue;
    const h = lire(page), h1 = (/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(h) || [])[1] || "", lignes = C.titre_court[l], phrase = (C.intro_courte || C.intro)[l];
    check(`§ 93 : titre court ${l} en 2 lignes (<br>), traits d'union insécables, ≤ 8 mots, 2e ligne de 2 mots ou plus, phrase ≤ 14 mots, <title> tiré de titre_accueil (peut être raccourci)`,
      lignes.length === 2 && h1.includes(lignes.map(x => esc0(x).replace(/(\p{L})-(\p{L})/gu, "$1\u2011$2")).join("<br>")) && !/\p{L}-\p{L}/u.test(h1) && mots(lignes.join(" ")) <= 8 && mots(lignes[1]) >= 2
      && mots(phrase) <= 14 && h.includes(esc0(phrase)) && h.includes(`<title>${esc0(C.titre_accueil[l]).slice(0, 25)}`));
  }
}

console.log(ko ? `\n${ko} PROBLÈME(S) sur ${ok + ko} vérifications` : `\nTOUT PASSE (${ok} vérifications)`);
process.exit(ko ? 1 : 0);
