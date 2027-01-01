import type {
  EntityId,
  Pos,
  RegionId,
  ServerMessage,
  Time,
  World,
} from "@little-foundry/shared";

interface PlayerState {
  send: (message: ServerMessage) => void;
  loadedRegions: Set<RegionId>;
}

export interface State {
  world: World;
  time: Time;
  players: Map<EntityId, PlayerState>;
  // Where each entity which faces some way was when it last changed.
  lastPositions: Map<EntityId, Pos>;
}
