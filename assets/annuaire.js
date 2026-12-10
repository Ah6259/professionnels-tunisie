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
  const entree = c => ({ g: c.dataset.g, m: c.dataset.m, cherche: c.dataset.cherche, el: c });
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
      autres = d.f.map((x, k) => ({ g: x[0], m: x[1], cherche: x[2] + " " + (d.g[x[0]] || "") + " " + (d.m[x[1]] || ""), el: null, k }));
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
  const tousM = choixM ? [...choixM.querySelectorAll("option")].filter(o => o.value).map(o => ({ v: o.value, fr: o.dataset.fr || o.textContent, ar: o.dataset.ar || "", cat: o.dataset.cat || "" })) : [];
  const groupesM = choixM ? [...choixM.querySelectorAll("optgroup")].map(g => ({ cat: g.dataset.cat || "", fr: g.dataset.fr || g.label, ar: g.dataset.ar || "" })) : [];
  tousM.forEach(x => { if (x.cat) catDe[x.v] = x.cat; });
  const nouvelleOption = x => { const o = document.createElement("option"); o.value = x.v; o.dataset.fr = x.fr; o.dataset.ar = x.ar; o.textContent = T(x.fr, x.ar); return o; };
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
  function filtrer() {
    const mots = son(champ ? champ.value : "").trim().split(" ").filter(Boolean);
    if (mots.length && mots[mots.length - 1].length > 1) mots[mots.length - 1] = mots[mots.length - 1].replace(/[ea]+$/, "");   // mot en cours de frappe
    const g = choixG ? choixG.value : gLien, cat = choixCat ? choixCat.value : "", metier = choixM ? choixM.value : "";
    const trouves = [];
    for (const c of cartes) {
      const ok = (!g || c.g === g) && (!metier || c.m === metier) && (!cat || catDe[c.m] === cat) && (!mots.length || mots.every(m => (c.s || (c.s = son(c.cherche))).includes(m)));
      if (c.el) c.el.hidden = !ok;
      if (ok) trouves.push(c);
    }
    let n = trouves.length;
    const filtre = !!(g || metier || cat || mots.length);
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
  }
  const nouveau = () => { page = 1; filtrer(); };                // un filtre changé : retour à la page 1
  if (champ) { champ.addEventListener("input", nouveau); champ.addEventListener("focus", charger, { once: true }); }
  if (choixCat) choixCat.addEventListener("change", () => { remplirMetiers(); nouveau(); });
  if (choixM) choixM.addEventListener("change", () => {
    if (choixCat && choixM.value && catDe[choixM.value] && choixCat.value !== catDe[choixM.value]) { choixCat.value = catDe[choixM.value]; remplirMetiers(); }
    nouveau();
  });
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
    const rep = await fetch(f.action, { method: "POST", body: new FormData(f), headers: { Accept: "application/json" } });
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
      const v = m ? "?v=" + m[1] : "", base = (document.documentElement.dataset.racine || "") + "assets/leaflet/";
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
