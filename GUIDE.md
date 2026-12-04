# Road Trip 389 : guide complet

App web installable (PWA) pour un road trip photo en zone sans réseau : route 389 (Baie-Comeau → Manic-5 → Fermont), puis route 500 / Trans-Labrador (Labrador City → Churchill Falls → Happy Valley-Goose Bay).

- **App en ligne :** https://roadtrip-389.vercel.app
- **Code :** https://github.com/onlymatt43/roadtrip-389 (branche `main`)
- **QR code de l'adresse :** `qr.png` (dans ce dossier)
- **Version de référence qui fonctionne :** branche `v1-voyage` (ne jamais la modifier)

---

## 1. Installer sur l'iPhone
1. Ouvre l'adresse dans **Safari** (pas Chrome : sur iPhone, seul Safari peut installer sur l'écran d'accueil).
2. Partager → **Sur l'écran d'accueil**.
3. Ouvre l'app **depuis l'icône** et accepte la localisation **« Lors de l'utilisation de l'app »**.
4. Fais une première synchro avec du réseau (météo + mise en cache).

Après une mise à jour du site : ferme l'app et rouvre-la **deux fois** pour charger la nouvelle version.

## 2. Avant de quitter le réseau (à faire avec du wifi)
- Toucher **Synchroniser** : charge la météo des 48 prochaines heures pour tous les spots (la météo couvre aujourd'hui + 2 jours).
- Onglet **Route** : ouvrir les liens Québec 511 et 511 NL, noter l'état des routes dans les cases (les liens ne marchent pas sans réseau).
- **Réglages** : vitesse moyenne (70 km/h par défaut), autonomie du réservoir, marge de sécurité (20 %).
- Barre du haut : **Plein fait** ou entrer l'autonomie réelle en km.
- **Google Maps** : télécharger des cartes hors ligne (photo de profil → Cartes hors connexion → Sélectionner votre propre carte). Couvrir la 389 jusqu'à Fermont, puis la route 500 jusqu'à Goose Bay (2 ou 3 zones sur iPhone). Il n'y a rien à uploader dans Google Maps : le bouton « Y aller » lui envoie les coordonnées.
- Réglages iPhone → Affichage → Verrouillage auto → Jamais (si l'écran ne reste pas allumé).

## 3. Utilisation au quotidien
**Écran « Aujourd'hui »** : liste des spots dans l'ordre, avec distance (ligne droite × 1,3), heure d'arrivée, météo à l'arrivée, score photo, état de la lumière, bouton « Y aller ». Boutons **Fait ✅ / Sauter / Plus tard** : la liste se réorganise et les distances se recalculent depuis le spot précédent.

**Heure de départ** (cadre 🕒 en haut) : choisis une date et une heure pour comparer plusieurs départs (6 h, 8 h, 10 h…). Arrivées, météo, score et lumière se recalculent. « Départ maintenant » remet le temps réel. Si l'heure choisie est déjà passée, l'app calcule comme si tu partais maintenant. L'heure de départ est ignorée une fois l'itinéraire lancé.

**On commence l'itinéraire** : GPS toutes les ~1,5 min (écran allumé), écran maintenu allumé (Wake Lock), prochain spot, heure d'arrivée, temps sur place, avance/retard sur la lumière, une phrase de suggestion.

**Barre carburant (toujours visible)** : prochaine station et distance, puis l'écart jusqu'à la suivante. Bannière rouge si (autonomie × (1 − marge)) n'atteint pas la prochaine station, ou si elle ne permet pas de franchir la prochaine station + le tronçon suivant (« FAIS LE PLEIN à … »). Rappel orange à ≤ 15 km d'une station.

**Onglet Route** : liste des stations (celles déjà passées sont repliées dans « Stations déjà passées » quand le GPS est actif), avec « horaires d'hiver à vérifier » et l'avertissement ~248 km Relais Gabriel → Fermont. Notes manuelles sur l'état des routes.

**Onglet Voyages** : voyages multiples (« Manic-5 », « Labrador »), import KML, ajout d'un spot par GPS, réordonner avec ▲ ▼.

**Réglages** : vitesse, autonomie, marge, sens du trajet (aller/retour), mode nuit (rouge sombre), luminosité minimale, export/import JSON.

**Mode nuit** : bouton 🌙 en haut.

## 4. Spots : préchargés + import du KML
- **Les 35 spots du fichier `Route_389_et_Labrador_spots_photo.kml` sont préchargés dans l'app** (fichier `spots.js`). Ils se chargent une seule fois, au premier lancement, dans le **voyage actif** (par défaut « Manic-5 »). Si tu les as déjà importés à la main, il n'y a pas de doublons. Un spot que tu supprimes ne revient pas.
- Pour modifier la liste préchargée, il faut modifier `spots.js` et `dist/spots.js` (les spots déjà chargés sur un téléphone ne sont pas rechargés).
- Pour ajouter d'autres spots : Voyages → « Importer un fichier KML » (fichier depuis l'app Fichiers). Les .kmz sont aussi lus.
- Le fichier KML (35 spots, du sud au nord) a été testé : 35 sur 35 lus.
- Tous les spots vont dans **le voyage actif** (les dossiers du KML sont ignorés). Choix voulu : tous dans le même voyage pour avoir les distances entre chaque spot.
- Un deuxième import ne crée pas de doublons (même nom + même position).
- Tous les spots arrivent avec la lumière « Peu importe » : règle-la spot par spot (✎ Modifier) pour avoir les alertes de lever, heure dorée ou heure bleue.
- Un spot sans date s'affiche chaque jour ; avec une date, seulement ce jour-là.

## 5. Synchro et GPS (comportement exact)
- **Synchro automatique** : à l'ouverture, au retour en premier plan, au retour du réseau (`online`), toutes les 15 min app ouverte, réessai doux toutes les 3 min après un échec, et bouton manuel. Pas de Background Sync (non supporté sur iPhone).
- Avant chaque synchro : test réseau de 5 s. En cas d'échec, le cache est conservé et l'en-tête affiche « Hors ligne, données de HH h MM ».
- **Le bouton Synchroniser actualise aussi la position GPS** (point frais, sans cache).
- La météo est chargée pour les **coordonnées des spots**, pas pour ta position.
- Le GPS fonctionne sans réseau cellulaire. Écran verrouillé ou app en arrière-plan : le suivi s'arrête (limite d'iPhone/Safari) et reprend à la réouverture.
- Les alertes sont des bannières dans l'app ; la vibration est en général absente sur iPhone.

## 6. Sauvegarde des données
- Données dans l'iPhone (IndexedDB), stockage persistant demandé au premier lancement. iOS peut tout de même vider le stockage d'une app web peu utilisée.
- **Exporter vers Fichiers (JSON)** après tout changement important : l'app te le propose avec une bannière. Réimport possible dans Réglages.

## 7. Changer le LOOK sans casser l'app
- Tout le look est dans **`theme.css`** (copié dans `dist/theme.css`) : couleurs jour/nuit/luminosité minimale, police, tailles, arrondis. Modifier seulement ce fichier.
- Ne pas toucher aux `.js` ni à `sw.js` pour un changement de look. Règles pour les IA dans `CLAUDE.md`.
- Procédure sûre : travailler sur une branche `look` (Vercel crée une adresse d'aperçu), vérifier sur l'iPhone, fusionner dans `main` seulement si satisfait. Pour bloquer les modifications directes sur `main`, activer la protection de branche dans GitHub (Settings → Branches ; à faire par toi, je ne peux pas le faire d'ici).
- Retour en arrière : branche `v1-voyage`, ou Vercel → Deployments → ancien déploiement → Promote to Production.
- **Pas de changement de look pendant le voyage.**

## 8. Déploiement
- Projet Vercel `roadtrip-389`, connecté au dépôt GitHub. Réglage : **Root Directory = `dist`**. Chaque `git push` sur `main` redéploie en production (une minute environ).
- Une nouvelle branche (par exemple `look`) crée une adresse d'aperçu sans toucher à la production.
- `vercel.json` : `sw.js` sans cache, bon type pour le manifeste.

## 9. Pour le développeur / l'IA
- **`dist/` est ce qui est déployé** : `index.html`, `spots.js` (spots préchargés), `style.css` (minifié depuis `style.css` avec esbuild), `theme.css`, `suncalc.js` (minifié), `sw.js`, `manifest.webmanifest`, `vercel.json`, `icons/`, et le code découpé en `p1.js` … `p17.js` (code minifié).
- `app.js` (racine) est la **source lisible** de la logique. Les fichiers `p*.js` ont été générés à partir de lui, mais **il n'existe pas de script de reconstruction** : les dernières modifications (synchro + GPS, stations passées repliées, heure de départ) ont été appliquées **à la main aux deux** (`app.js` et le `p*.js` concerné). Toute modification de logique doit être répercutée aux deux endroits, ou un script de build doit être ajouté.
- Le style source est `style.css` (mise en page) + `theme.css` (look). `dist/style.css` se régénère avec `esbuild style.css --minify`.
- Service worker : cache `rt389-v1.2.0`, stale-while-revalidate, même origine seulement (l'API météo passe directement). Incrémenter la version du cache et mettre à jour la liste `SHELL` à chaque ajout ou changement de fichier.
- Icônes : `dist/` ne contient que l'icône 192 px (réutilisée comme icône d'écran d'accueil) ; la racine a aussi une 512 px, non utilisée par la version déployée.
- Tests réalisés en local (Playwright, profil iPhone 13, météo simulée) : rechargement hors ligne, synchro automatique au retour du réseau, cache conservé après échec, synchro au retour en premier plan, import KML (35/35), position GPS simulée, stations passées, heure de départ, rendu identique avant/après `theme.css`.

## 10. Limites connues et points à confirmer
- Aucun test sur un vrai iPhone avant le départ, hormis l'ouverture de l'app par l'utilisateur ; Open-Meteo n'a jamais été joint depuis l'environnement de développement (météo simulée dans les tests).
- **Coordonnées estimées (≈)** : Baie-Comeau, Fermont, Labrador City / Wabush, Churchill Falls, Happy Valley-Goose Bay. Le **kilométrage de Labrador City** est estimé. Seuls le Motel de l'Énergie (Manic-5) et Relais Gabriel ont des coordonnées précises. À confirmer.
- **Horaires d'hiver des stations** : à vérifier avant de compter sur une station. Longs tronçons sans essence : Baie-Comeau → Manic-5 (~211 km), Relais Gabriel → Fermont (~248 km), Labrador City → Churchill Falls (~243 km), Churchill Falls → Goose Bay (~286 km).
- Distances = ligne droite × 1,3 (estimation), pas un itinéraire routier. Garde une marge, surtout pour les spots à pied.
- Météo : seulement jusqu'à après-demain.
- Pas de version native (voir ci-dessous). Pas d'étiquette Git (GitHub la refuse à travers le proxy de la session de développement) : branche `v1-voyage` à la place.

## 11. Idées pour plus tard
- **App native iPhone** (Capacitor + ton compte développeur Apple) : GPS qui continue écran verrouillé, stockage plus fiable. Demande un Mac avec Xcode ; non fait. Mieux vaut le faire après le voyage.
- Import KML par dossier (un dossier = un voyage), si un jour tu veux séparer Manic-5 et Labrador.
- Script de build pour reconstruire `dist/` à partir de `app.js` et éviter la double modification.
