import { Server } from 'socket.io';
import { verifyAccessToken } from '../utils/jwt.js';
import { corsOrigins } from '../config/env.js';
import logger from '../utils/logger.js';

let io = null;

export const roomFor = (buildingId, role) => `building:${buildingId}:${role.toLowerCase()}`;

export function initSocket(httpServer) {
  io = new Server(httpServer, { cors: { origin: corsOrigins, credentials: true } });

  // Mismo JWT que la API REST: un WebSocket abierto no puede ser una puerta trasera.
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('Falta el token de acceso'));
    try {
      const payload = verifyAccessToken(token);
      socket.data.user = { id: payload.sub, role: payload.role, buildingId: payload.buildingId };
      return next();
    } catch {
      return next(new Error('Token inválido o expirado'));
    }
  });

  io.on('connection', (socket) => {
    const { role, buildingId, id } = socket.data.user;
    socket.join(roomFor(buildingId, role));
    logger.info({ userId: id, role }, 'Cliente conectado por WebSocket');
  });

  return io;
}

export const getIo = () => io;

export function closeSocket() {
  io?.close();
  io = null;
}
