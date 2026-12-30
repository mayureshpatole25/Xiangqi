import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { transact } from './rooms.js';
import tutor from './api/tutor.js';

let state = null;

function failure(message, status = 409) {
  throw Object.assign(new Error(message), { status });
}

const files = {
  '/': ['index.html', 'text/html'],
  '/play': ['index.html', 'text/html'],
  '/site.html': ['site.html', 'text/html'],
  '/site.css': ['site.css', 'text/css'],
  '/demo.js': ['demo.js', 'text/javascript'],
  '/soldier.webp': ['soldier.webp', 'image/webp'],
  '/board.webp': ['board.webp', 'image/webp'],
  '/horse.webp': ['horse.webp', 'image/webp'],
  '/cannon.webp': ['cannon.webp', 'image/webp'],
  '/Xiangqi-muOS-arm64.zip': ['../handheld/releases/Xiangqi-muOS-arm64.zip', 'application/zip'],
  '/style.css': ['style.css', 'text/css'],
  '/sound.js': ['sound.js', 'text/javascript'],
  '/slide.mp3': ['slide.mp3', 'audio/mpeg'],
  '/rest.mp3': ['rest.mp3', 'audio/mpeg'],
  '/capture.mp3': ['capture.mp3', 'audio/mpeg'],
  '/place.mp3': ['place.mp3', 'audio/mpeg'],
  '/profile.js': ['profile.js', 'text/javascript'],
  '/record.js': ['record.js', 'text/javascript'],
  '/battle.js': ['battle.js', 'text/javascript'],
  '/armor.js': ['armor.js', 'text/javascript'],
  '/beasts.js': ['beasts.js', 'text/javascript'],
  '/profile.css': ['profile.css', 'text/css'],
  '/lens.js': ['lens.js', 'text/javascript'],
  '/impact.js': ['impact.js', 'text/javascript'],
  '/app.js': ['app.js', 'text/javascript'],
  '/tutor.js': ['tutor.js', 'text/javascript'],
  '/lesson.js': ['lesson.js', 'text/javascript'],
  '/rules.js': ['rules.js', 'text/javascript'],
  '/computer.js': ['computer.js', 'text/javascript'],
  '/scene.js': ['scene.js', 'text/javascript'],
  '/surfaces.js': ['surfaces.js', 'text/javascript'],
  '/figures.js': ['figures.js', 'text/javascript'],
  '/three.module.js': ['../node_modules/three/build/three.module.js', 'text/javascript'],
  '/three.core.js': ['../node_modules/three/build/three.core.js', 'text/javascript'],
  '/RoomEnvironment.js': ['../node_modules/three/examples/jsm/environments/RoomEnvironment.js', 'text/javascript'],
  '/RoundedBoxGeometry.js': ['../node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js', 'text/javascript'],
  '/art.js': ['art.js', 'text/javascript'],
  '/words.js': ['words.js', 'text/javascript'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
};

async function bodyOf(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 2048) failure('missing', 413);
  }
  try {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object') failure('missing', 400);
    return parsed;
  } catch {
    failure('missing', 400);
  }
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  try {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    const prefixed = pathname === '/xiangqi' || pathname.startsWith('/xiangqi/');
    const path = prefixed ? pathname.slice('/xiangqi'.length) || '/' : pathname;
    if (!path.startsWith('/api/')) {
      const landing = prefixed && path === '/' && !searchParams.has('room') && !searchParams.has('set');
      const file = landing ? files['/site.html'] : Object.hasOwn(files, path) && files[path];
      if (request.method !== 'GET' || !file) return sendJson(response, 404, { error: 'missing' });
      const data = await readFile(new URL(file[0], new URL('./public/', import.meta.url)));
      if (file[1] === 'application/zip') response.setHeader('Content-Disposition', 'attachment; filename="Xiangqi-muOS-arm64.zip"');
      const type = file[1].startsWith('text/') ? file[1] + '; charset=utf-8' : file[1];
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      if (prefixed && file[0] === 'index.html') {
        return response.end(data.toString().replace('<head>', '<head><base href="/xiangqi/">'));
      }
      return response.end(data);
    }
    if (path === '/api/tutor') return await tutor(request, response);
    const id = request.headers['x-player'];
    if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) failure('missing', 400);
    const action = path.slice(5);
    const poll = action === 'session' && request.method === 'GET';
    if (!poll && (request.method !== 'POST' || action === 'session' ||
      !request.headers['content-type']?.startsWith('application/json'))) failure('missing', 405);
    const body = poll ? {} : await bodyOf(request);
    const result = transact(state, id, action, body);
    state = result.state;
    sendJson(response, 200, result.response);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!response.headersSent) sendJson(response, error.status ?? 500, { error: error.status ? error.message : 'network' });
  }
});

server.listen(process.env.PORT || 4173, process.env.HOST || '0.0.0.0', () => {
  console.log('Xiangqi is listening on port ' + server.address().port);
});
