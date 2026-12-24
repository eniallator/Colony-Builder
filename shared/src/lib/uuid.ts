import { codUuid } from "../encoding/binary/codec.ts";

// A version 7 UUID: the time it is made, followed by random bits.
export const uuidV7 = (now: number = Date.now()): string => {
  const view = new DataView(crypto.getRandomValues(new Uint8Array(16)).buffer);
  view.setUint16(0, Math.floor(now / 2 ** 32));
  view.setUint32(2, now);
  // The version and the variant.
  view.setUint8(6, 0x70 | (view.getUint8(6) & 0x0f));
  view.setUint8(8, 0x80 | (view.getUint8(8) & 0x3f));

  return codUuid.read({ view, pos: 0 });
};
