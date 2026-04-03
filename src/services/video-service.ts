/**
 * Video Service - responsible for fetching YouTube video streams and subtitles
 */

import { exec } from 'child_process';
import { VideoStreamInfo, IVideoService, PlaylistInfo } from '../types';

export class VideoService implements IVideoService {
  private cache = new Map<string, VideoStreamInfo>();
  private preloadingQueue = new Set<string>();
  /** yt-dlp command timeout (milliseconds) */
  private readonly timeout = 30000;

  /** Video format selection (prefer HD, fallback to SD) */
  private readonly formatSelector = '22/18';

  /**
   * Get video stream information, potentially including playlist info
   */
  async getStreamInfo(videoId: string | null, playlistId?: string | null): Promise<VideoStreamInfo | null> {
    if (!videoId && !playlistId) return null;

    // ✅ CACHE HIT
    if (videoId && this.cache.has(videoId)) {
      return this.cache.get(videoId)!;
    }

    const [videoInfo, playlistInfo] = await Promise.all([
      videoId ? this.fetchVideoInfo(videoId) : Promise.resolve(null),
      playlistId ? this.fetchPlaylistInfo(playlistId) : Promise.resolve(null)
    ]);

    if (!videoInfo && !playlistInfo) return null;

    let resultStreamUrl = videoInfo?.streamUrl;
    let resultTitle = videoInfo?.title || playlistInfo?.title || '';
    let actualVideoId = videoId;

    if (!videoInfo && playlistInfo && playlistInfo.entries.length > 0) {
      const firstVideo = playlistInfo.entries[0];
      actualVideoId = firstVideo.id;

      // ✅ cek cache lagi
      if (this.cache.has(actualVideoId)) {
        return this.cache.get(actualVideoId)!;
      }

      const firstVideoInfo = await this.fetchVideoInfo(actualVideoId);
      if (firstVideoInfo) {
        resultStreamUrl = firstVideoInfo.streamUrl;
        resultTitle = firstVideoInfo.title;
      }
    }

    if (!resultStreamUrl || !actualVideoId) return null;

    const result: VideoStreamInfo = {
      videoId: actualVideoId,
      streamUrl: resultStreamUrl,
      title: resultTitle,
      playlist: playlistInfo || undefined
    };

    // ✅ SAVE CACHE
    this.cache.set(actualVideoId, result);

    // Cache TTL (10 mins)
    setTimeout(() => this.cache.delete(actualVideoId!), 10 * 60 * 1000);

    // Parallel preload next 3 items
    const pl = playlistInfo || result.playlist;
    if (pl) {
      this.preloadNextItems(pl, actualVideoId);
    }

    return result;
  }

  private fetchVideoInfo(videoId: string): Promise<{ streamUrl: string, title: string } | null> {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    return new Promise((resolve) => {
      exec(
        `yt-dlp -f "${this.formatSelector}" -j "${url}"`,
        { timeout: this.timeout },
        async (error, stdout) => {
          if (error) {
            console.error('[@yt] yt-dlp error:', error.message);
            resolve(null);
            return;
          }

          try {
            const info = JSON.parse(stdout);
            const streamUrl = info.url;
            const title = info.title || '';

            if (!streamUrl) {
              resolve(null);
              return;
            }

            resolve({ streamUrl, title });
          } catch (e) {
            console.error('[@yt] JSON parse error:', e);
            resolve(null);
          }
        }
      );
    });
  }

  private preloadNextItems(playlist: PlaylistInfo, currentVideoId: string) {
    if (!playlist || !playlist.entries) return;
    const currentIndex = playlist.entries.findIndex(e => e.id === currentVideoId);
    if (currentIndex !== -1) {
      const itemsToPreload = playlist.entries.slice(currentIndex + 1, currentIndex + 4);
      for (const item of itemsToPreload) {
        if (!this.cache.has(item.id) && !this.preloadingQueue.has(item.id)) {
          this.preloadingQueue.add(item.id);
          this.getStreamInfo(item.id).finally(() => {
            this.preloadingQueue.delete(item.id);
          });
        }
      }
    }
  }

  private fetchPlaylistInfo(playlistId: string): Promise<PlaylistInfo | null> {
    const url = `https://www.youtube.com/playlist?list=${playlistId}`;
    return new Promise((resolve) => {
      exec(
        `yt-dlp -J --flat-playlist "${url}"`,
        { maxBuffer: 1024 * 1024 * 10, timeout: this.timeout }, // larger buffer for large playlists
        (error, stdout) => {
          if (error) {
            console.error('[@yt] yt-dlp playlist error:', error.message);
            resolve(null);
            return;
          }

          try {
            const info = JSON.parse(stdout);
            const entries = [];
            if (info.entries) {
              for (const e of info.entries) {
                if (e.id && e.title) entries.push({ id: e.id, title: e.title, duration: e.duration });
              }
            }
            resolve({
              id: info.id || playlistId,
              title: info.title || 'Playlist',
              entries
            });
          } catch (e) {
            console.error('[@yt] playlist JSON parse error:', e);
            resolve(null);
          }
        }
      );
    });
  }

  /**
   * Extract YouTube video ID and playlist ID from input
   */
  extractIds(input: string): { videoId: string | null, playlistId: string | null } {
    const videoRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
    const videoMatch = input.match(videoRegex);
    let videoId = videoMatch ? videoMatch[1] : null;

    if (!videoId && input.trim().length === 11 && /^[a-zA-Z0-9_-]+$/.test(input.trim())) {
      videoId = input.trim();
    }

    const playlistRegex = /[?&]list=([a-zA-Z0-9_-]+)/;
    const playlistMatch = input.match(playlistRegex);
    let playlistId = playlistMatch ? playlistMatch[1] : null;

    if (!playlistId && input.trim().length > 12 && (/^PL[a-zA-Z0-9_-]+$/.test(input.trim()) || /^RD[a-zA-Z0-9_-]+$/.test(input.trim()))) {
      playlistId = input.trim();
    }

    return { videoId, playlistId };
  }

  /**
   * Keep signature for simpler uses if any, internally reroutes
   */
  extractVideoId(input: string): string | null {
    return this.extractIds(input).videoId;
  }
}