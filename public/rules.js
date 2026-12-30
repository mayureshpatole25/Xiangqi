export const other = side => side === 'white' ? 'black' : 'white';
export const point = (x, y) => y * 9 + x;
export const coordinate = index => 'abcdefghi'[index % 9] + (10 - Math.floor(index / 9));
const valid = index => Number.isInteger(index) && index >= 0 && index < 90;

export function newGame() {
  const board = Array(90).fill(null);
  for (const [side, home, cannon, soldier] of [['black', 0, 2, 3], ['white', 9, 7, 6]]) {
    [...'rheakaehr'].forEach((type, x) => { board[point(x, home)] = { type, side }; });
    for (const x of [1, 7]) board[point(x, cannon)] = { type: 'c', side };
    for (const x of [0, 2, 4, 6, 8]) board[point(x, soldier)] = { type: 'p', side };
  }
  return { board, captured: [], turn: 'white', last: null, winner: null, check: false, ply: 0, reason: null };
}

// Test piece movement and blockers independently of the moving side's king safety.
export function followsPattern(board, from, to) {
  const { type, side } = board[from];
  const target = board[to];
  if (from === to || target?.side === side) return false;
  const x = from % 9;
  const y = Math.floor(from / 9);
  const tx = to % 9;
  const ty = Math.floor(to / 9);
  const dx = tx - x;
  const dy = ty - y;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  const home = side === 'white' ? ty >= 5 : ty <= 4;
  const palace = tx >= 3 && tx <= 5 && (side === 'white' ? ty >= 7 : ty <= 2);
  switch (type) {
    case 'p':
      return (dx === 0 && dy === (side === 'white' ? -1 : 1)) ||
        (ay === 0 && ax === 1 && (side === 'white' ? y <= 4 : y >= 5));
    case 'h':
      return ax * ay === 2 && !board[point(x + (ax === 2 ? dx / 2 : 0), y + (ay === 2 ? dy / 2 : 0))];
    case 'e':
      return home && ax === 2 && ay === 2 && !board[point(x + dx / 2, y + dy / 2)];
    case 'a':
      return palace && ax === 1 && ay === 1;
    case 'k':
      if (palace && ax + ay === 1) return true;
      if (dx !== 0 || target?.type !== 'k') return false;
      break;
    case 'r':
    case 'c':
      if (dx !== 0 && dy !== 0) return false;
      break;
    default:
      return false;
  }
  const step = Math.sign(dx) + 9 * Math.sign(dy);
  let screens = 0;
  for (let i = from + step; i !== to; i += step) if (board[i]) screens++;
  return screens === (type === 'c' && target ? 1 : 0);
}

export function inCheck(board, side) {
  const king = board.findIndex(piece => piece?.side === side && piece.type === 'k');
  return king === -1 || board.some((piece, from) => piece?.side === other(side) && followsPattern(board, from, king));
}

export function shifted(board, from, to) {
  const next = board.slice();
  next[to] = next[from];
  next[from] = null;
  return next;
}

export function isLegal(board, side, from, to) {
  return valid(from) && valid(to) && board[from]?.side === side &&
    followsPattern(board, from, to) && !inCheck(shifted(board, from, to), side);
}

export function destinations(board, side, from) {
  return board.flatMap((_, to) => isLegal(board, side, from, to) ? [to] : []);
}

export function* moves(board, side) {
  for (let from = 0; from < board.length; from++) {
    if (board[from]?.side !== side) continue;
    for (const to of destinations(board, side, from)) yield { from, to };
  }
}

export function play(game, from, to) {
  if (game.winner || !isLegal(game.board, game.turn, from, to)) return null;
  const board = shifted(game.board, from, to);
  const turn = other(game.turn);
  const check = inCheck(board, turn);
  const won = moves(board, turn).next().done;
  const captured = game.captured ?? [];
  return {
    board, turn, check, last: { from, to }, ply: game.ply + 1,
    captured: game.board[to] ? [...captured, game.board[to]] : captured,
    winner: won ? game.turn : null,
    reason: won ? (check ? 'mate' : 'stalemate') : null,
  };
}
