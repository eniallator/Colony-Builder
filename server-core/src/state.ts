import type {
  EntityId,
  Pos,
  RegionId,
  ServerMessage,
  Time,
  World,
} from "@colony-builder/shared";

interface PlayerState {
  send: (message: ServerMessage) => void;
  loadedRegions: Set<RegionId>;
  loadedEntities: Set<EntityId>;
  /** The region the camera is in, once the player has been streamed to. */
  cameraRegion?: RegionId;
}

export interface State {
  world: World;
  time: Time;
  players: Map<EntityId, PlayerState>;
  /** Where each entity which faces some way was when it last changed. */
  lastPositions: Map<EntityId, Pos>;
}
