import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { transact } from '../rooms.js';

// A single private snapshot keeps seats, matchmaking and moves atomic for
// this small game. Only publish a change if the state we read is current.
const path = process.env.VERCEL_ENV === 'production' ? 'rooms.json' : 'test-rooms.json';

async function apply(id, action, body) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const source = await get(path, { access: 'private', useCache: false });
    const state = source && await new Response(source.stream).json();
    const next = transact(state, id, action, body);
    if (!next.changed) return next.response;
    const payload = JSON.stringify(next.state);
    if (Buffer.byteLength(payload) > 1_000_000) throw Object.assign(new Error('busy'), { status: 503 });
    try {
      await put(path, payload, {
        access: 'private', contentType: 'application/json', addRandomSuffix: false,
        allowOverwrite: Boolean(source), ifMatch: source?.blob.etag,
      });
      return next.response;
    } catch (error) {
      // Simultaneous first writes may also conflict before the first ETag exists.
      if (source && !(error instanceof BlobPreconditionFailedError)) throw error;
    }
  }
  throw Object.assign(new Error('busy'), { status: 503 });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  const id = req.headers['x-player'];
  const action = req.query.action;
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) || typeof action !== 'string') {
    return res.status(400).json({ error: 'missing' });
  }
  const poll = action === 'session';
  if (req.method !== (poll ? 'GET' : 'POST')) return res.status(405).json({ error: 'missing' });
  if (!poll && (!req.headers['content-type']?.startsWith('application/json') ||
      Number(req.headers['content-length']) > 2048)) return res.status(400).json({ error: 'missing' });
  try {
    const body = poll ? {} : req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 2048) {
      return res.status(400).json({ error: 'missing' });
    }
    const response = await apply(id, action, body);
    return res.status(200).json(response);
  } catch (error) {
    if ([400, 404, 409, 503].includes(error.status)) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Xiangqi storage unavailable', error.name);
    return res.status(503).json({ error: 'busy' });
  }
}
