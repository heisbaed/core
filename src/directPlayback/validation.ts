import type { MediaRequest, StreamRecord } from './types.js';
export const isDemoUrl = (url: string) => /(?:gtv-videos-bucket\/sample\/|BigBuckBunny|ElephantsDream|TearsOfSteel|Sintel\.(?:mp4|m3u8)|\/(?:demo|sample|trailer|preview)\.(?:mp4|m3u8))/i.test(url);
export async function playlistText(url: string, headers: Record<string, string>, signal: AbortSignal) {
  const response = await fetch(url, { headers, signal });
  if (!response.ok) { await response.body?.cancel(); throw new Error('Unavailable media'); }
  const reader = response.body?.getReader(); if (!reader) throw new Error('Empty media');
  let text = '', bytes = 0; const decoder = new TextDecoder();
  try {
    while (true) { const part = await reader.read(); if (part.done) break; bytes += part.value.length;
      if (bytes > 1500000) throw new Error('Playlist too large'); text += decoder.decode(part.value, { stream: true }); }
  } finally { await reader.cancel().catch(() => {}); }
  if (!text.trimStart().startsWith('#EXTM3U')) throw new Error('Not a playlist');
  return { text, url: response.url || url };
}
export async function verifiedStream(stream: StreamRecord, request: MediaRequest, signal: AbortSignal): Promise<boolean> {
  if (isDemoUrl(stream.url) || !/^https:\/\//i.test(stream.url)) return false;
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  try {
    if (stream.contentType === 'hls' || /\.m3u8(?:$|[?#])|\/playlist(?:[/?]|$)/i.test(stream.url)) {
      let manifest = await playlistText(stream.url, stream.headers, bounded);
      // A master is not evidence of a full episode: inspect one video variant, never segments.
      if (manifest.text.includes('#EXT-X-STREAM-INF:')) {
        const lines = manifest.text.split(/\r?\n/); const index = lines.findIndex(line => line.startsWith('#EXT-X-STREAM-INF:'));
        const uri = lines.slice(index + 1).find(line => line.trim() && !line.startsWith('#'));
        if (!uri) return false;
        manifest = await playlistText(new URL(uri.trim(), manifest.url).href, stream.headers, bounded);
      }
      const durations = [...manifest.text.matchAll(/#EXTINF:([\d.]+)/g)];
      const duration = durations.reduce((sum, match) => sum + Number(match[1]), 0);
      return duration >= (request.kind === 'movie' ? 300 : 180);
    }
    const response = await fetch(stream.url, { method: 'HEAD', headers: stream.headers, signal: bounded });
    return response.ok && !/text\/html/i.test(response.headers.get('content-type') || '');
  } catch { return false; }
}
