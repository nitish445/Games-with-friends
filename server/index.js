const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { RoomManager } = require('./rooms');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });

app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/health', (_req, res) => res.send('ok'));

const manager = new RoomManager(io);
io.on('connection', (socket) => manager.handle(socket));

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  server.listen(PORT, () => console.log(`Games with Friends running on http://localhost:${PORT}`));
}

module.exports = { server, io, manager };
