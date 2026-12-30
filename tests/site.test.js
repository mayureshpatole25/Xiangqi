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
  for (const path of ['/xiangqi/play', '/xiangqi/play?room=ABCDE', '/xiangqi?room=ABCDE', '/xiangqi?set=battle']) {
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
