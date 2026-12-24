import type { SaveStorage } from "@colony-builder/server-core";

const fileAt = async (
  path: string,
  create: boolean
): Promise<FileSystemFileHandle> => {
  let directory = await navigator.storage.getDirectory();
  for (const part of path.split("/").slice(0, -1)) {
    directory = await directory.getDirectoryHandle(part, { create });
  }
  return directory.getFileHandle(path.slice(path.lastIndexOf("/") + 1), {
    create,
  });
};

const isMissing = (error: unknown): boolean =>
  error instanceof DOMException && error.name === "NotFoundError";

// A save kept in the browser's private file system.
export const opfsStorage = (): SaveStorage => ({
  read: async path => {
    let handle: FileSystemFileHandle;
    try {
      handle = await fileAt(path, false);
    } catch (error: unknown) {
      if (isMissing(error)) return undefined;
      throw error;
    }
    const file = await handle.getFile();
    return new Uint8Array(await file.arrayBuffer());
  },
  write: async files => {
    for (const [path, bytes] of files) {
      const handle = await fileAt(path, true);
      // Nothing replaces the file until the stream is closed.
      const writable = await handle.createWritable();
      await writable.write(bytes);
      await writable.close();
    }
  },
});
