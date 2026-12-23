// Remembers which ids changed since the last `flush`; remembers nothing when disabled.
export class DirtyTracker<Id> {
  private readonly dirty: Set<Id> = new Set();
  private readonly enabled: boolean;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  mark(id: Id): void {
    if (this.enabled) this.dirty.add(id);
  }

  // The ids changed so far, which are still to be flushed.
  peek(): Id[] {
    return [...this.dirty];
  }

  flush(): Id[] {
    const ids = this.peek();
    this.dirty.clear();
    return ids;
  }
}

// As `DirtyTracker`, but also remembers which keys of each id changed.
export class DirtyKeyTracker<Id, Key> {
  private readonly dirty: Map<Id, Set<Key>> = new Map();
  private readonly enabled: boolean;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  mark(id: Id, key: Key): void {
    if (this.enabled) {
      this.dirty.set(id, (this.dirty.get(id) ?? new Set<Key>()).add(key));
    }
  }

  // The ids changed so far, which are still to be flushed.
  peek(): Id[] {
    return [...this.dirty.keys()];
  }

  flush(): Map<Id, Set<Key>> {
    const flushed = new Map(this.dirty);
    this.dirty.clear();
    return flushed;
  }
}
