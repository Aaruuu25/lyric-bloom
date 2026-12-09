chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'GET_SONGS') {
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
      sendResponse({ ok: true, songs: valid });
    } catch {
      sendResponse({ ok: false, songs: [] });
    }
    return true;
  }

  if (msg.type === 'TOGGLE_IN_APP_COVERFLOW') {
    window.postMessage({ type: 'LYRIC_BLOOM_EXT_TOGGLE_COVERFLOW' }, window.location.origin);
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === 'PLAY_SONG' && typeof msg.videoId === 'string') {
    window.postMessage(
      { type: 'LYRIC_BLOOM_EXT_PLAY', videoId: msg.videoId },
      window.location.origin
    );
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === 'TOGGLE_PLAY') {
    window.postMessage({ type: 'LYRIC_BLOOM_EXT_TOGGLE_PLAY' }, window.location.origin);
    sendResponse({ ok: true });
    return true;
  }
});
