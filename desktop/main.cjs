const path = require('path');
const {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  session,
  Tray,
} = require('electron');

const APP_URL = process.env.LYRIC_BLOOM_URL || 'https://lyric-bloom-sigma.vercel.app';

let mainWin = null;
let switcherWin = null;
let tray = null;
let isQuitting = false;

function createMainWindow() {
  const iconPath = path.join(__dirname, '..', 'public', 'icon-512.png');
  mainWin = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 580,
    backgroundColor: '#06070c',
    title: 'Lyric Bloom',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWin.loadURL(APP_URL);

  mainWin.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWin.hide();
    }
  });
}

function createSwitcherWindow() {
  switcherWin = new BrowserWindow({
    width: 780,
    height: 440,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  switcherWin.setAlwaysOnTop(true, 'screen-saver');
  switcherWin.loadFile(path.join(__dirname, 'switcher.html'));

  switcherWin.on('blur', () => {
    if (switcherWin && switcherWin.isVisible()) {
      switcherWin.hide();
    }
  });

  switcherWin.on('closed', () => {
    switcherWin = null;
  });
}

function toggleSwitcher() {
  if (!switcherWin || switcherWin.isDestroyed()) {
    createSwitcherWindow();
  }
  if (switcherWin.isVisible()) {
    switcherWin.hide();
    return;
  }
  switcherWin.center();
  switcherWin.show();
  switcherWin.focus();
  switcherWin.webContents.send('lb:refresh');
}

function createTray() {
  const iconPath = path.join(__dirname, '..', 'public', 'icon-192.png');
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Lyric Bloom (Ctrl+Shift+Z)');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: 'Open Lyric Bloom',
        click: () => {
          if (mainWin) {
            mainWin.show();
            mainWin.focus();
          }
        },
      },
      {
        label: 'Song Switcher (Ctrl+Shift+Z)',
        click: () => toggleSwitcher(),
      },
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
  tray.on('click', () => {
    if (mainWin) {
      mainWin.show();
      mainWin.focus();
    }
  });
}

ipcMain.handle('lb:fetch-songs-and-state', async () => {
  if (!mainWin || mainWin.isDestroyed()) return { songs: [], state: null };
  try {
    return await mainWin.webContents.executeJavaScript(`(() => {
      try {
        const raw = localStorage.getItem('lyric-bloom:library:v1');
        const items = raw ? JSON.parse(raw) : [];
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const valid = Array.isArray(items)
          ? items.filter((s) => s && (s.isFavorite || s.playedAt >= cutoff))
          : [];
        valid.sort((a, b) => {
          if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) return a.isFavorite ? -1 : 1;
          return (b.playedAt || 0) - (a.playedAt || 0);
        });
        return { songs: valid, state: window.__lyricBloomState || null };
      } catch {
        return { songs: [], state: null };
      }
    })()`);
  } catch {
    return { songs: [], state: null };
  }
});

ipcMain.handle('lb:get-state', async () => {
  if (!mainWin || mainWin.isDestroyed()) return null;
  try {
    return await mainWin.webContents.executeJavaScript('window.__lyricBloomState || null');
  } catch {
    return null;
  }
});

ipcMain.on('lb:play-song', (_e, videoId) => {
  if (!mainWin || mainWin.isDestroyed() || typeof videoId !== 'string') return;
  mainWin.webContents
    .executeJavaScript(
      `window.postMessage({ type: 'LYRIC_BLOOM_EXT_PLAY', videoId: ${JSON.stringify(videoId)} }, window.location.origin)`
    )
    .catch(() => {});
});

ipcMain.on('lb:toggle-play', () => {
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.webContents
    .executeJavaScript(
      `window.postMessage({ type: 'LYRIC_BLOOM_EXT_TOGGLE_PLAY' }, window.location.origin)`
    )
    .catch(() => {});
});

ipcMain.on('lb:seek', (_e, time) => {
  if (!mainWin || mainWin.isDestroyed() || typeof time !== 'number') return;
  mainWin.webContents
    .executeJavaScript(
      `window.postMessage({ type: 'LYRIC_BLOOM_EXT_SEEK', time: ${Number(time)} }, window.location.origin)`
    )
    .catch(() => {});
});

ipcMain.on('lb:hide-switcher', () => {
  if (switcherWin && switcherWin.isVisible()) switcherWin.hide();
});

app.whenReady().then(() => {
  // Allow camera for Sing-Along Mirror Mode
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'media') callback(true);
    else callback(false);
  });

  createMainWindow();
  createSwitcherWindow();
  createTray();

  globalShortcut.register('CommandOrControl+Shift+Z', () => {
    toggleSwitcher();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
