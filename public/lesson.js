import { coordinate, destinations, followsPattern, isLegal, moves, play, shifted } from './rules.js';

const value = { k: 100, r: 9, c: 4.6, h: 4.2, e: 2.2, a: 2.2, p: 1 };
const english = { k: 'King', r: 'Chariot', c: 'Cannon', h: 'Horse', e: 'Elephant', a: 'Advisor', p: 'Soldier' };
const chinese = {
  white: { k: '帥', r: '車', c: '炮', h: '馬', e: '相', a: '仕', p: '兵' },
  black: { k: '將', r: '車', c: '砲', h: '馬', e: '象', a: '士', p: '卒' },
};
const worth = piece => piece ? value[piece.type] : 0;
const centrality = i => 4 - Math.abs(i % 9 - 4);

// A pinned attacker cannot take part in an exchange. Check both captures
// against the actual board after the preceding move.
function attacker(board, side, target) {
  let best = null;
  for (let i = 0; i < board.length; i++) {
    if (board[i]?.side !== side || (best !== null && worth(board[i]) >= worth(board[best]))) continue;
    if (isLegal(board, side, i, target)) best = i;
  }
  return best;
}

// Only call this for a verified cannon capture.
function screen(board, from, to) {
  const step = Math.sign(to - from) * (to % 9 === from % 9 ? 9 : 1);
  for (let i = from + step; i !== to; i += step) if (board[i]) return i;
  return null;
}

function exchange(board, from, to) {
  const back = attacker(shifted(board, from, to), board[to].side, to);
  return { back, loss: worth(board[to]) - (back === null ? 0 : worth(board[from])) };
}

function exposure(board) {
  let loss = 0;
  for (let to = 0; to < board.length; to++) {
    if (board[to]?.side !== 'white' || worth(board[to]) <= loss) continue;
    const from = attacker(board, 'black', to);
    if (from === null) continue;
    loss = Math.max(loss, exchange(board, from, to).loss);
  }
  return loss;
}

// Moving one piece can uncover a stronger attack by another. Prefer real
// material threats over a nominal attack that loses the attacker.
function newAttack({ board, last, check }, before) {
  if (!last || board[last.to]?.side !== 'black') return null;
  if (check) {
    // Identify the check by the same movement rule inCheck uses. A hypothetical
    // capture of the king can expose the attacker’s own king.
    const to = board.findIndex(p => p?.side === 'white' && p.type === 'k');
    const checks = from => followsPattern(board, from, to);
    const from = checks(last.to) ? last.to : board.findIndex((p, i) => p?.side === 'black' && checks(i));
    return from < 0 ? null : { from, to, back: null, loss: value.k };
  }
  let best = null;
  for (let from = 0; from < board.length; from++) {
    if (board[from]?.side !== 'black' || (from !== last.to && !before)) continue;
    for (let to = 0; to < board.length; to++) {
      if (board[to]?.side !== 'white' || !isLegal(board, 'black', from, to)) continue;
      const { back, loss } = exchange(board, from, to);
      const existing = from !== last.to && isLegal(before, 'black', from, to);
      if (existing && exchange(before, from, to).loss >= loss) continue;
      const score = Math.max(0, loss) + worth(board[to]) * .04 + (from === last.to ? .1 : 0);
      if (!best || score > best.score) best = { from, to, back, loss, score, existing };
    }
  }
  return best;
}

// Verify the original threat against the position after White's reply.
function defense(next, from, to, attack) {
  if (!attack || next.winner) return null;
  if (to === attack.from) return 'take';
  if (from === attack.to && attacker(next.board, 'black', to) === null) return 'escape';
  if (from === attack.to || next.check) return null;
  if (!isLegal(next.board, 'black', attack.from, attack.to)) return 'stop';
  const { back, loss } = exchange(next.board, attack.from, attack.to);
  if (back !== null && loss <= 0 && attack.back === null) return 'guard';
  return null;
}

function threat(board, from) {
  let best = null;
  for (let i = 0; i < board.length; i++) {
    if (!board[i] || board[i].side === board[from].side || (best !== null && worth(board[i]) <= worth(board[best]))) continue;
    if (isLegal(board, board[from].side, from, i)) best = i;
  }
  return best;
}

function rank(state, { from, to }, attack, taken) {
  const next = play(state, from, to);
  const piece = state.board[from];
  const type = piece.type;
  const gain = worth(state.board[to]);
  const risk = exposure(next.board);
  const reply = attacker(next.board, 'black', to);
  const target = threat(next.board, to);
  const cannon = type === 'c' && to === 67 && state.ply < 12;
  const horse = type === 'h' && from >= 81 && (to === 65 || to === 69);
  const crosses = type === 'p' && from >= 45 && to < 45;
  const escape = attacker(state.board, 'black', from) !== null && reply === null;
  const answer = defense(next, from, to, attack);
  let score = gain - risk + .025 * (centrality(to) - centrality(from));
  if (next.winner) score += 1000;
  if (next.check) score += .65;
  if (cannon) score += .85;
  if (horse) score += .70;
  if (crosses) score += .28;
  if (type === 'r' && from >= 81) score += .32;
  if (type === 'p' && from - to === 9) score += .10;
  if (target !== null) score += Math.min(.30, .04 * worth(next.board[target]));
  if (reply !== null) score -= .28;
  if (taken && to === state.last.to && gain >= risk) score += .65;
  if (answer && attack.loss > 0 && risk <= gain) score += .55;
  return { from, to, piece, next, target, reply, cannon, horse, crosses, escape, answer, score };
}

const strategyByPiece = {
  c: ['Look for useful screens before moving a cannon. Even an enemy piece can turn a quiet line into a threat.', '走炮前先找炮架。對方的棋子也能成為你的炮架，讓平靜的線路產生威脅。'],
  h: ['Count the horse’s clear first steps. One blocked step can cut off two destinations at once.', '先看有幾條暢通的馬腿。堵住一條馬腿，可能同時封掉兩個落點。'],
  r: ['Look for a file your chariot can use to cross the river, then a rank where it can attack sideways.', '先找一條能讓車過河的縱線，再找一條能橫向進攻的橫線。'],
  p: ['A soldier can’t retreat. Before pushing, check which line it opens behind it and which horse it might block ahead.', '兵不能後退。進兵前先看身後讓出了哪條線，前方又會不會擋住馬腿。'],
  e: ['Elephants can protect each other. Keep their diagonal paths clear so one can recapture if the other falls.', '雙相可以互保。留意象眼是否暢通，才有機會在一相被吃後回吃。'],
  a: ['An advisor on the palace centre can reach all four corners, but it also occupies a possible escape square for the king.', '仕在九宮中心能照應四角，但也會佔去帥的一個退路。'],
  k: ['Check the file between the two kings. If only one piece separates them, it usually has to stay on that file.', '看看將帥之間的縱線。如果只隔一子，這枚棋子通常不能離開這條線。'],
};

function principle(type, zh) {
  const ideas = {
    c: ['A cannon needs exactly one piece between it and its target to capture.', '炮吃子時，中間必須剛好隔一枚棋子，稱為炮架。'],
    h: ['A horse can’t jump over a piece blocking its first straight step.', '馬先直走一格，這格若有棋子，就是「蹩馬腿」。'],
    r: ['An open file lets a chariot reach both halves of the board.', '車走直線，打通縱線就能直入對方陣地。'],
    e: ['An elephant stays on its own side of the river. Keep its diagonal midpoint clear.', '相不能過河，斜線中間的「象眼」也不能有子。'],
    a: ['An advisor protects the king by moving one diagonal step inside the palace.', '仕在九宮內斜走一格，守護主帥。'],
    p: ['A soldier gains a sideways step after crossing the river. It can never retreat.', '兵過河後可以橫走，但不能後退。'],
    k: ['The kings can’t face each other along an open file.', '將帥不能在同一條縱線上直接相對。'],
  };
  return ideas[type][zh ? 1 : 0];
}

export function lesson(state, previous, language = 'en') {
  const zh = language === 'zh';
  const say = (en, tw) => zh ? tw : en;
  const name = p => zh ? chinese[p.side][p.type] : english[p.type].toLowerCase();
  const { board, last } = state;
  if (state.winner) {
    const won = state.winner === 'white';
    const result = {
      mate: say(won ? 'You checkmated me.' : 'I checkmated your king.', won ? '你將死了我。' : '我將死了你。'),
      stalemate: say(won ? 'You left me with no legal move.' : 'I left you with no legal move.', won ? '你把我困斃了。' : '我把你困斃了。'),
      resign: say(won ? 'I resigned. You win.' : 'You resigned. I win.', won ? '我認輸了，你贏了。' : '你認輸了，我贏了。'),
    };
    const concept = state.reason === 'stalemate'
      ? say('In Xiangqi, a player with no legal move loses, even without check.', '象棋裡，即使沒有被將軍，無棋可走也算輸。')
      : say('A king in check must move to safety, block the attack or remove the threat.', '被將軍時，必須移帥、擋將或解除威脅。');
    return { moves: [], reply: result[state.reason] ?? say(won ? 'You win.' : 'I win.', won ? '你贏了。' : '我贏了。'), concept };
  }
  if (state.turn !== 'white') return { moves: [], reply: '', concept: '' };

  const before = previous?.board;
  const taken = last && before?.[last.to];
  const attack = newAttack(state, before);

  function quietIdea() {
    const { from, to } = last;
    const piece = name(board[to]);
    const square = coordinate(to);
    if (previous?.check) return say(`Moving my ${piece} to ${square} gets my king out of check.`, `我的${piece}走到 ${square}，解除了將軍。`);
    if (before && attacker(before, 'white', from) !== null && attacker(board, 'white', to) === null) {
      return say(`My ${piece} escaped an attack on ${coordinate(from)} and is safe on ${square} for now.`, `我的${piece}在 ${coordinate(from)} 受到攻擊，移到 ${square} 就暫時安全了。`);
    }
    // A newly developed piece may protect a teammate by recapturing.
    for (let i = 0; i < board.length; i++) {
      if (board[i]?.side !== 'black' || i === to) continue;
      const taker = attacker(board, 'white', i);
      if (taker !== null && isLegal(shifted(board, taker, i), 'black', to, i)) {
        const afterTrade = shifted(shifted(board, taker, i), to, i);
        if (worth(board[taker]) > worth(board[i]) + 1 && attacker(afterTrade, 'white', i) === null) {
          return say(`My ${piece} on ${square} guards ${coordinate(i)}. Taking that ${name(board[i])} would cost you your ${name(board[taker])}.`,
            `我在 ${square} 的${piece}守住了 ${coordinate(i)}。你若用${name(board[taker])}吃我的${name(board[i])}，就會丟掉${name(board[taker])}。`);
        }
        return say(`My ${piece} on ${square} can recapture if your ${name(board[taker])} takes my ${name(board[i])} on ${coordinate(i)}.`, `如果你的${name(board[taker])}吃掉我在 ${coordinate(i)} 的${name(board[i])}，我在 ${square} 的${piece}就能回吃。`);
      }
    }
    if (board[to].type === 'p' && from < 45 && to >= 45) return say(`My soldier crossed to ${square}, so it can now move sideways.`, `我的卒走到 ${square} 過了河，現在可以橫走。`);
    if (board[to].type === 'p' && to >= 36 && to < 45 && isLegal(board, 'black', to, to + 9)) {
      return say(`My soldier on ${square} is one step from crossing the river at ${coordinate(to + 9)}, where it gains a sideways move.`, `我在 ${square} 的卒再走一步到 ${coordinate(to + 9)} 就能過河，之後可以橫走。`);
    }
    const path = destinations(board, 'black', to).filter(i => i !== from && (!before || !isLegal(before, 'black', from, i)));
    const onward = path.sort((a, b) => centrality(b) - centrality(a) || b - a)[0];
    if (to < 45 && onward >= 45) return say(`My ${piece} on ${square} can now cross the river to ${coordinate(onward)}.`, `我的${piece}在 ${square}，現在可以過河到 ${coordinate(onward)}。`);
    const freed = board.findIndex((p, i) => p?.side === 'black' && i !== to && isLegal(board, 'black', i, from));
    if (freed !== -1) return say(`My ${piece} on ${square} has cleared ${coordinate(from)} for my ${name(board[freed])} on ${coordinate(freed)}.`, `我把${piece}移到 ${square}，讓 ${coordinate(freed)} 的${name(board[freed])}能走到 ${coordinate(from)}。`);
    return onward === undefined
      ? say(`My ${piece} clears ${coordinate(from)}, but it threatens none of your pieces from ${square}.`, `我的${piece}騰出了 ${coordinate(from)}，但在 ${square} 還攻不到你的棋子。`)
      : say(`Moving my ${piece} to ${square} brings ${coordinate(onward)} within reach.`, `我的${piece}走到 ${square}，下一步就能走到 ${coordinate(onward)}。`);
  }

  function blackIdea(best) {
    const { from, to } = last;
    const piece = name(board[to]);
    const square = coordinate(to);
    const jump = taken && board[to].type === 'c' ? screen(before, from, to) : null;
    const cover = taken?.type === 'h' && best.to !== to ? destinations(before, 'white', to).filter(i => !before[i]).slice(0, 2) : [];
    const role = cover.length === 2
      ? say(`, which covered ${coordinate(cover[0])} and ${coordinate(cover[1])}`, `，讓它無法再守住 ${coordinate(cover[0])} 和 ${coordinate(cover[1])}`)
      : '';
    let idea = '';
    if (jump !== null) {
      const whose = before[jump].side === 'white' ? 'your' : 'my';
      idea = say(`I used ${whose} ${name(before[jump])} on ${coordinate(jump)} as a screen to take your ${name(taken)} on ${square}${role}.`, `我用 ${coordinate(jump)} 的${name(before[jump])}當砲架，吃掉了你在 ${square} 的${name(taken)}${role}。`);
    } else if (taken) {
      idea = say(`My ${piece} took your ${name(taken)} on ${square}${role}.`, `我的${piece}吃掉了你在 ${square} 的${name(taken)}${role}。`);
    }
    if (attack && (!idea || state.check || attack.loss > 0)) {
      const source = name(board[attack.from]);
      const origin = coordinate(attack.from);
      const target = coordinate(attack.to);
      const threat = state.check
        ? say('checks your king', '將軍')
        : say(`attacks your ${name(board[attack.to])} on ${target}`, `攻擊你在 ${target} 的${name(board[attack.to])}`);
      const support = board[attack.from].type === 'c' ? screen(board, attack.from, attack.to) : null;
      let line = say(`My ${source} on ${origin} ${threat}.`, `我在 ${origin} 的${source}${threat}。`);
      if (attack.from !== to && previous?.check && !idea) {
        idea = say(`Moving my ${piece} to ${square} gets me out of check.`, `我的${piece}走到 ${square}，解除了將軍。`);
      } else if (attack.existing && attack.back === null) {
        line = say(`My ${source} on ${origin} still attacks ${target}. You’ve lost the recapture there.`, `我的${source}在 ${origin} 仍攻擊 ${target}，而你已經無法回吃了。`);
      } else if (attack.from !== to) {
        line = say(`With my ${piece} on ${square}, my ${source} on ${origin} now ${threat}.`, `我的${piece}走到 ${square}，讓 ${origin} 的${source}能${threat}。`);
      } else if (support !== null && jump !== null && state.check) {
        const whose = board[support].side === 'white' ? 'Your' : 'My';
        line = say(`${whose} ${name(board[support])} on ${coordinate(support)} is my new screen for check.`, `我再以 ${coordinate(support)} 的${name(board[support])}為砲架將軍。`);
      } else if (support !== null) {
        line = say(`My cannon on ${origin} ${threat} over the ${name(board[support])} on ${coordinate(support)}.`, `我在 ${origin} 的砲以 ${coordinate(support)} 的${name(board[support])}為砲架，${threat}。`);
      }
      if (!state.check && !idea && attack.loss > 0) {
        const after = shifted(board, attack.from, attack.to);
        const king = after.findIndex(p => p?.side === 'white' && p.type === 'k');
        if (followsPattern(after, attack.to, king)) {
          const jump = after[attack.to].type === 'c' ? screen(after, attack.to, king) : null;
          line = jump === null
            ? say(`My ${source} on ${origin} threatens to take your ${name(board[attack.to])} on ${target} with check.`, `我在 ${origin} 的${source}可以吃掉 ${target} 的${name(board[attack.to])}，同時將軍。`)
            : say(`If my cannon on ${origin} takes ${target}, the ${name(after[jump])} on ${coordinate(jump)} becomes its screen for a check.`, `我在 ${origin} 的砲若吃到 ${target}，就能借 ${coordinate(jump)} 的${name(after[jump])}作砲架將軍。`);
        }
      }
      if (!idea && attack.loss <= 0 && !best.answer && isLegal(best.next.board, 'black', attack.from, attack.to)) {
        const { back } = exchange(best.next.board, attack.from, attack.to);
        if (back !== null && back === attack.back) line += say(` Your ${name(board[back])} on ${coordinate(back)} can recapture there.`, `你在 ${coordinate(back)} 的${name(board[back])}可以回吃。`);
      }
      return [idea, line].filter(Boolean).join(zh ? '' : ' ');
    }
    if (state.check) return (idea + say(` Moving my ${piece} to ${square} puts you in check.`, `我的${piece}走到 ${square}，你被將軍了。`)).trim();
    if (idea && previous?.check) return idea + say(' That gets me out of check.', '這步也解除了將軍。');
    if (idea && attacker(board, 'white', to) === null) return idea + say(' You can’t recapture there immediately.', '你暫時無法在這裡回吃。');
    return idea || quietIdea();
  }

  function explain(m) {
    const { from, to, piece, next, target, reply, answer } = m;
    const square = coordinate(to);
    const victim = board[to];
    if (next.winner) return next.check ? say('This is checkmate because I have no legal escape.', '這步將死，我無法解將。') : say('This leaves me with no legal move, so you win.', '這步讓我無棋可走，困斃獲勝。');
    if (state.check) {
      if (answer === 'take') return say(`This captures my checking ${name(victim)} and saves your king.`, `吃掉將軍的${name(victim)}，就能解將。`);
      if (piece.type === 'k') return say(`Your king escapes check on ${square}.`, `帥走到 ${square} 就能避開將軍。`);
      if (attack && board[attack.from].type === 'h') return say(`Block my horse’s first step at ${square} to stop the check.`, `走到 ${square} 蹩住馬腿，就能解將。`);
      if (attack && board[attack.from].type === 'r') return say(`Block my chariot’s line to your king on ${square}.`, `走到 ${square} 擋住我的車，保護你的帥。`);
      if (attack && board[attack.from].type === 'c') {
        const removed = screen(board, attack.from, attack.to) === from;
        return removed ? say('Move the screen away so my cannon can’t check your king.', '移開砲架，我的砲就不能再將軍。')
          : say('Put a second piece in the line so my cannon can’t give check.', '再隔一子，我的砲就無法將軍。');
      }
      return say(`Moving your ${name(piece)} to ${square} gets you out of check.`, `${name(piece)}走到 ${square} 就能解將。`);
    }
    if (answer === 'escape') return say(`Your ${name(piece)} escapes my ${name(board[attack.from])} and can’t be taken immediately on ${square}.`, `你的${name(piece)}避開了我的${name(board[attack.from])}，我暫時吃不到它。`);
    if (answer === 'stop') return say(`This stops my ${name(board[attack.from])} from taking your ${name(board[attack.to])} on ${coordinate(attack.to)}.`, `這樣我的${name(board[attack.from])}就吃不到你在 ${coordinate(attack.to)} 的${name(board[attack.to])}了。`);
    if (answer === 'guard') {
      const { back } = exchange(next.board, attack.from, attack.to);
      return say(`If my ${name(board[attack.from])} takes on ${coordinate(attack.to)}, your ${name(next.board[back])} on ${coordinate(back)} can recapture.`, `如果我的${name(board[attack.from])}吃掉 ${coordinate(attack.to)} 的${name(board[attack.to])}，你在 ${coordinate(back)} 的${name(next.board[back])}就能回吃。`);
    }
    if (victim) {
      const what = name(victim);
      if (reply !== null) return say(`Your ${name(piece)} takes my ${what}, but my ${name(next.board[reply])} can recapture on ${square}.`, `你用${name(piece)}吃掉我的${what}，但我的${name(next.board[reply])}可以在 ${square} 回吃。`);
      return say(`You take my ${what} and I can’t recapture there immediately.`, `你能吃掉我的${what}，我無法立即回吃。`);
    }
    if (next.check) return say('That puts my king in check.', '這步能將軍。');
    if (m.cannon && board[58]?.type === 'p' && board[58].side === 'white' && board[31]?.type === 'p' && isLegal(next.board, 'white', to, 31)) {
      return say('Use your soldier on e4 as a screen to attack my soldier on e7.', '架起中炮，以 e4 的兵為炮架，攻擊我在 e7 的卒。');
    }
    if (m.cannon) return say('Bring your cannon to the central file to pressure the middle.', '架起中炮，向中路施壓。');
    if (m.horse) {
      const corner = from === 82 ? 81 : 89;
      if (next.board[corner]?.type === 'r' && isLegal(next.board, 'white', corner, from)) {
        return say(`Bring your horse toward the centre and open ${coordinate(from)} for your chariot.`, `跳馬靠近中路，讓車可以走到 ${coordinate(from)}。`);
      }
      return say(`Develop your horse toward the centre and free up ${coordinate(from)}.`, `跳馬靠近中路，騰出 ${coordinate(from)}。`);
    }
    if (m.crosses) return say('Cross the river so your soldier can also move sideways.', '兵過河後，就能向左右移動。');
    if (m.escape) return say(`Your ${name(piece)} escapes the attack and is safe on ${square} for now.`, `你的${name(piece)}正受攻擊，走到 ${square} 我就不能立即吃它。`);
    if (target !== null) return say(`From ${square}, your ${name(piece)} attacks my ${name(board[target])} on ${coordinate(target)}.`, `在 ${square}，你的${name(piece)}能攻擊我在 ${coordinate(target)} 的${name(board[target])}。`);
    if (piece.type === 'r') {
      // Show a possible plan, without assuming that Black passes a turn.
      const route = destinations(next.board, 'white', to)
        .filter(i => !next.board[i] && i !== from && !isLegal(board, 'white', from, i))
        .map(i => {
          const position = shifted(next.board, to, i);
          const victim = threat(position, i);
          if (victim === null || attacker(position, 'black', i) !== null) return null;
          return { i, victim, score: worth(position[victim]) };
        }).filter(Boolean).sort((a, b) => b.score - a.score)[0];
      if (route) return say(`If the line stays clear, your chariot could go to ${coordinate(route.i)} next and attack my ${name(next.board[route.victim])} on ${coordinate(route.victim)}.`, `若線路保持暢通，下一步可走到 ${coordinate(route.i)}，攻擊我在 ${coordinate(route.victim)} 的${name(next.board[route.victim])}。`);
    }
    const count = destinations(next.board, 'white', to).length;
    return count
      ? say(`From ${square}, your ${name(piece)} has ${count} possible ${count === 1 ? 'move' : 'moves'} before my reply.`, `在我回應之前，${square} 的${name(piece)}有 ${count} 種走法。`)
      : say(`Your ${name(piece)} clears ${coordinate(from)}, but has no onward move yet.`, `你的${name(piece)}騰出 ${coordinate(from)}，暫時無法再走。`);
  }

  const ranked = [...moves(board, 'white')].map(move => rank(state, move, attack, taken)).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best) return { moves: [], reply: '', concept: '' };
  const choices = [best];
  const alternative = ranked.find(m => m !== best && m.piece.type !== best.piece.type && m.score >= best.score - .7);
  if (!best.next.winner && alternative) choices.push(alternative);
  const suggestions = choices.map(m => ({
    from: m.from, to: m.to, label: `${zh ? name(m.piece) : english[m.piece.type]} ${coordinate(m.from)} → ${coordinate(m.to)}`,
    reason: explain(m),
  }));

  // Teach one idea from the actual line. The main note appears every turn.
  // Pattern can then show a second, concrete example or a possible defense.
  function strategy(m) {
    const { from, to, piece, next, target, reply, answer } = m;
    const after = next.board;
    const sq = coordinate(to);
    const take = board[to];
    const note = (en, tw, example) => ({ idea: say(en, tw), example });
    if (next.winner) return note(
      'Count the king’s exits as well as its defenders. A position with no legal reply ends the game.',
      '除了守子，也要數清將的退路。只要對方無棋可走，就能獲勝。');

    if (next.check) {
      const king = after.findIndex(p => p?.side === 'black' && p.type === 'k');
      const revealed = after.findIndex((p, i) => i !== to && p?.side === 'white' && followsPattern(after, i, king));
      if (revealed >= 0) {
        const origin = coordinate(revealed);
        const support = after[revealed].type === 'c' ? screen(after, revealed, king) : null;
        const line = support !== null
          ? say(`The cannon on ${origin} now has one screen, ${coordinate(support)}.`, `你的炮在 ${origin}，現在只隔著 ${coordinate(support)} 的炮架。`)
          : say(`Your ${name(after[revealed])} on ${origin} now attacks my king.`, `你在 ${origin} 的${name(after[revealed])}現在攻到了我的將。`);
        const extra = target !== null && target !== king;
        const escape = extra && destinations(after, 'black', target).find(i => !isLegal(shifted(after, target, i), 'white', to, i));
        const example = Number.isInteger(escape)
          ? say(`My ${name(after[target])} can escape from ${coordinate(target)} to ${coordinate(escape)} and stop the check in one move. Look for a defense that solves both problems.`,
            `我可以把${name(after[target])}從 ${coordinate(target)} 移到 ${coordinate(escape)}，既解將又避開攻擊。遇到雙攻時，先找能一舉兩得的防守。`)
          : say('A check buys time. While I deal with it, look at what the piece you moved can do next.', '將軍能搶先手。趁我忙著解將，看看你剛走的棋子下一步能做什麼。');
        return note(`It’s a discovered check. ${line}` + (extra ? ` Your ${name(piece)} also attacks ${coordinate(target)}.` : ''),
          `這是抽將。${line}` + (extra ? `你的${name(piece)}還攻擊了 ${coordinate(target)}。` : ''), example);
      }
      const replies = [...moves(after, 'black')];
      const example = replies.find(r => r.to === to) ?? replies[0];
      return note('A check forces a reply. Before giving one, look for a way I can answer it while improving my position.',
        '將軍迫使我先應將。出手前，先看看我能否趁解將之機改善陣形。',
        say(`One legal defense is ${coordinate(example.from)} → ${coordinate(example.to)} with my ${name(after[example.from])}. ` +
          (example.to === to ? 'That also removes the checking piece.' : 'Check which of your pieces I could attack next.'),
          `我可以走${name(after[example.from])} ${coordinate(example.from)} → ${coordinate(example.to)} 解將。` +
          (example.to === to ? '這步還能吃掉將軍的棋子。' : '再看看我接下來能威脅你的哪些棋子。')));
    }

    if (state.check && attack) {
      const checker = board[attack.from];
      if (checker.type === 'c') {
        const support = screen(board, attack.from, attack.to);
        const other = ranked.find(r => r !== m && r.from === support && r.to !== attack.from && r.piece.type !== 'k');
        const example = other
          ? say(`Another defense is ${coordinate(other.from)} → ${coordinate(other.to)}. Moving your ${name(other.piece)} off that line removes the screen, so my cannon has nothing to jump.`,
              `也可以走 ${coordinate(other.from)} → ${coordinate(other.to)}。把${name(other.piece)}移開，砲就沒有砲架可以跳了。`)
          : say('Count the pieces between the cannon and your king. With zero or two, the cannon can’t capture.', '數數砲和帥之間的棋子。沒有炮架，或隔了兩子，砲都吃不到帥。');
        if (answer === 'take' && piece.type === 'h' && reply === null && taken && worth(taken) < worth(checker) && followsPattern(before.map((p, i) => i === to ? null : p), from, to)) {
          return note(`You guarded ${sq} before I attacked. That preparation turns my check into a chance to win material.`,
            '你的馬早已就位。提前守住要點，可以讓對手的進攻落空。', example);
        }
        return note('Count screens again after each capture. A cannon can use one piece to get in and another to give check.',
          '砲吃子後，要重新數一次炮架。進攻和將軍時，砲借用的可能是不同的棋子。', example);
      }
      return note(answer === 'take' ? 'Taking the attacker ends the check and removes a piece that could attack again.' :
        'Compare moving the king, blocking the attack and taking the attacker. Each leaves a different palace defense.',
        answer === 'take' ? '吃掉將軍的棋子，既能解將，也少了一個能再進攻的威脅。' : '比較移帥、擋將和吃掉攻子，看看哪一種方法能保住九宮的防線。');
    }

    if (taken && to === last.to && reply === null) {
      if (take.type === 'c' && taken.type === 'h' && piece.type === 'r') {
        return note('I’ve traded a cannon for a horse. Before a raid like this, check who guards the landing square.',
          '這次偷襲是用砲換馬。下底線吃子前，要先看角落的車能否回吃。',
          say(`Your chariot on ${coordinate(from)} already guarded ${sq}. When a piece is defended, you can often spend a turn elsewhere and still answer the raid.`,
            `你的車在 ${coordinate(from)} 已經守著 ${sq}，所以你往往能先在別處佈局，仍來得及回吃。`));
      }
      const advantage = worth(take) - worth(taken);
      return note(Math.abs(advantage) < 1
        ? 'With roughly equal material traded, compare the remaining pieces. Which side gained a clearer route into the other half?'
        : `Count both captures. You give up a ${name(taken)} for my ${name(take)}, so ${advantage > 0 ? 'you' : 'I'} come out ahead on material.`,
        Math.abs(advantage) < 1 ? '雙方換掉的子力相近，接著要看誰剩下的棋子更容易進入對方陣地。'
          : `算完雙方的回吃，你用${name(taken)}換了我的${name(take)}，${advantage > 0 ? '你' : '我'}的子力佔優。`);
    }

    if (m.horse) {
      const corner = from === 82 ? 81 : 89;
      if (after[corner]?.type === 'r' && isLegal(after, 'white', corner, from)) {
        const leg = answer === 'guard' ? to + (Math.abs(to % 9 - attack.to % 9) === 2
          ? Math.sign(attack.to % 9 - to % 9) : Math.sign(attack.to - to) * 9) : null;
        const example = answer === 'guard' && exchange(after, attack.from, attack.to).back === to
          ? say(`The key is ${coordinate(leg)}, the first step from ${sq} toward ${coordinate(attack.to)}. A piece there would block your horse’s recapture.`,
            `關鍵在 ${coordinate(leg)}。這是馬從 ${sq} 去 ${coordinate(attack.to)} 的馬腿，一旦被堵就不能回吃。`)
          : say('A horse near the middle can reach both wings. Before advancing it again, check which of its first steps are blocked.', '馬靠近中路，方便照應兩翼。再進馬之前，先看哪些馬腿被堵住。');
        return note(answer === 'guard'
          ? `Look for moves with two jobs. The horse guards ${coordinate(attack.to)} and clears ${coordinate(from)} for your chariot.`
          : 'In the opening, look for moves that bring two pieces into play. The horse moves first and the chariot gains a route out.',
          answer === 'guard' ? `出子兼顧防守。你的馬守著 ${coordinate(attack.to)}，同時騰出 ${coordinate(from)} 讓車出動。`
            : '開局要找能帶動兩枚棋子的走法。先跳馬，就能給車讓出通道。', example);
      }
    }
    if (reply !== null && piece.type !== 'k') {
      const back = attacker(shifted(after, reply, to), 'white', to);
      if (back !== null) return note(
        `Your ${name(after[back])} on ${coordinate(back)} is the backup. If my ${name(after[reply])} takes on ${sq}, it can take back.`,
        `你在 ${coordinate(back)} 的${name(after[back])}是後援。我的${name(after[reply])}若吃到 ${sq}，它就能回吃。`,
        say('Count exchanges until the last recapture. Moving a defender away can turn an even trade into a loss.', '換子要算到最後一次回吃。守子一旦離開，原本對等的交換就可能吃虧。'));
    }

    if (m.cannon && after[58]?.type === 'p' && after[58].side === 'white' && after[31]?.side === 'black' && after[31].type === 'p' && isLegal(after, 'white', to, 31)) return note(
      'The e-file runs straight through the palace. Pressure here can tie a defender to the centre while you develop on a wing.',
      '中路直通九宮。中炮能牽制對方的守子，讓你有時間從側翼出動。',
      say('Imagine the e4 soldier moving off the file. A chariot would welcome the clear line, but your cannon would lose its screen and could no longer take on e7.', '想像 e4 的兵離開中路。車喜歡暢通的直線，炮卻會失去炮架，吃不到 e7 的卒。'));

    const targets = destinations(after, 'white', to).filter(i => after[i]);
    if (targets.length >= 2) return note(
      `This is a fork. Your ${name(piece)} attacks ${coordinate(targets[0])} and ${coordinate(targets[1])} at once. Look for a single move that could save both.`,
      `這是一子雙攻。你的${name(piece)}同時攻擊 ${coordinate(targets[0])} 和 ${coordinate(targets[1])}。看看我有沒有一步能同時解圍。`,
      say('A fork works best when the targets can’t protect each other. Check whether either target could move to defend the other.', '雙攻在兩個目標難以互保時最有威力。先算其中一子能否移動去保護另一子。'));
    if (answer === 'guard') return note('A defended piece can stay where it is. That gives you time to improve another piece instead of retreating.',
      '有根的棋子可以留在原位。這讓你有時間改善另一枚棋子的位置，省下一步退讓。');
    if (answer === 'stop' && board[attack.from].type === 'c') return note('A cannon needs exactly one screen. Changing that count can defend a piece without moving it.',
      '砲需要剛好一個炮架。改變中間的棋子數目，就能保住原位的棋子。');
    if (answer === 'escape' && take) return note('When a piece is attacked, check its captures first. You may be able to escape and win material in one move.',
      '避開攻擊也能得子。棋子受攻時，先看能吃什麼，再找空位。');
    if (piece.type === 'r' && target !== null && !take && reply === null && !isLegal(board, 'white', from, target)
      && exchange(after, to, target).loss > 0) {
      return note('This is development with tempo. If I spend a turn saving my piece, you’ve brought yours into play for free.',
        '出車帶攻勢，叫做搶先手。我若花一步救子，你就有時間繼續佈局。');
    }
    if (take && reply === null) return note('Look for loose pieces after every move. A defender that moves away or gets blocked can leave a target you couldn’t take safely before.',
      '每步棋後都要找無根子。原本的守子移開或被擋住，就可能出現可以安全吃掉的目標。');
    if (target !== null && reply === null) {
      const back = attacker(shifted(after, to, target), 'black', target);
      if (back !== null) return note(`My ${name(after[back])} on ${coordinate(back)} can take back on ${coordinate(target)}. Keeping the pressure may be worth more than trading immediately.`,
        `我的${name(after[back])}在 ${coordinate(back)} 能回吃 ${coordinate(target)}。保留壓力有時比馬上換子更有用。`);
    }
    return { idea: strategyByPiece[piece.type][zh ? 1 : 0] };
  }

  const teaching = strategy(best);
  function pattern() {
    if (teaching.example) return teaching.example;
    if (state.check) {
      const alternative = ranked.find(m => m !== best && m.piece.type !== best.piece.type);
      if (alternative) return say(`Another way out of check is ${coordinate(alternative.from)} → ${coordinate(alternative.to)}. `, `另一種解將方式是 ${coordinate(alternative.from)} → ${coordinate(alternative.to)}。`) + explain(alternative);
      return say('After answering a check, look at the king’s remaining exits. Closing one can make the next check harder to escape.', '解將後要留意帥的退路。少了一條退路，下次被將軍時可能更難解圍。');
    }
    const { from, to, next, piece } = best;
    if (best.target !== null && !next.winner && !next.check && attacker(shifted(next.board, to, best.target), 'black', best.target) === null) {
      const escape = destinations(next.board, 'black', best.target).find(i => i !== to && attacker(shifted(next.board, best.target, i), 'white', i) === null);
      if (escape !== undefined) return say(`If you play ${coordinate(from)} → ${coordinate(to)}, I could save my ${name(next.board[best.target])} with ${coordinate(best.target)} → ${coordinate(escape)}. You’d have the next move. What else could you bring into play?`,
        `你若走 ${coordinate(from)} → ${coordinate(to)}，我可以用 ${coordinate(best.target)} → ${coordinate(escape)} 救回我的${name(next.board[best.target])}。接著又輪到你，還能出動哪枚棋子？`);
    }
    const attacks = destinations(next.board, 'white', to).filter(i => next.board[i]);
    if (attacks.length >= 2) {
      const [a, b] = attacks.sort((a, b) => worth(next.board[b]) - worth(next.board[a]));
      return say(`A fork attacks two pieces at once. From ${coordinate(to)}, your ${name(piece)} could attack both ${coordinate(a)} and ${coordinate(b)}.`,
        `一子雙攻。你的${name(piece)}走到 ${coordinate(to)} 後，就能同時攻擊 ${coordinate(a)} 和 ${coordinate(b)}。`);
    }
    if (piece.type === 'c' && attacks.length) {
      const end = attacks[0];
      const support = screen(next.board, to, end);
      if (support !== null) return say(`A cannon jumps exactly one piece to capture. From ${coordinate(to)}, it can use the ${name(next.board[support])} on ${coordinate(support)} as its screen to attack ${coordinate(end)}.`,
        `炮吃子時要隔一子。你的炮到 ${coordinate(to)} 後，可以用 ${coordinate(support)} 的${name(next.board[support])}當炮架，攻擊 ${coordinate(end)}。`);
    }
    if (piece.type === 'r' && board[to] && last?.to === to && previous?.board[to]) {
      return say(`A recapture can turn an attack into a trade. Your chariot on ${coordinate(from)} covers ${coordinate(to)}, where I just took your ${name(previous.board[to])}.`,
        `回吃可以把對方的進攻變成換子。你在 ${coordinate(from)} 的車守著 ${coordinate(to)}，剛好能回吃。`);
    }
    return principle(piece.type, zh);
  }
  let reply = !state.ply ? say(
    'The central cannon puts pressure on the file that leads straight to my king.\nTry b3 → e3. Your soldier on e4 becomes the screen your cannon jumps to attack e7.',
    '中炮直指我的九宮，讓我得留心中路的防守。\n試試炮 b3 → e3。用 e4 的兵作炮架，就能攻擊我在 e7 的卒。') : '';
  if (last && board[last.to]?.side === 'black') {
    const route = `${coordinate(best.from)} → ${coordinate(best.to)}`;
    const piece = name(best.piece);
    const counter = best.next.check && !best.next.winner && !board[best.to] && !state.check && !best.answer
      ? say(`Play ${route} with your ${piece} to give check.`, `你的${piece}走 ${route} 可以將軍。`)
      : taken && best.to === last.to && best.reply === null && !best.next.winner && !state.check
      ? say(`Take my ${name(board[best.to])} with your ${piece}, ${route}. I can’t take back.`, `你的${piece}走 ${route} 就能吃回我的${name(board[best.to])}，我無法立即回吃。`)
      : say(`Play ${route} with your ${piece}. `, `你可以走${piece} ${route}。`) + suggestions[0].reason;
    reply = `${blackIdea(best)}\n${counter}\n${teaching.idea}`;
  }
  return { moves: suggestions, reply, concept: pattern() };
}
