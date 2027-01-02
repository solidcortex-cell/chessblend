import { parseRoomMessage, type OutgoingRoomMessage, type RoomMessage } from './multiplayer';

/** Unique id for one posted message, so copies from both relays are handled once. */
function createMessageId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Small room relay on top of public ntfy services (ntfy.envs.net and ntfy.adminforge.de).
 * Messages are JSON text sent to one topic per room. The room id is random,
 * so only people with the invite link can find the topic.
 * No account or server is needed.
 *
 * Every message is posted to both relays. If the main relay fails, the
 * fallback still carries the message. The page listens on both relays and
 * ignores a copy that arrives twice.
 */

export type RelayStatus = 'connecting' | 'online' | 'reconnecting' | 'closed';

export interface RelayEndpoint {
  origin: string;
  socketOrigin: string;
  label: string;
}

// Public ntfy relays (no account). ntfy.sh rejects POSTs from other browser origins.
export const RELAY_ENDPOINTS: readonly RelayEndpoint[] = [
  { origin: 'https://ntfy.envs.net', socketOrigin: 'wss://ntfy.envs.net', label: 'ntfy.envs.net' },
  { origin: 'https://ntfy.adminforge.de', socketOrigin: 'wss://ntfy.adminforge.de', label: 'ntfy.adminforge.de' },
];

const MAX_SEEN = 400;
const SEND_TIMEOUT_MS = 8000;

export function relayTopic(roomId: string): string {
  return `chessblend-room-${roomId}`;
}

export function createClientId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export class RoomRelay {
  readonly clientId: string;
  readonly topic: string;
  onMessage: (message: RoomMessage) => void = () => {};
  onStatus: (status: RelayStatus) => void = () => {};
  private sockets: (WebSocket | null)[] = RELAY_ENDPOINTS.map(() => null);
  private stopped = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private seen = new Set<string>();
  private seenOrder: string[] = [];

  constructor(readonly roomId: string, clientId = createClientId()) {
    this.clientId = clientId;
    this.topic = relayTopic(roomId);
  }

  connect(): void {
    if (this.stopped) return;
    RELAY_ENDPOINTS.forEach((endpoint, index) => {
      if (this.sockets[index]) return;
      this.openSocket(endpoint, index);
    });
  }

  private anySocketOpen(): boolean {
    // WebSocket.OPEN === 1.
    return this.sockets.some((socket) => socket !== null && socket.readyState === 1);
  }

  private openSocket(endpoint: RelayEndpoint, index: number): void {
    if (this.stopped) return;
    if (!this.anySocketOpen()) this.onStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${endpoint.socketOrigin}/${this.topic}/ws`);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.sockets[index] = socket;
    socket.onopen = () => {
      if (this.sockets[index] !== socket) return;
      if (this.sockets.every((s) => s !== null && s.readyState === 1)) this.attempt = 0;
      this.onStatus('online');
    };
    socket.onmessage = (event) => {
      if (this.sockets[index] !== socket) return;
      let frame: { event?: unknown; message?: unknown };
      try {
        frame = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!frame || frame.event !== 'message' || typeof frame.message !== 'string') return;
      // The same posted message arrives from both relays with the same mid.
      // Different posts (even with the same text) get different ids and are kept.
      let key = `raw:${frame.message}`;
      try {
        const raw = JSON.parse(frame.message);
        if (raw && typeof raw.mid === 'string' && raw.mid) key = `mid:${raw.mid}`;
      } catch {
        // parseRoomMessage below rejects text that is not JSON.
      }
      if (this.seen.has(key)) return;
      this.remember(key);
      const message = parseRoomMessage(frame.message);
      if (!message || message.from === this.clientId) return;
      this.onMessage(message);
    };
    socket.onerror = () => {
      // onclose follows and starts the reconnect timer.
    };
    socket.onclose = () => {
      if (this.sockets[index] !== socket) return;
      this.sockets[index] = null;
      if (!this.stopped) this.scheduleReconnect();
    };
  }

  private remember(text: string): void {
    this.seen.add(text);
    this.seenOrder.push(text);
    if (this.seenOrder.length > MAX_SEEN) {
      const old = this.seenOrder.shift();
      if (old !== undefined) this.seen.delete(old);
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.retryTimer !== null) return;
    if (!this.anySocketOpen()) this.onStatus('reconnecting');
    const delay = Math.min(8000, 1200 * 2 ** Math.min(this.attempt, 3));
    this.attempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  /**
   * Post one message to every relay. The result is true when at least one
   * relay accepted it. A failed move then has a clear error and a retry button.
   */
  async send(message: OutgoingRoomMessage): Promise<boolean> {
    const body = JSON.stringify({ ...message, v: 1, from: this.clientId, mid: createMessageId() });
    const results = await Promise.all(
      RELAY_ENDPOINTS.map(async (endpoint) => {
        // A relay that stops answering must not make the move look sent.
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
        try {
          const response = await fetch(`${endpoint.origin}/${this.topic}`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body,
            cache: 'no-store',
            signal: controller.signal,
          });
          return response.ok;
        } catch {
          return false;
        } finally {
          clearTimeout(timer);
        }
      }),
    );
    return results.some(Boolean);
  }

  close(): void {
    this.stopped = true;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.sockets.forEach((socket, index) => {
      this.sockets[index] = null;
      if (!socket) return;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        // The socket is already closed.
      }
    });
  }
}
