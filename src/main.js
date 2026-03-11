const { app, BrowserWindow, globalShortcut, Tray, Menu, ipcMain, screen } = require('electron');
const path = require('path');
const { Worker } = require('worker_threads');

let overlayWindow = null;
let tray = null;
let scanWorker = null;
let pollInterval = null;
let userClosedOverlay = false;
let augScreenActive = false;

// ── Worker scanner (thread séparé → 0 lag souris) ──
function startScanWorker() {
  const { width, height } = screen.getPrimaryDisplay().bounds;
  scanWorker = new Worker(path.join(__dirname, 'scanner.js'), {
    env: { ...process.env, SCREEN_W: String(width), SCREEN_H: String(height) }
  });

  scanWorker.on('message', (msg) => {
    switch (msg.type) {
      case 'ready':
        console.log('[TFT] OCR prêt');
        overlayWindow?.webContents.send('ocr-ready');
        // Toujours scanner — l'auto-show gère l'affichage quand nécessaire
        pollInterval = setInterval(() => {
          scanWorker?.postMessage({ cmd: 'poll' });
        }, 1000);
        break;

      case 'active':
        augScreenActive = true;
        userClosedOverlay = false;
        console.log('[TFT] Sélection augments détectée!');
        // Debounce: n'ouvrir qu'après 300ms pour éviter les faux positifs fugaces
        if (!showOverlayTimeout) {
          showOverlayTimeout = setTimeout(() => {
            showOverlayTimeout = null;
            if (augScreenActive) showOverlay();
          }, 300);
        }
        break;

      case 'inactive':
        augScreenActive = false;
        userClosedOverlay = false;
        if (showOverlayTimeout) { clearTimeout(showOverlayTimeout); showOverlayTimeout = null; }
        console.log('[TFT] Sélection terminée');
        overlayWindow?.webContents.send('game-inactive');
        break;

      case 'result':
        console.log('[TFT] Augments:', msg.data);
        userClosedOverlay = false;
        if (showOverlayTimeout) { clearTimeout(showOverlayTimeout); showOverlayTimeout = null; }
        showOverlay();  // résultat confirmé → afficher immédiatement
        overlayWindow?.webContents.send('scan-result', msg.data);
        break;

      case 'game-state':
        overlayWindow?.webContents.send('game-state', msg.state, msg.advice);
        break;

      case 'error':
        console.error('[TFT] Erreur scanner:', msg.msg);
        overlayWindow?.webContents.send('ocr-error', msg.msg);
        break;
    }
  });

  scanWorker.on('error', (err) => console.error('[TFT] Worker crash:', err));
  scanWorker.on('exit', (code) => {
    if (code !== 0) console.error(`[TFT] Worker exit code ${code}`);
  });
}

function forceScan() {
  userClosedOverlay = false;
  showOverlay();
  overlayWindow?.webContents.send('scan-start');
  scanWorker?.postMessage({ cmd: 'force' });
  console.log('[TFT] Scan forcé');
}

function createOverlay() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  overlayWindow = new BrowserWindow({
    width: 380, height: 640,
    x: 10,             // BAS-GAUCHE
    y: height - 660,
    frame: false, transparent: true,
    alwaysOnTop: true, skipTaskbar: true,
    resizable: true, focusable: true,
    webPreferences: { nodeIntegration: true, contextIsolation: false },
  });
  overlayWindow.loadFile(path.join(__dirname, 'overlay.html'));
  overlayWindow.hide();
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.setVisibleOnAllWorkspaces(true);

  overlayWindow.on('show', () => {
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    overlayWindow.moveTop();
  });
  // Ne pas activer click-through automatiquement au blur
  // L'overlay reste cliquable jusqu'à ce que la souris le quitte (via mouseenter/leave)
  overlayWindow.on('focus', () => overlayWindow?.setIgnoreMouseEvents(false));
}

function createTray() {
  let icon;
  try { icon = path.join(__dirname, '..', 'assets', 'tray-icon.png'); }
  catch { icon = require('electron').nativeImage.createEmpty(); }
  tray = new Tray(icon);
  tray.setToolTip('TFT Coach');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '🎮 TFT Coach', enabled: false },
    { type: 'separator' },
    { label: 'Afficher/Cacher  [Ctrl+Shift+T]', click: toggleOverlay },
    { label: 'Scanner maintenant  [Ctrl+Shift+S]', click: forceScan },
    { label: 'Mode manuel  [Ctrl+Shift+M]', click: () => {
      showOverlay();
      overlayWindow?.webContents.send('set-mode', 'manual');
    }},
    { type: 'separator' },
    { label: 'Quitter', click: () => app.quit() },
  ]));
  tray.on('click', toggleOverlay);
}

let showOverlayTimeout = null;

function showOverlay() {
  if (!overlayWindow) return;
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  overlayWindow.show();
  overlayWindow.moveTop();
  overlayWindow.focus();
  overlayWindow.setIgnoreMouseEvents(false);
}

function toggleOverlay() {
  if (overlayWindow?.isVisible()) {
    userClosedOverlay = true;
    overlayWindow.hide();
  } else {
    userClosedOverlay = false;
    showOverlay();
  }
}

ipcMain.on('hide-overlay', () => { userClosedOverlay = true; overlayWindow?.hide(); });
ipcMain.on('manual-scan', forceScan);
ipcMain.on('click-through-on', () => overlayWindow?.setIgnoreMouseEvents(true, { forward: true }));
ipcMain.on('click-through-off', () => overlayWindow?.setIgnoreMouseEvents(false));

app.whenReady().then(() => {
  createOverlay();
  createTray();
  globalShortcut.register('CommandOrControl+Shift+T', toggleOverlay);
  globalShortcut.register('CommandOrControl+Shift+S', forceScan);
  globalShortcut.register('CommandOrControl+Shift+M', () => {
    showOverlay();
    overlayWindow?.webContents.send('set-mode', 'manual');
  });
  console.log('[TFT] Démarrage scanner...');
  startScanWorker();
  console.log('[TFT] Prêt. Ctrl+Shift+T / Ctrl+Shift+S');
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (pollInterval) clearInterval(pollInterval);
  scanWorker?.terminate();
});
app.on('window-all-closed', e => e.preventDefault());
