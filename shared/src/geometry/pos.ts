import { isNumber, isTupleOf, type TypeFromGuard } from "deep-guards";

export const isPos = isTupleOf(isNumber, isNumber);

/** A two-dimensional position, readonly so it is replaced rather than changed in place. */
export type Pos = Readonly<TypeFromGuard<typeof isPos>>;
