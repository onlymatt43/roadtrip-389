# Road Trip 389 : règles pour toute IA qui modifie ce dépôt

Cette app est utilisée en voyage dans des zones SANS RÉSEAU (route 389, Trans-Labrador). Une régression peut laisser l'utilisateur sans outil sur la route.

## Changer le LOOK
- Modifie **uniquement `theme.css`** (couleurs, police, tailles, arrondis, thèmes nuit et luminosité minimale).
- Après chaque modification, copie `theme.css` vers `dist/theme.css`.
- **Ne modifie PAS** les fichiers `.js`, `sw.js`, `index.html`, `manifest.webmanifest` ni `style.css` (mise en page) pour un simple changement de look. Si un changement de look exige de toucher un de ces fichiers, arrête-toi et demande à l'utilisateur.
- Garde les boutons gros et très contrastés (usage avec des gants, au soleil, la nuit). Garde le mode nuit rouge sombre.

## Ne jamais casser
- Le fonctionnement hors ligne (service worker, IndexedDB), la synchro automatique, la bande carburant et ses alertes, le GPS, les calculs de distance et de lumière.
- Le site déployé est le dossier **`dist/`** (réglage Vercel : Root Directory = `dist`). Les fichiers `p1.js` à `p17.js` sont du code minifié : ne les édite pas à la main, sauf demande explicite.
- Si tu modifies un fichier de l'app, incremente la version du cache dans `dist/sw.js` (`rt389-vX.Y.Z`) et ajoute tout nouveau fichier à la liste `SHELL`.

## Procédure sûre pour un changement de look
1. Travaille sur une branche (`look`), pas sur `main` : Vercel crée alors une adresse d'aperçu.
2. Vérifie l'aperçu sur l'iPhone, y compris en mode nuit.
3. Fusionne dans `main` seulement quand l'utilisateur est satisfait.
4. Pour revenir en arrière : branche Git `v1-voyage` (version de référence qui fonctionne, ne jamais la modifier), ou Vercel → Deployments → Promote/Rollback.

## Ne pas faire pendant le voyage
Aucun déploiement non essentiel pendant que l'utilisateur est sur la route.
