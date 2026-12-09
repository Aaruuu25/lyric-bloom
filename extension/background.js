const LYRIC_BLOOM_PATTERNS = [
  'https://lyric-bloom-sigma.vercel.app/*',
  'http://localhost/*',
  'http://127.0.0.1/*',
];

async function findLyricBloomTab() {
  const tabs = await chrome.tabs.query({ url: LYRIC_BLOOM_PATTERNS });
  return tabs[0] || null;
}

function readLibraryFromTab() {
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
    return valid;
  } catch {
    return [];
  }
}

function postPlayToTab(videoId) {
  window.postMessage({ type: 'LYRIC_BLOOM_EXT_PLAY', videoId }, window.location.origin);
}

function postToggleCoverflowToTab() {
  window.postMessage({ type: 'LYRIC_BLOOM_EXT_TOGGLE_COVERFLOW' }, window.location.origin);
}

async function summonSwitcher() {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const lbTab = await findLyricBloomTab();

  if (activeTab && lbTab && activeTab.id === lbTab.id) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: lbTab.id },
        func: postToggleCoverflowToTab,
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
      // Restricted pages like chrome://newtab or chrome://extensions block script injection
    }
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
        sendResponse({ songs: [], error: 'NO_TAB' });
        return;
      }
      try {
        const [{ result }] = await chrome.scripting.executeScript({
          target: { tabId: lbTab.id },
          func: readLibraryFromTab,
        });
        sendResponse({ songs: Array.isArray(result) ? result : [] });
      } catch {
        sendResponse({ songs: [], error: 'NO_BRIDGE' });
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
            func: postPlayToTab,
            args: [msg.videoId],
          });
        } catch {
          // ignore
        }
      }
    });
  }
});
