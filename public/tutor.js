import { words } from './words.js';
import { pieceIcon, characters } from './art.js';
import { lesson } from './lesson.js';

const $ = selector => document.querySelector(selector);
const panel = $('#tutor');
const log = $('#chat');
const input = $('#ask');
const send = $('#question button');
const expand = $('#expand-tutor');
const pattern = $('#pattern');
const options = $('#suggestions');
const endpoint = new URL('./api/tutor', import.meta.url);
const composer = $('#question');

export function createTutor(onPreview) {
  // Keep a separate conversation for each branch of play. Undo hides
  // future replies, and a different continuation can discard them.
  const notes = new WeakMap();
  let active, request, preview;
  let labels = words.en;
  let expanded = false;
  let chatEnabled;

  function connect() {
    // The game and its position-specific lessons also work without a provider.
    composer.hidden = true;
    chatEnabled = fetch(endpoint, { signal: AbortSignal.timeout(4500) })
      .then(async response => response.ok && (await response.json()).chat === true)
      .catch(() => false);
    const check = chatEnabled;
    check.then(available => {
      if (check !== chatEnabled) return;
      composer.hidden = !available;
      reveal();
    });
  }

  function showOverflow() {
    log.classList.toggle('more-above', log.scrollTop > 3);
    log.classList.toggle('more-below', log.scrollHeight - log.clientHeight - log.scrollTop > 3);
  }
  log.addEventListener('scroll', showOverflow, { passive: true });
  new ResizeObserver(showOverflow).observe(log);

  function reveal() {
    const last = log.lastElementChild;
    log.scrollTop = last ? Math.min(log.scrollHeight, last.offsetTop - log.offsetTop) : 0;
    showOverflow();
  }

  function resize(open) {
    expanded = open;
    panel.classList.toggle('expanded', open);
    expand.setAttribute('aria-expanded', String(open));
    expand.setAttribute('aria-label', open ? labels.reduceChat : labels.expandChat);
    requestAnimationFrame(reveal);
  }

  function controls() {
    const waiting = !active || active.waiting;
    input.disabled = waiting;
    input.placeholder = waiting ? labels.thinking : labels.ask;
    pattern.disabled = waiting || !!request;
    send.disabled = waiting || !!request || !input.value.trim();
  }

  function messages() {
    const { states, cursor, language } = active;
    return states.slice(Math.max(0, cursor - 12), cursor + 1)
      .flatMap(state => notes.get(state)?.[language]?.lines ?? []);
  }

  function draw() {
    const lines = messages();
    if (request?.question) lines.push(['player', request.question]);
    if (request || active.waiting) lines.push(['pending', labels.thinking]);
    if (preview) lines.push(['preview', preview.reason]);
    const fragment = document.createDocumentFragment();
    for (const [role, text] of lines.slice(-24)) {
      const row = document.createElement('p');
      row.className = role;
      const [idea, ...reply] = text.replaceAll(' → ', '\u00a0→\u00a0').split('\n');
      row.textContent = idea;
      for (const line of reply.filter(Boolean)) {
        const response = document.createElement('span');
        response.textContent = line.trim();
        row.append(response);
      }
      fragment.append(row);
    }
    log.replaceChildren(fragment);
    reveal();
    for (const [i, button] of [...options.children].entries()) {
      button.disabled = !!request?.question;
      button.setAttribute('aria-pressed', String(active.note?.facts.moves[i] === preview));
    }
    controls();
  }

  function clearPreview() {
    if (!preview) return;
    preview = null;
    draw();
  }

  function suggestions() {
    options.replaceChildren();
    if (active.waiting) return;
    for (const move of active.note.facts.moves) {
      const button = document.createElement('button');
      const { type, side } = active.state.board[move.from];
      const glyph = active.language === 'zh' ? characters[side][type] : pieceIcon(type);
      button.innerHTML = glyph;
      button.append(' ' + move.label.slice(move.label.indexOf(' ') + 1));
      button.setAttribute('aria-label', move.label);
      button.title = move.label;
      button.addEventListener('click', () => {
        preview = preview === move ? null : move;
        onPreview(preview);
        if (expanded) resize(false);
        draw();
      });
      options.append(button);
    }
  }

  async function ask(question, isPattern = false) {
    if (!active || active.waiting || request) return;
    const { language, states, cursor, note } = active;
    const recent = messages().filter(([role]) => role === 'player' || role === 'tutor')
      .slice(-4).map(([role, text]) => [role, text.slice(0, 480)]);
    const moves = states.slice(1, cursor + 1).map(({ last }) => [last.from, last.to]);
    if (preview) onPreview(null);
    preview = null;
    const task = request = { controller: new AbortController(), question };
    const commit = (text, role = 'tutor') => {
      if (task !== request) return;
      if (question) note.lines.push(['player', question]);
      note.lines.push([role, text]);
    };
    const timer = setTimeout(() => task.controller.abort(), 16000);
    draw();
    try {
      if (!await chatEnabled) {
        commit(isPattern ? note.facts.concept : note.facts.reply);
        return;
      }
      if (task !== request) return;
      const result = await fetch(endpoint, {
        method: 'POST', signal: task.controller.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, moves, recent, question }),
      });
      if (!result.ok) throw result.status;
      const { answer } = await result.json();
      if (typeof answer !== 'string' || !answer.trim()) throw 502;
      commit(answer);
    } catch (status) {
      if (task !== request) return;
      const { reply, concept } = note.facts;
      if (!question) {
        commit(reply);
      } else if (isPattern && concept) {
        commit(concept);
      } else {
        commit(status === 429 ? labels.rateLimit : labels.unavailable, 'error');
      }
    } finally {
      clearTimeout(timer);
      if (task === request) {
        request = null;
        note.lines = note.lines.slice(-24);
        draw();
      }
    }
  }

  function update(timeline, language, settled) {
    const state = timeline?.states[timeline.cursor];
    if (!state && !active) return;
    if (state && active?.state === state && active.language === language) return;
    request?.controller.abort();
    request = null;
    preview = null;
    if (!state || active?.states !== timeline.states || active?.language !== language) {
      input.value = '';
      resize(false);
    }
    panel.hidden = !state;
    if (!state) {
      active = null;
      log.replaceChildren();
      options.replaceChildren();
      return;
    }

    if (!active) connect();
    labels = words[language];
    resize(expanded);
    const { states, cursor } = timeline;
    const waiting = state.turn === 'black' && !state.winner;
    const turn = active = { states, cursor, language, state, waiting };
    if (!waiting) {
      const page = notes.get(state) ?? {};
      notes.set(state, page);
      const note = turn.note = page[language] ??= { facts: lesson(state, states[cursor - 1], language), lines: [] };
      if (!note.lines.length && !cursor) {
        note.lines.push(['tutor', note.facts.reply]);
      }
      if (!note.lines.some(([role]) => role === 'tutor')) {
        turn.waiting = true;
        Promise.resolve(settled).then(() => {
          if (active !== turn) return;
          turn.waiting = false;
          suggestions();
          void ask('');
        });
      }
    }
    suggestions();
    draw();
  }

  input.addEventListener('input', controls);
  $('#question').addEventListener('submit', event => {
    event.preventDefault();
    if (send.disabled) return;
    const question = input.value.trim();
    input.value = '';
    void ask(question);
  });
  pattern.addEventListener('click', () => void ask(labels.showPattern, true));
  expand.addEventListener('click', () => resize(!expanded));
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      input.blur();
      resize(false);
    }
  });
  // Keep the composer above the software keyboard on phones.
  function viewport() {
    const view = window.visualViewport;
    const keyboard = view && document.activeElement === input && view.scale === 1;
    panel.classList.toggle('typing', !!keyboard && innerHeight - view.height > 80);
    panel.style.setProperty('--keyboard', (keyboard ? Math.max(0, innerHeight - view.height - view.offsetTop) : 0) + 'px');
    panel.style.setProperty('--visible', (keyboard ? view.height + 'px' : '100dvh'));
    requestAnimationFrame(reveal);
  }
  input.addEventListener('focus', () => {
    if (expand.offsetWidth) resize(true);
    viewport();
  });
  document.addEventListener('pointerdown', event => {
    if (expanded && !panel.contains(event.target)) resize(false);
  });
  input.addEventListener('blur', viewport);
  window.visualViewport?.addEventListener('resize', viewport);
  window.visualViewport?.addEventListener('scroll', viewport);
  return { update, clearPreview };
}
