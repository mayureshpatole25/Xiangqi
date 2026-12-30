import { coordinate, destinations, isLegal, moves, newGame, play } from './rules.js';
import { characters, icon, pieceIcon, createFlatScene } from './art.js';
import { words } from './words.js';
import { createScene } from './scene.js';
import { setSound } from './sound.js';
import { createTutor } from './tutor.js';

import { setupProfile } from './profile.js';
import { resultEntry } from './record.js';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const read = (storage, key) => {
  try { return storage.getItem(key); } catch { return null; }
};
const store = (storage, key, value) => {
  try { storage.setItem(key, value); } catch { /* Preferences still apply to this tab. */ }
};
// Keep old room invites and Battle bookmarks on the board when the query is cleared.
if (/^\/xiangqi\/?$/.test(location.pathname)) {
  history.replaceState(null, '', '/xiangqi/play' + location.search + location.hash);
}
const prefs = { appearance: 'dark', boardStyle: 'realistic', language: 'en', theme: 'wood', coordinates: null, hints: true, history: true, sound: true, difficulty: 'medium' };
try {
  const saved = JSON.parse(read(localStorage, 'xiangqi-preferences')) ?? {};
  if (!saved.woodEdition) saved.theme = 'wood';
  for (const [key, allowed] of Object.entries({
    appearance: ['dark', 'light'], boardStyle: ['realistic', 'flat', 'battle'], language: ['en', 'zh'], theme: ['wood', 'mono', 'clay', 'steel'], coordinates: [true, false], hints: [true, false], history: [true, false],
    sound: [true, false], difficulty: ['easy', 'medium', 'hard'],
  })) if (allowed.includes(saved[key])) prefs[key] = saved[key];
} catch { /* Use default preferences. */ }

let savedSet = prefs.boardStyle;
let savedLanguage = prefs.language;
const launch = new URLSearchParams(location.search);
if (['realistic', 'flat', 'battle'].includes(launch.get('set'))) prefs.boardStyle = launch.get('set');
if (['en', 'zh'].includes(launch.get('lang'))) prefs.language = launch.get('lang');
let battleKit;
const loadBattle = async () => { battleKit ??= await import('./battle.js'); };
if (prefs.boardStyle === 'battle') {
  try { await loadBattle(); } catch { prefs.boardStyle = 'realistic'; }
}

let player = read(sessionStorage, 'xiangqi-player');
if (!/^[a-f0-9]{32}$/.test(player ?? '')) {
  player = Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('');
  store(sessionStorage, 'xiangqi-player', player);
}
const invite = new URL(location.href).searchParams.get('room')?.toUpperCase() ?? '';
const lobby = $('#lobby');
const roomCode = $('#room-code');
if (/^[A-Z2-9]{5}$/.test(invite)) roomCode.value = invite;
let online = {};
let onlineActive = read(sessionStorage, 'xiangqi-active') === 'yes';
let mode = onlineActive ? 'online' : 'local';
let busy = false;
let polling = false;
let mutation = 0;
let status = '';
let selected = null;
let gridFocus = 54;
let computerTask;
let review;
const announced = new Set();
let confirmAction;
function newTimeline() {
  const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), v => v.toString(16).padStart(8, '0')).join('');
  return { states: [newGame()], cursor: 0, id };
}
const offline = { local: newTimeline(), computer: newTimeline(), tutor: newTimeline() };
const automated = () => mode === 'computer' || mode === 'tutor';
function currentPosition(timeline) {
  return timeline.states[timeline.cursor];
}

function record(timeline, next) {
  if (!next) return;
  timeline.states.length = timeline.cursor + 1;
  timeline.result = null;
  timeline.states.push(next);
  timeline.cursor++;
}
const idle = newGame();
const board = $('#board');
const t = key => words[prefs.language][key] ?? key;
const profile = setupProfile(t, () => {
  if (onlineActive && !busy) void act('profile');
});
function updateScore() {
  const local = offline[mode];
  profile.render(mode, mode === 'local' && local.states.length === 1);
  if (!local) return;
  const state = currentPosition(local);
  if (state.winner) {
    local.result ??= resultEntry(local.id, mode, state, mode === 'local' ? profile.side : 'white', prefs.difficulty);
    if (!local.counted) profile.save(local.id, local.result);
  } else if (local.counted) profile.save(local.id, null);
  local.counted = Boolean(state.winner);
}

const game = () => mode === 'online' ? online.game ?? idle : currentPosition(offline[mode]);
const rotated = () => mode === 'online' && online.side === 'black';
const showCoordinates = () => prefs.coordinates ?? (mode === 'tutor');
const pointAt = i => rotated() ? 89 - i : i;
const canMove = () => !review && !game().winner && (mode === 'local' ||
  (automated() && game().turn === 'white') ||
  (mode === 'online' && online.ready && online.side === game().turn && !busy));

const cells = [];
for (let row = 0; row < 10; row++) {
  const gridRow = document.createElement('div');
  gridRow.setAttribute('role', 'row');
  gridRow.className = 'grid-row';
  for (let col = 0; col < 9; col++) {
    const cell = document.createElement('button');
    cell.setAttribute('role', 'gridcell');
    cell.className = 'intersection';
    cell.dataset.visual = cells.length;
    gridRow.append(cell);
    cells.push(cell);
  }
  board.append(gridRow);
}
// Label the axes in game coordinates, including when Black sits at the bottom.
const axes = document.createElement('div');
axes.className = 'axes';
axes.setAttribute('aria-hidden', 'true');
const labels = Array.from({ length: 19 }, (_, i) => {
  const label = document.createElement('span');
  label.className = i < 9 ? 'file' : 'rank';
  label.style.setProperty('--step', (i < 9 ? i : i - 9) + .5);
  axes.append(label);
  return label;
});
board.append(axes);

function renderCoordinates() {
  axes.hidden = !showCoordinates();
  if (axes.hidden) return;
  const orientation = rotated() ? 'black' : 'white';
  if (axes.dataset.side === orientation) return;
  axes.dataset.side = orientation;
  labels.forEach((label, i) => {
    const square = coordinate(pointAt(i < 9 ? i : (i - 9) * 9));
    label.textContent = i < 9 ? square[0] : square.slice(1);
  });
}

let scene;
let realistic;
let flat;
let guided = null;
const tutor = createTutor(move => {
  if (mode !== 'tutor' || !canMove() || scene.attacking?.()) return;
  guided = move;
  selected = move?.from ?? null;
  showKeyboardPoint(null);
  if (move) focusPoint(move.from);
  renderBoard();
});

function clearGuide() {
  guided = null;
  tutor.clearPreview();
}

function updateTutor() {
  const timeline = review ? { states:review.states, cursor:review.index } : offline.tutor;
  tutor.update(mode === 'tutor' ? timeline : null, prefs.language, scene.whenSettled());
}

function applyBoardStyle() {
  if (prefs.boardStyle !== 'flat' && realistic === undefined) {
    realistic = createScene(board, cells, labels);
    if (!realistic) {
      prefs.boardStyle = 'flat';
      $('[data-value="realistic"]').disabled = $('[data-value="battle"]').disabled = true;
    }
  }
  if (prefs.boardStyle === 'flat') flat ??= createFlatScene(board, cells, pieceMarkup);
  const battle = prefs.boardStyle === 'battle';
  document.documentElement.toggleAttribute('data-battle', battle);
  $('.swatches').closest('.setting').hidden = battle;
  const next = prefs.boardStyle === 'flat' ? flat : realistic;
  if (scene === next) return;
  gesture = null;
  touches.clear();
  scene?.hide();
  scene = next;
  scene.show();
  $('#view').hidden = scene === flat;
}

function pieceMarkup(type, side) {
  return '<span class="piece ' + side + '">' +
    (prefs.language === 'zh' ? '<span class="glyph">' + characters[side][type] + '</span>' : pieceIcon(type)) + '</span>';
}

const winner = $('#winner');
let resultRevision = 0;

async function showResult(side) {
  const revision = ++resultRevision;
  if (!side || review) {
    if (!side && !review) {
      $('#result-dialog').close();
      announced.delete(mode === 'online' ? online.gameId : offline[mode].id);
    }
    winner.hidden = true;
    winner.textContent = '';
    return;
  }
  // Undo or switching games can interrupt the final move.
  await scene.whenSettled();
  if (revision !== resultRevision) return;
  winner.textContent = t(side) + (prefs.language === 'zh' ? '' : ' ') + t('wins');
  winner.hidden = false;
  const id = mode === 'online' ? online.gameId : offline[mode].id;
  if (id && !announced.has(id) && !(mode === 'online' && online.offer) && !$('#new-dialog').open) {
    announced.add(id);
    $('#result-title').textContent = winner.textContent;
    $('#result-dialog').showModal();
  }
}

function renderBoard(state = game(), fast = false) {
  const targets = guided ? [guided.to] : prefs.hints && selected !== null ? destinations(state.board, state.turn, selected) : [];
  board.classList.toggle('interactive', canMove());
  cells.forEach((cell, visual) => {
    const index = pointAt(visual);
    const piece = state.board[index];
    const active = selected === index;
    const destination = targets.includes(index);
    cell.dataset.point = index;
    cell.classList.toggle('selected', active);
    cell.classList.toggle('occupied', Boolean(piece));
    cell.classList.toggle('target', destination);
    cell.classList.toggle('arrived', state.last?.to === index);
    cell.tabIndex = gridFocus === visual ? 0 : -1;
    cell.setAttribute('aria-selected', String(active));
    cell.setAttribute('aria-label', (piece ? t(piece.side) + ' ' + t('names')[piece.type] : t('empty')) +
      ', ' + coordinate(index) + (destination ? ', ' + t('legal') : ''));
  });
  renderCoordinates();
  scene.update({ state, coordinates: showCoordinates(), reversed: rotated(), selected, theme: prefs.theme, chinese: prefs.language === 'zh', mode, fast,
    kit: prefs.boardStyle === 'battle' ? battleKit : null });
  void showResult(state.winner);
}

function turnLabel(state) {
  if (state.winner) {
    const result = mode === 'local' ? t(state.winner) + ' ' + t('wins')
      : t(state.winner === (mode === 'online' ? online.side : 'white') ? 'won' : 'lost');
    return result + ' · ' + t(state.reason);
  }
  if (mode === 'online') {
    if (online.queued) return t('search');
    if (!online.ready) return t('waiting');
    if (!online.present) return t('reconnect');
  }
  if (state.check) return t(state.turn) + ' · ' + t('check');
  if (mode === 'local') return t(state.turn + 'Move');
  if (automated()) return t(computerTask ? 'thinking' : 'yourTurn');
  return t(state.turn === online.side ? 'yourTurn' : 'theirTurn');
}

function renderHistory() {
  const connected = mode === 'online';
  const timeline = offline[mode];
  const offer = connected ? online.offer : null;
  $('#history-controls').hidden = !prefs.history || (connected && !online.ready);
  const canUndo = connected ? online.canUndo : timeline.cursor > 0;
  const canRedo = connected ? online.canRedo : timeline.cursor + 1 < timeline.states.length;
  $('#undo').disabled = busy || (review ? review.index <= 0 : !canUndo);
  $('#redo').disabled = busy || (review ? review.index >= review.states.length-1 : !canRedo);
  $('#review-controls').hidden = !review;
  if (review) $('#review-position').textContent = review.states[review.index].ply + ' / ' + review.states.at(-1).ply;
  const dialog = $('#offer');
  if (!offer) {
    if (dialog.open) dialog.close();
    return;
  }
  $('#offer-title').textContent = offer.mine ? t('waiting') : t('incoming').replace('#',offer.target);
  $('#accept').hidden = offer.mine;
  $('#accept').textContent = t('accept');
  $('#decline').disabled = $('#accept').disabled = busy;
  if (!dialog.open) dialog.showModal();
}

// A review cursor is deliberately separate from the live game and its
// persisted result. Network changes supersede a stale review immediately.
function beginReview() {
  if (mode !== 'online') {
    const { states, cursor } = offline[mode];
    return { states, index: cursor, live: cursor };
  }
  const history = online.timeline;
  if (!history) return null;
  const states = [history.start ?? newGame()];
  for (const [from,to] of history.moves) {
    const next = play(states.at(-1), from, to);
    if (!next) return null;
    states.push(next);
  }
  const live = history.cursor - states[0].ply;
  if (!states[live] || history.cursor !== online.game.ply) return null;
  return { states, live, index: live, revision: online.revision };
}

function stepHistory(action) {
  if (!prefs.history || busy || $('#' + action).disabled || $('dialog[open]')) return;
  const next = review ?? beginReview();
  if (!next) return;
  const index = next.index + (action === 'undo' ? -1 : 1);
  if (!next.states[index]) return;
  stopComputer();
  gesture = selected = null;
  clearGuide();
  showKeyboardPoint(null);
  review = next;
  review.index = index;
  if (index === review.live) return cancelReview();
  render();
}

function cancelReview() {
  if (!review) return;
  review = null;
  renderBoard(game(),true);
  updateTutor();
  if (automated()) void computerTurn();
  renderControls();
}

function restoreReview() {
  if (!review || busy || $('dialog[open]')) return;
  const point = review;
  const onlineGame = mode === 'online';
  const target = point.states[point.index].ply;
  ask(onlineGame ? 'request' : 'restore', () => {
    if (point !== review) return;
    if (onlineGame) {
      const action = point.index < point.live ? 'undo' : 'redo';
      cancelReview();
      void act(action, { revision: point.revision, target });
    } else {
      offline[mode].cursor = point.index;
      review = null;
      render();
    }
  }, target);
}

$('#restore').onclick = restoreReview;
$('#cancel-review').onclick = cancelReview;
window.addEventListener('keydown', event => {
  if ($('dialog[open]') || event.target.matches('input,textarea') || event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.key === '[' || event.key === ']') stepHistory(event.key === '[' ? 'undo' : 'redo');
  else if (review && event.key === 'Escape') cancelReview();
  else if (review && event.key === 'Enter' && !event.target.closest('#review-controls')) restoreReview();
  else return;
  event.preventDefault();
}, true);

// Standard gamepad mapping. Edge detection prevents a held trigger or
// confirm button from traversing the entire line or accepting a dialog.
const pads = new Map();
function pollGamepads() {
  for (const pad of navigator.getGamepads()) {
    if (!pad || pad.mapping !== 'standard') continue;
    const old = pads.get(pad.index) ?? [];
    const keys = pad.buttons.map((button,i) => button.value > (old[i] ? .32 : .62));
    pads.set(pad.index, keys);
    if (document.hidden || !document.hasFocus()) continue;
    const down = key => keys[key] && !old[key];
    if ($('#confirm-dialog').open && review) {
      if (down(0)) $('#confirm-action').click();
      else if (down(1)) $('#confirm-dialog').close();
    } else if (!$('dialog[open]')) {
      if (down(6)) stepHistory('undo');
      else if (down(7)) stepHistory('redo');
      else if (review && down(0)) restoreReview();
      else if (review && down(1)) cancelReview();
    }
  }
  if (pads.size) requestAnimationFrame(pollGamepads);
}
window.addEventListener('gamepadconnected', ({gamepad})=>{
  if (gamepad.mapping !== 'standard') return;
  const start = !pads.size;
  pads.set(gamepad.index, gamepad.buttons.map(b=>b.pressed));
  if (start) requestAnimationFrame(pollGamepads);
});
window.addEventListener('gamepaddisconnected', ({gamepad})=>pads.delete(gamepad.index));

function renderControls() {
  updateScore();
  renderHistory();
  const state = game();
  $('#turn').textContent = turnLabel(state);
  $('#coordinates').setAttribute('aria-checked', String(showCoordinates()));
  $('#reset').disabled = busy;
  $('#room').hidden = mode !== 'online';
  $('#room').innerHTML = (online.kind === 'private' ? online.room : t(online.queued ? 'online' : 'match')) + icon('down');
  $('#difficulty').hidden = !automated();
  $('#difficulty').innerHTML = t(prefs.difficulty) + icon('down');
  $('#difficulty').setAttribute('aria-label', t('difficulty') + ' · ' + t(prefs.difficulty));
  for (const button of all('[data-mode]')) {
    button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    button.disabled = busy;
  }
  for (const button of all('[data-level]')) {
    button.setAttribute('aria-pressed', String(button.dataset.level === prefs.difficulty));
  }
  $('#entry').hidden = Boolean(online.queued || online.room);
  $('#queue').hidden = !online.queued;
  $('#session').hidden = !online.room;
  $('#opponent').hidden = !online.opponent;
  $('#opponent').textContent = online.opponent ?? '';
  $('#invitation').hidden = online.kind !== 'private';
  $('#online-title').textContent = t(online.room && !online.ready ? 'waiting' : 'online');
  $('#room-id').textContent = online.room || '';
  roomCode.placeholder = t('code');
  for (const control of all('#lobby button, #lobby input')) control.disabled = busy;
}

function message(key) {
  status = key;
  $('#status').textContent = '';
  $('#lobby-status').textContent = '';
  const target = lobby.open ? $('#lobby-status') : $('#status');
  target.textContent = key ? t(key) : '';
  if (key === 'shareFallback' && online.room) {
    const field = document.createElement('input');
    field.readOnly = true;
    field.value = inviteLink();
    field.setAttribute('aria-label', t('copy'));
    target.append(field);
    field.focus();
    field.select();
  }
}

function render() {
  renderBoard(review ? review.states[review.index] : game(), Boolean(review));
  updateTutor();
  if (automated() && !review) void computerTurn();
  renderControls();
}

function applyPreferences() {
  clearGuide();
  applyBoardStyle();
  setSound(prefs.sound);
  document.documentElement.lang = prefs.language === 'zh' ? 'zh-Hant' : 'en';
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.dataset.appearance = prefs.appearance;
  const dark = prefs.appearance === 'dark';
  $('meta[name="theme-color"]').content = dark ? '#141414' : '#eeede9';
  const appearance = $('#appearance');
  appearance.dataset.label = dark ? 'lightMode' : 'darkMode';
  appearance.innerHTML = icon(dark ? 'sun' : 'moon');
  document.title = t('brand') + ' — ' + t('title');
  all('[data-word]').forEach(element => { element.textContent = t(element.dataset.word); });
  all('[data-label]').forEach(element => element.setAttribute('aria-label', t(element.dataset.label)));
  for (const button of all('.tools button, .swatches button')) button.title = button.getAttribute('aria-label');
  all('[data-pref]').forEach(button => button.setAttribute('aria-pressed', String(prefs[button.dataset.pref] === button.dataset.value)));
  for (const key of ['hints', 'history', 'sound']) {
    $('#' + key).setAttribute('aria-checked', String(prefs[key]));
  }
  $('#guide-pieces').innerHTML = Object.entries(t('names')).map(([piece, name]) => '<div class="guide-piece">' +
    pieceMarkup(piece, 'white') + '<div><h3>' + name + '</h3><p>' + t('rules')[piece] + '</p></div></div>').join('');
  message(status);
  render();
}

function savePreferences() {
  applyPreferences();
  store(localStorage, 'xiangqi-preferences', JSON.stringify({ ...prefs, boardStyle: savedSet, language: savedLanguage, woodEdition: true }));
}

function stopComputer() {
  computerTask?.worker?.terminate();
  computerTask = undefined;
}

async function computerTurn() {
  const timeline = offline[mode];
  const state = currentPosition(timeline);
  if (state.turn !== 'black' || state.winner || computerTask) return;
  const task = {};
  computerTask = task;
  const reply = new Promise(resolve => {
    try {
      task.worker = new Worker(new URL('./computer.js', import.meta.url), { type: 'module' });
      task.worker.onmessage = event => resolve(event.data);
      task.worker.onerror = () => resolve(null);
      task.worker.postMessage({ board: state.board, turn: state.turn, difficulty: prefs.difficulty });
    } catch {
      resolve(null);
    }
  });

  // Search during the player's move, then leave the settled position visible.
  await scene.whenSettled();
  if (computerTask !== task) return;
  await new Promise(resolve => setTimeout(resolve, 200));
  if (computerTask !== task) return;
  const result = await reply;
  if (computerTask !== task) return;
  stopComputer();
  const move = result ?? moves(state.board, state.turn).next().value;
  if (move) record(timeline, play(state, move.from, move.to));
  render();
}

function setMode(next) {
  if (mode === next) return;
  if (automated()) stopComputer();
  clearGuide();
  mode = next;
  selected = null;
  message('');
  render();
}

function ask(title, action, target = '') {
  $('#confirm-title').textContent = t(title + 'Confirm').replace('#',target);
  $('#confirm-action').textContent = t(title);
  confirmAction = action;
  $('#confirm-dialog').showModal();
}

function applyOnline(next, fromPoll) {
  const changed = next.room !== online.room || next.revision !== online.revision;
  const snapshot = next.finished ?? next;
  if (snapshot.gameId && snapshot.game && (changed || next.finished || snapshot.finishedAt !== online.finishedAt)) {
    const id = snapshot.gameId + '-' + snapshot.side;
    profile.save(id, resultEntry(id, 'online', snapshot.game, snapshot.side, '', snapshot.opponent, snapshot.finishedAt));
  }
  const displayChanged = changed || next.opponent !== online.opponent || next.present !== online.present || next.queued !== online.queued;
  const matched = !online.ready && next.ready;
  if (review && ((mode === 'online' && changed) || matched)) {
    review = null;
    $('#confirm-dialog').close();
  }
  const expired = onlineActive && !next.room && !next.queued && fromPoll;
  if (changed && mode === 'online') selected = null;
  online = next;
  onlineActive = Boolean(next.room || next.queued);
  store(sessionStorage, 'xiangqi-active', onlineActive ? 'yes' : 'no');
  if (onlineActive && (!fromPoll || matched)) setMode('online');
  if (!onlineActive && mode === 'online') setMode('local');
  if (matched) {
    lobby.close();
    $('#settings-dialog').close();
    message('');
  }
  if (expired) message('expired');
  if (displayChanged || !fromPoll) render();
}

async function api(action, body) {
  const headers = { 'x-player': player };
  const options = { headers, signal: AbortSignal.timeout(7000) };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.method = 'POST';
    options.body = JSON.stringify({ ...body, username: profile.username });
  }
  const response = await fetch(new URL('./api/' + action, import.meta.url), options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'network');
  return data;
}

async function poll() {
  if (!onlineActive || polling || busy || document.hidden) return;
  polling = true;
  const revision = mutation;
  try {
    const data = await api('session');
    if (revision !== mutation || busy) return;
    if (status === 'network') message('');
    applyOnline(data, true);
  } catch {
    if (revision === mutation && mode === 'online') message('network');
  } finally {
    polling = false;
  }
}

async function act(action, body = {}) {
  if (busy) return;
  busy = true;
  mutation++;
  message('');
  renderControls();
  try {
    const data = await api(action, body);
    if (data.room) {
      roomCode.value = '';
      if (location.search) history.replaceState(null, '', location.pathname);
    }
    applyOnline(data, action === 'profile');
  } catch (error) {
    const key = error.message;
    message(Object.hasOwn(words[prefs.language], key) ? key : 'network');
    if (action === 'move') scene.cancelDrag();
    else {
      try {
        const current = await api('session');
        if (current.room || current.queued) {
          applyOnline(current, false);
          if (status === 'network') message('');
        }
      } catch { /* Keep the connection error. */ }
    }
  } finally {
    busy = false;
    render();
  }
}

function inviteLink() {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('room', online.room);
  return url.href;
}

async function copyInvite() {
  try {
    await navigator.clipboard.writeText(inviteLink());
    message('copied');
  } catch {
    message('shareFallback');
  }
}

function choosePoint(point) {
  if (!canMove() || scene.attacking?.()) return;
  const state = game();
  if (state.board[point]?.side === state.turn) {
    clearGuide();
    selected = selected === point ? null : point;
    renderBoard();
    return;
  }
  if (selected === null) return;
  const next = play(state, selected, point);
  if (!next) return;
  clearGuide();
  const from = selected;
  selected = null;
  showKeyboardPoint(null);
  if (mode === 'online') void act('move', { from, to: point, revision: online.revision });
  else {
    record(offline[mode], next);
    render();
  }
}

function focusPoint(index) {
  cells[gridFocus].tabIndex = -1;
  gridFocus = index;
  cells[index].tabIndex = 0;
}

// Roving tab order is also used by pointer input. Only keyboard focus
// should raise the piece under the cursor.
let keyboardPoint = null;
function showKeyboardPoint(index) {
  if (keyboardPoint === index) return;
  cells[keyboardPoint]?.classList.remove('keyboard-point');
  keyboardPoint = index;
  cells[index]?.classList.add('keyboard-point');
  scene.focusPiece?.(index);
}

board.addEventListener('focusin', event => {
  const cell = event.target.closest('.intersection');
  if (cell?.matches(':focus-visible')) showKeyboardPoint(Number(cell.dataset.visual));
});
board.addEventListener('focusout', event => {
  if (!board.contains(event.relatedTarget)) showKeyboardPoint(null);
});
document.addEventListener('pointerdown', () => showKeyboardPoint(null), true);

let gesture;
const touches = new Map();

function pinchDistance() {
  const [a, b] = touches.values();
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function pick(event) {
  return scene.hit(event.clientX, event.clientY);
}

board.addEventListener('pointerdown', event => {
  if (review || scene.attacking?.()) return;
  if (event.pointerType === 'touch') {
    board.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, event);
    if (touches.size > 1) {
      if (gesture?.moving && gesture.source) {
        scene.cancelDrag();
        selected = null;
        renderBoard();
      }
      gesture = null;
      return;
    }
  }
  if (!event.isPrimary || event.button !== 0) return;
  const index = pick(event);
  const source = index >= 0 && canMove() && game().board[pointAt(index)]?.side === game().turn;
  gesture = { x: event.clientX, y: event.clientY, index, source, moving: false };
  if (!touches.has(event.pointerId)) board.setPointerCapture(event.pointerId);
});

board.addEventListener('pointermove', event => {
  if (touches.has(event.pointerId)) {
    const previous = touches.size === 2 ? pinchDistance() : 0;
    touches.set(event.pointerId, event);
    if (touches.size > 1) {
      const distance = touches.size === 2 ? pinchDistance() : 0;
      if (previous > 0 && distance > 0) {
        const [a, b] = touches.values();
        scene.zoomBy?.(distance / previous, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      }
      return;
    }
  }
  if (!gesture || !event.isPrimary) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (!gesture.moving && Math.hypot(dx, dy) < 8) return;
  if (!gesture.moving && gesture.source) {
    clearGuide();
    scene.startDrag(gesture.index, gesture.x, gesture.y);
    selected = pointAt(gesture.index);
    renderBoard();
  }
  gesture.moving = true;
  if (gesture.source) scene.moveDrag(event.clientX, event.clientY);
  else if (scene.orbit) {
    scene.orbit(dx, dy);
    $('#view').innerHTML = icon('cube');
  }
  gesture.x = event.clientX;
  gesture.y = event.clientY;
});

board.addEventListener('pointercancel', event => {
  touches.delete(event.pointerId);
  scene.cancelDrag();
  gesture = null;
});
board.addEventListener('lostpointercapture', event => {
  if (event.target === board && touches.delete(event.pointerId)) {
    scene.cancelDrag();
    gesture = null;
  }
});
board.addEventListener('pointerup', event => {
  touches.delete(event.pointerId);
  if (!gesture || !event.isPrimary) return;
  const { moving, source, index } = gesture;
  gesture = null;
  if (moving && !source) return;
  const destination = moving ? pick(event) : index;
  if (moving && (destination < 0 || !isLegal(game().board, game().turn, pointAt(index), pointAt(destination)))) {
    scene.cancelDrag();
    return;
  }
  if (destination < 0) return;
  focusPoint(destination);
  choosePoint(pointAt(destination));
});

board.addEventListener('click', event => {
  if (event.detail || review) return;
  const cell = event.target.closest('.intersection');
  if (cell) {
    showKeyboardPoint(Number(cell.dataset.visual));
    choosePoint(Number(cell.dataset.point));
  }
});
board.addEventListener('keydown', event => {
  const cell = event.target.closest('.intersection');
  if (!cell || review) return;
  if (event.key === 'Escape' && selected !== null) {
    clearGuide();
    selected = null;
    renderBoard();
    return;
  }
  const index = Number(cell.dataset.visual);
  const directions = { ArrowLeft: index % 9 ? -1 : 0, ArrowRight: index % 9 < 8 ? 1 : 0, ArrowUp: -9, ArrowDown: 9 };
  if (!Object.hasOwn(directions, event.key)) return;
  event.preventDefault();
  const next = index + directions[event.key];
  if (next < 0 || next >= cells.length) return;
  focusPoint(next);
  cells[next].focus({ preventScroll: true });
  showKeyboardPoint(next);
});

function openLobby() {
  message('');
  renderControls();
  lobby.showModal();
  if (roomCode.value && !onlineActive) $('#join-button').focus();
}

all('[data-mode]').forEach(button => button.addEventListener('click', () => {
  const next = button.dataset.mode;
  if (next === 'online' && (!onlineActive || mode === 'online')) openLobby();
  else setMode(next);
}));
let choiceRevision = 0;
all('[data-pref]').forEach(button => button.addEventListener('click', async () => {
  const { pref, value } = button.dataset;
  if (pref === 'boardStyle') {
    const revision = ++choiceRevision;
    if (value === 'battle') {
      try { await loadBattle(); } catch { message('network'); return; }
      if (revision !== choiceRevision) return;
    }
    savedSet = value;
  }
  if (pref === 'language') savedLanguage = value;
  if (pref === 'boardStyle' || pref === 'language') {
    const url = new URL(location.href);
    url.searchParams.delete(pref === 'boardStyle' ? 'set' : 'lang');
    if (url.href !== location.href) history.replaceState(null, '', url);
  }
  prefs[pref] = value;
  savePreferences();
}));
all('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });
all('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
for (const dialog of all('dialog')) dialog.addEventListener('click', event => {
  if (event.target !== dialog || dialog.id === 'offer') return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
});
$('#settings-button').addEventListener('click', () => {
  cancelReview();
  $('#settings-dialog').showModal();
});
$('#appearance').addEventListener('click', () => {
  prefs.appearance = prefs.appearance === 'dark' ? 'light' : 'dark';
  savePreferences();
});
$('#guide-button').addEventListener('click', () => {
  if (scene.illustrate && prefs.language === 'en') {
    const types = Object.keys(t('names'));
    scene.illustrate(all('#guide-pieces .piece').map((target, i) => [types[i], target]));
  }
  $('#guide-dialog').showModal();
});
$('#difficulty').addEventListener('click', () => $('#difficulty-dialog').showModal());
$('#room').addEventListener('click', openLobby);
$('#view').addEventListener('click', () => {
  $('#settings-dialog').close();
  $('#view').innerHTML = icon(scene.view() ? 'flat' : 'cube');
});
$('#coordinates').addEventListener('click', () => {
  prefs.coordinates = !showCoordinates();
  savePreferences();
});
for (const key of ['hints', 'history', 'sound']) {
  $('#' + key).addEventListener('click', () => {
    prefs[key] = !prefs[key];
    savePreferences();
  });
}
for (const action of ['undo', 'redo']) {
  $('#' + action).addEventListener('click', () => stepHistory(action));
}
for (const action of ['accept', 'decline']) {
  $('#' + action).addEventListener('click', () => act(action, { revision: online.revision }));
}
$('#offer').addEventListener('cancel', event => {
  event.preventDefault();
  if (!busy) void act('decline', { revision: online.revision });
});
$('#confirm-action').addEventListener('click', () => {
  $('#confirm-dialog').close();
  $('#settings-dialog').close();
  confirmAction?.();
});
function chooseNewGame() {
  $('#result-dialog').close();
  $('#new-dialog').showModal();
  $('[data-start="'+mode+'"]').focus();
}
$('#reset').onclick = chooseNewGame;
$('#next-game').onclick = chooseNewGame;
for (const button of all('[data-start]')) button.onclick = () => {
  if (busy) return;
  const target = button.dataset.start;
  $('#new-dialog').close();
  if (target === 'online') {
    const enter = async () => {
      if (onlineActive) await act(online.queued ? 'cancel' : 'leave');
      if (!onlineActive) {
        $('#settings-dialog').close();
        openLobby();
      }
    };
    if (online.ready && !online.game.winner) ask('leave',enter);
    else void enter();
    return;
  }
  const begin = () => {
    $('#settings-dialog').close();
    stopComputer();
    clearGuide();
    selected = review = null;
    offline[target] = newTimeline();
    mode = target;
    render();
  };
  const old = offline[target];
  if (old.states.length > 1 && !currentPosition(old).winner) ask('newGame',begin);
  else begin();
};

all('[data-level]').forEach(button => button.addEventListener('click', () => {
  prefs.difficulty = button.dataset.level;
  $('#difficulty-dialog').close();
  stopComputer();
  savePreferences();
}));
lobby.addEventListener('click', event => {
  const action = event.target.closest('[data-online]')?.dataset.online;
  if (!action) return;
  if (action === 'copy') return void copyInvite();
  if (action === 'leave' && online.ready && !online.game.winner) return ask('leave', () => act('leave'));
  void act(action);
});
lobby.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
lobby.addEventListener('close', () => message(''));
roomCode.addEventListener('input', () => {
  roomCode.value = roomCode.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 5);
});
$('#join-room').addEventListener('submit', event => {
  event.preventDefault();
  if (roomCode.value.length !== 5) return message('required');
  void act('join', { code: roomCode.value });
});

applyPreferences();
profile.start(() => {
  if (roomCode.value && !onlineActive) openLobby();
});

void poll();
setInterval(poll, 900);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void poll();
});
