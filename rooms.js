import { randomInt, randomUUID } from 'node:crypto';
import { cleanName } from './public/record.js';
import { newGame, other, play } from './public/rules.js';

const refresh = 20_000;
const heartbeat = 65_000;
const lifetime = 12 * 60 * 60_000;
const maxRooms = 96;
const maxQueue = 256;
const maxHistory = 512;
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function failure(message, status = 409) {
  throw Object.assign(new Error(message), { status });
}

function newRoom(rooms, white, black, kind, now) {
  if (rooms.length >= maxRooms) failure('busy', 503);
  let code;
  do {
    code = Array.from({ length: 5 }, () => alphabet[randomInt(alphabet.length)]).join('');
  } while (rooms.some(room => room.code === code));
  return {
    code, kind, white, black, gameId: randomUUID(), moves: [], cursor: 0, offer: null,
    revision: 0, expires: now + lifetime,
  };
}

// Store one integer per move. Replaying the same rules restores capture
// order, checks, turn and outcome without a full-board snapshot per ply.
function decodeMove(move) {
  return [Math.floor(move / 90), move % 90];
}

function replay(game, move) {
  return play(game, ...decodeMove(move));
}

function position(room) {
  let game = room.start ?? newGame();
  for (let i = 0; i < room.cursor; i++) game = replay(game, room.moves[i]);
  if (room.left && !game.winner) return { ...game, winner: other(room.left), reason: 'resign' };
  return game;
}

function copyRoom(source, now) {
  const room = { ...source };
  // Older rooms have no game ID or end timestamp. Assign them once on first access.
  if (!room.gameId) {
    room.gameId = randomUUID();
    // The terminal move can be in redo history at migration time.
    if (position({ ...room, cursor: room.moves.length }).winner) room.finishedAt ??= now;
  }
  return room;
}

function gameInfo(room, side) {
  const game = position(room);
  const rival = other(side);
  const opponent = room.left === rival ? room.leftName : room[rival]?.username;
  return {
    gameId: room.gameId, side, opponent: opponent ?? '', game,
    finishedAt: game.winner ? room.finishedAt : null,
  };
}

function canStep(room, action) {
  return !room.left && !room.offer &&
    (action === 'undo' ? room.cursor > 0 : room.cursor < room.moves.length);
}

// Public ply numbers stay absolute when the retained move window advances.
// Legacy clients and pending offers without a target still step one ply.
function targetPly(room, { action, target }) {
  const first = room.start?.ply ?? 0;
  const current = first + room.cursor;
  const direction = action === 'undo' ? -1 : 1;
  if (target === undefined) target = current + direction;
  if (!Number.isSafeInteger(target) || target < first || target > first + room.moves.length ||
      Math.sign(target - current) !== direction) failure('turnError');
  return target;
}

function snapshot(room, id, now) {
  const side = room.white?.id === id ? 'white' : 'black';
  const opponent = room[other(side)];
  const info = gameInfo(room, side);
  const timeline = {
    moves: room.moves.map(decodeMove),
    cursor: info.game.ply,
  };
  if (room.start) timeline.start = room.start;
  return {
    room: room.code, kind: room.kind, ready: Boolean(opponent || room.left), revision: room.revision,
    present: Boolean(opponent && now - opponent.seen < heartbeat),
    ...info, timeline,
    canUndo: canStep(room, 'undo'),
    canRedo: canStep(room, 'redo'),
    offer: room.offer ? {
      action: room.offer.action, target: targetPly(room, room.offer), mine: room.offer.side === side,
    } : null,
  };
}

function changePosition(room, side, action, body, now) {
  if (!room?.black || room.left || body.revision !== room.revision) failure('turnError');
  if (action === 'move') {
    const game = position(room);
    if (game.turn !== side) failure('turnError');
    const next = play(game, body.from, body.to);
    if (!next) failure('illegal');
    // Keep the original finish time across a takeback and redo. A new branch
    // replaces the old ending along with its moves.
    room.finishedAt = next.winner ? now : null;
    room.moves = room.moves.slice(0, room.cursor);
    room.moves.push(body.from * 90 + body.to);
    // Long games can continue indefinitely with a bounded undo window.
    if (room.moves.length > maxHistory) {
      room.start = replay(room.start ?? newGame(), room.moves.shift());
    }
    room.cursor = room.moves.length;
    room.offer = null;
  } else if (action === 'undo' || action === 'redo') {
    if (!canStep(room, action)) failure('turnError');
    room.offer = { action, side, target: targetPly(room, { action, target: body.target }) };
  } else {
    if (!room.offer) failure('turnError');
    if (action === 'accept') {
      if (room.offer.side === side) failure('turnError');
      const target = targetPly(room, room.offer);
      if (body.target !== undefined && body.target !== target) failure('turnError');
      room.cursor = target - (room.start?.ply ?? 0);
    }
    room.offer = null;
  }
  room.revision++;
}

// One call operates on a JSON snapshot. Copy only the affected room and
// leave the input untouched so a failed or contested write can be retried.
export function transact(state, id, action, body = {}, now = Date.now()) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) failure('missing', 400);
  if (!body || typeof body !== 'object' || Array.isArray(body)) failure('missing', 400);
  const source = state ?? { rooms: [], queue: [] };
  const rooms = source.rooms.filter(room => room.expires > now);
  const queue = source.queue.filter(player => now - player.seen < heartbeat);
  let changed = rooms.length !== source.rooms.length || queue.length !== source.queue.length;
  const seat = rooms.findIndex(room => room.white?.id === id || room.black?.id === id);
  const waiting = queue.findIndex(player => player.id === id);
  let room = seat < 0 ? null : copyRoom(rooms[seat], now);
  const side = room?.white?.id === id ? 'white' : 'black';
  const previous = room?.[side] ?? queue[waiting];
  const name = previous?.username ?? '';
  const username = typeof body.username === 'string' ? cleanName(body.username) : name;
  const player = { id, seen: now, username };
  let finished;

  if (action === 'leave' || action === 'cancel') {
    if (waiting >= 0) {
      queue.splice(waiting, 1);
      changed = true;
    }
    if (room && (action === 'leave' || room.kind === 'match')) {
      if (!room.black || room.left) {
        rooms.splice(seat, 1);
      } else {
        room[side] = null;
        room.left = side;
        room.leftName = username;
        if (room.cursor < room.moves.length) {
          room.moves = room.moves.slice(0, room.cursor);
          room.finishedAt = null;
        }
        room.finishedAt ??= now;
        room.offer = null;
        room.revision++;
        room.expires = now + lifetime;
        rooms[seat] = room;
      }
      if (room.left) finished = gameInfo(room, side);
      room = null;
      changed = true;
    }
  } else if (['move', 'undo', 'redo', 'accept', 'decline'].includes(action)) {
    changePosition(room, side, action, body, now);
    changed = true;
  } else if (['create', 'join', 'match'].includes(action)) {
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (room) {
      const repeat = (action === 'create' && room.kind === 'private' && !room.black && !room.left) ||
        (action === 'match' && room.kind === 'match') || (action === 'join' && code === room.code);
      if (!repeat) failure('leaveFirst');
    } else if (action === 'match') {
      const candidate = queue.findIndex(entry => entry.id !== id);
      if (candidate >= 0) {
        room = newRoom(rooms, queue[candidate], player, 'match', now);
        rooms.push(room);
        queue.splice(candidate, 1);
        changed = true;
      } else if (waiting < 0) {
        if (queue.length >= maxQueue) failure('busy', 503);
        queue.push(player);
        changed = true;
      }
    } else if (action === 'create') {
      room = newRoom(rooms, player, null, 'private', now);
      rooms.push(room);
      changed = true;
    } else {
      const index = rooms.findIndex(entry => entry.kind === 'private' && entry.code === code);
      if (index < 0) failure('roomMissing', 404);
      if (rooms[index].black || rooms[index].left) failure('roomFull');
      room = copyRoom(rooms[index], now);
      room.black = player;
      room.revision++;
      room.expires = now + lifetime;
      rooms[index] = room;
      changed = true;
    }
    if (room && waiting >= 0) queue.splice(queue.findIndex(entry => entry.id === id), 1);
  } else if (action !== 'session' && action !== 'profile') {
    failure('missing', 404);
  }

  // Only participants send a heartbeat. Ordinary subsecond polls are reads.
  const refreshPlayer = previous && (username !== name || now - previous.seen >= refresh);
  if (room && seat >= 0 && (refreshPlayer || room.revision !== rooms[seat].revision || !rooms[seat].gameId)) {
    room[side] = player;
    room.expires = now + lifetime;
    rooms[seat] = room;
    changed = true;
  } else if (!room && refreshPlayer && queue[waiting]?.id === id) {
    queue[waiting] = player;
    changed = true;
  }
  const response = room ? snapshot(room, id, now)
    : { queued: queue.some(entry => entry.id === id), canUndo: false, canRedo: false, offer: null };
  if (finished) response.finished = finished;
  return { state: changed ? { rooms, queue } : source, response, changed };
}
