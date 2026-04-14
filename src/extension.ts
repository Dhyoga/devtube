import * as vscode from 'vscode';
import { WebviewProvider } from './providers/webview-provider';
import { VideoService } from './services/video-service';
import { UI_TEXT } from './constants/config';
import { HistoryProvider, HistoryItem } from './providers/history-provider';
import { startProxyServer, stopProxyServer, proxyPort } from './services/proxy-server';

let activePanel: vscode.WebviewPanel | undefined;
let activePanelVideoId: string | undefined;
const panelMap = new Map<string, vscode.WebviewPanel>();

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  console.log(UI_TEXT.activating);

  // 1. Initialize YT-DLP services for Sidebar Player
  const videoService = new VideoService();
  const provider = new WebviewProvider(context.extensionUri, videoService, context);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(WebviewProvider.viewType, provider)
  );

  // 2. Initialize Proxy Server for Tab Player
  try {
    await startProxyServer();
  } catch (err) {
    console.error('Failed to start proxy server:', err);
    vscode.window.showErrorMessage('DevTube: Failed to start video proxy server');
  }

  // 3. Initialize History Provider
  const historyProvider = new HistoryProvider(context);
  context.subscriptions.push(vscode.window.registerTreeDataProvider('devTube.historyView', historyProvider));

  // 4. Register Commands
  context.subscriptions.push(vscode.commands.registerCommand('devTube.saveToHistory', async (id: string, title: string) => {
    await historyProvider.addVideo(id, title);
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.savePlaylistToHistory', async (id: string, title: string, videos: { id: string, title: string }[]) => {
    await historyProvider.addPlaylist(id, title, videos);
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.addVideo', async () => {
    const url = await vscode.window.showInputBox({
      placeHolder: 'Paste YouTube URL (Video or Playlist)',
      prompt: 'Enter a YouTube URL to add to your history/playlist'
    });
    if (!url) return;

    const playlistId = extractPlaylistId(url);
    if (playlistId) {
      vscode.window.withProgress({
        location: vscode.ProgressLocation.Notification,
        title: "Importing Playlist...",
        cancellable: false
      }, async () => {
        try {
          const { title, videos } = await fetchPlaylistVideos(playlistId);
          if (videos.length === 0) {
            vscode.window.showErrorMessage('No videos found in playlist.');
            return;
          }
          await historyProvider.addPlaylist(playlistId, title, videos);
          vscode.window.showInformationMessage(`Successfully imported playlist: "${title}" (${videos.length} videos)`);
        } catch (e) {
          console.error(e);
          vscode.window.showErrorMessage('Failed to import playlist.');
        }
      });
      return;
    }

    const videoId = extractVideoId(url);
    if (!videoId) {
      vscode.window.showErrorMessage('Invalid YouTube URL');
      return;
    }

    let title = `Video ${videoId}`;
    try {
      const response = await fetch(`https://noembed.com/embed?url=${url}`);
      const data: any = await response.json();
      if (data.title) {
        title = data.title;
      }
    } catch (error) {
      console.error('Failed to fetch video title:', error);
    }

    await historyProvider.addVideo(videoId, title);
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.playVideoInTab', async (itemOrId?: any, titleArg?: string) => {
    const videoId = typeof itemOrId === 'string' ? itemOrId : itemOrId?.id;
    const title = typeof itemOrId === 'string' ? titleArg || `Video ${videoId}` : itemOrId?.title;
    if (!videoId) return;

    const existingPanel = panelMap.get(videoId);
    if (existingPanel) {
      existingPanel.reveal(undefined, true);
      existingPanel.webview.postMessage({ command: 'playPause' });
      return;
    }

    const savedPosition = historyProvider.getPlaybackPosition(videoId);
    const displayTitle = title.length > 30 ? title.substring(0, 30) + '...' : title;

    const column = vscode.ViewColumn.Two;
    const panel = vscode.window.createWebviewPanel(
      'codecastPlayer',
      displayTitle,
      { viewColumn: column, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: true }
    );

    panelMap.set(videoId, panel);
    activePanel = panel;
    activePanelVideoId = videoId;
    vscode.commands.executeCommand('setContext', 'devTubePlayerFocused', true);

    setTimeout(async () => {
      if (panel.viewColumn === vscode.ViewColumn.One) {
        await vscode.commands.executeCommand('workbench.action.moveEditorToNextGroup');
      }
      await vscode.commands.executeCommand('workbench.action.lockEditorGroup');
      await vscode.commands.executeCommand('workbench.action.focusFirstEditorGroup');
    }, 300);

    panel.webview.html = getWebviewContent(videoId, savedPosition);

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === 'open-browser' && message.url) {
        vscode.env.openExternal(vscode.Uri.parse(message.url));
        return;
      }

      switch (message.command) {
        case 'savePosition':
          await historyProvider.updatePlaybackPosition(videoId, message.position);
          break;
        case 'playbackState':
          historyProvider.setPlayingState(videoId, message.isPlaying);
          break;
        case 'videoEnded':
          await historyProvider.updatePlaybackPosition(videoId, 0);
          break;
      }
    }, undefined, context.subscriptions);

    panel.onDidChangeViewState((e) => {
      if (e.webviewPanel.active) {
        activePanel = panel;
        activePanelVideoId = videoId;
        vscode.commands.executeCommand('setContext', 'devTubePlayerFocused', true);
      }
    }, null, context.subscriptions);

    panel.onDidDispose(async () => {
      panelMap.delete(videoId);
      historyProvider.setPlayingState(videoId, false);
      if (activePanel === panel) {
        activePanel = undefined;
        activePanelVideoId = undefined;
        vscode.commands.executeCommand('setContext', 'devTubePlayerFocused', false);
      }
    }, null, context.subscriptions);
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.playVideoInSidebar', async (itemOrId?: any) => {
    const videoId = typeof itemOrId === 'string' ? itemOrId : itemOrId?.id;
    if (!videoId) return;

    await vscode.commands.executeCommand('devTube.youtubeView.focus');
    provider.handleSearch(videoId);
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.playPlaylistInSidebar', async (item?: HistoryItem) => {
    const playlistId = typeof item === 'string' ? item : item?.id;
    if (!playlistId) return;

    await vscode.commands.executeCommand('devTube.youtubeView.focus');
    provider.handleSearch('https://www.youtube.com/playlist?list=' + playlistId);
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.deleteVideo', async (item: HistoryItem) => {
    if (item) {
      await historyProvider.deleteVideo(item.id);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.searchHistory', async () => {
    const videos = historyProvider.getAllVideos();
    if (videos.length === 0) {
      vscode.window.showInformationMessage('No videos in history.');
      return;
    }
    const items = videos.map(v => ({
      label: v.title,
      detail: new Date(v.timestamp).toLocaleString(),
      video: v
    }));
    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Search history videos...',
      matchOnDescription: true,
      matchOnDetail: true
    });
    if (selected) {
      vscode.commands.executeCommand('devTube.playVideoInTab', selected.video.id, selected.video.title);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('devTube.clearHistory', async () => {
    const result = await vscode.window.showWarningMessage(
      'Are you sure you want to clear your history?',
      'Yes',
      'No'
    );
    if (result === 'Yes') {
      await historyProvider.clearHistory();
      vscode.window.showInformationMessage('History cleared.');
    }
  }));

  console.log(UI_TEXT.activated);
}

export function deactivate(): void {
  stopProxyServer();
  console.log('[@yt] DevTube has been deactivated');
}


// --- Utility Helpers ---

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function extractVideoId(url: string): string | null {
  if (!url) return null;
  const regExp = /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/;
  const match = url.match(regExp);
  return (match && match[7].length === 11) ? match[7] : null;
}

function extractPlaylistId(url: string): string | null {
  if (!url) return null;
  const regExp = /[?&]list=([^#\&\?]+)/;
  const match = url.match(regExp);
  return (match && match[1].length > 0) ? match[1] : null;
}

async function fetchPlaylistVideos(playlistId: string): Promise<{ title: string, videos: { id: string, title: string }[] }> {
  try {
    const response = await fetch(`https://www.youtube.com/playlist?list=${playlistId}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
      }
    });
    const html = await response.text();

    const jsonMatch = html.match(/var ytInitialData = ({.*?});/s);
    if (!jsonMatch) return { title: 'Unknown Playlist', videos: [] };

    const data = JSON.parse(jsonMatch[1]);

    let playlistTitle = 'Imported Playlist';
    try {
      playlistTitle = data.header?.playlistHeaderRenderer?.title?.simpleText
        || data.header?.playlistHeaderRenderer?.title?.runs?.[0]?.text
        || data.sidebar?.playlistSidebarRenderer?.items?.[0]?.playlistSidebarPrimaryInfoRenderer?.title?.runs?.[0]?.text
        || 'Imported Playlist';
    } catch (e) {
      // ignore
    }

    const tabs = data.contents?.twoColumnBrowseResultsRenderer?.tabs;
    const tab = tabs?.find((t: any) => t.tabRenderer?.selected);
    const contents = tab?.tabRenderer?.content?.sectionListRenderer?.contents;
    const itemSection = contents?.find((c: any) => c.itemSectionRenderer)?.itemSectionRenderer;
    const playlistContents = itemSection?.contents?.[0]?.playlistVideoListRenderer?.contents;

    if (!playlistContents) return { title: playlistTitle, videos: [] };

    const videos: { id: string, title: string }[] = [];
    for (const item of playlistContents) {
      if (item.playlistVideoRenderer) {
        const videoData = item.playlistVideoRenderer;
        const id = videoData.videoId;
        const title = videoData.title?.runs?.[0]?.text || 'Unknown Video';
        if (id) {
          videos.push({ id, title });
        }
      }
    }

    return { title: playlistTitle, videos };
  } catch (e) {
    console.error('Error parsing playlist:', e);
    return { title: 'Error', videos: [] };
  }
}

function getWebviewContent(videoId: string, startPosition: number = 0): string {
  const proxyUrl = `http://127.0.0.1:${proxyPort}/embed?v=${videoId}&start=${startPosition}`;

  return `<!DOCTYPE html>
    <html lang="en" style="height: 100%; margin: 0; padding: 0; background: #000;">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <meta http-equiv="Content-Security-Policy" content="default-src * 'unsafe-inline' 'unsafe-eval' data: blob:; frame-src http://127.0.0.1:* https://www.youtube.com https://youtube.com;">
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { 
                height: 100%; 
                display: flex; 
                flex-direction: column; 
                background: var(--vscode-editor-background); 
                overflow: hidden;
            }
            #player-frame { 
                flex: 1; 
                width: 100%; 
                border: none; 
            }
            .info-bar {
                padding: 6px 12px;
                background: var(--vscode-editor-background);
                color: var(--vscode-foreground);
                font-size: 12px;
                display: flex;
                justify-content: space-between;
                align-items: center;
                border-top: 1px solid var(--vscode-editorWidget-border);
            }
            .shortcuts {
                opacity: 0.7;
            }
            kbd {
                background: var(--vscode-button-secondaryBackground);
                padding: 2px 6px;
                border-radius: 3px;
                margin: 0 2px;
            }
        </style>
    </head>
    <body>
        <iframe id="player-frame" 
            src="${proxyUrl}"
            frameborder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowfullscreen>
        </iframe>

        <div class="info-bar">
            <span>DevTube Tab Player</span>
            <span class="shortcuts">
                <kbd>Space</kbd> Play/Pause
                <kbd>←</kbd><kbd>→</kbd> Seek
                <kbd>↑</kbd><kbd>↓</kbd> Volume
            </span>
        </div>
        
        <script>
            const vscode = acquireVsCodeApi();
            const playerFrame = document.getElementById('player-frame');
            
            window.addEventListener('message', function(event) {
                if (event.data && event.data.command) {
                    const cmd = event.data.command;
                    switch(cmd) {
                        case 'playPause':
                            playerFrame.contentWindow.postMessage({ command: 'play' }, '*');
                            break;
                        case 'seekForward':
                            playerFrame.contentWindow.postMessage({ command: 'seekTo', time: 10 }, '*');
                            break;
                        case 'seekBackward':
                            playerFrame.contentWindow.postMessage({ command: 'seekTo', time: -10 }, '*');
                            break;
                    }
                }
                
                if (event.data && event.data.type === 'yt-state') {
                    const state = event.data.state;
                    if (state === 1) {
                        vscode.postMessage({ command: 'playbackState', isPlaying: true });
                    } else if (state === 2 || state === 0) {
                        vscode.postMessage({ command: 'playbackState', isPlaying: false });
                    }
                    if (state === 0) {
                        vscode.postMessage({ command: 'videoEnded' });
                    }
                }
                
                if (event.data && event.data.type === 'yt-time') {
                    vscode.postMessage({ command: 'savePosition', position: event.data.time });
                }
            });
        </script>
    </body>
    </html>`;
}