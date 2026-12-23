# Journal des modifications (Changelog)

Toutes les modifications notables apportées à ce projet seront documentées dans ce fichier.

## [1.3.17] - 2026-12-23

### Une séance MyProjector pour préparer et présenter

- **Programme** et **Projection** conservent votre autorisation quand vous ouvrez Notes et revenez avec un sermon. Le menu de séance demande confirmation avant de vous déconnecter. La fermeture complète de l’application termine la séance.
- Dans **Programme**, modifiez vos textes, ajoutez des versets, citations ou photos et importez un fichier agenda compatible. Les photos passent par le fichier JSON.
- Dans **Projection → Mode prédicateur**, retrouvez une note déverrouillée par thème, date ou passage et suivez le temps restant. Gardez ce mode ouvert pour les vibrations. Les notes privées restent sur le téléphone.
- Avec MyProjector 0.6.5, recevez une consigne et acceptez une copie des textes partagés par la régie. Pour l’accès à distance, configurez Tailscale sur les deux appareils puis utilisez le QR VPN du PC.
- Les requêtes sont suspendues en dehors de Projection. Plusieurs dépendances ont reçu des correctifs de sécurité.

## [1.3.16] - 2026-12-22

### Des notes à la projection

- Dans **Notes → ⋯ → MyProjector**, préparez une note existante ou utilisez le modèle **Sermon MyProjector** avec son exemple en malagasy.
- Vérifiez les diapositives avec **Précédent** et **Suivant**. Une ligne vide change de diapositive. Commencez chaque ligne privée par `//` pour la garder dans la note.
- Ajoutez les diapositives choisies au programme, envoyez le sermon seul ou partagez un fichier avec la régie. La copie du programme est indépendante du verrouillage de la note.
- Avec MyProjector 0.6.4, le fichier du sermon seul peut compléter l’agenda en cours. Pour un texte de plus de 7 500 caractères, privilégiez le fichier.

## [1.3.15] - 2026-12-22

### Connexion et transfert vers MyProjector

- Avec MyProjector 0.6.3, scannez le QR Adventools du PC pour remplir son adresse. Saisissez le code de session et faites valider votre téléphone sur le PC.
- Dans votre préparation, touchez **Transférer au PC** puis **Envoyer mon programme**. Sur le PC, choisissez **Ajouter à l’agenda**. Le rôle Prédicateur ou Opérateur est nécessaire.
- En mode Opérateur, passez directement au prochain élément du programme. Les boutons de navigation entre diapositives restent disponibles.
- La télécommande indique l’adresse Wi-Fi du téléphone quand elle est disponible et aide à identifier les problèmes de connexion.

## [1.3.14] - 2026-12-22

### Télécommande intégrée

- Avec MyProjector 0.6.2, activez la télécommande sur le PC, puis ouvrez **Outils → MyProjector → Télécommande** sur Android.
- Sur le même Wi-Fi privé, entrez l’adresse du PC et le code de session. Comparez les identifiants et attribuez un rôle sur le PC.
- Suivez la diapositive actuelle et la suivante. Selon votre rôle, naviguez, pilotez le direct ou envoyez votre programme à la régie.
- La télécommande peut utiliser le point d’accès du PC sans Internet. Les actualisations s’arrêtent quand vous quittez son écran.

## [1.3.13] - 2026-12-22

### Projection avec MyProjector
- Préparez un programme dans Outils → MyProjector. Ajoutez les versets et les cantiques depuis leur fiche, insérez des annonces et réorganisez les interventions.
- Partagez le fichier JSON pour conserver l’ordre et les références de playback. Les pistes sont à télécharger sur le PC.
- Pour un envoi de texte sur le Wi-Fi privé, vérifiez l’adresse de la régie et relisez le brouillon dans le navigateur avant envoi. Utilisez MyProjector 0.6.1 ou une version ultérieure.
- Les tests de partage et de validation de l’adresse locale sont désormais exécutés avant la construction de l’APK.

## [1.3.12] - 2026-12-21

### École du sabbat
- « Boky Mivelatra » apparaît dans « Lesona Zatovo ». Les leçons et les réglages utilisent la classe publiée pour chaque trimestre et conservent ce classement hors ligne.
- Le changement rapide de langue ignore les réponses tardives de la langue précédente.

### Maintenance
- Mise à jour de dépendances de lecture Markdown, de traitement des liens et de compilation Android.

## [1.3.11] - 2026-12-20

### Notes verrouillées
- Lors de la création ou de la modification du PIN, le journal et les paramètres demandent de saisir le nouveau code deux fois. En cas de différence, le code actuel reste inchangé.
- Un code PIN valide reste utilisable si son transfert vers le stockage sécurisé échoue. Le journal vérifie le code avant le transfert et relit la copie avant de retirer l’ancienne valeur.
- Le journal distingue un code incorrect, un code absent et une erreur de lecture du stockage.
- La consultation seule ne réécrit plus la note. Si son contenu est illisible, l’application empêche son remplacement par du texte vide lors de l’enregistrement, de la sauvegarde ou de la restauration.

**Installation** — Mettez à jour l’application existante en conservant ses données. Ne la désinstallez pas et ne réinitialisez pas le PIN.

---

## [1.3.10] - 2026-12-19

### Lecture à voix haute
- Les textes longs sont découpés en phrases courtes. La voix du téléphone réessaie une fois en cas d’erreur et reprend au début de la phrase interrompue après une pause.
- Dans **Paramètres → Lecture**, retrouvez la vitesse, le stockage des modèles, les 15 modèles téléchargeables et les voix du téléphone. Le catalogue accueille l’arabe, le hindi, le polonais, le roumain, le russe, le swahili, le vietnamien et le yoruba.
- Les modèles locaux préparent au maximum deux extraits audio temporaires. L’application les nettoie après lecture et libère le modèle en mémoire. Une erreur de modèle hors ligne ne déclenche plus de lecture par un fournisseur externe.

### Notes
- L’en-tête du journal est plus compact. Le bouton de statistiques affiche les compteurs à la demande.
- Dans une note, utilisez le bouton d’agrandissement pour masquer les outils et le menu **…** pour les actions secondaires. Le changement de dossier conserve les notes.
- La recherche, l’historique, les notes rapides et la lecture groupée excluent les notes verrouillées et la corbeille.
- Les deux écrans acceptent les codes PIN de 4 à 8 chiffres. Sur mobile, le PIN existant est transféré vers le stockage sécurisé de l’appareil.
- La note et ses pièces jointes sont enregistrées ensemble. Le nettoyage préserve les fichiers encore utilisés par d’autres notes.

### Maintenance
- Mise à jour de dépendances de sécurité et ajout de tests automatiques avant la construction de l’APK.

---

## [1.3.9] - 2026-12-17

### 🐛 Corrections
- *Bible* : la lecture « Verset » lit bien le verset choisi. La feuille de lecture affiche les numéros de versets et permet d'en choisir un précis (par exemple le 22 en bas de page) au lieu de rester bloquée sur le premier verset visible en haut.
- *Lecture à voix haute* : les numéros de versets et de chapitres ne sont plus lus dans la Bible, ce qui rend la lecture plus fluide. Pour la voix malgache MMS, les chiffres, dates, heures et montants sont convertis en mots malgaches comme avec MG-Voca.
- *Réglages → Voix de lecture* : champ de recherche pour filtrer la liste des voix, et message clair quand aucune voix ne correspond.

### ⚡ Optimisations
- *Bible* : chaque ligne de verset est mémoïsée ; le défilement ne redessine plus tous les versets affichés.
- *Bible* : le contenu de tout un livre n'est chargé qu'au moment de lancer la lecture « Livre », et non plus à chaque ouverture de la feuille de lecture.

---

## [1.3.8] - 2026-12-17

### ✨ Nouveautés
- *Voix de lecture* : catalogue de voix téléchargeables à la demande et supprimables à tout moment — MG-Voca (malgache, femme/homme) et voix neuronales MMS (malagasy, français, anglais, espagnol, allemand, portugais, environ 37 Mo chacune). Une fois téléchargée, chaque voix fonctionne **hors ligne** ; sans connexion, la voix du téléphone prend le relais.
- Un message clair, dans les paramètres et dans la feuille de lecture, indique ce qui marche hors ligne : Internet n'est nécessaire que pour télécharger une voix.
- *Lecture à voix haute dans toute l'application* : un bouton discret dans l'en-tête de la Bible, des notes, des leçons, des hymnes et de Mofon'aina. La feuille de lecture permet de choisir la portée (verset / chapitre / livre, cette note / toutes les notes, jour / leçon complète, cantique, méditation), la langue, la vitesse et la voix.
- Mini-barre flottante, visible seulement pendant la lecture : titre, passage, pause/reprise et arrêt.

### 🔧 Technique
- Moteur MMS-TTS sur le téléphone avec ONNX Runtime (VITS quantifié, environ 37 Mo par langue) ; téléchargement avec progression et vérification de la taille. Voix MMS sous licence CC BY-NC 4.0 (usage non commercial).
- La lecture partagée gère la pause/reprise et diffuse son état aux écrans.

---

## [1.3.7] - 2026-12-17

### ✨ Nouveautés
- *Mofon'aina* : La méditation du jour est **lue par une vraie voix malgache** (MG-Voca), et non plus par la voix française du téléphone sur une transcription approchée. Deux voix au choix : **Vehivavy** (femme) ou **Lehilahy** (homme). Les nombres, les dates, les heures et les montants en ariary sont dits en malgache (« faha-10 » → « fahafolo », « 18/11/2026 » → « valo ambin'ny folo Novambra… »).
- La voix se télécharge **une seule fois** (21 Mo), à la première lecture ou depuis les paramètres ; elle fonctionne ensuite **sans Internet**. Sans elle, la lecture se fait comme avant avec la voix du téléphone.
- *Paramètres* : nouveau groupe **Voix malgache** — choisir la voix (un extrait est lu pour l'entendre), télécharger ou supprimer la voix.

### 🔧 Technique
- Synthèse sur le téléphone avec ONNX Runtime ; la phrase suivante est calculée pendant que la précédente est lue, sans blanc entre elles.
- Traitement du texte malgache transposé de mg-voca (Apache 2.0), vérifié identique à l'original (même empreinte, mêmes jetons).
- Construction de l'APK : 4 Go de mémoire pour Gradle (bibliothèques natives d'ONNX Runtime).

---

## [1.3.6] - 2026-11-01

### ✨ Nouveautés
- *École du sabbat* : Les **langues disponibles sont désormais lues depuis le serveur** — 95 langues au lieu de 3 pour les leçons et 6 pour l'audio et la vidéo. Chaque langue s'affiche dans sa propre écriture (中文, አማርኛ, Kiswahili…), le malgache, le français et l'anglais restent en tête de liste, et un champ de recherche permet de trouver sa langue sans faire défiler. Une langue ajoutée sur le serveur apparaît sans mise à jour de l'application.
- *Mofon'aina* : Le livret publie pour chaque jour le **Diabe**, le **Velomin'ny teniny** et l'**heure du coucher du soleil** des sabbats. Ces informations étaient téléchargées mais n'étaient affichées nulle part ; elles apparaissent maintenant en une ligne discrète sous le verset du jour. Le Diabe s'ouvre d'un appui dans la Bible.
- *Mofon'aina* : Le **jour de la semaine du livret** est affiché tel qu'il est publié. « Sabata » s'affiche enfin « Sabata » au lieu de « Saturday ».

### 🐛 Corrections
- *École du sabbat* : Hors-ligne et dans une langue jamais encore synchronisée, le filtre du haut affichait les catégories **malgaches** quelle que soit la langue choisie. Il n'affiche plus de catégorie inventée.
- *École du sabbat (audio et vidéo)* : Une langue sans contenu publié affichait « Aucun résultat », impossible à distinguer d'un filtre trop restrictif. Un message clair invite désormais à changer de langue.
- *École du sabbat* : Si le serveur principal ne répond pas, l'application bascule sur le serveur miroir pour **toutes** les langues, et non plus seulement pour l'anglais.

### 🔧 Technique
- *Mofon'aina* : Les méditations ne sont plus relues et réanalysées depuis le disque à chaque appel (environ 450 Ko, plusieurs fois par ouverture d'écran). Elles sont gardées en mémoire avec un index par date, et le cache est invalidé dès que le widget réécrit le fichier depuis son propre processus.
- Suppression de l'ancien écran de leçons `lesona_v1` (1 900 lignes), restée accessible comme route et porteuse de sa propre liste de langues figée.

---

## [1.3.5] - 2026-10-19

### 🐛 Corrections
- *École du sabbat (Malagasy)* : Le filtre du haut utilise désormais les **catégories réellement publiées** (« Lesona Lehibe », « Lesona Tanora Zokiny », etc.) au lieu d'une liste fixe. Il ne mélange plus toutes les classes dans « Lesona Lehibe » : une classe qui n'existe pas dans les leçons disponibles affiche « Tout » plutôt qu'un contenu qui ne lui correspond pas.
- *École du sabbat* : La **classe EDS** des paramètres est maintenant alimentée par les mêmes catégories que l'écran des leçons. Choisir une classe ouvre directement le bon filtre, et les anciennes valeurs (ex. « Lesona Lehibe (+ 35 taona) », « Lesona Tanora zokiny (19-35 taona) ») sont reconnues et migrées.
- *École du sabbat* : Les **titres des leçons** se rafraîchissent réellement. Le cache est désormais propre à chaque trimestre (plus de titre d'un trimestre affiché sur un autre), il expire au bout de 6 heures, et le bouton de rafraîchissement force la mise à jour des titres. Un appui sur le bouton depuis un trimestre ouvert le rafraîchit sans quitter la page.

### ✨ Améliorations
- *Mofon'aina* : La liste du trimestre s'ouvre sur la méditation du jour, puis les jours suivants, au lieu de démarrer au premier jour du livret. La liste reste entièrement défilable (mois précédents et suivants).

---

## [1.3.4] - 2026-09-29

### ✨ Nouveautés
- *Mofon'aina* : Ajout du **4ᵉ trimestre 2026** — « Ny Fanjakan'ny Lanitra », 91 méditations du 27 septembre au 26 décembre, avec pour chaque jour le psaume, le plan de lecture et l'heure du coucher du soleil des sabbats.
- *Mofon'aina* : Les nouveaux trimestres publiés sont désormais **détectés automatiquement**. Plus besoin de mettre à jour l'application pour recevoir un nouveau livret.

### 🐛 Corrections
- *Mofon'aina* : La lecture du jour était introuvable lorsque le livret et le trimestre calendaire ne coïncidaient pas — c'était le cas du 27 au 30 septembre, le livret du 4ᵉ trimestre commençant avant octobre.
- *École du sabbat* : Un trimestre téléchargé alors que toutes ses leçons n'étaient pas encore publiées restait figé. Le bouton de rafraîchissement ne relançait rien s'il avait déjà synchronisé dans la journée, et il fallait tout supprimer pour récupérer les leçons manquantes.
- *École du sabbat* : Une **mise à jour** récupère maintenant uniquement les leçons parues depuis le dernier téléchargement, sans retélécharger celles déjà présentes ni perdre vos surlignages. La carte du trimestre affiche l'avancement (par exemple « 9/13 leçons »).
- *École du sabbat* : Une coupure de connexion en cours de téléchargement ne fait plus tout perdre ; la mise à jour suivante reprend là où elle s'était arrêtée.
- *École du sabbat* : La suppression d'un trimestre efface désormais réellement tous ses fichiers, et l'espace occupé affiché est correct.

### 🔧 Technique
- Première version signée avec la clé officielle d'Adventools (voir l'avertissement ci-dessous).
- Les APK sont désormais construits et publiés par GitHub Actions.

---

## [1.3.0] - 2026-05-22

### ✨ Nouveautés & UX
- *Bible (Lecture)* : La sélection d'un verset pour afficher les options de surlignage/partage se fait désormais via un **appui long** (au lieu d'un appui simple) pour éviter les clics accidentels lors de la lecture.
- *Notes (Design)* : Amélioration drastique du rendu **Markdown**. Les listes, textes en gras, italiques et l'alignement des textes sont désormais parfaitement compatibles et s'affichent correctement sans briser le style des notes.
- *Paramètres (Notifications)* : Le choix de la durée de l'avertissement "Avant l'heure d'étude" (ex: 5 minutes avant, 10 minutes avant) s'affiche désormais dans une magnifique fenêtre Modale intuitive, au lieu du système d'alerte Android classique.

### 🔧 Technique & Corrections
- *Fiabilité des Notifications Android* : Résolution majeure du système de notification de rappel de l'École du Sabbat. 
  - Ajout des permissions système `SCHEDULE_EXACT_ALARM` et `USE_EXACT_ALARM` pour s'assurer qu'Android respecte les alarmes exactes malgré les modes d'économie d'énergie (Doze mode).
  - Correction du bug où les notifications se déclenchaient "toutes en même temps" à l'ouverture de l'application. L'application ne force plus la recréation des tâches en arrière-plan si elles sont déjà bien programmées.
- Mise à jour de la version de l'application vers *1.3.0*.

---

## [1.2.1] - 2026-04-27

### ✨ Nouveautés (Hymnes & Cantiques)
- *Mélodies Similaires* : Ajout d'une fonctionnalité permettant de voir tous les chants utilisant la même mélodie. Un bouton dédié apparaît désormais sur la page du chant.
- *Pavé Numérique Premium* : Remplacement du clavier système par un pavé numérique personnalisé et stylisé pour une recherche de chants plus rapide et intuitive.
- *Aperçu en Temps Réel* : Le titre du chant s'affiche instantanément pendant que vous tapez le numéro sur le pavé numérique.

### 📄 Améliorations du Lecteur PDF
- *Mémorisation de la Page* : L'application retient désormais votre position de lecture. À la réouverture d'un document, vous revenez exactement là où vous vous étiez arrêté.
* *Navigation Optimisée* : Refonte du bouton de changement de page pour le rendre plus visible et explicite.
- *Historique Global* : Les documents PDF consultés apparaissent maintenant dans la liste des "Lectures récentes" sur la page d'accueil.

### 🎨 Design & UX
- *Lisibilité* : Augmentation de la taille de la police pour le numéro du chant (ex: "CANTIQUE 123") et meilleur centrage des éléments.
- *Fluidité* : Optimisation des transitions et des délais de chargement pour un ressenti plus "Premium".

### 🔧 Technique
- Mise à jour de la version de l'application vers *1.2.1*.
- Incrémentation du *versionCode* à *5* pour le déploiement Android.
- Correction du système de migration de la base de données des cantiques.
