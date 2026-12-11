// Règle commune § 82.9 (Ahmed, 11/12/2026) : une ADRESSE EXACTE suffit pour publier une fiche (le téléphone n'est pas obligatoire ;
// bouton « Appeler » seulement s'il y a un numéro). Sans téléphone NI adresse exacte (ville ou gouvernorat seuls, code postal seul) :
// pas de fiche. Partagé par construire.mjs (publication) et test_site.mjs (test qui bloque). Vaut pour OSM, CNAM, INNORPI, Ordres…
const net = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه")
  .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();
// lieux = noms qui ne font PAS une adresse à eux seuls (ville, délégation, gouvernorat FR / AR)
export function adresseExacte(adresse, lieux = []) {
  let a = " " + net(adresse) + " ";
  for (const l of [...lieux, "tunisie", "tunisia", "تونس", "الجمهورية التونسية"].map(net).filter(Boolean).sort((x, y) => y.length - x.length))
    a = a.split(" " + l + " ").join(" ");
  // rue numérotée (« rue 4853 », « نهج 12 », « route de Gabès km 4 ») : une adresse exacte, même courte
  if (/(^| )(rue|avenue|av|route|rte|km|cite|impasse|nahj|نهج|شارع|طريق|زنقة|حي|عمارة|immeuble|imm)( |$)/.test(a) && /\d/.test(a)) return true;
  a = a.replace(/\b\d{4}\b/g, " ").replace(/\s+/g, " ").trim();   // code postal seul : pas une adresse
  return a.replace(/ /g, "").length >= 4;
}
