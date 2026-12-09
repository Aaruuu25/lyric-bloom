(() => {
  const HOST_ID = 'lyric-bloom-global-coverflow-host';
  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.remove();
    return;
  }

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

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, sans-serif; }
      .backdrop {
        position: fixed; inset: 0;
        display: grid; place-items: center;
        background: rgba(8, 10, 18, 0.44);
        backdrop-filter: blur(24px) saturate(165%);
        -webkit-backdrop-filter: blur(24px) saturate(165%);
        animation: fadeIn 200ms cubic-bezier(0.16, 1, 0.3, 1);
      }
      @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
      .stage {
        display: flex; flex-direction: column; align-items: center; gap: 16px;
        width: min(94vw, 840px); padding: 24px 16px;
      }
      .fan {
        position: relative; width: 100%; height: 235px;
        display: flex; align-items: center; justify-content: center;
        perspective: 1150px;
        transform-style: preserve-3d;
      }
      .card {
        position: absolute; width: 196px; height: 196px;
        border-radius: 20px; overflow: hidden; padding: 0;
        border: 1.5px solid rgba(255, 255, 255, 0.28);
        background: rgba(20, 22, 36, 0.72); cursor: pointer;
        will-change: transform, opacity;
        box-shadow: 0 22px 48px rgba(0, 0, 0, 0.58);
        transition:
          transform 420ms cubic-bezier(0.16, 1, 0.3, 1),
          opacity 320ms ease,
          border-color 260ms ease,
          box-shadow 260ms ease;
      }
      .card.is-center {
        border-color: rgba(255, 255, 255, 0.78);
        box-shadow: 0 28px 60px rgba(0, 0, 0, 0.68), 0 0 34px rgba(249, 223, 159, 0.26);
      }
      .card img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
      .meta {
        width: min(88vw, 380px); padding: 10px 16px; border-radius: 16px;
        background: linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0.06));
        border: 1px solid rgba(255, 255, 255, 0.25);
        box-shadow: 0 18px 40px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.3);
        backdrop-filter: blur(28px) saturate(180%);
        -webkit-backdrop-filter: blur(28px) saturate(180%);
        color: #f7f0e6; text-align: center;
      }
      .title { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .artist { font-size: 12.5px; color: rgba(247, 240, 230, 0.68); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dock {
        display: flex; flex-wrap: wrap; align-items: center; gap: 14px;
        width: min(92vw, 660px); padding: 11px 16px; border-radius: 20px;
        background: linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0.06));
        border: 1px solid rgba(255, 255, 255, 0.26);
        box-shadow: 0 22px 48px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.32);
        backdrop-filter: blur(28px) saturate(185%);
        -webkit-backdrop-filter: blur(28px) saturate(185%);
        color: #f7f0e6;
      }
      .dock-ctrls { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
      .dock-btn {
        width: 34px; height: 34px; border-radius: 50%;
        border: 1px solid rgba(255,255,255,0.18);
        background: rgba(255,255,255,0.09); color: #f7f0e6;
        display: grid; place-items: center; cursor: pointer; font-size: 13px;
        transition: background 150ms ease, transform 150ms ease;
      }
      .dock-btn:hover { background: rgba(255,255,255,0.22); transform: scale(1.05); }
      .dock-btn.is-main {
        width: 38px; height: 38px; font-size: 14px;
        background: rgba(255,255,255,0.22); border-color: rgba(255,255,255,0.38);
      }
      .dock-now { display: flex; align-items: center; gap: 10px; min-width: 130px; max-width: 200px; flex: 0 1 180px; }
      .dock-thumb {
        width: 34px; height: 34px; border-radius: 9px; object-fit: cover; flex-shrink: 0;
        border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.08);
      }
      .dock-meta { display: flex; flex-direction: column; min-width: 0; }
      .dock-title { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dock-artist { font-size: 11px; color: rgba(247,240,230,0.65); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dock-seek { display: flex; align-items: center; gap: 8px; flex: 1 1 180px; min-width: 160px; }
      .dock-time { font-size: 11px; font-variant-numeric: tabular-nums; color: rgba(247,240,230,0.74); min-width: 32px; text-align: center; }
      .dock-slider { flex: 1; height: 4px; accent-color: #f9df9f; cursor: pointer; }
      .hint { font-size: 12px; color: rgba(247, 240, 230, 0.62); text-align: center; }
      .empty {
        padding: 20px 26px; border-radius: 18px;
        background: linear-gradient(180deg, rgba(255,255,255,0.16), rgba(255,255,255,0.06));
        border: 1px solid rgba(255, 255, 255, 0.24);
        backdrop-filter: blur(28px) saturate(180%);
        color: #f7f0e6; text-align: center; font-size: 14px; line-height: 1.5;
      }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    const stage = document.createElement('div');
    stage.className = 'stage';

    let pollId = 0;
    const close = () => {
      if (pollId) clearInterval(pollId);
      window.removeEventListener('keydown', onKey, true);
      host.remove();
    };

    backdrop.addEventListener('click', close);
    stage.addEventListener('click', (e) => e.stopPropagation());

    if (noTab) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'Open Lyric Bloom in a tab first to switch songs from anywhere.';
      stage.appendChild(empty);
      backdrop.appendChild(stage);
      shadow.append(style, backdrop);
      document.documentElement.appendChild(host);
      const onKey = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        }
      };
      window.addEventListener('keydown', onKey, true);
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

    // macOS Liquid Glass Player & Seek Dock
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
      stage.append(fan, metaBox, dock, hint);
    } else {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = 'No saved or recent YouTube songs yet — use the player dock below.';
      stage.append(empty, dock, hint);
    }

    backdrop.appendChild(stage);
    shadow.append(style, backdrop);
    document.documentElement.appendChild(host);

    let focusIdx = 0;
    if (liveState && liveState.activeVideoId && songs.length > 0) {
      const idx = songs.findIndex((s) => s.videoId === liveState.activeVideoId);
      if (idx >= 0) focusIdx = idx;
    }
    let wheelAccum = 0;
    let isScrubbing = false;
    let seekLockUntil = 0;
    let playLockUntil = 0;

    // Persistent card nodes so CSS transitions animate smoothly instead of popping!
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
          close();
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
        const visible = abs <= 5;
        card.classList.toggle('is-center', offset === 0);
        card.style.pointerEvents = abs <= 4 ? 'auto' : 'none';
        card.style.visibility = visible ? 'visible' : 'hidden';

        const tx = offset * 108;
        const tz = -abs * 65;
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

    pollId = setInterval(() => {
      chrome.runtime.sendMessage({ type: 'EXT_GET_STATE' }, (r) => {
        if (r && r.state) {
          liveState = r.state;
          syncDock();
        }
      });
    }, 450);

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (songs.length === 0) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      wheelAccum += delta;
      if (Math.abs(wheelAccum) >= 32) {
        const dir = wheelAccum > 0 ? 1 : -1;
        wheelAccum = 0;
        focusIdx = Math.max(0, Math.min(songs.length - 1, focusIdx + dir));
        render();
      }
    };

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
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
        close();
      }
    };

    backdrop.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey, true);
    render();
    syncDock();
  });
})();
