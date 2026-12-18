import { WebSocketServer } from 'ws';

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

    wss.on('connection', (socket) => {
        senJSon(socket, {type: 'welcome'});

        socket.on('error', console.error);
    });

    function broadcastMatchCreated(match){
        broadcast(wss, {type: 'match_created', data: match});
    }

    return { broadcastMatchCreated }

}