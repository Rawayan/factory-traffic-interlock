
export function createEventId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

let vehicleCounter = 0;

export function createVehicleId(prefix: string): string {
  vehicleCounter += 1;

  return `${prefix.slice(0, 3)}-${Date.now().toString().slice(-5)}-${vehicleCounter}`;
}
