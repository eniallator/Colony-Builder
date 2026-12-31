import type { SaveStorage } from "@colony-builder/server-core";
import { isInstance } from "deep-guards";
import { raise } from "niall-utils/core";

const FILES = "files";

const isBytes = isInstance(Uint8Array);

const openDatabase = (name: string): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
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

const readFile = async (database: IDBDatabase, path: string) => {
  const transaction = database.transaction(FILES);
  const request = transaction.objectStore(FILES).get(path);
  await committed(transaction);

  const file: unknown = request.result;
  if (file === undefined) return undefined;
  return isBytes(file) ? file : raise(new Error(`${path} is not bytes`));
};

// One file of a save, without holding its database open.
export const readSaved = async (name: string, path: string) => {
  const database = await openDatabase(name);
  return readFile(database, path).finally(() => {
    database.close();
  });
};

// A save kept in one of the browser's databases, as one entry for each file.
export const indexedDbStorage = (name: string): SaveStorage => {
  let database: Promise<IDBDatabase> | undefined;
  const open = () => (database ??= openDatabase(name));

  return {
    read: async path => readFile(await open(), path),
    // One transaction, so that either every file is written or none are.
    write: async files => {
      const transaction = (await open()).transaction(FILES, "readwrite");
      const store = transaction.objectStore(FILES);
      for (const [path, bytes] of files) store.put(bytes, path);
      await committed(transaction);
    },
  };
};
