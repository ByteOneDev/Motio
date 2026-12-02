# Cutio — montage vidéo simple

Pour monter vite un tutoriel ou une vidéo à envoyer : l'essentiel, sans la complexité des logiciels
professionnels. Quatre pages, comme dans DaVinci Resolve :

- **Médias** (dérushage) : importer des vidéos, images et sons ; visionner un rush, marquer le bon
  passage (I / O) et l'envoyer au montage (à la fin, à la tête de lecture, ou en incrustation).
- **Montage** : piste vidéo magnétique (les clips s'enchaînent sans trou), titres, incrustations,
  musique, voix. Couper (S ou ⌘B), supprimer (la suite se resserre), copier / couper / coller,
  dupliquer, raccourcir par les bords, réordonner en glissant. Transitions sur chaque coupe (fondu
  enchaîné, fondu au noir, glissement, zoom, volet, flou). **Zooms** faciles : un clic pour en
  ajouter un, un clic sur l'image pour choisir son centre. Modèles de titres.
  Onglet **Éléments** : flèches, bulles, badges, soulignements… posés en incrustation.
- **Son** : musiques et bruitages libres de droits, enregistrement de voix off (avec lecture du
  montage pendant la prise), mixage par piste.
- **Export** : tout le montage ou un extrait (points I / O), 720p, 1080p ou 1440p, MP4 (H.264) ou
  WebM, trois niveaux de qualité.

Fichiers : `.cutio` (les vidéos restent à leur place sur le disque, seul leur chemin est enregistré).

## Sous le capot

Le montage (`src/renderer/src/model.ts`) est compilé en projet Motio : la lecture, le mixage du son
et l'encodeur sont ceux de Motio. Chaque clip reçoit sa propre ressource, ce qui permet à deux
morceaux du même rush de se chevaucher pendant une transition.

## Pas encore là

- Vitesse des clips (ralenti, accéléré), détacher le son d'une vidéo, plusieurs pistes vidéo libres.
- Export 4K : même code, seulement plus lent et plus gourmand en mémoire. À activer plus tard.
- Écran d'accueil des projets et mises à jour automatiques (déjà en place dans Motio, à brancher).
