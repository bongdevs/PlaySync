import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { getApiConfig } from '@playsync/config';
import { DatabaseService } from '../database/database.service.js';
import { OverlayConnectionRegistry } from '../overlays/overlay-connection.registry.js';
import { OverlayService } from '../overlays/overlay.service.js';

@WebSocketGateway({
  namespace: '/matches',
  cors: { origin: getApiConfig().socketAllowedOrigins, credentials: true },
  transports: ['websocket', 'polling'],
})
export class RealtimeGateway {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server!: Server;
  private timer?: NodeJS.Timeout;
  constructor(
    private readonly database: DatabaseService,
    private readonly overlays: OverlayService,
    private readonly overlayConnections: OverlayConnectionRegistry,
  ) {}

  afterInit() {
    this.timer = setInterval(() => void this.dispatchOutbox(), 500);
  }
  handleConnection(client: Socket) {
    client.emit('realtime.ready', { heartbeatMs: 15_000 });
    this.logger.log(JSON.stringify({ event: 'socket.connected' }));
  }
  handleDisconnect(client: Socket) {
    const overlayId = client.data.overlayId as string | undefined;
    const sessionId = client.data.overlaySessionId as string | undefined;
    if (overlayId) this.overlayConnections.remove(overlayId, client);
    if (sessionId) void this.overlays.closeSession(sessionId);
    this.logger.log(
      JSON.stringify({
        event: 'socket.disconnected',
        audience: overlayId ? 'overlay' : 'authenticated',
      }),
    );
  }

  @SubscribeMessage('overlay.subscribe')
  async subscribeOverlay(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { token?: string; clientNonce?: string; preview?: boolean },
  ) {
    if (!body.token || !body.clientNonce) return { ok: false, code: 'OVERLAY_TOKEN_REQUIRED' };
    try {
      const { overlay, sessionId } = await this.overlays.openSession(
        body.token,
        body.clientNonce,
        Boolean(body.preview),
      );
      client.data.overlayId = overlay.id;
      client.data.overlaySessionId = sessionId;
      client.data.overlayToken = body.token;
      this.overlayConnections.add(overlay.id, client);
      await client.join(`overlay:${overlay.id}`);
      client.emit('overlay.ready', { heartbeatMs: 15_000 });
      return { ok: true };
    } catch {
      return { ok: false, code: 'OVERLAY_ACCESS_DENIED' };
    }
  }

  @SubscribeMessage('overlay.heartbeat')
  async overlayHeartbeat(@ConnectedSocket() client: Socket) {
    const token = client.data.overlayToken as string | undefined;
    if (!token) return { ok: false, code: 'OVERLAY_NOT_SUBSCRIBED' };
    try {
      await this.overlays.resolveToken(token);
      return { ok: true };
    } catch {
      client.emit('overlay.revoked');
      client.disconnect(true);
      return { ok: false, code: 'OVERLAY_ACCESS_DENIED' };
    }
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
      const overlayAccesses = await this.database.overlayAccess.findMany({
        where: {
          matchId: event.aggregateId,
          enabled: true,
          revokedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        select: { id: true },
      });
      const payload = event.payload as {
        sequence?: number;
        eventType?: string;
        payload?: Record<string, unknown>;
      };
      for (const overlay of overlayAccesses) {
        this.server.to(`overlay:${overlay.id}`).emit('overlay.update', {
          eventId: event.id,
          sequence: payload.sequence ?? 0,
          eventType: payload.eventType ?? event.eventType,
          payload: payload.payload ?? {},
        });
      }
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
