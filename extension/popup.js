(() => {
  const root = document.getElementById('root');
  if (!root) return;

  const fmtTime = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  chrome.runtime.sendMessage({ type: 'EXT_FETCH_SONGS' }, (res) => {
    const songs = res && Array.isArray(res.songs) ? res.songs : [];
    let liveState = (res && res.state) || null;
    const noTab = res && res.error === 'NO_TAB';

    if (noTab) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Open Lyric Bloom in a browser tab first to switch songs from anywhere.';
      root.appendChild(empty);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') window.close();
      });
      return;
    }

    const fan = document.createElement('div');
    fan.className = 'fan';
    const metaBox = document.createElement('div');
    metaBox.className = 'meta';
    const titleEl = document.createElement('div');
    titleEl.className = 'title';
    const artistEl = document.createElement('div');
    artistEl.className = 'artist';
    metaBox.append(titleEl, artistEl);

    const dock = document.createElement('div');
    dock.className = 'dock';
    const ctrls = document.createElement('div');
    ctrls.className = 'dock-ctrls';
    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'dock-btn';
    prevBtn.textContent = '⏮';
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'dock-btn is-main';
    playBtn.textContent = '▶';
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'dock-btn';
    nextBtn.textContent = '⏭';
    ctrls.append(prevBtn, playBtn, nextBtn);

    const dockNow = document.createElement('div');
    dockNow.className = 'dock-now';
    const dockThumb = document.createElement('img');
    dockThumb.className = 'dock-thumb';
    const dockMeta = document.createElement('div');
    dockMeta.className = 'dock-meta';
    const dockTitle = document.createElement('div');
    dockTitle.className = 'dock-title';
    const dockArtist = document.createElement('div');
    dockArtist.className = 'dock-artist';
    dockMeta.append(dockTitle, dockArtist);
    dockNow.append(dockThumb, dockMeta);

    const dockSeek = document.createElement('div');
    dockSeek.className = 'dock-seek';
    const curEl = document.createElement('span');
    curEl.className = 'dock-time';
    curEl.textContent = '0:00';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'dock-slider';
    slider.min = '0';
    slider.max = '100';
    slider.step = '0.5';
    slider.value = '0';
    const durEl = document.createElement('span');
    durEl.className = 'dock-time';
    durEl.textContent = '0:00';
    dockSeek.append(curEl, slider, durEl);

    dock.append(ctrls, dockNow, dockSeek);

    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Scroll or ← → • Space play/pause • Enter to switch • Esc to close';

    if (songs.length > 0) {
      root.append(fan, metaBox, dock, hint);
    } else {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No saved or recent songs yet — use the player dock below.';
      root.append(empty, dock, hint);
    }

    let focusIdx = 0;
    if (liveState && liveState.activeVideoId && songs.length > 0) {
      const idx = songs.findIndex((s) => s.videoId === liveState.activeVideoId);
      if (idx >= 0) focusIdx = idx;
    }
    let wheelAccum = 0;
    let isScrubbing = false;
    let seekLockUntil = 0;
    let playLockUntil = 0;

    const cardEls = songs.map((song, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      if (song.meta && song.meta.coverUrl && /^https?:\/\//i.test(song.meta.coverUrl)) {
        const img = document.createElement('img');
        img.src = song.meta.coverUrl;
        img.alt = (song.meta && song.meta.title) || 'Cover';
        card.appendChild(img);
      }
      card.onclick = () => {
        if (idx === focusIdx) {
          chrome.runtime.sendMessage({ type: 'EXT_PLAY_SONG', videoId: song.videoId });
          window.close();
        } else {
          focusIdx = idx;
          render();
        }
      };
      fan.appendChild(card);
      return card;
    });

    const syncDock = () => {
      if (!liveState) return;
      const now = Date.now();
      if (now >= playLockUntil) {
        playBtn.textContent = liveState.isPlaying ? '❚❚' : '▶';
      }
      const meta = liveState.meta || {};
      dockTitle.textContent = meta.title || 'Petal & Verse';
      dockArtist.textContent = meta.artist || '';
      if (meta.coverUrl && /^https?:\/\//i.test(meta.coverUrl)) {
        dockThumb.style.display = 'block';
        if (dockThumb.src !== meta.coverUrl) dockThumb.src = meta.coverUrl;
      } else {
        dockThumb.style.display = 'none';
      }
      const dur = Number(liveState.duration) || 0;
      const cur = Number(liveState.currentTime) || 0;
      durEl.textContent = fmtTime(dur);
      if (!isScrubbing && now >= seekLockUntil) {
        curEl.textContent = fmtTime(cur);
        slider.max = String(dur > 0 ? dur : 100);
        slider.value = String(dur > 0 ? Math.min(cur, dur) : 0);
        slider.disabled = dur <= 0;
      }
    };

    const render = () => {
      if (songs.length === 0) return;
      focusIdx = Math.max(0, Math.min(songs.length - 1, focusIdx));
      cardEls.forEach((card, idx) => {
        const offset = idx - focusIdx;
        const abs = Math.abs(offset);
        card.classList.toggle('is-center', offset === 0);
        card.style.pointerEvents = abs <= 4 ? 'auto' : 'none';
        card.style.visibility = abs <= 5 ? 'visible' : 'hidden';

        const tx = offset * 96;
        const tz = -abs * 60;
        const rotY = offset === 0 ? 0 : offset < 0 ? 26 : -26;
        const scale = offset === 0 ? 1 : Math.max(0.58, 0.88 - abs * 0.1);
        const opacity = abs > 4 ? 0 : offset === 0 ? 1 : Math.max(0.32, 0.88 - abs * 0.18);

        card.style.transform = `translate3d(${tx}px, 0, ${tz}px) rotateY(${rotY}deg) scale(${scale})`;
        card.style.zIndex = String(20 - abs);
        card.style.opacity = String(opacity);
      });
      const current = songs[focusIdx];
      titleEl.textContent = (current.meta && current.meta.title) || 'Untitled';
      artistEl.textContent = (current.meta && current.meta.artist) || '';
    };

    const stepTrack = (dir) => {
      if (songs.length === 0) return;
      const next = (focusIdx + dir + songs.length) % songs.length;
      focusIdx = next;
      render();
      chrome.runtime.sendMessage({ type: 'EXT_PLAY_SONG', videoId: songs[next].videoId });
    };

    prevBtn.onclick = () => stepTrack(-1);
    nextBtn.onclick = () => stepTrack(1);
    playBtn.onclick = () => {
      playLockUntil = Date.now() + 700;
      chrome.runtime.sendMessage({ type: 'EXT_TOGGLE_PLAY' });
      if (liveState) {
        liveState.isPlaying = !liveState.isPlaying;
        playBtn.textContent = liveState.isPlaying ? '❚❚' : '▶';
      }
    };
    slider.oninput = () => {
      isScrubbing = true;
      curEl.textContent = fmtTime(Number(slider.value));
    };
    slider.onchange = () => {
      const t = Number(slider.value);
      isScrubbing = false;
      seekLockUntil = Date.now() + 900;
      chrome.runtime.sendMessage({ type: 'EXT_SEEK', time: t });
    };

    setInterval(() => {
      chrome.runtime.sendMessage({ type: 'EXT_GET_STATE' }, (r) => {
        if (r && r.state) {
          liveState = r.state;
          syncDock();
        }
      });
    }, 450);

    window.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (songs.length === 0) return;
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        wheelAccum += delta;
        if (Math.abs(wheelAccum) >= 32) {
          const dir = wheelAccum > 0 ? 1 : -1;
          wheelAccum = 0;
          focusIdx = Math.max(0, Math.min(songs.length - 1, focusIdx + dir));
          render();
        }
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        window.close();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        focusIdx = Math.min(Math.max(0, songs.length - 1), focusIdx + 1);
        render();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        focusIdx = Math.max(0, focusIdx - 1);
        render();
      } else if (e.code === 'Space') {
        e.preventDefault();
        playBtn.click();
      } else if (e.key === 'Enter' && songs[focusIdx]) {
        e.preventDefault();
        chrome.runtime.sendMessage({ type: 'EXT_PLAY_SONG', videoId: songs[focusIdx].videoId });
        window.close();
      }
    });

    render();
    syncDock();
  });
})();
