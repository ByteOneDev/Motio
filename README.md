# Motio

Motion design simple pour tutoriels et trailers.

## Démarrer

```bash
npm install
npm run dev        # application Electron avec rechargement à chaud
npm run dev:web    # interface seule dans le navigateur : http://localhost:5180
npm test           # tests du moteur et du store
npm run typecheck
npm run build      # build de production dans out/
npm run dist       # application macOS : dist/Motio-0.1.0-arm64.dmg et dist/mac-arm64/Motio.app
```

## Écran Projets

Au lancement, Motio affiche ses projets (comme le gestionnaire de projets de DaVinci Resolve ou
l'accueil de Premiere) : la session en cours à reprendre, des formats pour démarrer, et les projets
récents avec un aperçu qui défile au survol. Un nouveau projet est créé directement dans
`Documents/Motio`. Retour à l'écran Projets : clic sur le logo, ou `⇧⌘P`.

La bibliothèque (`library.json` et les miniatures) est rangée dans le dossier de données de
l'application ; les projets restent des fichiers `.motio` ordinaires.

## Mises à jour automatiques

Motio vérifie au lancement, puis toutes les 4 heures, la dernière version publiée sur
[GitHub Releases](https://github.com/ByteOneDev/Motio/releases). Une version plus récente est
téléchargée en arrière-plan, son empreinte SHA-512 est vérifiée, puis elle s'installe au prochain
redémarrage (bouton « Redémarrer ») ou quand on quitte Motio. Désactivable depuis le pied de
l'écran Projets.

L'application n'étant pas signée par Apple, le mécanisme standard d'Electron (Squirrel.Mac) ne
peut pas être utilisé : Motio remplace lui-même son bundle `.app` (voir `src/main/updater.ts`).
Cela suppose que Motio soit installé dans un dossier inscriptible, typiquement `/Applications`
— lancé depuis l'image disque, il propose seulement d'ouvrir la page de téléchargement.

Publier une version :

```bash
npm version minor        # met à jour package.json et crée l'étiquette v0.2.0
git push --follow-tags   # le workflow « Release » construit et publie le .dmg, le .zip et latest-mac.yml
```

## Documentation (méthode BMAD)

- [Project brief](docs/project-brief.md)
- [PRD](docs/prd.md) — exigences, epics et stories
- [Architecture](docs/architecture.md)
- [Stories](docs/stories/)
