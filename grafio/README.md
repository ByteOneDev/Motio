# Grafio — logos, photo, pixel art et mise en page

Un seul logiciel, quatre studios (comme les « personas » d'Affinity) :

- **Vecteur** : logos et illustrations nets à toutes les tailles. Plume (points et courbes),
  crayon à main levée lissé, formes, textes (polices embarquées), icônes, images. Import SVG
  découpé en éléments, **vectorisation d'une image** (un calque par forme). Calques, alignement,
  aimantation. Export PNG (fond transparent), JPEG, **SVG**, PDF.
- **Photo** : luminosité, contraste, saturation, température, teinte, vignetage, flou (réglages non
  destructifs), filtres prêts à l'emploi, pinceau (taille, dureté, opacité), gomme, pot de peinture
  avec tolérance, pipette, recadrage avec ratios (1:1, 4:3, 16:9…), rotation et miroir. Export
  JPEG, PNG, WebP.
- **Pixel art** : toile de 1×1 à 512×512 pixels, carrée ou rectangulaire. Crayon, gomme, pot de
  peinture, pipette, ligne, rectangle, ellipse (pleins ou contours), déplacement, symétrie
  horizontale et verticale, calques, palettes, import d'une image pixelisée. Export PNG agrandi
  (pixels nets) ou **SVG** (logo pixel art vectoriel).
- **Mise en page** : formats d'impression (A4, A5, A3, carte de visite, flyer…) et d'écran (post,
  story, miniature, diapositive), plusieurs pages, textes, images, formes. Export PDF multipage
  (300 ppp), PNG, JPEG, SVG.

Pour démarrer : 6 modèles de logos, 7 modèles de mise en page, 8 sprites de pixel art, 10 palettes,
et la bibliothèque partagée avec Motio (éléments graphiques, 359 icônes, fonds, styles de texte).

Fichiers : `.grafio` (un document par studio).

## Sous le capot

Vecteur et Mise en page utilisent le canevas et l'inspecteur de Motio (en « mode design », sans
le temps ni les animations) : une page est un projet Motio figé. Photo et Pixel art ont leurs
propres moteurs (`src/renderer/src/raster.ts`, testé).

## Pas encore là

- Vecteur : édition des points d'un tracé existant, opérations booléennes (union, découpe), groupes.
- Photo : calques multiples, sélections, tampon de duplication, texte.
- Mise en page : marges et colonnes, blocs de texte chaînés, PDF vectoriel (aujourd'hui : une image
  haute résolution par page, texte non sélectionnable).
- SVG : les polices ne sont pas intégrées (vectoriser le texte pour un rendu identique partout).
