import { describe, expect, it } from "vitest";
import { JobQueue, QueueFullError } from "../lib/queue";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("JobQueue", () => {
  it("runs at most 2 at once, reports positions, rejects when full", async () => {
    const gates = new Map<string, ReturnType<typeof deferred>>();
    const started: string[] = [];
    const queue = new JobQueue<null>({
      concurrency: 2,
      maxWaiting: 2,
      timeoutMs: 10_000,
      run: async (id) => {
        started.push(id);
        const d = deferred();
        gates.set(id, d);
        await d.promise;
      },
    });
    expect(queue.enqueue("a", null)).toBe(0);
    expect(queue.enqueue("b", null)).toBe(0);
    expect(queue.enqueue("c", null)).toBe(1);
    expect(queue.enqueue("d", null)).toBe(2);
    expect(() => queue.enqueue("e", null)).toThrow(QueueFullError);
    expect(started).toEqual(["a", "b"]);
    expect(queue.stateOf("a")).toEqual({ state: "running" });
    expect(queue.stateOf("d")).toEqual({ state: "waiting", position: 2 });

    gates.get("a")?.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(started).toEqual(["a", "b", "c"]);
    expect(queue.stateOf("d")).toEqual({ state: "waiting", position: 1 });

    for (const id of ["b", "c"]) gates.get(id)?.resolve();
    await new Promise((r) => setTimeout(r, 0));
    gates.get("d")?.resolve();
    await queue.idle();
    expect(queue.stats).toMatchObject({ running: 0, waiting: 0 });
    expect(queue.stateOf("a")).toEqual({ state: "unknown" });
  });

  it("aborts a job that runs past the time limit and moves on", async () => {
    const reasons: string[] = [];
    const queue = new JobQueue<null>({
      concurrency: 1,
      maxWaiting: 5,
      timeoutMs: 50,
      run: (_id, _job, signal) =>
        new Promise<void>((resolve) => {
          signal.addEventListener("abort", () => {
            reasons.push((signal.reason as Error).message);
            resolve();
          });
        }),
    });
    queue.enqueue("slow1", null);
    queue.enqueue("slow2", null);
    await queue.idle();
    expect(reasons).toEqual(["time limit of 0s reached", "time limit of 0s reached"]);
  });

  it("a throwing job does not stop the queue", async () => {
    const errors: string[] = [];
    const done: string[] = [];
    const queue = new JobQueue<null>({
      concurrency: 1,
      maxWaiting: 5,
      timeoutMs: 1000,
      run: async (id) => {
        if (id === "bad") throw new Error("boom");
        done.push(id);
      },
      onError: (id) => errors.push(id),
    });
    queue.enqueue("bad", null);
    queue.enqueue("good", null);
    await queue.idle();
    expect(errors).toEqual(["bad"]);
    expect(done).toEqual(["good"]);
  });
});
