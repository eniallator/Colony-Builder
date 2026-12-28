import {
  buildingTiers,
  encBuildingType,
  encConduitType,
  encGrowingType,
  getRecipe,
  getWorldConfig,
  isActiveProcess,
  portsOfEntity,
  progressOf,
  type ConduitType,
  type Pos,
  type Structure,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getClientConfig } from "../../../config/index.ts";
import type {
  ClickableTarget,
  EntityTarget,
} from "../../../input/clickable.ts";
import type { ClientSystem } from "../../../system.ts";
import { getAtlas } from "../../atlas.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";
import { lookAtlas } from "../../sprites/character-sprites.ts";
import { PILE_SPRITE, stanceOf } from "../../sprites/pile-sprites.ts";
import { portSpriteOf } from "../../sprites/port-sprites.ts";
import { usesTextures } from "../../sprites/sprite.ts";
import {
  conduitSpriteName,
  pumpSpriteName,
} from "../../sprites/structure-sprites.ts";
import { currentTask, taskAnimation } from "../../sprites/task-animation.ts";
import {
  paintConduit,
  paintFilling,
  paintSprite,
  paintWithShadow,
  sqrDistToSpriteMiddle,
  type Painter,
} from "../painter.ts";
import { conduitBend } from "./conduit-bend.ts";

// Something above the ground, to be painted in depth order.
interface AboveGround {
  // World y of its feet: the larger it is, the nearer to the viewer.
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
  const { regionSideLength } = getWorldConfig().world;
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
    size: number,
    using = painter
  ) => {
    if (!hasClicked) return;

    const foot = footOf(pos);
    const dist = sqrDistToSpriteMiddle(using, name, foot, size, mouse.pos);
    if (dist != null && clicked[0] > dist) {
      clicked[0] = dist;
      clicked[1] = target;
    }
  };

  // Draws what `target` is making, at `at`: the first of its recipe's outputs,
  // or what its plant gives, filling in as the work is done, not as materials are
  // added. It is part of what makes it, so it is clicked as that is.
  const showMaking = (target: EntityTarget, at: Pos, depth: number) => {
    const process = world.entities.optGet(target.id, "process");
    if (process?.type !== "queued" && !isActiveProcess(process)) return;
    // A plant is shown as its first drop.
    const output =
      process.type === "farming"
        ? getWorldConfig().drops.structures[process.plant]?.[0]
        : getRecipe(process.recipe).outputs[0];
    if (output == null) return;

    const made = `item_${output.type}`;
    const share = progressOf(process, serverNow);
    considerTarget(target, made, at, pxPerTile);
    aboveGround.push({
      depth,
      paint: () => {
        paintFilling(painter, made, footOf(at), pxPerTile, share, target.id);
      },
    });
  };

  const viewSide = Math.max(canvas.width, canvas.height) / pxPerTile;
  for (const structure of world.structures.structuresAround(
    camera.center,
    // A region of margin each side, since structures stick out of their tile.
    viewSide + 2 * regionSideLength
  )) {
    if (encConduitType.guard(structure.type)) {
      const conduit = structure as Extract<Structure, { type: ConduitType }>;
      const bend = conduitBend(world.structures, conduit);
      aboveGround.push({
        // The conduit's top edge, so everything standing on it is drawn after
        // it.
        depth: structure.worldPos[1] - structure.bounds[1] / 2,
        paint: () => {
          paintConduit(painter, conduit, bend, origin, pxPerTile);
        },
      });
      continue;
    }

    if (structure.type === "pump") {
      const { regionId, subTileId, type, worldPos, data } = structure;
      const name = pumpSpriteName(data.facing);
      const foot = vector.add(worldPos, [0, 0.5]);
      aboveGround.push({
        // Its top edge, so everything standing on it is drawn after it.
        depth: worldPos[1] - 0.5,
        paint: () => {
          paintSprite(painter, name, footOf(foot), pxPerTile);
        },
      });
      considerTarget(
        { domain: "structure", type, regionId, subTileId },
        name,
        foot,
        pxPerTile
      );
      continue;
    }

    const { regionId, subTileId, type, worldPos: pos } = structure;
    // One still growing is drawn small, growing from its foot until it is grown.
    const { data } = structure;
    const growthEndsAt =
      data != null && "growthEndsAt" in data ? data.growthEndsAt : undefined;
    let size = pxPerTile;
    if (growthEndsAt != null && encGrowingType.guard(type)) {
      const { duration, sproutSize, grownSize } =
        getWorldConfig().structures.growth[type];
      const left = Math.min(
        1,
        Math.max(0, (growthEndsAt - serverNow) / duration)
      );
      size *= grownSize - (grownSize - sproutSize) * left;
    }
    // The tile it stands on picks which look it has, the same way for every
    // player and every frame.
    const variantTile = vector.floor(pos);
    aboveGround.push({
      depth: pos[1],
      paint: () => {
        paintWithShadow(painter, "shadow_small", type, footOf(pos), size, {
          variantTile,
        });
      },
    });

    considerTarget(
      { domain: "structure", type, regionId, subTileId },
      type,
      pos,
      size
    );
  }

  for (const id of world.entities.query("type", "position")) {
    const entityType = world.entities.get(id, "type");
    const pos = world.entities.get(id, "position");

    if (entityType === "site" || encBuildingType.guard(entityType)) {
      // A site draws as what it will be.
      const result = world.entities.optGet(id, "result");
      const tier = buildingTiers[0];
      const name = `${result?.type ?? entityType}_${tier}`;
      const bounds = world.entities.get(id, "bounds");
      const [, height] = bounds;
      const { foot } = stanceOf(entityType, pos, height, painter.textured);
      const process = world.entities.optGet(id, "process");
      // A building is all there, a site as far as it has been raised. Taken
      // apart, either empties back to its ghost as the dismantling goes on.
      const raised =
        result == null
          ? 1
          : process?.type === "crafting"
            ? progressOf(process, serverNow)
            : 0;
      const share =
        process?.type === "dismantling"
          ? 1 - progressOf(process, serverNow)
          : raised;

      const target: EntityTarget = { domain: "entity", type: entityType, id };
      // Its top edge, so everything standing on it is drawn after it.
      const depth = pos[1] - height / 2;
      considerTarget(target, name, foot, pxPerTile);
      aboveGround.push({
        depth,
        paint: () => {
          const filling =
            (result != null || process?.type === "dismantling") &&
            painter.textured;
          const draw = (sprite: string, at: Pos) => {
            if (filling) {
              paintFilling(painter, sprite, footOf(at), pxPerTile, share, id);
            } else {
              paintSprite(painter, sprite, footOf(at), pxPerTile);
            }
          };

          draw(name, foot);
          // Zoomed out, a building is one flat square.
          if (!painter.textured) return;
          for (const port of portsOfEntity(world, id)) {
            // Each covers one tile, standing on its bottom edge.
            draw(portSpriteOf(tier, port), vector.add(port.inside, [0, 0.5]));
          }
        },
      });
      // In the bay on its middle tile. A site makes nothing until it is built.
      if (result == null) showMaking(target, vector.add(pos, [0, 0.5]), depth);
      continue;
    }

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

        // A player is drawn as they chose to look.
        const using =
          entityType === "player"
            ? {
                ...painter,
                atlas: lookAtlas(
                  atlas,
                  world.entities.optGet(id, "appearance") ??
                    getClientConfig().character.appearance
                ),
              }
            : painter;

        considerTarget(
          { domain: "entity", type: entityType, id },
          spriteName,
          pos,
          pxPerTile,
          using
        );

        aboveGround.push({
          depth: pos[1],
          paint: () => {
            paintWithShadow(
              using,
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
              ? atlas.sprites.get(
                  conduitSpriteName("conveyor", belt.data.facing)
                )?.raise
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
        const name = PILE_SPRITE;
        const [, height] = world.entities.get(id, "bounds");
        const { foot, tiles } = stanceOf(
          entityType,
          pos,
          height,
          painter.textured
        );
        const target: EntityTarget = {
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

        const raised = vector.sub(foot, [
          0,
          (atlas.sprites.get(name)?.raise ?? 0) / atlas.tileSize,
        ]);
        showMaking(target, raised, depth);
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
