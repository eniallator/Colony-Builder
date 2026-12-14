import { isNumber, isTupleOf, type TypeFromGuard } from "deep-guards";
import { simplePipeable } from "niall-utils/functional";

export const isPos = isTupleOf(isNumber, isNumber);

/** A two-dimensional position, readonly so it is replaced rather than changed in place. */
export type Pos = Readonly<TypeFromGuard<typeof isPos>>;

/** The position of the `idx`th cell of a grid `width` cells wide, counted along each row in turn. */
export const idxToPos = simplePipeable((idx: number, width: number): Pos => [
  idx % width,
  Math.floor(idx / width),
]);

/** The inverse of `idxToPos`. */
export const posToIdx = simplePipeable(
  ([x, y]: Pos, width: number): number => y * width + x
);
