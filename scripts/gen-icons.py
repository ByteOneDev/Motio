import os, sys
ROOT = sys.argv[1]
ICONDIR = os.path.join(ROOT, 'node_modules/lucide-react/dist/esm/icons')
CATS = [
 ('interface', 'Interface', '''mouse-pointer-2:Curseur mouse-pointer-click:Clic pointer:Main keyboard:Clavier check:Coche circle-check:Validé x:Croix circle-x:Refusé circle-alert:Attention triangle-alert:Danger info:Info circle-help:Question settings:Réglages search:Recherche lock:Cadenas lock-open:Déverrouillé eye:Voir eye-off:Masquer bell:Cloche house:Accueil menu:Menu plus:Plus minus:Moins circle-plus:Ajouter trash-2:Supprimer pencil:Modifier copy:Copier clipboard:Presse-papiers link:Lien share-2:Partager log-in:Connexion log-out:Déconnexion refresh-cw:Actualiser rotate-ccw:Annuler toggle-right:Interrupteur sliders-horizontal:Curseurs filter:Filtre list:Liste layout-grid:Grille maximize:Plein écran zoom-in:Zoom ellipsis:Plus d’options bookmark:Favori flag:Drapeau tag:Étiquette'''),
 ('arrows', 'Flèches', '''arrow-big-down:Grosse flèche arrow-right:Flèche droite arrow-left:Flèche gauche arrow-up:Flèche haut arrow-down:Flèche bas arrow-up-right:Flèche diagonale arrow-big-right:Grosse flèche droite arrow-big-up:Grosse flèche haut chevron-right:Chevron chevrons-right:Double chevron circle-arrow-right:Flèche ronde corner-down-right:Renvoi move:Déplacer repeat:Répéter shuffle:Mélanger undo-2:Retour redo-2:Rétablir trending-up:Hausse trending-down:Baisse external-link:Lien externe download:Télécharger upload:Envoyer'''),
 ('communication', 'Communication', '''message-circle:Message message-square:Commentaire messages-square:Discussion mail:E-mail send:Envoyer phone:Téléphone at-sign:Arobase megaphone:Mégaphone radio:Radio rss:Flux inbox:Boîte de réception reply:Répondre quote:Citation languages:Langues'''),
 ('media', 'Médias', '''play:Lecture pause:Pause circle-play:Bouton lecture square:Stop skip-forward:Suivant skip-back:Précédent rewind:Retour rapide fast-forward:Avance rapide camera:Photo video:Vidéo film:Film clapperboard:Clap image:Image images:Galerie mic:Micro volume-2:Son volume-x:Muet music:Musique headphones:Casque radio-tower:Diffusion tv:Télévision youtube:Chaîne vidéo podcast:Podcast aperture:Objectif'''),
 ('tech', 'Tech & code', '''code:Code terminal:Terminal monitor:Écran laptop:Ordinateur smartphone:Mobile tablet:Tablette cpu:Processeur database:Base de données server:Serveur cloud:Nuage wifi:Wi-Fi bluetooth:Bluetooth usb:USB hard-drive:Disque battery-full:Batterie plug:Prise git-branch:Branche git-merge:Fusion git-pull-request:Pull request bug:Bug braces:Accolades binary:Binaire cable:Câble router:Routeur network:Réseau globe:Web qr-code:QR code fingerprint:Empreinte shield:Bouclier shield-check:Sécurisé key:Clé bot:Robot brain:Cerveau gamepad-2:Manette mouse:Souris printer:Imprimante'''),
 ('files', 'Fichiers & bureau', '''folder:Dossier folder-open:Dossier ouvert file:Fichier file-text:Document file-code:Fichier de code file-image:Fichier image file-video:Fichier vidéo file-audio:Fichier audio files:Fichiers archive:Archive save:Enregistrer book-open:Livre ouvert book:Livre notebook-pen:Carnet clipboard-list:Liste de tâches calendar:Agenda calendar-check:Rendez-vous clock:Horloge timer:Minuteur hourglass:Sablier alarm-clock:Réveil briefcase:Mallette paperclip:Trombone pen-tool:Plume pencil-ruler:Crayon et règle presentation:Présentation chart-bar:Graphique barres chart-pie:Camembert chart-line:Courbe table:Tableau calculator:Calculatrice'''),
 ('business', 'Commerce', '''shopping-cart:Panier shopping-bag:Sac credit-card:Carte bancaire wallet:Portefeuille banknote:Billet coins:Pièces piggy-bank:Tirelire receipt:Reçu store:Boutique package:Colis truck:Livraison badge-percent:Promotion badge-check:Certifié gift:Cadeau ticket:Ticket handshake:Partenariat target:Objectif crown:Couronne gem:Diamant award:Récompense trophy:Trophée medal:Médaille rocket:Fusée'''),
 ('people', 'Personnes', '''user:Personne users:Équipe user-plus:Ajouter une personne user-check:Personne validée circle-user:Profil contact:Contact baby:Bébé smile:Sourire laugh:Rire frown:Triste meh:Bof annoyed:Agacé angry:Colère party-popper:Fête hand:Main levée hand-metal:Rock thumbs-up:J’aime thumbs-down:Je n’aime pas heart:Cœur heart-handshake:Entraide accessibility:Accessibilité person-standing:Silhouette'''),
 ('nature', 'Nature & météo', '''sun:Soleil moon:Lune cloud-rain:Pluie cloud-snow:Neige cloud-lightning:Orage snowflake:Flocon wind:Vent umbrella:Parapluie thermometer:Thermomètre rainbow:Arc-en-ciel sunrise:Lever de soleil flame:Tendance droplet:Goutte leaf:Feuille tree-pine:Sapin trees:Forêt flower:Fleur sprout:Pousse mountain:Montagne waves:Vagues earth:Terre bird:Oiseau cat:Chat dog:Chien fish:Poisson rabbit:Lapin bug-play:Insecte paw-print:Empreinte'''),
 ('objects', 'Objets', '''lightbulb:Idée sparkles:Étincelles star:Étoile zap:Éclair gift:Cadeau key-round:Clé ronde scissors:Ciseaux brush:Pinceau palette:Palette paintbrush:Brosse wrench:Clé à molette hammer:Marteau magnet:Aimant glasses:Lunettes shirt:Tee-shirt watch:Montre lamp:Lampe sofa:Canapé bed:Lit bath:Bain armchair:Fauteuil door-open:Porte key-square:Badge d’accès anchor:Ancre compass:Boussole map:Carte map-pin:Lieu navigation:Navigation flashlight:Lampe torche backpack:Sac à dos'''),
 ('transport', 'Transport & voyage', '''car:Voiture bus:Bus train-front:Train plane:Avion ship:Bateau bike:Vélo truck:Camion fuel:Carburant parking-meter:Parcmètre luggage:Bagage tent:Camping hotel:Hôtel building-2:Immeuble landmark:Monument castle:Château church:Église school:École hospital:Hôpital factory:Usine'''),
 ('leisure', 'Loisirs & sport', '''trophy:Trophée dumbbell:Haltère volleyball:Ballon bike:Vélo footprints:Pas puzzle:Puzzle dice-5:Dé gamepad:Jeu vidéo joystick:Joystick swords:Épées crown:Couronne ghost:Fantôme skull:Tête de mort wand-sparkles:Baguette magique drama:Théâtre guitar:Guitare piano:Piano drum:Batterie popcorn:Pop-corn ferris-wheel:Grande roue'''),
 ('food', 'Cuisine', '''coffee:Café cup-soda:Soda wine:Vin beer:Bière pizza:Pizza sandwich:Sandwich cake:Gâteau cookie:Biscuit ice-cream-cone:Glace apple:Pomme cherry:Cerises carrot:Carotte croissant:Croissant egg:Œuf utensils:Couverts chef-hat:Toque soup:Soupe'''),
 ('education', 'Éducation & science', '''graduation-cap:Diplôme school:École library:Bibliothèque book-marked:Manuel notebook:Cahier pen:Stylo highlighter:Surligneur sigma:Somme pi:Pi percent:Pourcentage flask-conical:Fiole atom:Atome microscope:Microscope telescope:Télescope dna:ADN orbit:Orbite lightbulb-off:Idée éteinte puzzle:Énigme'''),
 ('symbols', 'Formes & symboles', '''circle:Cercle square:Carré triangle:Triangle hexagon:Hexagone octagon:Octogone diamond:Losange pentagon:Pentagone heart:Cœur star:Étoile shapes:Formes infinity:Infini hash:Dièse asterisk:Astérisque copyright:Copyright badge:Pastille circle-dot:Point cible crosshair:Viseur bolt:Boulon recycle:Recyclage biohazard:Danger biologique radiation:Radiation ban:Interdit'''),
]
seen = {}
order = []
missing = []
for cid, clabel, items in CATS:
    for tok in items.split(' '):
        if not tok: continue
    # labels may contain spaces -> parse differently
import re
entries = []
for cid, clabel, items in CATS:
    for m in re.finditer(r'([a-z0-9-]+):(.+?)(?=\s+[a-z0-9-]+:|$)', items.strip()):
        iid, label = m.group(1), m.group(2).strip()
        if not os.path.exists(os.path.join(ICONDIR, iid + '.mjs')):
            missing.append(iid); continue
        if iid in seen: continue
        seen[iid] = True
        src = open(os.path.join(ICONDIR, iid + '.mjs')).read()
        target = iid
        if '__iconData' not in src:
            m2 = re.search(r"from '\./([a-z0-9-]+)\.mjs'", src)
            target = m2.group(1)
        entries.append((iid, label, cid, target))
print('missing:', missing, file=sys.stderr)
print('count:', len(entries), file=sys.stderr)
var = lambda i: 'i_' + i.replace('-', '_')
out = ['// Pictogrammes de la bibliothèque : tracés des icônes lucide (licence ISC, lucide.dev).',
       '// Chaque icône est dessinée au trait sur une grille de 24 × 24.',
       '// Fichier généré par scripts/gen-icons.py (liste choisie, catégories et noms français) : python3 scripts/gen-icons.py .']
for iid, _, _, target in entries:
    out.append(f"import {{ __iconData as {var(iid)} }} from 'lucide-react/dist/esm/icons/{target}.mjs'")
out.append('''
export type IconNode = [string, Record<string, string>][]

export interface IconDef {
  id: string
  label: string
  category: string
  node: IconNode
}

/** Catégories, dans l'ordre d'affichage de la bibliothèque. */
export const ICON_CATEGORIES: { id: string; label: string }[] = [''')
for cid, clabel, _ in CATS:
    out.append(f"  {{ id: '{cid}', label: '{clabel}' }},")
out.append(']\n\nexport const ICONS: IconDef[] = [')
for iid, label, cid, _t in entries:
    l = label.replace("'", "’")
    out.append(f"  {{ id: '{iid}', label: '{l}', category: '{cid}', node: {var(iid)}.node }},")
out.append(''']

const BY_ID = new Map(ICONS.map((i) => [i.id, i]))

export function findIcon(id: string): IconDef | undefined {
  return BY_ID.get(id)
}

/** Recherche sans accents ni majuscules, sur le nom français et l'identifiant anglais. */
export function searchIcons(query: string): IconDef[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase()
  const q = fold(query.trim())
  if (!q) return ICONS
  return ICONS.filter((i) => fold(i.label).includes(q) || i.id.includes(q))
}
''')
open(os.path.join(ROOT, 'src/renderer/src/model/icons.ts'), 'w').write('\n'.join(out))
