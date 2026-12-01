const { app, BrowserWindow, Menu, Tray, shell, nativeImage, ipcMain, Notification } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const APP_DIR = path.join(__dirname, '..', 'app');
const ICON_PATH = path.join(__dirname, 'icon.png');
const PREFERRED_PORT = 18473;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

let server = null;
let baseUrl = '';
let mainWin = null;
let tray = null;
let isQuitting = false;

// Ensure single instance so alarms & localStorage never conflict
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

function startStaticServer(port) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      try {
        const parsed = new URL(req.url, 'http://localhost');
        let rel = decodeURIComponent(parsed.pathname);
        if (rel === '/' || rel === '') rel = '/index.html';

        const filePath = path.normalize(path.join(APP_DIR, rel));
        // Prevent path traversal outside APP_DIR (boundary-aware check)
        if (filePath !== APP_DIR && !filePath.startsWith(APP_DIR + path.sep)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        fs.stat(filePath, (err, stat) => {
          if (err || !stat.isFile()) {
            // SPA fallback to index.html for unknown routes
            const fallback = path.join(APP_DIR, 'index.html');
            fs.readFile(fallback, (ferr, data) => {
              if (ferr) {
                res.writeHead(404);
                res.end('Not found');
                return;
              }
              res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
              res.end(data);
            });
            return;
          }

          const ext = path.extname(filePath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache',
          });
          fs.createReadStream(filePath).pipe(res);
        });
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
      }
    });

    srv.on('error', (err) => {
      if (err.code === 'EADDRINUSE' && port !== 0) {
        // Fallback to any free port if 18473 is occupied
        startStaticServer(0).then(resolve, reject);
      } else {
        reject(err);
      }
    });

    srv.listen(port, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, url: `http://localhost:${addr.port}` });
    });
  });
}

function loadAppIcon() {
  if (fs.existsSync(ICON_PATH)) {
    return nativeImage.createFromPath(ICON_PATH);
  }
  return undefined;
}

function showMainWindow(targetPath = null) {
  if (!mainWin || mainWin.isDestroyed()) {
    createWindow();
  }
  if (targetPath && baseUrl) {
    mainWin.loadURL(`${baseUrl}${targetPath}`);
  }
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}

function createWindow() {
  const icon = loadAppIcon();
  mainWin = new BrowserWindow({
    width: 480,
    height: 820,
    minWidth: 380,
    minHeight: 620,
    title: 'Study Buddy',
    backgroundColor: '#eff6ff',
    icon,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false, // Keep surprise study alarms & Pomodoro timer accurate when minimized
    },
  });

  mainWin.loadURL(`${baseUrl}/index.html`);

  // Open external links (Facebook, email, GitHub, etc.) in the default system browser
  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(baseUrl)) {
      return { action: 'allow' };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWin.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(baseUrl)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Grant notification & media permissions for alarms, notifications, and camera note scanning
  mainWin.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = ['notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

  // Keep running in the system tray when closed so surprise alarms still fire
  mainWin.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWin.hide();
    }
  });
}

function createMenu() {
  const template = [
    {
      label: 'Study Buddy',
      submenu: [
        { label: 'Student App', accelerator: 'CmdOrCtrl+1', click: () => showMainWindow('/index.html') },
        { label: 'Admin Dashboard', accelerator: 'CmdOrCtrl+Shift+A', click: () => showMainWindow('/admin.html') },
        { type: 'separator' },
        {
          label: 'Always on Top',
          type: 'checkbox',
          checked: false,
          click: (item) => {
            if (mainWin && !mainWin.isDestroyed()) mainWin.setAlwaysOnTop(item.checked);
          },
        },
        { type: 'separator' },
        { label: 'Hide to Tray', accelerator: 'CmdOrCtrl+W', click: () => mainWin?.hide() },
        {
          label: 'Quit Study Buddy',
          accelerator: 'CmdOrCtrl+Q',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ],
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
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { role: 'toggleDevTools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const icon = loadAppIcon();
  if (!icon || icon.isEmpty()) return;
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('Study Buddy — Surprise alarms active');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Study Buddy', click: () => showMainWindow() },
      { label: 'Open Admin Dashboard', click: () => showMainWindow('/admin.html') },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ])
  );
  tray.on('click', () => showMainWindow());
}

// IPC bridge for desktop-specific enhancements (e.g., bringing window to front on alarm)
ipcMain.on('sb:focus-alarm', () => {
  showMainWindow();
  if (mainWin && !mainWin.isDestroyed()) {
    mainWin.flashFrame(true);
  }
});

ipcMain.on('sb:notify', (_evt, { title, body }) => {
  if (Notification.isSupported()) {
    const n = new Notification({ title: title || 'Study Buddy', body: body || '', icon: loadAppIcon() });
    n.on('click', () => showMainWindow());
    n.show();
  }
});

app.whenReady().then(async () => {
  app.setAppUserModelId('com.grabbyapp.studybuddy');
  const started = await startStaticServer(PREFERRED_PORT);
  server = started.server;
  baseUrl = started.url;
  createMenu();
  createTray();
  createWindow();
});

app.on('before-quit', () => {
  isQuitting = true;
  if (server) server.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !tray) {
    app.quit();
  }
});
