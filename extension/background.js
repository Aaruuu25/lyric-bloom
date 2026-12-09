const LYRIC_BLOOM_PATTERNS = [
  'https://lyric-bloom-sigma.vercel.app/*',
  'http://localhost/*',
  'http://127.0.0.1/*',
];

async function findLyricBloomTab() {
  const tabs = await chrome.tabs.query({ url: LYRIC_BLOOM_PATTERNS });
  return tabs[0] || null;
}

async function summonSwitcher() {
  const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const lbTab = await findLyricBloomTab();

  if (activeTab && lbTab && activeTab.id === lbTab.id) {
    chrome.tabs.sendMessage(lbTab.id, { type: 'TOGGLE_IN_APP_COVERFLOW' });
    return;
  }

  if (activeTab && activeTab.id) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['overlay.js'],
      });
    } catch {
      // Restricted pages like chrome:// cannot be scripted; focus Lyric Bloom tab as fallback
      if (lbTab && lbTab.id) {
        await chrome.tabs.update(lbTab.id, { active: true });
        chrome.tabs.sendMessage(lbTab.id, { type: 'TOGGLE_IN_APP_COVERFLOW' });
      }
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
    findLyricBloomTab().then((lbTab) => {
      if (!lbTab || !lbTab.id) {
        sendResponse({ songs: [], error: 'NO_TAB' });
        return;
      }
      chrome.tabs.sendMessage(lbTab.id, { type: 'GET_SONGS' }, (res) => {
        if (chrome.runtime.lastError || !res) {
          sendResponse({ songs: [], error: 'NO_BRIDGE' });
          return;
        }
        sendResponse({ songs: res.songs || [] });
      });
    });
    return true;
  }

  if (msg.type === 'EXT_PLAY_SONG' && typeof msg.videoId === 'string') {
    findLyricBloomTab().then((lbTab) => {
      if (lbTab && lbTab.id) {
        chrome.tabs.sendMessage(lbTab.id, { type: 'PLAY_SONG', videoId: msg.videoId });
      }
    });
  }
});
