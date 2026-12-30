import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, resultEntry, scoreSummary } from '../public/record.js';
import { newGame, play } from '../public/rules.js';
import { transact } from '../rooms.js';

// Double-cannon mates played from the standard starting position.
const whiteLine = [[64, 67], [27, 36], [67, 31], [35, 44], [70, 52], [36, 45], [52, 49]];
const blackLine = [[54, 45], [19, 22], [62, 53], [22, 58], [45, 36], [25, 43], [53, 44], [43, 40]];
function replay(line) {
  return line.reduce((game, [from, to]) => {
    const next = play(game, from, to);
    assert.ok(next, `Illegal fixture move ${from} → ${to}`);
    return next;
  }, newGame());
}

test('names normalize accents and spacing and strip hidden controls', () => {
  assert.equal(cleanName('  Ame\u0301lie   王\u200b\u202e明  '), 'Amélie 王明');
  for (const input of [undefined, null, 12, {}, '  ', '\u0000\u0085\ufeff']) {
    assert.equal(cleanName(input), '');
  }
});

test('the 16-character limit counts Unicode code points and trims a trailing space', () => {
  const prefix = '棋'.repeat(15);
  assert.equal(cleanName(prefix + '🐘Z'), prefix + '🐘');
  assert.equal(cleanName(prefix + ' Z'), prefix);
});

test('unfinished games, missing IDs and invalid seats cannot become losses', () => {
  const beforeMate = replay(whiteLine.slice(0, -1));
  const mate = play(beforeMate, ...whiteLine.at(-1));
  for (const game of [null, newGame(), beforeMate]) {
    assert.equal(resultEntry('g', 'local', game, 'white'), null);
  }
  assert.equal(resultEntry('', 'local', mate, 'white'), null);
  assert.equal(resultEntry('g', 'local', mate, 'spectator'), null);
});

test('both sides score their own checkmates and only relevant metadata is kept', () => {
  const white = replay(whiteLine), black = replay(blackLine);
  assert.equal(white.winner, 'white');
  assert.equal(black.winner, 'black');
  assert.deepEqual(resultEntry('g', 'local', black, 'black', 'hard', 'Guest', 100), {
    id: 'g', mode: 'local', side: 'black', won: true, ply: 8, reason: 'mate',
    difficulty: '', opponent: '', at: 100,
  });
  assert.equal(resultEntry('g', 'local', white, 'black').won, false);
  for (const mode of ['computer', 'tutor']) {
    const entry = resultEntry('g', mode, white, 'white', 'medium', 'Guest', 200);
    assert.equal(entry.won, true);
    assert.equal(entry.difficulty, 'medium');
    assert.equal(entry.opponent, '');
    assert.equal(resultEntry('g', mode, black, 'white').won, false);
  }
});

test('renaming a player during an online game keeps its identity and snapshots the opponent', () => {
  const white = 'a'.repeat(32), black = 'b'.repeat(32);
  let state = null;
  function call(id, action, body) {
    const result = transact(state, id, action, body, 1000);
    state = result.state;
    return result.response;
  }
  const host = call(white, 'create', { username: 'Alex' });
  call(black, 'join', { code: host.room, username: 'Lee' });
  call(white, 'profile', { username: '  林   明  ' });
  const { finished } = call(black, 'leave');
  const { gameId, game, side, opponent, finishedAt } = finished;
  const entry = resultEntry(gameId, 'online', game, side, 'easy', opponent, finishedAt);
  assert.deepEqual(entry, {
    id: host.gameId, mode: 'online', won: false, side: 'black', reason: 'resign',
    ply: 0, difficulty: '', opponent: '林 明', at: 1000,
  });
  const renamed = call(white, 'profile', { username: 'Kai' });
  assert.equal(renamed.gameId, entry.id);
  assert.equal(entry.opponent, '林 明');
  assert.equal(resultEntry(gameId, 'online', game, 'white').won, true);
});

test('streaks follow time within each filter without reordering stored games', () => {
  const win = replay(whiteLine), loss = replay(blackLine);
  const history = [
    ['computer', win], ['local', win], ['online', loss], ['computer', win],
    ['tutor', win], ['local', win], ['computer', loss], ['online', win],
  ].map(([mode, game], i) => resultEntry(String(i), mode, game, 'white', 'easy', '', i + 1));
  const newestFirst = Object.freeze(history.reverse());
  const expected = {
    all:      { games: 8, wins: 6, losses: 2, rate: 75, streak: 3, current: 1 },
    computer: { games: 3, wins: 2, losses: 1, rate: 67, streak: 2, current: 0 },
    local:    { games: 2, wins: 2, losses: 0, rate: 100, streak: 2, current: 2 },
    online:   { games: 2, wins: 1, losses: 1, rate: 50, streak: 1, current: 1 },
    tutor:    { games: 1, wins: 1, losses: 0, rate: 100, streak: 1, current: 1 },
  };
  assert.deepEqual(scoreSummary(newestFirst), expected.all);
  for (const [mode, stats] of Object.entries(expected)) {
    assert.deepEqual(scoreSummary(newestFirst, mode), stats, mode);
  }
  const empty = { games: 0, wins: 0, losses: 0, rate: 0, streak: 0, current: 0 };
  assert.deepEqual(scoreSummary([]), empty);
  assert.deepEqual(scoreSummary([history[0]], 'local'), empty);
});
