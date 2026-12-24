import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { SaveStorage } from "@colony-builder/server-core";

const isMissing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

// A save kept in the files of the directory `root`.
export const fileStorage = (root: string): SaveStorage => ({
  read: async path => {
    try {
      return await readFile(join(root, path));
    } catch (error: unknown) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  },
  write: async files => {
    for (const [path, bytes] of files) {
      const file = join(root, path);
      await mkdir(dirname(file), { recursive: true });
      // Renamed into place, so that a file is never left half written.
      await writeFile(`${file}.tmp`, bytes);
      await rename(`${file}.tmp`, file);
    }
  },
});
