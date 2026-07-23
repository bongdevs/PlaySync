export interface WorkerDependency {
  connect(): Promise<void>;
  disconnect(): Promise<void> | void;
}

export class WorkerRuntime {
  private stopped = false;

  constructor(private readonly dependencies: readonly WorkerDependency[]) {}

  async start(): Promise<void> {
    for (const dependency of this.dependencies) {
      await dependency.connect();
    }
  }

  async stop(): Promise<void> {
    if (this.stopped) {
      return;
    }

    this.stopped = true;
    await Promise.allSettled(
      [...this.dependencies]
        .reverse()
        .map((dependency) => Promise.resolve(dependency.disconnect())),
    );
  }
}
