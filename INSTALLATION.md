## Étape 1 — Installer Node.js (si pas déjà fait)
1. Va sur https://nodejs.org
2. Télécharge la version **LTS** et installe-la
---

## Étape 2 — Installer les dépendances
1. Créer un dossier " TFT-Overlay" et y glisser le contenu 
1. Ouvre le dossier "TFT-Overlay" dans l'Explorateur Windows
2. Dans la barre d'adresse, clique et tape `cmd` → Entrée
3. Dans la fenêtre noire :

npm install
---
## Étape 3 — Lancer

Dans la même fenêtre noire :

npm start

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
- Vérifie que tu es bien en sans bordures fenêtré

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

## Problèmes possibles

**L'overlay ne détecte pas les augments ou déforme le nom**
- Dans ce cas, utilise le **mode manuel** (Ctrl+Shift+M)

**"L'overlay bloque mes clics"**
- Déplace la souris hors de l'overlay
- Le jeu reçoit tous les clics quand la souris n'est pas sur l'overlay

---

## Fermer

Clic droit sur l'icône dans le system tray → **Quitter**
