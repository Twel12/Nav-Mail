import type { Draft } from "@/types/mail";

export const AUTOSAVE_DELAY = 1500;

export interface DraftStore {
  save: (draft: Draft, id?: string) => Promise<string | undefined>;
  remove: (id: string) => Promise<void>;
  changed: () => void;
}

export function createDraftSaver(
  store: DraftStore,
  savedId: string | undefined,
  content: Draft | null,
) {
  let id = savedId;
  let saved = content;
  let latest = content;
  let done = false;
  let unsynced = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();

  const write = () => {
    clearTimeout(timer);
    queue = queue.then(async () => {
      const draft = latest;
      if (draft === saved) return;
      saved = draft;
      unsynced = true;
      if (draft) {
        id = (await store.save(draft, id)) ?? id;
      } else if (id) {
        await store.remove(id);
        id = undefined;
      }
    });
    return queue;
  };

  const finish = async () => {
    done = true;
    clearTimeout(timer);
    await queue;
    return id;
  };

  return {
    update(draft: Draft | null) {
      if (done) return;
      latest = draft;
      clearTimeout(timer);
      timer = setTimeout(write, AUTOSAVE_DELAY);
    },
    close() {
      if (done) return;
      write().then(() => {
        if (!unsynced) return;
        unsynced = false;
        store.changed();
      });
    },
    take: finish,
    async discard() {
      const draftId = await finish();
      if (!draftId) return;
      await store.remove(draftId);
      store.changed();
    },
  };
}

export type DraftSaver = ReturnType<typeof createDraftSaver>;
