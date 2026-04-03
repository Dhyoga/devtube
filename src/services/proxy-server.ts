import * as http from 'http';

let proxyServer: http.Server | null = null;
export let proxyPort: number = 0;

export function startProxyServer(): Promise<number> {
    return new Promise((resolve, reject) => {
        if (proxyServer && proxyPort) {
            resolve(proxyPort);
            return;
        }

        proxyServer = http.createServer((req, res) => {
            const url = new URL(req.url || '/', `http://localhost`);

            if (url.pathname === '/embed') {
                const videoId = url.searchParams.get('v');
                const start = url.searchParams.get('start') || '0';

                if (!videoId) {
                    res.writeHead(400);
                    res.end('Missing video ID');
                    return;
                }

                const html = getEmbedHtml(videoId, parseInt(start));
                res.writeHead(200, {
                    'Content-Type': 'text/html; charset=utf-8',
                    'Access-Control-Allow-Origin': '*',
                    'Cache-Control': 'no-cache'
                });
                res.end(html);
            } else {
                res.writeHead(404);
                res.end('Not Found');
            }
        });

        proxyServer.listen(0, '127.0.0.1', () => {
            const addr = proxyServer!.address();
            if (addr && typeof addr === 'object') {
                proxyPort = addr.port;
                console.log(`DevTube proxy server running on port ${proxyPort}`);
                resolve(proxyPort);
            } else {
                reject(new Error('Failed to get server address'));
            }
        });

        proxyServer.on('error', (err) => {
            console.error('Proxy server error:', err);
            reject(err);
        });
    });
}

export function stopProxyServer() {
    if (proxyServer) {
        proxyServer.close();
        proxyServer = null;
        proxyPort = 0;
    }
}

function getEmbedHtml(videoId: string, startPosition: number): string {
    return `<!DOCTYPE html>
<html lang="en" style="height: 100%; margin: 0; padding: 0; background: #000;">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        html, body { height: 100%; background: #000; overflow: hidden; }
        #player { width: 100%; height: 100%; border: none; }
    </style>
</head>
<body>
    <iframe id="player"
        src="https://www.youtube.com/embed/${videoId}?autoplay=1&start=${startPosition}&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
        allowfullscreen>
    </iframe>
</body>
</html>`;
}
