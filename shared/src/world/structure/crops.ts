import { tuple } from "niall-utils/core";

import { encOneOf, type EncodableType } from "../../encoding/index.ts";

// The structures which a farm can sow.
export const cropTypes = tuple("cactus", "tree", "mushroom", "fern");
export const encCropType = encOneOf(cropTypes);
export type CropType = EncodableType<typeof encCropType>;
