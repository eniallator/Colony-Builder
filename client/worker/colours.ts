import { flatColoursOf, type FlatColours } from "@little-foundry/shared";
import { attemptAsync } from "niall-utils/core";

// The flat colours of the atlas beside the worker, if it can be had.
export const loadColours = async (): Promise<FlatColours | undefined> => {
  const url = new URL("textures/atlas.json", self.location.href);
  const json = await attemptAsync(
    async (): Promise<unknown> => (await fetch(url)).json(),
    error => {
      console.error(error);
      return undefined;
    }
  );
  return flatColoursOf(json);
};
