import { sound } from './sound.js';

// Each silhouette fits a 24-unit square, with room between strokes at phone sizes.
const pieces = {
  k: '<path d="M5.5 16.7 3 6.9l5.6 3.3L12 3.7l3.4 6.5L21 6.9l-2.5 9.8zM6.6 20.3h10.8"/>',
  a: '<path d="M12 2.7c2 1.3 5.2 2.5 8 3v5c0 4.7-3.6 8.3-8 10.6-4.4-2.3-8-5.9-8-10.6v-5c2.8-.5 6-1.7 8-3Z"/><path d="m12 8 2.8 3.4-2.8 3.4-2.8-3.4Z" fill="currentColor" stroke="none"/>',
  e: '<path d="M5.6 15.2c-2 1.1-3.5-.1-3.5-2.3V7.7c0-2.7 2.2-3.6 5-2.5M18.4 15.2c2 1.1 3.5-.1 3.5-2.3V7.7c0-2.7-2.2-3.6-5-2.5M14.7 15.5c2-1 3-2.9 3-5.2v-2a5.7 5.7 0 0 0-11.4 0v2c0 2.3 1 4.2 3 5.2M9.3 12.3v5.5c0 4.4 6.9 4.4 6.9 0M14.7 12.3v3.2"/>',
  h: '<path d="M6 20.5c.4-3.3 2.2-5.9 5-8.5l-4 1.7a1.8 1.8 0 0 1-2.1-.5l-1.6-2L9 5.7l.2-3.2 4.1 2.1c5 1.2 7.1 5.2 6.6 10.1l-.7 5.8Z"/><circle cx="10.1" cy="8.4" r="1" fill="currentColor" stroke="none"/>',
  r: '<path d="M4.5 3.8H8v3.1h2.5V3.8h3v3.1H16V3.8h3.5v6l-2.9 2.1.9 5.4 1.7 1.5v1.7H4.8v-1.7l1.7-1.5.9-5.4-2.9-2.1Z"/><path d="M7.4 11.9h9.2"/>',
  c: '<path d="m6.4 15.9-1.3.5a1.7 1.7 0 0 1-2.2-.9l-.5-1.3a1.7 1.7 0 0 1 .8-2.1l15.6-8.3 2.8 6.6-7.1 2.6M16 5.5l2.4 5.9M3 20.4h7.5"/><circle cx="10.9" cy="16" r="4.4"/>',
  p: '<path d="M4.3 11C4.3 6.5 7.7 3 12 3s7.7 3.5 7.7 8v6.4l-5.6 3.5v-7.3l3-2.4H6.9l3 2.4v7.3l-5.6-3.5Z"/>',
};

const ui = {
  tutor: '<path d="m2 9 10-5 10 5-10 5-10-5Zm4 2v5c3 3.8 9 3.8 12 0v-5M22 9v7"/>',
  send: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
  undo: '<path d="m9 5-5.5 5.5L9 16m-5.5-5.5h10.8c4 0 6.2 2.3 6.2 6.1V19"/>',
  redo: '<path d="m15 5 5.5 5.5L15 16m5.5-5.5H9.7c-4 0-6.2 2.3-6.2 6.1V19"/>',
  settings: '<path d="M3 7h3.2m5.6 0H21M3 17h9.2m5.6 0H21"/><circle cx="9" cy="7" r="2.8"/><circle cx="15" cy="17" r="2.8"/>',
  layers: '<path d="m3.1 6.7 8.2-3.9a1.6 1.6 0 0 1 1.4 0l8.2 3.9a.7.7 0 0 1 0 1.2l-8.2 3.9a1.6 1.6 0 0 1-1.4 0L3.1 7.9a.7.7 0 0 1 0-1.2ZM2.9 12l8.4 4.1a1.6 1.6 0 0 0 1.4 0l8.4-4.1m-18.2 4.5 8.4 4.1a1.6 1.6 0 0 0 1.4 0l8.4-4.1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  color: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" stroke="none"/>',
  coordinates: '<path d="M4 3v17h17M4 7h3m-3 5h3m-3 4h3m2 4v-3m5 3v-3m5 3v-3"/><path d="M12 6h7v6h-7z"/>',
  hints: '<path d="M2.4 12C4 8.1 7.7 5 12 5s8 3.1 9.6 7c-1.6 3.9-5.3 7-9.6 7s-8-3.1-9.6-7Z"/><circle cx="12" cy="12" r="3"/>',
  sound: '<path d="M4 9h3l5-4.4v14.8L7 15H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Zm12.1-.3a5.5 5.5 0 0 1 0 6.6M19 5.7a9.5 9.5 0 0 1 0 12.6"/>',
  book: '<path d="M12 6.1c-2.4-1.7-5.2-2.2-8.3-1.8a1 1 0 0 0-.9 1v12a1 1 0 0 0 1.1 1c2.8-.3 5.8.2 8.1 1.7 2.3-1.5 5.3-2 8.1-1.7a1 1 0 0 0 1.1-1v-12a1 1 0 0 0-.9-1c-3.1-.4-5.9.1-8.3 1.8ZM12 6.1V20"/>',
  reset: '<path d="M3.8 9.1a8.5 8.5 0 1 1 .5 7.1M3.6 3.9v5.6h5.6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  cube: '<path d="M11 3a2 2 0 0 1 2 0l7 4a2 2 0 0 1 1 1.7v6.6a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4a2 2 0 0 1-1-1.7V8.7A2 2 0 0 1 4 7ZM3.4 7.5 12 12l8.6-4.5M12 12v9"/>',
  flat: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M3 12h18M12 3v18"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 8V6a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3v7a3 3 0 0 0 3 3h2"/>',
  sun: '<circle cx="12" cy="12" r="5.2"/><path d="M12 2v1.6M12 20.4V22M2 12h1.6M20.4 12H22M4.9 4.9 6 6m12 12 1.1 1.1M4.9 19.1 6 18M18 6l1.1-1.1"/>',
  moon: '<path d="M20.8 14.6A9 9 0 0 1 9.4 3.2a9 9 0 1 0 11.4 11.4Z"/>',
};

function svg(markup, weight) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + weight +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + markup + '</svg>';
}

export const icon = name => svg(ui[name], 1.66);
export const pieceIcon = type => svg(pieces[type], 1.63);

export const characters = {
  white: { k: '帥', a: '仕', e: '相', h: '傌', r: '俥', c: '炮', p: '兵' },
  black: { k: '將', a: '士', e: '象', h: '馬', r: '車', c: '砲', p: '卒' },
};

export function flatGrid() {
  const lines = ['M.5 .5H8.5V9.5H.5Z'];
  for (let y = 1.5; y < 9.5; y++) lines.push(`M.5 ${y}H8.5`);
  for (let x = 1.5; x < 8.5; x++) lines.push(`M${x} .5V4.5M${x} 5.5V9.5`);
  for (const y of [.5, 7.5]) lines.push(`M3.5 ${y}l2 2M5.5 ${y}l-2 2`);

  // The two outside files have inward-facing corner marks only.
  for (const y of [2.5, 3.5, 6.5, 7.5]) {
    const files = y === 2.5 || y === 7.5 ? [1.5, 7.5] : [.5, 2.5, 4.5, 6.5, 8.5];
    for (const x of files) {
      for (const dx of [-1, 1]) {
        if (x + dx < .5 || x + dx > 8.5) continue;
        for (const dy of [-1, 1]) {
          lines.push(`M${x} ${y}m${dx * .16} ${dy * .06}h${-dx * .1}v${dy * .1}`);
        }
      }
    }
  }
  return '<svg class="flat-grid" viewBox="0 0 9 10" preserveAspectRatio="none" aria-hidden="true" fill="none" stroke="currentColor">' +
    '<path vector-effect="non-scaling-stroke" stroke-width="1" d="' + lines.join('') + '"/></svg>';
}

// The same grid buttons drive both views. Flat replaces the projected
// meshes with vector pieces and leaves the game and input state alone.
export function createFlatScene(board, cells, pieceMarkup) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const trays = ['far', 'near'].map(position => {
    const row = document.createElement('div');
    row.className = 'flat-captures ' + position;
    row.setAttribute('aria-hidden', 'true');
    return row;
  });
  const trayContents = ['', ''];
  let current, drag, movement;

  function show() {
    board.classList.add('flat');
    board.insertAdjacentHTML('afterbegin', flatGrid());
    board.append(...trays);
  }

  function hide() {
    finish();
    cancelDrag();
    current = null;
    board.classList.remove('flat');
    board.querySelector('.flat-grid').remove();
    for (const tray of trays) tray.remove();
    for (const cell of cells) {
      cell.replaceChildren();
      delete cell.dataset.figure;
      cell.classList.remove('in-check', 'departed');
    }
  }

  function hit(x, y) {
    const cell = document.elementFromPoint(x, y)?.closest('.intersection');
    return cell ? Number(cell.dataset.visual) : -1;
  }

  function startDrag(index, x, y) {
    finish();
    const node = cells[index].firstElementChild;
    if (!node) return;
    drag = { node, x, y };
    node.classList.add('travelling');
  }

  function moveDrag(x, y) {
    if (drag) drag.node.style.translate = (x - drag.x) + 'px ' + (y - drag.y) + 'px';
  }

  function cancelDrag() {
    if (!drag) return;
    drag.node.style.removeProperty('translate');
    drag.node.classList.remove('travelling');
    drag = null;
  }

  function finish() {
    if (!movement) return;
    const { animation, transfer, node } = movement;
    movement = null;
    animation.finish();
    transfer?.finish();
    node.classList.remove('travelling');
  }

  function move(node, origin, captured, fast, computer) {
    const side = node.classList.contains('white') ? 'white' : 'black';
    const end = node.getBoundingClientRect();
    const dx = origin.left - end.left;
    const dy = origin.top - end.top;
    const distance = Math.hypot(dx, dy);
    const duration = distance < 3 ? 0 : fast ? 185 : (computer ? 510 : 225) + Math.min(160, distance * .44);
    const land = () => sound(captured ? 'hit' : 'place', side);
    if (reduced.matches || (!duration && !captured)) {
      land();
      return;
    }
    if (distance >= 3 && !fast) sound('slide', side, duration);
    node.classList.add('travelling');
    const animation = node.animate([
      { translate: dx + 'px ' + dy + 'px' }, { translate: '0 0' },
    ], { duration, easing: 'cubic-bezier(.32, 0, .22, 1)' });
    let transfer;
    if (captured && !fast) {
      const tray = trays[Number((captured.side === 'white') !== current.reversed)];
      const disc = tray.lastElementChild;
      const slot = disc.getBoundingClientRect();
      const x = end.x - slot.x + (end.width - slot.width) / 2;
      const y = end.y - slot.y + (end.height - slot.height) / 2;
      transfer = disc.animate([
        { translate: x + 'px ' + y + 'px', scale: end.width / slot.width },
        { translate: '0 0', scale: 1 },
      ], { duration: 690, easing: 'cubic-bezier(.21, .67, .24, 1)' });
      transfer.pause();
    }
    const settled = Promise.all([animation.finished, transfer?.finished]).then(() => {
      if (movement?.animation !== animation) return;
      movement = null;
      node.classList.remove('travelling');
      if (transfer) sound('rest', captured.side);
      else land();
    });
    movement = { node, animation, transfer, settled };
    if (!transfer) return;

    // Track the attacker's eased distance. A drop already touching the
    // victim hands off immediately, and the attacker keeps its original path.
    function handoff() {
      if (movement?.animation !== animation) return;
      const progress = animation.effect.getComputedTiming().progress ?? 0;
      if (animation.playState !== 'finished' && distance * (1 - progress) > end.width) {
        requestAnimationFrame(handoff);
        return;
      }
      land();
      transfer.play();
    }
    handoff();
  }

  function update(next) {
    const { state, reversed, chinese, mode, fast } = next;
    const visual = i => reversed ? 89 - i : i;
    const same = current && current.mode === mode && current.reversed === reversed && current.chinese === chinese;
    const previous = current?.state;
    const forward = same && state.ply === previous.ply + 1 && state.last;
    const back = same && state.ply === previous.ply - 1 && previous.last;
    const step = forward || back;
    const from = step && visual(forward ? step.from : step.to);
    const to = step && visual(forward ? step.to : step.from);
    const changed = !same || state.ply !== previous.ply;
    if (changed) finish();
    const origin = step && cells[from].firstElementChild?.getBoundingClientRect();
    if (changed) cancelDrag();

    state.board.forEach((piece, index) => {
      const cell = cells[visual(index)];
      const figure = piece ? piece.side + piece.type + chinese : '';
      if (cell.dataset.figure !== figure) {
        cell.dataset.figure = figure;
        cell.innerHTML = piece ? pieceMarkup(piece.type, piece.side) : '';
      }
      cell.classList.toggle('in-check', state.check && piece?.type === 'k' && piece.side === state.turn);
      cell.classList.toggle('departed', next.selected === null && state.last?.from === index);
    });
    if (!same || previous.captured !== state.captured) {
      const rows = ['', ''];
      for (const { side, type } of state.captured ?? []) {
        rows[Number((side === 'white') !== reversed)] += pieceMarkup(type, side);
      }
      // An online poll can replace the array mid-flight. Preserve the
      // animated disc if its tray still contains the same pieces.
      trays.forEach((tray, i) => {
        if (trayContents[i] === rows[i]) return;
        trayContents[i] = rows[i];
        tray.innerHTML = rows[i];
      });
    }
    current = next;
    const target = step && cells[to].firstElementChild;
    if (origin && target) {
      move(target, origin, forward && previous.board[step.to], fast || !!back, (mode === 'computer' || mode === 'tutor') && state.turn === 'white');
    }
  }

  return { show, hide, update, hit, startDrag, moveDrag, cancelDrag, whenSettled: () => movement?.settled };
}
