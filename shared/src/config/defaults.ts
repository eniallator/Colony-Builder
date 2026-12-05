import type { DataConfig } from "./types.ts";

const TPS = 20;

/** The configuration a server starts with unless it is given another. */
export const defaultDataConfig: DataConfig = {
  time: { tps: TPS, maxDelta: 2 / TPS },
  world: { regionSideLength: 16, loadedSideLength: 16, unloadedSideLength: 20 },
  camera: { initialZoom: 6, minZoom: 2, maxZoom: 6 },
  player: { speed: 10 },
  robot: { speed: 5 },
  conveyor: { speed: 2, centerSnapDistance: 0.08 },
  items: { pickupSqrRadius: 1, tiles: 0.5 },
  tasks: { duration: 3, radius: 0.5, maxTasks: 255 },
  processing: { duration: 5 },
  placing: { radius: 5 },
  textures: { baseUrl: "textures/" },
};
