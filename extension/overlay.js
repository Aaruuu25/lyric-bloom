(() => {
  const HOST_ID = 'lyric-bloom-global-coverflow-host';
  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.remove();
    return;
  }

  chrome.runtime.sendMessage({ type: 'EXT_FETCH_SONGS' }, (res) => {
    const songs = res && Array.isArray(res.songs) ? res.songs : [];
    const noTab = res && res.error === 'NO_TAB';

    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; margin: 0; padding: 0; font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; }
      .backdrop {
        position: fixed; inset: 0;
        display: grid; place-items: center;
        background: rgba(5, 6, 11, 0.62);
        backdrop-filter: blur(12px);
        animation: fadeIn 180ms ease-out;
      }
      @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
      .stage {
        display: flex; flex-direction: column; align-items: center; gap: 16px;
        width: min(94vw, 820px); padding: 24px 16px;
      }
      .fan {
        position: relative; width: 100%; height: 240px;
        display: flex; align-items: center; justify-content: center;
        perspective: 1100px;
      }
      .card {
        position: absolute; width: 196px; height: 196px;
        border-radius: 18px; overflow: hidden; padding: 0;
        border: 1.5px solid rgba(247, 240, 230, 0.24);
        background: #121528; cursor: pointer;
        box-shadow: 0 22px 48px rgba(0, 0, 0, 0.68);
        transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease, border-color 220ms ease;
      }
      .card.is-center {
        border-color: rgba(249, 223, 159, 0.85);
        box-shadow: 0 26px 56px rgba(0, 0, 0, 0.78), 0 0 32px rgba(249, 223, 159, 0.28);
      }
      .card img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .meta {
        width: min(88vw, 380px); padding: 11px 16px; border-radius: 14px;
        background: rgba(14, 16, 28, 0.84); border: 1px solid rgba(247, 240, 230, 0.16);
        color: #f7f0e6; text-align: center;
      }
      .title { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .artist { font-size: 12.5px; color: rgba(247, 240, 230, 0.64); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .hint { font-size: 12px; color: rgba(247, 240, 230, 0.6); text-align: center; }
      .empty {
        padding: 24px 28px; border-radius: 16px;
        background: rgba(14, 16, 28, 0.9); border: 1px solid rgba(247, 240, 230, 0.18);
        color: #f7f0e6; text-align: center; font-size: 14px; line-height: 1.5;
      }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'backdrop';
    const stage = document.createElement('div');
    stage.className = 'stage';

    const close = () => {
      window.removeEventListener('keydown', onKey, true);
      host.remove();
    };

    backdrop.addEventListener('click', close);
    stage.addEventListener('click', (e) => e.stopPropagation());

    if (noTab || songs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = noTab
        ? 'Open Lyric Bloom in a tab first to switch songs from anywhere.'
        : 'No saved or recent songs yet in Lyric Bloom.';
      stage.appendChild(empty);
      backdrop.appendChild(stage);
      shadow.append(style, backdrop);
      document.documentElement.appendChild(host);
      const onKeyEmpty = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          window.removeEventListener('keydown', onKeyEmpty, true);
          host.remove();
        }
      };
      window.addEventListener('keydown', onKeyEmpty, true);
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

    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Scroll or ← → • Enter / click center to play • Esc to close';

    stage.append(fan, metaBox, hint);
    backdrop.appendChild(stage);
    shadow.append(style, backdrop);
    document.documentElement.appendChild(host);

    let focusIdx = 0;
    let wheelAccum = 0;

    const render = () => {
      fan.textContent = '';
      focusIdx = Math.max(0, Math.min(songs.length - 1, focusIdx));
      songs.forEach((song, idx) => {
        const offset = idx - focusIdx;
        const abs = Math.abs(offset);
        if (abs > 4) return;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'card' + (offset === 0 ? ' is-center' : '');
        const tx = offset * 108;
        const tz = -abs * 65;
        const rotY = offset === 0 ? 0 : offset < 0 ? 26 : -26;
        const scale = offset === 0 ? 1 : Math.max(0.62, 0.88 - abs * 0.1);
        card.style.transform = `translate3d(${tx}px, 0, ${tz}px) rotateY(${rotY}deg) scale(${scale})`;
        card.style.zIndex = String(20 - abs);
        card.style.opacity = String(offset === 0 ? 1 : Math.max(0.32, 0.88 - abs * 0.18));
        if (song.meta && song.meta.coverUrl && /^https?:\/\//i.test(song.meta.coverUrl)) {
          const img = document.createElement('img');
          img.src = song.meta.coverUrl;
          img.alt = (song.meta && song.meta.title) || 'Cover';
          card.appendChild(img);
        }
        card.onclick = () => {
          if (offset === 0) {
            chrome.runtime.sendMessage({ type: 'EXT_PLAY_SONG', videoId: song.videoId });
            close();
          } else {
            focusIdx = idx;
            render();
          }
        };
        fan.appendChild(card);
      });
      const current = songs[focusIdx];
      titleEl.textContent = (current.meta && current.meta.title) || 'Untitled';
      artistEl.textContent = (current.meta && current.meta.artist) || '';
    };

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      wheelAccum += delta;
      if (Math.abs(wheelAccum) >= 44) {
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
        focusIdx = Math.min(songs.length - 1, focusIdx + 1);
        render();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        focusIdx = Math.max(0, focusIdx - 1);
        render();
      } else if (e.key === 'Enter' && songs[focusIdx]) {
        e.preventDefault();
        chrome.runtime.sendMessage({ type: 'EXT_PLAY_SONG', videoId: songs[focusIdx].videoId });
        close();
      }
    };

    backdrop.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey, true);
    render();
  });
})();
