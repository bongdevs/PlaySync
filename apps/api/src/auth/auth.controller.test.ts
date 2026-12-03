import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { CSRF_COOKIE } from '../security/cookie.service.js';
import { AuthController } from './auth.controller.js';

function controller() {
  const cookies = { setCsrf: vi.fn() };
  const crypto = { randomToken: vi.fn().mockReturnValue('n'.repeat(43)) };
  return {
    cookies,
    crypto,
    auth: new AuthController({} as never, cookies as never, crypto as never),
  };
}

describe('csrf token endpoint', () => {
  it("keeps the browser's current token so other open tabs stay valid", () => {
    const { auth, cookies, crypto } = controller();
    const current = 'c'.repeat(43);

    const result = auth.csrf(
      { cookies: { [CSRF_COOKIE]: current } } as unknown as Request,
      {} as Response,
    );

    expect(result).toEqual({ csrfToken: current });
    expect(crypto.randomToken).not.toHaveBeenCalled();
    expect(cookies.setCsrf).toHaveBeenCalledWith({}, current);
  });

  it('issues a new token when there is none or it is malformed', () => {
    const { auth, crypto } = controller();

    expect(auth.csrf({ cookies: {} } as unknown as Request, {} as Response)).toEqual({
      csrfToken: 'n'.repeat(43),
    });
    expect(
      auth.csrf({ cookies: { [CSRF_COOKIE]: 'x;y' } } as unknown as Request, {} as Response),
    ).toEqual({ csrfToken: 'n'.repeat(43) });
    expect(crypto.randomToken).toHaveBeenCalledTimes(2);
  });
});
