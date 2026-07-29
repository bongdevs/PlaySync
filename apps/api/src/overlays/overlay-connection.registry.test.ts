import { describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { OverlayConnectionRegistry } from './overlay-connection.registry.js';

describe('OverlayConnectionRegistry', () => {
  it('disconnects active browser sources immediately after rotation or disable', () => {
    const socket = {
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as Socket;
    const registry = new OverlayConnectionRegistry();
    registry.add('overlay-id', socket);
    registry.revoke('overlay-id');
    expect(socket.emit).toHaveBeenCalledWith('overlay.revoked');
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('does not retain removed connections', () => {
    const socket = {
      emit: vi.fn(),
      disconnect: vi.fn(),
    } as unknown as Socket;
    const registry = new OverlayConnectionRegistry();
    registry.add('overlay-id', socket);
    registry.remove('overlay-id', socket);
    registry.revoke('overlay-id');
    expect(socket.disconnect).not.toHaveBeenCalled();
  });
});
