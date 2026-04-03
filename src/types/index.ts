/**
 * YouTube Watcher Type Definitions
 */

import * as vscode from 'vscode';

/** Webview Message Types */
export interface WebviewMessage {
  type: 'search' | 'openExternal';
  value?: string;
  id?: string;
}

/** Video Stream Information */
export interface VideoStreamInfo {
  videoId?: string;
  streamUrl: string;
  title: string;
  playlist?: PlaylistInfo;
}

/** Playlist Information */
export interface PlaylistInfo {
  id: string;
  title: string;
  entries: PlaylistEntry[];
}

/** Playlist Entry */
export interface PlaylistEntry {
  id: string;
  title: string;
  duration?: number;
}


/** Video Context (for persistence) */
export interface VideoContext {
  title: string;
  subs: string;
}

/** Video Service Interface */
export interface IVideoService {
  getStreamInfo(videoId: string | null, playlistId?: string | null): Promise<VideoStreamInfo | null>;
  extractVideoId(input: string): string | null;
  extractIds(input: string): { videoId: string | null, playlistId: string | null };
}
