export type Enqueue = <T>(key: string, task: () => Promise<T>) => Promise<T>;

export interface KeyedQueue {
  enqueue: Enqueue;
  idle: () => Promise<void>;
}

export function keyedQueue(): KeyedQueue {
  const tails = new Map<string, Promise<void>>();
  const enqueue: Enqueue = (key, task) => {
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
  return { enqueue, idle };
}
