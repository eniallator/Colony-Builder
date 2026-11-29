export const SOCKET_PORT = 8080;

export const TPS = 20;
export const MAX_DT = 2 / TPS;

export const PLAYER_SPEED = 10;
export const ROBOT_SPEED = 5;
export const CONVEYOR_SPEED = 2;
export const CONVEYOR_CENTER_SNAP_DISTANCE = 0.08;

export const TASK_DURATION = 3;
export const TASK_RADIUS = 0.5;
// The most the `u8`s in the messages which manage tasks can count.
export const MAX_TASKS = 255;

export const PICKUP_SQR_RADIUS = 1;

// How near, in tiles, an entity must be to a spot to place an item there.
export const PLACE_RADIUS = 5;

export const ITEM_TILES = 0.5;

export const TEXTURE_BASE_URL = "textures/";

export const REGION_SIDE_LENGTH = 16;

export const MIN_ZOOM = 2;
export const MAX_ZOOM = 6;

export const LOADED_SIDE_LENGTH = 16;
export const UNLOADED_SIDE_LENGTH = 20;
