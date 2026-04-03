/**
 * Webview Content Generator - responsible for generating Webview's HTML content
 */

import * as vscode from 'vscode';
import { UI_TEXT } from '../constants/config';

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}

export function generateWebviewContent(webview: vscode.Webview, extensionUri: vscode.Uri): string {
  const nonce = getNonce();

  const csp = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
    "media-src https: blob:",
    "img-src https: data:"
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <title>${UI_TEXT.watch}</title>
  <style>${getStyles()}</style>
</head>
<body>
  ${getSearchSection()}
  <div class="video-container" id="player">
    <div style="color:var(--vscode-descriptionForeground); text-align:center; padding-top:15%">${UI_TEXT.videoPlaceholder}</div>
  </div>
  <div class="playlist-panel" id="playlistPanel" style="display:none">
    <div class="playlist-header" id="playlistTitle">Playlist</div>
    <div class="playlist-list" id="playlistList"></div>
  </div>

  <script nonce="${nonce}">${getScript()}</script>
</body>
</html>`;
}

function getStyles(): string {
  return `
:root {
  --bg-main: var(--vscode-sideBar-background);
  --bg-editor: var(--vscode-editor-background);
  --fg-main: var(--vscode-foreground);
  --fg-desc: var(--vscode-descriptionForeground);
  --accent: var(--vscode-button-background);
  --accent-hover: var(--vscode-button-hoverBackground);
  --border: var(--vscode-divider);
  --radius: 4px;
  --font-size-ui: 12px;
  --font-size-sub: 14px;
}

body {
  font-family: var(--vscode-font-family);
  color: var(--fg-main);
  display: flex;
  flex-direction: column;
  height: 100vh;
  margin: 0;
  background-color: var(--bg-main);
  overflow: hidden;
}

.search-container {
  padding: 12px 0px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-bottom: 1px solid var(--border);
}

.input-group {
  display: flex;
  gap: 8px;
}

input {
  flex: 1;
  background: var(--vscode-input-background);
  color: var(--vscode-input-foreground);
  border: 1px solid var(--vscode-input-border);
  padding: 6px 12px;
  border-radius: 2px;
  font-size: var(--font-size-ui);
  outline: none;
}

input:focus { border-color: var(--vscode-focusBorder); }

button {
  background: var(--accent);
  color: var(--vscode-button-foreground);
  border: none;
  padding: 6px 16px;
  border-radius: 2px;
  cursor: pointer;
  font-size: var(--font-size-ui);
  font-weight: 500;
}

button:hover { background: var(--accent-hover); }

.video-container {
  width: 100%;
  aspect-ratio: 16/9;
  background: #000;
  flex-shrink: 0;
  position: relative;
}

#video-player { width: 100%; height: 100%; }



.playlist-panel {
  border-bottom: 1px solid var(--border);
  background: var(--bg-editor);
  display: flex;
  flex-direction: column;
  max-height: 35%;
}

.playlist-header {
  padding: 6px 12px;
  font-size: 11px;
  font-weight: 600;
  background: var(--vscode-sideBarSectionHeader-background);
  color: var(--vscode-sideBarSectionHeader-foreground);
  border-bottom: 1px solid var(--border);
}

.playlist-list {
  overflow-y: auto;
  padding: 4px 0;
}

.playlist-item {
  padding: 6px 12px;
  font-size: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--fg-main);
}

.playlist-item:hover {
  background: var(--vscode-list-hoverBackground);
}

.playlist-item.active {
  background: var(--vscode-list-activeSelectionBackground);
  color: var(--vscode-list-activeSelectionForeground);
}

.item-index {
  opacity: 0.6;
  font-size: 10px;
  flex-shrink: 0;
  width: 15px;
  text-align: right;
}

.item-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}



.loading-spinner {
  width: 20px;
  height: 20px;
  margin: 10px auto;
  border: 2px solid var(--fg-desc);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }
`;
}

function getSearchSection(): string {
  return `
<div class="search-container">
  <div class="input-group">
    <input type="text" id="videoInput" placeholder="${UI_TEXT.inputPlaceholder}">
    <button id="watchBtn">${UI_TEXT.watch}</button>
  </div>
</div>`;
}

function getScript(): string {
  return `
const vscode = acquireVsCodeApi();
const els = {
  input: document.getElementById('videoInput'),
  btn: document.getElementById('watchBtn'),
  player: document.getElementById('player'),
  playlistPanel: document.getElementById('playlistPanel'),
  playlistTitle: document.getElementById('playlistTitle'),
  playlistList: document.getElementById('playlistList')
};

let state = {
  videoId: null,
  streamUrl: null,
  playlist: null,
  currentTime: 0
};

const saved = vscode.getState();
if (saved) {
  state = { ...state, ...saved };
  els.input.value = state.inputValue || '';

  
  if (state.playlist) {
    renderPlaylist(state.playlist, state.videoId);
  }
  
  if (state.streamUrl) {
    loadVideo(state.streamUrl, state.videoId, state.currentTime);
  }
}



function save() {
  const v = document.getElementById('video-player');
  state.currentTime = v ? v.currentTime : 0;
  state.inputValue = els.input.value;
  vscode.setState(state);
}

function loadVideo(url, id, start) {
  state.streamUrl = url;
  state.videoId = id;
  els.player.innerHTML = '<video id="video-player" controls preload="auto"><source src="' + url + '" type="video/mp4"></video>';
  const v = document.getElementById('video-player');
  
  if (start) v.currentTime = start;
  
  v.ontimeupdate = () => {
    const t = v.currentTime;
    if (Math.floor(t) % 5 === 0) save();
  };

  v.onpause = save;
  v.onended = () => {
    if (state.playlist && state.playlist.entries) {
      const currentIndex = state.playlist.entries.findIndex(e => e.id === state.videoId);
      if (currentIndex !== -1 && currentIndex + 1 < state.playlist.entries.length) {
        const nextVideo = state.playlist.entries[currentIndex + 1];
        const searchUrl = 'https://www.youtube.com/watch?v=' + nextVideo.id + '&list=' + state.playlist.id;
        els.input.value = searchUrl;
        vscode.postMessage({ type: 'search', value: searchUrl });
      }
    }
  };
  if (!start) v.play().catch(() => {});
}

function renderPlaylist(playlist, currentVideoId) {
  state.playlist = playlist;
  if (playlist && playlist.entries && playlist.entries.length > 0) {
    els.playlistPanel.style.display = 'flex';
    els.playlistTitle.innerText = playlist.title;
    
    const listHtml = playlist.entries.map((item, index) => {
      const isActive = item.id === currentVideoId ? 'active' : '';
      return \`<div class="playlist-item \${isActive}" data-id="\${item.id}">
        <span class="item-index">\${index + 1}</span>
        <span class="item-title" title="\${item.title}">\${item.title}</span>
      </div>\`;
    }).join('');
    
    els.playlistList.innerHTML = listHtml;
    
    // Auto scroll to active item
    setTimeout(() => {
      const activeEl = els.playlistList.querySelector('.playlist-item.active');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 100);
  } else {
    els.playlistPanel.style.display = 'none';
    els.playlistList.innerHTML = '';
  }
}



els.playlistList.onclick = (e) => {
  const item = e.target.closest('.playlist-item');
  if (item && state.playlist) {
    const vidId = item.dataset.id;
    // to search: play video from playlist
    const searchUrl = 'https://www.youtube.com/watch?v=' + vidId + '&list=' + state.playlist.id;
    els.input.value = searchUrl;
    vscode.postMessage({ type: 'search', value: searchUrl });
  }
};

els.btn.onclick = () => vscode.postMessage({ type: 'search', value: els.input.value });

window.addEventListener('message', e => {
  const m = e.data;
  if (m.type === 'playStream') {
    const v = document.getElementById('video-player');
    
    if (m.playlist !== undefined) {
      renderPlaylist(m.playlist, m.id);
    } else if (state.playlist) {
      // Re-render to update active highlight if we navigated within same playlist
      renderPlaylist(state.playlist, m.id);
    }
    
    loadVideo(m.url, m.id, (v && v.currentTime > 0) ? v.currentTime : 0);
  } else if (m.type === 'loading') {
    els.player.innerHTML = '<div class="loading-spinner"></div>';
  } else if (m.type === 'error') {
    els.player.innerHTML = '<div style="color:red;padding:20px">' + m.message + '</div>';
  }
});


`;
}
