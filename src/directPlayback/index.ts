import { resolveVidnestStreams } from './vidnest.js';
import { resolveVidzeeStreams } from './vidzee.js';
import { resolveVixStreams } from './vix.js';
import { verifiedStream } from './validation.js';
import type { MediaRequest, StreamRecord, ResolutionObserver } from './types.js';
export async function resolveVerifiedSources(request: MediaRequest, observer: ResolutionObserver = {}, additional?: Promise<StreamRecord[]>) {
  const signal = AbortSignal.timeout(24000);
  const pending = new Map<string, Promise<void>>(); const streams: StreamRecord[] = [];
  let active = 0; const waiters: (() => void)[] = [];
  const publish = (stream: StreamRecord) => {
    if (pending.has(stream.url)) return;
    pending.set(stream.url, (async () => {
      if (active >= 4) await new Promise<void>(resolve => waiters.push(resolve));
      active++;
      try { if (await verifiedStream(stream, request, signal)) { streams.push(stream); observer.onStream?.(stream); } }
      finally { active--; waiters.shift()?.(); }
    })());
  };
  const callbacks = { onStream: publish };
  await Promise.allSettled([
    additional?.then(found => found.forEach(publish)) ?? Promise.resolve(),
    resolveVidnestStreams(request, signal, callbacks),
    resolveVidzeeStreams(request, {}, '', signal, callbacks),
    resolveVixStreams(request, {}, '', signal, callbacks).then(found => found.forEach(publish)),
  ]);
  await Promise.allSettled(pending.values());
  return streams;
}
