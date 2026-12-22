import { AppState } from 'react-native';
import { queryClient } from '@/lib/queryClient';
import { toast } from '@/store/toast';
import { useAuth } from '@/store/auth';
import { getSocket } from './socket';

/**
 * App-wide live events (notifications, wallet, maintenance). Screens only need
 * to read their queries; this keeps them fresh.
 */
let stop: (() => void) | null = null;

export function startAppSocket(uid: string) {
  stopAppSocket();
  const socket = getSocket();

  // The server joins this socket to the signed-in user's room from its ID token;
  // the uid is sent only so a mismatch (stale sign-in) is refused rather than silent.
  const register = () => socket.emit('notification:register', { uid });
  // Socket.IO does not retry a handshake the server refused (for example the token
  // could not be refreshed at that moment), so retry here while this session runs.
  let retry: ReturnType<typeof setTimeout> | null = null;
  const onConnectError = () => {
    if (socket.active || retry) return; // network error: Socket.IO is already retrying
    retry = setTimeout(() => {
      retry = null;
      if (!socket.connected && !socket.active) socket.connect();
    }, 5000);
  };
  const onNotification = (row: { title?: string; priority?: string }) => {
    queryClient.invalidateQueries({ queryKey: ['notifications'] });
    if (row?.title) toast.info(row.title);
  };
  const refreshNotifications = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });
  const onWallet = () => queryClient.invalidateQueries({ queryKey: ['wallet'] });
  const onMaintenance = () => queryClient.invalidateQueries({ queryKey: ['maintenance'] });
  const onSuspicious = (data: { message?: string }) => {
    if (data?.message) toast.error(data.message);
    void useAuth.getState().refreshProfile();
  };
  const onRestart = (data: { message?: string }) => toast.info(data?.message ?? 'CallsFlow is restarting. You may need to go live again.');

  socket.on('connect', register);
  socket.on('connect_error', onConnectError);
  socket.on('notification:new', onNotification);
  socket.on('notification:updated', refreshNotifications);
  socket.on('notification:removed', refreshNotifications);
  socket.on('wallet:updated', onWallet);
  socket.on('maintenance:update', onMaintenance);
  socket.on('agent:suspicious_warning', onSuspicious);
  socket.on('agent:suspicious_warning_cleared', onSuspicious);
  socket.on('server:restarting', onRestart);

  if (socket.connected) register();
  else socket.connect();

  const appState = AppState.addEventListener('change', (next) => {
    if (next === 'active') {
      if (!socket.connected) socket.connect();
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });

  stop = () => {
    socket.emit('notification:unregister');
    socket.off('connect', register);
    socket.off('connect_error', onConnectError);
    if (retry) clearTimeout(retry);
    socket.off('notification:new', onNotification);
    socket.off('notification:updated', refreshNotifications);
    socket.off('notification:removed', refreshNotifications);
    socket.off('wallet:updated', onWallet);
    socket.off('maintenance:update', onMaintenance);
    socket.off('agent:suspicious_warning', onSuspicious);
    socket.off('agent:suspicious_warning_cleared', onSuspicious);
    socket.off('server:restarting', onRestart);
    appState.remove();
    socket.disconnect();
  };
}

export function stopAppSocket() {
  stop?.();
  stop = null;
}
