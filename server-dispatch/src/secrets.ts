// Room codes, invite tokens and the hashes kept of them.
import {
  createHash,
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import {
  unsafePublicHostId,
  unsafeRawToken,
  unsafeRoomCode,
  type HostSecret,
  type PublicHostId,
  type RawPassword,
  type RawToken,
  type RoomCode,
} from "@little-foundry/shared";

import {
  unsafeHashedPassword,
  unsafeHashedToken,
  type HashedPassword,
  type HashedToken,
} from "./types.ts";

// Without the characters which are easily mistaken for one another.
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const SALT_BYTES = 16;
const KEY_BYTES = 32;

export const newCode = (length: number): RoomCode =>
  unsafeRoomCode(
    Array.from({ length }, () =>
      CODE_ALPHABET.charAt(randomInt(CODE_ALPHABET.length))
    ).join("")
  );

export const newToken = (): RawToken =>
  unsafeRawToken(randomBytes(16).toString("base64url"));

export const hashToken = (token: RawToken): HashedToken =>
  unsafeHashedToken(createHash("sha256").update(token).digest("hex"));

// The same for a host every time, without giving away their secret.
export const publicHostId = (secret: HostSecret): PublicHostId =>
  unsafePublicHostId(
    createHash("sha256").update(`host:${secret}`).digest("base64url")
  );

// Which of the overloads is meant has to be said.
const deriveKey = promisify<string, Buffer, number, Buffer>(scrypt);

// The salt and then the key, so that each can be read back.
export const hashPassword = async (
  password: RawPassword
): Promise<HashedPassword> => {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, KEY_BYTES);
  return unsafeHashedPassword(Buffer.concat([salt, key]).toString("hex"));
};

export const isPassword = async (
  password: RawPassword,
  hash: HashedPassword
): Promise<boolean> => {
  const bytes = Buffer.from(hash, "hex");
  const derived = await deriveKey(
    password,
    bytes.subarray(0, SALT_BYTES),
    KEY_BYTES
  );
  return timingSafeEqual(derived, bytes.subarray(SALT_BYTES));
};
