import { io, Socket } from 'socket.io-client';

let activeSocket: Socket | null = null;

export function connectPokerSocket(token: string): Socket {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }

  activeSocket = io({
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });

  return activeSocket;
}

export function getActiveSocket(): Socket | null {
  return activeSocket;
}

export function disconnectPokerSocket(): void {
  if (activeSocket) {
    activeSocket.disconnect();
    activeSocket = null;
  }
}
