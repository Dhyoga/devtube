/**
 * Webview View Provider - responsible for creating and managing the Webview view
 */

import * as vscode from 'vscode';
import { WebviewMessage, IVideoService } from '../types';
import { ERROR_MESSAGES } from '../constants/config';
import { generateWebviewContent } from '../views/webview-content';

export class WebviewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'devTube.youtubeView';

  private _view?: vscode.WebviewView;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly videoService: IVideoService,
    private readonly context: vscode.ExtensionContext
  ) { }

  /**
   * Resolve Webview view
   */
  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;
    webviewView.title = 'Video Player';

    // Configure Webview options
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri]
    };

    // Set HTML content
    webviewView.webview.html = generateWebviewContent(webviewView.webview, this.extensionUri);

    // Listen for Webview messages
    webviewView.webview.onDidReceiveMessage(
      (message: WebviewMessage) => this.handleMessage(message)
    );
  }

  /**
   * Handle messages from Webview
   */
  private async handleMessage(message: WebviewMessage): Promise<void> {
    console.log('[@yt] Received Webview message:', message.type);

    switch (message.type) {
      case 'search':
        await this.handleSearch(typeof message.value === 'string' ? message.value : '');
        break;


      case 'openExternal':
        this.openInBrowser(message.id || '');
        break;
    }
  }

  /**
   * Handle video search requests
   */
  public async handleSearch(input: string): Promise<void> {
    const { videoId, playlistId } = this.videoService.extractIds(input);

    if (!videoId && !playlistId) {
      vscode.window.showErrorMessage(ERROR_MESSAGES.invalidVideoId);
      return;
    }

    console.log('[@yt] Start fetching video or playlist:', videoId, playlistId);
    this._view?.webview.postMessage({ type: 'loading' });

    try {
      const result = await this.videoService.getStreamInfo(videoId, playlistId);

      if (result) {
        console.log('[@yt] Video fetched successfully:', result.title);

        // Send play message
        this._view?.webview.postMessage({
          type: 'playStream',
          url: result.streamUrl,
          id: result.videoId || videoId,
          playlist: result.playlist
        });

        // Add to history
        if (result.playlist && result.playlist.entries && result.playlist.entries.length > 0) {
          vscode.commands.executeCommand(
            'devTube.savePlaylistToHistory',
            result.playlist.id,
            result.playlist.title,
            result.playlist.entries
          );
        } else {
          vscode.commands.executeCommand('devTube.saveToHistory', result.videoId || videoId, result.title || `Video ${videoId}`);
        }
      } else {
        console.log('[@yt] Failed to fetch video');
        this._view?.webview.postMessage({
          type: 'error',
          message: ERROR_MESSAGES.streamFailed
        });
      }
    } catch (error) {
      console.error('[@yt] Video fetch error:', error);
      this._view?.webview.postMessage({
        type: 'error',
        message: String(error)
      });
    }
  }

  /**
   * Open video in browser
   */
  private openInBrowser(videoId: string): void {
    if (videoId) {
      vscode.env.openExternal(
        vscode.Uri.parse(`https://www.youtube.com/watch?v=${videoId}`)
      );
    }
  }
}
