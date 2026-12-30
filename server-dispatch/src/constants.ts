// The limits the server keeps to.
export const MAX_SIGNAL_BYTES = 16 * 1024;

// How often a connection is checked to still be there, in milliseconds.
export const HEARTBEAT_MS = 30_000;

// How long a room lasts without its host, in milliseconds.
export const ROOM_TTL_MS = 60_000;

export const CODE_LENGTH = 6;

// How many failed joins one address may make in each window.
export const JOIN_ATTEMPTS = 10;
export const JOIN_WINDOW_MS = 60_000;
