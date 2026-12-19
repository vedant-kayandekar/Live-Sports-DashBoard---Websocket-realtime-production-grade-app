
import { WebSocket, WebSocketServer } from 'ws';
import { wsArcjet } from '../arcjet.js';

const matchSubscriber = new Map();

function subscribe(matchId, socket) {
    if (!matchSubscriber.has(matchId)) {
        matchSubscriber.set(matchId, new Set());
    }

    matchSubscriber.get(matchId).add(socket);
}

function unsubscribe(matchId, socket) {
    const subscribers = matchSubscriber.get(matchId);

    if (!subscribers) return;

    subscribers.delete(socket);

    if (subscribers.size === 0) {
        matchSubscriber.delete(matchId);
    }
}

function cleanupSubscriptions(socket) {
    for (const matchId of socket.subscriptions) {
        unsubscribe(matchId, socket);
    }

    socket.subscriptions.clear();
}

function broadcastToMatch(matchId, payload) {
    const subscribers = matchSubscriber.get(matchId);

    if (!subscribers || subscribers.size === 0) return;

    const message = JSON.stringify(payload);

    for (const client of subscribers) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    }
}

function handleMessage(socket, data) {
    let message;

    try {
        message = JSON.parse(data.toString());
    } catch {
        sendJson(socket, {
            type: 'error',
            message: 'Invalid JSON'
        });
        return;
    }

    // Subscribe to match
    if (
        message?.type === 'subscribe' &&
        Number.isSafeInteger(message.matchId) &&
        message.matchId > 0
    ) {
        subscribe(message.matchId, socket);

        socket.subscriptions.add(message.matchId);

        sendJson(socket, {
            type: 'subscribed',
            matchId: message.matchId
        });

        return;
    }

    // Unsubscribe from match
    if (
        message?.type === 'unsubscribe' &&
        Number.isSafeInteger(message.matchId) &&
        message.matchId > 0
    ) {
        unsubscribe(message.matchId, socket);

        socket.subscriptions.delete(message.matchId);

        sendJson(socket, {
            type: 'unsubscribed',
            matchId: message.matchId
        });

        return;
    }

    sendJson(socket, {
        type: 'error',
        message: 'Invalid message type or matchId'
    });
}

function sendJson(socket, payload) {
    if (socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify(payload));
}

function broadcastToAll(wss, payload) {
    for (const client of wss.clients) {
        if (client.readyState !== WebSocket.OPEN) continue;

        sendJson(client, payload);
    }
}

export function attachWebSocketServer(server) {

    const wss = new WebSocketServer({
        noServer: true,
        maxPayload: 1024 * 1024
    });

    // Handle upgrade requests
    server.on('upgrade', async (req, socket, head) => {

        let pathname;

        try {
            pathname = new URL(
                req.url,
                `http://${req.headers.host}`
            ).pathname;
        } catch {
            socket.destroy();
            return;
        }

        if (pathname !== '/ws') {
            socket.destroy();
            return;
        }

        // Arcjet protection
        if (wsArcjet) {
            try {
                const decision = await wsArcjet.protect(req);

                if (decision.isDenied()) {
                    if (decision.reason.isRateLimit()) {
                        socket.write(
                            'HTTP/1.1 429 Too Many Requests\r\n\r\n'
                        );
                    } else {
                        socket.write(
                            'HTTP/1.1 403 Forbidden\r\n\r\n'
                        );
                    }

                    socket.destroy();
                    return;
                }

            } catch (error) {
                console.error('WS upgrade protection error:', error);

                socket.write(
                    'HTTP/1.1 500 Internal Server Error\r\n\r\n'
                );

                socket.destroy();
                return;
            }
        }

        // Complete WebSocket handshake
        wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit('connection', ws, req);
        });
    });

    // Handle new connections
    wss.on('connection', (socket, req) => {

        // Error handler registered immediately
        socket.on('error', (error) => {
            console.error('WebSocket error:', error);
            socket.terminate();
        });

        socket.isAlive = true;
        socket.subscriptions = new Set();

        socket.on('pong', () => {
            socket.isAlive = true;
        });

        sendJson(socket, { type: 'welcome' });

        // Handle incoming messages
        socket.on('message', (data) => {
            handleMessage(socket, data);
        });

        // Clean subscriptions on disconnect
        socket.on('close', () => {
            cleanupSubscriptions(socket);
        });
    });

    // Heartbeat
    const interval = setInterval(() => {
        wss.clients.forEach((ws) => {

            if (ws.isAlive === false) {
                return ws.terminate();
            }

            ws.isAlive = false;
            ws.ping();

        });
    }, 30000);

    wss.on('close', () => clearInterval(interval));

    // Broadcast match creation
    function broadcastMatchCreated(match) {
        broadcastToAll(wss, {
            type: 'match_created',
            data: match
        });
    }

    // Broadcast commentary to subscribed clients only
    function broadcastCommentary(matchId, comment) {
        broadcastToMatch(matchId, {
            type: 'commentary',
            data: comment
        });
    }

    return {
        broadcastMatchCreated,
        broadcastCommentary
    };
}
