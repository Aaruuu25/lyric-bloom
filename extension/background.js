const LYRIC_BLOOM_PATTERNS = [
  'https://lyric-bloom-sigma.vercel.app/*',
  'http://localhost/*',
  'http://127.0.0.1/*',
];

async function findLyricBloomTab() {
  const tabs = await chrome.tabs.query({ url: LYRIC_BLOOM_PATTERNS });
  return tabs[0] || null;
}

function readLibraryAndStateFromTab() {
  try {
    const raw = localStorage.getItem('lyric-bloom:library:v1');
    const items = raw ? JSON.parse(raw) : [];
    const now = Date.now();
    const cutoff = now - 24 * 60 * 60 * 1000;
    const valid = Array.isArray(items)
      ? items.filter((s) => s && (s.isFavorite || s.playedAt >= cutoff))
      : [];
    valid.sort((a, b) => {
      if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) return a.isFavorite ? -1 : 1;
      return (b.playedAt || 0) - (a.playedAt || 0);
    });
    const state = window.__lyricBloomState || null;
    return { songs: valid, state };
  } catch {
    return { songs: [], state: null };
  }
}

function readStateOnlyFromTab() {
  return window.__lyricBloomState || null;
}

function postToTab(msg) {
  window.postMessage(msg, window.location.origin);
}

let popupWindowId = null;

async function openFloatingPopup() {
  if (popupWindowId !== null) {
    try {
      await chrome.windows.remove(popupWindowId);
      popupWindowId = null;
      return;
    } catch {
      popupWindowId = null;
    }
  }
  const win = await chrome.windows.create({
    url: chrome.runtime.getURL('popup.html'),
    type: 'popup',
    width: 720,
    height: 430,
    focused: true,
  });
  popupWindowId = win.id ?? null;
}

chrome.windows.onRemoved.addListener((id) => {
  if (id === popupWindowId) popupWindowId = null;
});

async function summonSwitcher() {
  const lastWin = await chrome.windows.getLastFocused().catch(() => null);
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const lbTab = await findLyricBloomTab();

  // If Chrome is NOT the focused OS app (e.g. user pressed Global Ctrl+Shift+Z from VS Code / Game / Desktop),
  // open our standalone floating popup window right on top!
  if (!lastWin || !lastWin.focused) {
    await openFloatingPopup();
    return;
  }

  if (activeTab && lbTab && activeTab.id === lbTab.id) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: lbTab.id },
        world: 'MAIN',
        func: postToTab,
        args: [{ type: 'LYRIC_BLOOM_EXT_TOGGLE_COVERFLOW' }],
      });
    } catch {
      // ignore
    }
    return;
  }

  if (activeTab && activeTab.id) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['overlay.js'],
      });
    } catch {
      // Restricted pages like chrome://newtab or Chrome Web Store -> open floating popup instead!
      await openFloatingPopup();
    }
  } else {
    await openFloatingPopup();
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-coverflow') {
    summonSwitcher();
  }
});

chrome.action.onClicked.addListener(() => {
  summonSwitcher();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'EXT_FETCH_SONGS') {
    findLyricBloomTab().then(async (lbTab) => {
      if (!lbTab || !lbTab.id) {
        sendResponse({ songs: [], state: null, error: 'NO_TAB' });
        return;
      }
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: lbTab.id },
          world: 'MAIN',
          func: readLibraryAndStateFromTab,
        });
        sendResponse({
          songs: result && Array.isArray(result.songs) ? result.songs : [],
          state: result ? result.state : null,
        });
      } catch {
        sendResponse({ songs: [], state: null, error: 'NO_BRIDGE' });
      }
    });
    return true;
  }

  if (msg.type === 'EXT_GET_STATE') {
    findLyricBloomTab().then(async (lbTab) => {
      if (!lbTab || !lbTab.id) {
        sendResponse({ state: null });
        return;
      }
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: lbTab.id },
          world: 'MAIN',
          func: readStateOnlyFromTab,
        });
        sendResponse({ state: result || null });
      } catch {
        sendResponse({ state: null });
      }
    });
    return true;
  }

  if (msg.type === 'EXT_PLAY_SONG' && typeof msg.videoId === 'string') {
    findLyricBloomTab().then(async (lbTab) => {
      if (lbTab && lbTab.id) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: lbTab.id },
            world: 'MAIN',
            func: postToTab,
            args: [{ type: 'LYRIC_BLOOM_EXT_PLAY', videoId: msg.videoId }],
          });
        } catch {
          // ignore
        }
      }
    });
  }

  if (msg.type === 'EXT_TOGGLE_PLAY') {
    findLyricBloomTab().then(async (lbTab) => {
      if (lbTab && lbTab.id) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: lbTab.id },
            world: 'MAIN',
            func: postToTab,
            args: [{ type: 'LYRIC_BLOOM_EXT_TOGGLE_PLAY' }],
          });
        } catch {
          // ignore
        }
      }
    });
  }

  if (msg.type === 'EXT_SEEK' && typeof msg.time === 'number') {
    findLyricBloomTab().then(async (lbTab) => {
      if (lbTab && lbTab.id) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId: lbTab.id },
            world: 'MAIN',
            func: postToTab,
            args: [{ type: 'LYRIC_BLOOM_EXT_SEEK', time: msg.time }],
          });
        } catch {
          // ignore
        }
      }
    });
  }
});
