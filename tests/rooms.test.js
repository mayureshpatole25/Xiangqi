import test from 'node:test';
import assert from 'node:assert/strict';
import { transact } from '../rooms.js';
import { newGame, point } from '../public/rules.js';

const white = 'a'.repeat(32);
const black = 'b'.repeat(32);

function service() {
  let state = { rooms: [], queue: [] };
  let now = 1_800_000_000_000;
  return {
    get state() { return state; },
    get now() { return now; },
    call(id, action, body = {}, elapsed = 100) {
      now += elapsed;
      const before = structuredClone(state);
      const result = transact(state, id, action, body, now);
      assert.deepEqual(state, before);
      assert.equal(result.changed, result.state !== state);
      assert.doesNotMatch(JSON.stringify(result.response), /a{32}|b{32}/);
      state = JSON.parse(JSON.stringify(result.state));
      return result.response;
    },
  };
}

test('names survive heartbeats and profile updates do not interrupt turns or offers', () => {
  const api = service();
  const host = api.call(white, 'create', { username: '  Alice\u0000  ' });
  assert.ok(host.gameId);
  assert.equal(host.opponent, '');
  const guest = api.call(black, 'join', { code: host.room, username: '李  明' });
  assert.equal(guest.opponent, 'Alice');
  assert.equal(guest.gameId, host.gameId);
  const poll = api.call(white, 'session', {}, 21000);
  assert.equal(poll.opponent, '李 明');
  const move = api.call(white, 'move', { revision: poll.revision, from: 54, to: 45, username: 'abcdefghijklmnopq' });
  const offer = api.call(black, 'undo', { revision: move.revision });
  assert.equal(offer.opponent, 'abcdefghijklmnop');
  const rename = api.call(white, 'profile', { username: 'Alice' });
  assert.equal(rename.revision, offer.revision);
  assert.deepEqual(rename.offer, { action: 'undo', target: 0, mine: false });
  assert.equal(api.call(black, 'session').opponent, 'Alice');
  const accepted = api.call(white, 'accept', { revision: offer.revision });
  assert.equal(accepted.gameId, host.gameId);
  assert.equal(accepted.game.ply, 0);
  assert.equal(transact(api.state, white, 'session', {}, api.now).changed, false);
});

test('queue rename survives matching, both sides record a resignation, and later games get new IDs', () => {
  const api = service();
  api.call(white, 'match', { username: 'A' });
  assert.equal(api.call(white, 'profile', { username: 'Alex' }).queued, true);
  api.call(white, 'session', {}, 21000);
  const joined = api.call(black, 'match', { username: 'B' });
  assert.equal(joined.opponent, 'Alex');
  const { finished } = api.call(black, 'leave', { username: 'Bea' });
  assert.equal(finished.side, 'black');
  assert.equal(finished.opponent, 'Alex');
  assert.equal(finished.game.reason, 'resign');
  assert.equal(finished.game.winner, 'white');
  assert.equal(finished.finishedAt, api.now);
  const remaining = api.call(white, 'session', {}, 21000);
  assert.equal(remaining.opponent, 'Bea');
  assert.equal(remaining.present, false);
  assert.equal(remaining.gameId, joined.gameId);
  const last = api.call(white, 'leave');
  assert.deepEqual(last.finished, { ...finished, side: 'white', opponent: 'Bea' });
  assert.equal(api.state.rooms.length, 0);
  assert.notEqual(api.call(white, 'create').gameId, joined.gameId);
});

test('idle profile and cancellation of unpaired seats do not create games or results', () => {
  const api = service();
  api.call(white, 'profile', { username: 'Alice' });
  assert.deepEqual(api.state, { rooms: [], queue: [] });
  api.call(white, 'match');
  assert.equal(api.call(white, 'cancel').finished, undefined);
  api.call(white, 'create');
  assert.equal(api.call(white, 'leave').finished, undefined);
  assert.deepEqual(api.state, { rooms: [], queue: [] });
});

function ending(reason) {
  const api = service();
  const host = api.call(white, 'create');
  api.call(black, 'join', { code: host.room });
  const start = newGame();
  start.board.fill(null);
  start.board[point(4, 9)] = { type: 'k', side: 'white' };
  start.board[point(4, 0)] = { type: 'k', side: 'black' };
  start.board[point(4, 2)] = { type: 'p', side: 'white' };
  const mate = reason === 'mate';
  const from = mate ? point(0, 2) : point(6, 3);
  const to = mate ? point(0, 0) : point(5, 3);
  start.board[mate ? point(8, 1) : point(3, 3)] = { type: 'r', side: 'white' };
  start.board[from] = { type: 'r', side: 'white' };
  api.state.rooms[0].start = start;
  const result = api.call(white, 'move', { from, to, revision: 1 });
  assert.equal(result.game.reason, reason);
  assert.equal(result.finishedAt, api.now);
  return { api, result };
}

for (const reason of ['mate', 'stalemate']) {
  test(reason + ' survives agreed undo, redo, reload and the winner leaving first', () => {
    const { api, result } = ending(reason);
    const undo = api.call(black, 'undo', { revision: result.revision });
    const active = api.call(white, 'accept', { revision: undo.revision });
    assert.equal(active.gameId, result.gameId);
    assert.equal(active.game.winner, null);
    assert.equal(active.finishedAt, null);
    const redo = api.call(white, 'redo', { revision: active.revision });
    const restored = api.call(black, 'accept', { revision: redo.revision });
    assert.equal(restored.finishedAt, result.finishedAt);
    assert.equal(restored.gameId, result.gameId);
    assert.deepEqual(restored.game, result.game);
    const { finished } = api.call(white, 'leave');
    assert.deepEqual(finished.game, result.game);
    assert.equal(finished.finishedAt, result.finishedAt);
    assert.deepEqual(api.call(black, 'session').game, result.game);
    assert.deepEqual(api.call(black, 'leave').finished.game, result.game);
  });
}

test('resigning after an accepted undo replaces the previous finish time and winner', () => {
  const { api, result } = ending('mate');
  const undo = api.call(black, 'undo', { revision: result.revision });
  api.call(white, 'accept', { revision: undo.revision });
  const { finished } = api.call(white, 'leave');
  assert.equal(finished.game.winner, 'black');
  assert.equal(finished.game.reason, 'resign');
  assert.equal(finished.finishedAt, api.now);
  assert.equal(finished.gameId, result.gameId);
});

test('legacy rooms acquire one shared game ID and retain their outcomes without seat names', () => {
  const { api } = ending('mate');
  const room = api.state.rooms[0];
  delete room.gameId;
  delete room.finishedAt;
  delete room.white.username;
  delete room.black.username;
  const first = api.call(white, 'session');
  assert.ok(first.gameId);
  assert.equal(first.finishedAt, api.now);
  const second = api.call(black, 'session');
  assert.equal(second.gameId, first.gameId);
  assert.equal(second.opponent, '');
  assert.equal(second.finishedAt, first.finishedAt);
  assert.equal(api.call(black, 'leave').finished.game.reason, 'mate');
});

const mateLine = [[64, 67], [27, 36], [67, 31], [35, 44], [70, 52], [36, 45], [52, 49]];

function playedRoom(line = mateLine) {
  const api = service();
  const host = api.call(white, 'create');
  const joined = api.call(black, 'join', { code: host.room });
  const positions = [joined];
  for (const [from, to] of line) {
    const { game, revision } = positions.at(-1);
    const player = game.turn === 'white' ? white : black;
    positions.push(api.call(player, 'move', { from, to, revision }));
  }
  return { api, positions };
}

test('a specific takeback and redo restore the agreed positions and original finish time', () => {
  const { api, positions } = playedRoom();
  const mate = positions.at(-1);
  assert.equal(mate.game.reason, 'mate');
  const request = api.call(black, 'undo', { revision: mate.revision, target: 2 });
  assert.deepEqual(request.timeline, { moves: mateLine, cursor: 7 });
  assert.deepEqual(request.offer, { action: 'undo', target: 2, mine: true });
  assert.deepEqual(request.game, mate.game);
  const pending = api.call(white, 'session');
  assert.deepEqual(pending.offer, { action: 'undo', target: 2, mine: false });
  assert.throws(() => api.call(black, 'accept', { revision: request.revision }), /turnError/);
  assert.throws(() => api.call(white, 'accept', { revision: request.revision, target: 1 }), /turnError/);
  const back = api.call(white, 'accept', { revision: request.revision });
  assert.deepEqual(back.timeline, { moves: mateLine, cursor: 2 });
  assert.deepEqual(back.game, positions[2].game);
  assert.equal(back.finishedAt, null);
  assert.throws(() => api.call(white, 'accept', { revision: request.revision }), /turnError/);
  const redo = api.call(white, 'redo', { revision: back.revision, target: 7 });
  assert.equal(redo.offer.target, 7);
  const restored = api.call(black, 'accept', { revision: redo.revision, target: 7 });
  assert.deepEqual(restored.game, mate.game);
  assert.equal(restored.finishedAt, mate.finishedAt);
  assert.equal(restored.gameId, mate.gameId);
});

test('stale or invalid requests, declines, and branching preserve a consistent timeline', () => {
  const { api, positions } = playedRoom(mateLine.slice(0, 4));
  const original = positions.at(-1);
  const { revision } = original;
  for (const target of [-1, 4, 5, 1.2, null, false, '1']) {
    assert.throws(() => api.call(white, 'undo', { revision, target }), /turnError/);
  }
  assert.throws(() => api.call(white, 'undo', { revision: revision - 1, target: 0 }), /turnError/);
  const first = api.call(white, 'undo', { revision, target: 0 });
  const declined = api.call(black, 'decline', { revision: first.revision });
  assert.deepEqual(declined.timeline, original.timeline);
  const second = api.call(white, 'undo', { revision: declined.revision, target: 1 });
  const back = api.call(black, 'accept', { revision: second.revision });
  for (const target of [0, 1, 5]) {
    assert.throws(() => api.call(black, 'redo', { revision: back.revision, target }), /turnError/);
  }
  const branch = api.call(black, 'move', { revision: back.revision, from: 29, to: 38 });
  assert.deepEqual(branch.timeline, { moves: [mateLine[0], [29, 38]], cursor: 2 });
  assert.equal(branch.canRedo, false);
  assert.equal(branch.finishedAt, null);
});

test('legacy offers and compacted timelines use absolute ply numbers', () => {
  const { api, positions } = playedRoom(mateLine.slice(0, 5));
  const room = api.state.rooms[0];
  room.start = positions[2].game;
  room.moves = room.moves.slice(2);
  room.cursor = room.moves.length;
  room.offer = { action: 'undo', side: 'black' };
  const current = api.call(white, 'session');
  assert.equal(current.offer.target, 4);
  assert.deepEqual(current.timeline, { moves: mateLine.slice(2, 5), cursor: 5, start: positions[2].game });
  const back = api.call(white, 'accept', { revision: current.revision });
  assert.deepEqual(back.game, positions[4].game);
  assert.throws(() => api.call(white, 'undo', { revision: back.revision, target: 1 }), /turnError/);
  const request = api.call(white, 'undo', { revision: back.revision, target: 2 });
  const floor = api.call(black, 'accept', { revision: request.revision });
  assert.equal(floor.timeline.cursor, 2);
  assert.equal(floor.canUndo, false);
  const redo = api.call(black, 'redo', { revision: floor.revision });
  assert.equal(redo.offer.target, 3);
});

test('departure cancels an outstanding offer and permanently closes a reverted game', () => {
  const { api, positions } = playedRoom();
  const undo = api.call(black, 'undo', { revision: positions.at(-1).revision, target: 2 });
  const back = api.call(white, 'accept', { revision: undo.revision });
  api.call(black, 'redo', { revision: back.revision, target: 7 });
  const { finished } = api.call(black, 'leave');
  assert.equal(finished.game.reason, 'resign');
  assert.equal(finished.finishedAt, api.now);
  const remaining = api.call(white, 'session');
  assert.equal(remaining.offer, null);
  assert.deepEqual(remaining.timeline, { moves: mateLine.slice(0, 2), cursor: 2 });
  assert.equal(remaining.canUndo, false);
  assert.equal(remaining.canRedo, false);
  for (const action of ['undo', 'redo', 'accept']) {
    assert.throws(() => api.call(white, action, { revision: remaining.revision, target: 0 }), /turnError/);
  }
});
