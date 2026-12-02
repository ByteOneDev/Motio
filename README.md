# Suite Motio

Trois applications de bureau (macOS) qui partagent le même moteur :

| Dossier | Application | Pour quoi faire |
| --- | --- | --- |
| `.` (racine) | **Motio** | Motion design simple : tutoriels, trailers, titres animés |
| [`cutio/`](cutio/README.md) | **Cutio** | Montage vidéo simple : couper, coller, transitions, zooms, voix off, export |
| [`grafio/`](grafio/README.md) | **Grafio** | Images : logos vectoriels, retouche photo, pixel art, mise en page |

Cutio et Grafio réutilisent les sources de Motio (rendu, textes, formes, son, export, vectorisation) :
une amélioration du moteur profite aux trois.

## Contenus inclus

Tout est créé pour la suite (ou sous licence libre) et utilisable sans restriction, y compris
commercialement :

- **51 éléments graphiques** originaux (`src/renderer/src/assets/stickers.ts`) : flèches
  dessinées, bulles, badges et rubans, soulignements et annotations, décorations, cadres, visages.
  Chaque partie d'un dessin est un calque vectoriel à part, animable séparément.
- **359 icônes** en 15 catégories, avec recherche sans accents (icônes lucide, licence ISC ;
  liste et noms français dans `scripts/gen-icons.py`).
- **28 modèles animés** dans Motio (réseaux sociaux, chiffre clé, étapes, avant / après, promo,
  quiz, écran de fin, logo animé…), **18 modèles de titres** dans Cutio.
- **28 fonds** (dégradés et motifs).
- **9 musiques et 32 bruitages** générés par le synthétiseur intégré : aucun fichier, aucune
  licence.
- Grafio : **6 modèles de logos**, **7 modèles de mise en page** (carte de visite, flyer,
  affiche, post, miniature, story, invitation), **8 sprites** et **10 palettes** de pixel art.

## Démarrer

```bash
npm install
npm run dev          # Motio (Electron, rechargement à chaud)
npm run cutio:dev    # Cutio
npm run grafio:dev   # Grafio
npm run dev:web      # Motio dans le navigateur : http://localhost:5180 (cutio:web → 5181, grafio:web → 5182)
npm test             # tests des trois applications
npm run typecheck
npm run dist         # Motio.app ; cutio:dist et grafio:dist pour les deux autres
```

## Écran Projets

Au lancement, Motio affiche ses projets (comme le gestionnaire de projets de DaVinci Resolve ou
l'accueil de Premiere) : la session en cours à reprendre, des formats pour démarrer, et les projets
récents avec un aperçu qui défile au survol. Un nouveau projet est créé directement dans
`Documents/Motio`. Retour à l'écran Projets : clic sur le logo, ou `⇧⌘P`.

La bibliothèque (`library.json` et les miniatures) est rangée dans le dossier de données de
l'application ; les projets restent des fichiers `.motio` ordinaires.

## Mes assets et vectorisation

**Mes assets** (onglet Médias › Mes assets) : vos images, logos et SVG, disponibles dans tous les
projets. Ajoutez-les par le bouton ou en les glissant dans le panneau, puis cliquez (ou glissez sur
le canevas) pour les insérer.

**Chaque élément séparément** : pour animer les morceaux d'une image un par un, il faut qu'ils
soient des calques distincts.

- Un **SVG** est découpé automatiquement : un calque vectoriel par forme (ou par groupe, au choix),
  à sa place exacte, avec ses couleurs (styles CSS, dégradés ramenés à une couleur). Glisser un SVG
  sur le canevas fait la même chose.
- Une **image** (PNG, JPEG…) se **vectorise** : bouton « Vectoriser » sur l'image dans Mes assets,
  dans Médias, ou dans l'inspecteur d'un calque image (qui est alors remplacé par ses éléments, au
  même endroit et sur la même durée). Réglages : nombre de couleurs, niveau de détail, lissage,
  retrait du fond, un calque par forme ou par couleur. Survoler l'aperçu montre chaque élément.
- Option **Apparition en cascade** (fondu, pop ou dessin) : les éléments entrent l'un après l'autre.
  L'animation « Dessin » trace le contour de chaque élément puis le remplit.

La vectorisation tourne dans un Web Worker (`src/renderer/src/engine/vectorize.ts`) : réduction des
couleurs par k-moyennes, découpage en zones, suivi des contours le long des pixels, simplification
puis lissage en courbes. Tout se passe sur l'ordinateur, sans service en ligne.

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
