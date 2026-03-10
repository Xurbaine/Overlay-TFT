// scanner.js — tourne dans un worker_thread dédié
// Reçoit les messages { cmd: 'poll'|'force' }
// Envoie { type: 'result', data } | { type: 'active' } | { type: 'inactive' } | { type: 'ready' } | { type: 'error', msg }

const { parentPort } = require('worker_threads');
const screenshot = require('screenshot-desktop');
const Tesseract = require('tesseract.js');
const path = require('path');
const fs = require('fs');

// ── Zones 1920×1080 — calibrées sur 6 screenshots réels ──
// Carte 1 nom à x≈468, Carte 2 à x≈869, Carte 3 à x≈1340
// Commence à x=430 pour éviter l'overlay bas-gauche (w=440)
const ZONES_1080 = [
  { x: 460, y: 510, w: 300, h: 50 },   // Gauche  x=460-760
  { x: 700, y: 510, w: 400, h: 50 },   // Centre  x=700-1100
  { x: 1210, y: 510, w: 270, h: 50 },  // Droite  x=1210-1480
];

let scheduler = null;
let lastKey = null;
let confirmedKey = null; // les 3 noms quand allDetected=true
let augScreenActive = false;
let scanning = false;   // verrou — empêche les scans de s'empiler
let allDetected = false; // true quand 3/3 matchés → on continue à scanner pour détecter reroll, mais on n'envoie plus de result

function loadConfig() {
  try {
    const p = path.join(__dirname, 'calibration.json');
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {}
  return null;
}

function scaleZones(zones, sw, sh, bw, bh) {
  return zones.map(z => ({
    x: Math.round(z.x * sw / bw), y: Math.round(z.y * sh / bh),
    w: Math.round(z.w * sw / bw), h: Math.round(z.h * sh / bh),
  }));
}

// ── Validation OCR → vrai écran d'augments ──
// On ne peut pas distinguer l'écran par couleur de fond (trop similaire).
// On valide via le contenu OCR lui-même: 2 zones sur 3 doivent matcher un augment.
const { matchAugment, AUGMENTS_DB } = require('./augments.js');

// Augments génériques hors DB TFT Flow (applicables à toutes les compos)
const GENERIC_AUGMENTS = new Set([
  'preparation i', 'preparation ii', 'preparation iii',
  'tons of stats', 'tons of stats!',
  'u.r.f', 'urf',
  'built different i', 'built different ii', 'built different iii',
  'cybernetic bulk i', 'cybernetic bulk ii',
  'cybernetic leech i', 'cybernetic leech ii',
  'electrocharge i', 'electrocharge ii',
  'featherweights i', 'featherweights ii',
  'meditation i', 'meditation ii',
  'scoped weapons i', 'scoped weapons ii',
  'spellblade i', 'spellblade ii',
  'weakness exploit',
]);

function isGenericAugment(ocrText) {
  if (!ocrText) return false;
  const clean = ocrText.replace(/[^A-Za-z '.!]/g, '').toLowerCase().trim();
  return GENERIC_AUGMENTS.has(clean) ||
    [...GENERIC_AUGMENTS].some(g => {
      const dist = g.length > 5 ? Math.abs(g.length - clean.length) <= 2 &&
        clean.includes(g.slice(0, Math.min(8, g.length))) : clean === g;
      return dist;
    });
}

function isValidAugmentSet(ocrResults) {
  // Exiger que AU MOINS 2 zones sur 3 matchent un augment DB OU un augment générique connu
  const matchCount = ocrResults.filter(r => {
    if (!r || r.length < 4) return false;
    return matchAugment(r) !== null || isGenericAugment(r);
  }).length;
  return matchCount >= 2;
}

async function ocrZones(buf, zones) {
  return Promise.all(zones.map(async zone => {
    try {
      const { data } = await scheduler.addJob('recognize', buf, {
        rectangle: { top: zone.y, left: zone.x, width: zone.w, height: zone.h }
      });
      // psm=7: retourne une seule ligne — filtrer les caractères non-alphabétiques
      const text = (data.text || '').replace(/[^A-Za-z'\-!+ ]/g, ' ').replace(/\s+/g, ' ').trim();
      // Garder seulement si confiance moyenne acceptable
      if (data.confidence < 30) return '';
      return text;
    } catch { return ''; }
  }));
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function doScan(cfg, forced) {
  if (scanning) return;
  scanning = true;
  try {
    await _doScan(cfg, forced);
  } finally {
    scanning = false;
  }
}

async function _doScan(cfg, forced) {
  const sw = parseInt(process.env.SCREEN_W || '1920');
  const sh = parseInt(process.env.SCREEN_H || '1080');

  const zones = cfg?.zones
    ? scaleZones(cfg.zones, sw, sh, cfg.screenWidth, cfg.screenHeight)
    : scaleZones(ZONES_1080, sw, sh, 1920, 1080);

  let firstBuf;
  try { firstBuf = await screenshot({ format: 'png' }); }
  catch (err) { parentPort.postMessage({ type: 'error', msg: err.message }); return; }

  let results = await ocrZones(firstBuf, zones);

  // Si insuffisant, 2ème screenshot après 80ms (curseur peut avoir bougé)
  if (!isValidAugmentSet(results)) {
    await sleep(80);
    try {
      const buf2 = await screenshot({ format: 'png' });
      const results2 = await ocrZones(buf2, zones);
      results = results.map((r, i) => r.length >= results2[i].length ? r : results2[i]);
    } catch {}
  }

  // Valider
  const valid = isValidAugmentSet(results);

  if (!valid) {
    // Si on avait déjà trouvé les 3 augments, ignorer les scans invalides isolés
    // (overlay en mouvement, curseur, etc.) — ne pas reset
    if (allDetected) return;
    if (augScreenActive) {
      augScreenActive = false;
      allDetected = false;
      confirmedKey = null;
      lastKey = null;
      parentPort.postMessage({ type: 'inactive' });
    }
    return;
  }

  if (!augScreenActive) {
    augScreenActive = true;
    parentPort.postMessage({ type: 'active' });
  }

  // Dédup par noms matchés (pas OCR brut) — évite les re-renders dus au bruit OCR
  const matched = results.map(r => {
    const m = matchAugment(r);
    return m || (r.length > 3 ? r.slice(0, 20) : '');
  });
  const matchedCount = matched.filter(Boolean).length;
  const nonEmpty = matched.filter(Boolean).sort();
  const key = JSON.stringify(nonEmpty);

  // Détection de reroll : comparer avec confirmedKey (les 3 noms du freeze)
  // Reset uniquement si un nom DB inconnu des confirmés apparaît → vrai reroll
  if (allDetected && confirmedKey && nonEmpty.length > 0) {
    const confirmed = JSON.parse(confirmedKey);
    const realMatches = matched.filter(m => m && AUGMENTS_DB[m]);
    const hasNewName = realMatches.some(n => !confirmed.includes(n));
    if (hasNewName) {
      allDetected = false;
      confirmedKey = null;
      lastKey = key;
    }
  } else if (!allDetected && key !== lastKey && nonEmpty.length > 0) {
    lastKey = key;
  }

  if (forced || !allDetected) {
    parentPort.postMessage({ type: 'result', data: results });
    // Freeze dès que 3/3 sont des augments connus de la DB
    if (matchedCount === 3 && matched.every(m => m && !m.includes('generic'))) {
      allDetected = true;
      confirmedKey = key;
      lastKey = key;
    }
  }
}

async function init() {
  try {
    scheduler = Tesseract.createScheduler();
    const worker = await Tesseract.createWorker('eng', 1, {
      logger: () => {}, errorHandler: () => {}
    });
    await worker.setParameters({
      tessedit_pageseg_mode: '7',   // ligne unique — 2× plus rapide que psm=11
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz '-!+",
    });
    scheduler.addWorker(worker);
    parentPort.postMessage({ type: 'ready' });
  } catch (err) {
    parentPort.postMessage({ type: 'error', msg: 'OCR init: ' + err.message });
  }
}

const cfg = loadConfig();
init();

parentPort.on('message', ({ cmd }) => {
  if (cmd === 'poll') doScan(cfg, false);
  else if (cmd === 'force') {
    lastKey = null;
    confirmedKey = null;
    allDetected = false;
    doScan(cfg, true);
  } else if (cmd === 'reset') {
    lastKey = null;
    confirmedKey = null;
    allDetected = false;
    augScreenActive = false;
  }
});
