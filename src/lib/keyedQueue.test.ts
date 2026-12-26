import { describe, expect, it } from "vitest";
import { keyedQueue } from "./keyedQueue";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("keyedQueue", () => {
  it("runs tasks with the same key one after another", async () => {
    const { enqueue } = keyedQueue();
    const first = deferred();
    const order: string[] = [];
    const a = enqueue("t1", () => first.promise.then(() => order.push("first")));
    const b = enqueue("t1", async () => order.push("second"));
    await Promise.resolve();
    expect(order).toEqual([]);
    first.resolve();
    await Promise.all([a, b]);
    expect(order).toEqual(["first", "second"]);
  });

  it("runs different keys independently", async () => {
    const { enqueue } = keyedQueue();
    const blocked = deferred();
    enqueue("t1", () => blocked.promise);
    await expect(enqueue("t2", async () => "done")).resolves.toBe("done");
  });

  it("holds a task with several keys until each of them is free", async () => {
    const { enqueue, idle } = keyedQueue();
    const first = deferred();
    const order: string[] = [];
    enqueue("t2", () => first.promise.then(() => order.push("one")));
    enqueue(["t1", "t2"], async () => order.push("both"));
    enqueue("t1", async () => order.push("after"));
    await Promise.resolve();
    expect(order).toEqual([]);
    first.resolve();
    await idle();
    expect(order).toEqual(["one", "both", "after"]);
  });

  it("keeps going after a task fails", async () => {
    const { enqueue } = keyedQueue();
    const failed = enqueue("t1", () => Promise.reject(new Error("offline")));
    const next = enqueue("t1", async () => "ran");
    await expect(failed).rejects.toThrow("offline");
    await expect(next).resolves.toBe("ran");
  });

  it("is idle once every task, including ones added meanwhile, has finished", async () => {
    const { enqueue, idle } = keyedQueue();
    const first = deferred();
    const later = deferred();
    enqueue("t1", () => first.promise);
    let done = false;
    const waiting = idle().then(() => (done = true));
    enqueue("t2", () => later.promise).catch(() => {});
    first.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(false);
    later.reject(new Error("offline"));
    await waiting;
    expect(done).toBe(true);
  });

  it("is idle straight away when nothing is queued", async () => {
    await expect(keyedQueue().idle()).resolves.toBeUndefined();
  });

  it("reads again when a task is queued while reading", async () => {
    const { enqueue, settled } = keyedQueue();
    let state = "inbox";
    let reads = 0;
    const read = () => {
      reads++;
      const seen = state;
      if (reads === 1) enqueue("t1", async () => void (state = "archive"));
      return Promise.resolve(seen);
    };
    await expect(settled(read)).resolves.toBe("archive");
    expect(reads).toBe(2);
  });
});
