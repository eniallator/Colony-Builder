import {
  encDataConfig,
  encEntityId,
  encMapOf,
  encObjectOf,
  encPos,
} from "@colony-builder/shared";

import { encBundleId, encBundleSave } from "./bundle.ts";

export const encWorldSave = encObjectOf({
  config: encDataConfig,
  bundles: encMapOf(encBundleId, encBundleSave),
  players: encMapOf(encEntityId, encPos),
});
