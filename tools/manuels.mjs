// Lecture des fiches « manuelles » découpées en morceaux (règle § 84, 11/12/2026) : voir tools/manuels.py (même format).
// Rend EXACTEMENT l'ancien contenu de donnees/manuels.json ; sans dossier donnees/manuels/, lit l'ancien fichier unique.
import { readFileSync, existsSync } from "fs";
import { join } from "path";

export function lireManuels(root) {
  const d = join(root, "donnees", "manuels"), ancien = join(root, "donnees", "manuels.json");
  if (!existsSync(join(d, "index.json"))) return existsSync(ancien) ? JSON.parse(readFileSync(ancien, "utf8")) : { fiches: [] };
  const index = JSON.parse(readFileSync(join(d, "index.json"), "utf8")), parId = new Map();
  for (let k = 0; k < (index.nb_morceaux || 16); k++) {
    const p = join(d, `fiches-${String(k).padStart(2, "0")}.json`);
    if (existsSync(p)) for (const f of JSON.parse(readFileSync(p, "utf8")).fiches || []) parId.set(f.id, f);
  }
  const { ordre = [], tailles, nb_morceaux, format, ...reste } = index;
  return { ...reste, fiches: ordre.filter(i => parId.has(i)).map(i => parId.get(i)) };
}
// morceaux réels (pour le test de taille)
export function taillesManuels(root) {
  const d = join(root, "donnees", "manuels");
  if (!existsSync(join(d, "index.json"))) return {};
  const index = JSON.parse(readFileSync(join(d, "index.json"), "utf8")), t = {};
  for (let k = 0; k < (index.nb_morceaux || 16); k++) {
    const n = `fiches-${String(k).padStart(2, "0")}.json`, p = join(d, n);
    t[n] = existsSync(p) ? readFileSync(p).length : -1;
  }
  return t;
}
