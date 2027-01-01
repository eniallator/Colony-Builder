import { THUMBNAIL_PATH } from "@little-foundry/shared";
import { attemptAsync } from "niall-utils/core";

import { databaseOf } from "../../worker/protocol.ts";
import { readSaved } from "../../worker/storage.ts";

// The picture of a world as a URL, if it has one.
export const thumbnailUrl = async (
  worldId: string
): Promise<string | undefined> => {
  const bytes = await attemptAsync(
    () => readSaved(databaseOf(worldId), THUMBNAIL_PATH),
    error => {
      console.error(error);
      return undefined;
    }
  );
  if (bytes == null) return undefined;

  const binary = Array.from(bytes, byte => String.fromCharCode(byte)).join("");
  return `data:image/png;base64,${btoa(binary)}`;
};
