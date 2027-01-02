import { parseRoomMessage, type OutgoingRoomMessage, type RoomMessage } from './multiplayer';

/**
 * Small room relay on top of a public ntfy service (ntfy.envs.net).
 * Messages are JSON text sent to one topic per room. The room id is random,
 * so only people with the invite link can find the topic.
 * No account or server is needed.
 */

export type RelayStatus = 'connecting' | 'online' | 'reconnecting' | 'closed';

// Public ntfy relay (no account). ntfy.sh rejects POSTs from other browser origins.
const RELAY_ORIGIN = 'https://ntfy.envs.net';
const SOCKET_ORIGIN = 'wss://ntfy.envs.net';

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
  private socket: WebSocket | null = null;
  private stopped = false;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly roomId: string, clientId = createClientId()) {
    this.clientId = clientId;
    this.topic = relayTopic(roomId);
  }

  connect(): void {
    if (this.stopped || this.socket) return;
    this.onStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${SOCKET_ORIGIN}/${this.topic}/ws`);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.onStatus('online');
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket) return;
      let frame: { event?: unknown; message?: unknown };
      try {
        frame = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (!frame || frame.event !== 'message' || typeof frame.message !== 'string') return;
      const message = parseRoomMessage(frame.message);
      if (!message || message.from === this.clientId) return;
      this.onMessage(message);
    };
    socket.onerror = () => {
      // onclose follows and starts the reconnect timer.
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (!this.stopped) this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.retryTimer !== null) return;
    this.onStatus('reconnecting');
    const delay = Math.min(8000, 1200 * 2 ** Math.min(this.attempt, 3));
    this.attempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  async send(message: OutgoingRoomMessage): Promise<boolean> {
    try {
      const response = await fetch(`${RELAY_ORIGIN}/${this.topic}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ ...message, v: 1, from: this.clientId }),
        cache: 'no-store',
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  close(): void {
    this.stopped = true;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      try {
        socket.close();
      } catch {
        // The socket is already closed.
      }
    }
  }
}
