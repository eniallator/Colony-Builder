import {
  allEntityTypes,
  colouredParts,
  encCharacter,
  encExact,
  encFloat,
  encName,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encRecordOf,
  encString,
  encU32AtLeast,
  faceStyles,
  hairStyles,
  hatStyles,
  itemTypes,
  legStyles,
  structureTypes,
  tiles,
  topStyles,
  type EncodableType,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";

// The controls whose keys the player can change.
export const editableControlNames = tuple(
  "fullscreen",
  "inventory",
  "zoomIn",
  "zoomOut"
);
export type EditableControlName = (typeof editableControlNames)[number];

// The controls whose keys can't be changed.
export const fixedControlNames = tuple("menu");
export type FixedControlName = (typeof fixedControlNames)[number];

// Everything a key can be bound to do.
export const controlNames = tuple(
  ...fixedControlNames,
  ...editableControlNames
);
export type ControlName = (typeof controlNames)[number];

// A key, by its `KeyboardEvent.code`, and the modifiers held with it.
export const encKeyBinding = encObjectOf({
  code: encString("u8"),
  shift: encOptional(encExact(true)),
  ctrl: encOptional(encExact(true)),
  alt: encOptional(encExact(true)),
  meta: encOptional(encExact(true)),
});
export type KeyBinding = EncodableType<typeof encKeyBinding>;

export const fixedControls: Record<FixedControlName, KeyBinding> = {
  menu: { code: "Escape" },
};

// Every tunable value of how one player sees and controls the game, by domain.
export const encClientConfig = encObjectOf({
  camera: encObjectOf({
    initialZoom: encNumber("u8"),
    minZoom: encNumber("u8"),
    maxZoom: encNumber("u8"),
  }),

  // Who the player is to others.
  character: encCharacter,

  // The key for each control.
  controls: encRecordOf(encOneOf(editableControlNames), encKeyBinding),

  conveyor: encObjectOf({
    // How near, in tiles, the pointer must be to something a belt can join for it to snap there.
    snapDistance: encFloat,
  }),

  // What each kind of game object is called, as the player reads it.
  localisation: encObjectOf({
    controls: encRecordOf(encOneOf(controlNames), encName),
    hairStyles: encRecordOf(encOneOf(hairStyles), encName),
    faceStyles: encRecordOf(encOneOf(faceStyles), encName),
    hatStyles: encRecordOf(encOneOf(hatStyles), encName),
    topStyles: encRecordOf(encOneOf(topStyles), encName),
    legStyles: encRecordOf(encOneOf(legStyles), encName),
    colouredParts: encRecordOf(encOneOf(colouredParts), encName),
    items: encRecordOf(encOneOf(itemTypes), encName),
    tiles: encRecordOf(encOneOf(tiles), encName),
    structures: encRecordOf(encOneOf(structureTypes), encName),
    entities: encRecordOf(encOneOf(allEntityTypes), encName),
  }),

  // The name written above each player, in screen pixels.
  nameTag: encObjectOf({
    fontSize: encU32AtLeast(1),
    // How far the shadow sits from the letters.
    shadowOffset: encU32AtLeast(0),
    // The room around a name on its background.
    padding: encU32AtLeast(0),
    // The clear space between a tag and the player's tile.
    gap: encU32AtLeast(0),
    // The CSS colour behind a name.
    background: encString("u8"),
  }),

  // How messages are carried between players.
  network: encObjectOf({
    // The most bytes of each piece a message is sent as.
    chunkBytes: encU32AtLeast(2),
    // The most bytes waiting to be sent before more is held back.
    bufferedBytes: encU32AtLeast(1),
    // The biggest message a host is allowed to send.
    maxReceivedBytes: encU32AtLeast(1),
    // How long a guest who has lost the host waits before trying again.
    reconnectDelayMs: encU32AtLeast(0),
    // How long one try is given to connect.
    reconnectAttemptMs: encU32AtLeast(1),
    // How long a guest keeps trying before giving up.
    reconnectForMs: encU32AtLeast(1),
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
