/**
 * api/index.js
 * Main server entry point. Works locally and on Vercel.
 *
 * Vercel note: Socket.io uses HTTP long-polling here because Vercel
 * serverless functions don't maintain persistent TCP connections.
 * Polling is fully supported and works transparently.
 */

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const path       = require('path');
const handlers   = require('../socket/handlers');

const app    = express();
const server = http.createServer(app);
const PORT   = process.env.PORT || 3000;

// ── Socket.io setup ────────────────────────────────────────────────────────
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST'],
  },
  // Polling first — required for Vercel serverless compatibility.
  // Socket.io will upgrade to WebSocket when the environment supports it.
  transports: ['polling', 'websocket'],
  pingTimeout:  20_000,
  pingInterval: 25_000,
});

// ── Static files ───────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../public')));

// ── Health check ───────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ ok: true, ts: Date.now() }));

// Catch-all: serve the SPA for any unknown route
app.get('*', (_req, res) =>
  res.sendFile(path.join(__dirname, '../public/index.html'))
);

// ── Register socket handlers ───────────────────────────────────────────────
io.on('connection', (socket) => {
  handlers.register(io, socket);
});

// ── Start (skipped on Vercel — it imports the export below) ───────────────
if (!process.env.VERCEL) {
  server.listen(PORT, () =>
    console.log(`RoomChat v3 → http://localhost:${PORT}`)
  );
}

// Vercel needs a default export of the HTTP server
module.exports = server;
