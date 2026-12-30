import { cleanName, scoreSummary } from './record.js';
import { icon } from './art.js';

const profileKey = 'xiangqi-profile';
const resultPrefix = 'xiangqi-result-';
const modes = ['all', 'computer', 'local', 'online', 'tutor'];
const $ = id => document.getElementById(id);
const zh = () => document.documentElement.lang.startsWith('zh');
const say = (en, chinese) => zh() ? chinese : en;
const guest = () => say('Guest', '訪客');

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

function loadProfile() {
  const saved = read(profileKey);
  if (typeof saved?.name !== 'string') return null;
  return { name: cleanName(saved.name), side: saved.side === 'black' ? 'black' : 'white' };
}

function mount() {
  // The markup is static. Player data goes only into values and text nodes.
  $('player-settings').innerHTML = `
    <div class="player-row">
      <button id="player-edit" aria-haspopup="dialog">
        <span id="player-initial" aria-hidden="true"></span><bdi id="player-name"></bdi>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15.5 5.5 3 3M4 20l4.5-1 12-12a2.1 2.1 0 0 0-3-3l-12 12Z"/></svg>
      </button>
      <button id="player-stats" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19v-6m7 6V5m7 14V9" stroke-width="2.6"/></svg>
        <span></span>
      </button>
    </div>
    <div class="setting" id="player-side" hidden>
      <h3 id="side-label"></h3>
      <div class="choices" role="group" aria-labelledby="side-label">
        <button data-side="white"></button><button data-side="black"></button>
      </div>
    </div>`;
  document.body.insertAdjacentHTML('beforeend', `
    <dialog id="username-dialog" aria-labelledby="username-title">
      <div class="dialog-heading">
        <h2 id="username-title"></h2>
        <button class="icon-button" id="username-close">${icon('close')}</button>
      </div>
      <form id="username-form">
        <input id="username-input" aria-labelledby="username-title" type="text" dir="auto" autofocus
          autocomplete="nickname" spellcheck="false" enterkeyhint="done">
        <div class="confirm-actions">
          <button type="button" id="username-guest" class="secondary"></button>
          <button type="submit" id="username-save" class="primary"></button>
        </div>
      </form>
    </dialog>
    <dialog id="stats-dialog" aria-labelledby="stats-title">
      <div class="dialog-heading">
        <h2 id="stats-title"></h2><bdi id="stats-player"></bdi>
        <button class="icon-button" id="stats-close">${icon('close')}</button>
      </div>
      <div id="stats-filters" class="choices" role="group" aria-labelledby="stats-title"></div>
      <div aria-live="polite">
        <dl id="stats-numbers"></dl>
        <div class="stats-ratio" aria-hidden="true"><div id="stats-bar"></div></div>
        <dl id="stats-streaks"></dl>
      </div>
      <h3 id="stats-history"></h3>
      <ol id="stats-results"></ol>
      <button id="stats-more" hidden></button>
    </dialog>`);
  for (const mode of modes) {
    const button = document.createElement('button');
    button.dataset.filter = mode;
    $('stats-filters').append(button);
  }
  for (const key of ['games', 'wins', 'losses', 'rate', 'current', 'streak']) {
    const metric = document.createElement('div');
    const value = document.createElement('dd');
    value.id = 'stats-' + key;
    metric.append(document.createElement('dt'), value);
    $(['current', 'streak'].includes(key) ? 'stats-streaks' : 'stats-numbers').append(metric);
  }
}

export function setupProfile(t, onRename) {
  mount();
  let profile = loadProfile();
  // A different tab can start a game on the opposite side. Keep this
  // timeline's seat until its board has actually been reset.
  let lockedSide = null;
  const ownSide = () => lockedSide || profile?.side || 'white';
  let firstRunDone = null;
  const editor = $('username-dialog'), input = $('username-input'), stats = $('stats-dialog');
  const sideButtons = $('player-side').querySelectorAll('button');
  const filters = $('stats-filters').querySelectorAll('button');
  let filter = 'all', visible = 10;
  const records = new Map();

  function remember(name, side) {
    const renamed = name !== (profile?.name || '');
    profile = { name, side };
    try { localStorage.setItem(profileKey, JSON.stringify(profile)); }
    catch { /* Keep the profile in this tab when storage is unavailable. */ }
    renderPlayer();
    if (renamed) onRename();
  }

  function renderPlayer() {
    const name = profile?.name || guest();
    $('player-name').textContent = $('stats-player').textContent = name;
    $('player-initial').textContent = Array.from(name)[0].toUpperCase();
    $('player-edit').setAttribute('aria-label', say('Edit username', '編輯玩家名稱') + ' · ' + name);
    $('player-stats').querySelector('span').textContent = say('Stats', '戰績');
    $('side-label').textContent = say('Your side', '你的陣營');
    for (const button of sideButtons) {
      button.textContent = t(button.dataset.side);
      button.setAttribute('aria-pressed', String(button.dataset.side === ownSide()));
    }
  }

  function validate() {
    const letters = Array.from(input.value);
    if (letters.length > 16) input.value = letters.slice(0, 16).join('');
    $('username-save').disabled = !cleanName(input.value);
  }

  function openEditor() {
    $('username-title').textContent = say('Username', '玩家名稱');
    $('username-save').textContent = firstRunDone ? say('Play', '開始') : say('Save', '儲存');
    $('username-guest').textContent = firstRunDone ? say('Play as guest', '以訪客身分玩') : say('Use Guest', '切換為訪客');
    $('username-close').hidden = !!firstRunDone;
    $('username-close').setAttribute('aria-label', t('close'));
    input.value = profile?.name || '';
    validate();
    editor.showModal();
    input.focus();
    input.select();
  }

  $('player-edit').onclick = openEditor;
  $('username-close').onclick = () => editor.close();
  input.oninput = event => { if (!event.isComposing) validate(); };
  input.oncompositionend = validate;
  $('username-form').onsubmit = event => {
    event.preventDefault();
    const name = cleanName(input.value);
    if (!name) return;
    remember(name, profile?.side || 'white');
    editor.close();
  };
  $('username-guest').onclick = () => {
    remember('', profile?.side || 'white');
    editor.close();
  };
  editor.addEventListener('close', () => {
    if (!firstRunDone) return;
    const done = firstRunDone;
    firstRunDone = null;
    if (!profile) remember('', 'white');
    done();
  });
  for (const button of sideButtons) {
    button.onclick = () => {
      if (button.disabled || button.dataset.side === profile?.side) return;
      remember(profile?.name || '', button.dataset.side);
      $('player-side').dispatchEvent(new Event('change', { bubbles: true }));
    };
  }

  function updateRecord(key, item) {
    if (item && modes.slice(1).includes(item.mode) && typeof item.won === 'boolean' &&
        Number.isFinite(item.at) && Math.abs(item.at) <= 8.64e15) records.set(key, item);
    else records.delete(key);
  }

  // Independent keys allow concurrent tabs to finish different games.
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(resultPrefix)) updateRecord(key, read(key));
    }
  } catch { /* A private browsing session can still track results in memory. */ }

  function save(id, entry) {
    if (!id) return;
    const key = resultPrefix + id;
    if (!entry && !records.has(key)) return;
    const raw = JSON.stringify(entry);
    if (entry && raw === JSON.stringify(records.get(key))) return;
    updateRecord(key, entry);
    try {
      if (entry) localStorage.setItem(key, raw);
      else localStorage.removeItem(key);
    } catch { /* The current tab retains this result. */ }
    if (stats.open) renderStats();
  }

  function historyRow(game, dateFormat) {
    const row = document.createElement('li');
    const outcome = document.createElement('strong');
    outcome.textContent = game.won ? say('Win', '勝') : say('Loss', '敗');
    const detail = document.createElement('div');
    const opponent = document.createElement('bdi');
    const extra = game.mode === 'online' ? cleanName(game.opponent) || guest() :
      game.mode === 'local' ? '' : t(game.difficulty);
    opponent.textContent = [t(game.mode), extra].filter(Boolean).join(' · ');
    const meta = document.createElement('small');
    meta.textContent = [t(game.side), t(game.reason)].filter(Boolean).join(' · ');
    detail.append(opponent, meta);
    const date = document.createElement('time');
    date.dateTime = new Date(game.at).toISOString();
    date.textContent = dateFormat.format(game.at);
    row.append(outcome, detail, date);
    return row;
  }

  function renderStats() {
    $('stats-title').textContent = say('Stats', '戰績');
    $('stats-close').setAttribute('aria-label', t('close'));
    for (const button of filters) {
      const mode = button.dataset.filter;
      button.textContent = mode === 'all' ? say('All', '全部') : t(mode);
      button.setAttribute('aria-pressed', String(filter === mode));
    }
    const games = Array.from(records.values()).filter(r => filter === 'all' || r.mode === filter);
    const summary = scoreSummary(games);
    const labels = {
      games: say('Games', '總局數'), wins: say('Wins', '勝局'), losses: say('Losses', '敗局'),
      rate: say('Win rate', '勝率'), current: say('Current streak', '目前連勝'), streak: say('Best streak', '最高連勝')
    };
    for (const [key, label] of Object.entries(labels)) {
      const number = $('stats-' + key);
      number.previousElementSibling.textContent = label;
      number.textContent = summary[key] + (key === 'rate' ? '%' : '');
    }
    $('stats-bar').style.width = (games.length ? 100 * summary.wins / summary.games : 0) + '%';
    $('stats-history').textContent = games.length ? say('Game history', '對局紀錄') : say('No completed games', '尚無已完成的對局');
    const date = new Intl.DateTimeFormat(zh() ? 'zh-Hant' : 'en', { month:'short', day:'numeric', year:'numeric' });
    games.sort((a, b) => b.at - a.at);
    $('stats-results').replaceChildren(...games.slice(0, visible).map(game => historyRow(game, date)));
    $('stats-more').hidden = visible >= games.length;
    $('stats-more').textContent = say('Show more', '顯示更多');
  }

  $('player-stats').onclick = () => {
    filter = 'all';
    visible = 10;
    renderStats();
    stats.showModal();
    stats.scrollTop = 0;
  };
  $('stats-close').onclick = () => stats.close();
  for (const button of filters) button.onclick = () => {
    filter = button.dataset.filter;
    visible = 10;
    renderStats();
  };
  $('stats-more').onclick = () => { visible += 10; renderStats(); };
  window.addEventListener('storage', event => {
    if (event.key === null || event.key === profileKey) {
      const previous = profile?.name;
      profile = loadProfile();
      renderPlayer();
      if (profile?.name !== previous) onRename();
    }
    if (event.key === null) records.clear();
    else if (event.key.startsWith(resultPrefix)) updateRecord(event.key, read(event.key));
    else return;
    if (stats.open) renderStats();
  });

  return {
    get username() { return profile?.name || ''; },
    get side() { return ownSide(); },
    start(done) {
      if (profile) return done();
      firstRunDone = done;
      openEditor();
    },
    render(mode, canChooseSide) {
      if (mode === 'local') lockedSide = canChooseSide ? null : ownSide();
      renderPlayer();
      $('player-side').hidden = mode !== 'local';
      for (const button of sideButtons) button.disabled = !canChooseSide;
    },
    save,
  };
}
