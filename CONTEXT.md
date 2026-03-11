# TFT Coach Overlay — CONTEXT.md
> État au 11 mars 2026 — à coller en début de nouvelle conversation

## Projet
Overlay Electron pour TFT Set 16. Tourne en `C:\Users\mmorp\Desktop\TFT-Overlay\`.
GitHub : https://github.com/Xurbaine/Overlay-TFT (privé, branche `master`)

## Stack
- Electron + Node.js
- Tesseract.js (OCR)
- screenshot-desktop
- Fichiers dans `src/` : `main.js`, `scanner.js`, `overlay.html`, `augments.js`, `calibrate.js`

## Architecture actuelle
Un seul worker `scanner.js` qui gère TOUT :
- **Augments** : OCR toutes les 1s — détecte l'écran de sélection d'augments
- **Game state** : OCR toutes les 2 ticks (2s) — lit round/level/gold/shop sur le même screenshot

## Zones OCR calibrées 1920×1080

### Augments (écran de sélection)
```
Gauche  : x=460, y=510, w=300, h=50
Centre  : x=700, y=510, w=400, h=50
Droite  : x=1210, y=510, w=270, h=50
```

### Game state (en jeu)
```
round : x=693, y=7,   w=60,  h=18  → "1-6"
level : x=213, y=672, w=65,  h=18  → "Lvl. 5"
gold  : x=728, y=672, w=40,  h=18  → "19"
shop0 : x=375, y=793, w=110, h=20  → nom unité 1
shop1 : x=505, y=793, w=110, h=20  → nom unité 2
shop2 : x=635, y=793, w=110, h=20  → nom unité 3
shop3 : x=763, y=793, w=110, h=20  → nom unité 4
shop4 : x=893, y=793, w=110, h=20  → nom unité 5
```
⚠️ Les zones game state sont en cours de calibration — level et gold pas encore fiables.

## Overlay
- Position : bas-gauche, x=10, y=height-660, w=380, h=640
- `setContentProtection(true)` → invisible aux screenshots (évite que l'OCR se lise lui-même)
- Barre en haut : round / level / gold
- Conseils coach sous la barre (priorité high/medium/low)

## Raccourcis
- `Ctrl+Shift+T` — afficher/cacher overlay
- `Ctrl+Shift+S` — scan forcé augments
- `Ctrl+Shift+M` — mode manuel

## Fonctionnalités qui marchent ✅
- Détection automatique écran augments (OCR)
- Affichage des 3 augments avec tier et compos compatibles
- Freeze quand 3/3 détectés, reset sur reroll
- Badge X si augment sans compo
- updateCompBadges() au clic compo (pas de re-render complet)
- setContentProtection(true) — overlay invisible à screenshot-desktop
- Round affiché dans la barre (approximativement)

## Fonctionnalités en cours 🔧
- Level et gold via OCR — zones pas encore bien calibrées
- Shop units — lu mais bruit OCR (lit "JAY ON, FILE" au lieu des vrais noms)
- Conseils de leveling (3-2 → level 6, 4-2 → level 8) — logique codée, dépend du level/gold corrects

## Échecs / abandons
- **API Riot locale (https://127.0.0.1:2999)** — `currentGold` retourne le temps de jeu, pas le gold. Aucune donnée TFT utile. Abandonné.
- **Template matching OpenCV** — non testé, icônes dans cadres colorés peu fiables
- **Deux workers séparés** (scanner + game-scanner) — concurrence sur screenshot-desktop causait freeze. Fusionné en un seul worker.

## Problèmes résiduels connus
- Boucle ouvrir/fermer overlay : `setContentProtection(true)` censé corriger — à confirmer
- OCR game state : level et gold toujours mal lus malgré plusieurs recalibrages
- Shop : lit du bruit au lieu des noms d'unités

## Prochaines features prévues
1. Calibrer correctement level/gold/shop
2. Recommandation de compo basée sur les unités du shop
3. Conseils unités à garder en stage 1 selon méta
4. Recommandation items

## augments.js
Base de données des augments Set 16 avec pour chaque augment :
- `tier` (globalTier) : S+/S/A/B/C
- `comps` : liste des compos compatibles
- Fonction `matchAugment(text)` : fuzzy match OCR → nom augment

## Notes importantes
- L'API Riot officielle (api.riotgames.com) ne donne pas de données temps réel
- Mobalytics/Blitz ont partenariat officiel Riot → accès données privées
- OCR reste la seule approche viable sans partenariat
- Résolution cible : 1920×1080 (toutes les zones sont calibrées pour ça)
