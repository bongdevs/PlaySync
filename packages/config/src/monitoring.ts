/**
 * Provider-neutral error reporting. Every report is written to stderr as one JSON line (for any
 * log aggregator) and, when `ERROR_REPORT_WEBHOOK_URL` is set, POSTed to that URL — a Slack or
 * Discord incoming webhook, an alerting relay, or an error tracker's ingest bridge.
 *
 * Reports never carry request bodies, headers, cookies or query strings.
 */
export type ErrorContext = Record<string, string | number | boolean | undefined>;

export type ErrorReport = {
  service: string;
  release: string;
  environment: string;
  timestamp: string;
  name: string;
  message: string;
  stack?: string;
  context: ErrorContext;
  /** Plain-text summary so chat webhooks (Slack `text`, Discord `content`) render it. */
  text: string;
  content: string;
};

export type ErrorReporter = (error: unknown, context?: ErrorContext) => void;

export type ErrorReporterOptions = {
  service: string;
  release: string;
  environment: string;
  webhookUrl?: string | undefined;
  /** Most webhook posts per rolling minute; extra reports are only logged. */
  maxPerMinute?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  now?: () => Date;
};

const SECRET_PATTERN =
  /((?:password|passwd|secret|token|authorization|cookie|api[_-]?key)["'\s:=]+)[^\s"',;&]+/gi;

function redact(value: string): string {
  return value.replace(SECRET_PATTERN, '$1[redacted]');
}

export function buildErrorReport(
  error: unknown,
  context: ErrorContext,
  options: Pick<ErrorReporterOptions, 'service' | 'release' | 'environment'>,
  now = new Date(),
): ErrorReport {
  const name = error instanceof Error ? error.name : 'NonError';
  const message = redact(
    (error instanceof Error ? error.message : String(error)).slice(0, 1000) || 'Unknown error',
  );
  const stack = error instanceof Error && error.stack ? redact(error.stack.slice(0, 4000)) : '';
  const cleanContext = Object.fromEntries(
    Object.entries(context)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [
        key,
        typeof value === 'string' ? redact(value.slice(0, 300)) : value,
      ]),
  ) as ErrorContext;
  const where = [cleanContext.method, cleanContext.route ?? cleanContext.job]
    .filter(Boolean)
    .join(' ');
  const text =
    `[${options.environment}] ${options.service}@${options.release}: ${name}: ${message}${
      where ? ` (${where})` : ''
    }`.slice(0, 1900);
  return {
    service: options.service,
    release: options.release,
    environment: options.environment,
    timestamp: now.toISOString(),
    name,
    message,
    ...(stack ? { stack } : {}),
    context: cleanContext,
    text,
    content: text,
  };
}

export function createErrorReporter(options: ErrorReporterOptions): ErrorReporter {
  const maxPerMinute = options.maxPerMinute ?? 20;
  const timeoutMs = options.timeoutMs ?? 3_000;
  const send = options.fetchImpl ?? fetch;
  const log = options.log ?? ((line: string) => console.error(line));
  const now = options.now ?? (() => new Date());
  let windowStart = 0;
  let sentInWindow = 0;

  return (error, context = {}) => {
    try {
      const at = now();
      const report = buildErrorReport(error, context, options, at);
      log(
        JSON.stringify({ event: 'error_report', ...report, text: undefined, content: undefined }),
      );
      if (!options.webhookUrl) return;
      if (at.getTime() - windowStart >= 60_000) {
        windowStart = at.getTime();
        sentInWindow = 0;
      }
      if (sentInWindow >= maxPerMinute) return;
      sentInWindow += 1;
      void send(options.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(report),
        signal: AbortSignal.timeout(timeoutMs),
      }).catch(() => undefined);
    } catch {
      // Reporting must never become a second failure.
    }
  };
}
