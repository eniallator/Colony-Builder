import {
  conveyorFootprint,
  ITEM_TILES,
  REGION_SIDE_LENGTH,
  type EntityId,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { Vector } from "vectyped";

import type { ClientSystem } from "../../system.ts";
import type { ClickableTarget } from "../../ui/clickable.ts";
import { getAtlas } from "../atlas.ts";
import { PILE_SPRITES } from "../pile-sprites.ts";
import { usesTextures } from "../sprite.ts";
import { conveyorSpriteName } from "../structure-sprites.ts";
import { conveyorBend } from "./conveyor-bend.ts";
import {
  paintConveyor,
  paintSprite,
  paintWithShadow,
  sqrDistToSpriteMiddle,
  type Painter,
} from "./painter.ts";
import { screenOrigin } from "./screen.ts";

/** How many tiles wide a pile's flat square is, zoomed out. */
const FLAT_PILE_TILES = 0.5;

/** Something above the ground, to be painted in depth order. */
interface AboveGround {
  /** World y of its feet: the larger it is, the nearer to the viewer. */
  depth: number;
  paint: () => void;
}

/**
 * Draws everything above the ground (structures, players, robots, dropped
 * items), from back to front: the lower something's feet are on the screen,
 * the later it is drawn, so it covers whatever is behind it. Each stands with
 * its feet on its world position.
 *
 * Reports the pointer in `pointerDetails`. A left click also picks the nearest
 * sprite under the cursor as its target.
 */
export const renderAboveGround: ClientSystem = ({
  canvas,
  ctx,
  camera,
  world,
  time,
  mouse,
  pointerDetails,
}) => {
  const atlas = getAtlas();
  if (atlas == null) return;

  const pxPerTile = 2 ** camera.zoom;
  const origin = screenOrigin(canvas, camera);
  const painter: Painter = {
    ctx,
    atlas,
    textured: usesTextures(pxPerTile),
    now: time.now,
  };
  ctx.imageSmoothingEnabled = pxPerTile < atlas.tileSize;

  const footOf = (pos: Vector<2>) => pos.copy().multiply(pxPerTile).add(origin);
  /** One of the items an entity holds, if it holds any. */
  const heldBy = (id: EntityId) => {
    const inventory = world.entities.optGet(id, "inventory");
    return inventory != null
      ? typedKeys(inventory).find(key => inventory[key] != null)
      : undefined;
  };
  const aboveGround: AboveGround[] = [];

  const clicked: [dist: number, target: ClickableTarget | null] = [
    Infinity,
    null,
  ];
  const hasClicked = mouse.clicked("left");
  // Picks `target` if its sprite is the nearest yet under a click.
  const considerTarget = (
    target: ClickableTarget,
    name: string,
    pos: Vector<2>,
    size: number
  ) => {
    if (!hasClicked) return;

    const foot = footOf(pos);
    const dist = sqrDistToSpriteMiddle(painter, name, foot, size, mouse.pos);
    if (dist != null && clicked[0] > dist) {
      clicked[0] = dist;
      clicked[1] = target;
    }
  };

  const viewSide = Math.max(canvas.width, canvas.height) / pxPerTile;
  for (const structure of world.structures.structuresAround(
    ...camera.center.toArray(),
    // A region of margin each side, since structures stick out of their tile.
    viewSide + 2 * REGION_SIDE_LENGTH
  )) {
    if (structure.type === "conveyor") {
      const bend = conveyorBend(world.structures, structure);
      aboveGround.push({
        // The belt's top edge, so everything standing on it is drawn after it.
        depth:
          structure.worldPos[1] + conveyorFootprint(structure.data).from[1],
        paint: () => {
          paintConveyor(painter, structure, bend, origin, pxPerTile);
        },
      });
      continue;
    }

    const { regionId, id, type, worldPos } = structure;
    const pos = Vector.create(...worldPos);
    // The tile it stands on picks which look it has, the same way for every
    // player and every frame.
    const variantTile = pos.copy().floor().toArray();
    aboveGround.push({
      depth: pos.y(),
      paint: () => {
        paintWithShadow(painter, "shadow_small", type, footOf(pos), pxPerTile, {
          variantTile,
        });
      },
    });

    considerTarget(
      { domain: "structure", type, regionId, subRegionId: id },
      type,
      pos,
      pxPerTile
    );
  }

  for (const id of world.entities.query("type", "position")) {
    const entityType = world.entities.get(id, "type");
    const pos = world.entities.get(id, "position");

    switch (entityType) {
      case "player":
      case "robot": {
        const destination = world.entities.optGet(id, "destination");
        const facing = world.entities.optGet(id, "facing") ?? "down";

        const task = world.entities
          .optGet(id, "taskList")
          ?.tasks.values()
          .next().value;
        // Swinging once a gather has started, which is when it has an end time.
        const swinging =
          (task?.type === "gatherTile" || task?.type === "gatherStructure") &&
          task.endsAt != null;
        const spriteName = swinging
          ? `${entityType}_gather_${facing}`
          : `${entityType}_${facing}`;

        considerTarget(
          { domain: "entity", type: entityType, id },
          spriteName,
          pos,
          pxPerTile
        );

        aboveGround.push({
          depth: pos.y(),
          paint: () => {
            paintWithShadow(
              painter,
              "shadow",
              spriteName,
              footOf(pos),
              pxPerTile,
              // Animate while walking or swinging; otherwise stand still.
              { animate: destination != null || swinging }
            );
          },
        });
        break;
      }

      case "item": {
        const itemId = heldBy(id);

        if (itemId != null) {
          // Resting on a belt, it is held above the ground.
          const belt = world.structures.structureAt(
            "conveyor",
            ...pos.toArray()
          );
          const raise =
            belt != null
              ? atlas.sprites.get(conveyorSpriteName(belt.data.facing))?.raise
              : undefined;
          const raised = pos.copy().sub([0, (raise ?? 0) / atlas.tileSize]);
          considerTarget(
            { domain: "entity", type: entityType, id },
            `item_${itemId}`,
            raised,
            ITEM_TILES * pxPerTile
          );
          aboveGround.push({
            depth: pos.y(),
            paint: () => {
              paintWithShadow(
                painter,
                "shadow_small",
                `item_${itemId}`,
                footOf(raised),
                ITEM_TILES * pxPerTile
              );
            },
          });
        }
        break;
      }

      case "pile": {
        const name =
          heldBy(id) != null ? PILE_SPRITES.filled : PILE_SPRITES.empty;
        // Its art covers its tile. Zoomed out it's an opaque square, so a
        // smaller one, leaving the ground in view round it.
        const tiles = painter.textured ? 1 : FLAT_PILE_TILES;
        // Centred on the tile, so standing on its own bottom edge.
        const bottom = pos.copy().add([0, tiles / 2]);

        considerTarget(
          { domain: "entity", type: entityType, id },
          name,
          bottom,
          tiles * pxPerTile
        );
        aboveGround.push({
          // The tile's top edge, so everything standing on it is drawn after it.
          depth: pos.y() - 0.5,
          paint: () => {
            paintSprite(painter, name, footOf(bottom), tiles * pxPerTile);
          },
        });
        break;
      }

      default:
        return checkExhausted(entityType);
    }
  }

  // Back to front. The sort is stable, so equal depths keep their order.
  for (const { paint } of aboveGround.sort((a, b) => a.depth - b.depth)) {
    paint();
  }

  pointerDetails.setValue({
    target: clicked[1],
    worldPos: mouse.pos.copy().sub(origin).divide(pxPerTile),
    clicked: hasClicked,
  });
};
