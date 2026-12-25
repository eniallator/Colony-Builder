import type { SaveStorage } from "@colony-builder/server-core";
import { isInstance } from "deep-guards";
import { raise } from "niall-utils/core";

const DATABASE = "save";
const FILES = "files";

const isBytes = isInstance(Uint8Array);

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.addEventListener("upgradeneeded", () => {
      request.result.createObjectStore(FILES);
    });
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(new Error("Could not open the save", { cause: request.error }));
    });
  });

// Resolves once everything asked of the transaction has been done.
const committed = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => {
      resolve();
    });
    transaction.addEventListener("abort", () => {
      reject(new Error("The save was aborted", { cause: transaction.error }));
    });
  });

// A save kept in the browser's database, as one entry for each file.
export const indexedDbStorage = (): SaveStorage => {
  let database: Promise<IDBDatabase> | undefined;
  const open = () => (database ??= openDatabase());

  return {
    read: async path => {
      const transaction = (await open()).transaction(FILES);
      const request = transaction.objectStore(FILES).get(path);
      await committed(transaction);

      const file: unknown = request.result;
      if (file === undefined) return undefined;
      return isBytes(file) ? file : raise(new Error(`${path} is not bytes`));
    },
    // One transaction, so that either every file is written or none are.
    write: async files => {
      const transaction = (await open()).transaction(FILES, "readwrite");
      const store = transaction.objectStore(FILES);
      for (const [path, bytes] of files) store.put(bytes, path);
      await committed(transaction);
    },
  };
};
