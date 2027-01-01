// The limits the server keeps to.
export const MAX_SIGNAL_BYTES = 16 * 1024;

// How often a connection is checked to still be there, in milliseconds.
export const HEARTBEAT_MS = 3e4;

// How long a room lasts unless it is kept alive, in milliseconds.
export const ROOM_TTL_MS = 6e4;

// How long a host who has gone has to come back, which is less than a room
// lasts, so that its guests can still be told.
export const HOST_GRACE_MS = 3e4;

export const CODE_LENGTH = 6;

// How many failed joins one address may make in each window.
export const JOIN_ATTEMPTS = 10;
export const JOIN_WINDOW_MS = 6e4;
