// Publish only the browser assets. The Vercel function and the room
// data must stay out of the static output.
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';

const output = 'dist/xiangqi';
await mkdir(output, { recursive: true });
await copyFile('public/site.html', 'dist/site.html');
await copyFile('handheld/releases/Xiangqi-muOS-arm64.zip', output + '/Xiangqi-muOS-arm64.zip');
const html = await readFile('public/index.html', 'utf8');
await writeFile('dist/game.html', html.replace('<head>', '<head>\n  <base href="/xiangqi/">'));
for (const name of [
  'site.css', 'demo.js', 'soldier.webp', 'board.webp', 'horse.webp', 'cannon.webp',
  'profile.js', 'record.js', 'battle.js', 'armor.js', 'beasts.js', 'profile.css', 'impact.js', 'lens.js',
  'app.js', 'art.js', 'tutor.js', 'lesson.js', 'computer.js', 'figures.js', 'rules.js', 'scene.js',
  'sound.js', 'surfaces.js', 'words.js', 'style.css', 'icon.svg',
  'capture.mp3', 'place.mp3', 'rest.mp3', 'slide.mp3',
]) await copyFile('public/' + name, output + '/' + name);

for (const [source, name] of [
  ['build/three.core.js', 'three.core.js'],
  ['build/three.module.js', 'three.module.js'],
  ['examples/jsm/environments/RoomEnvironment.js', 'RoomEnvironment.js'],
  ['examples/jsm/geometries/RoundedBoxGeometry.js', 'RoundedBoxGeometry.js'],
  ['LICENSE', 'three.LICENSE.txt'],
]) await copyFile('node_modules/three/' + source, output + '/' + name);
