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
document.addEventListener("DOMContentLoaded", () => {
  const liste = document.getElementById("liste");
  if (!liste) return;
  let cartes = [...liste.querySelectorAll(".fiche-carte")];
  // 19/11/2026 (accueil léger, CV.3) : l'accueil ne contient que les premières fiches ; le reste (data-reste) est chargé au 1er geste
  // (recherche, gouvernorat, catégorie, « Voir les N fiches ») puis le filtre est rejoué. Sans réseau : les fiches affichées restent.
  const reste = liste.dataset.reste, total = +liste.dataset.total || 0, voirTout = document.getElementById("voir-tout");
  let charge = !reste, enCours = null;
  const charger = () => {
    if (charge) return Promise.resolve();
    if (!enCours) enCours = fetch(reste).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
      liste.insertAdjacentHTML("beforeend", d.html);
      cartes = [...liste.querySelectorAll(".fiche-carte")]; charge = true;
      if (voirTout) voirTout.parentNode.hidden = true;
      filtrer();
    }).catch(() => { enCours = null; });
    return enCours;
  };
  const champ = document.getElementById("recherche"), choixG = document.getElementById("choix-g"), compte = document.getElementById("compte");
  let metier = "", cat = "", attente = 0;
  const cherches = new Set();
  const depart = new URLSearchParams(location.search);
  if (choixG && depart.get("g")) choixG.value = depart.get("g");
  // 23/10/2026 : lien venu d'un autre de nos sites (Immobilier, onglet « Agences ») : ?q=<texte> remplit la recherche ; ?g=<gouvernorat>
  // filtre aussi une page qui n'a pas de menu des gouvernorats
  const gLien = !choixG && /^[a-z-]{2,20}$/.test(depart.get("g") || "") ? depart.get("g") : "";
  if (champ && depart.get("q")) champ.value = String(depart.get("q")).slice(0, 60);
  function filtrer() {
    const mots = son(champ ? champ.value : "").trim().split(" ").filter(Boolean);
    if (mots.length && mots[mots.length - 1].length > 1) mots[mots.length - 1] = mots[mots.length - 1].replace(/[ea]+$/, "");   // mot en cours de frappe
    const g = choixG ? choixG.value : gLien;
    let n = 0;
    for (const c of cartes) {
      const ok = (!g || c.dataset.g === g) && (!metier || c.dataset.m === metier) && (!cat || catDe[c.dataset.m] === cat) && mots.every(m => son(c.dataset.cherche).includes(m));
      c.hidden = !ok; if (ok) n++;
    }
    const filtre = !!(g || metier || cat || mots.length);
    if (!charge && filtre) charger();                            // le résultat complet arrive dès que la liste est là
    if (!charge && !filtre) n = total;                           // accueil sans filtre : le vrai nombre de fiches
    const vide = document.getElementById("aucun"); if (vide) vide.hidden = n > 0 || !charge;
    // la carte suit le filtre (règle commune § 11.11, 18/10/2026) : le gouvernorat choisi est entouré sur la carte de l'accueil
    if (choixG) document.querySelectorAll(".carte-tn .tn-b[data-gouv]").forEach(b => b.classList.toggle("actif", b.dataset.gouv === g));
    // recherche sans résultat : comptée UNE fois par mot, 1,5 s après la dernière frappe (13/10/2026). Le robot privé de relevé
    // en fait la liste « ce que les visiteurs cherchent et ne trouvent pas » ; seul le mot est compté, rien de personnel.
    clearTimeout(attente);
    if (charge && !n && mots.length) attente = setTimeout(() => {
      const mot = mots.join("-").slice(0, 60);
      if (mot.length >= 3 && !cherches.has(mot)) { cherches.add(mot); compter(`recherche-vide@${(window.CONF || {}).id || "annuaire"}/${mot}`, "Recherche sans résultat : " + mot); }
    }, 1500);
    if (compte) compte.textContent = T(`${n} résultat${n > 1 ? "s" : ""}`, `${n} نتيجة`);
  }
  if (champ) { champ.addEventListener("input", filtrer); champ.addEventListener("focus", charger, { once: true }); }
  if (voirTout) voirTout.addEventListener("click", () => { voirTout.disabled = true; charger().then(() => { voirTout.disabled = false; }); });
  if (choixG) choixG.addEventListener("change", filtrer);
  const choisir = m => {
    metier = m;
    document.querySelectorAll(".puce").forEach(x => x.classList.toggle("on", x.dataset.m === metier));
    filtrer();
  };
  // petits boutons (pages de gouvernorat) : un 2e clic retire le filtre.
  // Les grandes cartes de métier de l'accueil sont de vrais liens vers la page du métier (21/10/2026) : aucun filtre ici.
  document.querySelectorAll(".puce").forEach(b => b.addEventListener("click", () => choisir(metier === b.dataset.m ? "" : b.dataset.m)));
  // catégories (rangée de boutons au-dessus des métiers) : ne montrent que les métiers et les fiches de la catégorie ;
  // un 2e clic sur la même catégorie montre tout (08/10/2026)
  const catDe = {};
  document.querySelectorAll("[data-m][data-cat]").forEach(x => { catDe[x.dataset.m] = x.dataset.cat; });
  const choisirCat = k => {
    cat = k;
    document.querySelectorAll(".cat").forEach(x => x.classList.toggle("on", x.dataset.cat === cat));
    document.querySelectorAll("a.metier[data-m], .puce").forEach(x => { x.hidden = !!cat && x.dataset.cat !== cat; });
    if (metier && cat && catDe[metier] !== cat) choisir(""); else filtrer();
  };
  document.querySelectorAll(".cat[data-cat]").forEach(b => b.addEventListener("click", () => choisirCat(cat === b.dataset.cat ? "" : b.dataset.cat)));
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
  // formulaire Pro (lien « Vérifiez votre fiche » d'une fiche) : même fiche, nom pré-rempli
  const pf = document.getElementById("p-fiche"), pn = document.getElementById("p-nom");
  if (pf && id) pf.value = id;
  if (pn && nom) pn.value = nom;
  const r = document.querySelector(`input[name="action"][value="${action === "corriger" || action === "retirer" ? "corriger" : "ajouter"}"]`);
  if (r) r.checked = true;
  // ajout = formulaire complet ; correction / retrait = message court (un fieldset désactivé n'est ni vérifié ni envoyé)
  const ajout = document.getElementById("champs-ajout"), autre = document.getElementById("champs-autre");
  const basculer = () => {
    const a = (document.querySelector('input[name="action"]:checked') || {}).value === "ajouter";
    if (ajout) { ajout.disabled = !a; ajout.hidden = !a; }
    if (autre) { autre.disabled = a; autre.hidden = a; }
  };
  document.querySelectorAll('input[name="action"]').forEach(x => x.addEventListener("change", basculer));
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
    const formule = new FormData(f).get("formule") || "", action = new FormData(f).get("action") || "";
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
