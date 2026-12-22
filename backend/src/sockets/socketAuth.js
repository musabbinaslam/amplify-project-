/**
 * Socket.IO handshake authentication, shared by the default (calls + notifications)
 * namespace and the /support namespace.
 *
 * Clients send a Firebase ID token as `auth: { token }` in the handshake. Use the
 * callback form on the client (`auth: (cb) => getIdToken().then((token) => cb({ token }))`)
 * so every reconnect presents a fresh token: ID tokens expire after an hour.
 */

const admin = require('../config/firebaseAdmin');

/** The ID token a client presented in the handshake, or '' when it sent none. */
function handshakeToken(socket) {
    const handshake = socket?.handshake || {};
    const header = String(handshake.headers?.authorization || '');
    const token = handshake.auth?.token
        || handshake.query?.token
        || (header.startsWith('Bearer ') ? header.slice(7) : '');
    return String(token || '').trim();
}

/**
 * `enforce` (default): a socket without a valid ID token is refused.
 * `log`: a socket that sends NO token is still accepted and logged, and keeps the old
 *        behaviour of trusting ids in its payloads. Only for the short window while
 *        browser tabs running the previous web build are still open. A socket that
 *        does send a token is always verified and bound to that user.
 */
function socketAuthMode() {
    return String(process.env.SOCKET_AUTH_MODE || '').trim().toLowerCase() === 'log' ? 'log' : 'enforce';
}

/** Middleware for the default namespace. Sets `socket.uid` from the verified token. */
async function authenticateCallSocket(socket, next) {
    socket.uid = null;
    socket.allowLegacyIdentity = false;

    const token = handshakeToken(socket);
    if (!token) {
        if (socketAuthMode() === 'log') {
            socket.allowLegacyIdentity = true;
            console.warn(
                `[SocketAuth] unauthenticated socket accepted (SOCKET_AUTH_MODE=log): id=${socket.id} `
                + `origin=${socket.handshake?.headers?.origin || 'n/a'} ip=${socket.handshake?.address || 'n/a'}`,
            );
            return next();
        }
        console.warn(`[SocketAuth] rejected socket without a token: id=${socket.id}`);
        return next(new Error('Missing auth token'));
    }

    if (!admin) return next(new Error('Auth service unavailable'));
    try {
        const decoded = await admin.auth().verifyIdToken(token);
        socket.uid = decoded.uid;
        return next();
    } catch (err) {
        console.warn(`[SocketAuth] handshake failed: id=${socket.id}: ${err.message}`);
        return next(new Error('Unauthorized'));
    }
}

/**
 * The user this socket may act as for one event, or null when it may not.
 *
 * An authenticated socket is always its token's user: an id in the payload is only
 * checked, never trusted, and one naming somebody else is refused. Sockets let in
 * without a token (SOCKET_AUTH_MODE=log only) fall back to the payload id.
 */
function actingUid(socket, claimedId, event) {
    const claimed = String(claimedId || '').trim();
    if (socket.uid) {
        if (claimed && claimed !== socket.uid) {
            console.warn(`[SocketAuth] ${event}: user ${socket.uid} named another user (${claimed}) — refused`);
            return null;
        }
        return socket.uid;
    }
    if (socket.allowLegacyIdentity) return claimed || null;
    return null;
}

module.exports = { handshakeToken, socketAuthMode, authenticateCallSocket, actingUid };
