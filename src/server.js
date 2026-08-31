import http from 'node:http';
import app from './app.js';
import { env } from './config/env.js';
import logger from './utils/logger.js';
import { initSocket, closeSocket } from './realtime/socket.js';
import { registerAlertSubscriber } from './events/subscribers/alertSocket.js';

const server = http.createServer(app);

initSocket(server);
registerAlertSubscriber();

server.listen(env.PORT, () => logger.info(`API escuchando en el puerto ${env.PORT}`));

function shutdown(signal) {
  logger.info(`${signal} recibido, cerrando servidor`);
  closeSocket();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export { server };
