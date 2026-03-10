/**
 * Outil de calibration TFT Flow Overlay
 * Lance avec: node src/calibrate.js
 * Nécessite d'être sur l'écran "Choose One" pendant l'exécution
 */

const screenshot = require('screenshot-desktop');
const { PNG } = require('pngjs');
const fs = require('fs');

async function calibrate() {
  console.log('=== TFT Flow - Calibration ===');
  console.log('');
  console.log('1. Lance TFT et attends un écran de sélection d\'augments ("Choose One")');
  console.log('2. Quand l\'écran est affiché, reviens ici et appuie sur ENTRÉE');
  console.log('');

  await new Promise(resolve => {
    process.stdin.once('data', resolve);
    process.stdin.resume();
  });

  console.log('Screenshot en cours...');
  const imgBuffer = await screenshot({ format: 'png' });
  fs.writeFileSync('calibration_screenshot.png', imgBuffer);

  const png = PNG.sync.read(imgBuffer);
  const W = png.width, H = png.height;
  console.log(`Résolution détectée: ${W}x${H}`);

  // Chercher la signature "Choose One" (pixels bleu-gris)
  // Scan sur toute la largeur, y=100-250
  let bestY = -1, bestCount = 0;
  for (let y = 100; y < 250; y++) {
    let count = 0;
    for (let x = Math.floor(W*0.25); x < Math.floor(W*0.75); x++) {
      const idx = (y * W + x) * 4;
      const r = png.data[idx], g = png.data[idx+1], b = png.data[idx+2];
      if (r < 100 && g > 50 && b > 70 && (r+g+b)/3 > 50) count++;
    }
    if (count > bestCount) { bestCount = count; bestY = y; }
  }

  if (bestCount < 20) {
    console.log('');
    console.log('❌ Écran "Choose One" non détecté (seulement ' + bestCount + ' pixels signature).');
    console.log('   Assure-toi d\'être sur l\'écran de sélection d\'augments.');
    process.exit(1);
  }

  console.log(`✓ "Choose One" détecté à y=${bestY} (${bestCount} pixels)`);

  // Chercher les noms d'augments: scan horizontal par bande de 5px
  // Les noms sont sous l'icône, dans la moitié basse de l'écran
  // Chercher les lignes avec beaucoup de pixels lumineux espacés (= texte)
  
  const nameY1 = Math.floor(H * 0.44);
  const nameY2 = Math.floor(H * 0.56);
  
  // Trouver la ligne Y avec le plus de pixels lumineux dans la zone des noms
  let textY = -1, textYCount = 0;
  for (let y = nameY1; y < nameY2; y++) {
    let count = 0;
    for (let x = Math.floor(W*0.15); x < Math.floor(W*0.85); x++) {
      const idx = (y * W + x) * 4;
      const r = png.data[idx], g = png.data[idx+1], b = png.data[idx+2];
      const lum = (r+g+b)/3;
      if (lum > 120) count++;
    }
    if (count > textYCount) { textYCount = count; textY = y; }
  }
  
  console.log(`✓ Ligne de texte principale détectée: y=${textY} (${textYCount} pixels lumineux)`);

  // Pour chaque carte (gauche, centre, droite):
  // Le texte de la carte gauche est centré vers x=W*0.22
  // Le texte de la carte centre est centré vers x=W*0.50  
  // Le texte de la carte droite est centré vers x=W*0.78
  // On cherche précisément en scannant les colonnes

  const cardCenterXRatios = [0.22, 0.505, 0.785];
  const zones = [];

  for (let ci = 0; ci < 3; ci++) {
    const cx = Math.floor(W * cardCenterXRatios[ci]);
    
    // Trouver l'étendue horizontale du texte autour du centre
    let xLeft = cx, xRight = cx;
    
    // Scanner à gauche depuis le centre
    for (let x = cx; x > cx - Math.floor(W*0.15); x--) {
      let hasText = false;
      for (let y = textY - 15; y < textY + 15; y++) {
        const idx = (y * W + x) * 4;
        const lum = (png.data[idx] + png.data[idx+1] + png.data[idx+2]) / 3;
        if (lum > 120) { hasText = true; break; }
      }
      if (hasText) xLeft = x;
      else if (cx - x > 20) break; // gap de plus de 20px = fin du texte
    }
    
    // Scanner à droite
    for (let x = cx; x < cx + Math.floor(W*0.15); x++) {
      let hasText = false;
      for (let y = textY - 15; y < textY + 15; y++) {
        const idx = (y * W + x) * 4;
        const lum = (png.data[idx] + png.data[idx+1] + png.data[idx+2]) / 3;
        if (lum > 120) { hasText = true; break; }
      }
      if (hasText) xRight = x;
      else if (x - cx > 20) break;
    }
    
    // Ajouter une marge
    const margin = 30;
    const zone = {
      x: Math.max(0, xLeft - margin),
      y: Math.max(0, textY - 20),
      w: Math.min(W, xRight + margin) - Math.max(0, xLeft - margin),
      h: 50
    };
    zones.push(zone);
    console.log(`  Carte ${ci+1}: x=${zone.x}-${zone.x+zone.w}, y=${zone.y}-${zone.y+zone.h}`);
  }

  // Sauvegarder la config
  const config = {
    screenWidth: W,
    screenHeight: H,
    detect: {
      y1: Math.max(0, bestY - 30),
      y2: Math.min(H, bestY + 30),
      x1: Math.floor(W * 0.25),
      x2: Math.floor(W * 0.75),
      threshold: Math.floor(bestCount * 0.4)
    },
    zones: zones
  };

  fs.writeFileSync('src/calibration.json', JSON.stringify(config, null, 2));
  console.log('');
  console.log('✅ Calibration terminée! Fichier sauvegardé: src/calibration.json');
  console.log('   Relance npm start pour utiliser les nouvelles coordonnées.');
  process.exit(0);
}

calibrate().catch(err => {
  console.error('Erreur:', err.message);
  process.exit(1);
});
