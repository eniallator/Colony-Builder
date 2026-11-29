import type {
  EntityId,
  RegionId,
  ServerMessage,
  Time,
  World,
} from "@colony-builder/shared";
import type { Vector } from "vectyped";

export interface PlayerState {
  send: (message: ServerMessage) => void;
  loadedRegions: Set<RegionId>;
  loadedEntities: Set<EntityId>;
}

export interface State {
  world: World;
  time: Time;
  players: Map<EntityId, PlayerState>;
  /** Where each entity which faces some way was when it last changed. */
  lastPositions: Map<EntityId, Vector<2>>;
}
