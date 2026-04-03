# DevTube - YouTube Video Player for VS Code Forks like Antigravity & Cursor

DevTube is a webview player extension **tailor-made for VS Code Fork IDEs like Antigravity and Cursor**.

> **Why develop this extension?**
> When Vibe Coding, we often have to wait for AI output. This time is easily wasted, so why not use it to watch YouTube? But I didn't want to switch to another independent window or process (like a browser), so I developed this extension!

## Features

- **Native-like Playback Experience** - Fluently play YouTube videos directly in the activity bar or editor sidebar of IDEs like Antigravity and Cursor.

## Installation Requirements

Before using this extension, please ensure the following tools are installed on your system:

1. [yt-dlp](https://github.com/yt-dlp/yt-dlp) - Core component used to parse video streams.
  - macOS: `brew install yt-dlp`
  - Linux: `sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp && sudo chmod a+rx /usr/local/bin/yt-dlp`
  - Windows: `scoop install yt-dlp`

1. **Start the Extension**: Click the **DevTube** icon on the activity bar of IDEs like Antigravity or Cursor.
2. **Load Video**: Enter any YouTube video link or ID in the search box and press Enter to start playback.

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for details.

**DevTube** - The perfect tool for taking time to watch YouTube during Vibe Coding in IDEs like Antigravity and Cursor.