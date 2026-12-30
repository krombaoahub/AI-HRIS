import { MemoryAvatarStore, type AvatarStore } from './avatarStore';
import { emptyDatabase, type Database, type DataStore } from './dataStore';

export class MemoryDataStore implements DataStore {
  private state: Database;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    initial: Database = emptyDatabase(),
    readonly avatars: AvatarStore = new MemoryAvatarStore(),
  ) {
    this.state = initial;
  }

  read(): Readonly<Database> {
    return this.state;
  }

  mutate<T>(change: (draft: Database) => T): Promise<T> {
    const result = this.queue.then(async () => {
      const draft: Database = JSON.parse(JSON.stringify(this.state));
      const value = change(draft);
      await this.persist(draft);
      this.state = draft;
      return value;
    });
    // A failed change must not stop the changes queued behind it.
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Saves the next state. Memory only changes if this succeeds. */
  protected async persist(_next: Database): Promise<void> {
    return undefined;
  }
}
