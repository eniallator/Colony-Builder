import { readFile } from "node:fs/promises";
import { flatColoursOf, type FlatColours } from "@little-foundry/shared";
import { attemptAsync } from "niall-utils/core";

// The flat colours of the generated atlas, if it can be had.
export const loadColours = async (): Promise<FlatColours | undefined> => {
  const url = new URL(
    "../../client/public/textures/atlas.json",
    import.meta.url
  );
  const json = await attemptAsync(
    async (): Promise<unknown> => JSON.parse(await readFile(url, "utf8")),
    error => {
      console.error(error);
      return undefined;
    }
  );
  return flatColoursOf(json);
};
