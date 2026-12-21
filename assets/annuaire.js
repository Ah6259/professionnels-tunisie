/* Moteur d'annuaire — recherche et filtres, formulaires (envoi au clic), statistiques anonymes des clics.
   Statistiques : GoatCounter compte « clic-<type>@<annuaire>/<fiche> » (appel, WhatsApp, itinéraire) : chiffre « contacts du mois »
   montré sur la fiche (AN.1) ; et « clic/inscription-<endroit>@<annuaire> » (AN.4). Jamais de donnée personnelle. */
const sansAccent = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[إأآا]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
// recherche « au son » (règle commune § 11.11, 18/10/2026, Ahmed : « Jerba et Djerba doivent donner le même résultat ») : même calcul
// pour ce qu'on tape et pour les fiches : Dj = J, Ou = W = U, Q = K, Sh = Ch, Y = I, Ph = F, lettres doublées, article collé
// (Essouk = Souk), el / al / l', « e » ou « a » entre deux consonnes (Houmet = Houmt, Ghazela = Ghazala)
const son = s => (" " + sansAccent(s).replace(/[^a-z0-9\u0600-\u06ff]+/g, " ") + " ")
  .replace(/ e([bcdfgjklmnpqrstvxz])\1/g, " $1").replace(/dj/g, "j").replace(/sh/g, "ch").replace(/ph/g, "f").replace(/q/g, "k")
  .replace(/ou/g, "u").replace(/w/g, "u").replace(/y/g, "i").replace(/([a-z])\1+/g, "$1").replace(/ (el|al|l|le|la|les) /g, " ").replace(/ (el|al|l|le|la|les) /g, " ")
  .replace(/([bcdfghjklmnpqrstvxz])[ea](?=[bcdfghjklmnpqrstvxz])/g, "$1").replace(/ +/g, " ");
const compter = (path, title) => { try { if (window.goatcounter && window.goatcounter.count) window.goatcounter.count({ path, title, event: true }); } catch (e) {} };

/* --- recherche et filtres --- */
// 08/12/2026 (Ahmed) : UNE barre de filtres en haut ([Rechercher] [Gouvernorat] [Catégorie ou Métier]) au lieu des rangées de boutons ;
// fiches affichées par 10, 20 ou 50 au choix du visiteur (« Afficher », gardé sur l'appareil) + numéros de page sous la liste.
// Une fiche qui ne correspond pas au filtre a l'attribut hidden ; une fiche hors de la page affichée a la classe « hors-page ».
document.addEventListener("DOMContentLoaded", () => {
  const liste = document.getElementById("liste");
  if (!liste) return;
  // chaque fiche de la liste = { g, m, cherche, el } ; el = la carte dans la page (null tant que son paquet n'est pas chargé)
  const entree = c => ({ g: c.dataset.g, m: c.dataset.m, sp: c.dataset.s || "", cherche: c.dataset.cherche, el: c });
  let cartes = [...liste.querySelectorAll(".fiche-carte")].map(entree), autres = [], paquet = 50;
  // 19/11/2026 (accueil léger, CV.3) : la page ne contient que les premières fiches ; le reste est chargé au 1er geste (recherche,
  // gouvernorat, catégorie, page suivante, « Afficher 50 ») puis le filtre est rejoué. Sans réseau : les fiches affichées restent.
  // 10/12/2026 (ANN.LISTE-LEGERE) : le « reste » est un PETIT INDEX (gouvernorat, métier, texte cherché) ; les cartes arrivent par
  // paquets de 50 (c<k>.json à côté de l'index), seulement ceux de la page affichée.
  const reste = liste.dataset.reste, total = +liste.dataset.total || 0;
  let charge = !reste, enCours = null;
  const charger = () => {
    if (charge) return Promise.resolve();
    if (!enCours) enCours = fetch(reste).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
      paquet = d.paquet || 50;
      autres = d.f.map((x, k) => ({ g: x[0], m: x[1], sp: x[3] || "", cherche: x[2] + " " + (d.g[x[0]] || "") + " " + (d.m[x[1]] || ""), el: null, k }));
      cartes = cartes.concat(autres); charge = true;
      filtrer();
    }).catch(() => { enCours = null; });
    return enCours;
  };
  const paquets = {};
  const chargerPaquet = k => {
    if (!paquets[k]) paquets[k] = fetch(reste.replace(/index\.json/, "c" + k + ".json")).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(htmls => {
      const modele = document.createElement("template");
      for (let j = 0; j < paquet; j++) {
        const e = autres[k * paquet + j];
        if (!e || e.el) continue;
        if (typeof htmls[j] !== "string") { e.manque = true; continue; }       // index et paquet pas de la même version : pas de boucle
        modele.innerHTML = htmls[j].trim(); e.el = modele.content.firstElementChild; e.el.hidden = true; liste.appendChild(e.el);
      }
      filtrer();
    }).catch(() => { delete paquets[k]; });
    return paquets[k];
  };
  const accueilVide = liste.dataset.accueil === "1", depart0 = document.getElementById("depart"), vedettes0 = document.getElementById("vedettes");
  let toutVoir = false;
  const voirTout = document.getElementById("voir-tout");
  if (voirTout) voirTout.addEventListener("click", () => { toutVoir = true; page = 1; filtrer(); });   // la liste prend la place du bouton : pas de saut de page
  const champ = document.getElementById("recherche"), choixG = document.getElementById("choix-g"), compte = document.getElementById("compte");
  const choixCat = document.getElementById("choix-cat"), choixM = document.getElementById("choix-m");
  const choixPar = document.getElementById("par-page"), nav = document.getElementById("pages");
  // catégorie de chaque métier : lue dans la liste « Catégorie » (data-metiers)
  const catDe = {};
  if (choixCat) [...choixCat.options].forEach(o => (o.dataset.metiers || "").split(" ").filter(Boolean).forEach(m => { catDe[m] = o.value; }));
  let attente = 0, page = 1;
  let parPage = 20;
  try { const v = +localStorage.getItem("annuaire-par-page"); if ([10, 20, 50].includes(v)) parPage = v; } catch (e) { /* stockage fermé */ }
  if (choixPar) choixPar.value = String(parPage);
  const cherches = new Set();
  const depart = new URLSearchParams(location.search);
  if (choixG && depart.get("g")) choixG.value = depart.get("g");
  // 23/10/2026 : lien venu d'un autre de nos sites (Immobilier, onglet « Agences ») : ?q=<texte> remplit la recherche ; ?g=<gouvernorat>
  // filtre aussi une page qui n'a pas de menu des gouvernorats
  const gLien = !choixG && /^[a-z-]{2,20}$/.test(depart.get("g") || "") ? depart.get("g") : "";
  if (champ && depart.get("q")) champ.value = String(depart.get("q")).slice(0, 60);
  if (choixM && depart.get("m")) choixM.value = depart.get("m");
  // 10/12/2026 (ANN.FILTRE, Ahmed) : CATÉGORIE -> MÉTIER (sous-catégorie), comme les annuaires de référence. La liste « Métier » est
  // reconstruite (les options cachées ne marchent pas sur iPhone) : catégorie choisie = seulement ses métiers ; sans catégorie = tous les
  // métiers groupés par catégorie. Un métier choisi seul choisit aussi sa catégorie. Lien ?cat=<catégorie> accepté.
  const tousM = choixM ? [...choixM.querySelectorAll("option")].filter(o => o.value).map(o => ({ v: o.value, fr: o.dataset.fr || o.textContent, ar: o.dataset.ar || "", cat: o.dataset.cat || "", n: +o.dataset.n || 0, nfr: o.dataset.nfr || "", nar: o.dataset.nar || "" })) : [];
  const groupesM = choixM ? [...choixM.querySelectorAll("optgroup")].map(g => ({ cat: g.dataset.cat || "", fr: g.dataset.fr || g.label, ar: g.dataset.ar || "" })) : [];
  tousM.forEach(x => { if (x.cat) catDe[x.v] = x.cat; });
  const nouvelleOption = x => { const o = document.createElement("option"); o.value = x.v; o.dataset.fr = x.fr; o.dataset.ar = x.ar; o.dataset.cat = x.cat; o.dataset.n = x.n; o.dataset.nfr = x.nfr; o.dataset.nar = x.nar; o.textContent = T(x.fr, x.ar); return o; };
  function remplirMetiers() {
    if (!choixM || !choixCat || !groupesM.length) return;
    const cat = choixCat.value, garde = choixM.value, premiere = choixM.options[0];
    choixM.textContent = ""; choixM.appendChild(premiere);
    if (cat) tousM.filter(x => x.cat === cat).forEach(x => choixM.appendChild(nouvelleOption(x)));
    else groupesM.forEach(g => {
      const og = document.createElement("optgroup"); og.dataset.cat = g.cat; og.dataset.fr = g.fr; og.dataset.ar = g.ar; og.label = T(g.fr, g.ar);
      tousM.filter(x => x.cat === g.cat).forEach(x => og.appendChild(nouvelleOption(x))); choixM.appendChild(og);
    });
    choixM.value = tousM.some(x => x.v === garde && (!cat || x.cat === cat)) ? garde : "";
  }
  // 3e niveau (10/12/2026) : spécialité (liste cachée #choix-s, data-m = son métier) ; lien ?s=<métier.spécialité> accepté
  const choixS = document.getElementById("choix-s");
  const tousS = choixS ? [...choixS.options].filter(o => o.value).map(o => ({ v: o.value, m: o.dataset.m, n: +o.dataset.n || 0, fr: o.dataset.nfr, ar: o.dataset.nar, gfr: o.dataset.gfr || "", gar: o.dataset.gar || "" })) : [];
  const metierDeS = Object.fromEntries(tousS.map(x => [x.v, x.m]));
  if (choixS && metierDeS[depart.get("s")]) { choixS.value = depart.get("s"); if (choixM) choixM.value = metierDeS[choixS.value]; }
  if (choixCat && depart.get("cat") && [...choixCat.options].some(o => o.value === depart.get("cat"))) choixCat.value = depart.get("cat");
  if (choixCat && choixM && choixM.value && catDe[choixM.value]) choixCat.value = catDe[choixM.value];
  remplirMetiers();
  document.addEventListener("langue", () => { if (choixM) choixM.querySelectorAll("optgroup").forEach(g => { g.label = T(g.dataset.fr, g.dataset.ar); }); });
  const B = (fr, ar, extra = "") => `<button type="button"${extra}>${T(fr, ar)}</button>`;
  function dessinerPages(nbPages) {
    if (!nav) return;
    nav.hidden = nbPages < 2;
    if (nbPages < 2) { nav.innerHTML = ""; return; }
    const nums = [...new Set([1, page - 1, page, page + 1, nbPages])].filter(n => n >= 1 && n <= nbPages).sort((a, b) => a - b);
    let h = page > 1 ? B("‹ Précédent", "‹ السابق", ` data-page="${page - 1}" class="pg-prec"`) : "", avant = 0;
    for (const n of nums) {
      if (avant && n > avant + 1) h += '<span class="pg-trou" aria-hidden="true">…</span>';
      h += `<button type="button" data-page="${n}"${n === page ? ' aria-current="page" class="on"' : ""}>${n}</button>`;
      avant = n;
    }
    if (page < nbPages) h += B("Suivant ›", "التالي ›", ` data-page="${page + 1}" class="pg-suiv"`);
    nav.innerHTML = h;
    nav.setAttribute("aria-label", T("Pages", "الصفحات"));
  }
  // annuaires spécialisés liés (ANN.LIEN-SPECIALISES, 11/12/2026) : métiers qui ne sont pas copiés ici, mais proposés en lien
  const blocFiltres = document.getElementById("filtres");
  let liesD = []; try { liesD = blocFiltres && blocFiltres.dataset.lies ? JSON.parse(blocFiltres.dataset.lies) : []; } catch (e) { liesD = []; }
  const lieCorrespond = (l, q) => { const ws = son(q).trim().split(" ").filter(w => w.length >= 3); const t = son(l.fr + " " + l.ar + " " + l.mots); return ws.length > 0 && ws.some(w => t.includes(w)); };
  function filtrer() {
    const mots = son(champ ? champ.value : "").trim().split(" ").filter(Boolean);
    if (mots.length && mots[mots.length - 1].length > 1) mots[mots.length - 1] = mots[mots.length - 1].replace(/[ea]+$/, "");   // mot en cours de frappe
    const g = choixG ? choixG.value : gLien, cat = choixCat ? choixCat.value : "", metier = choixM ? choixM.value : "", spec = choixS ? choixS.value : "";
    const trouves = [];
    for (const c of cartes) {
      const ok = (!g || c.g === g) && (!metier || c.m === metier) && (!cat || catDe[c.m] === cat) && (!spec || (" " + c.sp + " ").includes(" " + spec + " "))
        && (!mots.length || mots.every(m => (c.s || (c.s = son(c.cherche))).includes(m)));
      if (c.el) c.el.hidden = !ok;
      if (ok) trouves.push(c);
    }
    let n = trouves.length;
    const filtre = !!(g || metier || cat || spec || mots.length);
    // A.18 (12/12/2026, Ahmed : « la page d'accueil ne doit pas être chargée ») : accueil sans filtre = aucune fiche montrée ni chargée,
    // seulement l'invitation à chercher, le vrai total et les fiches Pro ; « Voir toutes les fiches » (toutVoir) montre la liste.
    const repos = accueilVide && !filtre && !toutVoir;
    liste.hidden = repos;
    if (depart0) depart0.hidden = !repos;
    if (vedettes0) vedettes0.hidden = !repos;
    if (repos) {
      n = total || cartes.length; liste.dataset.n = String(n); dessinerPages(1);
      if (choixPar) { const l = choixPar.closest(".par-page"); if (l) l.hidden = true; }
      const vide0 = document.getElementById("aucun"); if (vide0) vide0.hidden = true;
      if (choixG) document.querySelectorAll(".carte-tn .tn-b[data-gouv]").forEach(b => b.classList.remove("actif"));
      document.querySelectorAll("a.metier[data-m]").forEach(x => { x.hidden = false; });
      document.querySelectorAll("details.groupe-cat[data-cat]").forEach(x => { x.hidden = false; });
      const bl = document.getElementById("lies"); if (bl) { bl.querySelectorAll("a.lie").forEach(a => { a.hidden = false; a.classList.remove("lie-trouve"); }); bl.hidden = !bl.querySelector("a.lie"); }
      if (compte) compte.textContent = T(`${n} fiche${n > 1 ? "s" : ""}`, `${n} بطاقة`);
      dernierN = n; majChoix(); return;
    }
    if (!charge && filtre) charger();                            // le résultat complet arrive dès que la liste est là
    if (!charge && !filtre) n = total;                           // accueil sans filtre : le vrai nombre de fiches
    // pages : seulement les fiches de la page choisie ; page au-delà de ce qui est chargé = chargement du reste
    const nbPages = Math.max(1, Math.ceil(n / parPage));
    if (page > nbPages) page = nbPages;
    const debut = (page - 1) * parPage;
    if (!charge && debut + parPage > trouves.length) charger();
    trouves.forEach((c, i) => { if (c.el) c.el.classList.toggle("hors-page", i < debut || i >= debut + parPage); });
    // cartes de la page affichée : paquets manquants chargés, puis remises dans l'ordre de la liste
    const montrees = trouves.slice(debut, debut + parPage);
    new Set(montrees.filter(c => !c.el && !c.manque).map(c => Math.floor(c.k / paquet))).forEach(chargerPaquet);
    montrees.forEach(c => { if (c.el) liste.appendChild(c.el); });
    liste.dataset.n = String(n);
    dessinerPages(nbPages);
    // « Afficher 10 / 20 / 50 » caché quand il y a 10 fiches ou moins : le choix ne changerait rien (09/12/2026)
    if (choixPar) { const l = choixPar.closest(".par-page"); if (l) l.hidden = n <= 10; }
    const vide = document.getElementById("aucun"); if (vide) vide.hidden = n > 0 || !charge;
    // la carte suit le filtre (règle commune § 11.11, 18/10/2026) : le gouvernorat choisi est entouré sur la carte de l'accueil
    if (choixG) document.querySelectorAll(".carte-tn .tn-b[data-gouv]").forEach(b => b.classList.toggle("actif", b.dataset.gouv === g));
    // grandes cartes de métier (accueil) : seulement celles de la catégorie choisie
    document.querySelectorAll("a.metier[data-m]").forEach(x => { x.hidden = !!cat && catDe[x.dataset.m] !== cat; });
    // encadré « Sur nos annuaires spécialisés » : un mot cherché (« avocat », « comptable ») le montre, mis en avant ; une autre catégorie le cache
    const boiteLies = document.getElementById("lies");
    if (boiteLies) {
      const qL = champ ? champ.value.trim() : ""; let nL = 0;
      boiteLies.querySelectorAll("a.lie").forEach(a => { const l = liesD.find(x => x.u === a.getAttribute("href")), parMot = !!qL && !!l && lieCorrespond(l, qL);
        const ok = qL ? parMot : (!cat || !a.dataset.cat || a.dataset.cat === cat); a.hidden = !ok; a.classList.toggle("lie-trouve", parMot); if (ok) nL++; });
      boiteLies.hidden = !nL;
    }
    // arbre « Tous les métiers » (10/12/2026) : seulement la catégorie choisie, ouverte
    document.querySelectorAll("details.groupe-cat[data-cat]").forEach(x => { x.hidden = !!cat && x.dataset.cat !== cat; if (cat && x.dataset.cat === cat) x.open = true; });
    // recherche sans résultat : comptée UNE fois par mot, 1,5 s après la dernière frappe (13/10/2026). Le robot privé de relevé
    // en fait la liste « ce que les visiteurs cherchent et ne trouvent pas » ; seul le mot est compté, rien de personnel.
    clearTimeout(attente);
    if (charge && !n && mots.length) attente = setTimeout(() => {
      const mot = mots.join("-").slice(0, 60);
      if (mot.length >= 3 && !cherches.has(mot)) { cherches.add(mot); compter(`recherche-vide@${(window.CONF || {}).id || "annuaire"}/${mot}`, "Recherche sans résultat : " + mot); }
    }, 1500);
    if (compte) compte.textContent = T(`${n} résultat${n > 1 ? "s" : ""}`, `${n} نتيجة`);
    dernierN = n; majChoix();
  }
  const nouveau = () => { page = 1; filtrer(); };
  /* --- CHOIX EN PUCES (10/12/2026, Ahmed : « les filtres doivent être bien présentés » ; capture : la grande liste grise du
     téléphone) : catégorie (icône Tabler) -> métier -> spécialité, chaque niveau en puces avec son nombre entre parenthèses ;
     recherche dans le classement (un mot connu sans fiche = « pas encore de fiche », jamais une liste vide). Les listes natives
     restent cachées dans la page et gardent la valeur (filtre, liens ?cat= ?m= ?s=, visiteur simulé). Clavier : Tab, Entrée, Échap. */
  let dernierN = 0;
  function choisir(niv, v, sansFermer) {
    if (niv === "cat" && choixCat) { choixCat.value = v; remplirMetiers(); if (!v && choixM) choixM.value = ""; }
    if (niv === "m" && choixM) { if (choixCat && v && catDe[v]) choixCat.value = catDe[v]; remplirMetiers(); choixM.value = v; }
    if (niv === "s" && choixS) { const m = metierDeS[v]; if (choixM && m) { if (choixCat && catDe[m]) choixCat.value = catDe[m]; remplirMetiers(); choixM.value = m; } choixS.value = v; }
    if (choixS && choixS.value && choixM && choixM.value !== metierDeS[choixS.value]) choixS.value = "";
    nouveau();
    // feuille de l'arbre choisie (spécialité, ou métier sans spécialité) : le panneau se ferme, les fiches sont dessous
    const feuille = niv === "s" ? !!v : niv === "m" && !!v && !tousS.some(x => x.m === v);
    if (feuille && !sansFermer) fermerChoix(true);
  }
  const bouton = document.getElementById("cc-bouton"), panneau = document.getElementById("cc-panneau"), texteBouton = document.getElementById("cc-texte");
  const ICONES = {
    scale: '<path d="M7 20l10 0"/><path d="M6 6l6 -1l6 1"/><path d="M12 3l0 17"/><path d="M9 12l-3 -6l-3 6a3 3 0 0 0 6 0"/><path d="M21 12l-3 -6l-3 6a3 3 0 0 0 6 0"/>',
    basket: '<path d="M10 14a2 2 0 1 0 4 0a2 2 0 0 0 -4 0"/><path d="M5.001 8h13.999a2 2 0 0 1 1.977 2.304l-1.255 7.152a3 3 0 0 1 -2.966 2.544h-9.512a3 3 0 0 1 -2.965 -2.544l-1.255 -7.152a2 2 0 0 1 1.977 -2.304z"/><path d="M17 10l-2 -6"/><path d="M7 10l2 -6"/>',
    "tools-kitchen-2": '<path d="M19 3v12h-5c-.023 -3.681 .184 -7.406 5 -12zm0 12v6h-1v-3m-10 -14v17m-3 -17v3a3 3 0 1 0 6 0v-3"/>',
    "shopping-bag": '<path d="M6.331 8h11.339a2 2 0 0 1 1.977 2.304l-1.255 8.152a3 3 0 0 1 -2.966 2.544h-6.852a3 3 0 0 1 -2.965 -2.544l-1.255 -8.152a2 2 0 0 1 1.977 -2.304z"/><path d="M9 11v-5a3 3 0 0 1 6 0v5"/>',
    hammer: '<path d="M11.414 10l-7.383 7.418a2.091 2.091 0 0 0 0 2.967a2.11 2.11 0 0 0 2.976 0l7.407 -7.385"/><path d="M18.121 15.293l2.586 -2.586a1 1 0 0 0 0 -1.414l-7.586 -7.586a1 1 0 0 0 -1.414 0l-2.586 2.586a1 1 0 0 0 0 1.414l7.586 7.586a1 1 0 0 0 1.414 0z"/>',
    car: '<path d="M7 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M17 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M5 17h-2v-6l2 -5h9l4 5h1a2 2 0 0 1 2 2v4h-2m-4 0h-6m-6 -6h15m-6 0v-5"/>',
    "device-mobile": '<path d="M6 5a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-14z"/><path d="M11 4h2"/><path d="M12 17v.01"/>',
    stethoscope: '<path d="M6 4h-1a2 2 0 0 0 -2 2v3.5h0a5.5 5.5 0 0 0 11 0v-3.5a2 2 0 0 0 -2 -2h-1"/><path d="M8 15a6 6 0 1 0 12 0v-3"/><path d="M11 3v2"/><path d="M6 3v2"/><path d="M20 10m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/>',
    scissors: '<path d="M6 7m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"/><path d="M6 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"/><path d="M8.6 8.6l10.4 10.4"/><path d="M8.6 15.4l10.4 -10.4"/>',
    confetti: '<path d="M4 5h2"/><path d="M5 4v2"/><path d="M11.5 4l-.5 2"/><path d="M18 5h2"/><path d="M19 4v2"/><path d="M15 9l-1 1"/><path d="M18 13l2 -.5"/><path d="M18 19h2"/><path d="M19 18v2"/><path d="M14 16.518l-6.518 -6.518l-4.39 9.58a1 1 0 0 0 1.329 1.329l9.579 -4.39z"/>',
    school: '<path d="M22 9l-10 -4l-10 4l10 4l10 -4v6"/><path d="M6 10.6v5.4a6 3 0 0 0 12 0v-5.4"/>',
    briefcase: '<path d="M3 7m0 2a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2z"/><path d="M8 7v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2"/><path d="M12 12l0 .01"/><path d="M3 13a20 20 0 0 0 18 0"/>',
    category: '<path d="M4 4h6v6h-6z"/><path d="M14 4h6v6h-6z"/><path d="M4 14h6v6h-6z"/><path d="M17 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0"/>',
  };
  const ico = n => `<svg class="cc-ico" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n] || ICONES.category}</svg>`;
  const ech = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const nbLisible = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  const cats = choixCat ? [...choixCat.options].filter(o => o.value).map(o => ({ v: o.value, fr: o.dataset.nfr, ar: o.dataset.nar, n: +o.dataset.n || 0, ico: o.dataset.ico })) : [];
  // tous les métiers (lus AVANT que remplirMetiers ne refasse la liste cachée)
  const mets = tousM.map(x => ({ v: x.v, fr: x.nfr || x.fr, ar: x.nar || x.ar, n: x.n, cat: x.cat }));
  // nombres : ceux de la page (fabriqués) ; quand toute la liste est là, recomptés avec le gouvernorat et la recherche choisis
  function comptes() {
    if (!charge) return null;
    const g = choixG ? choixG.value : gLien;
    const mots = son(champ ? champ.value : "").trim().split(" ").filter(Boolean);
    const r = { cat: {}, m: {}, s: {}, tout: 0 };
    for (const c of cartes) {
      if ((g && c.g !== g) || (mots.length && !mots.every(m => (c.s || (c.s = son(c.cherche))).includes(m)))) continue;
      r.tout++; r.m[c.m] = (r.m[c.m] || 0) + 1; if (catDe[c.m]) r.cat[catDe[c.m]] = (r.cat[catDe[c.m]] || 0) + 1;
      if (c.sp) c.sp.split(" ").forEach(k => { r.s[k] = (r.s[k] || 0) + 1; });
    }
    return r;
  }
  const puce = (niv, v, texte, n, choisie, icone = "") => `<button type="button" class="cc-puce${choisie ? " on" : ""}" data-niv="${niv}" data-v="${ech(v)}" aria-pressed="${choisie}">`
    + `${choisie ? '<svg class="cc-ok" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>' : icone}<span>${ech(texte)}</span> <span class="cc-n">(<bdi>${nbLisible(n)}</bdi>)</span></button>`;
  const puceLie = l => `<a class="cc-puce cc-lie" href="${ech(l.u)}" data-lie="${ech(l.h)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6"/><path d="M11 13l9 -9"/><path d="M15 4h5v5"/></svg>`
    + `<span>${ech(T(l.fr, l.ar))}</span>${l.n ? ` <span class="cc-n">(<bdi>${nbLisible(l.n)}</bdi>)</span>` : ""} <small class="cc-hote">${ech(l.h)}</small></a>`;
  const niveau = (id, titre, contenu) => `<div class="cc-niveau" role="group" aria-labelledby="${id}"><p class="cc-t" id="${id}">${titre}</p><div class="cc-puces">${contenu}</div></div>`;
  let classement = null, classementEnCours = null;
  const filtresBloc = document.getElementById("filtres");
  function chargerClassement() {
    if (classement || classementEnCours || !filtresBloc || !filtresBloc.dataset.classement) return;
    classementEnCours = fetch(filtresBloc.dataset.classement).then(r => r.ok ? r.json() : null).then(d => { classement = d; dessinerPuces(); }).catch(() => { classementEnCours = null; });
  }
  function dessinerPuces() {
    if (!panneau || panneau.hidden) return;
    const corps = panneau.querySelector(".cc-corps"); if (!corps) return;
    const k = comptes(), nC = x => k ? (k.cat[x.v] || 0) : x.n, nM = x => k ? (k.m[x.v] || 0) : x.n, nS = x => k ? (k.s[x.v] || 0) : x.n;
    const cat = choixCat ? choixCat.value : "", metier = choixM ? choixM.value : "", spec = choixS ? choixS.value : "";
    const q = son(panneau.querySelector(".cc-q").value).trim();
    let h = "";
    if (q) {
      // recherche dans le classement : métiers et spécialités dont le nom (ou un mot connu) correspond
      const vu = x => son(T(x.fr, x.ar) + " " + x.fr + " " + x.ar).includes(q);
      const rm = mets.filter(x => vu(x) && nM(x) > 0), rs = tousS.filter(x => vu(x) && nS(x) > 0);
      const motCherche = panneau.querySelector(".cc-q").value.trim();
      // un mot tapé est reconnu par l'expression d'une spécialité seulement sur 4 lettres au moins (« car » de « cardiologue » ≠ assurance auto)
      const reconnu = re => { const m = motCherche.match(re); return !!m && m[0].length >= 4; };
      if (classement) {
        const deja = new Set([...rm.map(x => x.v), ...rs.map(x => x.v)]);
        classement.m.forEach(([id, fr, ar, mo]) => { const x = mets.find(y => y.v === id); if (!deja.has(id) && x && nM(x) > 0 && son(mo).includes(q)) { rm.push(x); deja.add(id); } });
        classement.s.forEach(([cle, fr, ar, mo]) => { const x = tousS.find(y => y.v === cle); let re = null; try { re = new RegExp(mo, "i"); } catch (e) { /* expression illisible */ }
          if (!deja.has(cle) && x && nS(x) > 0 && re && reconnu(re)) { rs.push(x); deja.add(cle); } });
      } else chargerClassement();
      const nomM = id => { const x = mets.find(y => y.v === id) || (classement && classement.m.find(y => y[0] === id) && { fr: classement.m.find(y => y[0] === id)[1], ar: classement.m.find(y => y[0] === id)[2] }); return x ? T(x.fr, x.ar) : ""; };
      const ls = liesD.filter(l => lieCorrespond(l, panneau.querySelector(".cc-q").value));
      h += ls.length ? niveau("cc-tr0", T("Sur nos annuaires spécialisés", "في أدلّتنا المختصة"), ls.map(puceLie).join("")) : "";
      h += rm.length ? niveau("cc-tr1", T("Métiers trouvés", "المهن الموجودة"), rm.map(x => puce("m", x.v, T(x.fr, x.ar), nM(x), x.v === metier)).join("")) : "";
      h += rs.length ? niveau("cc-tr2", T("Spécialités trouvées", "الاختصاصات الموجودة"), rs.map(x => puce("s", x.v, T(x.fr, x.ar) + (mets.length ? " · " + nomM(x.m) : ""), nS(x), x.v === spec)).join("")) : "";
      if (!rm.length && !rs.length && !ls.length) {
        // un mot connu du classement mais sans fiche ici : on le dit, sans ouvrir une liste vide
        const connus = classement ? [...classement.m.filter(([id, fr, ar, mo]) => son(fr + " " + ar + " " + mo).includes(q)).map(([id, fr, ar]) => T(fr, ar)),
          ...classement.s.filter(([cle, fr, ar, mo]) => { try { return son(fr + " " + ar).includes(q) || reconnu(new RegExp(mo, "i")); } catch (e) { return false; } })
            .map(([cle, fr, ar]) => T(fr, ar) + " · " + nomM(cle.split(".")[0]))].slice(0, 6) : [];
        h += `<p class="cc-rien">${connus.length ? ech(T("Pas encore de fiche ici pour : ", "لا توجد بطاقة هنا بعد لـ: ") + connus.join(" ; ")) + ". " + ech(T("Elles apparaîtront dès qu'un professionnel sera ajouté.", "ستظهر بمجرد إضافة مهني."))
          : ech(classement || !filtresBloc || !filtresBloc.dataset.classement ? T("Aucun métier ne correspond.", "لا توجد مهنة مطابقة.") : T("Recherche…", "جارٍ البحث…"))}</p>`;
      }
    } else {
      if (cats.length) h += niveau("cc-t1", T("Catégorie", "الصنف"), puce("cat", "", T("Toutes", "الكل"), k ? k.tout : cats.reduce((a, x) => a + x.n, 0), !cat)
        // catégorie choisie : seulement elle (+ « Toutes » pour revenir) -> ses métiers et spécialités restent en haut de l'écran
        + cats.filter(x => cat ? x.v === cat : nC(x) > 0).map(x => puce("cat", x.v, T(x.fr, x.ar), nC(x), x.v === cat, ico(x.ico))).join(""));
      // métiers : ceux de la catégorie choisie (annuaire à catégories), sinon tous
      if (mets.length && (!cats.length || cat)) {
        // métier choisi qui a des spécialités : seulement lui (+ « Tous ») -> ses spécialités juste dessous
        const avecS = metier && tousS.some(x => x.m === metier);
        const ms = mets.filter(x => avecS ? x.v === metier : (!cat || x.cat === cat) && (nM(x) > 0 || x.v === metier));
        const c = cats.find(x => x.v === cat);
        h += niveau("cc-t2", (cats.length ? T("Métier ou commerce", "المهنة أو المحل") : T("Métier", "المهنة")) + (c ? " — " + ech(T(c.fr, c.ar)) : ""), puce("m", "", T("Tous", "الكل"), c ? nC(c) : (k ? k.tout : mets.reduce((a, x) => a + x.n, 0)), !metier)
          + ms.map(x => puce("m", x.v, T(x.fr, x.ar), nM(x), x.v === metier)).join(""));
      }
      // métiers de la catégorie tenus par un annuaire spécialisé : leurs liens, juste sous les métiers (ANN.LIEN-SPECIALISES)
      const lc = liesD.filter(l => cat ? l.cat === cat : !cats.length);
      if (lc.length && !metier) h += niveau("cc-t2l", T("Sur nos annuaires spécialisés", "في أدلّتنا المختصة"), lc.map(puceLie).join(""));
      // spécialités : celles du métier choisi (ou du seul métier de la page), rangées par groupe s'il y en a (ex. Médecine, Chirurgie)
      const mS = metier || (!choixM && tousS.length ? tousS[0].m : "");
      const ss = tousS.filter(x => x.m === mS && (nS(x) > 0 || x.v === spec));
      if (ss.length) {
        const mx = mets.find(x => x.v === mS), groupes = [...new Set(ss.map(x => x.gfr))];
        const tot = mx ? nM(mx) : (k ? k.tout : dernierN);
        h += niveau("cc-t3", T("Spécialité", "الاختصاص") + (mx ? " — " + ech(T(mx.fr, mx.ar)) : ""), puce("s", "", T("Toutes", "الكل"), tot, !spec)
          + groupes.map(gr => { const xs = ss.filter(x => x.gfr === gr); return (gr ? `<span class="cc-groupe">${ech(T(xs[0].gfr, xs[0].gar))}</span>` : "") + xs.map(x => puce("s", x.v, T(x.fr, x.ar), nS(x), x.v === spec)).join(""); }).join(""));
      }
    }
    corps.innerHTML = h;
    const voir = panneau.querySelector(".cc-voir");
    voir.textContent = T(`Voir les ${nbLisible(dernierN)} résultat${dernierN > 1 ? "s" : ""}`, `عرض ${nbLisible(dernierN)} نتيجة`);
    panneau.querySelector(".cc-effacer").hidden = !(cat || metier || spec);
  }
  function majChoix() {
    if (!texteBouton) return;
    const c = cats.find(x => choixCat && x.v === choixCat.value), m = mets.find(x => choixM && x.v === choixM.value), s = tousS.find(x => choixS && x.v === choixS.value);
    const chemin = [c, m, s].filter(Boolean).map(x => T(x.fr, x.ar));
    texteBouton.textContent = chemin.length ? chemin.slice(-2).join(" › ") : (cats.length || !mets.length ? T("Toutes", "الكل") : T("Tous", "الكل"));
    bouton.classList.toggle("cc-actif", !!chemin.length);
    dessinerPuces();
  }
  function ouvrirChoix() {
    if (!panneau.firstChild) {
      panneau.innerHTML = `<div class="cc-cherche"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/></svg><input type="search" class="cc-q" autocomplete="off" enterkeyhint="search"></div>`
        + `<div class="cc-corps"></div><div class="cc-pied"><button type="button" class="cc-voir"></button><button type="button" class="cc-effacer" hidden></button></div>`;
      const q = panneau.querySelector(".cc-q");
      q.addEventListener("input", () => { if (q.value.trim()) chargerClassement(); dessinerPuces(); });
      panneau.addEventListener("click", e => {
        const b = e.target.closest && e.target.closest(".cc-puce:not(.cc-lie)");
        if (b) { const fin = b.dataset.niv === "s" ? !!b.dataset.v : false; choisir(b.dataset.niv, b.dataset.v); if (!panneau.hidden && !fin) { q.value = ""; dessinerPuces(); const x = panneau.querySelector(`.cc-puce[data-niv="${b.dataset.niv}"][data-v="${b.dataset.v}"]`); if (x) x.focus(); } return; }
        if (e.target.closest(".cc-voir")) fermerChoix(true);
        if (e.target.closest(".cc-effacer")) { choisir("cat", ""); choisir("m", ""); if (choixS) { choixS.value = ""; nouveau(); } q.value = ""; dessinerPuces(); }
      });
      panneau.addEventListener("keydown", e => { if (e.key === "Escape") fermerChoix(true); });
    }
    const q = panneau.querySelector(".cc-q");
    q.placeholder = T("Chercher un métier, une spécialité…", "ابحث عن مهنة أو اختصاص…"); q.setAttribute("aria-label", T("Chercher un métier ou une spécialité", "ابحث عن مهنة أو اختصاص"));
    panneau.querySelector(".cc-effacer").textContent = T("Effacer", "مسح");
    panneau.hidden = false; bouton.setAttribute("aria-expanded", "true");
    charger(); dessinerPuces();
  }
  function fermerChoix(focus) {
    if (!panneau || panneau.hidden) return;
    panneau.hidden = true; bouton.setAttribute("aria-expanded", "false");
    if (focus) bouton.focus();
  }
  if (bouton && panneau) {
    bouton.addEventListener("click", () => { if (panneau.hidden) ouvrirChoix(); else fermerChoix(false); });
    document.addEventListener("langue", () => { if (!panneau.hidden) ouvrirChoix(); majChoix(); });
  }                // un filtre changé : retour à la page 1
  if (champ) { champ.addEventListener("input", nouveau); champ.addEventListener("focus", charger, { once: true }); }
  if (choixCat) choixCat.addEventListener("change", () => { remplirMetiers(); nouveau(); });
  if (choixM) choixM.addEventListener("change", () => {
    if (choixCat && choixM.value && catDe[choixM.value] && choixCat.value !== catDe[choixM.value]) { choixCat.value = catDe[choixM.value]; remplirMetiers(); }
    nouveau();
  });
  if (choixS) choixS.addEventListener("change", () => { if (choixS.value) choisir("s", choixS.value, true); else nouveau(); });
  if (choixG) choixG.addEventListener("change", nouveau);
  if (choixPar) choixPar.addEventListener("change", () => {
    parPage = [10, 20, 50].includes(+choixPar.value) ? +choixPar.value : 20;
    try { localStorage.setItem("annuaire-par-page", String(parPage)); } catch (e) { /* stockage fermé */ }
    nouveau();
  });
  if (nav) nav.addEventListener("click", e => {
    const b = e.target.closest && e.target.closest("button[data-page]");
    if (!b) return;
    page = +b.dataset.page; filtrer();
    const haut = document.getElementById("filtres") || liste;
    try { haut.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (err) { /* ancien navigateur */ }
  });
  const ph = () => { if (champ) champ.placeholder = T("Nom, ville, quartier…", "الاسم، المدينة، الحي…"); filtrer(); };
  document.addEventListener("langue", ph); ph();
});

/* --- statistiques des clics vers nos autres sites --- */
document.addEventListener("click", e => {
  const l = e.target.closest && e.target.closest("[data-lien]");
  if (l) compter(`lien-site/${l.dataset.lien}`, `Lien vers ${l.dataset.lien}`);
});
/* --- statistiques des clics sur une fiche --- */
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("[data-clic]");
  if (!a) return;
  const fiche = a.closest("[data-fiche]");
  // 25/11/2026 (AN.1) : « @<annuaire> » dans le nom, car une même fiche peut être dans deux annuaires (fiches reprises) : le robot
  // annuaires/contacts_goatcounter.py (projets-ahmed) en tire le chiffre « contacts du mois » de CHAQUE fiche, sans mélange
  if (fiche) compter(`clic-${a.dataset.clic}@${(window.CONF || {}).id || "annuaire"}/${fiche.dataset.fiche}`, `Clic ${a.dataset.clic} : ${document.title.split(" — ")[0]}`);
});
/* --- AN.4 (25/11/2026, Ahmed) : clics vers l'inscription des professionnels, comptés selon l'endroit (data-inscription) :
   entete, fiche, fiche-corriger, accueil-haut, accueil-pro / -gratuite, gouvernorat-pro / -gratuite, gouvernorat-vide, metier-pro / -gratuite, pied.
   Événement « clic/inscription-<endroit>@<annuaire> », séparé des contacts (clic-tel / whatsapp / itineraire). Rien de personnel. */
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("[data-inscription]");
  if (a) compter(`clic/inscription-${a.dataset.inscription}@${(window.CONF || {}).id || "annuaire"}`, `Clic vers l'inscription (${a.dataset.inscription})`);
});

/* --- page Professionnels : fiche et action pré-remplies depuis le lien d'une fiche --- */
document.addEventListener("DOMContentLoaded", () => {
  const champ = document.getElementById("champ-fiche");
  if (!champ) return;
  const q = new URLSearchParams(location.search), id = (q.get("fiche") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
  const action = q.get("action"), nom = (q.get("nom") || "").slice(0, 120);
  if (id) { champ.value = id; const p = document.getElementById("fiche-choisie"); p.hidden = false; p.textContent = T("Fiche concernée : ", "البطاقة المعنية: ") + id; }
  // 08/12/2026 (Ahmed : « deux formulaires, le visiteur sera confondu ») : UN formulaire ; le lien « Vérifier ma fiche » d'une fiche
  // (#pro) coche « C'est mon établissement » et remplit le nom
  const dn = document.getElementById("d-nom");
  if (dn && nom) dn.value = nom;
  const r = document.querySelector(`input[name="action"][value="${action === "corriger" || action === "retirer" ? "corriger" : "ajouter"}"]`);
  if (r) r.checked = true;
  // ajout = formulaire complet ; correction / retrait = message court (un fieldset désactivé n'est ni vérifié ni envoyé)
  const ajout = document.getElementById("champs-ajout"), autre = document.getElementById("champs-autre");
  const form = champ.closest("form"), moi = document.getElementById("d-moi"), choixPro = document.getElementById("choix-pro");
  const sujet = form && form.querySelector('input[name="_subject"]');
  if (sujet) sujet.dataset.demande = sujet.value;
  const basculer = () => {
    const a = (document.querySelector('input[name="action"]:checked') || {}).value === "ajouter";
    if (ajout) { ajout.disabled = !a; ajout.hidden = !a; }
    if (autre) { autre.disabled = a; autre.hidden = a; }
    const pro = a && !!moi && moi.checked;                      // envoi « pro » : même chemin qu'avant (carnet + e-mail « Confirmer »)
    if (choixPro) { choixPro.disabled = !pro; choixPro.hidden = !pro; }
    if (form) form.dataset.envoi = pro ? "pro" : "demande";
    if (sujet) sujet.value = pro ? sujet.dataset.pro : sujet.dataset.demande;
  };
  document.querySelectorAll('input[name="action"]').forEach(x => x.addEventListener("change", basculer));
  if (moi) moi.addEventListener("change", basculer);
  if (form) form.addEventListener("reset", () => setTimeout(basculer, 0));
  // « Je m'inscris », « Passer à la formule Pro », « Vérifier ma fiche » (#pro) : formulaire d'ajout, case cochée, Pro choisi si demandé
  const versPro = formule => {
    if (!moi) return;
    const r = document.querySelector('input[name="action"][value="ajouter"]'); if (r) r.checked = true;
    moi.checked = true; basculer();
    if (formule) { const f = document.querySelector(`#choix-pro input[name="formule"][value="${formule}"]`); if (f) f.checked = true; }
  };
  document.querySelectorAll('a[href="#pro"]').forEach(a => a.addEventListener("click", () => versPro(a.dataset.formule || "")));
  if (location.hash === "#pro" && action !== "corriger" && action !== "retirer") versPro("");
  basculer();
  // spécialités : 5 au plus
  document.addEventListener("change", e => {
    if (!e.target.matches || !e.target.matches('input[name="specialites"][type="checkbox"]')) return;
    const cochees = document.querySelectorAll('input[name="specialites"][type="checkbox"]:checked');
    if (cochees.length > 5) e.target.checked = false;
  });
});

/* « Votre avis » envoyé : le formulaire est remplacé DANS la carte par une confirmation bien visible (demande d'Ahmed, 15/10/2026) */
function merciAvis(f, statut, mail) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let boite = document.getElementById("avis-merci");
  if (!boite) {
    boite = document.createElement("div");
    boite.id = "avis-merci"; boite.className = "avis-merci"; boite.tabIndex = -1;
    boite.setAttribute("role", "status"); boite.setAttribute("aria-live", "polite");
    f.parentNode.insertBefore(boite, f.nextSibling);
  }
  statut.textContent = "";
  boite.innerHTML = '<p class="avis-merci-titre">✅ ' + esc(T("Merci ! Votre avis a bien été envoyé.", "شكرًا! تم إرسال رأيك بنجاح.")) + "</p><p>" +
    esc(T("Nous l’avons bien reçu et nous vous répondrons à l’adresse :", "وصلنا رأيك وسنرد عليك على العنوان:")) + ' <b dir="ltr">' + esc(mail) +
    '</b></p><button type="button" class="btn-avis-autre">' + esc(T("Envoyer un autre message", "أرسل رسالة أخرى")) + "</button>";
  boite.querySelector("button").addEventListener("click", () => { boite.hidden = true; f.hidden = false; f.elements.message && f.elements.message.focus(); });
  f.hidden = true; boite.hidden = false;
  try { boite.focus({ preventScroll: true }); boite.scrollIntoView({ behavior: "smooth", block: "center" }); } catch { /* ancien navigateur */ }
}

/* --- 07/12/2026 (« fais » d'Ahmed) : fiche proposée (« Ajouter une fiche ») -> service commun https://api-email.clicvia.com/fiche :
   carnet privé de Clicvia + e-mail « Merci d'avoir fait confiance à Clicvia » au visiteur (Ahmed en copie) ; à la publication, le robot
   activer-pro lui envoie le lien de sa fiche et la formule Pro. JAMAIS bloquant : Formspree reste la voie principale. --- */
const EMAIL_API_FICHE = "https://api-email.clicvia.com/fiche";
// 08/12/2026 (« oui fais le » d'Ahmed) : aussi l'INSCRIPTION PROFESSIONNELLE (formulaire « pro ») : type, formule, fiche déjà sur le site, présentation
function envoyerFiche(f, type) {
  try {
    const fd = new FormData(f), d = { annuaire: (window.CONF || {}).id || "", langue: document.documentElement.lang === "ar" ? "ar" : "fr" };
    if (type === "pro") {
      d.type = "pro"; d.formule = fd.get("formule") === "pro" ? "pro" : "gratuite";
      d.fiche_existante = String(fd.get("fiche") || "").trim(); d.presentation = String(fd.get("presentation") || "").trim();
    }
    ["etablissement", "nom_arabe", "metier", "gouvernorat", "ville", "adresse", "telephone", "whatsapp", "email", "site_web", "horaires", "lat", "lng"]
      .forEach(k => { d[k] = String(fd.get(k) || "").trim(); });
    d.specialites = fd.getAll("specialites").map(String).join(", ");
    const ar = nom => { const o = f.elements[nom] && f.elements[nom].selectedOptions && f.elements[nom].selectedOptions[0]; return (o && o.dataset.ar) || ""; };
    d.metier_ar = ar("metier"); d.gouvernorat_ar = ar("gouvernorat");
    d.piege = f._gotcha ? f._gotcha.value : "";
    fetch(EMAIL_API_FICHE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d), keepalive: true }).catch(() => {});
  } catch (e) { /* jamais bloquant */ }
}

/* --- formulaires : envoi au clic seulement (Formspree), message clair --- */
document.addEventListener("submit", async e => {
  const f = e.target.closest && e.target.closest("form[data-envoi]");
  if (!f) return;
  e.preventDefault();
  const statut = f.querySelector(".statut"), bouton = f.querySelector("button[type=submit]");
  if (f._gotcha && f._gotcha.value) return;
  // « Votre avis » (15/10/2026, demande d'Ahmed) : e-mail obligatoire pour pouvoir répondre
  const mail = f.dataset.envoi === "avis" ? String((f.elements.email && f.elements.email.value) || "").trim() : "";
  if (f.dataset.envoi === "avis" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) {
    statut.textContent = T("Écrivez votre adresse e-mail (obligatoire) pour que nous puissions vous répondre.", "اكتب بريدك الإلكتروني (إجباري) لنتمكن من الرد عليك.");
    statut.classList.add("err"); f.elements.email && f.elements.email.focus(); return;
  }
  statut.classList.remove("err");
  bouton.disabled = true; statut.textContent = T("Envoi…", "جارٍ الإرسال…");
  try {
    // § 86 (20/12/2026) : « Votre avis » d'un annuaire qui a son adresse -> service d'e-mails Clicvia (pros@, entreprises@…), Formspree en secours
    let rep = null;
    if (f.dataset.envoi === "avis" && (window.CONF || {}).messages) {
      const fd = new FormData(f);
      rep = await fetch("https://api-email.clicvia.com/message", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ site: window.CONF.id, email: mail, message: String(fd.get("message") || ""), page: location.href.split("#")[0], _gotcha: "" }) }).catch(() => null);
    }
    if (!rep || !rep.ok) rep = await fetch(f.action, { method: "POST", body: new FormData(f), headers: { Accept: "application/json" } });
    if (!rep.ok) throw new Error(rep.status);
    const formule = new FormData(f).get("formule") || "", action = f.dataset.envoi === "demande" ? new FormData(f).get("action") || "" : "";   // « envoi-pro-<formule> » inchangé (tableau de bord)
    if (f.dataset.envoi === "demande" && action === "ajouter") envoyerFiche(f);
    if (f.dataset.envoi === "pro") envoyerFiche(f, "pro");
    f.reset(); statut.textContent = T("Merci, c'est envoyé. Nous lisons chaque message.", "شكرًا، تم الإرسال. نقرأ كل رسالة.");
    // 30/11/2026 (Ahmed : « voir le nombre de fiches ajoutées par les visiteurs ») : l'événement dit aussi l'ACTION (ajouter / corriger)
    // et l'ANNUAIRE : « envoi-<formulaire>[-<formule>][-<action>]@<annuaire> », lu chaque matin par le tableau de bord. Rien de personnel.
    compter(`envoi-${f.dataset.envoi}${formule ? "-" + formule : ""}${action ? "-" + action : ""}@${(window.CONF || {}).id || "annuaire"}`, `Formulaire ${f.dataset.envoi}${action ? " (" + action + ")" : ""} envoyé`);
    // inscription : confirmation et coordonnées du virement, montrées seulement après l'envoi
    // ajout gratuit : on montre aussitôt l'offre Pro et les modes de paiement (règle d'Ahmed du 06/10/2026)
    const apres = (f.dataset.envoi === "pro" && document.getElementById("apres-pro")) || (f.dataset.envoi === "demande" && action === "ajouter" && document.getElementById("apres-ajout"));
    if (apres) { f.hidden = true; apres.hidden = false; apres.scrollIntoView && apres.scrollIntoView({ block: "start" }); }
    if (f.dataset.envoi === "avis") merciAvis(f, statut, mail);
  } catch (err) {
    statut.textContent = T("Envoi impossible pour l'instant. Réessayez plus tard.", "تعذّر الإرسال حاليًا. أعد المحاولة لاحقًا.");
  } finally { bouton.disabled = false; }
});

/* --- 03/12/2026 (Ahmed : « oui ajoute-le ») : « Placer ma boutique sur la carte » sous l'adresse des formulaires professionnels.
   Leaflet (copie locale assets/leaflet/, licence BSD) est chargé SEULEMENT au clic (accueil léger, § 58 / § 60) ; tuiles OpenStreetMap
   avec attribution visible (politique d'usage OSM : pas de préchargement, carte ouverte par une personne). Géolocalisation seulement
   au clic sur « Ma position ». Position FACULTATIVE : lat / lng (5 décimales) restent désactivés, donc non envoyés, tant que rien n'est choisi. */
(function () {
  // centre de chaque gouvernorat (chef-lieu), pour ouvrir la carte au bon endroit
  const CENTRES = { ariana: [36.862, 10.195], beja: [36.725, 9.182], "ben-arous": [36.753, 10.228], bizerte: [37.274, 9.874], gabes: [33.881, 10.098],
    gafsa: [34.425, 8.784], jendouba: [36.501, 8.780], kairouan: [35.678, 10.096], kasserine: [35.167, 8.836], kebili: [33.705, 8.969],
    "le-kef": [36.182, 8.715], mahdia: [35.504, 11.062], "la-manouba": [36.808, 10.097], medenine: [33.354, 10.505], monastir: [35.777, 10.826],
    nabeul: [36.456, 10.737], sfax: [34.740, 10.760], "sidi-bouzid": [35.038, 9.485], siliana: [36.085, 9.370], sousse: [35.825, 10.636],
    tataouine: [32.929, 10.451], tozeur: [33.920, 8.134], tunis: [36.806, 10.181], zaghouan: [36.403, 10.143] };
  const TUNISIE = { c: [34.0, 9.6], z: 6 };
  const dansTunisie = (la, lo) => la > 30.1 && la < 37.6 && lo > 7.4 && lo < 11.7;
  const ROND = x => Math.round(x * 1e5) / 1e5;
  const EPINGLE = '<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M16 39s13-12.6 13-23.3A13 13 0 0 0 3 15.7C3 26.4 16 39 16 39z"/><circle cx="16" cy="15.5" r="5"/></svg>';
  let chargement = null;
  function chargerLeaflet() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (!chargement) chargement = new Promise((ok, ko) => {
      const s0 = document.querySelector('script[src*="annuaire.js"]'), m = s0 && /[?&]v=([\w-]+)/.exec(s0.getAttribute("src") || "");
      const v = m ? "?v=" + m[1] : "", base = (document.documentElement.dataset.base || document.documentElement.dataset.racine || "") + "assets/leaflet/";   // 16/12/2026 : adresse absolue (les pages ar/ gardent la racine de la page française)
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = base + "leaflet.css" + v; document.head.appendChild(l);
      const s = document.createElement("script"); s.src = base + "leaflet.js" + v;
      s.addEventListener("load", () => ok(window.L));
      s.addEventListener("error", () => { chargement = null; s.remove(); ko(new Error("leaflet")); });
      document.head.appendChild(s);
    });
    return chargement;
  }
  window.chargerLeaflet = chargerLeaflet;

  function preparer(bloc) {
    const form = bloc.closest("form"), lat = bloc.querySelector('input[name="lat"]'), lng = bloc.querySelector('input[name="lng"]');
    const ouvrir = bloc.querySelector(".btn-position"), ok = bloc.querySelector(".position-ok"), boite = bloc.querySelector(".position-boite");
    const zone = bloc.querySelector(".position-carte"), statut = bloc.querySelector(".position-statut");
    let carte = null, epingle = null, zoom = null;
    const dire = (fr, ar) => { statut.dataset.fr = fr; statut.dataset.ar = ar; statut.textContent = T(fr, ar); };
    const centre = () => {
      const sel = form && form.querySelector('select[name="gouvernorat"]');
      const g = sel && ((window.CONF || {}).gouvernorats || []).find(x => x[1] === sel.value);
      return g && CENTRES[g[0]] ? { c: CENTRES[g[0]], z: 12 } : TUNISIE;
    };
    function textes() {                                     // une langue par page (§ 73), aussi pour aria-label et title
      zone.setAttribute("aria-label", T("Carte : touchez l'endroit de votre établissement", "الخريطة: اضغط على مكان مؤسستك"));
      if (statut.dataset.fr) statut.textContent = T(statut.dataset.fr, statut.dataset.ar);
      if (!carte) return;
      if (zoom) zoom.remove();
      zoom = L.control.zoom({ zoomInTitle: T("Agrandir", "تكبير"), zoomOutTitle: T("Réduire", "تصغير") }).addTo(carte);
      const e = epingle && epingle.getElement();
      if (e) { e.title = T("Votre établissement (déplacez l'épingle)", "مؤسستك (حرّك الدبوس)"); e.setAttribute("aria-label", e.title); }
    }
    function poser(ll, centrer) {
      const la = ROND(ll.lat), lo = ROND(ll.lng);
      if (!dansTunisie(la, lo)) { dire("Cet endroit est hors de Tunisie : touchez la carte à l'endroit de votre établissement.", "هذا المكان خارج تونس: اضغط على الخريطة في مكان مؤسستك."); return; }
      lat.value = la.toFixed(5); lng.value = lo.toFixed(5); lat.disabled = lng.disabled = false;
      if (carte) {
        if (!epingle) {
          epingle = L.marker([la, lo], { draggable: true, autoPan: true, icon: L.divIcon({ className: "epingle", html: EPINGLE, iconSize: [32, 40], iconAnchor: [16, 39] }) }).addTo(carte);
          epingle.on("dragend", () => poser(epingle.getLatLng()));
        } else epingle.setLatLng([la, lo]);
        if (centrer) carte.setView([la, lo], 17);
      }
      ok.hidden = false; textes();
      dire("Vous pouvez encore déplacer l'épingle ou toucher un autre endroit.", "يمكنك تحريك الدبوس أو الضغط على مكان آخر.");
    }
    function retirer() {
      lat.value = ""; lng.value = ""; lat.disabled = lng.disabled = true; ok.hidden = true;
      if (epingle) { epingle.remove(); epingle = null; }
      delete statut.dataset.fr; statut.textContent = "";
    }
    function afficher() {
      boite.hidden = false; ouvrir.hidden = true;
      if (carte) { carte.invalidateSize(); return Promise.resolve(); }
      dire("Chargement de la carte…", "جارٍ تحميل الخريطة…");
      return chargerLeaflet().then(L => {
        const depart = lat.disabled ? centre() : { c: [+lat.value, +lng.value], z: 17 };
        carte = L.map(zone, { zoomControl: false, maxZoom: 19 }).setView(depart.c, depart.z);
        carte.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener">Leaflet</a>');
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19,
          attribution: '© <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>' }).addTo(carte);
        carte.on("click", e => poser(e.latlng));
        if (!lat.disabled) poser({ lat: +lat.value, lng: +lng.value });
        else { delete statut.dataset.fr; statut.textContent = ""; }
        textes();
      }).catch(() => dire("La carte n'a pas pu s'ouvrir (connexion ?). Réessayez plus tard ; la position est facultative.", "تعذّر فتح الخريطة (الاتصال؟). أعد المحاولة لاحقًا؛ تحديد المكان اختياري."));
    }
    ouvrir.addEventListener("click", afficher);
    bloc.querySelector(".btn-fermer-carte").addEventListener("click", () => { boite.hidden = true; ouvrir.hidden = false; ouvrir.focus(); });
    bloc.querySelector(".lien-retirer").addEventListener("click", retirer);
    bloc.querySelector(".btn-ma-position").addEventListener("click", () => {
      if (!navigator.geolocation) { dire("Votre appareil ne donne pas sa position : touchez la carte.", "جهازك لا يعطي موقعه: اضغط على الخريطة."); return; }
      dire("Recherche de votre position…", "جارٍ تحديد موقعك…");
      navigator.geolocation.getCurrentPosition(p => afficher().then(() => poser({ lat: p.coords.latitude, lng: p.coords.longitude }, true)),
        () => dire("Position non disponible (autorisation refusée ?). Touchez la carte à l'endroit de votre établissement.", "الموقع غير متاح (رُفض الإذن؟). اضغط على الخريطة في مكان مؤسستك."),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
    const sel = form && form.querySelector('select[name="gouvernorat"]');
    // 08/12/2026 : petite carte sous l'adresse : le gouvernorat choisi y est marqué
    const marquer = () => {
      const g = sel && ((window.CONF || {}).gouvernorats || []).find(x => x[1] === sel.value);
      bloc.querySelectorAll(".mini-g").forEach(c => c.classList.toggle("actif", !!g && c.dataset.gouv === g[0]));
    };
    if (sel) sel.addEventListener("change", () => { marquer(); if (carte && lat.disabled) { const c = centre(); carte.setView(c.c, c.z); } });
    marquer();
    if (form) form.addEventListener("reset", () => { retirer(); boite.hidden = true; ouvrir.hidden = false; });
    document.addEventListener("langue", textes);
    textes();
  }
  document.addEventListener("DOMContentLoaded", () => document.querySelectorAll("[data-position]").forEach(preparer));
})();

/* --- listes « Gouvernorat » et « Afficher » de la barre de filtres (10/12/2026, Ahmed : « les filtres doivent être bien présentés ») :
   la liste grise du téléphone est remplacée par notre propre liste, REPRISE de l'Immobilier (assets/page.js « listes en couleurs »,
   19/10/2026). La liste native reste dans la page (cachée) : sa valeur est toujours lue ; un choix ici change sa valeur et
   déclenche « change ». Clavier : Entrée / Espace ouvre, flèches, Échap ferme. */
document.addEventListener("DOMContentLoaded", () => {
  function joli(sel) {
    if (!sel || sel.dataset.joliFait) return;
    sel.dataset.joliFait = "1"; sel.classList.add("sj-cache"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    const bloc = document.createElement("div"); bloc.className = "sj";
    const bouton = document.createElement("button"); bouton.type = "button"; bouton.className = "sj-bouton"; bouton.setAttribute("aria-haspopup", "listbox"); bouton.setAttribute("aria-expanded", "false");
    const titre = sel.closest("label") && sel.closest("label").querySelector(".champ-titre");
    const panneau = document.createElement("div"); panneau.className = "sj-panneau"; panneau.setAttribute("role", "listbox"); panneau.hidden = true;
    bloc.appendChild(bouton); bloc.appendChild(panneau); sel.parentNode.insertBefore(bloc, sel.nextSibling);
    const texte = () => { const o = sel.options[sel.selectedIndex]; bouton.textContent = o ? o.textContent : "";
      const nom = titre ? titre.textContent.trim() : (sel.closest("label") ? sel.closest("label").textContent.replace(bouton.textContent, "").trim().split("\n")[0] : "");
      bouton.setAttribute("aria-label", (nom ? nom + " : " : "") + bouton.textContent); };
    const fermer = () => { panneau.hidden = true; bouton.setAttribute("aria-expanded", "false"); };
    const choisir = v => { if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event("change", { bubbles: true })); } texte(); fermer(); bouton.focus(); };
    bouton.addEventListener("click", () => {
      if (!panneau.hidden) { fermer(); return; }
      panneau.innerHTML = "";
      [...sel.options].forEach(o => {
        const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "option");
        b.className = "sj-choix" + (o.value === "" ? " sj-tous" : "") + (o.value === sel.value ? " actif" : "");
        b.setAttribute("aria-selected", o.value === sel.value ? "true" : "false"); b.textContent = o.textContent;
        b.addEventListener("click", () => choisir(o.value)); panneau.appendChild(b);
      });
      bloc.classList.toggle("sj-droite", bloc.getBoundingClientRect().left > (window.innerWidth || 400) / 2);
      panneau.hidden = false; bouton.setAttribute("aria-expanded", "true");
      const a = panneau.querySelector(".actif") || panneau.firstChild; if (a) { if (a.scrollIntoView) a.scrollIntoView({ block: "nearest" }); a.focus(); }
    });
    panneau.addEventListener("keydown", e => {
      const l = [...panneau.children], i = l.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const x = l[Math.max(0, Math.min(l.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))]; if (x) x.focus(); }
      if (e.key === "Escape") { fermer(); bouton.focus(); }
    });
    document.addEventListener("click", e => { if (!bloc.contains(e.target)) fermer(); });
    sel.addEventListener("change", texte);
    document.addEventListener("langue", texte);
    texte();
  }
  joli(document.getElementById("choix-g")); joli(document.getElementById("par-page"));
});

/* --- § 90 (16/12/2026) : boutons de navigation sans vente (data-bouton) : « bouton/<annuaire>-<nom> » (lien Carte de l'accueil, d'un gouvernorat…) */
document.addEventListener("click", e => {
  const a = e.target.closest && e.target.closest("[data-bouton]");
  if (a) compter(`bouton/${(window.CONF || {}).id || "annuaire"}-${a.dataset.bouton}`, `Bouton ${a.dataset.bouton}`);
});

/* --- ANN.CARTE (16/12/2026, accord d'Ahmed) : carte des établissements (page carte/). Modèle de la carte de Points d'eau : Leaflet chargé
   seulement au besoin, ronds dessinés sur un canevas (rapide même avec des milliers de points), fond OpenStreetMap avec attribution,
   filtres qui redessinent. Rien n'est chargé avant le 1er geste du visiteur (bouton, toucher, défilement, touche) : § 60 / § 89.
   Seules les fiches avec une vraie position sont dans carte/points.json (jamais de position devinée). */
(function () {
  const go = () => {
    const bloc = document.getElementById("carte-annuaire");
    if (!bloc) return;
    const zone = document.getElementById("ca-zone"), statut = document.getElementById("ca-statut"), ouvrir = document.getElementById("ca-ouvrir");
    const selG = document.getElementById("ca-g"), selM = document.getElementById("ca-m"), C = window.CONF || {};
    { const h0 = decodeURIComponent((location.hash || "").slice(1)); if (selG && h0 && [...selG.options].some(o => o.value === h0)) selG.value = h0; }   // lien « Voir sur la carte » d'un gouvernorat
    const dire = (fr, ar, err) => { statut.textContent = T(fr, ar); statut.classList.toggle("err", !!err); };
    let D = null, carte = null, calque = null, rendu = null, encours = null;
    const GESTES = ["pointerdown", "touchstart", "keydown", "wheel", "scroll"];
    const auGeste = () => demarrer();
    const finGestes = () => GESTES.forEach(g => window.removeEventListener(g, auGeste, { passive: true }));
    function bulle(p) {
      const d = document.createElement("div"); d.className = "ca-bulle"; d.dataset.fiche = p[6];
      const n = document.createElement("strong"); n.textContent = p[4]; d.appendChild(n);
      if (p[5]) { const a = document.createElement("span"); a.lang = "ar"; a.dir = "rtl"; a.textContent = p[5]; d.appendChild(a); }
      const m = D.m[p[2]], g = D.g[p[3]], s = document.createElement("small");
      s.textContent = (D.m.length > 1 ? T(m[0], m[1]) + " · " : "") + T(g[1], g[2]); d.appendChild(s);
      const l = document.createElement("span"); l.className = "ca-liens"; d.appendChild(l);
      if (p[7]) { const a = document.createElement("a"); a.href = (C.base || "/") + "fiche/" + p[6] + "/"; a.dataset.bouton = "carte-fiche"; a.textContent = T("Voir la fiche", "عرض البطاقة"); l.appendChild(a); }
      const it = document.createElement("a"); it.href = `https://www.google.com/maps/dir/?api=1&destination=${p[0]}%2C${p[1]}`; it.rel = "noopener"; it.target = "_blank";
      it.dataset.clic = "itineraire"; it.textContent = T("Itinéraire", "الطريق"); l.appendChild(it);
      return d;
    }
    function dessiner(cadrer) {
      if (!carte) return;
      const g = selG ? selG.value : "", m = selM ? selM.value : "";
      const gi = g ? D.g.findIndex(x => x[0] === g) : -1, mi = m && D.mid ? D.mid.indexOf(m) : -1;
      const L = window.L, cs = getComputedStyle(bloc), coul = cs.getPropertyValue("--bandeau").trim() || cs.getPropertyValue("--p").trim() || "#2B3990";   // fond OSM toujours clair : couleur foncée du site, aussi en mode sombre (§ 65)
      calque.clearLayers();
      const vus = D.p.filter(p => (gi < 0 || p[3] === gi) && (mi < 0 || p[2] === mi));
      for (const p of vus) L.circleMarker([p[0], p[1]], { renderer: rendu, radius: 7, color: "#fff", weight: 2, fillColor: coul, fillOpacity: .9 }).bindPopup(() => bulle(p)).addTo(calque);
      // 20/12/2026 (Ahmed) : fiches SANS position exacte = une bulle claire par gouvernorat (au chef-lieu, « position approximative »),
      // qui ouvre leur liste ; jamais un faux point à une fausse adresse. Compteur : exactes + autres, lien vers la liste.
      const parG = {};
      for (const x of D.s || []) if ((gi < 0 || x[0] === gi) && (mi < 0 || x[1] === mi)) parG[x[0]] = (parG[x[0]] || 0) + x[2];
      let nA = 0; const centres = [];
      // 21/12/2026 (Ahmed) : les 4 bulles du Grand Tunis se recouvraient (une seule cliquable) : vue large = UNE bulle « Grand Tunis »
      // dont la fenêtre donne les 4 gouvernorats ; en zoomant (>= 9) chacune reprend sa place.
      const GT = ["tunis", "ariana", "ben-arous", "la-manouba"], large = !carte.getZoom || carte.getZoom() < 9;
      const groupes = [];
      for (const k of Object.keys(parG)) {
        const c = D.c && D.c[k], n = parG[k], gg = D.g[k]; if (!c || !L.marker) continue; nA += n; centres.push(c);
        const enGT = large && GT.includes(gg[0]), g0 = enGT && groupes.find(x => x.gt);
        if (g0) { g0.n += n; g0.l.push([gg, n]); } else groupes.push({ c: enGT ? [36.806, 10.181] : c, n, l: [[gg, n]], gt: enGT });
      }
      for (const x of groupes) {
        const n = x.n, seul = x.l.length === 1, gg = x.l[0][0], nomFr = seul ? gg[1] : "Grand Tunis", nomAr = seul ? gg[2] : "تونس الكبرى";
        const ic = L.divIcon({ className: "ca-approx", html: `<span>${n > 999 ? Math.round(n / 100) / 10 + "k" : n}</span>`, iconSize: [34, 34], iconAnchor: [-2, 6] });   // décalée à droite du chef-lieu : un point exact ne cache jamais le nombre
        L.marker(x.c, { icon: ic, pane: carte.getPane && carte.getPane("approx") ? "approx" : undefined, title: T(`${n} sans position exacte — ${nomFr}`, `${n} دون موقع دقيق — ${nomAr}`) }).bindPopup(() => {
          const d = document.createElement("div"); d.className = "ca-bulle";
          const t = document.createElement("strong"); t.textContent = T(`${n} ${n > 1 ? "fiches" : "fiche"} à ${nomFr}`, `${n} بطاقة في ${nomAr}`); d.appendChild(t);
          const sm = document.createElement("small"); sm.textContent = T("Sans position exacte : bulle placée au chef-lieu (approximatif).", "دون موقع دقيق: الفقاعة في مركز الولاية (تقريبي)."); d.appendChild(sm);
          const l = document.createElement("span"); l.className = "ca-liens"; d.appendChild(l);
          for (const [g1, n1] of x.l) {
            const a = document.createElement("a"); a.href = (C.base || "/") + "?g=" + g1[0] + (m ? "&m=" + encodeURIComponent(m) : "") + "#liste"; a.dataset.bouton = "carte-liste-gouv";
            a.textContent = seul ? T("Voir la liste", "عرض القائمة") : T(`${g1[1]} (${n1})`, `${g1[2]} (${n1})`); l.appendChild(a); }
          return d; }).addTo(calque);
      }
      const TN = [[30.24, 7.52], [37.54, 11.6]];
      if (cadrer) { const tout = vus.map(p => [p[0], p[1]]).concat(centres); if (gi < 0 || !tout.length) carte.fitBounds(TN, { padding: [8, 8] }); else carte.fitBounds(tout, { padding: [28, 28], maxZoom: 14 }); }
      dire(nA ? `${vus.length} sur la carte (adresse exacte) · ${nA} autres sans position exacte (bulles claires).` : (vus.length === 1 ? "1 établissement sur la carte." : `${vus.length} établissements sur la carte.`),
        nA ? `${vus.length} على الخريطة (عنوان دقيق) · ${nA} أخرى دون موقع دقيق (فقاعات فاتحة).` : `${vus.length} مؤسسة على الخريطة.`);
      const pl = document.getElementById("ca-liste"), ll = document.getElementById("ca-liste-lien");
      if (pl && ll) { const tot = vus.length + nA; pl.hidden = !nA; ll.href = (C.base || "/") + "?" + [g && "g=" + g, m && "m=" + encodeURIComponent(m)].filter(Boolean).join("&") + "#liste";
        ll.textContent = T(`Voir les ${tot} dans la liste (chaque fiche s'ouvre dans Google Maps)`, `عرض الـ ${tot} في القائمة (كل بطاقة تُفتح في خرائط Google)`); }
      bloc.dataset.vus = String(vus.length); bloc.dataset.approx = String(nA);
    }
    function demarrer(clic) {
      if (clic) compter(`bouton/${C.id || "annuaire"}-carte-ouvrir`, "Bouton carte-ouvrir");
      if (encours) return encours;
      finGestes();
      dire("Chargement de la carte…", "جارٍ تحميل الخريطة…");
      encours = Promise.all([window.chargerLeaflet(), fetch(bloc.dataset.points).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })]).then(([L, d]) => {
        D = d; D.mid = null;
        if (selM) D.mid = [...selM.options].filter(o => o.value).sort((x, y) => +x.dataset.i - +y.dataset.i).map(o => o.value);   // data-i = rang dans points.json (liste groupée par catégorie, 20/12)   // ordre des métiers = ordre de points.json (construire.mjs)
        zone.innerHTML = "";
        carte = L.map(zone, { scrollWheelZoom: false, maxZoom: 18, minZoom: 5, maxBounds: [[29.3, 6.3], [38.4, 12.8]], maxBoundsViscosity: .8, zoomSnap: .25 }).setView([34.0, 9.6], 6);
        if (carte.on) carte.on("zoomend", () => dessiner(false));   // Grand Tunis regroupé ou non selon le zoom
        if (carte.createPane) { carte.createPane("approx"); carte.getPane("approx").style.zIndex = 450; }   // 21/12 (Ahmed : « en cliquant sur ces bulles rien ne se passe ») : AU-DESSUS du canevas des points (400), sinon il prend le clic ; bulles décalées : les points restent visibles   // 20/12/2026 : cadrée sur la Tunisie
        carte.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener">Leaflet</a>');
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19,
          attribution: '© <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>' }).addTo(carte);
        rendu = L.canvas({ padding: .3 }); calque = L.layerGroup().addTo(carte);
        const h = decodeURIComponent((location.hash || "").slice(1));
        if (selG && h && [...selG.options].some(o => o.value === h)) selG.value = h;
        dessiner(!!(selG && selG.value) || D.p.length > 0);
      }).catch(() => { encours = null; dire("La carte n'a pas pu s'ouvrir (connexion ?). Touchez « Afficher la carte » pour réessayer.", "تعذّر فتح الخريطة (الاتصال؟). اضغط على « اعرض الخريطة » لإعادة المحاولة.", true); });
      return encours;
    }
    if (ouvrir) ouvrir.addEventListener("click", () => demarrer(true));
    [selG, selM].forEach(s => s && s.addEventListener("change", () => { if (carte) dessiner(true); else demarrer(); }));
    GESTES.forEach(g => window.addEventListener(g, auGeste, { passive: true }));
    window.CARTE_ANNUAIRE = { demarrer, dessiner };   // pour les tests
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", go); else go();
})();
