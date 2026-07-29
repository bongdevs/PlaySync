import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getApiConfig } from '@playsync/config';
import { Prisma } from '@playsync/database';
import { project, rebuild } from '@playsync/cricket-engine';
import {
  defaultOverlayConfig,
  overlayConfigSchema,
  type OverlayConfig,
  type OverlaySnapshot,
} from '@playsync/overlay-sdk';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';
import { StorageProvider } from '../infrastructure/storage.provider.js';
import { OrganizationService } from '../organizations/organization.service.js';
import { CryptoService } from '../security/crypto.service.js';
import { OverlayConnectionRegistry } from './overlay-connection.registry.js';

type UpdateInput = {
  enabled?: boolean | undefined;
  expiresAt?: Date | null | undefined;
  configuration?: Record<string, unknown> | undefined;
};
type IssuedOverlay = {
  id: string;
  enabled: boolean;
  expiresAt: Date | null;
  tokenHint: string;
  configuration: OverlayConfig;
  createdAt: Date;
  rotatedAt: Date | null;
  lastUsedAt: Date | null;
  token: string;
  baseUrl: string;
};

@Injectable()
export class OverlayService {
  private readonly config = getApiConfig();

  constructor(
    private readonly database: DatabaseService,
    private readonly organizations: OrganizationService,
    private readonly crypto: CryptoService,
    private readonly storage: StorageProvider,
    private readonly connections: OverlayConnectionRegistry,
  ) {}

  private async authorize(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
  ) {
    await this.organizations.assertPermissions(userId, organizationId, ['overlays.manage']);
    const match = await this.database.match.findFirst({
      where: { id: matchId, organizationId, tournamentId, deletedAt: null },
      select: { id: true },
    });
    if (!match) {
      throw new NotFoundException({ code: 'MATCH_NOT_FOUND', message: 'Match not found.' });
    }
  }

  private publicUrl(token: string): string {
    return `${this.config.overlayUrl}/o/${token}`;
  }

  async studio(userId: string, organizationId: string, tournamentId: string, matchId: string) {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    const overlay = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!overlay) return { overlay: null };
    return {
      overlay: {
        id: overlay.id,
        enabled: overlay.enabled,
        expiresAt: overlay.expiresAt,
        tokenHint: overlay.tokenHint,
        configuration: overlayConfigSchema.parse({
          ...defaultOverlayConfig,
          ...(overlay.configuration as object),
        }),
        baseUrl: null,
        createdAt: overlay.createdAt,
        rotatedAt: overlay.rotatedAt,
        lastUsedAt: overlay.lastUsedAt,
      },
    };
  }

  async issue(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    expiresAt?: Date | null,
  ): Promise<IssuedOverlay> {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'OVERLAY_EXPIRY_INVALID',
        message: 'Overlay expiry must be in the future.',
      });
    }
    const existing = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
    });
    if (existing) return this.rotate(userId, organizationId, tournamentId, matchId, expiresAt);
    const token = this.crypto.randomToken(32);
    const overlay = await this.database.overlayAccess.create({
      data: {
        organizationId,
        tournamentId,
        matchId,
        tokenHash: this.crypto.hashToken(token),
        tokenHint: token.slice(-8),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
        createdById: userId,
        configuration: defaultOverlayConfig,
      },
    });
    await this.audit(overlay.id, organizationId, tournamentId, userId, 'overlay.issued');
    return { ...this.organizerView(overlay), token, baseUrl: this.publicUrl(token) };
  }

  async rotate(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    expiresAt?: Date | null,
  ): Promise<IssuedOverlay> {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    const current = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!current) return this.issue(userId, organizationId, tournamentId, matchId, expiresAt);
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'OVERLAY_EXPIRY_INVALID',
        message: 'Overlay expiry must be in the future.',
      });
    }
    const token = this.crypto.randomToken(32);
    const overlay = await this.database.overlayAccess.update({
      where: { id: current.id },
      data: {
        tokenHash: this.crypto.hashToken(token),
        tokenHint: token.slice(-8),
        expiresAt: expiresAt === undefined ? current.expiresAt : expiresAt,
        enabled: true,
        rotatedAt: new Date(),
      },
    });
    this.connections.revoke(overlay.id);
    await this.audit(overlay.id, organizationId, tournamentId, userId, 'overlay.rotated');
    return { ...this.organizerView(overlay), token, baseUrl: this.publicUrl(token) };
  }

  async update(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    input: UpdateInput,
  ) {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    const current = await this.requiredOrganizerOverlay(organizationId, tournamentId, matchId);
    if (input.expiresAt && input.expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'OVERLAY_EXPIRY_INVALID',
        message: 'Overlay expiry must be in the future.',
      });
    }
    const configuration = input.configuration
      ? overlayConfigSchema.parse({
          ...defaultOverlayConfig,
          ...(current.configuration as object),
          ...input.configuration,
        })
      : undefined;
    const overlay = await this.database.overlayAccess.update({
      where: { id: current.id },
      data: {
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt } : {}),
        ...(configuration ? { configuration } : {}),
      },
    });
    if (input.enabled === false) this.connections.revoke(overlay.id);
    await this.audit(overlay.id, organizationId, tournamentId, userId, 'overlay.updated');
    return this.organizerView(overlay);
  }

  async uploadSponsor(
    userId: string,
    organizationId: string,
    tournamentId: string,
    matchId: string,
    file: Express.Multer.File | undefined,
  ) {
    await this.authorize(userId, organizationId, tournamentId, matchId);
    if (!file)
      throw new BadRequestException({ code: 'FILE_REQUIRED', message: 'Choose an image.' });
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      throw new BadRequestException({
        code: 'FILE_TYPE_INVALID',
        message: 'Use a JPG, PNG, or WebP image.',
      });
    }
    if (file.size > this.config.auth.maxUploadBytes) {
      throw new BadRequestException({
        code: 'FILE_TOO_LARGE',
        message: 'The file exceeds the upload limit.',
      });
    }
    const overlay = await this.requiredOrganizerOverlay(organizationId, tournamentId, matchId);
    const extension = file.mimetype === 'image/jpeg' ? 'jpg' : file.mimetype.split('/')[1];
    const key = `${organizationId}/overlays/${overlay.id}/${randomUUID()}-sponsor.${extension}`;
    await this.storage.put(key, file.buffer);
    try {
      const asset = await this.database.fileAsset.create({
        data: {
          organizationId,
          tournamentId,
          uploadedById: userId,
          storageDriver: this.config.storage.driver,
          storageKey: key,
          originalName: file.originalname.slice(0, 255),
          contentType: file.mimetype,
          byteSize: file.size,
          checksumSha256: createHash('sha256').update(file.buffer).digest('hex'),
          ownerType: 'OverlayAccess',
          ownerId: overlay.id,
          metadata: { kind: 'sponsor-logo' },
        },
      });
      const configuration = overlayConfigSchema.parse({
        ...defaultOverlayConfig,
        ...(overlay.configuration as object),
        sponsorFileId: asset.id,
      });
      await this.database.overlayAccess.update({
        where: { id: overlay.id },
        data: { configuration },
      });
      await this.audit(
        overlay.id,
        organizationId,
        tournamentId,
        userId,
        'overlay.sponsor_uploaded',
      );
      return { fileAssetId: asset.id, url: `${this.config.apiUrl}/uploads/${asset.id}` };
    } catch (error) {
      await this.storage.delete(key);
      throw error;
    }
  }

  async resolveToken(token: string) {
    if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw this.denied();
    const overlay = await this.database.overlayAccess.findUnique({
      where: { tokenHash: this.crypto.hashToken(token) },
    });
    if (
      !overlay ||
      !overlay.enabled ||
      overlay.revokedAt ||
      (overlay.expiresAt && overlay.expiresAt <= new Date())
    ) {
      throw this.denied();
    }
    return overlay;
  }

  async snapshot(token: string): Promise<OverlaySnapshot> {
    const overlay = await this.resolveToken(token);
    const match = await this.database.match.findFirst({
      where: { id: overlay.matchId, deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        roundLabel: true,
        status: true,
        tournament: {
          select: { name: true, sponsorInfo: true },
        },
        participants: {
          where: { deletedAt: null },
          orderBy: { displayOrder: 'asc' },
          select: {
            side: true,
            slotLabel: true,
            team: {
              select: {
                id: true,
                name: true,
                shortName: true,
                primaryColor: true,
                logoFileId: true,
                rosters: {
                  where: { tournamentId: overlay.tournamentId, deletedAt: null, status: 'ACTIVE' },
                  orderBy: [{ isCaptain: 'desc' }, { jerseyNumber: 'asc' }],
                  select: {
                    shirtNumber: true,
                    roleLabel: true,
                    isCaptain: true,
                    isWicketkeeper: true,
                    player: { select: { id: true, displayName: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!match) throw this.denied();
    const [events, latest, tournamentMatches] = await Promise.all([
      this.database.matchEvent.findMany({
        where: { matchId: match.id },
        orderBy: { sequence: 'asc' },
      }),
      this.database.matchSnapshot.findFirst({
        where: { matchId: match.id },
        orderBy: { sequence: 'desc' },
        select: { sequence: true },
      }),
      this.database.match.findMany({
        where: { tournamentId: overlay.tournamentId, deletedAt: null },
        select: {
          participants: {
            where: { deletedAt: null, teamId: { not: null } },
            orderBy: { displayOrder: 'asc' },
            select: { teamId: true, team: { select: { name: true } } },
          },
          events: { orderBy: { sequence: 'asc' } },
        },
      }),
    ]);
    const state = project(
      rebuild(
        events.map((event) => ({
          sequence: event.sequence,
          id: event.id,
          commandId: event.commandId,
          type: event.eventType as never,
          version: event.eventVersion,
          payload: event.payload as Record<string, unknown>,
          occurredAt: event.occurredAt.toISOString(),
        })),
        { overs: 20 },
      ),
    );
    const configuration = overlayConfigSchema.parse({
      ...defaultOverlayConfig,
      ...(overlay.configuration as object),
    });
    const teams = match.participants.slice(0, 2).map((participant, index) => {
      const team = participant.team;
      return {
        id: team?.id ?? null,
        name: team?.name ?? participant.slotLabel ?? `Team ${index + 1}`,
        shortName: team?.shortName ?? team?.name ?? participant.slotLabel ?? `T${index + 1}`,
        color: index === 0 ? configuration.homeColor : configuration.awayColor,
        logoUrl: team?.logoFileId ? `${this.config.apiUrl}/uploads/${team.logoFileId}` : null,
        side: (index === 0 ? 'HOME' : 'AWAY') as 'HOME' | 'AWAY',
        players:
          team?.rosters.map((roster) => ({
            id: roster.player.id,
            name: roster.player.displayName,
            shirtNumber: roster.shirtNumber,
            role: roster.roleLabel,
            captain: roster.isCaptain,
            wicketkeeper: roster.isWicketkeeper,
          })) ?? [],
      };
    });
    const standings = new Map<
      string,
      {
        teamId: string;
        name: string;
        played: number;
        won: number;
        lost: number;
        tied: number;
        points: number;
      }
    >();
    for (const fixture of tournamentMatches) {
      for (const participant of fixture.participants) {
        if (participant.teamId && participant.team) {
          standings.set(
            participant.teamId,
            standings.get(participant.teamId) ?? {
              teamId: participant.teamId,
              name: participant.team.name,
              played: 0,
              won: 0,
              lost: 0,
              tied: 0,
              points: 0,
            },
          );
        }
      }
      if (fixture.participants.length < 2 || !fixture.events.length) continue;
      const fixtureState = rebuild(
        fixture.events.map((event) => ({
          sequence: event.sequence,
          id: event.id,
          commandId: event.commandId,
          type: event.eventType as never,
          version: event.eventVersion,
          payload: event.payload as Record<string, unknown>,
          occurredAt: event.occurredAt.toISOString(),
        })),
        { overs: 20 },
      );
      if (!fixtureState.result) continue;
      const home = fixture.participants[0]?.teamId;
      const away = fixture.participants[1]?.teamId;
      if (!home || !away) continue;
      const homeRow = standings.get(home);
      const awayRow = standings.get(away);
      if (!homeRow || !awayRow) continue;
      homeRow.played += 1;
      awayRow.played += 1;
      if (fixtureState.result.tie || fixtureState.result.noResult) {
        homeRow.tied += 1;
        awayRow.tied += 1;
        homeRow.points += 1;
        awayRow.points += 1;
      } else if (fixtureState.result.winner === 'A') {
        homeRow.won += 1;
        awayRow.lost += 1;
        homeRow.points += 2;
      } else if (fixtureState.result.winner === 'B') {
        awayRow.won += 1;
        homeRow.lost += 1;
        awayRow.points += 2;
      }
    }
    const sponsors = Array.isArray(match.tournament.sponsorInfo)
      ? (match.tournament.sponsorInfo as Array<{ name?: string }>)
      : [];
    await this.database.overlayAccess.update({
      where: { id: overlay.id },
      data: { lastUsedAt: new Date() },
    });
    return {
      overlayId: overlay.id,
      sequence: latest?.sequence ?? 0,
      enabled: overlay.enabled,
      expiresAt: overlay.expiresAt?.toISOString() ?? null,
      configuration,
      match: {
        code: match.code,
        name: match.name,
        roundLabel: match.roundLabel,
        status: match.status,
        tournamentName: match.tournament.name,
      },
      teams,
      standings: [...standings.values()].sort(
        (left, right) =>
          right.points - left.points || right.won - left.won || left.name.localeCompare(right.name),
      ),
      score: state,
      sponsor: sponsors[0]?.name
        ? {
            name: sponsors[0].name,
            logoUrl: configuration.sponsorFileId
              ? `${this.config.apiUrl}/uploads/${configuration.sponsorFileId}`
              : null,
          }
        : configuration.sponsorFileId
          ? {
              name: 'Sponsor',
              logoUrl: `${this.config.apiUrl}/uploads/${configuration.sponsorFileId}`,
            }
          : null,
      generatedAt: new Date().toISOString(),
    };
  }

  async openSession(token: string, clientNonce: string, preview: boolean) {
    const overlay = await this.resolveToken(token);
    const session = await this.database.overlaySession.create({
      data: { overlayId: overlay.id, clientNonce: clientNonce.slice(0, 80), preview },
    });
    return { overlay, sessionId: session.id };
  }

  closeSession(sessionId: string) {
    return this.database.overlaySession.updateMany({
      where: { id: sessionId, disconnectedAt: null },
      data: { lastSeenAt: new Date(), disconnectedAt: new Date() },
    });
  }

  private organizerView(overlay: {
    id: string;
    enabled: boolean;
    expiresAt: Date | null;
    tokenHint: string;
    configuration: Prisma.JsonValue;
    createdAt: Date;
    rotatedAt: Date | null;
    lastUsedAt: Date | null;
  }) {
    return {
      id: overlay.id,
      enabled: overlay.enabled,
      expiresAt: overlay.expiresAt,
      tokenHint: overlay.tokenHint,
      configuration: overlayConfigSchema.parse({
        ...defaultOverlayConfig,
        ...(overlay.configuration as object),
      }),
      createdAt: overlay.createdAt,
      rotatedAt: overlay.rotatedAt,
      lastUsedAt: overlay.lastUsedAt,
    };
  }

  private async requiredOrganizerOverlay(
    organizationId: string,
    tournamentId: string,
    matchId: string,
  ) {
    const overlay = await this.database.overlayAccess.findFirst({
      where: { organizationId, tournamentId, matchId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!overlay) {
      throw new NotFoundException({
        code: 'OVERLAY_NOT_ISSUED',
        message: 'Issue an overlay token first.',
      });
    }
    return overlay;
  }

  private denied() {
    return new ForbiddenException({
      code: 'OVERLAY_ACCESS_DENIED',
      message: 'This overlay is unavailable.',
    });
  }

  private async audit(
    overlayId: string,
    organizationId: string,
    tournamentId: string,
    actorUserId: string,
    action: string,
  ) {
    await this.database.auditLog.create({
      data: {
        organizationId,
        tournamentId,
        actorUserId,
        actorType: 'USER',
        action,
        entityType: 'OVERLAY_ACCESS',
        entityId: overlayId,
        metadata: {},
      },
    });
  }
}
