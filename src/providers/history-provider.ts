import * as vscode from 'vscode';

export interface HistoryItem {
    id: string;
    title: string;
    timestamp: number;
    lastPosition?: number;
    type?: 'video' | 'playlist';
    children?: HistoryItem[];
}

export class HistoryProvider implements vscode.TreeDataProvider<HistoryItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<HistoryItem | undefined | void> = new vscode.EventEmitter<HistoryItem | undefined | void>();
    readonly onDidChangeTreeData: vscode.Event<HistoryItem | undefined | void> = this._onDidChangeTreeData.event;
    private searchQuery: string = '';
    private playingVideos: Set<string> = new Set();

    constructor(private context: vscode.ExtensionContext) { }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    setPlayingState(videoId: string, isPlaying: boolean) {
        if (isPlaying) {
            this.playingVideos.add(videoId);
        } else {
            this.playingVideos.delete(videoId);
        }
        this.refresh();
    }

    setSearchQuery(query: string) {
        this.searchQuery = query.toLowerCase();
        this.refresh();
    }

    clearSearch() {
        this.searchQuery = '';
        this.refresh();
    }

    getTreeItem(element: HistoryItem): vscode.TreeItem {
        const labelDisplay = element.title;

        const collapsibleState = element.type === 'playlist'
            ? vscode.TreeItemCollapsibleState.Collapsed
            : vscode.TreeItemCollapsibleState.None;

        const treeItem = new vscode.TreeItem(labelDisplay, collapsibleState);

        if (element.type === 'playlist') {
            treeItem.description = `${element.children?.length || 0} videos`;
            treeItem.tooltip = `${element.title}\n${element.children?.length} videos`;
            treeItem.iconPath = new vscode.ThemeIcon('list-flat');
            treeItem.contextValue = 'playlistItem';
        } else {
            const positionInfo = element.lastPosition ? ` • ${this.formatTime(element.lastPosition)}` : '';
            treeItem.description = `${new Date(element.timestamp).toLocaleDateString()}${positionInfo}`;
            treeItem.tooltip = `${element.title}\nLast watched: ${new Date(element.timestamp).toLocaleString()}${element.lastPosition ? `\nResume at: ${this.formatTime(element.lastPosition)}` : ''}`;

            treeItem.command = {
                command: 'devTube.playVideoInTab',
                title: 'Play Video in Tab',
                arguments: [element.id, element.title]
            };

            treeItem.iconPath = this.playingVideos.has(element.id)
                ? new vscode.ThemeIcon('debug-pause', new vscode.ThemeColor('charts.green'))
                : new vscode.ThemeIcon('play-circle');

            treeItem.contextValue = 'videoItem';
        }

        return treeItem;
    }

    private formatTime(seconds: number): string {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }

    getChildren(element?: HistoryItem): Thenable<HistoryItem[]> {
        if (element) {
            return Promise.resolve(element.children || []);
        } else {
            let history = this._getHistory();

            if (this.searchQuery) {
                history = history.filter(item => {
                    if (item.title.toLowerCase().includes(this.searchQuery)) return true;
                    if (item.children) {
                        return item.children.some(child => child.title.toLowerCase().includes(this.searchQuery));
                    }
                    return false;
                });
            }

            history.sort((a, b) => {
                return b.timestamp - a.timestamp;
            });

            return Promise.resolve(history);
        }
    }

    private _getHistory(): HistoryItem[] {
        return this.context.globalState.get<HistoryItem[]>('devTubeHistory') || [];
    }

    async addVideo(id: string, title: string): Promise<void> {
        const history = this._getHistory();

        // Cek apakah video sudah ada (baik sebagai root item atau di dalam playlist)
        for (const rootItem of history) {
            if (rootItem.id === id) return; // Sudah ada sebagai root video atau root playlist
            if (rootItem.children) {
                if (rootItem.children.some(c => c.id === id)) {
                    return; // Sudah ada di dalam playlist
                }
            }
        }

        const newItem: HistoryItem = {
            id,
            title,
            timestamp: Date.now(),
            type: 'video'
        };

        const newHistory = [newItem, ...history];

        if (newHistory.length > 50) {
            newHistory.pop();
        }

        await this.context.globalState.update('devTubeHistory', newHistory);
        this.refresh();
    }

    async addPlaylist(id: string, title: string, videos: { id: string, title: string }[]): Promise<void> {
        const history = this._getHistory();

        // Cek apakah playlist sudah ada
        const existingItem = history.find(item => item.id === id);
        if (existingItem) {
            return; // Jangan dimasukkan lagi jika sudah ada
        }

        const children: HistoryItem[] = videos.map(v => ({
            id: v.id,
            title: v.title,
            timestamp: Date.now(),
            type: 'video'
        }));

        const newItem: HistoryItem = {
            id,
            title,
            timestamp: Date.now(),
            type: 'playlist',
            children
        };

        const newHistory = [newItem, ...history];

        if (newHistory.length > 50) newHistory.pop();

        await this.context.globalState.update('devTubeHistory', newHistory);
        this.refresh();
    }



    async updatePlaybackPosition(id: string, position: number): Promise<void> {
        const history = this._getHistory();
        let found = false;
        const item = history.find(h => h.id === id);
        if (item) {
            item.lastPosition = position;
            item.timestamp = Date.now();
            found = true;
        } else {
            for (const rootItem of history) {
                if (rootItem.children) {
                    const child = rootItem.children.find(c => c.id === id);
                    if (child) {
                        child.lastPosition = position;
                        rootItem.timestamp = Date.now();
                        found = true;
                        break;
                    }
                }
            }
        }

        if (found) {
            await this.context.globalState.update('devTubeHistory', history);
        }
    }

    getPlaybackPosition(id: string): number {
        const history = this._getHistory();
        const item = history.find(h => h.id === id);
        if (item) return item.lastPosition || 0;

        for (const rootItem of history) {
            if (rootItem.children) {
                const child = rootItem.children.find(c => c.id === id);
                if (child) return child.lastPosition || 0;
            }
        }
        return 0;
    }

    getVideoItem(id: string): HistoryItem | undefined {
        const history = this._getHistory();
        const item = history.find(h => h.id === id);
        if (item) return item;

        for (const rootItem of history) {
            if (rootItem.children) {
                const child = rootItem.children.find(c => c.id === id);
                if (child) return child;
            }
        }
        return undefined;
    }

    async deleteVideo(id: string): Promise<void> {
        const history = this._getHistory();
        let newHistory = history.filter(item => item.id !== id);
        if (newHistory.length === history.length) {
            newHistory = history.map(rootItem => {
                if (rootItem.children) {
                    rootItem.children = rootItem.children.filter(c => c.id !== id);
                }
                return rootItem;
            });
        }
        await this.context.globalState.update('devTubeHistory', newHistory);
        this.refresh();
    }

    async clearHistory(): Promise<void> {
        await this.context.globalState.update('devTubeHistory', []);
        this.refresh();
    }

    getAllVideos(): HistoryItem[] {
        return this._getHistory();
    }
}
