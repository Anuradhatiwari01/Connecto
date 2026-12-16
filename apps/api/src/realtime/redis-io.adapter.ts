import type { INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';

/** Where clients connect. Kept away from the REST routes. */
export const WEBSOCKET_PATH = '/ws';
/** A chat message is at most 2000 characters, so a frame this size is generous. */
const MAX_FRAME_BYTES = 16 * 1024;

/**
 * Socket.IO over the app's HTTP server, with Redis pub/sub so a message sent through one API
 * instance reaches clients connected to another.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly connections: Redis[] = [];

  constructor(
    app: INestApplicationContext,
    private readonly redisUrl: string,
    private readonly allowedOrigin: string,
    private readonly log: Pick<Logger, 'warn'>,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: Partial<ServerOptions>): Server {
    const server = super.createIOServer(port, {
      ...options,
      path: WEBSOCKET_PATH,
      // Browsers may connect only from the web app. Other clients send no Origin header.
      cors: { origin: this.allowedOrigin },
      maxHttpBufferSize: MAX_FRAME_BYTES,
    }) as Server;

    // Pub/sub needs connections of its own: a subscribing connection cannot run other commands.
    const publisher = new Redis(this.redisUrl);
    const subscriber = publisher.duplicate();
    for (const connection of [publisher, subscriber]) {
      // Without a listener ioredis would crash the process on a connection error. It reconnects by itself.
      connection.on('error', (error: Error) => {
        this.log.warn(`Realtime Redis connection problem: ${error.message}`);
      });
      this.connections.push(connection);
    }
    server.adapter(createAdapter(publisher, subscriber));
    return server;
  }

  override async dispose(): Promise<void> {
    await super.dispose();
    await Promise.all(
      this.connections.map((connection) => connection.quit().catch(() => connection.disconnect())),
    );
  }
}
