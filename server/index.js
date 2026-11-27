const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { RoomManager } = require('./rooms');

const app = express();
const server = http.createServer(app);
// CORS: lets the static site (e.g. on Vercel) use this server for game traffic.
// Set ALLOWED_ORIGINS="https://your-site.vercel.app" to restrict it; by default any site may connect.
const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
const io = new Server(server, { maxHttpBufferSize: 1e6, cors: { origin: allowed.length ? allowed : true } });

app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/health', (_req, res) => { res.set('Access-Control-Allow-Origin', '*'); res.send('ok'); });

const manager = new RoomManager(io);
io.on('connection', (socket) => manager.handle(socket));

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  server.listen(PORT, () => console.log(`Games with Friends running on http://localhost:${PORT}`));
}

module.exports = { server, io, manager };
