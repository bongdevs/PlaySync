import { Injectable } from '@nestjs/common';
import type { Socket } from 'socket.io';

@Injectable()
export class OverlayConnectionRegistry {
  private readonly connections = new Map<string, Set<Socket>>();

  add(overlayId: string, socket: Socket): void {
    const sockets = this.connections.get(overlayId) ?? new Set<Socket>();
    sockets.add(socket);
    this.connections.set(overlayId, sockets);
  }

  remove(overlayId: string, socket: Socket): void {
    const sockets = this.connections.get(overlayId);
    sockets?.delete(socket);
    if (!sockets?.size) this.connections.delete(overlayId);
  }

  /** Tell connected sources the configuration changed (e.g. a graphic was put on air). */
  notify(overlayId: string): void {
    for (const socket of this.connections.get(overlayId) ?? []) {
      socket.emit('overlay.config', { at: Date.now() });
    }
  }

  /** Play a celebration (FOUR, SIX, WICKET…) on every connected source right now. */
  cue(overlayId: string, eventType: string): void {
    const cueId = `cue-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    for (const socket of this.connections.get(overlayId) ?? []) {
      socket.emit('overlay.cue', { cueId, eventType });
    }
  }

  revoke(overlayId: string): void {
    for (const socket of this.connections.get(overlayId) ?? []) {
      socket.emit('overlay.revoked');
      socket.disconnect(true);
    }
    this.connections.delete(overlayId);
  }
}
