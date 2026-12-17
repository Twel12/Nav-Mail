export type Enqueue = <T>(key: string, task: () => Promise<T>) => Promise<T>;

export function keyedQueue(): Enqueue {
  const tails = new Map<string, Promise<void>>();
  return (key, task) => {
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
}
