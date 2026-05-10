/**
 * socket/rooms.js
 * Pure in-memory room state. No files, no DB.
 * Rooms auto-delete 5 min after the last user leaves.
 */

// Unambiguous characters only (no O/0/I/1)
const CHARS        = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CLEANUP_MS   = 5 * 60 * 1000; // 5 minutes
const CODE_LEN     = 6;

// Map<code, { users: Map<socketId, { name, joinedAt }>, timer: TimeoutId | null }>
const rooms = new Map();

// ── Generators ─────────────────────────────────────────────────────────────

function generateCode() {
  let code;
  do {
    code = Array.from({ length: CODE_LEN }, () =>
      CHARS[Math.random() * CHARS.length | 0]
    ).join('');
  } while (rooms.has(code));
  return code;
}

const ADJ  = ['Swift','Bold','Calm','Keen','Wild','Dark','Soft','Cool','Odd','Shy'];
const NOUN = ['Fox','Owl','Wolf','Bear','Hawk','Crab','Deer','Crow','Moth','Lynx'];

function generateName() {
  const a = ADJ [Math.random() * ADJ.length  | 0];
  const n = NOUN[Math.random() * NOUN.length | 0];
  const d = (Math.random() * 90 + 10) | 0;
  return `${a}${n}${d}`;
}

// ── Room CRUD ──────────────────────────────────────────────────────────────

function create() {
  const code = generateCode();
  rooms.set(code, { users: new Map(), timer: null });
  return code;
}

function exists(code) {
  return rooms.has(code);
}

/** Returns false if room doesn't exist */
function join(code, socketId, name) {
  if (!rooms.has(code)) return false;
  const room = rooms.get(code);

  // Cancel pending cleanup if room was about to be deleted
  if (room.timer) { clearTimeout(room.timer); room.timer = null; }

  room.users.set(socketId, { name, joinedAt: Date.now() });
  return true;
}

function leave(code, socketId) {
  const room = rooms.get(code);
  if (!room) return;
  room.users.delete(socketId);

  // Schedule cleanup when room empties
  if (room.users.size === 0) {
    room.timer = setTimeout(() => rooms.delete(code), CLEANUP_MS);
  }
}

function getCount(code) {
  return rooms.get(code)?.users.size ?? 0;
}

/** Find which room a socket belongs to. Returns { code, name } or null. */
function findSocket(socketId) {
  for (const [code, room] of rooms) {
    const user = room.users.get(socketId);
    if (user) return { code, name: user.name };
  }
  return null;
}

module.exports = { generateName, create, exists, join, leave, getCount, findSocket };
