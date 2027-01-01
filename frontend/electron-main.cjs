const { app, BrowserWindow, Menu, Tray, powerSaveBlocker, shell, nativeImage, ipcMain, session, systemPreferences } = require('electron');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');

let mainWindow = null;
let backendProcess = null;
let tray = null;
let isQuitting = false;
let hasShownTrayNotice = false;
let powerSaveBlockerId = null;

// Determine environment
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
const APP_TITLE = 'Faith Foundation Hospital Management System';
const BACKEND_PORT = process.env.PORT || 3000;
const FRONTEND_DEV_URL = 'http://localhost:5173';
const FRONTEND_DEV_URL_FALLBACK = 'http://127.0.0.1:5173';

/**
 * Poll the Vite dev server until it responds (up to maxTries * delayMs ms).
 */
function waitForViteServer(maxTries = 40, delayMs = 500) {
  return new Promise((resolve) => {
    let attempts = 0;
    function tryUrl(url) {
      const req = http.get(url, (res) => {
        if (res.statusCode >= 200 && res.statusCode < 500) {
          resolve(url);
        } else {
          scheduleRetry();
        }
      });
      req.on('error', scheduleRetry);
      req.setTimeout(800, () => { req.destroy(); scheduleRetry(); });
    }
    function scheduleRetry() {
      attempts++;
      if (attempts >= maxTries) {
        const fallbackReq = http.get(FRONTEND_DEV_URL_FALLBACK, (res) => {
          resolve(res.statusCode >= 200 && res.statusCode < 500 ? FRONTEND_DEV_URL_FALLBACK : null);
        });
        fallbackReq.on('error', () => resolve(null));
        fallbackReq.setTimeout(1500, () => { fallbackReq.destroy(); resolve(null); });
        return;
      }
      setTimeout(() => tryUrl(FRONTEND_DEV_URL), delayMs);
    }
    tryUrl(FRONTEND_DEV_URL);
  });
}

/**
 * Check if the backend server is already reachable on the expected port
 */
function checkBackendHealth(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}/health`, (res) => {
      resolve(res.statusCode >= 200 && res.statusCode < 400);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

/**
 * Find the system Node.js executable.
 * IMPORTANT: process.execPath in a packaged Electron app is the ELECTRON binary, NOT node.exe.
 * We search multiple well-known locations so the backend starts reliably on any machine.
 */
function findNodeBin() {
  const isWin = process.platform === 'win32';
  const homeDir = process.env.HOME || process.env.USERPROFILE || '';

  const candidates = isWin
    ? [
        // 1. Bundled node.exe shipped inside resources/ — works even with no Node installed
        app.isPackaged ? path.join(process.resourcesPath, 'node.exe') : null,
        // 2. Standard Windows install paths
        'C:\\Program Files\\nodejs\\node.exe',
        'C:\\Program Files (x86)\\nodejs\\node.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node.exe'),
        path.join(process.env.APPDATA || '', '..', 'Local', 'Programs', 'nodejs', 'node.exe'),
        // 3. nvm-windows default location
        path.join(process.env.APPDATA || '', 'nvm', 'current', 'node.exe'),
        // 4. Scan every directory on %PATH%
        ...(process.env.PATH || '').split(';').map(p => path.join(p.trim(), 'node.exe')),
      ].filter(Boolean)
    : [
        // 1. Optional bundled node binary inside resources/
        app.isPackaged ? path.join(process.resourcesPath, 'node') : null,
        // 2. Standard macOS (Homebrew Apple Silicon & Intel) and Linux install paths
        '/opt/homebrew/bin/node',
        '/usr/local/bin/node',
        '/usr/bin/node',
        '/snap/bin/node',
        // 3. Common user-level version managers (nvm, fnm, volta, asdf)
        homeDir ? path.join(homeDir, '.volta', 'bin', 'node') : null,
        homeDir ? path.join(homeDir, '.asdf', 'shims', 'node') : null,
        homeDir ? path.join(homeDir, '.nvm', 'current', 'bin', 'node') : null,
        // 4. Scan every directory on $PATH
        ...(process.env.PATH || '').split(':').map(p => path.join(p.trim(), 'node')),
      ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) {
        console.log('[Electron] Found node binary at:', candidate);
        return candidate;
      }
    } catch (_) {}
  }
  return null;
}

/**
 * Launch backend process in background if not already running
 */
async function ensureBackendRunning() {
  const isRunning = await checkBackendHealth(BACKEND_PORT);
  if (isRunning) {
    console.log(`[Electron] Backend is already active on port ${BACKEND_PORT}.`);
    return;
  }

  console.log('[Electron] Starting internal backend server...');
  const backendDir = app.isPackaged
    ? path.join(process.resourcesPath, 'backend')
    : path.join(__dirname, '..', 'backend');
  const backendEntryPath = path.join(backendDir, 'dist', 'server.js');

  if (!fs.existsSync(backendEntryPath)) {
    console.error('[Electron] Backend entry not found at:', backendEntryPath);
    return;
  }

  // Read .env from the backend dir and inject every variable into the child process
  // so Prisma / dotenv gets DATABASE_URL even without a shell environment
  const envFromFile = {};
  const envFilePath = path.join(backendDir, '.env');
  if (fs.existsSync(envFilePath)) {
    const envContent = fs.readFileSync(envFilePath, 'utf-8');
    for (const line of envContent.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      // Strip surrounding quotes
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      envFromFile[key] = val;
    }
    console.log('[Electron] Loaded .env from:', envFilePath);
  } else {
    console.warn('[Electron] No .env file found at:', envFilePath);
  }

  // Find node.exe — must NOT use process.execPath (that's the Electron binary)
  const nodeBin = findNodeBin();
  if (!nodeBin) {
    console.error('[Electron] Could not find node.exe. Backend will not start.');
    console.error('[Electron] Please install Node.js v18+ from https://nodejs.org/');
    return;
  }

  try {
    const logPath = path.join(app.getPath('userData'), 'backend.log');
    let logStream = null;
    try {
      logStream = fs.createWriteStream(logPath, { flags: 'a' });
    } catch (_) {}

    const resolvedPort = Number(envFromFile.PORT || process.env.PORT || BACKEND_PORT);

    // spawn() with ['ignore', 'pipe', 'pipe'] is safe in Windows GUI subsystem (no console window)
    backendProcess = spawn(nodeBin, [backendEntryPath], {
      cwd: backendDir,
      env: {
        ...process.env,
        ...envFromFile,   // .env values take priority
        PORT: String(resolvedPort),
        NODE_ENV: 'production',
        // Writable per-user data directory for logs, backups, and uploads when installed in C:\Program Files
        TERKHEALTH_DATA_DIR: app.getPath('userData'),
        // Path to the frontend dist so the backend can serve it for LAN/tablet access.
        // IMPORTANT: The backend is a plain Node.js process — it CANNOT read inside
        // the .asar archive.  We use the extraResource copy at resources/frontend-dist/
        // which is a real filesystem directory accessible to any process.
        FRONTEND_DIST_PATH: app.isPackaged
          ? path.join(process.resourcesPath, 'frontend-dist')
          : path.join(__dirname, 'dist'),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });

    if (backendProcess.stdout) {
      backendProcess.stdout.on('data', (chunk) => {
        const str = chunk.toString();
        console.log('[Backend]', str);
        if (logStream) try { logStream.write(`[${new Date().toISOString()}] ${str}`); } catch (_) {}
      });
    }

    if (backendProcess.stderr) {
      backendProcess.stderr.on('data', (chunk) => {
        const str = chunk.toString();
        console.error('[Backend ERR]', str);
        if (logStream) try { logStream.write(`[${new Date().toISOString()} ERR] ${str}`); } catch (_) {}
      });
    }

    backendProcess.on('error', (err) => {
      console.error('[Electron] Failed to start backend process:', err);
      if (logStream) try { logStream.write(`[ERROR] ${err.stack || err.message}\n`); } catch (_) {}
    });

    backendProcess.on('exit', (code, signal) => {
      console.log(`[Electron] Backend process exited with code ${code}, signal ${signal}`);
      if (logStream) try { logStream.write(`[EXIT] code=${code} signal=${signal}\n`); } catch (_) {}
      backendProcess = null;
    });

    console.log('[Electron] Backend spawned — PID:', backendProcess.pid, '| node:', nodeBin, '| port:', resolvedPort);

    // Wait up to 10 seconds for backend to become responsive
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 500));
      const healthy = await checkBackendHealth(resolvedPort);
      if (healthy) {
        console.log(`[Electron] Backend health check passed on port ${resolvedPort}.`);
        break;
      }
    }
  } catch (err) {
    console.warn('[Electron] Could not spawn backend:', err.message);
  }
}

/**
 * Resolve the hospital brand icon for both the main window and the system tray
 */
function resolveAppIcon() {
  const iconBaseDev = path.join(__dirname, 'public');
  const iconBaseProd = process.resourcesPath;

  const icoPaths = app.isPackaged
    ? [path.join(iconBaseProd, 'app-icon.ico')]
    : [path.join(iconBaseDev, 'app-icon.ico')];

  const pngPaths = app.isPackaged
    ? [path.join(iconBaseProd, 'app-icon.png')]
    : [path.join(iconBaseDev, 'app-icon.png')];

  const iconFile = [...icoPaths, ...pngPaths].find(p => {
    try { return fs.existsSync(p); } catch { return false; }
  });

  if (!iconFile) {
    console.warn('[Electron] No icon file found in expected locations.');
    return undefined;
  }

  try {
    const img = nativeImage.createFromPath(iconFile);
    if (img.isEmpty()) {
      console.warn('[Electron] nativeImage loaded but is empty for:', iconFile);
      return undefined;
    }
    console.log('[Electron] Loaded icon from:', iconFile);
    return img;
  } catch (e) {
    console.warn('[Electron] Failed to load icon via nativeImage:', e.message);
    return undefined;
  }
}

/**
 * Show and focus the main desktop window (recreating it if needed)
 */
function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

/**
 * Create a System Tray icon so closing the window keeps the hospital server
 * running in the background for all LAN client computers.
 */
function createTray() {
  if (tray) return;

  try {
    let trayIcon = resolveAppIcon();
    if (!trayIcon) {
      trayIcon = nativeImage.createEmpty();
    } else if (process.platform === 'darwin') {
      trayIcon = trayIcon.resize({ width: 16, height: 16 });
    }

    tray = new Tray(trayIcon);
    tray.setToolTip(`${APP_TITLE} — Server running on port ${BACKEND_PORT}`);

    const contextMenu = Menu.buildFromTemplate([
      {
        label: `Open ${APP_TITLE}`,
        click: () => showMainWindow()
      },
      {
        label: 'Hide Window (Keep Server Running)',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.hide();
          }
        }
      },
      { type: 'separator' },
      {
        label: `LAN Server Active — Port ${BACKEND_PORT}`,
        enabled: false
      },
      { type: 'separator' },
      {
        label: 'Quit & Stop Hospital Server',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => showMainWindow());
    tray.on('click', () => {
      if (process.platform === 'win32') {
        showMainWindow();
      }
    });
    console.log('[Electron] System tray initialized.');
  } catch (err) {
    console.warn('[Electron] Could not initialize system tray:', err.message);
  }
}

/**
 * Create the main desktop application window
 */
function createMainWindow() {
  const appIcon = resolveAppIcon();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 720,
    title: APP_TITLE,
    icon: appIcon,
    backgroundColor: '#0f172a',
    show: false, // Don't show until ready-to-show to avoid blank white flash
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'electron-preload.cjs')
    }
  });

  // Keep title locked to the hospital brand
  mainWindow.setTitle(APP_TITLE);
  mainWindow.on('page-title-updated', (e) => {
    e.preventDefault();
    mainWindow.setTitle(APP_TITLE);
  });

  // Reveal window once UI is rendered
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // Handle external links in native browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  // Load the application
  if (isDev) {
    waitForViteServer().then((devUrl) => {
      if (devUrl) {
        console.log('[Electron] Loading dev server from:', devUrl);
        mainWindow.loadURL(devUrl).catch(() => {
          console.log('[Electron] loadURL failed, loading local build file...');
          loadDistFile(mainWindow);
        });
      } else {
        console.log('[Electron] Dev server not available, loading local build file...');
        loadDistFile(mainWindow);
      }
    });
  } else {
    // In production: load the frontend immediately, backend starts concurrently
    loadDistFile(mainWindow);
  }

  // Minimize to System Tray on close so LAN clients stay connected
  mainWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();

      if (process.platform === 'win32' && !hasShownTrayNotice && typeof tray.displayBalloon === 'function') {
        hasShownTrayNotice = true;
        try {
          tray.displayBalloon({
            title: 'Faith Foundation Hospital Server Running',
            content: 'The app was minimized to the system tray so connected hospital computers stay online. Right-click the tray icon to reopen or stop the server.'
          });
        } catch (_) {}
      }
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * Find and load the built dist/index.html into the given window.
 * Works both inside an .asar archive and in an unpacked production build.
 * @param {BrowserWindow} win
 * @param {string} [hash] - optional hash fragment e.g. '/login'
 */
function loadDistFile(win, hash) {
  const possiblePaths = [
    // Prefer the unpacked extraResources copy (always present in packaged macOS/Windows/Linux builds)
    ...(app.isPackaged ? [path.join(process.resourcesPath, 'frontend-dist', 'index.html')] : []),
    path.join(app.getAppPath(), 'dist', 'index.html'),
    path.join(app.getAppPath(), 'index.html'),
    path.join(__dirname, 'dist', 'index.html'),
    path.join(__dirname, 'index.html'),
  ];

  console.log('[Electron] Searching for index.html in:');
  possiblePaths.forEach(p => {
    const exists = (() => { try { return fs.existsSync(p); } catch { return false; } })();
    console.log(`  [${exists ? 'FOUND' : '    '}] ${p}`);
  });

  const validPath = possiblePaths.find((p) => {
    try { return fs.existsSync(p); } catch (e) { return false; }
  });

  const target = validPath || path.join(app.getAppPath(), 'dist', 'index.html');
  console.log('[Electron] Loading:', target, hash ? `#${hash}` : '');
  const opts = hash ? { hash } : undefined;
  win.loadFile(target, opts).catch((err) => {
    console.error('[Electron] Failed to load index.html from ' + target, err);
  });
}

/**
 * Build application native menu
 */
function createMenu() {
  const template = [
    {
      label: 'Faith Foundation Hospital',
      submenu: [
        { role: 'about', label: `About ${APP_TITLE}` },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide', label: `Hide ${APP_TITLE}` },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: `Quit ${APP_TITLE}` }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' },
        { type: 'separator' },
        { role: 'window' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

/**
 * Cleanly terminate background processes on Windows & Unix
 */
function killBackend() {
  if (backendProcess) {
    try {
      if (process.platform === 'win32') {
        const { execSync } = require('child_process');
        execSync(`taskkill /pid ${backendProcess.pid} /T /F`, { stdio: 'ignore' });
      } else {
        backendProcess.kill('SIGTERM');
      }
    } catch (e) {
      try { backendProcess.kill('SIGKILL'); } catch (err) {}
    }
    backendProcess = null;
  }
}

// App lifecycle
// IMPORTANT: Must be set before app is ready on Windows for taskbar icon to work
if (process.platform === 'win32') {
  app.setAppUserModelId('com.terkage.faithfoundationhospital');
}

// Ensure only a single instance runs; relaunching brings the tray-hidden window back
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

app.whenReady().then(async () => {
  // Always clear stale Chromium HTTP/code cache on packaged app startup so updated builds load fresh UI bundles immediately
  if (app.isPackaged) {
    try {
      await session.defaultSession.clearCache();
    } catch (_) {}
  }

  // Enable full Camera & Microphone access inside the compiled Electron app (Windows, macOS, Linux)
  // for Patient Photo Capture, AI Paper Folder Camera Scanning, Biometric Voice Handover, and Voice Dictation.
  try {
    const allowedMediaPermissions = new Set([
      'media',
      'audioCapture',
      'videoCapture',
      'mediaKeySystem',
      'notifications',
      'clipboard-read',
      'clipboard-sanitized-write',
    ]);

    session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
      if (allowedMediaPermissions.has(permission)) return true;
      return true;
    });

    session.defaultSession.setPermissionRequestHandler(async (_webContents, permission, callback) => {
      if (allowedMediaPermissions.has(permission)) {
        if (process.platform === 'darwin' && permission === 'media') {
          try {
            await systemPreferences.askForMediaAccess('camera');
            await systemPreferences.askForMediaAccess('microphone');
          } catch (_) {}
        }
        callback(true);
        return;
      }
      callback(true);
    });
    console.log('[Electron] Camera & Microphone permission handlers enabled.');
  } catch (permErr) {
    console.warn('[Electron] Could not register media permission handlers:', permErr.message);
  }

  // Prevent the OS from putting the host PC to sleep while the hospital server is running
  // (The display/monitor can still turn off normally to save power.)
  try {
    powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
    console.log('[Electron] Power save blocker active (ID:', powerSaveBlockerId, ')');
  } catch (err) {
    console.warn('[Electron] Could not start powerSaveBlocker:', err.message);
  }

  if (app.setAboutPanelOptions) {
    app.setAboutPanelOptions({
      applicationName: APP_TITLE,
      applicationVersion: '1.0.0',
      copyright: 'Copyright © 2026 Terk-Age LTD. All rights reserved.',
      credits: 'Published & Maintained by Terk-Age LTD',
      authors: ['Terk-Age LTD']
    });
  }
  createMenu();
  await ensureBackendRunning();
  createTray();
  createMainWindow();

  // Handle renderer request to fully navigate to the login page after logout.
  // Using loadFile/loadURL (full navigation) rather than just setting the hash
  // is the ONLY reliable approach in a packaged Electron app: React Router's
  // ProtectedRoute guard re-evaluates cleanly on a fresh page load.
  ipcMain.on('reload-to-login', () => {
    if (!mainWindow) return;
    console.log('[Electron] reload-to-login: navigating to login page');
    if (isDev) {
      mainWindow.loadURL(FRONTEND_DEV_URL + '/#/login').catch((err) => {
        console.error('[Electron] Dev reload-to-login failed:', err);
        loadDistFile(mainWindow, '/login');
      });
    } else {
      loadDistFile(mainWindow, '/login');
    }
  });

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('window-all-closed', () => {
  // Keep running in the system tray so LAN clients stay connected unless explicitly quitting
  if (isQuitting || !tray) {
    killBackend();
    app.quit();
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  if (powerSaveBlockerId !== null && powerSaveBlocker.isStarted(powerSaveBlockerId)) {
    try { powerSaveBlocker.stop(powerSaveBlockerId); } catch (_) {}
    powerSaveBlockerId = null;
  }
  if (tray) {
    try { tray.destroy(); } catch (_) {}
    tray = null;
  }
  killBackend();
});

app.on('will-quit', () => {
  killBackend();
});
