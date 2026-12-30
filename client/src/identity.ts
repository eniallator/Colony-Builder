// Who this browser is, to those it plays with.
import {
  encPlayerId,
  unsafeHostSecret,
  uuidV7,
  type HostSecret,
  type PlayerId,
  type PublicHostId,
} from "@colony-builder/shared";

const HOST_SECRET_KEY = "host-secret";
const SECRET_BYTES = 16;

// Somewhere the player is known by an id which is no use anywhere else.
export type PlayerScope =
  `world:${string}` | `server:${string}` | `host:${PublicHostId}`;

// What this browser hosts as, made the first time it is asked for.
export const hostSecret = (): HostSecret => {
  const stored = localStorage.getItem(HOST_SECRET_KEY);
  if (stored != null) return unsafeHostSecret(stored);

  // Unlike `randomUUID`, this is there without a secure context.
  const bytes = crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
  const made = unsafeHostSecret(
    Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
  );
  localStorage.setItem(HOST_SECRET_KEY, made);
  return made;
};

export const playerIdFor = (scope: PlayerScope): PlayerId => {
  const key = `player-id:${scope}`;
  const stored = localStorage.getItem(key);
  if (encPlayerId.guard(stored)) return stored;

  const made = uuidV7() as PlayerId;
  localStorage.setItem(key, made);
  return made;
};
