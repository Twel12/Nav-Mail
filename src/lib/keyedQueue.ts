export type Enqueue = <T>(keys: string | string[], task: () => Promise<T>) => Promise<T>;

export interface KeyedQueue {
  enqueue: Enqueue;
  idle: () => Promise<void>;
  settled: <T>(read: () => Promise<T>) => Promise<T>;
}

export function keyedQueue(): KeyedQueue {
  const tails = new Map<string, Promise<void>>();
  let queued = 0;
  const enqueue: Enqueue = (keys, task) => {
    const all = typeof keys === "string" ? [keys] : keys;
    queued++;
    const run = Promise.all(all.map((key) => tails.get(key))).then(task);
    const tail: Promise<void> = run.then(
      () => settle(),
      () => settle(),
    );
    const settle = () => {
      for (const key of all) if (tails.get(key) === tail) tails.delete(key);
    };
    for (const key of all) tails.set(key, tail);
    return run;
  };
  const idle = async () => {
    while (tails.size) await Promise.all(new Set(tails.values()));
  };
  const settled = async <T>(read: () => Promise<T>): Promise<T> => {
    for (;;) {
      await idle();
      const before = queued;
      const result = await read();
      if (queued === before) return result;
    }
  };
  return { enqueue, idle, settled };
}
