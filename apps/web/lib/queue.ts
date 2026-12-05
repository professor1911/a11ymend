/**
 * In-memory job queue: at most `concurrency` jobs run at once, at most `maxWaiting`
 * wait. Each job gets an AbortSignal that fires after `timeoutMs`.
 */
export class QueueFullError extends Error {
  constructor() {
    super("the scan queue is full, try again in a minute");
    this.name = "QueueFullError";
  }
}

export interface QueueOptions<T> {
  concurrency: number;
  maxWaiting: number;
  timeoutMs: number;
  /** Runs one job. Should not throw; errors are caught and passed to onError. */
  run: (id: string, job: T, signal: AbortSignal) => Promise<void>;
  onError?: (id: string, err: unknown) => void;
}

export type QueueState = { state: "waiting"; position: number } | { state: "running" } | { state: "unknown" };

export class JobQueue<T> {
  private readonly waiting: { id: string; job: T }[] = [];
  private readonly running = new Set<string>();
  private readonly opts: QueueOptions<T>;
  private idleResolvers: (() => void)[] = [];

  constructor(opts: QueueOptions<T>) {
    this.opts = opts;
  }

  /** Add a job. Returns its 1-based position in the waiting list (0 = started right away). */
  enqueue(id: string, job: T): number {
    if (this.running.size >= this.opts.concurrency && this.waiting.length >= this.opts.maxWaiting) {
      throw new QueueFullError();
    }
    this.waiting.push({ id, job });
    this.pump();
    const index = this.waiting.findIndex((w) => w.id === id);
    return index === -1 ? 0 : index + 1;
  }

  stateOf(id: string): QueueState {
    if (this.running.has(id)) return { state: "running" };
    const index = this.waiting.findIndex((w) => w.id === id);
    return index === -1 ? { state: "unknown" } : { state: "waiting", position: index + 1 };
  }

  get stats() {
    return { running: this.running.size, waiting: this.waiting.length, maxWaiting: this.opts.maxWaiting };
  }

  /** Resolves when nothing is running or waiting (for tests and shutdown). */
  idle(): Promise<void> {
    if (this.running.size === 0 && this.waiting.length === 0) return Promise.resolve();
    return new Promise((r) => this.idleResolvers.push(r));
  }

  private pump(): void {
    while (this.running.size < this.opts.concurrency && this.waiting.length > 0) {
      const next = this.waiting.shift() as { id: string; job: T };
      this.start(next.id, next.job);
    }
    if (this.running.size === 0 && this.waiting.length === 0) {
      const resolvers = this.idleResolvers;
      this.idleResolvers = [];
      for (const r of resolvers) r();
    }
  }

  private start(id: string, job: T): void {
    this.running.add(id);
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error(`time limit of ${Math.round(this.opts.timeoutMs / 1000)}s reached`)),
      this.opts.timeoutMs,
    );
    this.opts
      .run(id, job, controller.signal)
      .catch((err) => this.opts.onError?.(id, err))
      .finally(() => {
        clearTimeout(timer);
        this.running.delete(id);
        this.pump();
      });
  }
}
