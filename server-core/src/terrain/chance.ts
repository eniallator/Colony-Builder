// The one of `options` which `roll` lands in, each taking a share of it by its
// chance. None if the roll is past them all.
export const byChance = <T extends { chance: number }>(
  options: readonly T[],
  roll: number
): T | undefined => {
  let total = 0;
  for (const option of options) {
    total += option.chance;
    if (roll < total) return option;
  }
  return undefined;
};
