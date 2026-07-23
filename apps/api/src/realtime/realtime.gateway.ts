import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { DatabaseService } from '../database/database.service.js';

@WebSocketGateway({
  namespace: '/matches',
  cors: { origin: true, credentials: true },
  transports: ['websocket', 'polling'],
})
export class RealtimeGateway {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server!: Server;
  private timer?: NodeJS.Timeout;
  constructor(private readonly database: DatabaseService) {}

  afterInit() {
    this.timer = setInterval(() => void this.dispatchOutbox(), 500);
  }
  handleConnection(client: Socket) {
    client.emit('realtime.ready', { heartbeatMs: 15_000 });
    this.logger.log(JSON.stringify({ event: 'socket.connected', socketId: client.id }));
  }
  handleDisconnect(client: Socket) {
    this.logger.log(JSON.stringify({ event: 'socket.disconnected', socketId: client.id }));
  }
  @SubscribeMessage('match.subscribe')
  async subscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { matchId?: string; public?: boolean },
  ) {
    if (!body.matchId) return { ok: false, code: 'MATCH_ID_REQUIRED' };
    if (!body.public && !client.handshake.auth?.accessToken && !client.handshake.headers.cookie)
      return { ok: false, code: 'AUTH_REQUIRED' };
    const match = await this.database.match.findFirst({
      where: { id: body.matchId, deletedAt: null },
      select: { id: true },
    });
    if (!match) return { ok: false, code: 'MATCH_NOT_FOUND' };
    await client.join(`match:${match.id}`);
    const snapshot = await this.database.matchSnapshot.findFirst({
      where: { matchId: match.id },
      orderBy: { sequence: 'desc' },
    });
    client.emit(
      'match.snapshot',
      snapshot
        ? { sequence: snapshot.sequence, state: snapshot.state }
        : { sequence: 0, state: null },
    );
    return { ok: true, room: `match:${match.id}` };
  }
  private async dispatchOutbox() {
    const events = await this.database.outboxEvent.findMany({
      where: { status: 'PENDING', availableAt: { lte: new Date() } },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    for (const event of events) {
      this.server.to(`match:${event.aggregateId}`).emit('match.update', {
        eventId: event.id,
        eventType: event.eventType,
        payload: event.payload,
      });
      await this.database.outboxEvent.update({
        where: { id: event.id },
        data: { status: 'PUBLISHED', publishedAt: new Date() },
      });
    }
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
