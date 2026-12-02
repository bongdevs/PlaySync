import { type ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { ErrorReporter } from '@playsync/config/monitoring';
import type { Request } from 'express';

/** Reports unexpected failures (non-HTTP errors and 5xx responses), then answers as Nest would. */
@Catch()
export class ReportingExceptionFilter extends BaseExceptionFilter {
  constructor(
    private readonly report: ErrorReporter,
    ...parent: ConstructorParameters<typeof BaseExceptionFilter>
  ) {
    super(...parent);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500) {
      const context: Record<string, string | number> = { status, transport: host.getType() };
      if (host.getType() === 'http') {
        const request = host.switchToHttp().getRequest<Request>();
        const route = (request.route as { path?: string } | undefined)?.path;
        context.method = request.method;
        // The matched route pattern, never the raw URL with ids or query strings.
        context.route = route ?? 'unmatched';
      }
      this.report(exception, context);
    }
    super.catch(exception, host);
  }
}
