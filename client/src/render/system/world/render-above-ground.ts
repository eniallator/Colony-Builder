import {
  getDataConfig,
  getRecipe,
  progressOf,
  type Pos,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { ClickableTarget } from "../../../input/clickable.ts";
import type { ClientSystem } from "../../../system.ts";
import { getAtlas } from "../../atlas.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";
import { PILE_SPRITE, stanceOf } from "../../sprites/pile-sprites.ts";
import { portSpritesOf } from "../../sprites/port-sprites.ts";
import { usesTextures } from "../../sprites/sprite.ts";
import { conveyorSpriteName } from "../../sprites/structure-sprites.ts";
import { currentTask, taskAnimation } from "../../sprites/task-animation.ts";
import {
  paintConveyor,
  paintFilling,
  paintSprite,
  paintWithShadow,
  sqrDistToSpriteMiddle,
  type Painter,
} from "../painter.ts";
import { conveyorBend } from "./conveyor-bend.ts";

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
  serverOffset = 0,
  mouse,
  pointerDetails,
}) => {
  const atlas = getAtlas();
  if (atlas == null) return;

  // Work is timed by the server's clock.
  const serverNow = time.now + serverOffset;
  const { regionSideLength } = getDataConfig().world;
  const pxPerTile = pxPerTileOf(camera);
  const origin = screenOrigin(canvas, camera);
  const painter: Painter = {
    ctx,
    atlas,
    textured: usesTextures(pxPerTile),
    now: time.now,
  };
  ctx.imageSmoothingEnabled = pxPerTile < atlas.tileSize;

  const footOf = (pos: Pos) =>
    pipe(pos, vector.multiply(pxPerTile), vector.add(origin));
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
    pos: Pos,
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
    camera.center,
    // A region of margin each side, since structures stick out of their tile.
    viewSide + 2 * regionSideLength
  )) {
    if (structure.type === "conveyor") {
      const bend = conveyorBend(world.structures, structure);
      aboveGround.push({
        // The belt's top edge, so everything standing on it is drawn after it.
        depth: structure.worldPos[1] - structure.bounds[1] / 2,
        paint: () => {
          paintConveyor(painter, structure, bend, origin, pxPerTile);
        },
      });
      continue;
    }

    const { regionId, subTileId, type, worldPos: pos } = structure;
    // The tile it stands on picks which look it has, the same way for every
    // player and every frame.
    const variantTile = vector.floor(pos);
    aboveGround.push({
      depth: pos[1],
      paint: () => {
        paintWithShadow(painter, "shadow_small", type, footOf(pos), pxPerTile, {
          variantTile,
        });
      },
    });

    considerTarget(
      { domain: "structure", type, regionId, subTileId },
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
          depth: pos[1],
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
        // One of the items it holds, if it holds any.
        const items = world.entities.optGet(id, "inventory")?.items;
        const itemType =
          items != null
            ? typedKeys(items).find(key => items[key] != null)
            : undefined;

        if (itemType != null) {
          const [itemTiles] = world.entities.get(id, "bounds");
          // Resting on a belt, it is held above the ground.
          const belt = world.structures.structureAt(pos, "conveyor");
          const raise =
            belt != null
              ? atlas.sprites.get(conveyorSpriteName(belt.data.facing))?.raise
              : undefined;
          const raised = vector.sub(pos, [0, (raise ?? 0) / atlas.tileSize]);
          considerTarget(
            { domain: "entity", type: entityType, id },
            `item_${itemType}`,
            raised,
            itemTiles * pxPerTile
          );
          aboveGround.push({
            depth: pos[1],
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
        const making =
          process != null &&
          (process.type === "queued" || process.type === "active");
        const name = PILE_SPRITE;
        const [, height] = world.entities.get(id, "bounds");
        const { foot, tiles } = stanceOf(
          entityType,
          pos,
          height,
          painter.textured
        );
        const target: ClickableTarget = {
          domain: "entity",
          type: entityType,
          id,
        };
        // The depth is the tile's top edge, so everything standing on it is
        // drawn after it.
        const depth = pos[1] - 0.5;

        considerTarget(target, name, foot, tiles * pxPerTile);
        aboveGround.push({
          depth,
          paint: () => {
            paintSprite(painter, name, footOf(foot), tiles * pxPerTile);
          },
        });

        // The first of what it makes is the one shown.
        const [output] = making ? getRecipe(process.recipe).outputs : [];
        if (making && output != null) {
          const made = `item_${output.type}`;
          const raised = vector.sub(foot, [
            0,
            (atlas.sprites.get(name)?.raise ?? 0) / atlas.tileSize,
          ]);
          // It fills in as the work is done: not as materials are added.
          const share =
            process.type === "active" ? progressOf(process, serverNow) : 0;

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

      case "carpenter":
      case "site": {
        // A site draws as what it will be.
        const result = world.entities.optGet(id, "result");
        const facing =
          result?.facing ?? world.entities.optGet(id, "facing") ?? "right";
        const name = result?.type ?? entityType;
        const bounds = world.entities.get(id, "bounds");
        const [, height] = bounds;
        const { foot } = stanceOf(entityType, pos, height, painter.textured);
        const process = world.entities.optGet(id, "process");
        // A building is all there, a site as far as it has been raised, and
        // either empties back to its ghost as it is taken apart.
        const working =
          process?.type === "dismantling" ? process.previous : process;
        const raised =
          result == null
            ? 1
            : working?.type === "active"
              ? progressOf(working, serverNow)
              : 0;
        const share =
          process?.type === "dismantling"
            ? raised * (1 - progressOf(process, serverNow))
            : raised;

        considerTarget(
          { domain: "entity", type: entityType, id },
          name,
          foot,
          pxPerTile
        );
        aboveGround.push({
          // Its top edge, so everything standing on it is drawn after it.
          depth: pos[1] - height / 2,
          paint: () => {
            const filling =
              (result != null || process?.type === "dismantling") &&
              painter.textured;
            const draw = (sprite: string, at: Pos) => {
              if (filling) {
                paintFilling(painter, sprite, footOf(at), pxPerTile, share);
              } else {
                paintSprite(painter, sprite, footOf(at), pxPerTile);
              }
            };

            draw(name, foot);
            // Zoomed out, a building is one flat square.
            if (!painter.textured) return;
            for (const port of portSpritesOf(pos, bounds, facing)) {
              // Each covers one tile, standing on its bottom edge.
              draw(port.name, vector.add(port.centre, [0, 0.5]));
            }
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
    worldPos: pipe(mouse.pos, vector.sub(origin), vector.divide(pxPerTile)),
    clicked: hasClicked,
  });
};
