import { io, type Socket } from 'socket.io-client';
import { getIdToken } from '@/lib/api';
import { API_URL, DEMO } from '@/lib/config';

type Handler = (payload: any) => void;
export type SupportSocket = { on: (event: string, handler: Handler) => void; off: (event: string, handler: Handler) => void; emit: (event: string, payload?: unknown) => void; connected: boolean };

let socket: Socket | null = null;
let users = 0;

const demoSocket: SupportSocket = { on: () => {}, off: () => {}, emit: () => {}, connected: true };

/**
 * Shared connection to the `/support` chat namespace (agents and the support desk).
 * The server checks a fresh Firebase ID token on every (re)connect.
 * Call `releaseSupportSocket()` once for each `acquireSupportSocket()`.
 */
export function acquireSupportSocket(): SupportSocket {
  if (DEMO) return demoSocket;
  users += 1;
  if (!socket) {
    socket = io(`${API_URL}/support`, {
      transports: ['websocket'],
      auth: (cb) => {
        getIdToken()
          .then((token) => cb({ token: token ?? '' }))
          .catch(() => cb({ token: '' }));
      },
    });
  }
  return socket;
}

export function releaseSupportSocket() {
  if (DEMO) return;
  users = Math.max(0, users - 1);
  if (users === 0 && socket) {
    socket.disconnect();
    socket = null;
  }
}
