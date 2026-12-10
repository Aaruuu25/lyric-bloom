const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lyricBloomDesktop', {
  fetchSongsAndState: () => ipcRenderer.invoke('lb:fetch-songs-and-state'),
  getState: () => ipcRenderer.invoke('lb:get-state'),
  playSong: (videoId) => ipcRenderer.send('lb:play-song', videoId),
  togglePlay: () => ipcRenderer.send('lb:toggle-play'),
  seek: (time) => ipcRenderer.send('lb:seek', time),
  hideSwitcher: () => ipcRenderer.send('lb:hide-switcher'),
});
