// scanner.js — worker unique qui gère TOUT : augments + game state
// Un seul screenshot par cycle → pas de concurrence
// Augments : scan toutes les 1s | Game state : toutes les 4s

const { parentPort } = require('worker_threads');
const screenshot = require('screenshot-desktop');
const Tesseract = require('tesseract.js');
const path = require('path');
const fs = require('fs');

const AUG_ZONES_1080 = [
  { x: 460, y: 510, w: 300, h: 50 },
  { x: 700, y: 510, w: 400, h: 50 },
  { x: 1210, y: 510, w: 270, h: 50 },
];

const GAME_ZONES_1080 = {
  round: { x: 693, y: 7,   w: 60,  h: 18 },
  level: { x: 213, y: 672, w: 65,  h: 18 },
  gold:  { x: 728, y: 672, w: 40,  h: 18 },
  shop0: { x: 375, y: 793, w: 110, h: 20 },
  shop1: { x: 505, y: 793, w: 110, h: 20 },
  shop2: { x: 635, y: 793, w: 110, h: 20 },
  shop3: { x: 763, y: 793, w: 110, h: 20 },
  shop4: { x: 893, y: 793, w: 110, h: 20 },
};

let lastKey = null;
let confirmedKey = null;
let pendingReset = null;
let augScreenActive = false;
let allDetected = false;
let lastGameKey = null;
let gameTickCount = 0;
let scanning = false;
let scheduler = null;

function loadConfig() {
  try {
    const p = path.join(__dirname, 'calibration.json');
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {}
  return null;
}

function scaleZone(zone, sw, sh) {
  return {
    x: Math.round(zone.x * sw / 1920),
    y: Math.round(zone.y * sh / 1080),
    w: Math.round(zone.w * sw / 1920),
    h: Math.round(zone.h * sh / 1080),
  };
}

function scaleZones(zones, sw, sh, bw, bh) {
  return zones.map(z => ({
    x: Math.round(z.x * sw / bw), y: Math.round(z.y * sh / bh),
    w: Math.round(z.w * sw / bw), h: Math.round(z.h * sh / bh),
  }));
}

const { matchAugment, AUGMENTS_DB } = require('./augments.js');

const GENERIC_AUGMENTS = new Set([
  'preparation i','preparation ii','preparation iii',
  'tons of stats','tons of stats!','u.r.f','urf',
  'built different i','built different ii','built different iii',
  'cybernetic bulk i','cybernetic bulk ii',
  'cybernetic leech i','cybernetic leech ii',
  'electrocharge i','electrocharge ii',
  'featherweights i','featherweights ii',
  'meditation i','meditation ii',
  'scoped weapons i','scoped weapons ii',
  'spellblade i','spellblade ii','weakness exploit',
]);

function isGenericAugment(ocrText) {
  if (!ocrText) return false;
  const clean = ocrText.replace(/[^A-Za-z '.!]/g, '').toLowerCase().trim();
  return GENERIC_AUGMENTS.has(clean) ||
    [...GENERIC_AUGMENTS].some(g => {
      return g.length > 5
        ? Math.abs(g.length - clean.length) <= 2 && clean.includes(g.slice(0, Math.min(8, g.length)))
        : clean === g;
    });
}

function isValidAugmentSet(ocrResults) {
  const matchCount = ocrResults.filter(r => {
    if (!r || r.length < 4) return false;
    return matchAugment(r) !== null || isGenericAugment(r);
  }).length;
  return matchCount >= 2;
}

async function ocrZone(buf, zone, numeric) {
  try {
    const { data } = await scheduler.addJob('recognize', buf, {
      rectangle: { top: zone.y, left: zone.x, width: zone.w, height: zone.h }
    });
    if (data.confidence < 20) return '';
    const text = (data.text || '').replace(/\s+/g, ' ').trim();
    return numeric ? text.replace(/[^0-9\-\/]/g, '').trim() : text;
  } catch { return ''; }
}

async function ocrAugZone(buf, zone) {
  try {
    const { data } = await scheduler.addJob('recognize', buf, {
      rectangle: { top: zone.y, left: zone.x, width: zone.w, height: zone.h }
    });
    const text = (data.text || '').replace(/[^A-Za-z'\-!+ ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (data.confidence < 30) return '';
    return text;
  } catch { return ''; }
}

function parseRound(t) {
  // Accepte "1-5", "1 5", "1—5", "1 - 5"
  const m = t.match(/(\d)\s*[-—\s]\s*(\d)/);
  return m ? `${m[1]}-${m[2]}` : null;
}
function parseLevel(t) {
  // "Lvl. 5", "Lvl 5", "5" — prendre le dernier nombre
  const nums = t.match(/\d+/g);
  return nums ? parseInt(nums[nums.length - 1]) : null;
}
function parseGold(t) {
  const m = t.match(/(\d+)/);
  return m ? parseInt(m[1]) : null;
}
function parseShop(t) {
  return t.replace(/[^A-Za-z' ]/g, '').trim();
}

function generateAdvice(state) {
  const advice = [];
  if (!state.round) return advice;
  const [stage, round] = state.round.split('-').map(Number);
  const { level, gold } = state;
  if (stage === 3 && round === 2 && level && level < 6)
    advice.push({ priority: 'high', msg: '⬆️ Level 6 maintenant ! (3-2)' });
  if (stage === 4 && round === 2 && level && level < 8)
    advice.push({ priority: 'high', msg: '⬆️ Level 8 et roll ! (4-2)' });
  if (stage === 4 && round >= 2 && level === 8 && gold >= 50)
    advice.push({ priority: 'medium', msg: '🎲 Roll maintenant — 50g+' });
  if (gold !== null && gold > 0 && gold < 50 && gold % 10 !== 0) {
    const toNext = 10 - (gold % 10);
    if (toNext <= 3)
      advice.push({ priority: 'low', msg: `💰 +${toNext}g → palier intérêt` });
  }
  return advice;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function doScan(cfg, forced) {
  if (scanning) return;
  scanning = true;
  try { await _doScan(cfg, forced); }
  finally { scanning = false; }
}

async function _doScan(cfg, forced) {
  const sw = parseInt(process.env.SCREEN_W || '1920');
  const sh = parseInt(process.env.SCREEN_H || '1080');

  let buf;
  try { buf = await screenshot({ format: 'png' }); }
  catch (err) { parentPort.postMessage({ type: 'error', msg: err.message }); return; }

  // ── Game state toutes les 4 ticks ──
  gameTickCount++;
  if (gameTickCount >= 2) {
    gameTickCount = 0;
    const gz = {};
    for (const [k, z] of Object.entries(GAME_ZONES_1080)) gz[k] = scaleZone(z, sw, sh);

    const [roundTxt, levelTxt, goldTxt, s0, s1, s2, s3, s4] = await Promise.all([
      ocrZone(buf, gz.round, true),
      ocrZone(buf, gz.level, true),
      ocrZone(buf, gz.gold,  true),
      ocrZone(buf, gz.shop0, false),
      ocrZone(buf, gz.shop1, false),
      ocrZone(buf, gz.shop2, false),
      ocrZone(buf, gz.shop3, false),
      ocrZone(buf, gz.shop4, false),
    ]);

    const state = {
      round: parseRound(roundTxt),
      level: parseLevel(levelTxt),
      gold:  parseGold(goldTxt),
      shop:  [s0,s1,s2,s3,s4].map(parseShop).filter(s => s.length > 2),
    };

    const gameKey = JSON.stringify(state);
    if (gameKey !== lastGameKey) {
      lastGameKey = gameKey;
    }
    // Toujours envoyer même si identique — les données numériques doivent rester visibles
    parentPort.postMessage({ type: 'game-state', state, advice: generateAdvice(state) });
  }

  // ── Augments ──
  const augZones = cfg?.zones
    ? scaleZones(cfg.zones, sw, sh, cfg.screenWidth, cfg.screenHeight)
    : scaleZones(AUG_ZONES_1080, sw, sh, 1920, 1080);

  let results = await Promise.all(augZones.map(z => ocrAugZone(buf, z)));

  if (!isValidAugmentSet(results)) {
    await sleep(80);
    try {
      const buf2 = await screenshot({ format: 'png' });
      const r2 = await Promise.all(augZones.map(z => ocrAugZone(buf2, z)));
      results = results.map((r, i) => r.length >= r2[i].length ? r : r2[i]);
    } catch {}
  }

  const valid = isValidAugmentSet(results);

  if (!valid) {
    if (allDetected) return;
    if (augScreenActive) {
      augScreenActive = false; allDetected = false;
      confirmedKey = null; pendingReset = null; lastKey = null;
      parentPort.postMessage({ type: 'inactive' });
    }
    return;
  }

  if (!augScreenActive) { augScreenActive = true; parentPort.postMessage({ type: 'active' }); }

  const matched = results.map(r => {
    const m = matchAugment(r);
    return m || (r.length > 3 ? r.slice(0, 20) : '');
  });
  const matchedCount = matched.filter(Boolean).length;
  const nonEmpty = matched.filter(Boolean).sort();
  const key = JSON.stringify(nonEmpty);

  if (allDetected && confirmedKey && nonEmpty.length > 0) {
    const confirmed = JSON.parse(confirmedKey);
    const realMatches = matched.filter(m => m && AUGMENTS_DB[m]);
    const hasNewName = realMatches.some(n => !confirmed.includes(n));
    if (hasNewName) {
      const pendingKey = JSON.stringify(realMatches.sort());
      if (pendingReset && pendingReset.key === pendingKey) {
        pendingReset.count++;
        if (pendingReset.count >= 2) {
          allDetected = false; confirmedKey = null; pendingReset = null; lastKey = key;
        }
      } else {
        pendingReset = { key: pendingKey, count: 1 };
      }
    } else {
      pendingReset = null;
    }
  } else if (!allDetected && key !== lastKey && nonEmpty.length > 0) {
    pendingReset = null; lastKey = key;
  }

  if (forced || !allDetected) {
    parentPort.postMessage({ type: 'result', data: results });
    if (matchedCount === 3 && matched.every(m => m && !m.includes('generic'))) {
      allDetected = true; confirmedKey = key; lastKey = key;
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
      tessedit_pageseg_mode: '7',
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'-!+/. ",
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
    lastKey = null; confirmedKey = null; allDetected = false;
    doScan(cfg, true);
  } else if (cmd === 'reset') {
    lastKey = null; confirmedKey = null; allDetected = false; augScreenActive = false;
  }
});
