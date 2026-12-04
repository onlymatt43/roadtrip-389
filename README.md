# Road Trip 389 — PWA photo hors ligne (iPhone)

App web installable (HTML/CSS/JS vanilla, aucun serveur, aucun compte). Données dans IndexedDB, coquille en cache via service worker.
Route 389 (Baie-Comeau → Manic-5 → Fermont) + Trans-Labrador (Labrador City → Churchill Falls → Happy Valley-Goose Bay).

## Fonctionnement
- **Aujourd'hui** : spots du jour, distance/temps (vol d'oiseau × 1,3 ÷ vitesse, 70 km/h par défaut), météo à l'arrivée, score photo (50 % lumière, 30 % nuages, 20 % vent), boutons Y aller / Fait / Sauter / Plus tard.
- **On commence l'itinéraire** : GPS aux 90 s, Screen Wake Lock (repli : message pour régler le verrouillage auto), prochain spot, heure d'arrivée, temps sur place, avance/retard sur la meilleure lumière, suggestion en une phrase. Tout est recalculé au retour au premier plan.
- **Route** : stations préchargées (partagées entre les voyages), liens Québec 511 et 511 NL, champs de notes manuelles sur l'état des routes.
- **Voyages** : plusieurs voyages, import KML/KMZ (My Maps), ajout d'un spot à la position GPS, édition, réordonnancement.
- **Réglages** : vitesse, autonomie du réservoir, marge, sens, mode nuit (rouge sombre), luminosité minimale, export/import JSON.
- **Synchro automatique** : à l'ouverture, au retour au premier plan, à l'événement `online`, toutes les 15 min app ouverte, + bouton manuel. Avant chaque synchro : test réseau de 5 s ; en cas d'échec le cache est conservé (réessai doux aux 3 min tant que l'app est visible). Télécharge la météo Open-Meteo des 48 h suivantes pour tous les spots. Aucune Background Sync (non supportée sur iOS).

## Choix faits quand rien n'était précisé
- **Carburant** : autonomie saisie en km ; elle diminue ensuite avec les km parcourus sur la route (position projetée sur la ligne des stations). « Plein fait » remet l'autonomie du réservoir (réglage). Autonomie utilisable = autonomie × (1 − 20 %). Bandeau **rouge** si l'utilisable ne couvre pas la prochaine station, ou si elle ne couvre pas « la station d'après » (distance jusqu'à la prochaine + tronçon suivant) → « Fais le plein à X ». Rappel orange à moins de 15 km d'une station.
- **Sens** : réglable (aller / retour). Le km de route est cumulé depuis Baie-Comeau.
- **Distances entre stations** : 211 / 316 / 564 (fournis), Labrador City ≈ km 594 (30 km après Fermont, estimé), Churchill Falls +243, Goose Bay +286 (fournis).
- **Coordonnées** : Manic-5 (fournies), Relais Gabriel 51,32603 / −68,12242 (fiche de pourvoirie). Les autres sont des centres de localités (marquées ≈) : Baie-Comeau, Fermont, Labrador City, Churchill Falls (Wikipedia), Happy Valley-Goose Bay. **À confirmer** ; « Y aller » ouvre Google Maps sur ces points.
- **Heures de lumière** : doré matin = lever → fin dorée ; doré soir = début dorée → coucher ; bleue matin = aube → lever ; bleue soir = coucher → fin du crépuscule civil (suncalc). Heures de l'appareil (vérifie le fuseau, Labrador = Atlantique).
- **Réordonnancement** : ordre de la liste conservé ; « Plus tard » passe le spot après les autres ; Fait/Sauté vont en bas.
- **Alertes** : bandeaux dans l'app + vibration si disponible (iOS Safari ne vibre généralement pas). Aucune notification.
- **Export automatique** : iOS interdit l'écriture silencieuse dans Fichiers ; après les modifications importantes un bandeau propose « Exporter vers Fichiers » (feuille de partage → Enregistrer dans Fichiers).
- Les routes 511 sont des **liens** ; aucune API inventée. `navigator.storage.persist()` est demandé au 1er lancement.

## Développement
Fichiers statiques à la racine. Pour tester : `python3 -m http.server`. Déploiement : Vercel (production) ; qr.png = QR de l'URL.

## Déploiement (notes)
- En ligne : https://roadtrip-389.vercel.app (QR code : `qr.png`).
- Déployé via le connecteur Vercel (CLI Vercel absente et `GH_TOKEN` invalide dans l'environnement) : **aucun dépôt GitHub n'a été créé**. Le dossier `dist/` est le build déployé (JS minifié, découpé en p1…p17.js).
- L'icône 512 px a été omise (icônes 192 + apple-touch-icon seulement). Sur iPhone, la vibration est généralement non supportée : les alertes sont des bannières à l'écran.
- Les coordonnées marquées ≈ (Baie-Comeau, Fermont, Labrador City, Churchill Falls, Goose Bay) et le km de Labrador City sont estimés : à confirmer.
- Open-Meteo n'a pas pu être testé en direct depuis le bac à sable (météo simulée dans les tests).

## Look (thème)
Tout le look est dans `theme.css` (copié dans `dist/theme.css`). Voir `CLAUDE.md` pour les règles de modification et la procédure sûre (branche `look`, branche `v1-voyage` (version de référence) pour revenir en arrière).

## Guide complet
Voir `GUIDE.md` : installation, utilisation, synchro/GPS, import KML, look, déploiement, limites connues.
