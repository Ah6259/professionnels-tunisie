"""Annuaire hébergé chez Cloudflare Pages (A.16 d'Ahmed, 12/12/2026 : Entreprises, ~880 Mo, trop grand pour GitHub Pages).

Seulement si `config.json` contient "hebergement": {"type": "cloudflare-pages", "projet": "...", "compte": "..."}.
  python tools/cloudflare_pages.py --controle            garde-fou (test qui bloque) : <= 18 000 fichiers publiés,
                                                         aucun fichier > 25 Mo (limites de Cloudflare : 20 000 et 25 Mio)
  python tools/cloudflare_pages.py --preparer _cf        copie (liens durs) des SEULS fichiers publics dans _cf/
                                                         (jamais donnees/, tools/, config.json, .github, node_modules : § 81)
  python tools/cloudflare_pages.py --test                essai sans réseau de la liste des fichiers publiés
Sans hébergement Cloudflare dans config.json : ne fait rien (code 0), les autres annuaires restent sur GitHub Pages.
"""
import json
import os
import shutil
import sys
import tempfile

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MAX_FICHIERS = 18000            # Cloudflare : 20 000 fichiers par déploiement (marge pour grandir)
MAX_OCTETS = 25 * 1000 * 1000   # Cloudflare : 25 Mio par fichier (seuil un peu plus bas)
# jamais publiés : données brutes (§ 81 : /donnees/ fermé), outils, réglages, dépôt
EXCLUS_RACINE = {"donnees", "tools", "node_modules", ".git", ".github", "config.json", "icone.json", "CLAUDE.md", "README.md",
                 "LICENSE", "CNAME", ".gitignore", ".gitattributes", "_cf", "__pycache__", "package.json", "package-lock.json"}
EXCLUS_PARTOUT = {"__pycache__", ".DS_Store", "Thumbs.db"}


def reglage(racine=RACINE):
    with open(os.path.join(racine, "config.json"), encoding="utf-8") as f:
        h = json.load(f).get("hebergement") or {}
    return h if h.get("type") == "cloudflare-pages" else None


def publies(racine=RACINE):
    """Chemins relatifs (avec /) des fichiers envoyés à Cloudflare."""
    out = []
    for nom in sorted(os.listdir(racine)):
        if nom in EXCLUS_RACINE or nom.startswith("."):
            continue
        p = os.path.join(racine, nom)
        if os.path.isfile(p):
            out.append(nom)
            continue
        for d, sous, fichiers in os.walk(p):
            sous[:] = [s for s in sous if s not in EXCLUS_PARTOUT]
            for f in fichiers:
                if f not in EXCLUS_PARTOUT:
                    out.append(os.path.relpath(os.path.join(d, f), racine).replace(os.sep, "/"))
    return out


def controle(racine=RACINE):
    liste = publies(racine)
    gros = [(r, os.path.getsize(os.path.join(racine, r))) for r in liste]
    trop = [(r, t) for r, t in gros if t > MAX_OCTETS]
    total = sum(t for _, t in gros)
    print(f"Cloudflare Pages : {len(liste)} fichiers publiés (limite {MAX_FICHIERS}), {total / 1e6:.0f} Mo, "
          f"plus gros {max((t for _, t in gros), default=0) / 1e6:.1f} Mo (limite {MAX_OCTETS / 1e6:.0f} Mo)")
    ko = []
    if len(liste) > MAX_FICHIERS:
        ko.append(f"{len(liste)} fichiers > {MAX_FICHIERS} : alléger (paquets plus gros, moins de pages) avant de publier")
    for r, t in trop:
        ko.append(f"{r} : {t / 1e6:.1f} Mo > {MAX_OCTETS / 1e6:.0f} Mo")
    for r in liste:
        if r.split("/")[0] in ("donnees", "tools") or r.endswith("config.json"):
            ko.append(f"{r} ne doit jamais être publié")
    for k in ko:
        print("ÉCHEC", k)
    return 1 if ko else 0


def preparer(dest, racine=RACINE):
    dest = os.path.abspath(dest)
    if os.path.exists(dest):
        shutil.rmtree(dest)
    for r in publies(racine):
        src, cible = os.path.join(racine, r), os.path.join(dest, r)
        os.makedirs(os.path.dirname(cible), exist_ok=True)
        try:
            os.link(src, cible)
        except OSError:
            shutil.copy2(src, cible)
    print(f"{len(publies(racine))} fichiers prêts dans {dest}")


def essai():
    with tempfile.TemporaryDirectory() as t:
        for r in ("index.html", "fiche/a/index.html", "donnees/osm.json", "tools/x.py", "config.json", ".github/w.yml",
                  "assets/__pycache__/x.pyc", "node_modules/m/i.js", "404.html", "CNAME"):
            os.makedirs(os.path.dirname(os.path.join(t, r)), exist_ok=True)
            open(os.path.join(t, r), "w", newline="\n").write("x")
        assert publies(t) == ["404.html", "fiche/a/index.html", "index.html"], publies(t)
        assert controle(t) == 0
        open(os.path.join(t, "gros.bin"), "wb").write(b"0" * (MAX_OCTETS + 1))
        assert controle(t) == 1, "fichier > 25 Mo : rouge"
        os.remove(os.path.join(t, "gros.bin"))
        preparer(os.path.join(t, "_cf"), t)
        assert sorted(os.listdir(os.path.join(t, "_cf"))) == ["404.html", "fiche", "index.html"]
        assert "_cf" not in "".join(publies(t)), "le dossier préparé n'est jamais republié"
    print("OK : cloudflare_pages (fichiers publiés, données fermées, limite 25 Mo)")
    return 0


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["--test"]:
        sys.exit(essai())
    if a[:1] == ["--preparer-github"] and len(a) == 2:
        # § 96 (20/12/2026) : mêmes fichiers publics pour GitHub Pages par Actions (jamais donnees/, tools/, config.json)
        sys.exit(preparer(a[1]) or (0 if os.path.isfile(os.path.join(a[1], "index.html")) else 1))
    if not reglage():
        print("Annuaire publié par GitHub Pages (pas d'hébergement Cloudflare dans config.json) : rien à faire.")
        sys.exit(0)
    if a[:1] == ["--preparer"] and len(a) == 2:
        sys.exit(controle() or preparer(a[1]) or 0)
    sys.exit(controle())
