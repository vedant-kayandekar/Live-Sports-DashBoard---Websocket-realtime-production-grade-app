import { WebSocket, WebSocketServer } from 'ws';
import { wsArcjet } from '../arcjet.js';

function senJSon(socket, payload){

    if(socket.readyState !== WebSocket.OPEN) return;

    socket.send(JSON.stringify(payload));

}

function broadcast ( wss, payload ) {
    for (const client of wss.clients){
        if(client.readyState !== WebSocket.OPEN) continue;

        client.send(JSON.stringify(payload));
    }
}

export function attachWebSocketSever(server){
    const wss = new WebSocketServer({
        server,
        path: '/ws',
        maxPayload: 1024 * 1024
    })

    

    wss.on('connection', async (socket, req) => {

        socket.on('error', console.error);

        if (wsArcjet) {
            try {
                const decision = await wsArcjet.protect(req);

                if (decision.isDenied()) {
                    if (decision.reason.isRateLimit()) {
                        socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
                    } else {
                        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
                    }
                    socket.destroy();
                    return;
                }
            } catch (e) {
                console.error('WS upgrade protection error', e);
                socket.write('HTTP/1.1 500 Internal Server Error\r\n\r\n');
                socket.destroy();
                return;
            }
        }



        socket.isAlive = true;
        socket.on('pong', () => { socket.isAlive = true; });

        senJSon(socket, {type: 'welcome'});

        
    });

    const interval = setInterval(() => {
        wss.clients.forEach((ws) => {
            if(ws.isAlive === false) return ws.terminate();
            ws.isAlive = false;
            ws.ping();
        });
    }, 30000)

    wss.on('close', () => clearInterval(interval));

    function broadcastMatchCreated(match){
        broadcast(wss, {type: 'match_created', data: match});
    }

    return { broadcastMatchCreated }

}