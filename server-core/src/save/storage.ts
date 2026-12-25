// The bytes of each file of a save, by path.
export type SaveFiles = Map<string, Uint8Array<ArrayBuffer>>;

export interface SaveStorage {
  // Resolves to `undefined` for a file which has never been written.
  read: (path: string) => Promise<Uint8Array | undefined>;
  // Writes the files, either all at once or one by one in the order of the map.
  write: (files: SaveFiles) => Promise<void>;
}

// A save which lasts only as long as the game does.
export const memoryStorage = (): SaveStorage => {
  const saved: SaveFiles = new Map();
  return {
    read: path => Promise.resolve(saved.get(path)),
    write: files => {
      for (const [path, bytes] of files) saved.set(path, bytes);
      return Promise.resolve();
    },
  };
};
