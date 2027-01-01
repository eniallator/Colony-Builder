// The sprite registry. Sprites are packed by size, then in the order here, so
// related categories are listed together.

import { buildings } from "./buildings.ts";
import { conveyors } from "./conveyors.ts";
import type { Sprite } from "./define.ts";
import { effects } from "./effects.ts";
import { entities } from "./entities.ts";
import { fog } from "./fog.ts";
import { items } from "./items.ts";
import { piles } from "./piles.ts";
import { pipes } from "./pipes.ts";
import { pumps } from "./pumps.ts";
import { structures } from "./structures.ts";
import { terrain } from "./terrain.ts";
import { ui } from "./ui.ts";

export const SPRITES: Sprite[] = [
  // The world.
  ...terrain,
  ...effects,
  ...fog,
  ...structures,
  // What carries items, then the items.
  ...conveyors,
  ...pipes,
  ...pumps,
  ...items,
  // Entities.
  ...piles,
  ...buildings,
  ...entities,

  ...ui,
];

const seen = new Set<string>();
for (const { name } of SPRITES) {
  if (seen.has(name)) throw new Error(`duplicate sprite name "${name}"`);
  seen.add(name);
}
