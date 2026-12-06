import {
  conveyorFootprint,
  getDataConfig,
  type EntityId,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { Vector } from "vectyped";

import type { ClientSystem } from "../../system.ts";
import type { ClickableTarget } from "../../ui/clickable.ts";
import { getAtlas } from "../atlas.ts";
import { PILE_SPRITE, pileStance } from "../pile-sprites.ts";
import { usesTextures } from "../sprite.ts";
import { conveyorSpriteName } from "../structure-sprites.ts";
import { currentTask, taskAnimation } from "../task-animation.ts";
import { conveyorBend } from "./conveyor-bend.ts";
import {
  paintConveyor,
  paintFilling,
  paintSprite,
  paintWithShadow,
  sqrDistToSpriteMiddle,
  type Painter,
} from "./painter.ts";
import { screenOrigin } from "./screen.ts";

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

  const {
    world: { regionSideLength },
    items: { tiles: itemTiles },
    processing: { recipes },
  } = getDataConfig();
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
    viewSide + 2 * regionSideLength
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

        const animation = taskAnimation(
          world,
          pos,
          currentTask(world.entities.optGet(id, "taskList"))
        );
        const spriteName =
          animation != null
            ? `${entityType}_${animation}_${facing}`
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
              // Animate while walking or doing a task; otherwise stand still.
              { animate: destination != null || animation != null }
            );
          },
        });
        break;
      }

      case "item": {
        const itemType = heldBy(id);

        if (itemType != null) {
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
            `item_${itemType}`,
            raised,
            itemTiles * pxPerTile
          );
          aboveGround.push({
            depth: pos.y(),
            paint: () => {
              paintWithShadow(
                painter,
                "shadow_small",
                `item_${itemType}`,
                footOf(raised),
                itemTiles * pxPerTile
              );
            },
          });
        }
        break;
      }

      case "pile": {
        const process = world.entities.optGet(id, "process");
        const making = process != null && process.type !== "idle";
        const name = PILE_SPRITE;
        const { foot, tiles } = pileStance(pos, painter.textured);
        const target: ClickableTarget = {
          domain: "entity",
          type: entityType,
          id,
        };
        // The depth is the tile's top edge, so everything standing on it is
        // drawn after it.
        const depth = pos.y() - 0.5;

        considerTarget(target, name, foot, tiles * pxPerTile);
        aboveGround.push({
          depth,
          paint: () => {
            paintSprite(painter, name, footOf(foot), tiles * pxPerTile);
          },
        });

        if (making) {
          // The first of what it makes is the one shown.
          const made = `item_${recipes[process.recipe].outputs[0].type}`;
          const raised = foot
            .copy()
            .sub([0, (atlas.sprites.get(name)?.raise ?? 0) / atlas.tileSize]);
          // It fills in as the work is done: not as materials are added.
          const share = process.type === "active" ? process.progress : 0;

          // Part of the pile, so it is clicked as the pile is.
          considerTarget(target, made, raised, pxPerTile);
          aboveGround.push({
            depth,
            paint: () => {
              paintFilling(painter, made, footOf(raised), pxPerTile, share);
            },
          });
        }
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
