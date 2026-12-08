import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedStream } from '../src/directPlayback/validation.js';
import { streamsFrom } from '../src/directPlayback/vidnest.js';
const movie = { kind: 'movie' as const, tmdbId: 1726 };
const source = { url: 'https://media.example/master.m3u8', headers: {}, source: 'test', quality: '1080p', subtitles: [], expiresAt: Date.now() + 60000, contentType: 'hls' as const };
test('nested playlist schema preserves the real stream, quality and captions without traversing ads', () => {
 const found = streamsFrom({ data: { stream: { playlist: source.url, type: 'hls', quality: '1080p', captions: [{ url: 'https://media.example/en.vtt', language: 'English' }] } }, ads: [{ url: 'https://media.example/ad.mp4' }] }, 'vidlink');
 assert.equal(found.length, 1); assert.equal(found[0].url, source.url); assert.equal(found[0].subtitles[0].lang, 'English');
});
test('manifest verification rejects short substitutes, HTTP errors, HTML and demo files without fetching segments', async () => {
 const original = globalThis.fetch; const calls: string[] = [];
 try {
  globalThis.fetch = (async (url: string) => { calls.push(String(url)); return new Response('#EXTM3U\n#EXTINF:90,\nad.ts\n#EXT-X-ENDLIST'); }) as typeof fetch;
  assert.equal(await verifiedStream(source, movie, new AbortController().signal), false);
  assert.equal(await verifiedStream({ ...source, url: 'https://example.com/BigBuckBunny.mp4' }, movie, new AbortController().signal), false);
  assert.equal(calls.length, 1);
  globalThis.fetch = (async () => new Response('<html>Access denied</html>')) as typeof fetch;
  assert.equal(await verifiedStream(source, movie, new AbortController().signal), false);
  globalThis.fetch = (async () => new Response('unavailable', { status: 403 })) as typeof fetch;
  assert.equal(await verifiedStream(source, movie, new AbortController().signal), false);
 } finally { globalThis.fetch = original; }
});
test('master verification follows the requested title variant and accepts a full movie without video downloads', async () => {
 const original = globalThis.fetch; const calls: string[] = [];
 try {
  globalThis.fetch = (async (url: string) => { calls.push(String(url));
   if (String(url).endsWith('/master.m3u8')) return new Response('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\n720/index.m3u8');
   if (String(url).endsWith('/720/index.m3u8')) return new Response('#EXTM3U\n#EXTINF:7560,\nfilm.ts\n#EXT-X-ENDLIST');
   throw new Error('A video segment must never be downloaded during verification');
  }) as typeof fetch;
  assert.equal(await verifiedStream(source, movie, new AbortController().signal), true);
  assert.deepEqual(calls, [source.url, 'https://media.example/720/index.m3u8']);
 } finally { globalThis.fetch = original; }
});
