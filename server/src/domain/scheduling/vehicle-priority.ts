
import { VehicleType } from "../models.js";

export const VEHICLE_PRIORITY_SCORE: Record<VehicleType, number> = {
  [VehicleType.EMERGENCY]: 100,
  [VehicleType.TRUCK]: 60,
  [VehicleType.FORKLIFT]: 30,
  [VehicleType.EMPLOYEE_VEHICLE]: 10,
};

/**
 * Returns a deterministic priority score for a vehicle.
 *
 * An unknown/missing vehicle type receives the lowest priority
 * when a queue is non-empty.
 */
export function getVehiclePriorityScore(
  vehicleType?: VehicleType,
): number {
  if (vehicleType === undefined) {
    return VEHICLE_PRIORITY_SCORE[VehicleType.EMPLOYEE_VEHICLE];
  }

  return VEHICLE_PRIORITY_SCORE[vehicleType];
}

/**
 * Returns the highest-priority vehicle type in a collection.
 *
 * The collection may contain multiple vehicle types.
 */
export function getHighestPriorityVehicleType(
  vehicleTypes: readonly VehicleType[],
): VehicleType | undefined {
  if (vehicleTypes.length === 0) {
    return undefined;
  }

  return vehicleTypes.reduce((highest, current) => {
    return getVehiclePriorityScore(current) >
      getVehiclePriorityScore(highest)
      ? current
      : highest;
  });
}
