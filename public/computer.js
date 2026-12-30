import { inCheck, moves, other, shifted } from './rules.js';

const value = { k: 10000, r: 950, c: 460, h: 420, e: 220, a: 220, p: 100 };

function evaluate(board, side) {
  return board.reduce((score, piece, index) => {
    if (!piece) return score;
    const row = Math.floor(index / 9);
    const advance = piece.side === 'black' ? row : 9 - row;
    const center = 4 - Math.abs(index % 9 - 4);
    const position = piece.type === 'p' ? advance * 9 + (advance >= 5 ? 28 + center * 4 : 0)
      : 'hcr'.includes(piece.type) ? center * 6 + Math.min(advance, 6) * 4 : 0;
    return score + (piece.side === side ? 1 : -1) * (value[piece.type] + position);
  }, 0);
}

function ordered(board, side) {
  return [...moves(board, side)].sort((a, b) => {
    const priority = move => board[move.to] ? 10 * value[board[move.to].type] - value[board[move.from].type] : 0;
    return priority(b) - priority(a);
  });
}

function choose(board, side, difficulty) {
  const options = ordered(board, side);
  if (!options.length) return null;
  const maxDepth = { easy: 1, medium: 2, hard: 4 }[difficulty];
  const deadline = performance.now() + 850;
  const timeout = Symbol('timeout');

  function search(position, player, depth, alpha, beta) {
    if (performance.now() > deadline) throw timeout;
    if (!depth) {
      if (moves(position, player).next().done) return -100000;
      return evaluate(position, player) - (inCheck(position, player) ? 18 : 0);
    }
    const candidates = ordered(position, player);
    if (!candidates.length) return -100000 - depth;
    for (const { from, to } of candidates) {
      const score = -search(shifted(position, from, to), other(player), depth - 1, -beta, -alpha);
      if (score >= beta) return score;
      alpha = Math.max(alpha, score);
    }
    return alpha;
  }

  let best = options[0];
  for (let depth = 1; depth <= maxDepth; depth++) {
    let candidate = best;
    let high = -Infinity;
    try {
      for (const move of [best, ...options.filter(option => option !== best)]) {
        const { from, to } = move;
        const variation = difficulty === 'easy' ? (Math.random() - 0.5) * 95 : 0;
        const score = -search(shifted(board, from, to), other(side), depth - 1, -Infinity,
          difficulty === 'easy' ? Infinity : -high) + variation;
        if (score > high) {
          high = score;
          candidate = move;
        }
      }
      best = candidate;
    } catch (error) {
      if (error !== timeout) throw error;
      break;
    }
  }
  return best;
}

self.onmessage = ({ data: { board, turn, difficulty } }) => {
  self.postMessage(choose(board, turn, difficulty));
};
