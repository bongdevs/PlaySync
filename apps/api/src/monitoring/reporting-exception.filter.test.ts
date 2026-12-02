import { BadRequestException, type ArgumentsHost } from '@nestjs/common';
import type { AbstractHttpAdapter } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';

import { ReportingExceptionFilter } from './reporting-exception.filter.js';

function httpHost() {
  const request = { method: 'POST', route: { path: '/organizations/:id/members' }, url: '/x?q=1' };
  const response = {};
  return {
    getType: () => 'http',
    getArgByIndex: (index: number) => (index === 0 ? request : response),
    getArgs: () => [request, response],
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ArgumentsHost;
}

function adapter() {
  const reply = vi.fn();
  const httpAdapter = {
    reply,
    isHeadersSent: vi.fn().mockReturnValue(false),
    end: vi.fn(),
  } as unknown as AbstractHttpAdapter;
  return { httpAdapter, reply };
}

describe('reporting exception filter', () => {
  it('reports unexpected errors with the route pattern only, then answers 500', () => {
    const report = vi.fn();
    const { httpAdapter, reply } = adapter();
    const filter = new ReportingExceptionFilter(report, httpAdapter);

    filter.catch(new Error('database is down'), httpHost());

    expect(report).toHaveBeenCalledWith(expect.any(Error), {
      status: 500,
      transport: 'http',
      method: 'POST',
      route: '/organizations/:id/members',
    });
    expect(reply).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ statusCode: 500 }),
      500,
    );
  });

  it('does not report client errors', () => {
    const report = vi.fn();
    const { httpAdapter, reply } = adapter();
    new ReportingExceptionFilter(report, httpAdapter).catch(
      new BadRequestException('bad input'),
      httpHost(),
    );

    expect(report).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledWith(expect.anything(), expect.anything(), 400);
  });
});
