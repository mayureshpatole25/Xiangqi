import { coordinate, destinations, newGame, play } from './rules.js';
import { characters, createFlatScene, icon, pieceIcon } from './art.js';
import { words } from './words.js';
import { createScene } from './scene.js';
import { setSound } from './sound.js';

const guide = document.querySelector('#guide');
for (const entry of guide.querySelectorAll('[data-piece]')) {
  entry.insertAdjacentHTML('afterbegin', pieceIcon(entry.dataset.piece));
}
for (const trigger of document.querySelectorAll('.how')) {
  trigger.insertAdjacentHTML('afterbegin', icon('book'));
  trigger.addEventListener('click', () => {
    guide.showModal();
    guide.scrollTop = 0;
  });
}
guide.querySelector('button').innerHTML = icon('close');
guide.querySelector('button').addEventListener('click', () => guide.close());
guide.addEventListener('click', event => {
  if (event.target !== guide) return;
  const bounds = guide.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) guide.close();
});

// Practice is a local game against the computer. It never touches profiles, scores or rooms.
setSound(false);
const board = document.querySelector('#board');
const cells = Array.from({ length: 90 }, () => document.createElement('button'));
const realistic = createScene(board, cells, [], { preview: true });
practice();

function practice() {
  const controls = document.querySelector('.controls');
  const status = document.querySelector('.status');
  const playLinks = document.querySelectorAll('a[href="/xiangqi/play"]');
  const angle = document.querySelector('#angle');
  const reset = document.querySelector('#reset');
  let state = newGame();
  let style = realistic ? 'realistic' : 'flat';
  let language = 'en';
  let scene, battleKit;
  let requestedStyle = style;
  const flat = createFlatScene(board, cells, (type, side) => {
    const symbol = language === 'zh' ? '<span class="glyph">' + characters[side][type] + '</span>' : pieceIcon(type);
    return '<span class="piece ' + side + '">' + symbol + '</span>';
  });
  let selected = null;
  let pointer;
  let opponent;

  function render() {
    const turn = state.winner ?? state.turn;
    const chinese = language === 'zh';
    const text = words[language];
    board.lang = status.lang = chinese ? 'zh-Hant' : 'en';
    board.setAttribute('aria-label', text.board);
    status.dataset.side = turn;
    status.textContent = state.winner ? (state.winner === 'white' ? text.won : text.lost)
      : turn === 'black' ? text.thinking
      : text.yourTurn + ' · ' + (state.check ? text.check : text.medium);
    const targets = selected === null ? [] : destinations(state.board, state.turn, selected);
    cells.forEach((cell, i) => {
      const piece = state.board[i];
      cell.classList.toggle('available', !state.winner && state.turn === 'white' && piece?.side === 'white');
      cell.classList.toggle('target', targets.includes(i));
      cell.classList.toggle('capture', !!piece && targets.includes(i));
      cell.setAttribute('aria-selected', selected === i);
      const name = piece && (chinese ? characters[piece.side][piece.type] : text.names[piece.type]);
      cell.setAttribute('aria-label', coordinate(i) + (piece ? ', ' + text[piece.side] + ' ' + name : ''));
    });
    scene.update({ state, selected, theme: 'wood', chinese, mode: 'computer', coordinates: false,
      reversed: false, kit: style === 'battle' ? battleKit : null });
  }

  function computerTurn() {
    const position = state;
    const reply = async move => {
      if (position !== state) return;
      opponent?.terminate();
      opponent = null;
      await scene.whenSettled();
      await new Promise(resolve => setTimeout(resolve, 320));
      if (position !== state) return; // Reset during a move or a Battle capture.
      const next = move && play(position, move.from, move.to);
      if (!next) {
        status.textContent = language === 'zh' ? '電腦無法回應，請重設棋局。' : 'Computer unavailable. Reset to try again.';
        return;
      }
      state = next;
      render();
    };
    try {
      opponent = new Worker(new URL('./computer.js', import.meta.url), { type: 'module' });
      opponent.onmessage = event => reply(event.data);
      opponent.onerror = () => reply(null);
      opponent.postMessage({ board: position.board, turn: 'black', difficulty: 'medium' });
    } catch {
      void reply(null);
    }
  }

  function choose(i) {
    if (state.winner || state.turn !== 'white' || scene.attacking?.()) return;
    const next = selected === null ? null : play(state, selected, i);
    const own = state.board[i]?.side === state.turn;
    selected = own && selected !== i ? i : null;
    if (next) state = next;
    render();
    if (next && !next.winner) computerTurn();
  }

  for (let i = 0; i < 90; i += 9) {
    const row = document.createElement('div');
    row.setAttribute('role', 'row');
    row.append(...cells.slice(i, i + 9));
    board.append(row);
  }
  cells.forEach((cell, i) => {
    cell.tabIndex = i === 64 ? 0 : -1;
    cell.setAttribute('role', 'gridcell');
    cell.className = 'intersection';
    cell.dataset.visual = i;
    cell.addEventListener('focus', () => {
      board.querySelector('[tabindex="0"]').tabIndex = -1;
      cell.tabIndex = 0;
    });
    cell.addEventListener('keydown', event => {
      if (event.key === 'Escape') { selected = null; render(); return; }
      const delta = { ArrowDown: 9, ArrowUp: -9, ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!delta) return;
      event.preventDefault();
      if (Math.abs(delta) === 9 || Math.floor((i + delta) / 9) === Math.floor(i / 9)) cells[i + delta]?.focus();
    });
    cell.addEventListener('click', event => {
      if (event.detail === 0) choose(i); // Keyboard and assistive technology.
    });
  });

  board.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || scene.attacking?.()) return;
    const { clientX: x, clientY: y, pointerId: id } = event;
    pointer = { id, x, y, index: scene.hit(x, y) };
    board.setPointerCapture(id);
  });
  board.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer?.id) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.drag && Math.hypot(dx, dy) < 5) return;
    pointer.drag = true;
    if (scene === flat) return;
    scene.orbit(dx, dy);
    angle.setAttribute('aria-pressed', false);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  board.addEventListener('pointerup', event => {
    if (event.pointerId !== pointer?.id) return;
    if (!pointer.drag) choose(pointer.index);
    pointer = null;
  });
  board.addEventListener('pointercancel', () => { pointer = null; });

  function applyChoices() {
    const next = style === 'flat' ? flat : realistic;
    if (next !== scene) {
      pointer = null;
      scene?.hide();
      scene = next;
      scene.show();
    }
    for (const option of controls.querySelectorAll('[data-style], [data-language]')) {
      const { style: set, language: lang } = option.dataset;
      option.setAttribute('aria-pressed', set === style || lang === language);
      option.disabled = !realistic && !!set && set !== 'flat';
    }
    angle.disabled = scene === flat;
    render();
  }

  angle.innerHTML = icon('cube');
  reset.innerHTML = icon('reset');
  controls.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button === reset) {
      opponent?.terminate();
      opponent = null;
      state = newGame();
      selected = null;
      render();
      return;
    }
    if (button === angle) {
      angle.setAttribute('aria-pressed', scene.view());
      return;
    }
    if (button.dataset.style) {
      requestedStyle = button.dataset.style;
      if (requestedStyle === 'battle' && !battleKit) {
        button.setAttribute('aria-busy', 'true');
        try {
          battleKit = await import('./battle.js');
        } catch {
          if (requestedStyle === 'battle') status.textContent = words[language].network;
          return;
        } finally {
          button.removeAttribute('aria-busy');
        }
        if (requestedStyle !== 'battle') return;
      }
      style = requestedStyle;
    } else if (button.dataset.language) {
      language = button.dataset.language;
    }
    applyChoices();
    // Carry an explicit choice into play without replacing the player's saved defaults.
    for (const link of playLinks) link.href = '/xiangqi/play?set=' + style + '&lang=' + language;
  });

  applyChoices();
  document.querySelector('.stage img').hidden = true;
  controls.hidden = false;
}
