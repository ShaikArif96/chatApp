/**
 * socket/handlers.js
 * Registers all socket events for one connection.
 * Called once per socket from the main server.
 */

const rooms = require('./rooms');

const COOLDOWN_MS  = 800;   // min ms between messages (anti-spam)
const MAX_MSG_LEN  = 400;   // characters
const TYPING_MS    = 3000;  // auto-clear typing indicator after 3 s

// Per-socket last-sent timestamp for rate limiting
const lastSent = new Map();

function register(io, socket) {

  // ── Create room ───────────────────────────────────────────────────────────
  socket.on('room:create', (_data, cb) => {
    if (typeof cb !== 'function') return;
    const code = rooms.create();
    cb({ ok: true, code });
  });

  // ── Join room ─────────────────────────────────────────────────────────────
  socket.on('room:join', (payload, cb) => {
    if (typeof cb !== 'function') return;

    const code = String(payload?.code  || '').trim().toUpperCase().slice(0, 6);
    const raw  = String(payload?.name  || '').trim().slice(0, 24);
    const name = raw || rooms.generateName();

    if (!rooms.exists(code)) return cb({ ok: false, error: 'Room not found.' });

    // Leave previous room if reconnecting
    _leaveCurrentRoom(socket, io);

    rooms.join(code, socket.id, name);
    socket.join(code);

    // Notify everyone (including joiner) of new count
    io.to(code).emit('room:count', rooms.getCount(code));
    socket.to(code).emit('chat:system', `${name} joined`);

    cb({ ok: true, code, name });
  });

  // ── Chat message ──────────────────────────────────────────────────────────
  socket.on('chat:message', (text) => {
    const session = rooms.findSocket(socket.id);
    if (!session) return;

    // Rate limit
    const now = Date.now();
    if (now - (lastSent.get(socket.id) || 0) < COOLDOWN_MS) return;
    lastSent.set(socket.id, now);

    const clean = String(text || '').trim().slice(0, MAX_MSG_LEN);
    if (!clean) return;

    io.to(session.code).emit('chat:message', {
      name: session.name,
      text: clean,
      ts: now,
    });
  });

  // ── Typing indicator ──────────────────────────────────────────────────────
  // Client sends true on keydown, false on blur/send
  const typingTimers = new Map();

  socket.on('chat:typing', (isTyping) => {
    const session = rooms.findSocket(socket.id);
    if (!session) return;

    socket.to(session.code).emit('chat:typing', { name: session.name, isTyping: !!isTyping });

    // Auto-clear server-side in case client forgets to send false
    clearTimeout(typingTimers.get(socket.id));
    if (isTyping) {
      typingTimers.set(socket.id, setTimeout(() => {
        socket.to(session.code).emit('chat:typing', { name: session.name, isTyping: false });
      }, TYPING_MS));
    }
  });

  // ── Disconnect ────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    clearTimeout(typingTimers.get(socket.id));
    typingTimers.delete(socket.id);
    lastSent.delete(socket.id);
    _leaveCurrentRoom(socket, io);
  });
}

// ── Shared helper ──────────────────────────────────────────────────────────
function _leaveCurrentRoom(socket, io) {
  const session = rooms.findSocket(socket.id);
  if (!session) return;
  rooms.leave(session.code, socket.id);
  socket.leave(session.code);
  io.to(session.code).emit('room:count', rooms.getCount(session.code));
  io.to(session.code).emit('chat:system', `${session.name} left`);
}

module.exports = { register };
