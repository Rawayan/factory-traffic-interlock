
import { Direction } from "./models.js";

export const ALL_DIRECTIONS: Direction[] = [
  Direction.NORTH,
  Direction.SOUTH,
  Direction.EAST,
  Direction.WEST,
];

export const NORTH_SOUTH_GROUP: Direction[] = [
  Direction.NORTH,
  Direction.SOUTH,
];

export const EAST_WEST_GROUP: Direction[] = [
  Direction.EAST,
  Direction.WEST,
];

export function getDirectionGroup(
  direction: Direction,
): Direction[] {
  if (
    direction === Direction.NORTH ||
    direction === Direction.SOUTH
  ) {
    return NORTH_SOUTH_GROUP;
  }

  return EAST_WEST_GROUP;
}

export function getConflictingDirections(
  direction: Direction,
): Direction[] {
  if (
    direction === Direction.NORTH ||
    direction === Direction.SOUTH
  ) {
    return EAST_WEST_GROUP;
  }

  return NORTH_SOUTH_GROUP;
}

export function areDirectionsConflicting(
  first: Direction,
  second: Direction,
): boolean {
  return getConflictingDirections(first).includes(second);
}
