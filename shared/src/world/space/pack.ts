import type { Pos } from "../../geometry/index.ts";

export const I32_BITS = 32;

/** One number for a pair of signed coordinates of `bits` each. */
export const packPos = ([x, y]: Pos, bits: number): bigint =>
  (BigInt.asUintN(bits, BigInt(x)) << BigInt(bits)) |
  BigInt.asUintN(bits, BigInt(y));

export const unpackPos = (
  packed: bigint,
  bits: number
): [x: number, y: number] => [
  Number(BigInt.asIntN(bits, packed >> BigInt(bits))),
  Number(BigInt.asIntN(bits, packed)),
];
