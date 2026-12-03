import { io, type Socket } from 'socket.io-client';

let socket: Socket | null = null;

/**
 * Connect to the Socket.IO server and authenticate with the user's JWT token.
 * Returns the socket instance for reuse.
 */
export function connectSocket(token: string): Socket {
  if (socket?.connected) return socket;

  // Connect to the same origin as the frontend (same-origin WebSocket)
  socket = io('', {
    auth: { token },
    transports: ['websocket'],
  });

  socket.on('connect', () => {
    // eslint-disable-next-line no-console
    console.log('[Socket.IO] Connected:', socket!.id);
  });

  socket.on('disconnect', () => {
    // eslint-disable-next-line no-console
    console.log('[Socket.IO] Disconnected');
  });

  return socket;
}

/**
 * Get the connected Socket.IO instance.
 */
export function getSocket(): Socket | null {
  return socket;
}

/**
 * Disconnect the Socket.IO connection.
 */
export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
