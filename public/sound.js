// Four ElevenLabs foley recordings, edited locally into six takes of each
// gesture. Times are in milliseconds relative to the decoded recording.
const takes = [
  // Padded contact, wood recording, wood contact, speed, tone, felt texture start.
  [466, 'place',    15, .88,  820,  33],
  [544, 'capture', 173, .94,  715,  75],
  [698, 'capture', 329, 1.03, 750,  61],
  [544, 'place',    15, .82,  880,  88],
  [466, 'capture', 386, .97,  770,  47],
  [698, 'capture', 104, 1.10, 925,  26],
];
const gestures = {
  // Peak amplitude, wood fraction, speed, damping.
  place: [.092, .26, 1,    1],
  hit:   [.112, .30, 1.01, 1.04],
  rest:  [.051, .08, .96,  .80],
};
let enabled = true;
let context, master;
const banks = new Map();

export function setSound(on) {
  enabled = on;
  if (master) master.gain.setTargetAtTime(on ? 1 : 0, context.currentTime, .008);
  if (on && navigator.userActivation?.isActive) unlock();
}

// Taper both ends of a recording excerpt. Roll off the high, hard part
// of each strike and remove the subsonic rumble before mixing the layers.
function layer(output, clip, start, duration, speed, cutoff, level, attack, release, delay = 0) {
  const rate = context.sampleRate / 1000;
  const n = Math.round(rate * duration);
  const samples = new Float32Array(n);
  const low = 1 - Math.exp(-2 * Math.PI * cutoff / context.sampleRate);
  const high = 1 - Math.exp(-2 * Math.PI * 72 / context.sampleRate);
  let a = 0, b = 0, c = 0, dc = 0, peak = .00001;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const p = start * rate + i * speed;
    const k = Math.floor(p);
    const mix = p - k;
    const v = (clip[k] ?? 0) * (1 - mix) + (clip[k + 1] ?? 0) * mix;
    dc += high * (v - dc);
    a += low * (v - dc - a);
    b += low * (a - b);
    c += low * (b - c);
    const edge = Math.min(1, t / attack, (duration - t) / release);
    const value = c * edge * edge * (3 - 2 * edge);
    samples[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  const offset = Math.round(rate * delay);
  for (let i = 0; i < n && i + offset < output.length; i++) output[i + offset] += samples[i] * level / peak;
}

function render(clips, event, take) {
  const [pad, wood, tap, pace, tone, brush] = take;
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .34), context.sampleRate);
  const data = buffer.getChannelData(0);
  if (event === 'slide') {
    // A quiet nap of cloth with a little grain under it.
    layer(data, clips.rest, brush, 318, .38 * pace, tone * 1.9, .018, 98, 128);
    layer(data, clips.slide, brush / 2, 258, .48 / pace, tone * 1.2, .009, 70, 107, 24);
  } else {
    const [level, amount, rate, damping] = gestures[event];
    const speed = pace * rate;
    const tail = pad === 466 ? 63 : pad === 544 ? 105 : 141;
    layer(data, clips.rest, pad - 15, tail / speed, speed, tone * damping, level * (1 - amount), 16, 36);
    layer(data, clips[wood], tap - 11, 56 / speed, .68 * speed, tone * damping, level * amount, 17, 39, 2);
    layer(data, clips.rest, brush, 142, .6 * pace, tone * 1.3, level * .075, 24, 100);
  }
  return buffer;
}

async function prepare() {
  const clips = {};
  await Promise.all(['rest', 'place', 'slide', 'capture'].map(async file => {
    const response = await fetch(new URL('./' + file + '.mp3', import.meta.url));
    if (!response.ok) throw new Error('Missing audio');
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    clips[file] = buffer.getChannelData(0);
  }));
  for (const event of ['slide', ...Object.keys(gestures)]) {
    banks.set(event, { samples: takes.map(take => render(clips, event, take)), order: [] });
  }
}

function unlock() {
  if (!enabled || !window.AudioContext) return;
  if (!context) {
    context = new AudioContext({ latencyHint: 'interactive' });
    master = context.createGain();
    master.connect(context.destination);
    prepare().catch(() => {});
  }
  if (context.state !== 'running') context.resume().catch(() => {});
}
for (const event of ['pointerdown', 'touchend', 'keydown']) {
  document.addEventListener(event, unlock, { capture: true, passive: true });
}

function nextTake(bank) {
  if (!bank.order.length) {
    bank.order = [...bank.samples];
    for (let i = bank.order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bank.order[i], bank.order[j]] = [bank.order[j], bank.order[i]];
    }
    if (bank.order.at(-1) === bank.last) bank.order.unshift(bank.order.pop());
  }
  bank.last = bank.order.pop();
  return bank.last;
}

export function sound(event, side, duration = 0) {
  const bank = banks.get(event);
  if (!enabled || !bank || context.state !== 'running' || document.hidden) return;
  const voice = context.createBufferSource();
  voice.buffer = nextTake(bank);
  voice.playbackRate.value = event === 'slide' ? Math.min(1.18, Math.max(.66, 350 / duration))
    : side === 'white' ? 1 : .96;
  voice.connect(master);
  voice.start();
}

// Quiet, inharmonic decay of struck plate. Keep the same master mute and
// the recorded contact underneath. The siege gun has a lower, shorter tail.
export function strike(type) {
  if (!enabled || !context || context.state !== 'running' || document.hidden) return;
  const at = context.currentTime;
  const fundamental = ({p:196,a:143,k:108,h:126,e:82,r:96,c:57}[type])*(.985+Math.random()*.03);
  for (const [ratio,level,decay] of [[1,.115,.23],[2.37,.052,.31],[4.64,.025,.41],[7.2,.018,.34],[11.4,.009,.18]]) {
    const voice = context.createOscillator(), gain = context.createGain();
    voice.frequency.setValueAtTime(fundamental*ratio,at);
    voice.frequency.exponentialRampToValueAtTime(fundamental*ratio*(type==='c' ? .54 : .97),at+decay);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(level,at+.007);
    gain.gain.exponentialRampToValueAtTime(.00001,at+decay);
    voice.connect(gain).connect(master);
    voice.start(at); voice.stop(at+decay);
  }
}
