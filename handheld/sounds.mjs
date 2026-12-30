// Reuse the web game's recording edits, filter settings and take order.
// The handheld mixer reads 24 consecutive 340 ms, mono S16LE samples.
export async function sounds(page) {
  const encoded = await page.evaluate(async () => {
    const events = ['slide', 'place', 'hit', 'rest'];
    const rate = 24000, frames = 8160, takes = 6;
    const source = await fetch(new URL('./sound.js', document.baseURI));
    if (!source.ok) throw new Error(`Cannot load sound.js (${source.status})`);

    // Run only the bank builder, leaving the page's playback and input alone.
    // A blob module needs the original URL to resolve the four recordings.
    const code = await source.text();
    const end = code.indexOf('\nfunction unlock(');
    if (end < 0) throw new Error('Cannot locate the sound.js bank builder');
    const url = URL.createObjectURL(new Blob([
      code.slice(0, end).replaceAll('import.meta.url', JSON.stringify(source.url)),
      `\ncontext = new OfflineAudioContext(1, ${frames}, ${rate});
       await prepare();
       export { banks };`,
    ], { type: 'text/javascript' }));
    const pcm = new Uint8Array(events.length * takes * frames * 2);
    const view = new DataView(pcm.buffer);
    let offset = 0;
    try {
      const { banks } = await import(url);
      for (const event of events) {
        const samples = banks.get(event)?.samples;
        if (samples?.length !== takes) throw new Error(`Expected ${takes} takes of ${event}`);
        for (const sample of samples) {
          // Math.ceil(.34 * 24000) in sound.js adds one silent rounding frame.
          if (sample.length < frames || sample.length > frames + 1 || sample.sampleRate !== rate || sample.numberOfChannels !== 1) {
            throw new Error(`Unexpected audio format for ${event}`);
          }
          for (const value of sample.getChannelData(0).subarray(0, frames)) {
            view.setInt16(offset, Math.max(-32768, Math.min(32767, Math.round(value * 32768))), true);
            offset += 2;
          }
        }
      }
    } finally {
      URL.revokeObjectURL(url);
    }
    return pcm.toBase64();
  });
  return Buffer.from(encoded, 'base64');
}
