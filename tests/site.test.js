import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';

let server, origin;
before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const [line] = await once(server.stdout, 'data');
  origin = 'http://127.0.0.1:' + line.toString().match(/port (\d+)/)[1];
});
after(() => server.kill());

test('the site links to the full board, the handheld ZIP and the source', async () => {
  const html = await (await fetch(origin + '/xiangqi')).text();
  assert.match(html, /href="\/xiangqi\/play"/);
  assert.match(html, /href="\/xiangqi\/Xiangqi-muOS-arm64.zip" download/);
  assert.match(html, /href="https:\/\/github.com\/mayureshpatole25\/Xiangqi"/);
  assert.doesNotMatch(html, /src=".\/app.js"/);
});

test('the play link, existing invites and Battle bookmarks load the game at the same base', async () => {
  for (const path of ['/xiangqi/play', '/xiangqi/play?room=ABCDE', '/xiangqi/play?set=flat&lang=zh', '/xiangqi?room=ABCDE', '/xiangqi?set=battle']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /<base href="\/xiangqi\/">/);
    assert.match(html, /src=".\/app.js"/);
  }
});

test('the download serves the exact packaged build', async () => {
  const name = 'Xiangqi-muOS-arm64.zip';
  const response = await fetch(origin + '/xiangqi/' + name);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="' + name + '"');
  const file = await readFile(new URL('../handheld/releases/' + name, import.meta.url));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), file);
});

test('the practice board offers three styles and two languages, starting with Realistic and English', async () => {
  const html = await (await fetch(origin + '/xiangqi')).text();
  const options = [...html.matchAll(/<button data-(style|language)="(\w+)" aria-pressed="(true|false)">([^<]+)<\/button>/g)];
  assert.deepEqual(options.map(match => match.slice(1)), [
    ['style', 'realistic', 'true', 'Realistic'],
    ['style', 'flat', 'false', 'Minimalist'],
    ['style', 'battle', 'false', 'Battle'],
    ['language', 'zh', 'false', 'Chinese'],
    ['language', 'en', 'true', 'English'],
  ]);
  assert.doesNotMatch(html, /data-theme=/);
});

test('both How to play buttons point to one guide with the rules, seven pieces and a video', async () => {
  const html = await (await fetch(origin + '/xiangqi')).text();
  assert.equal((html.match(/aria-controls="guide">How to play/g) || []).length, 2);
  const guide = html.match(/<dialog id="guide"[^>]*>([\s\S]+?)<\/dialog>/)?.[1];
  assert.match(guide, /checkmate/);
  assert.match(guide, /stalemate/);
  assert.deepEqual([...guide.matchAll(/<dt data-piece="(.)"/g)].map(m => m[1]).sort(),
    ['a', 'c', 'e', 'h', 'k', 'p', 'r']);
  assert.match(guide, /href="https:\/\/www\.youtube\.com\/watch\?v=fxqnvOj7Zdk"/);
});
