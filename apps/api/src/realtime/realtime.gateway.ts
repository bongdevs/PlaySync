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
import { FeatureGuardService } from '../entitlements/feature-guard.service.js';
import { OrganizationService } from '../organizations/organization.service.js';
import { ACCESS_COOKIE } from '../security/cookie.service.js';
import { TokenService } from '../security/token.service.js';

type OverlaySocketData = {
  overlayId?: string;
  overlaySessionId?: string;
  overlayToken?: string;
};

@WebSocketGateway({
  namespace: '/matches',
  cors: { origin: getApiConfig().socketAllowedOrigins, credentials: true },
  transports: ['websocket', 'polling'],
})
export class RealtimeGateway {
  private readonly logger = new Logger(RealtimeGateway.name);
  @WebSocketServer() server!: Server;
  private timer?: NodeJS.Timeout;
  private dispatching = false;
  private lastDispatchFailureLoggedAt = 0;
  constructor(
    private readonly database: DatabaseService,
    private readonly overlays: OverlayService,
    private readonly overlayConnections: OverlayConnectionRegistry,
    private readonly entitlements: FeatureGuardService,
    private readonly tokens: TokenService,
    private readonly organizations: OrganizationService,
  ) {}

  afterInit() {
    this.timer = setInterval(() => void this.runOutboxDispatch(), 500);
  }
  handleConnection(client: Socket) {
    client.emit('realtime.ready', { heartbeatMs: 15_000 });
    this.logger.log(JSON.stringify({ event: 'socket.connected' }));
  }
  async handleDisconnect(client: Socket) {
    const data = client.data as OverlaySocketData;
    const overlayId = data.overlayId;
    const sessionId = data.overlaySessionId;
    if (overlayId) this.overlayConnections.remove(overlayId, client);
    if (sessionId) await this.overlays.closeSession(sessionId);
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
      const data = client.data as OverlaySocketData;
      data.overlayId = overlay.id;
      data.overlaySessionId = sessionId;
      data.overlayToken = body.token;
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
    const token = (client.data as OverlaySocketData).overlayToken;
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
    const match = await this.database.match.findFirst({
      where: { id: body.matchId, deletedAt: null },
      select: {
        id: true,
        organizationId: true,
        tournamentId: true,
        visibility: true,
        tournament: {
          select: { visibility: true, publishedAt: true, status: true },
        },
      },
    });
    if (!match) return { ok: false, code: 'MATCH_NOT_FOUND' };
    if (body.public) {
      if (
        !['PUBLIC', 'UNLISTED'].includes(match.visibility) ||
        !['PUBLIC', 'UNLISTED'].includes(match.tournament.visibility) ||
        !match.tournament.publishedAt ||
        ['DRAFT', 'ARCHIVED', 'SUSPENDED'].includes(match.tournament.status)
      )
        return { ok: false, code: 'MATCH_NOT_FOUND' };
    } else {
      const rawToken =
        typeof client.handshake.auth?.accessToken === 'string'
          ? client.handshake.auth.accessToken
          : this.cookie(client.handshake.headers.cookie, ACCESS_COOKIE);
      if (!rawToken) return { ok: false, code: 'AUTH_REQUIRED' };
      try {
        const principal = await this.tokens.verifyAccessToken(rawToken);
        const session = await this.database.userSession.findFirst({
          where: {
            id: principal.sessionId,
            userId: principal.userId,
            status: 'ACTIVE',
            expiresAt: { gt: new Date() },
            user: { status: 'ACTIVE', deletedAt: null },
          },
          select: { id: true },
        });
        if (!session) return { ok: false, code: 'AUTH_REQUIRED' };
        await this.organizations.assertPermissions(principal.userId, match.organizationId, [
          'fixtures.read',
        ]);
      } catch {
        return { ok: false, code: 'AUTH_REQUIRED' };
      }
      const room = `match:${match.id}`;
      const activeScorers = this.server.sockets.adapter.rooms.get(room)?.size ?? 0;
      try {
        await this.entitlements.assertCapacity(
          match.tournamentId,
          'max_active_scorers',
          activeScorers,
        );
      } catch {
        return { ok: false, code: 'ACTIVE_SCORER_LIMIT_REACHED' };
      }
    }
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

  private cookie(header: string | undefined, name: string): string | undefined {
    return header
      ?.split(';')
      .map((part) => part.trim().split('='))
      .find(([key]) => key === name)
      ?.slice(1)
      .join('=');
  }
  /**
   * One dispatch at a time: a slow database must not start overlapping runs that publish the
   * same events twice. Failures (for example while PostgreSQL restarts) are logged at most
   * once a minute and retried on the next tick.
   */
  async runOutboxDispatch(): Promise<void> {
    if (this.dispatching) return;
    this.dispatching = true;
    try {
      await this.dispatchOutbox();
    } catch (error) {
      const now = Date.now();
      if (now - this.lastDispatchFailureLoggedAt >= 60_000) {
        this.lastDispatchFailureLoggedAt = now;
        this.logger.warn(
          JSON.stringify({
            event: 'outbox.dispatch_failed',
            message: error instanceof Error ? error.message.slice(0, 300) : 'Unknown error',
          }),
        );
      }
    } finally {
      this.dispatching = false;
    }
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
