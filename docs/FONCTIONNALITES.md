# Fonctionnalités de Milanote, et où en est Notak

La liste de travail de Notak : chaque fonctionnalité de Milanote, relevée dans son code (types d'éléments,
outils, raccourcis, en-tête, partage), avec son état chez nous. On la met à jour à chaque passe : une ligne
change d'état dans le même commit que le code qui la fait avancer. Le détail des écarts est dans `docs/ecarts/`.

**États.** ✅ fait, comme chez Milanote · 🟡 en partie (la colonne « Reste » dit quoi) · ⬜ absent ·
➖ écarté volontairement (choix de Notak, écrit dans `docs/SPEC.md`).

Le décompte en tête de chaque partie compte ✅ pour 1 et 🟡 pour ½, sans les lignes ➖.

## Avancement

| Partie | Fait | En partie | Absent | Avancement |
|---|---|---|---|---|
| 1. Toile | 31 | 0 | 0 | 100 % |
| 2. Création | 16 | 1 | 0 | 97 % |
| 3. Note et texte | 36 | 1 | 1 | 96 % |
| 4. Colonne | 13 | 0 | 0 | 100 % |
| 5. Tableau imbriqué | 13 | 1 | 0 | 96 % |
| 6. Lien | 15 | 1 | 0 | 97 % |
| 7. Image | 19 | 0 | 0 | 100 % |
| 8. Liste de tâches | 21 | 0 | 0 | 100 % |
| 9. Ligne | 19 | 1 | 0 | 98 % |
| 10. Autres éléments | 16 | 2 | 1 | 89 % |
| 11. Commun aux éléments | 12 | 0 | 0 | 100 % |
| 12. Organiser | 16 | 0 | 0 | 100 % |
| 13. Naviguer | 13 | 1 | 0 | 96 % |
| 14. À plusieurs | 26 | 0 | 0 | 100 % |
| 15. Habillage | 17 | 0 | 0 | 100 % |
| 16. Exporter, importer | 8 | 1 | 0 | 94 % |
| 17. Plateformes | 7 | 2 | 0 | 89 % |
| 18. Carte mentale | 62 | 10 | 0 | 93 % |
| 19. Document à blocs | 29 | 1 | 0 | 98 % |
| **Total** | **389** | **22** | **2** | **97 %** |

Le compte se refait par `bun scripts/avancement.ts`, qui réécrit ce tableau.

---

## 1. Toile

| Fonctionnalité | État | Reste |
|---|---|---|
| Toile infinie, défilement à la molette et au trackpad | ✅ | |
| Attraper la toile (Espace + glisser, bouton du milieu) | ✅ | |
| Zoom molette et pincement, lissé, effleurement corrigé, inertie filtrée | ✅ | |
| Cmd+plus, Cmd+moins, Cmd+0 | ✅ | |
| Crans de zoom et Ajuster | ✅ | |
| Zoom de 2 à 800 % | ✅ | Le tableau et la carte vont de 2 à 800 % (avant : 40 à 300 % pour le tableau, 10 à 500 % pour la carte) ; le tableau dézoome plus bas si son contenu l'exige. Crans du clavier : 1,2 / 1,5 / 2 / 3 / 4 / 6 / 8 au-dessus de 100 %, quatre focales jusqu'à 40 %, puis 25 / 15 / 10 / 5 / 2 %. Curseur du panneau « Vue » en logarithme. |
| Mini-carte | ✅ | En bas à droite du tableau et de la carte (au-dessus du zoom) : le contenu en formes grises, la vue en cadre bleu. Un clic y centre la vue, tirer le cadre la promène. Réglage « Mini-carte » (Réglages › Toile, et panneau « Vue ») : En mouvement (par défaut, elle paraît quand la vue bouge vraiment et s'efface 1,5 s après), Toujours, Jamais. |
| Plein écran d'un élément (image, fichier, document, croquis) par adresse `/t/<tableau>/e/<élément>` | ✅ | Le retour du navigateur le referme ; l'adresse l'ouvre et le choisit ; Espace referme l'image ou le fichier. |
| Vue tenue près du contenu (au-delà dans les quatre sens, jusqu'à n'en garder qu'un tiers), résistance et retour en ressort, recentrage en dézoomant, « Recentrer » quand plus rien n'est en vue | ✅ | Notak s'écarte de Milanote, borné au coin haut-gauche (50 × 40 UG) : au téléphone, l'en-tête couvrait cette marge et la toile semblait bloquée. |
| Grille de points | ✅ | |
| Tailles de grille 8, 9, 10 px (Cmd+Maj+, et .) | ✅ | Réglage « Grille » (Cmd+,) ; le texte garde sa taille. |
| Clic, Maj+clic, Cmd+clic, clic droit qui choisit | ✅ | |
| Clic dans une sélection multiple qui la réduit au relâchement | ✅ | |
| Lasso, posé au relâchement | ✅ | Trait gris #8d929a, fond noir à 5 %. |
| Lasso qui prend une ligne par son trait | ✅ | |
| Cmd+A (dans la colonne active aussi) | ✅ | |
| Échap désélectionne | ✅ | |
| Glisser au pixel, soulèvement, inclinaison, dépose animée | ✅ | |
| Échap annule un glisser | ✅ | |
| Maj verrouille l'axe | ✅ | |
| Flèches : déplacer d'une UG (Maj : plus loin) | ✅ | |
| Redimensionner un élément (largeur, double-clic sur la poignée) | ✅ | La largeur suit le pointeur sans arrondi et rejoint la grille en douceur au relâchement. Planchers de Milanote : 4 pour image, fichier, nuancier, croquis, dessin ; 17 pour note, lien sans aperçu, lieu sans carte. |
| Hauteur bornée par la poignée (note, lien) | ✅ | |
| Redimensionner un groupe | ✅ | Une échelle par axe ; une poignée sur chaque élément choisi ; en fin de geste les éléments rejoignent la grille l'un après l'autre (30 % par image, 500 ms en tout), un zoom pendant le geste l'annule. |
| Pas de poignée de taille sur une liste de tâches, un tableau, un document, un clone | ✅ | `redimensionnable: false` dans le registre. |
| Proportions gardées pour les médias, Cmd pour les libérer, Échap pendant le geste | ✅ | |
| Collisions : ce qui grandit pousse ses voisins du dessous | ✅ | Édition, Cmd+Entrée, colonne qui reçoit ou perd un élément, note bornée qui se replie, lignes horizontales libres. |
| Entrer dans un tableau en le survolant pendant un glisser (700 ms puis 300 ms de clignement, 400 ms ensuite) | ✅ | |
| Curseurs adaptés (main, redimensionner, texte) | ✅ |  |
| Poignée de taille constante quel que soit le zoom, visible au survol | ✅ | |
| Défilement automatique au bord pendant un glisser ou un lasso | ✅ | |

## 2. Création

| Fonctionnalité | État | Reste |
|---|---|---|
| Barre de gauche dans l'ordre de Milanote, tiroir « Plus » | ✅ | D'une liste à l'autre (création, sélection, écriture) la barre glisse à ressort (raideur 300, amortissement 30). Reste : le délai de 100 ms avant de recomposer. |
| Glisser un outil sur la toile, fantôme et prise | ✅ | |
| Glisser un outil dans une colonne ou sur un tableau | ✅ | |
| Clic sur un outil : rebond et bulle d'aide | ✅ | |
| Double-clic sur le vide | ✅ | Un réglage (Cmd+,) ; il crée une note par défaut. |
| Cmd+Entrée : l'élément suivant (dessous, à droite, dans la colonne) | ✅ | |
| Note vide qui invite à écrire | ✅ | |
| Conversions en tapant : adresse → lien, `[] ` → tâches | ✅ | |
| Conversion d'un code couleur en nuancier | ✅ | Un « #rrggbb » collé devient un nuancier. |
| Coller des éléments copiés, décalés de 2 UG | ✅ | |
| Coller du texte, une adresse, une image hors édition | ✅ | La note collée s'ouvre en édition. |
| Déposer des images depuis le Finder | ✅ | |
| Déposer un fichier quelconque, plusieurs adresses, dans une colonne | ✅ |  |
| Non triés : bac latéral, Cmd+\, Alt+` | ✅ | |
| Tailles et couleurs de départ de chaque type | ✅ | |
| Modèles de tableaux | ✅ | Dix modèles, choisis avec un aperçu. |
| Sons et vibration à la création | ➖ | Pas de sons repris (salle blanche). |
| Création depuis le téléphone (notes rapides, partage vers Notak) | 🟡 | Notes rapides ; partage sur Android et Chrome ; sur iPhone, un Raccourci et un jeton personnel (page /envoyer), à essayer sur un vrai iPhone. |

## 3. Note et texte

| Fonctionnalité | État | Reste |
|---|---|---|
| Proportions : 34 UG, 58 px d'une ligne, marges 24 / 20 / 14 | ✅ | |
| Couleurs de fond, texte clair ou sombre selon le fond | ✅ | |
| Variante transparente, liseré au survol ; outil Titre | ✅ | |
| Clic sur une note choisie : édition au point cliqué | ✅ | |
| Entrée, Échap, clic ailleurs | ✅ | |
| Retour arrière dans une note vide : corbeille | ✅ | |
| Texte envoyé pendant l'écriture, un seul pas d'annulation | ✅ | |
| Texte écrit à plusieurs en même temps (curseurs dans la note) | ✅ | Notes et listes de tâches, titre de la liste compris. |
| Hauteur bornée, voile, étendue en édition | ✅ | |
| Styles : grand titre, titre, texte, petit texte, citation, code | ✅ | |
| Encadré à icône | ✅ |  |
| Gras, italique, barré, souligné, code en ligne, lien | ✅ | |
| Puces, liste numérotée | ✅ | |
| Retraits du texte (Tab, retrait + et −) | ✅ |  |
| Centrer | ✅ | |
| Couleurs du texte et surlignages, exclusifs | ✅ | |
| Menu d'insertion (émoji, séparateur, lien vers un tableau, mention) | ✅ | Émoji, séparateur ; « @ » et « [[ » en tapant. |
| Commentaire dans le texte | ✅ | Bouton « Commenter » ou ⌘⌥M sur un passage ; le fil s'affiche en marge. |
| Raccourcis de mise en forme de Milanote | ✅ |  |
| Markdown tapé : `*gras*`, `_italique_`, `~barré~`, `==surligné==`, `[t](url)`, `# `, `> `, `---` | ✅ | |
| Collage : tableau HTML en table, lignes à cases en tâches | ✅ |  |
| Adresse collée laissée en texte repéré | ✅ |  |
| Barre de couleur en haut de la note | ✅ |  |
| Couleur libre (hexadécimal), couleurs suggérées du tableau | ✅ |  |
| Couleur de texte propre à la note | ✅ |  |
| Légende sous la note | ✅ | Bouton « Légende » de « ••• » : ajoute ou retire la légende. |
| Paires fond + texte déjà employées, couleur du texte sous la grille du fond | ✅ | Remplace l'outil « Texte » de « ••• ». |
| Lien cliquable hors édition | ✅ | |
| Lecture seule : rien ne s'édite | ✅ | |
| Barre de mise en forme | ✅ | Posée sur la note, pas dans la barre de gauche (choix). |
| Mention d'une personne (@) | ✅ |  |
| Lien vers un tableau dans le texte | ✅ |  |
| Légende riche dans la carte (gras, lien, centrer) | ✅ | Texte riche avec sa barre dans la barre de gauche ; le texte brut d'avant se lit comme un texte riche. Les autres éléments à légende (image, lien) gardent un texte brut. |
| Extraction d'un passage en note (icône à tirer, Alt copie) | ✅ | Sur le tableau ou dans une colonne. |
| Aperçu de couleur dans le texte, note qui n'est qu'une couleur → nuancier | 🟡 | Nuancier : fait (Entrée et sortie de l'édition). Aperçu : pendant l'écriture seulement, la pastille ne se tire pas sur la toile. |
| Suggestion « Convertir cette note en page ? » sur une note longue | ✅ | |
| Sélecteur d'émojis complet pour l'encadré et le menu d'insertion | ⬜ | L'icône de l'encadré défile parmi 8 ; le menu d'insertion n'a que 32 émojis. |
| Commentaire sur un passage : fil ouvert au clic hors édition | ✅ | |

## 4. Colonne

| Fonctionnalité | État | Reste |
|---|---|---|
| Largeur 34 UG au minimum, hauteur de 15 UG vide | ✅ | |
| Titre centré, 100 caractères, vide refusé, clic sur le titre d'une colonne choisie | ✅ | Titre initial vide avec une invite pâle ; Maj+Entrée passe à la ligne ; collage en texte brut. |
| Compteur sous le titre (« Vide » si rien), double-clic ou Alt+Entrée pour ajouter une note | ✅ | |
| Replier, déposer sur une colonne repliée | ✅ | |
| Ranger, sortir, réordonner par glisser, empreinte jusqu'au dépôt | ✅ | |
| Flèches et Cmd+A dans la colonne | ✅ | |
| Couleurs : dix teintes, fond libre (couleur personnalisée), couleurs déjà employées sur le tableau | ✅ | Le texte passe en blanc sur un fond sombre. |
| Raccourci de création ⌃⌘G (Ctrl+Alt+G), affiché dans l'infobulle de l'outil | ✅ | |
| Grouper la sélection en colonne (deux éléments au moins, colonne centrée, lignes attachées à la corbeille) | ✅ | |
| Convertir en tableau | ✅ | Les cartes entrent dans les non triés du tableau neuf, dans l'ordre de la colonne ; les lignes qui les relient ne suivent pas. |
| Supprimer emporte le contenu | ✅ | |
| Hauteur réglable, hauteur bornée d'un élément rangé | ✅ |  |
| Ligne horizontale entre deux colonnes alignées | ✅ |  |

## 5. Tableau imbriqué

| Fonctionnalité | État | Reste |
|---|---|---|
| Icône de 72 px, titre dessous, composition par type | ✅ | |
| Double-clic ouvre, Cmd+double-clic dans un onglet, Espace ouvre | ✅ | |
| Bulle « double-cliquer pour ouvrir » | ✅ | |
| Renommer par un clic sur le titre d'un tableau choisi | ✅ | |
| Couleur modifiable | ✅ | |
| Déposer sur un tableau pour l'y envoyer | ✅ | |
| Survol pendant un glisser : l'icône grossit, s'assombrit, clignote avant d'entrer | ✅ | |
| Icône (recherche par mot dans un catalogue de plus de 200 icônes, en français et en anglais) ou image à la place de l'initiale | ✅ | Le catalogue est tiré du jeu Tabler (MIT), pas de Milanote. |
| Couleur personnalisée, couleur du glyphe, paires de couleurs et couleurs déjà employées | ✅ | Le fond libre est celui de la carte, pas du tableau. |
| Pastille d'activité : « Nouveau » ou le nombre de changements depuis la dernière visite | 🟡 | Calculée sur cet appareil (empreinte de chaque élément, 400 au plus, 30 tableaux), pas par personne ni par le serveur ; « Nouveau » pour un tableau posé par un autre depuis moins de 14 jours et jamais ouvert ici. |
| Raccourci de création ⌃⌘B (Ctrl+Alt+B), affiché dans l'infobulle de l'outil | ✅ | |
| Disposition en ligne dans une colonne | ✅ |  |
| Raccourci vers un tableau (le même tableau à deux endroits) | ✅ |  |
| Un tableau supprimé part à la corbeille, restaurable | ✅ | |

## 6. Lien

| Fonctionnalité | État | Reste |
|---|---|---|
| Champ d'adresse, adresse invalide signalée | ✅ | Une ligne à icône d'état ; l'adresse se lit en quittant le champ ; échec : message gris 2 s puis adresse modifiable. |
| Aperçu : image, favicon, domaine, titre, description | ✅ | |
| Image d'aperçu à ses proportions | ✅ | Taille lue à la page ou au chargement, hauteur calée sur la grille, largeur plafonnée à la taille d'origine ; double-clic sur la poignée y revient. |
| Titre modifiable, légende | ✅ | |
| Ouvrir (en-tête, titre), copier l'adresse | ✅ | Double-clic sur l'aperçu en média seul : ouvre l'adresse. |
| Ajouter / Remplacer l'image d'aperçu (menu, dépôt d'une image sur l'aperçu) | 🟡 | Voile « Remplacer l'image » au survol d'un dépôt absent ; image déposée seulement (pas un élément image). |
| Taper un caractère sur un lien choisi : ouvre la légende | ✅ | |
| Fichier `.url` / `.webloc` déposé, adresse d'un tableau Notak collée | ✅ | Lien ; raccourci vers le tableau. |
| Retour à l'aperçu en fin de lecture (YouTube, Vimeo) ; bloqueur pendant le glisser ; aperçu seul en présentation | ✅ | |
| Hauteur bornée | ✅ | |
| Lecteurs intégrés (vidéo, audio, carte, contenus riches) | ✅ |  |
| Réglages d'affichage : aperçu, infos du lien (média seul), légende | ✅ | Légende en texte brut (pas de texte riche). |
| Lecture auto et en boucle d'une vidéo | ✅ |  |
| Adresse d'image changée en image | ✅ | Tout de suite, par rapatriement du fichier (route `/api/fichiers/rapatrier`) ; l'aperçu, s'il arrive avant, gagne. |
| Outils Vidéo, Audio et Carte dans le tiroir | ✅ |  |
| Message d'échec selon la cause | ✅ |  |

## 7. Image

| Fonctionnalité | État | Reste |
|---|---|---|
| Largeur de départ tirée de l'image, 4 UG au minimum | ✅ | |
| Visionneuse plein écran (double-clic, Espace, Entrée) | ✅ | Voile à 70 %, barre sombre (Dessiner, Modifier, Fond, précédente, suivante, ouvrir, télécharger), zoom de 1 à 4, flèches ; tant que l'image part, barre de 4 px et « Envoi de l'image… » dans la fenêtre. L'image telle que la toile la montre (recadrée, tournée, son dessin), la légende dessous comme dans sa carte : de sa largeur, sur le fond des cartes du thème, jamais sur la barre, défilante au-delà de la moitié de la fenêtre. |
| Carte blanche, légende dedans (12 px, retrait de 24 px), masquée sous 8 UG | ✅ | Légende en texte brut, sans mise en forme. |
| Image rognée sur la grille (jamais étirée), carte 2 px plus petite que la grille | ✅ | « Rogner l'image sur la grille de points » décoche pour garder les proportions exactes. |
| Frappe directe sur une image choisie = début de sa légende ; Entrée l'ouvre | ✅ | → Notak : la légende aussi au clic droit (Ajouter, Modifier, Retirer la légende), et au doigt par l'appui long et le « ••• » des gestes rapides ; l'infobulle de la tuile « Légende » apprend la frappe directe. |
| Outil Transparent, Dessiner dessus, Légende après l'arrangement | ✅ | Pivoter, Recadrer, Détourer restent dans « ••• ». |
| Télécharger l'image d'origine, Remplacer l'image | ✅ | Comme tout téléchargement de la toile (`telecharger.ts`) : dans l'app de Mac, le fichier va dans Téléchargements, annoncé avec « Afficher dans le Finder » (même par-dessus la visionneuse) ; sur iPhone et iPad, la feuille de partage ; plusieurs images partent l'une après l'autre. |
| Pivoter vers la gauche, miroirs horizontal et vertical (à l'écran, après le quart de tour) | ✅ | |
| Redimensionner avec Cmd : cadrage libre (4 × 4 UG au moins, l'image recouvre le cadre), double-clic sur la poignée qui le retire | ✅ | |
| Palette de l'image (dix couleurs dominantes) dans les couleurs suggérées | ✅ | Lue à l'arrivée d'une image ; les images déjà posées n'en ont pas. |
| Ombre selon la transparence | ✅ |  |
| Miniature et roue pendant l'envoi | ✅ | → Notak : jusqu'à la version nette, pas seulement l'envoi. La carte garde l'aperçu de l'appareil, passé, jusqu'à ce que la copie du serveur soit décodée ; une copie qu'on n'a pas encore entière reste cachée (le serveur les fait en JPEG progressif, qui se peindrait par pavés). Un anneau sur une pastille sombre, à taille fixe quel que soit le zoom, dit la part envoyée, puis tourne le temps de la copie ; un collaborateur le voit aussi. Il ne paraît qu'au-delà de 250 ms, et l'image n'arrive en fondu qu'après une attente : une image du cache se montre telle quelle. La visionneuse s'ouvre, et passe d'une image à l'autre, sur la copie de sa carte, avec l'anneau, le temps que la grande arrive et la remplace en fondu ; jamais l'image d'avant sous la nouvelle légende. |
| Tailles adaptées à l'affichage (400, 800, 1600 px) | ✅ |  |
| Hauteur calée sur la grille | ✅ |  |
| Recadrer, pivoter, détourer | ✅ | Détourer retire un fond uni, avec une tolérance ; l'original se rétablit. |
| Dessiner sur l'image (annotation, Maj+D) | ✅ |  |
| Remplacer en déposant une autre image dessus : filet puis voile « Remplacer l'image » après 500 ms | ✅ | Lâchée avant 500 ms, c'est une image de plus. |
| Image cassée signalée | ✅ | |
| Outil Image : le clic ouvre le panneau d'images, le glisser rebondit et la bulle invite à cliquer ; outil Envoyer : panneau d'envoi | ✅ | |

## 8. Liste de tâches

| Fonctionnalité | État | Reste |
|---|---|---|
| Cocher hors édition, Maj+clic coche les sous-tâches | ✅ | |
| Tâche faite grisée | ✅ | |
| Entrée, Tab, Maj+Tab, six niveaux | ✅ | |
| Retour arrière : fusion avec la tâche d'avant | ✅ | |
| Liste vidée à la corbeille au retour arrière | ✅ | |
| Titre facultatif ; première tâche vide changée en titre, `[] ` du titre en tâche | ✅ | |
| Corbeille de ligne (tâche cochée seulement, glisse après 0,5 s) | ✅ | |
| Lignes collées changées en tâches | ✅ | |
| Indication dans chaque tâche vide | ✅ | |
| Compteur, « Effacer les faites » | ✅ | En plus de Milanote. |
| Conversion d'une note `[] ` en liste | ✅ | |
| Case carrée | ➖ | Notak garde la case ronde. |
| Poignée à droite (trois traits) pour faire glisser une tâche (vers une autre liste, une colonne, la toile) | ✅ | Aperçu en carte de liste, niveau choisi par la case, trait au milieu du vide, Alt copie. Reste : glisser une liste entière sur une autre, sons. |
| Collage d'une liste HTML (Google Docs) | ✅ |  |
| Échéance d'une tâche : calendrier mensuel, heure, rappel (cloche), puces sous le texte, Cmd+Maj+1 | ✅ | Le rappel est enregistré ; aucune notification n'est envoyée. Reste : puce sélectionnée (anneau, F2). |
| Personne assignée (puce « @Nom »), recherche parmi les collaborateurs, Cmd+Maj+2 | ✅ | Reste : section « sans accès », notification. Étiquettes, réactions et commentaires par tâche : absents (passe commentaires). |
| Couleur de la liste : bande de 5 px, fond blanc | ✅ | |
| Entrée sur tâche vide ou en début de tâche ; Retour arrière devant une tâche vide | ✅ | |
| Cmd ou Alt + retour arrière : réduire une tâche vide | ✅ |  |
| Barre de gauche en édition (Couleur, Titre, Échéance, Assigner, Retrait, Commentaire ; Gras, Italique, Barré, Lien) | ✅ | Réaction et Étiquette par tâche à venir. |
| Bulles « Ajouter un titre ? » et « Supprimer les tâches terminées ? » | ✅ | |
| Titre dans le document ; Suppr, flèches de bord, Alt+Retour, copier-coller d'une tâche avec ses puces | ✅ | |

## 9. Ligne

| Fonctionnalité | État | Reste |
|---|---|---|
| Création par l'outil, Cmd+K relie la sélection | ✅ | |
| Zone de clic de 20 px ; glisser la ligne par son trait | ✅ | Les bouts libres suivent, ceux qui tiennent à un élément restent. |
| Accroche au centre d'un élément, arrêt à 1 px du bord | ✅ | |
| Mode dedans : point précis après 500 ms immobile, 8 repères, contour de la cible, élément verrouillé refusé | ✅ | |
| Courbe qui passe par la poignée, redressée près du milieu ou d'un double-clic | ✅ | |
| Bouts libres exacts, Maj pour 45°, aimant horizontal / vertical | ✅ | |
| Longueur minimale (4 UG à la pose), ligne masquée si trop courte | ✅ | |
| Pointes flèche (aussi large que longue) ou rien (bout arrondi) | ✅ | Plus de pointe ronde ni de trait en points. |
| Traits plein, tirets | ✅ | |
| Épaisseurs 1, 2, 4 suivant la grille ; palette, couleur libre, gris par défaut selon le thème | ✅ | |
| Libellé : étiquette, édition en place, masquer, frappe, glisser, texte collé | ✅ | |
| Poignées blanches de 8 px, taille constante au zoom, grises quand la ligne est verrouillée | ✅ | |
| Trait fantôme dans les éléments reliés | ✅ | |
| Outil de ligne rapide au coin d'un élément choisi | ✅ | Le point de 8 px grossit au survol ; l'élément paraît désélectionné pendant le tirage (visuellement : la poignée reste montée, la sélection ne change pas). |
| Aligner et répartir les lignes libres, coller le style entre lignes, copier une ligne seule | ✅ | |
| Ligne horizontale entre deux colonnes alignées | ✅ | Voir § 4. |
| Empilement : une ligne s'intercale avec les cartes selon l'ordre du plan | ✅ | Chaque ligne a son calque SVG, rangé entre les cartes ; les poignées vont dans un calque au-dessus de tout. |
| Défilement au bord pendant le tirage d'un bout ou de la courbe, courbe gardée à l'accroche | ✅ | Même vitesse que le glisser des cartes. |
| Surbrillance de recherche sur l'étiquette, masquage en présentation, variante tablette | ✅ | En présentation, une ligne reliée à un commentaire disparaît. Pointeur grossier : prises de 40 px. |
| Sons, présence des collaborateurs | 🟡 | Rien de tout cela sur les lignes. |

## 10. Autres éléments

| Fonctionnalité | État | Reste |
|---|---|---|
| Fichier joint : mode icône (feuille de 56 × 72 px, 10 UG), naît en icône sauf son et vidéo | ✅ | Dix-huit pictogrammes à nous (3D, polices, courriels, pages web, vecteur, photo brute, montage, maquette en plus des dix premiers), le contour de sélection suit la feuille. |
| Fichier joint : carte détaillée, aperçu de bord à bord, « Télécharger - Ouvrir - 1,2 MB » | ✅ | Aperçu : première page d'un PDF, image, vidéo ; « Aucun aperçu disponible » pour Word, Excel, PowerPoint, texte, code. |
| Fenêtre du fichier (texte dans le lecteur du navigateur, le reste en carte agrandie) | ✅ | |
| Visionneuse PDF de Notak (pdf.js), à la place de celle du navigateur | ✅ | Pages en colonne, nettes à la densité de l'écran, seules celles proches de la vue dessinées (200 pages restent fluides). Barre à nous, chaque bouton nommé : zoom − / + et sa valeur, « Ajuster » (à la largeur que portent le plus de pages), page n sur N qu'on tape pour y sauter, rechercher, « Télécharger », un bouton qui dit avec quoi il ouvre le PDF : « Ouvrir dans Aperçu » (l'application que le Mac lui associe, nommée par la coque, `application_par_defaut`, dans la langue de la page ; aucune, et il s'efface ; « Ouvrir sur l'ordinateur » sous Windows ou dans une app d'avant), « Ouvrir dans… » sur iPhone et iPad (la feuille de partage), « Nouvel onglet » dans un navigateur ; la boîte qui confirme un fichier venu d'un serveur nomme aussi l'application (« Ouvrir dans Aperçu » / « Annuler »), fermer. ⌘+ ⌘− ⌘0, ⌘F (sans accents ni casse, résultats surlignés), ← → ⇞ ⇟ Début Fin et Espace, Échap ; pincement au doigt et au pavé tactile. Texte sélectionnable et copiable. Les CMaps, les polices standard et le décodeur JPEG 2000 de pdf.js (japonais, chinois, coréen ; Helvetica, Times, Symbol, ZapfDingbats non embarquées ; images JPX des PDF numérisés) sont servis par l'application sous `/pdfjs/` (`apps/web/pdfjs/plugin.ts`), hors de la liste du service worker, qui les garde à leur premier usage : 2,8 Mo de plus au build, rien au téléchargement de l'app. La CSP (`script-src 'self'`, sans `'wasm-unsafe-eval'`) refuse le WebAssembly : la page le constate une fois (`peutCompilerWasm`) et pdf.js prend d'emblée le repli JavaScript du décodeur (460 Ko), chargé seulement quand un PDF porte une image JPX ; les profils ICC gardent leurs couleurs de remplacement. Ouverte, elle couvre la toile (`enGrand.ts`) : aucune touche ne l'atteint (Retour arrière ne jette pas le PDF, ⌘Z n'y défait rien), un fichier lâché dessus ne se pose pas derrière, et la fermer sous le pointeur ne clique pas ce qu'elle couvrait. Au téléphone, la barre passe sur deux rangs, cibles de 44 px. |
| Dessiner sur les pages d'un PDF (« Dessiner », ⇧D) | ✅ | La barre en pilule du dessin d'image : crayon, surligneur (translucide, le texte reste lisible), gomme qui cerne de rouge le trait visé, couleurs et épaisseurs, annuler et rétablir le brouillon, Abandonner (Échap), Enregistrer (⌘S, ⇧D, ou fermer la visionneuse). Les traits se rangent dans l'élément Fichier, par page, en fractions de la page (`Fichier.annotations`) : ils suivent le zoom, se synchronisent, et l'enregistrement est un pas de l'historique de la toile ; dans la visionneuse, ⌘Z ne défait que le dessin en cours. Enregistrer garde ce qu'un autre a dessiné entre-temps. En lecture seule ou figé, on voit les traits sans en tracer. Un doigt dessine, deux font défiler et zoomer. La carte montre sur l'aperçu de sa première page les traits de cette page. « Télécharger » garde le fichier d'origine ; à côté, « Annoté » (si le PDF porte des traits) produit le PDF avec ses traits en annotations Ink, que pdf.js écrit lui-même (`exportPdf.ts`, sans bibliothèque de plus) et que tout lecteur montre et imprime ; l'emplacement se demande au clic (« Enregistrer sous » de l'app de bureau ou du navigateur, feuille de partage sur iPhone). |
| Commenter un endroit d'une page d'un PDF (« Commenter », ⌥⌘M) | ✅ | Un clic sur la page y épingle un fil, ouvert pour écrire ; l'épingle de la toile (compte, point du nouveau), la bulle de la toile (mentions « @ », émojis, réactions, corriger, supprimer), en feuille au téléphone ; près du bord droit, la bulle s'ouvre à gauche. Les fils vivent dans `Fichier.fils` avec leur page et leur point (`surPage`) : le serveur les suit comme ceux d'une note ou d'une carte mentale (activité, notifications, mentions), et une notification ouvre la visionneuse sur le fil. Un commentateur y écrit (`reglesDroits.ts`), un lecteur les lit. Un fil refermé sans message ne laisse rien. « Commentaires (n) » ouvre à droite la liste des fils dans l'ordre de lecture (page, auteur, date, début du texte, ouvert ou résolu, « Résoudre » et « Rouvrir ») ; un fil de la liste, « précédent » et « suivant » amènent son épingle dans la vue et l'ouvrent. Une épingle se glisse ailleurs, sur sa page ou une autre, par qui a ouvert le fil ou par qui peut modifier le PDF (`reglesDroits.ts` le dit au serveur aussi). |
| Corriger le texte d'un PDF sur la page (« Corriger », ⇧C) | ✅ | Un clic sur un texte l'ouvre à sa place, dans sa police, à sa taille et à sa couleur ; il se remet à la ligne dans son bloc, avec son alignement (gauche, centré, à droite, justifié), et le reste de la page ne bouge pas. Un texte trop long pour sa place s'écrit quand même, et le dit (éditeur, page et liste). Au téléphone, le texte s'écrit dans une feuille du bas, l'ancien rappelé dessous. Un clic à côté, ⌘↵ ou « Enregistrer » gardent, Échap abandonne, « Texte d'origine » rend au passage son texte ; ⌘Z et ⌘⇧Z suivent les corrections du mode. Elles vivent dans l'élément Fichier (`Fichier.corrections`, une entrée par passage dans la clé `arbres` du document Yjs) : partagées en direct, deux personnes qui corrigent deux passages gardent chacune la leur ; elles s'annulent, se valident à la lecture, et demandent le droit d'écrire, que le serveur vérifie (`controle.ts`). « Corrections (n) » ouvre la liste en clair (page, auteur, date, mots retirés et ajoutés), qui se copie en texte (page, avant, après) pour reporter les corrections dans le document source. Le fichier déposé reste intact : « Télécharger » le rend tel quel, « Corrigé » donne le PDF corrigé. Le moteur (`pdf/correction/`) lit la page avec pdf.js et récrit son contenu avec `pdf-lib` (MIT, chargé à la première correction) : l'ancien texte est retiré du fichier, la recherche et la copie n'y trouvent que le nouveau, dans la visionneuse comme dans le fichier téléchargé. Une lettre que la police du PDF n'embarque pas s'écrit dans une police proche (Inter, Familjen Grotesk, Arimo, Tinos, Cousine, Carlito, Caladea, servies sous `/pdfjs/polices/`), et l'éditeur la nomme. Limites : pas de correction dans un PDF protégé, une page numérisée sans texte (la page le dit), un texte incliné, vertical ou écrit de droite à gauche ; un soulignement ou un surlignage dessinés dans le PDF ne suivent pas le texte ; un trait d'union écrit en fin de ligne reste tel quel. |
| Dessiner, commenter et corriger un PDF rangé dans un dossier | ✅ | Ouvert depuis la bibliothèque, un PDF a les mêmes outils que sur une toile (`ModaleFichierRange.tsx`) : il s'ouvre par-dessus son dossier, sur le document partagé qui le porte, avec les droits du dossier, et ce qu'on y fait se voit en direct. |
| Barre du fichier : Mode, Aperçu, Renommer, Légende, Infos, Boucle, Lecture auto | ✅ | |
| Lecteurs audio et vidéo à nous (volume au survol, durée, cercle de lecture, plein écran, relances) | ✅ | |
| Fichiers refusés avec un message (extension, nom, taille de 25 Mio) | ✅ | Les 43 extensions de Milanote ; plafond unique, sans offre. |
| Fichier joint : aperçu d'un PDF dessiné dans le navigateur (pdf.js), état « Traitement » | ✅ | |
| Fichier joint : aperçus fabriqués par un service (Word, Excel, PowerPoint, polices, Photoshop…) | ⬜ | Pas de service d'aperçu : « Aucun aperçu disponible ». |
| Commentaire (fil de discussion posé sur la toile) | ✅ | Fiche bleu pâle de 34 unités, éditeur riche (gras, liens, mentions « @ », émojis), réaction par message, « est en train d'écrire », point non lu, défilement interne et hauteur réglable à la poignée, outils Couleur, Épingle (le fil se réduit en épingle) et Résoudre (Milanote n'en a pas ; Figma, Linear et Notion, si) : le fil résolu dit « ✓ Résolu · Rouvrir » en tête et estompe ses messages, sa fiche passe au gris-vert, son épingle au vert avec une coche, le passage d'une note ou d'une page ne s'éclaire plus, et répondre le rouvre (`Resolu.tsx`, que la visionneuse PDF reprend, avec la rubrique repliable « Résolus (n) » des listes). Un commentaire qu'on n'a pas publié ne se perd plus (`brouillon.ts`, dans le champ commun de tous les fils) : le premier clic dehors, Échap ou la croix laissent la bulle ou la fiche ouverte, le champ secoue et dit « Commentaire non publié · Publier · Abandonner », le second geste l'abandonne ; une fiche refermée par son code (une autre épingle, la visionneuse, un autre tableau) garde le brouillon et le rend à la réouverture ; fermer l'onglet le demande. La fiche « Commentaire » posée sur la toile suit le même modèle : son premier message s'écrit dans ce champ et reste chez soi jusqu'à « Publier » (Entrée ou ⌘Entrée), les autres voient qu'on écrit, pas ce qu'on écrit, et la publication les prévient une fois ; posée puis quittée sans rien écrire, ou son brouillon abandonné, elle s'en va sans corbeille ni pas à annuler (`retirerFilVide`). Les fiches écrites avant se lisent comme des fils publiés. Reste : « Nouveau commentaire » au clic droit de la toile, aperçu glissé réduit en épingle. |
| Croquis à main levée | ✅ |  |
| Table : un petit tableur (sélection de plages, clavier, types, formules, repères, clic droit, presse-papiers, titre, légende) | ✅ | Relevé dans `docs/ecarts/table.md`, repris d'après le code de Milanote le 23/10. Gras, italique, barré, lien, couleur et surlignage sur quelques mots d'une cellule de texte, filets mêlés au fond des cellules colorées, plus de plafond à 200 × 30. Pas de mention « @ » dans une cellule ; Milanote n'a pas de raccourci de création de table dans ce qu'on a lu. |
| Dessin libre sur la toile | ✅ | Outil « Dessin libre » du tiroir : on trace à même la toile, Entrée pose le dessin. |
| Nuancier (couleur, code, légende) | ✅ | Code en haut à gauche (HEX, RGB, HSL), édité sur place, redimensionnement libre, légende au nom de la couleur. Le double-clic ouvre le sélecteur de couleur du système, avec les couleurs du tableau en suggestions. |
| Document (texte long, ouvert en grand) | ✅ | Icône ou vue carte (34 unités, aperçu du texte), Renommer, légende, export PDF, Word, Markdown et texte brut (dialogue d'export, avec l'aperçu des pages). Outil Commentaire dans le texte (fils en marge, ⌘⌥M), colonne d'outils réduite en lecture seule. |
| Lien vidéo | ✅ | Outil « Vidéo » du tiroir. |
| Lien audio | ✅ | Outil « Audio » du tiroir. |
| Carte (lieu) | ✅ |  |
| Clone (le même élément à plusieurs endroits) | 🟡 | Suit l'original et le suit à la corbeille ; s'écrit sur place (le texte va à l'original) ; repère en bas à gauche, aussi sur l'original, dont un clic liste les copies (un clic sur une rangée la montre). Reste : un clone n'existe que sur le tableau de son original, donc pas de liste sur plusieurs tableaux. |
| Raccourci vers un tableau | 🟡 | Titre et couleur propres, créé à +6 / +5 UG ; « Retrouver la toile d'origine » (le tableau qui le contient, la carte choisie et centrée) et « Dupliquer la toile liée ». L'icône est copiée à la création, elle ne suit pas celle du tableau ; l'original n'est cherché que dans le tableau parent et le tableau ouvert. |

## 11. Commun aux éléments

| Fonctionnalité | État | Reste |
|---|---|---|
| Ombre légère, coins carrés | ✅ | |
| Contour choisi sans ombre, contour écarté en édition | ✅ | |
| Verrouiller | ✅ | |
| État « verrouillé » visible (autre couleur de contour) | ✅ |  |
| Étiquettes (créer, colorer, renommer, filtrer) | ✅ | Dans la carte ; panneau avec recherche qui crée, menu par ligne, étiquettes des autres tableaux (le chemin d'abord) à reprendre d'un clic ; pastille choisie : barre Couleur, Renommer, Retirer. Un renommage ou une couleur se répercute dans les autres tableaux chargés. Reste : suppression commune, étiquettes par tâche. |
| Réactions (émojis) | ✅ | Pastilles de Milanote avec info-bulle « qui a réagi » ; sélecteur Unicode complet (teinte de peau, fréquents), chargé à l'ouverture ; réaction par message d'un fil, avec son « + ». |
| Commentaire attaché à un élément | ✅ | Épingle aux couleurs du fil, à taille d'écran constante au zoom, qu'on déplace (sur la carte ou vers un autre élément) ; un fil glissé sur un élément s'y attache ; même éditeur que le fil posé. Commentaire en ligne : Détacher et Retirer. Reste : commentaire en ligne ouvert hors édition (passe note). |
| Échéance, personne assignée sur un élément | ✅ |  |
| Barre de couleur, couleur libre | ✅ | Notes (voir § 3). |
| Copier le style d'un élément (Cmd+Alt+V) | ✅ |  |
| Protéger par mot de passe | ✅ |  |
| Mode d'affichage (icône, détail) | ✅ | Cartes et colonnes ; un tableau est déjà une icône, une ligne n'a pas de corps à replier. |

## 12. Organiser

| Fonctionnalité | État | Reste |
|---|---|---|
| Corbeille du tableau : envoyer, remettre, vider | ✅ | |
| Lâcher sur la corbeille | ✅ | |
| Copier, couper, coller, dupliquer (Cmd+C, X, V, D) | ✅ | Couper masque sans corbeille et le collage déplace les mêmes éléments (ailleurs : copie puis retrait de l'original) ; un nouveau copier ou Cmd+Z les fait reparaître. Du texte collé sur une image en devient la légende. |
| Alt+glisser duplique | ✅ | Alt est lue au dépôt, comme chez Milanote. |
| Aligner (Alt+A, D, W, S, H, V) | ✅ | |
| Répartir (Cmd+Alt+Maj+H, V) | ✅ | Un clic répartit une rangée en largeur, une colonne en hauteur ; une grille ou une diagonale ouvre le menu des deux axes, nommés. Le premier reste, les écarts sont égaux à l'UG près ; ce qui se chevauche sur l'axe ne bouge pas, une colonne d'une grille bouge d'un bloc. Un élément verrouillé est ignoré. |
| Aligner les centres sur la valeur commune | ✅ | |
| Premier plan, arrière-plan (Cmd+Maj+↑, ↓), d'un cran | ✅ | |
| Menu du clic droit, sur la toile et sur un élément | ✅ | Ordre de Milanote, coche à droite, création limitée à huit types, rien en lecture seule. Sous-menu « Changer l'arrière-plan » (cinq couleurs du canevas, couleur libre en direct, grille de points, retour au défaut, par tableau) ; métadonnées « Créé par… / Modifié par… » avec avatar (trace gardée dans le document partagé). |
| Grouper en colonne | ✅ | |
| Relier par une ligne (Cmd+K) | ✅ | |
| Envoyer dans un tableau, sur le fil d'Ariane | ✅ | |
| Annuler, rétablir (Cmd+Z, Cmd+Maj+Z, Cmd+Y) | ✅ | |
| Barre de sélection : outils communs seulement, menu « … » | ✅ | |
| Déplacer vers les non triés (Alt+`) | ✅ | |
| Sélectionner tout le tableau, désélectionner | ✅ | |

## 13. Naviguer

| Fonctionnalité | État | Reste |
|---|---|---|
| Accueil, tableaux imbriqués | ✅ | |
| Fil d'Ariane, dépôt dessus | ✅ | |
| Adresse par tableau, retour du navigateur, rechargement | ✅ | |
| Ouvrir dans un nouvel onglet | ✅ | |
| Titre du tableau modifiable dans l'en-tête | ✅ | |
| Vue gardée par tableau (position, zoom) | ✅ | |
| Fil d'Ariane : « … », largeurs, état de chargement | ✅ |  |
| Retour et avance au clavier (Ctrl+[, Ctrl+]) | ✅ | |
| Monter d'un niveau, redescendre (Cmd+U, Cmd+Maj+U) | ✅ | |
| Recherche (Cmd+F) : ce qui ne correspond pas s'efface, Entrée va au résultat suivant | ✅ | Dans le tableau ouvert, et dans tous les tableaux du compte par le serveur. |
| Tableaux récents, favoris | ✅ |  |
| Bibliothèque, page d'accueil (`/`, ⌥⌘O, la maison de la barre) : toutes les toiles, pages et cartes mentales, et les photos, liens et fichiers qu'elles portent, avec leurs vraies vignettes. Elle s'ouvre sur sa racine, « Mon espace », qui ne montre que ce qui y est rangé (une toile à soi que rien ne range y paraît aussi) : rien ne se trouve seulement par les récents. La colonne mène à la racine, aux récents, aux favoris, aux partagés, puis à l'arbre des dossiers ; les puces (tout, toiles, pages, cartes mentales, photos, liens, fichiers) filtrent l'endroit où l'on est, ne montrent que les genres qui s'y trouvent, et l'adresse les retient (`?dossier=…&type=image`, `?vue=favoris`). La racine et les dossiers, en grille ou en liste, dans un ordre que l'ouverture ne change pas, choisi par le bouton « Trier » et retenu : par date de création (les dossiers par nom, puis le plus récent d'abord), par nom, ou « Manuel », l'ordre qu'on donne en glissant une tuile entre deux autres (au milieu d'une toile ou d'un dossier, elle y entre) ou par « Avancer d'une place » et « Reculer d'une place » au menu, retenu par le dossier pour tous ceux qui le parcourent (`Tableau.ordre`), ce qui vient d'arriver passant devant ; sous chaque tuile, sa date de création, ou ce que contient le dossier. Ce qui est resté vide, sous son nom d'origine (« Nouvelle toile », « Nouveau dossier », une page sans titre, « Sujet central »), sans jamais rien porter (le serveur le lit dans l'activité), part de lui-même à la corbeille quand on arrive, avec un avis et « Annuler » ; pas avant dix minutes après sa création ou sa dernière ouverture, jamais ce qu'on nous partage, un favori ou un dossier d'outil, et rien de ce qui a une histoire. Les récents sont une liste à part, sans vignette, jour par jour : le titre, où c'est rangé (un clic y mène, la tuile choisie), quand on l'a ouvert ; ni dossiers, ni photos, liens ou fichiers. Ce qu'on crée sans dossier, d'où que ce soit, va à la racine, en tête après les dossiers ; créé d'ici, le retour y ramène et sa tuile bat une fois. Recherche (titres, adresse d'un lien, nom d'un fichier) et création ; une photo, un lien ou un fichier s'ouvrent sur leur toile, centrée sur eux ; rangés dans un dossier, ils s'ouvrent seuls (la photo et le fichier dans leur fenêtre, le lien dans le navigateur). On y range comme dans le Finder : clic, ⌘ et ⇧ pour choisir, cadre tracé sur le fond, flèches, ⌘A ; double-clic ou Entrée pour ouvrir ; clic droit sur une tuile (ouvrir, afficher dans sa toile, renommer sur place, dupliquer, favori, déplacer vers…, nouvelle toile avec la sélection, copier le lien, partager, corbeille), sur le fond (nouveau, nouveau dossier ⇧⌘N, trier, tout choisir) ou sur un dossier (ouvrir, créer ici, nouveau dossier, renommer) ; un dossier (`Tableau.dossier`) n'est pas une toile : créé vide sans quitter la page, son nom prêt à changer, il s'ouvre ici en liste de ce qu'il porte, avec son chemin depuis l'accueil (chaque maillon y mène et prend ce qu'on y lâche) ; seul l'accueil reste une toile ; sa carte sur une toile, le fil d'Ariane ou son adresse mènent à cette liste, une page qu'il range s'ouvre en grand et la refermer y ramène, et `?dossier=…&element=…` y ouvre ce qu'il range ; ce que sa toile portait d'autre (des notes, une colonne, posées quand il était une toile) se range d'un clic dans une toile du dossier ; l'arbre des dossiers de la colonne, sous l'accueil, se déplie ; toute toile peut se montrer en dossier, et de nouveau en toile, depuis son menu (« Parcourir » la montre en liste sans la changer) ; ce qu'on crée ou importe dans un dossier y va ; glisser des tuiles sur une toile, un dossier ou l'accueil ; des fichiers de la machine lâchés sur la page (ou Fichier › Importer…, ⌘O, dans Notak de bureau) s'importent sur l'accueil ou sur la toile visée : un `.xmind` en carte mentale, un `.md` ou un `.txt` en page (un titre `#` en tête devient le sien), un `.notak` ou un export Milanote en toile, le reste en fichier joint ; chaque geste s'annule (bouton de l'avis ou ⌘Z). Sur un serveur, la page se relit d'elle-même : en revenant sur elle (l'onglet repris, l'app au premier plan, la fenêtre de nouveau active), toutes les quinze secondes tant qu'on la regarde, et à ⌘R dans l'app ; ce qu'on range ailleurs (le dossier d'une fiche d'un autre outil, la toile d'un collègue) y paraît sans recharger. Une toile rangée ailleurs suit son dossier côté serveur, accès hérités compris, après une question qui dit, ligne à ligne, qui y gagne ou y perd l'accès, combien de membres de l'espace la perdent sous une toile privée (ou la retrouvent en en sortant), quels accès limités deviennent permanents et quels liens de visiteurs s'y ouvrent ou s'y éteignent | 🟡 | → Notak, comme l'accueil de Xmind, le Finder et Fichiers sur iPad. Sur un serveur comme dans l'app, une seule page à toutes les largeurs : au téléphone, sa forme au doigt (grand titre, recherche qui le replie comme celle des Notes d'iOS, sous le titre de la racine une carte pour les récents, les favoris et les partages, la racine en grille de deux, les récents en lignes, menu en feuille à l'appui long, « Sélectionner » et sa barre en bas) ; de 600 à 1023 px, la colonne en tiroir. La recherche trouve aussi les passages du contenu (notes, pages, cartes mentales) et propose de créer la toile du nom cherché. |
| Aperçu d'un tableau au survol | ✅ | Le plan du tableau, ses éléments à leur place et dans leur couleur. |
| Annuler la navigation (à l'échelle de la session) | ✅ | Quand le tableau n'a plus rien à annuler, Cmd+Z revient au tableau d'avant. |

## 14. À plusieurs

| Fonctionnalité | État | Reste |
|---|---|---|
| Comptes, connexion | ✅ | Par Better Auth : mot de passe (les empreintes Argon2 d'avant sont reprises telles quelles), Google, Microsoft et GitHub quand le serveur les a configurés, mot de passe oublié (par courriel, ou par le journal du serveur sans SMTP). |
| Espaces d'équipe : membres, invitations, équipes, rôles sur mesure | ✅ | Page `/espace`. Chaque compte a son espace personnel ; un espace d'équipe a son accueil, et ses membres en voient les tableaux selon leur rôle (propriétaire, admin, membre, invité, ou un rôle composé de gestes). |
| SSO d'entreprise (OIDC, SAML) | ✅ | Déclaré par un admin d'espace d'équipe, actif une fois le domaine prouvé par un enregistrement DNS ; qui arrive par lui entre dans l'espace comme membre, même s'il y avait une invitation en attente (elle vaut acceptée). Les mots de passe fermés (`NOTAK_MOTS_DE_PASSE=desactives`), l'écran d'entrée va droit au SSO ; un seul fournisseur déclaré, il s'y va sans adresse. |
| Droits fins : commentaire, partage à une équipe, blocage levé plus bas, lien visiteur à niveau | ✅ | Évalués par OpenFGA (`apps/serveur/autorisation/modele.fga`). Un lien visiteur voit ou commente, jamais ne modifie, et ne se synchronise pas. |
| Droits par élément | ✅ | Le propriétaire fige un élément pour tous et le rend à quelques-uns (écrire ou commenter), depuis son menu. La synchro contrôle chaque mise à jour : un geste non permis est annulé par le serveur, chez tout le monde. Un élément ne se cache pas (le document part en entier à qui lit la toile) : le dialogue le dit, et mène à la toile privée. Reste : un élément qu'on glisse d'une toile dans une autre y laisse le texte riche d'une note ou d'une page, dans `textes`, que rien ne vide. |
| Commentateurs | ✅ | Ils posent des fils (menu de la toile vide), y répondent et réagissent ; le reste du tableau leur est en lecture. |
| Partager un tableau par nom ou par adresse, invitation en attente | ✅ | Comme dans Notion et Drive, le champ propose dès qu'on tape les membres des espaces d'équipe, par leur nom et leur photo (et l'accès qu'ils ont déjà), et les équipes ; une adresse entière invite qui n'est pas de l'entreprise. Le rôle se change sur place. Une adresse sans compte, ou jamais vérifiée, reçoit une invitation dont le lien (`/invitation#…`, trente jours, une fois) est le seul passage ; il part par courriel si le serveur en envoie, sinon on le copie. |
| Accès temporaire | ✅ | Une échéance par personne, par équipe et par invitation (un jour, une semaine, un mois, une date) ; passée, le rôle tombe et les connexions ouvertes se ferment. |
| Rôles lecture, édition, propriétaire ; changés en direct | ✅ | |
| Partage hérité par les sous-tableaux | ✅ | |
| Toile privée : « Seulement les personnes invitées » ou « Tout l'espace » | ✅ | L'accès général de Notion. Privée, une toile d'un espace d'équipe ne s'ouvre plus par le rôle dans l'espace, ni ce qu'elle contient ; elle n'est ni dans la bibliothèque, ni dans les récents, la recherche, les notifications ou l'activité des autres, et sa carte ne se montre pas sur la toile qui la porte. Son propriétaire et ses invités la gardent. Un cadenas la marque, sur son bouton « Partager » et dans la bibliothèque. |
| Copier le lien d'une toile, pour qui y a accès | ✅ | En pied du « Partager », comme dans Drive : l'adresse de la toile, ou de l'élément qu'on y regarde en grand ; elle ne s'ouvre qu'avec un compte qui y a accès. Le lien visiteur, pour qui n'a pas de compte, reste à part. |
| Présence : pastilles, curseurs, sélections des autres | ✅ | Pastille avec avatar et prénom qui pulse, et croix qui fait lâcher l'élément à l'autre (sauf croquis et document) ; un élément tenu par un autre ne se choisit ni ne s'édite. |
| Point d'activité non vue sur un élément modifié par un autre | ✅ | Zone de 19 px, infobulle immédiate (qui, depuis quand). Pointeurs de bord de vue vers les autres personnes et l'activité hors écran (clic : la vue s'y centre, effacés pendant un zoom). |
| Suggestion sous l'élément (« Convertir cette note en page ? ») | ✅ | Mécanisme `suggestionSous` ; reste : copie synchronisée, titre et tâches terminées d'une liste. |
| Fusion des modifications sans conflit (Yjs) | ✅ | |
| Lecture seule | ✅ | |
| Pastilles plafonnées à 5 et « +N » | ✅ |  |
| Curseur des autres au repos | ✅ |  |
| Cache local, reprise après coupure | ✅ | Copie locale (IndexedDB), « Hors ligne » dans l'en-tête. |
| Texte écrit à plusieurs dans une même note | ✅ | Voir § 3. |
| Liens visiteurs, pour qui n'a pas de compte | ✅ | Vingt par toile, un par destinataire : nom, voir ou voir et commenter, échéance (un mois par défaut), mot de passe, dernière visite. Le visiteur qui commente signe du nom qu'il se donne, marqué « visiteur » ; il ajoute, modifie et retire ses messages, rien d'autre. |
| Mot de passe sur un tableau partagé | ✅ |  |
| Notifications (commentaires, mentions, modifications) | ✅ | Cloche dans l'en-tête ; pas de courriel ni de push. |
| Activité récente du tableau | ✅ |  |
| Commentaires, mentions, réactions | ✅ | Voir § 10 et § 11. |
| Mise en valeur de ce qu'un autre vient de modifier | ✅ |  |
| Chaque lien propose l'application | ✅ | Propre à Notak. Touché dans Messages ou Mail, le lien d'une toile, d'un dossier, d'un visiteur ou d'une invitation ouvre l'app (serveur nommé dans ses droits). Dans le navigateur d'un Mac, d'un iPhone ou d'un iPad, la page propose « Ouvrir dans l'application » (`apps/web/src/BandeauApp.tsx`), et où la télécharger si rien ne s'ouvre ; notak.app la propose aussi, sans promettre les toiles du navigateur. L'accord d'une connexion et un nouveau mot de passe restent au navigateur. |
| Le dossier d'une fiche d'un autre outil (un CRM…) | ✅ | Propre à Notak, édition serveur : le bouton d'une fiche ouvre `/relier`, qui mène à son dossier ou propose de le créer, rangé dans celui de l'outil (un seul : jeté, il revient à sa place pour la fiche suivante, au lieu d'un second à côté ; et quand l'outil nomme l'espace de l'équipe après coup, les anciens dossiers restés vides y passent, l'ancien « Clients » à la corbeille) ; le dossier rappelle la fiche par un lien, et l'outil en lit le contenu depuis son origine déclarée (`NOTAK_RATTACHEMENTS`, docs/AUTO-HEBERGER.md). |

## 15. Habillage

| Fonctionnalité | État | Reste |
|---|---|---|
| En-tête : fil d'Ariane, titre, partage, présence | ✅ | Une seule rangée d'îlots, la même sur le tableau, la carte et le document (`Ilots.tsx`) : à gauche un seul îlot, retour, outils, puis le fil et le titre (au plus 440 px : les niveaux du milieu passent dans le « + », le titre cède en dernier) ; historique, partage, export et compte à droite. En sombre, les îlots ont un anneau au lieu d'une ombre. Le zoom passe en bas à droite. La toile, la carte et la page passent sous la barre, sans flou : chaque îlot a son fond, le fil et le titre compris. Réglages et raccourcis s'ouvrent par-dessus la carte et le document. |
| Barre des outils de gauche en îlot, à montrer ou cacher | ✅ | Décollée du bord, à la hauteur de ses outils (ceux d'une sélection compris, sans panneau dans le panneau) ; le bouton du premier îlot la range d'un glissé, et la machine s'en souvient. Cachée, un arrêt du pointeur sur le bord gauche la ramène, et elle repart quand il s'en éloigne (`apercuOutils.ts`). Un libellé trop long tient sur une ligne, coupé en fondu, et défile au survol. |
| Sous-menus toujours entiers dans la fenêtre | ✅ | Remontés, ouverts à gauche, ou qui défilent (`placerSousMenu`). |
| Barre d'outils contextuelle | ✅ | Au-dessus de la sélection, ou dans la barre de gauche comme Milanote (réglage). |
| Annuler et rétablir dans l'en-tête | ✅ | |
| État d'enregistrement (« enregistré », « hors ligne ») | ✅ | |
| Thème sombre (Cmd+Maj+D) | ✅ | |
| Tailles d'interface (petite, moyenne, grande) | ✅ |  |
| Fenêtre des raccourcis (/) | ✅ | |
| Présentation (Cmd+Alt+P), mode focus sur un élément | ✅ |  |
| Aide, bulles de découverte, accueil d'un nouveau compte | ✅ |  |
| Page des réglages (Cmd+,) | ✅ | Une fenêtre de 1040 × 680 au plus, par-dessus le tableau, la carte et le document (`PageReglages.tsx`). À gauche le compte, « Rechercher un réglage » (Cmd+F) et les rubriques groupées ; à droite la rubrique, en lignes « libellé et aide, puis la pilule ». Rubriques : Profil (photo, couleur, avec un compte), Général (langue), Apparence (mode clair, sombre ou Système en aperçus, thème et import, taille), Tableau (double-clic, grille, outils de la sélection, barre des outils de gauche, la même que le bouton du premier îlot), Raccourcis clavier (la liste de « / »). Les rubriques sont des données (`rubriquesReglages.tsx`, rubrique → sections → lignes) : une rubrique sans ligne ne paraît pas, et Notifications, Connexion, Carte mentale, Document, Importer et exporter, Corbeille, App de bureau et À propos y attendent déjà leur premier réglage. La recherche lit libellés et aides sans tenir aux accents, surligne le mot, compte les résultats par rubrique et pâlit les autres ; chaque résultat se règle sur place. Échap vide la recherche puis ferme, le focus reste dans la fenêtre et revient au bouton ; la rubrique ouverte est retenue. En sombre, un anneau au lieu des ombres. Le thème change en direct partout : le mode Système suit macOS (`themeVivant.ts`), la carte, le document et le croquis ouverts en grand suivent le thème et l'habillage pendant qu'ils sont ouverts, tables et lignes aussi, et un autre onglet reprend les réglages changés. |
| Langues de l'interface | ✅ | Français et anglais, au choix dans les réglages ou d'après le navigateur ; un test vérifie que les deux dictionnaires ont les mêmes clés. Modèles, accueil d'un compte neuf, pages du téléphone, erreurs de l'API et export compris. |
| Avis en bas d'écran (toasts) avec annulation | ✅ | Corbeille et non triés (« Annuler »), envoi raté, déplacement dans un tableau (« Ouvrir »), Cmd+S, style collé. |
| Envoi de fichier : progression dans l'en-tête | ✅ |  |
| Cmd+S rassure (« déjà enregistré ») | ✅ | |
| Raccourci Échap sur les menus de la barre | ✅ |  |

## 16. Exporter, importer

| Fonctionnalité | État | Reste |
|---|---|---|
| Dialogue d'export | ✅ | Un seul dialogue, sur le tableau, la carte mentale et le document ouverts en grand (`DialogueExport.tsx`, `export/sujet.ts`) : l'aperçu à gauche (la capture, les pages A4 une à une, le texte, ou ce que contient l'archive), le format et ses seules options à droite, le poids du fichier en bas. L'aperçu est le fichier même : on enregistre ce qu'on a vu. « Enregistrer sous » au clic (fenêtre du système dans Notak de bureau, du navigateur dans Chrome) ; derniers réglages retenus par genre sur l'appareil. Captures justes dans WebKit (Notak de bureau, Safari) : peinture des SVG et marges figées avant la prise de vue, images relues par l'application. |
| Exporter une carte mentale (.notak, image, PDF, .xmind, texte) | ✅ | Notak recommandé, comme partout : un tableau qui ne contient qu'elle, avec ses images. Toute la carte en image, photographiée hors de l'écran sans la sélection, relations comprises ; le plan en Markdown ou texte brut. |
| Exporter un document (.notak, PDF, Word, texte) | ✅ | Notak recommandé, comme partout. Pages A4 coupées entre deux blocs, dessinées comme la lecture (puces, numéros, tâches, encadrés) ; le PDF est fait d'images, son texte ne se sélectionne pas. |
| Exporter en Notak (.notak) | ✅ | Le fichier `.notak` des copies (`fichierEspace.ts`) pour un tableau : sous-tableaux et fichiers en option. Le serveur n'y met que les sous-tableaux qu'on peut ouvrir (`export/copie.ts`). |
| Importer un .notak | ✅ | Menu Importer. Sur le serveur, une copie neuve (identifiants refaits, renvois et fichiers suivis) ; l'édition locale le rouvre en le fusionnant. |
| Exporter un tableau (PDF, image) | ✅ | PNG et PDF, de ce qui est à l'écran ou du tableau entier ; PNG en 1×, 2× ou 3×, fond transparent au choix. |
| Exporter le texte (Markdown, texte brut) | ✅ |  |
| Télécharger les médias d'un tableau (zip) | ✅ |  |
| Importer depuis Milanote | 🟡 | Depuis l'export Markdown (zip) de Milanote ; jamais essayé sur un vrai export. |

## 17. Plateformes

| Fonctionnalité | État | Reste |
|---|---|---|
| Web | ✅ | |
| Hors ligne complet (écrire sans réseau, rattraper au retour) | ✅ | IndexedDB pour les tableaux, service worker pour l'application. |
| Bureau (Tauri) | ✅ | Coque Tauri 2 (apps/bureau), compilée sur macOS ; à signer pour la diffuser. |
| iPhone | ✅ | Application web installable (manifeste, icône, hors ligne) et gestes tactiles. |
| Notes rapides sur le téléphone | ✅ | Page /rapide, vers les non triés de l'accueil. |
| Partager vers Notak depuis le téléphone | 🟡 | Android et Chrome ; iPhone par un Raccourci et un jeton personnel (`POST /api/arrivee`, éprouvé en local), le Raccourci reste à essayer sur un iPhone. Favori du bureau pour les autres navigateurs. |
| Gestes tactiles (pincer, toucher long) | ✅ | Pincer, un doigt sur le vide pour tirer la toile, appui long pour le menu. |
| Édition locale, sans compte ni serveur (notak.app) | ✅ | Propre à Notak : toiles dans le navigateur, copies `.notak` (Cmd+S, Cmd+O), panneau « Où sont mes toiles ? ». Sans aperçu de lien ni travail à plusieurs en direct (l'édition serveur les a). |
| Synchroniser avec un dossier (iCloud Drive, OneDrive, Dropbox) | 🟡 | Propre à Notak, expérimental : Chrome et Edge sur ordinateur ; le moteur est éprouvé contre un faux logiciel de synchro, reste à l'essayer sur de vrais nuages (docs/STOCKAGE.md). |

## 18. Carte mentale

Propre à Notak, d'après Xmind 26.05 : le comportement de référence est dans `docs/XMIND.md`.

| Fonctionnalité | État | Reste |
|---|---|---|
| Élément « Carte mentale » sur la toile, aperçu réduit, ouverture en grand | ✅ | Dans le tiroir « Plus » ; double-clic ou Entrée l'ouvre, l'adresse `/t/…/e/…` aussi. |
| Sujets enregistrés un par un (saisies simultanées sans perte), annuler et rétablir | ✅ | Chaque sujet, relation, limite et résumé a sa clé dans la carte Yjs `arbres` (`coeur/arbresYjs.ts`) : deux écritures simultanées dans deux sujets restent toutes deux ; dans le même sujet, une seule gagne. Les cartes d'avant se lisent et rangent leurs sujets au premier geste. |
| Créer au clavier : enfant (Tab), frère (Entrée, Maj+Entrée), parent (Cmd+Entrée) | ✅ | Insert aussi ; titres « Sujet principal n », « Sous-sujet n » comme Xmind. |
| Éditer un titre (Espace, F2, frappe directe), sur plusieurs lignes | ✅ | Maj+Entrée va à la ligne ; un titre long passe à la ligne de lui-même. |
| Supprimer une branche, ou le sujet seul (Cmd+Retour arrière) ; dupliquer (Cmd+D) | ✅ |  |
| Naviguer aux flèches dans l'espace de la carte, étendre la sélection | ✅ | Maj+flèches et Maj+clic étendent la sélection. |
| Échanger avec un frère (Alt+Haut/Bas) | ✅ |  |
| Replier et déplier, tout replier, déplier jusqu'au niveau N | ✅ | Cmd+/, Cmd+Alt+/, Alt+Cmd+1…9 ; la pastille compte les sujets cachés et se clique. |
| Revenir au central (Cmd+R), afficher la branche seule (Cmd+;) | ✅ | Échap ou Cmd+; ramènent la carte entière. |
| Glisser un sujet pour le rattacher, l'insérer ou le détacher (Maj inverse) | ✅ | La cible se signale pendant le glisser (cadre du futur parent, trait d'insertion). |
| Sujet flottant | ✅ | Double-clic dans le vide ; il se glisse où l'on veut, ou se rattache. |
| Structure carte : équilibrée, non équilibrée, horaire, antihoraire | ✅ | Menu « Structure » de la carte ouverte ; non équilibrée : « À droite » règle le nombre de principaux à droite. |
| Structure logique et accolade | ✅ | À droite et à gauche. |
| Structure organigramme et arbre | ✅ | Organigramme vers le bas ou le haut, arbre à droite ou à gauche. |
| Structure chronologie | ✅ | Horizontale (branches alternées dessous, dessus) et verticale (alternées à droite, à gauche). |
| Structure arête de poisson | ✅ | Tête à gauche ou à droite. |
| Structure matrice | ✅ | En lignes ou en colonnes. |
| Structure par sujet, héritée par défaut | ✅ | « Suivre le sujet parent » la retire. |
| Carte compacte | 🟡 | Marges des sujets et écarts resserrés, sans l'emboîtement des branches de Xmind. |
| Branches libres | ✅ | Une branche glissée reste où on la lâche (carte seulement) ; éteindre le réglage remet tout en place. |
| Chevauchement des sujets, sujet flottant flexible | ✅ | Un sujet lâché sur un autre y reste ; un flottant glissé ne se rattache à rien ; Maj inverse l'un et l'autre. |
| Onglet Carte mentale du panneau de format : les blocs de l'onglet Map de Xmind, dans son ordre | 🟡 | Chaque réglage fait son geste (annulable), change le rendu et fait l'aller-retour `.xmind` ; pas encore éprouvé à l'écran. Voir `docs/XMIND.md` § 9. |
| Squelette : une structure et un style complet par rang, choisis dans une fenêtre de groupes repliables | ✅ | Cinquante et un squelettes en huit groupes (12, 9, 6, 6, 6, 6, 3, 3), relevés sur ceux de Xmind (`notak-chantiers/interface-xmind/9-squelettes.md`) : par rang, la forme du sujet, la forme et l'épaisseur des branches, la police, la taille, la graisse, le remplissage, la bordure, l'effilé, le trait à main levée. Chaque vignette est une petite carte à la structure et au style du squelette, aux couleurs de la carte ; la carte du squelette montre celle du squelette courant. Le choix efface les structures des principaux, la police et la largeur de ligne globales, les largeurs de sujets ; les couleurs restent au thème, le style posé sur un sujet reste avant le squelette. Une carte sans squelette garde son rendu. Tableau-arbre et grille écartés (`docs/XMIND.md` § 9). |
| Une carte neuve a le squelette de Xmind : courbes organiques depuis le central, coudes arrondis ensuite | ✅ | Carte posée sur la toile ou nouvelle feuille (`carteNeuve`). |
| Thème de couleur : sélecteur, variantes, liste (Favori, Ma couleur, Coloré, Classique), alterner | ✅ | Douze thèmes à nous ; les favoris et les thèmes à soi sont des préférences de la personne (navigateur). |
| Créer, modifier, renommer, dupliquer, supprimer un thème de couleur à soi | ✅ | Six couleurs, un nom, l'aperçu des variantes ; la carte garde les couleurs du thème qu'elle utilise. |
| Couleur de l'arrière-plan, et le nuancier (45 couleurs, hexa, opacité, thème actuel, récents) | ✅ | Le sélecteur natif émet quand on le lâche. |
| Police globale, police CJK | ✅ | Vingt polices latines et quatorze CJK que les systèmes ont ; les récentes en tête. Pas de fichier de police fourni. |
| Largeur de la ligne de branche, branches effilées | ✅ | Cinq niveaux, puis les mêmes effilés. |
| Branche colorée et jeux de couleurs des branches | ✅ | Le jeu du thème et neuf jeux à nous ; éteinte, la couleur de toutes les branches. |
| Équilibrer la carte | ✅ | Allumée : sens horaire ; éteinte : carte non équilibrée (le nombre de branches à droite se règle dessous). |
| Justifier l'alignement du sujet, afficher toutes les notes, colorier les flottants, couleur de relation | ✅ | |
| Thèmes personnalisés (vue secondaire) | 🟡 | Créer d'après la carte, appliquer, renommer, dupliquer, supprimer. Pas d'éditeur de thème à part (« Mettre à jour d'après la carte »), et la vue ne se ferme pas quand on choisit un sujet. |
| Relation entre deux sujets : courbe réglable, pointes, titre | ✅ | Maj+Cmd+R puis clic sur la cible ; deux points de contrôle à tirer, un titre (double-clic) ; onglet Style : courbe, droite, anguleuse, zigzag (les trois « souples » se tracent comme leurs sœurs), onze pointes au départ et à l'arrivée, sept motifs, épaisseur, couleur, texte. |
| Limite autour d'une plage de frères | ✅ | Maj+Cmd+B ; un titre au double-clic ; onglet Style : neuf formes, remplissage (opacité jusqu'à 20 %), bordure, texte. |
| Résumé d'une plage de frères | ✅ | Bouton « Résumé » : une accolade et un sujet de résumé, qui peut avoir ses enfants ; onglet Style : cinq formes d'accolade (motif, couleur, épaisseur) et le style du sujet de résumé. |
| Note en texte riche sur un sujet | ✅ | Maj+Cmd+N ou l'icône du sujet : un popover de 400 × 280 posé près du sujet (gras, italique, barré, souligné, listes, lien), écrit dans la carte quand on le quitte. |
| Étiquettes | ✅ | Maj+Cmd+L. |
| Lien web ou vers un autre sujet | ✅ | Cmd+K ; l'icône ouvre l'adresse ou va au sujet. |
| Image sur un sujet | 🟡 | Maj+Cmd+I, depuis un fichier ; pas encore éprouvée à l'écran, ni de poignée pour la taille. |
| Marqueurs : priorité, avancement, drapeaux, étoiles, personnes… | ✅ | Un par groupe ; Cmd+1…7 pour les priorités. Dessins et icônes à nous. |
| Tâche à cocher, numérotation des enfants | ✅ | Cmd+Alt+T ; la case se coche d'un clic. Numérotation 1, I, A, a, avec ou sans le numéro du parent. |
| Rang : important, secondaire, barré | ✅ | Maj+Alt+1, 2, 3, 0. |
| Formes de sujet | ✅ | 47 formes en quatre groupes (basiques, avancées, ponctuation, organigramme) : cercle, nuage, étoile, cœur, flèches, signes, symboles d'organigramme… ; chacune se dessine à l'écran, en vignette et dans le `.xmind`. |
| Styles de branche, épaisseur, effilé, couleurs arc-en-ciel | ✅ | Coude arrondi, coude, droite, courbe, courbe organique (celle de Xmind : un arc qui quitte le parent presque en travers), anse, pli, pli arrondi, tracés comme ceux de Xmind ; sept motifs dont la main levée, ou aucun ; onze pointes de fin ; cinq épaisseurs, effilées pour toutes les formes (la largeur décroît le long du trajet, de 3,6 épaisseurs au départ pour la courbe, 3 pour la droite et l'anse, 2,4 pour les coudes, à 1 à l'arrivée) ; « Branche colorée » et série de couleurs au choix, ou une seule couleur. |
| Texte, remplissage et bordure d'un sujet | ✅ | Onglet Style, comme celui de Xmind : police, taille, graisse (100 à 900), italique, barré, souligné, casse, alignement, couleur ; remplissage (plein, hachures, main levée) et bordure (motif, épaisseur, couleur) ; largeur imposée. L'encre du texte se choisit seule sur un remplissage foncé. |
| Onglet Style du panneau de côté | ✅ | Une vue par sélection (sujet, plusieurs, relation, limite, résumé, rien) ; sections repliables ; sélecteur de couleur (nuancier 9 × 5, hexadécimal, opacité, récentes) ; mettre à jour le niveau ou les sous-sujets ; numérotation. Pas de bulle ni de zone (écartées). |
| Thèmes de carte | ✅ | Douze thèmes à nous : Classique (suit le clair et le sombre de Notak), Pastel, Nuit, Sobre, Papier, Vif, Aurore, Océan, Forêt, Braise, Lavande, Ardoise. |
| Appliquer au même rang, réinitialiser, copier et coller un style | ✅ | Alt+Cmd+U, Cmd+Alt+0, Cmd+Alt+C, Cmd+Alt+V ; l'onglet Style propose aussi « Mettre à jour » (même niveau, ou sous-sujets) et « Réinitialiser le style ». |
| Mode plan | ✅ | Maj+Cmd+M ou le bouton du plan : une page de 832 au plus (central 32, principaux 24, puis 16), puces ou chevrons, pastille du nombre de sujets cachés, notes et étiquettes sous le titre ; Entrée, Tab, Maj+Tab, Alt+flèches, Cmd+/ ; le zoom du plan va de 80 à 300 %. |
| Mode Zen | ✅ | Cmd+Alt+F : la carte seule, en plein écran quand le navigateur le permet ; Échap en sort. |
| Barre du bas : feuille, compteur de sujets, zoom, quatre boutons | 🟡 | Compteur « Sujets: s / n » et son popover (sujets, mots, caractères), menu du zoom de 2 à 800 %, mini-carte au-dessus de la barre, plan, Zen, Pitch. La feuille est une carte posée sur la toile : « + » et « Nouvelle feuille » en posent une neuve à droite, « Dupliquer » une copie ; une seule feuille par élément. Le bouton Gantt est affiché, grisé : le Gantt n'est pas construit. |
| Panneau de gauche : plan, notes, étiquettes | ✅ | ⌘[ ou le bouton à côté de l'accueil. Plan avec recherche (mots entiers, casse) et saut au sujet ; toutes les notes de la carte ; marqueurs, étiquettes et tâches à cocher pour mettre leurs sujets en évidence. Pas de chercher-remplacer. |
| Pitch : réglages de la carte et des sujets | ✅ | Onglet Pitch : aperçu rejoué au survol, sept thèmes, rapport d'aspect, sujet / résumé / sous-sujets comme diapositive (Auto, Visible, Masqué), position de l'image, livraison, cinq mises en page. Aller-retour `.xmind` par les propriétés de style de Xmind (emplacement déduit, pas encore éprouvé dans Xmind). |
| Présentation Pitch | 🟡 | Cmd+Alt+P : une diapositive par sujet selon les réglages (listes déroulées étape par étape), plein écran, barre qui s'estompe, touches et raccourcis de Xmind (⇧→ passe la branche, ⇧← revient au parent, A, ?). Pas de vue du présentateur ni de seconde fenêtre. |
| Chercher dans la carte | ✅ | Cmd+F : titres, étiquettes et notes, sans accents ; Entrée va au suivant. |
| Importer un fichier .xmind | ✅ | Déposé sur la toile : une carte par feuille, images comprises. Éprouvé sur les 36 modèles de Xmind et sa démo. Les fichiers de Xmind 8 (content.xml) sont refusés avec un avis. |
| Exporter en .xmind | 🟡 | Dialogue d'export de la carte ouverte, ou menu des cartes choisies (une feuille par carte) ; aller-retour vérifié par la lecture de Notak, pas encore rouvert dans Xmind lui-même. Le fond, les polices, la largeur et les couleurs des branches, et les réglages de l'onglet Carte s'écrivent avec les clés de Xmind (`docs/XMIND.md` § 9) ; le squelette de la carte s'écrit avec son identifiant de Xmind, ses structures et le style de chaque rang (relu, il redonne le squelette) ; les thèmes de Notak ne sont pas traduits. Le style des sujets, relations, limites et résumés est écrit (`style.properties`, `customWidth`) et relu sur les 36 modèles de Xmind ; les thèmes de couleur ne sont pas traduits. |
| Texte de la carte dans la recherche et l'export texte du tableau | ✅ | L'export la rend en liste indentée. |
| Panneau d'icônes : Marqueur, Autocollant, Illustration | ✅ | Le smiley l'ouvre ; groupes repliables, un marqueur par groupe, 58 marqueurs en 7 groupes. Les autocollants (emojis) et les illustrations (icônes Tabler en couleur) ont les catégories de Xmind, pas ses dessins (docs/XMIND.md § 9). |
| Groupes de marqueurs à soi, légende | ✅ | « Nouveau groupe », images importées, renommer, déplacer, supprimer ; la légende se montre sur la carte. |
| Autocollants et illustrations sur un sujet | 🟡 | À la place de l'image ; glissés ou cliqués. Emojis et icônes Tabler, pas les 468 + 349 dessins de Xmind ; pas éprouvés dans Xmind lui-même (ils partent en SVG). |
| Menus contextuels : sujet, fond, relation, limite, zone, pastilles | ✅ | Chaque entrée appelle un geste ; celles qui dépendent d'une fonction absente de Notak sont retirées (docs/XMIND.md § 10). |
| Copier, couper, coller des branches | ✅ | Cmd+C, Cmd+X, Cmd+V, et le menu ; la branche est gardée dans la carte ouverte, pas dans le presse-papiers du système. |
| Zone | 🟡 | Autour de flottants ou tracée ; se tire, se titre, s'ajuste. Pas de poignée de redimensionnement, ni de couleur au panneau. |
| Tâche planifiée : durée, dates, avancement | ✅ | Éditeur en popover ; une ligne sous le titre. Aller-retour .xmind par une extension à nous. |
| Étiquettes en popover | ✅ | Maj+Cmd+L, près du sujet ; sur plusieurs sujets, ajoute à tous. |
| Lien vers une page web ou un sujet, en popover | ✅ | Cmd+K ; liste filtrable pour un sujet. |
| Pièce jointe | ✅ | Un fichier rangé comme les images ; `href xap:attachments/…` dans le .xmind. |
| Note audio | 🟡 | Le micro du navigateur ; non éprouvée sur un vrai micro dans cette passe. |
| Équation en LaTeX | ✅ | Temml (MathML) ; aperçu à mesure, Cmd+Entrée valide. |
| Grille, tableau-arbre | ➖ | Écartés (docs/XMIND.md § 2). |
| Commentaire sur un sujet | ✅ | « Commenter » (⌥⌘M) au menu du sujet ; épingle au coin du sujet avec son compte et le point du nouveau, le même fil que la toile, état résolu, lecture seule respectée, un commentateur y écrit (et rien d'autre) ; supprimer le sujet emporte son fil (annulable). Pas dans le .xmind. Reste : un visiteur par lien ne commente pas encore une carte (docs/XMIND.md § 16). |
| Gantt, IA, collaboration propre à Xmind, vidéo web | ➖ | Écartés (docs/XMIND.md § 6). |

## 19. Document à blocs

Propre à Notak, d'après Notion 7.24 : le comportement de référence est dans `docs/NOTION.md`. Le moteur vit
dans `packages/tableau/src/blocs/`, pour resservir à d'autres éléments.

| Fonctionnalité | État | Reste |
|---|---|---|
| Un id stable sur chaque bloc, le document relu comme des enregistrements de blocs | ✅ | `blocs/ids.ts`, `blocs/modele.ts` (`blocsDe`). |
| Tout bloc de texte porte des enfants (blocs à plat rangés par leur retrait) ; un bloc emporte ses enfants | ✅ | `blocs/plats.ts`, `blocs/rang.ts` ; les documents d’avant et les notes s’ouvrent aplatis (`blocs/migration.ts`). |
| Entrée, Retour arrière, Suppr et Tab selon les règles de Notion par type de bloc | ✅ | `blocs/clavier.ts` ; chaque geste est un pas d’annulation, la frappe se groupe sur 700 ms. |
| La page de Notion : plein écran, colonne de 720 px, titre de 40 px, espacements et couleurs mesurés | ✅ | Mesurés en direct dans Notion ; la colonne d’outils à la Milanote est retirée. |
| Un vieux client ouvre un bloc inconnu en lecture seule, sans rien perdre | ✅ | Le texte se dessine réduit à ce qu’il connaît, un avis dit pourquoi (`blocs/lisible.ts`). |
| Titres 1 à 3, titres dépliants | ✅ | Un titre rendu dépliant range dessous les blocs jusqu’au prochain titre de son rang. |
| Listes à puces, numérotées (1, a, i selon la profondeur), tâches | ✅ | « 3. » en tête fait une liste qui part de 3. |
| Dépliant | ✅ | → Notak : ouvert ou fermé pour tout le monde (Notion le garde par personne). |
| Citation, encadré avec icône, séparateur | ✅ |  |
| Code avec langage, bouton Copier, retour à la ligne | ✅ | Barre au survol (langage, Copier), coloration selon le langage, sans dépendance ; le rendu figé reste monochrome. |
| Image avec largeur, alignement et légende | ✅ | Poignées de largeur sur les bords, barre au survol (alignement, « Légende »), légende écrite sur place. |
| Aperçu de lien | ✅ | Par « / » ou en collant une adresse (« coller comme » : Lien, Aperçu) ; le titre et l'image viennent du serveur, l'édition locale montre l'adresse seule. |
| Menu « / » : filtre par mots-clés, catégories, couleurs et actions | ✅ |  |
| Raccourcis markdown en début de bloc et en ligne | ✅ | `>` fait un dépliant dans le document, une citation dans la note. |
| Remplacements typographiques (→, —, …, ≥, guillemets) | ✅ | Guillemets “ ” comme chez Notion. |
| Collage et copie : Markdown, HTML (Google Docs, Notion), code, adresse ; copie en Markdown et HTML | 🟡 | « Coller comme » propose Lien et Aperçu ; le collage de fichiers reste. |
| Flèches à travers les blocs sans texte, ⌘A en deux temps | ✅ |  |
| Transformer en (menu du bloc, bulle, ⌘⌥0…8) | ✅ | ⌘/ ouvre le menu du bloc, comme chez Notion. |
| Couleur de texte et de fond, sur un bloc ou un passage | ✅ | Les neuf teintes mesurées dans Notion, dans les deux thèmes ; ⌘⇧H reprend la dernière. |
| Bulle de mise en forme sur une sélection, éditeur de lien (⌘K) | ✅ | Le panneau vertical de Notion 7.24, en bas à droite de la sélection. |
| Poignée ⋮⋮ et bouton + au survol, menu de bloc filtrable | ✅ | Supprimer, Dupliquer, Transformer en, Couleur, Copier le lien, Commenter. |
| Sélection de blocs : Échap, Maj+flèches, Maj+clic, ⌘+clic, rectangle | ✅ | Le rectangle part de la marge, du vide ou du fond d’une colonne. |
| Supprimer, dupliquer (⌘D), monter et descendre (⌘⇧↑/↓), imbriquer (Tab) | ✅ | Les copies de ⌘D restent choisies. |
| Glisser un bloc ou une sélection, ⌥ copie | ✅ | Le retrait du dépôt se choisit à la souris ; fantôme, défilement automatique. |
| Colonnes : dépôt sur le côté, largeurs aimantées, dissolution | ✅ | Aussi par « / » ; écart de 46 px, elles ne s’empilent pas. |
| Copier le lien d'un bloc, l'adresse amène au bloc | ✅ | `/t/…/e/…#<bloc>` : le bloc vient à l’écran et clignote. |
| Icône et couverture de la page | ✅ | Icône parmi 48 émojis, visible sur la carte ; couverture importée de l’appareil, recadrée en la tirant. |
| Police, petit texte, pleine largeur | ✅ |  |
| Document écrit à plusieurs en direct, curseurs des autres | ✅ | Le fragment Yjs du document, comme la note ; la copie JSON reste pour l’aperçu, l’export et la recherche. |
| Document dans la recherche du serveur et l'export texte du tableau | ✅ | Dépliants exportés ouverts, colonnes à la suite. |
| Bases de données, sous-pages, blocs synchronisés, bouton, équation, onglets | ➖ | Écartés pour l'instant (docs/NOTION.md § 2). |
| Verrouillage, table des matières flottante, historique de page | ➖ | Écartés (docs/NOTION.md § 9). |
