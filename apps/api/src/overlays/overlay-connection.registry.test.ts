import { describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { OverlayConnectionRegistry } from './overlay-connection.registry.js';

describe('OverlayConnectionRegistry', () => {
  it('disconnects active browser sources immediately after rotation or disable', () => {
    const emit = vi.fn();
    const disconnect = vi.fn();
    const socket = {
      emit,
      disconnect,
    } as unknown as Socket;
    const registry = new OverlayConnectionRegistry();
    registry.add('overlay-id', socket);
    registry.revoke('overlay-id');
    expect(emit).toHaveBeenCalledWith('overlay.revoked');
    expect(disconnect).toHaveBeenCalledWith(true);
  });

  it('does not retain removed connections', () => {
    const disconnect = vi.fn();
    const socket = {
      emit: vi.fn(),
      disconnect,
    } as unknown as Socket;
    const registry = new OverlayConnectionRegistry();
    registry.add('overlay-id', socket);
    registry.remove('overlay-id', socket);
    registry.revoke('overlay-id');
    expect(disconnect).not.toHaveBeenCalled();
  });
});
