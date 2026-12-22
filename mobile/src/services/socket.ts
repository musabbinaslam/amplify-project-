import { io, type Socket } from 'socket.io-client';
import { getIdToken } from '@/lib/api';
import { API_URL, DEMO } from '@/lib/config';

/**
 * The one Socket.IO connection to the backend's default namespace. It carries
 * both app-wide events (notifications, wallet) and the calling session, so it
 * stays up whenever the user is signed in and the app is in the foreground.
 *
 * The server checks a fresh Firebase ID token on every (re)connect and treats the
 * socket as that user, whatever ids a payload carries.
 */
export type AppSocket = Pick<Socket, 'on' | 'off' | 'once' | 'emit' | 'connect' | 'disconnect'> & {
  connected: boolean;
  /** False once the server refused the handshake (or after `disconnect()`): Socket.IO has stopped retrying. */
  active: boolean;
};

type Listener = (...args: any[]) => void;

/** Stand-in for sample-data mode: answers the go-live handshake locally. */
class DemoSocket {
  connected = false;
  active = false;
  private listeners = new Map<string, Set<Listener>>();

  on(event: string, cb: Listener) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
    return this;
  }
  off(event: string, cb?: Listener) {
    if (cb) this.listeners.get(event)?.delete(cb);
    else this.listeners.delete(event);
    return this;
  }
  once(event: string, cb: Listener) {
    const wrapped: Listener = (...args) => {
      this.off(event, wrapped);
      cb(...args);
    };
    return this.on(event, wrapped);
  }
  private fire(event: string, payload?: unknown, delay = 250) {
    setTimeout(() => [...(this.listeners.get(event) ?? [])].forEach((cb) => cb(payload)), delay);
  }
  emit(event: string, payload?: any) {
    if (event === 'agent:go_live') this.fire('agent:live_pending', { status: 'PENDING', identity: payload?.agentId, sessionId: payload?.sessionId });
    if (event === 'agent:pool_ready') this.fire('agent:live_confirmed', { status: 'AVAILABLE', pushPresenceExpiresAt: Date.now() + 4 * 3600_000 });
    if (event === 'agent:resume') this.fire('agent:resume_failed', { reason: 'not_live' });
    return this;
  }
  connect() {
    if (!this.connected) {
      this.connected = true;
      this.active = true;
      this.fire('connect', undefined, 50);
      this.fire('stats:agent_count', 14, 400);
    }
    return this;
  }
  disconnect() {
    this.connected = false;
    this.active = false;
    return this;
  }
}

let socket: AppSocket | null = null;

export function getSocket(): AppSocket {
  if (!socket) {
    socket = DEMO
      ? (new DemoSocket() as unknown as AppSocket)
      : (io(API_URL, {
          autoConnect: false,
          transports: ['websocket', 'polling'],
          reconnectionDelayMax: 5000,
          // Callback form: asked again on each reconnect, so an expired token is never reused.
          auth: (cb) => {
            getIdToken()
              .then((token) => cb({ token: token ?? '' }))
              .catch(() => cb({ token: '' }));
          },
        }) as AppSocket);
  }
  return socket;
}

/** Resolves once the socket is connected, or rejects after `timeoutMs`. */
export function whenConnected(timeoutMs = 10_000): Promise<AppSocket> {
  const s = getSocket();
  if (s.connected) return Promise.resolve(s);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      s.off('connect', onConnect);
      reject(new Error('Could not reach the CallsFlow server. Check your connection and try again.'));
    }, timeoutMs);
    const onConnect = () => {
      clearTimeout(timer);
      resolve(s);
    };
    s.once('connect', onConnect);
    s.connect();
  });
}

/** Waits for the first of several events; rejects on timeout. */
export function waitForEvent<T = any>(events: string[], timeoutMs: number): Promise<{ event: string; payload: T }> {
  const s = getSocket();
  return new Promise((resolve, reject) => {
    const handlers = new Map<string, Listener>();
    const cleanup = () => {
      clearTimeout(timer);
      handlers.forEach((cb, event) => s.off(event, cb));
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('The server took too long to answer. Try again.'));
    }, timeoutMs);
    for (const event of events) {
      const cb: Listener = (payload: T) => {
        cleanup();
        resolve({ event, payload });
      };
      handlers.set(event, cb);
      s.on(event, cb);
    }
  });
}
