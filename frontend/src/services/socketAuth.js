import useAuthStore from '../store/authStore';

/**
 * Socket.IO `auth` option for the backend's default namespace. The server only
 * accepts a connection that presents a valid Firebase ID token. Passing this
 * function (rather than a token) makes every reconnect ask for a fresh one:
 * ID tokens expire after an hour.
 */
export function socketAuth(cb) {
  Promise.resolve()
    .then(() => useAuthStore.getState().getIdToken())
    .then((token) => cb({ token: token || '' }))
    .catch(() => cb({ token: '' }));
}

/**
 * Socket.IO retries dropped connections by itself, but not a handshake the server
 * refused. A refusal can be momentary (the token could not be refreshed just then),
 * so try again every few seconds for as long as `shouldRetry()` says the socket is
 * still wanted.
 */
export function retryRefusedHandshake(socket, shouldRetry, delayMs = 5000) {
  socket.on('connect_error', () => {
    if (socket.active) return; // network error: Socket.IO is already retrying
    setTimeout(() => {
      if (!socket.connected && !socket.active && shouldRetry()) socket.connect();
    }, delayMs);
  });
}
