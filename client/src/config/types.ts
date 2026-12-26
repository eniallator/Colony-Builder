import {
  allEntityTypes,
  encFloat,
  encName,
  encNumber,
  encObjectOf,
  encOneOf,
  encRecordOf,
  encString,
  encU32AtLeast,
  itemTypes,
  structureTypes,
  tiles,
  type EncodableType,
} from "@colony-builder/shared";

// Every tunable value of how one player sees and controls the game, by domain.
export const encClientConfig = encObjectOf({
  camera: encObjectOf({
    initialZoom: encNumber("u8"),
    minZoom: encNumber("u8"),
    maxZoom: encNumber("u8"),
  }),

  conveyor: encObjectOf({
    // How near, in tiles, the pointer must be to something a belt can join for it to snap there.
    snapDistance: encFloat,
  }),

  // What each kind of game object is called, as the player reads it.
  localisation: encObjectOf({
    items: encRecordOf(encOneOf(itemTypes), encName),
    tiles: encRecordOf(encOneOf(tiles), encName),
    structures: encRecordOf(encOneOf(structureTypes), encName),
    entities: encRecordOf(encOneOf(allEntityTypes), encName),
  }),

  textures: encObjectOf({
    baseUrl: encString("u16"),
  }),

  fog: encObjectOf({
    // Seconds the fog the game starts under takes to clear a step.
    fadeStepSeconds: encFloat,
    /**
     * Tiles (a sprite's size, on the screen) from the middle of the view that
     * the fog the game starts under clears by with each step.
     */
    introCellsPerStep: encFloat,
    // Tiles along one side of the repeating map of cloud, as the fog zoomed far out.
    cloudTiles: encU32AtLeast(1),
  }),
});
export type ClientConfig = EncodableType<typeof encClientConfig>;
