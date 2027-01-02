/* Adresse d'une fiche retirée dont l'identifiant contenait un NOM (tools/adresses.mjs, 01/01/2027) : elle n'est écrite nulle part, seule son
   empreinte est dans assets/retirees.json. Chargé par 404.html AVANT la recherche commune (404.js) : reconnue = liste la plus proche. */
(function () {
  var m = /^\/(ar\/)?fiche\/([^\/]{3,120})\/?(?:index\.html)?$/.exec(location.pathname);
  if (!m || !window.fetch || !window.crypto || !crypto.subtle || !window.TextEncoder) return;
  var l = m[1] ? "ar" : "";
  try { l = l || (/^(fr|ar)$/.test(localStorage.getItem("langue") || "") ? localStorage.getItem("langue") : ""); } catch (e) { /* stockage fermé */ }
  l = l || ((navigator.language || "").indexOf("ar") === 0 ? "ar" : "fr");
  var id; try { id = decodeURIComponent(m[2]); } catch (e) { return; }
  Promise.all([fetch("/assets/retirees.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }), crypto.subtle.digest("SHA-256", new TextEncoder().encode(id))]).then(function (x) {
    if (!x[0]) return;
    var c = Array.prototype.map.call(new Uint8Array(x[1]), function (o) { return ("0" + o.toString(16)).slice(-2); }).join("").slice(0, 12), i = x[0].h[c];
    if (i !== undefined) location.replace(x[0].d[i][l === "ar" ? 1 : 0]);
  }).catch(function () { /* 404.js continue */ });
})();
