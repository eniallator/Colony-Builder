// Renders a small test scene at 4x so the art can be judged together
// (cohesion matters more than any single sprite).

import { writeFileSync } from "node:fs";
import { raise } from "niall-utils/core";
import { vector } from "vectyped/functional";

import { characterFrame, partName } from "../../client/src/art/character.ts";
import { defaultClientConfig } from "../../client/src/config/defaults.ts";
import { variantIndex } from "../../client/src/render/sprites/sprite.ts";
import { conduitSpriteName } from "../../client/src/render/sprites/structure-sprites.ts";
import { FACINGS } from "../../shared/src/geometry/facing.ts";
import type { Pos } from "../../shared/src/geometry/pos.ts";
import type { Tile } from "../../shared/src/world/terrain/types.ts";
import { hex, TILE, tilesTall, type Pixels } from "./core.ts";
import { PALETTE } from "./palette.ts";
import { blit, encodePng } from "./png.ts";
import type { Sprite } from "./sprites/define.ts";

// A sprite placed on a tile of the scene, showing its first frame unless told.
type Placed = [tile: Pos, name: string, frame?: number];

const SCENE: [string, ...string[]] = [
  "oooooggggggggggsswww",
  "ooooggggggggggsswwww",
  "ooogggggggggggsswwww",
  "mmgggggggggggssswwww",
  "mmmggggggggggsssswww",
  "gggggggggggggggggsss",
  "gggggggggggggggggggg",
  "ttttggggggggggggggoo",
  "ttiiggggggggggggoooo",
  "ttiittgggggggggggooo",
  "tttttttggggggggggggg",
  "ttttttgggggggggggggg",
];
const SCENE_TILES: Partial<Record<string, Tile>> = {
  g: "grass",
  s: "sand",
  w: "water",
  t: "stone",
  i: "iron_deposit",
  o: "moss",
  m: "marsh",
};
const SCENE_ENTITIES: Placed[] = [
  [[9, 6], "robot_right"],
  [[11, 6], "player_down"],
  [[4, 6], "player_left"],
  [[14, 10], "robot_left"],
  [[12, 4], "item_iron_ore"],
  [[6, 2], "item_log"],
  [[9, 5], "item_iron_ore"],
  // The gather swing, one frame per tile: a robot and a player for each facing.
  ...["up", "down", "left", "right"].flatMap((dir, row) =>
    [0, 1, 2, 3].flatMap((frame): Placed[] => [
      [[6 + frame, 8 + row], `robot_gather_${dir}`, frame],
      [[11 + frame, 8 + row], `player_gather_${dir}`, frame],
    ])
  ),
];
const SCENE_STRUCTURES: Placed[] = [
  [[6, 8], "tree"],
  [[9, 9], "tree"],
  [[2, 3], "cactus"],
  [[5, 4], "cactus"],
  [[1, 1], "fern"],
  [[3, 2], "fern"],
  [[18, 8], "fern"],
  [[1, 5], "item_fibre"],
];
// A belt going right that turns up, and one going left that turns up.
const SCENE_BELTS: Placed[] = [
  ...[7, 8, 9, 10, 11, 12].map((x): Placed => [
    [x, 5],
    conduitSpriteName("conveyor", "right"),
  ]),
  [[13, 5], conduitSpriteName("conveyor", "up", "anticlockwise")],
  ...[4, 3, 2].map((y): Placed => [
    [13, y],
    conduitSpriteName("conveyor", "up"),
  ]),
  ...[17, 16, 15, 14, 13].map((x): Placed => [
    [x, 10],
    conduitSpriteName("conveyor", "left"),
  ]),
  [[12, 10], conduitSpriteName("conveyor", "up", "clockwise")],
  ...[9, 8].map((y): Placed => [[12, y], conduitSpriteName("conveyor", "up")]),
];
const SCALE = 4;

// The frames of the default player's walking and gathering, by sprite name.
const playerFrames = (sprites: readonly Sprite[]): [string, Pixels[]][] => {
  const byName = new Map(sprites.map(sprite => [sprite.name, sprite]));
  const { appearance } = defaultClientConfig.character;
  const [tintBase] = hex(PALETTE.tint.mid);
  const ink = { tintBase, outline: PALETTE.outline, cut: PALETTE.cut };

  return (["walk", "gather"] as const).flatMap(animation =>
    FACINGS.map((dir): [string, Pixels[]] => {
      const poses =
        animation === "walk"
          ? [0, 1]
          : (
              byName.get(partName("gather_front", "fixed", dir)) ??
              byName.get(partName("gather_behind", "fixed", dir))
            )?.poses;
      return [
        animation === "walk" ? `player_${dir}` : `player_${animation}_${dir}`,
        (poses ?? []).map(
          (pose, frame) =>
            new Uint8Array(
              characterFrame(
                (name, index) => byName.get(name)?.frames[index],
                appearance,
                animation,
                dir,
                frame,
                pose,
                ink,
                [TILE, TILE]
              )
            )
        ),
      ];
    })
  );
};

export const writePreview = (
  path: string,
  sprites: readonly Sprite[]
): void => {
  const frames = new Map(sprites.map(({ name, frames }) => [name, frames]));
  // Players have no sprites of their own, so they are composed as they start.
  for (const [name, composed] of playerFrames(sprites)) {
    frames.set(name, composed);
  }
  const frameOf = (name: string, index: number): Pixels => {
    const found = frames.get(name);
    return (
      found?.[index % found.length] ??
      raise(new Error(`preview needs missing sprite "${name}"`))
    );
  };

  const size = vector.multiply([SCENE[0].length, SCENE.length], TILE * SCALE);
  const [width, height] = size;
  const pixels = new Uint8Array(width * height * 4);
  const draw = (name: string, index: number, tile: Pos) => {
    blit(
      pixels,
      width,
      frameOf(name, index),
      vector.multiply(tile, TILE * SCALE),
      { scale: SCALE }
    );
  };

  SCENE.forEach((line, ty) => {
    if (line.length !== SCENE[0].length)
      throw new Error(`scene row ${ty} is ragged`);
    Array.from(line).forEach((ch, tx) => {
      const name = SCENE_TILES[ch];
      if (name == null) throw new Error(`unknown scene char "${ch}"`);
      // Variants are picked by position as the game does it, to show variety.
      const looks = frames.get(name)?.length ?? 0;
      draw(name, variantIndex([tx, ty], looks), [tx, ty]);
    });
  });
  // Belts lie on the ground, so they have no shadow.
  for (const [tile, name] of SCENE_BELTS) draw(name, 1, tile);
  // Structures stand on their tile; a taller sprite reaches up from its foot.
  for (const [tile, name] of SCENE_STRUCTURES) {
    const tall = tilesTall(frameOf(name, 0));
    draw("shadow_small", 0, tile);
    draw(name, 0, vector.add(tile, [0, 1 - tall]));
  }
  for (const [tile, name, frame = 0] of SCENE_ENTITIES) {
    draw("shadow", 0, tile);
    draw(name, frame, tile);
  }
  writeFileSync(path, encodePng(size, pixels));
};
