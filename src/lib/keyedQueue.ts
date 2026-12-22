export type Enqueue = <T>(key: string, task: () => Promise<T>) => Promise<T>;

export interface KeyedQueue {
  enqueue: Enqueue;
  idle: () => Promise<void>;
  settled: <T>(read: () => Promise<T>) => Promise<T>;
}

export function keyedQueue(): KeyedQueue {
  const tails = new Map<string, Promise<void>>();
  let queued = 0;
  const enqueue: Enqueue = (key, task) => {
    queued++;
    const run = (tails.get(key) ?? Promise.resolve()).then(task);
    const tail: Promise<void> = run.then(
      () => settle(),
      () => settle(),
    );
    const settle = () => {
      if (tails.get(key) === tail) tails.delete(key);
    };
    tails.set(key, tail);
    return run;
  };
  const idle = async () => {
    while (tails.size) await Promise.all(tails.values());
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
