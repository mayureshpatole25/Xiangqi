// Used by the browser, the standalone handheld and the online room service.
export function cleanName(value) {
  if (typeof value !== 'string') return '';
  const normal = value.normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
    .trim().replace(/\s+/g, ' ');
  return Array.from(normal).slice(0, 16).join('').trim();
}

export function resultEntry(id, mode, game, side, difficulty, opponent, when = Date.now()) {
  if (!id || !['white', 'black'].includes(game?.winner) || !['white', 'black'].includes(side)) return null;
  return {
    id, mode, won: game.winner === side, side,
    reason: game.reason || '', ply: game.ply,
    difficulty: mode === 'computer' || mode === 'tutor' ? difficulty : '',
    opponent: mode === 'online' ? cleanName(opponent) : '',
    at: when || Date.now(),
  };
}

// Streaks run through consecutive wins within the selected mode.
export function scoreSummary(records, filter = 'all') {
  const games = records.filter(item => filter === 'all' || item.mode === filter).sort((a,b) => a.at - b.at);
  let wins = 0, current = 0, streak = 0;
  for (const game of games) {
    if (game.won) {
      wins++;
      current++;
      streak = Math.max(streak, current);
    } else current = 0;
  }
  return { games: games.length, wins, losses: games.length - wins,
    rate: games.length ? Math.round(wins * 100 / games.length) : 0, streak, current };
}
