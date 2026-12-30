import { ImportError } from './shared';

export function abortError(): Error {
  const e = new Error('Import cancelled.');
  e.name = 'AbortError';
  return e;
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function fetchWithRetry(
  url: string,
  options: { signal?: AbortSignal; headers?: Record<string, string>; retries?: number; onWait?: (seconds: number) => void } = {},
): Promise<Response> {
  const retries = options.retries ?? 3;
  let attempt = 0;
  for (;;) {
    if (options.signal?.aborted) throw abortError();
    let response: Response;
    try {
      response = await fetch(url, { signal: options.signal, headers: options.headers });
    } catch (err) {
      if (options.signal?.aborted) throw abortError();
      if (attempt >= retries) throw new ImportError('Connection failed. Check your internet connection and try again.');
      attempt++;
      options.onWait?.(3);
      await sleep(1500 * attempt, options.signal);
      continue;
    }
    if (response.ok) return response;
    if (response.status === 429 || response.status === 503) {
      if (attempt >= retries) {
        throw new ImportError('The service is rate-limiting requests (HTTP 429). Wait about a minute, then try again.', response.status);
      }
      const retryAfter = Number.parseFloat(response.headers.get('retry-after') ?? '');
      const wait = Number.isFinite(retryAfter) ? Math.min(90, Math.max(2, retryAfter)) : Math.min(60, 8 * (attempt + 1));
      attempt++;
      options.onWait?.(wait);
      await sleep(wait * 1000, options.signal);
      continue;
    }
    if (response.status === 404) throw new ImportError('Player not found. Check the username and try again.', 404);
    if (response.status === 401 || response.status === 403) {
      throw new ImportError('This archive is restricted or unavailable (HTTP ' + response.status + ').', response.status);
    }
    throw new ImportError(`The service answered with HTTP ${response.status}.`, response.status);
  }
}

export function safeDate(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return 0;
}
