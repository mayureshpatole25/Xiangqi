import { coordinate, destinations, newGame, play } from './rules.js';
import { icon } from './art.js';
import { createScene } from './scene.js';
import { setSound } from './sound.js';

// Practice is a local two-player board. It never touches profiles, scores or rooms.
setSound(false);
const board = document.querySelector('#board');
const cells = Array.from({ length: 90 }, () => document.createElement('button'));
const scene = createScene(board, cells, [], { preview: true });
if (scene) practice();
else board.remove();

function practice() {
  const controls = document.querySelector('.controls');
  const status = document.querySelector('.status');
  const pieces = document.querySelector('#pieces');
  const angle = document.querySelector('#angle');
  const reset = document.querySelector('#reset');
  const names = { r: 'chariot', h: 'horse', e: 'elephant', a: 'advisor', k: 'general', c: 'cannon', p: 'soldier' };
  const side = { white: 'White', black: 'Black' };
  let state = newGame();
  let theme = 'wood';
  let chinese = false;
  let selected = null;
  let pointer;
  let opening;

  function render() {
    const turn = state.winner ?? state.turn;
    status.dataset.side = turn;
    status.textContent = side[turn] + (state.winner ? ' wins' : state.check ? ' in check' : ' to move');
    const targets = selected === null ? [] : destinations(state.board, state.turn, selected);
    cells.forEach((cell, i) => {
      const piece = state.board[i];
      cell.classList.toggle('available', !state.winner && piece?.side === state.turn);
      cell.classList.toggle('target', targets.includes(i));
      cell.classList.toggle('capture', !!piece && targets.includes(i));
      cell.setAttribute('aria-selected', selected === i);
      cell.setAttribute('aria-label', coordinate(i) + (piece ? ', ' + side[piece.side] + ' ' + names[piece.type] : ''));
    });
    scene.update({ state, selected, theme, chinese, mode: 'local', coordinates: false, reversed: false });
  }

  function choose(i) {
    if (state.winner) return;
    const next = selected === null ? null : play(state, selected, i);
    const own = state.board[i]?.side === state.turn;
    selected = own && selected !== i ? i : null;
    if (next) state = next;
    render();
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
    cell.addEventListener('focus', () => {
      clearTimeout(opening);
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
    if (!event.isPrimary || event.button !== 0) return;
    clearTimeout(opening);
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

  angle.innerHTML = icon('cube');
  reset.innerHTML = icon('reset');
  controls.addEventListener('click', event => {
    clearTimeout(opening);
    const button = event.target.closest('button');
    if (button === reset) {
      state = newGame();
      selected = null;
    } else if (button === pieces) {
      chinese = !chinese;
      pieces.setAttribute('aria-pressed', chinese);
    } else if (button === angle) {
      angle.setAttribute('aria-pressed', scene.view());
      return;
    } else if (button?.dataset.theme) {
      theme = button.dataset.theme;
      for (const option of controls.querySelectorAll('[data-theme]')) {
        option.setAttribute('aria-pressed', option === button);
      }
    } else return;
    render();
  });

  scene.show();
  render();
  new ResizeObserver((_, observer) => {
    if (!board.querySelector('canvas').width) return;
    observer.disconnect();
    document.querySelector('.stage img').hidden = true;
    controls.hidden = false;
  }).observe(board);

  // Play a central cannon opening and the horse's reply once, unless interrupted.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    opening = setTimeout(() => {
      state = play(state, 64, 67);
      render();
      opening = setTimeout(() => {
        state = play(state, 1, 20);
        render();
      }, 1500);
    }, 1600);
  }
}
