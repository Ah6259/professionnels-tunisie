/* clicvia-ds : bouton mode sombre / clair + bouton « ↑ » (retour en haut), COMMUNS à tous les sites (Ahmed 21/12/2026, THEME.BOUTON).
   À charger dans <head> JUSTE APRÈS les feuilles de style (après style.css du site s'il suit le module) :  balise script defer vers /assets/clicvia-ds/theme.js?v=… (jamais de balise fermante écrite ici : un test qui copie ce fichier dans la page serait coupé)
   - Sans cookie : le choix est gardé dans localStorage ; sans choix, le site suit le réglage de l'appareil.
   - Rien à dupliquer : il réécrit les règles @media (prefers-color-scheme: …) de TOUTES les feuilles du site.
   - Le bouton : si la page a déjà un <button class="theme-btn">, il est utilisé ; sinon il est créé dans l'en-tête
     (<header>, à la fin de sa barre), ou à défaut en bas de l'écran. Libellé selon <html lang> (ar, fr, en). */
(function () {
  var K = "clicvia-theme", ORIG = [], OUI = "(min-width:0px)", NON = "(min-width:99999em)";
  var RE = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/g;
  var MOTS = { ar: ["الوضع الداكن", "الوضع الفاتح", "العودة إلى الأعلى"], fr: ["Mode sombre", "Mode clair", "Revenir en haut"], en: ["Dark mode", "Light mode", "Back to top"] };
  var ICONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="lune" d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>' +
    '<g class="soleil"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g></svg>';
  function collecter(regles, vus) {
    for (var i = 0; i < regles.length; i++) {
      var r = regles[i];
      if (r.media && vus.indexOf(r) < 0 && r.media.mediaText && r.media.mediaText.indexOf("prefers-color-scheme") >= 0) ORIG.push([r, r.media.mediaText]);
      if (r.cssRules) collecter(r.cssRules, vus);
    }
  }
  function lister() {   // relu à chaque fois : une feuille chargée plus tard est prise aussi ; les règles déjà vues gardent leur texte d'origine
    var vus = ORIG.map(function (x) { return x[0]; });
    for (var i = 0; i < document.styleSheets.length; i++) { try { collecter(document.styleSheets[i].cssRules, vus); } catch (e) {} }
  }
  // 21/12/2026 (Ahmed) : un site peut choisir son mode quand le visiteur n'a rien choisi : <html data-theme-defaut="dark"> (prophete)
  var DEFAUT = document.documentElement.getAttribute("data-theme-defaut");
  function lire() { try { return localStorage.getItem(K) || DEFAUT; } catch (e) { return DEFAUT; } }
  function appliquer(m) {
    lister();
    ORIG.forEach(function (x) { x[0].media.mediaText = m ? x[1].replace(RE, function (_, s) { return s === m ? OUI : NON; }) : x[1]; });
    var h = document.documentElement; h.style.colorScheme = m || ""; h.setAttribute("data-theme", m || "auto");
  }
  function mm(q) { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } }   // vieux navigateurs, tests jsdom
  function actuel() { return lire() || (mm("(prefers-color-scheme: dark)") ? "dark" : "light"); }
  function mots() { var l = (document.documentElement.lang || "fr").slice(0, 2).toLowerCase(); return MOTS[l] || MOTS.fr; }
  // Style posé par le script lui-même (élément.style : permis par toutes nos CSP) : marche aussi sur un site sans clicvia-ds.css.
  function habiller(el, rond) {
    var s = getComputedStyle(document.documentElement), sombre = actuel() === "dark";
    var fond = sombre ? "#111A25" : "#fff", encre = sombre ? "#E8EDF3" : "#0D1B2A", ligne = sombre ? "#2E3D50" : "#C9D1DC";
    var st = el.style; st.display = el.hidden ? "none" : "inline-grid"; st.placeItems = "center"; st.width = st.height = "44px";
    st.padding = "0"; st.borderRadius = "50%"; st.border = "1px solid " + ligne; st.background = fond; st.color = encre;
    st.cursor = "pointer"; st.flex = "none"; st.lineHeight = "0";
    if (rond) { st.position = "fixed"; st.bottom = rond; st.insetInlineStart = "16px"; st.zIndex = "60"; st.boxShadow = "0 2px 10px rgba(0,0,0,.25)"; }
    var svg = el.querySelector("svg");
    if (svg) { svg.style.width = svg.style.height = "20px"; svg.style.fill = "none"; svg.style.stroke = "currentColor"; svg.style.strokeWidth = "2";
      svg.style.strokeLinecap = svg.style.strokeLinejoin = "round"; }
  }
  var crees = [];
  function icones(b) {
    var sombre = actuel() === "dark", l = b.querySelector(".lune"), so = b.querySelector(".soleil");
    if (l) l.style.display = sombre ? "none" : ""; if (so) so.style.display = sombre ? "" : "none";
  }
  function etiquette(b) {
    var sombre = actuel() === "dark", t = mots()[sombre ? 1 : 0];
    icones(b); crees.forEach(function (x) { habiller(x[0], x[1]); });
    b.setAttribute("aria-pressed", sombre ? "true" : "false"); b.setAttribute("aria-label", t); b.title = t;
  }
  var m = lire(); if (m) appliquer(m);
  function brancher() {
    if (lire()) appliquer(lire());   // feuilles chargées après le <head>
    var b = document.querySelector(".theme-btn");
    if (!b) {
      b = document.createElement("button"); b.type = "button"; b.className = "theme-btn ds-theme-btn"; b.innerHTML = ICONE;
      b.setAttribute("data-goatcounter-click", "bouton/theme");
      // place : [data-theme-place] si le site la donne, sinon la barre du haut (en-tête), sinon en bas de l'écran
      var en = document.querySelector("[data-theme-place]") || document.querySelector("header nav") ||
               document.querySelector("header .ds-entete-in, header > div") || document.querySelector("header, [role=banner], .barre");
      // l'en-tête ne doit pas souffrir du bouton : nom du site coupé (« Mes co… ») ou en-tête plus haut = bouton en bas de l'écran
      var tete = en && (en.closest("header, [role=banner]") || en);
      function serre() {
        var n = 0, els = tete.querySelectorAll("*");
        for (var i = 0; i < els.length; i++) if (els[i] !== b && !b.contains(els[i]) && els[i].clientWidth && els[i].scrollWidth > els[i].clientWidth + 1 && getComputedStyle(els[i]).overflowX !== "auto" && getComputedStyle(els[i]).overflowX !== "scroll") n++;
        return [n, tete.getBoundingClientRect().height];
      }
      var avant = en && serre();
      if (en) {   // juste après le bouton « Partager » s'il y en a un dans cette place, sinon à la fin
        var pt = en.querySelector(".partager, [class*=partag], [data-partager-video]");
        if (pt) pt.insertAdjacentElement("afterend", b); else en.appendChild(b);
        // 21/12/2026 (visiteur simulé de l'Immobilier : « espaces inégaux autour de Partager, 8 px / 16 px ») : dans une rangée
        // flex/grid qui a déjà un écart (gap), aucune marge en plus ; sinon la même marge que le bouton voisin (8 px par défaut)
        var ps = getComputedStyle(b.parentNode), ecart = parseFloat(ps.columnGap) || 0;
        b.style.marginInline = /flex|grid/.test(ps.display) && ecart > 0 ? "0" : (pt && parseFloat(getComputedStyle(pt).marginInlineEnd) > 0 ? getComputedStyle(pt).marginInlineEnd : "8px");
        b.style.verticalAlign = "middle"; habiller(b, "");   // sa vraie taille AVANT de mesurer
      }
      // jamais plus large que l'écran, jamais caché (menu replié du téléphone) : sinon il passe en bas de l'écran
      var r = en && b.getBoundingClientRect(), cache = en && (!r.width || !r.height || getComputedStyle(b).visibility === "hidden");
      var apres = en && serre(), gene = en && (apres[0] > avant[0] || (avant[1] > 20 && apres[1] > avant[1] + 4));   // en-tête de hauteur nulle (barre fixe dedans) : seul le texte coupé compte
      if (!en || cache || gene ||r.right > innerWidth + 1 || r.left < -1 || document.documentElement.scrollWidth > innerWidth + 1) {
        b.className += " flottant"; b.style.marginInline = "0"; document.body.appendChild(b); crees.push([b, "68px"]);
      } else crees.push([b, ""]);
    }
    b.hidden = false; etiquette(b); boutonTheme = b;
    b.addEventListener("click", function () {
      var n = actuel() === "dark" ? "light" : "dark";
      try { localStorage.setItem(K, n); } catch (e) {}
      appliquer(n); etiquette(b);
    });
  }
  function haut() {   // petit bouton rond « ↑ », visible après avoir descendu ; jamais en double
    if (document.querySelector(".vers-haut, .ds-haut")) return;
    var h = document.createElement("button"); h.type = "button"; h.className = "ds-haut"; h.hidden = true;
    h.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    h.setAttribute("aria-label", mots()[2]); h.title = mots()[2]; h.setAttribute("data-goatcounter-click", "bouton/haut");
    document.body.appendChild(h); crees.push([h, "16px"]); habiller(h, "16px");
    var calme = mm("(prefers-reduced-motion: reduce)"), vu = false;
    h.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: calme ? "auto" : "smooth" }); });
    window.addEventListener("scroll", function () { var v = window.scrollY > 700; if (v !== vu) { vu = v; h.hidden = !v; h.style.display = v ? "grid" : "none"; } }, { passive: true });
  }
  var boutonTheme = null;
  function tout() {
    brancher(); haut(); if (boutonTheme) etiquette(boutonTheme);
    // un site qui réécrit son menu par script (Hygiène, Mosquées : nav.innerHTML) efface le bouton : il est remis aussitôt
    if (window.MutationObserver) new MutationObserver(function () {
      if (boutonTheme && !boutonTheme.isConnected) { boutonTheme = null; brancher(); }
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tout); else tout();
})();
