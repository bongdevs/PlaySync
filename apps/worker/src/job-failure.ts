import type { ErrorReporter } from '@playsync/config/monitoring';
import type { PrismaClient } from '@playsync/database';

let reporter: ErrorReporter | undefined;

/** Installs the process-wide error reporter (set once by `main.ts`). */
export function setWorkerErrorReporter(next: ErrorReporter | undefined): void {
  reporter = next;
}

/**
 * Records a failed background run: a JSON log line, a `BackgroundJobFailure` row and an error
 * report. Never throws, so a failing loop keeps its schedule.
 */
export async function recordJobFailure(
  prisma: Pick<PrismaClient, 'backgroundJobFailure'>,
  jobType: string,
  error: unknown,
): Promise<void> {
  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error(
    JSON.stringify({
      service: 'playsync-worker',
      event: `${jobType.replaceAll('-', '_')}_failed`,
      message,
    }),
  );
  reporter?.(error, { job: jobType });
  await prisma.backgroundJobFailure
    .create({
      data: {
        jobType,
        errorMessage: message.slice(0, 2000),
        payloadSummary: { localWorker: true },
      },
    })
    .catch(() => undefined);
}
