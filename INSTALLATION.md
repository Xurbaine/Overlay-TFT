# 🎮 TFT Flow Overlay v3 — Guide d'installation

## Ce qui change par rapport à v1
- **Pas d'OCR** → fini les lectures ratées
- **Détection automatique** via l'API officielle de Riot (locale, sur ton PC)
- L'overlay s'active **tout seul** quand tu arrives à la sélection d'augments
- Chaque augment a un **menu déroulant** avec toutes les compos et leur tier

---

## Comment ça marche
Riot expose une API locale sur ton PC pendant les parties : `https://127.0.0.1:2999`
L'overlay la consulte toutes les 2 secondes. Quand des augments sont détectés, l'overlay apparaît automatiquement.
**Aucune clé API requise**, tout est local.

---

## Étape 1 — Installer Node.js (si pas déjà fait)
1. Va sur https://nodejs.org
2. Télécharge la version **LTS** et installe-la
3. Redémarre ton PC

---

## Étape 2 — Installer les dépendances

1. Ouvre le dossier `tft-overlay-v3` dans l'Explorateur Windows
2. Dans la barre d'adresse, clique et tape `cmd` → Entrée
3. Dans la fenêtre noire :
```
npm install
```
Attends 1-2 minutes.

---

## Étape 3 — Lancer

Dans la même fenêtre noire :
```
npm start
```

Une icône apparaît dans le system tray (barre des tâches en bas à droite).

---

## Utilisation

### Automatique
1. Lance TFT normalement
2. L'overlay surveille la partie en arrière-plan
3. **Quand les augments s'affichent → l'overlay apparaît automatiquement**
4. Clique sur un augment pour voir le menu déroulant des compos
5. Les augments OP et S+ sont ouverts automatiquement

### Si l'overlay n'apparaît pas
- Vérifie que TFT tourne bien
- Appuie sur **Ctrl+Shift+T** pour afficher manuellement
- Clique sur ⚙ pour tester la connexion à l'API

### Mode manuel (secours)
- **Ctrl+Shift+M** ou bouton ✎ MANUEL
- Tape le nom de l'augment → résultats immédiats

---

## Raccourcis

| Raccourci | Action |
|-----------|--------|
| Ctrl+Shift+T | Afficher / Cacher |
| Ctrl+Shift+M | Mode manuel |

---

## Paramètre important : mode fenêtré

Pour que l'overlay apparaisse par-dessus le jeu :

Dans TFT → **Échap → Paramètres → Vidéo → Mode d'affichage : Sans bordures (fenêtré)**

---

## Problèmes fréquents

**"L'overlay ne détecte pas les augments"**
- L'OCR automatique calibré n'expose pas toujours les augments au moment de la sélection
- Dans ce cas, utilise le **mode manuel** (Ctrl+Shift+M)
- La structure exacte de l'API peut varier selon les patches de TFT

**"npm n'est pas reconnu"**
→ Redémarre le PC après avoir installé Node.js

**"L'overlay bloque mes clics"**
→ Déplace la souris hors de l'overlay
→ Le jeu reçoit tous les clics quand la souris n'est pas sur l'overlay

---

## Fermer

Clic droit sur l'icône dans le system tray → **Quitter**
