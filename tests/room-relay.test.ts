import { afterEach, describe, expect, it, vi } from 'vitest';
import { RELAY_ENDPOINTS, RoomRelay, relayTopic } from '../src/lib/roomRelay';

const ROOM = 'AbCdEfGh1234_-xy';

function stubFetch(handler: (url: string, body: any) => Promise<Response> | Response) {
  const calls: { url: string; body: any }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: any, init?: any) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, body });
      return handler(url, body);
    }),
  );
  return calls;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('room relay with public relay fallback', () => {
  it('has a main relay and a second public relay for fallback', () => {
    expect(RELAY_ENDPOINTS.length).toBe(2);
    expect(RELAY_ENDPOINTS[0].origin).toBe('https://ntfy.envs.net');
    expect(RELAY_ENDPOINTS[0].socketOrigin).toBe('wss://ntfy.envs.net');
    expect(RELAY_ENDPOINTS[1].origin).toBe('https://ntfy.adminforge.de');
    expect(RELAY_ENDPOINTS[1].socketOrigin).toBe('wss://ntfy.adminforge.de');
    for (const endpoint of RELAY_ENDPOINTS) {
      expect(endpoint.origin.startsWith('https://')).toBe(true);
      expect(endpoint.socketOrigin.startsWith('wss://')).toBe(true);
      expect(endpoint.label.length).toBeGreaterThan(0);
    }
  });

  it('posts a move to both relays with the same signed message', async () => {
    const calls = stubFetch(() => new Response('{}', { status: 200 }));
    const relay = new RoomRelay(ROOM, 'client-1');
    const ok = await relay.send({ kind: 'move', moves: ['e2e4'], gameNo: 1 });
    expect(ok).toBe(true);
    expect(calls.map((call) => call.url).sort()).toEqual(
      [
        `https://ntfy.envs.net/${relayTopic(ROOM)}`,
        `https://ntfy.adminforge.de/${relayTopic(ROOM)}`,
      ].sort(),
    );
    for (const call of calls) {
      expect(call.body).toMatchObject({ v: 1, from: 'client-1', kind: 'move', moves: ['e2e4'], gameNo: 1 });
      expect(typeof call.body.mid).toBe('string');
      expect(call.body.mid.length).toBeGreaterThan(0);
    }
    // Both relays get the same message id, so the receiver can drop the copy.
    expect(calls[0].body.mid).toBe(calls[1].body.mid);
  });

  it('gives each new post its own message id, even with the same message', async () => {
    const calls = stubFetch(() => new Response('{}', { status: 200 }));
    const relay = new RoomRelay(ROOM, 'client-1');
    await relay.send({ kind: 'rematch', gameNo: 1 });
    await relay.send({ kind: 'rematch', gameNo: 1 });
    expect(calls.length).toBe(4);
    expect(calls[0].body.mid).toBe(calls[1].body.mid);
    expect(calls[2].body.mid).toBe(calls[3].body.mid);
    expect(calls[0].body.mid).not.toBe(calls[2].body.mid);
  });

  it('uses the fallback relay when the main relay rejects the message', async () => {
    const calls = stubFetch((url) =>
      url.startsWith('https://ntfy.envs.net/') ? new Response('nope', { status: 503 }) : new Response('{}', { status: 200 }),
    );
    const relay = new RoomRelay(ROOM, 'client-1');
    const ok = await relay.send({ kind: 'move', moves: ['e2e4'], gameNo: 1 });
    expect(ok).toBe(true);
    expect(calls.length).toBe(2);
  });

  it('uses the fallback relay when the main relay cannot be reached', async () => {
    const calls = stubFetch((url) => {
      if (url.startsWith('https://ntfy.envs.net/')) throw new TypeError('network down');
      return new Response('{}', { status: 200 });
    });
    const relay = new RoomRelay(ROOM, 'client-1');
    const ok = await relay.send({ kind: 'move', moves: ['e2e4'], gameNo: 1 });
    expect(ok).toBe(true);
    expect(calls.length).toBe(2);
  });

  it('reports a failed send when both relays reject the message', async () => {
    const calls = stubFetch((url) =>
      url.startsWith('https://ntfy.envs.net/')
        ? new Response('nope', { status: 429 })
        : Promise.reject(new TypeError('network down')),
    );
    const relay = new RoomRelay(ROOM, 'client-1');
    const ok = await relay.send({ kind: 'move', moves: ['e2e4'], gameNo: 1 });
    expect(ok).toBe(false);
    expect(calls.length).toBe(2);
  });

  it('times out when a relay does not answer', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_input: any, init?: any) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
          }),
      ),
    );
    const relay = new RoomRelay(ROOM, 'client-1');
    const pending = relay.send({ kind: 'move', moves: ['e2e4'], gameNo: 1 });
    await vi.advanceTimersByTimeAsync(8000);
    await expect(pending).resolves.toBe(false);
  });
});
