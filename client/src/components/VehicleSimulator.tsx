
import { useRef, useState } from "react";

import { api } from "../api/client";
import type { Direction, VehicleType } from "../api/types";

interface ActiveVehicle {
  vehicleId: string;
  direction: Direction;
  vehicleType: VehicleType;
  nextSequence: number;
}

interface VehicleSimulatorProps {
  junctionId: string;
  busy: string | null;
  onAction: (key: string, action: () => Promise<void>) => Promise<void>;
}

const VEHICLE_TYPES: VehicleType[] = [
  "TRUCK",
  "FORKLIFT",
  "EMPLOYEE_VEHICLE",
  "EMERGENCY",
];

const DIRECTIONS: Direction[] = ["NORTH", "SOUTH", "EAST", "WEST"];

function createEventId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function VehicleSimulator({
  junctionId,
  busy,
  onAction,
}: VehicleSimulatorProps) {
  const [vehicleType, setVehicleType] = useState<VehicleType>("TRUCK");
  const [direction, setDirection] = useState<Direction>("NORTH");
  const [vehicles, setVehicles] = useState<ActiveVehicle[]>([]);
  const counter = useRef(0);

  function createVehicleId(type: VehicleType): string {
    counter.current += 1;

    return `${type.slice(0, 3)}-${Date.now().toString().slice(-5)}-${counter.current}`;
  }

  async function sendArrival(
    type: VehicleType,
    dir: Direction,
  ): Promise<void> {
    await onAction(`arrive-${type}-${dir}`, async () => {
      const vehicleId = createVehicleId(type);

      await api.sendTelemetry({
        event_id: createEventId(),
        junction_id: junctionId,
        vehicle_id: vehicleId,
        vehicle_type: type,
        event_type: "VEHICLE_ARRIVED",
        direction: dir,
        sequence_no: 1,
        timestamp: new Date().toISOString(),
      });

      setVehicles((current) => [
        ...current,
        {
          vehicleId,
          direction: dir,
          vehicleType: type,
          nextSequence: 2,
        },
      ]);
    });
  }

  async function sendClear(vehicle: ActiveVehicle): Promise<void> {
    await onAction(`clear-${vehicle.vehicleId}`, async () => {
      await api.sendTelemetry({
        event_id: createEventId(),
        junction_id: junctionId,
        vehicle_id: vehicle.vehicleId,
        vehicle_type: vehicle.vehicleType,
        event_type: "VEHICLE_CLEARED",
        direction: vehicle.direction,
        sequence_no: vehicle.nextSequence,
        timestamp: new Date().toISOString(),
      });

      setVehicles((current) =>
        current.filter(
          (item) => item.vehicleId !== vehicle.vehicleId,
        ),
      );
    });
  }

  const disabled = busy !== null;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
      <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
        Telemetry Simulator
      </h2>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="col-span-1 text-xs text-slate-500">
          Vehicle
          <select
            value={vehicleType}
            onChange={(event) =>
              setVehicleType(event.target.value as VehicleType)
            }
            disabled={disabled}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200"
          >
            {VEHICLE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </label>

        <label className="col-span-1 text-xs text-slate-500">
          Direction
          <select
            value={direction}
            onChange={(event) =>
              setDirection(event.target.value as Direction)
            }
            disabled={disabled}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200"
          >
            {DIRECTIONS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => void sendArrival(vehicleType, direction)}
          className="flex-1 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy?.startsWith("arrive") ? "Sending…" : "Arrive"}
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={() => void sendArrival("EMERGENCY", direction)}
          className="flex-1 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Emergency
        </button>
      </div>

      <div className="mt-4">
        <p className="text-[11px] uppercase tracking-wide text-slate-500">
          Active vehicles ({vehicles.length})
        </p>

        {vehicles.length === 0 ? (
          <p className="mt-2 text-xs text-slate-600">
            No simulated vehicles. Send an arrival to populate a queue.
          </p>
        ) : (
          <ul className="mt-2 space-y-1">
            {vehicles.map((vehicle) => (
              <li
                key={vehicle.vehicleId}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 px-2 py-1.5 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      vehicle.vehicleType === "EMERGENCY"
                        ? "bg-red-400"
                        : "bg-sky-400"
                    }`}
                  />
                  <span className="truncate text-slate-300">
                    {vehicle.vehicleId}
                  </span>
                  <span className="shrink-0 text-slate-500">
                    {vehicle.direction}
                  </span>
                </span>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => void sendClear(vehicle)}
                  className="rounded bg-slate-800 px-2 py-1 font-semibold text-slate-300 hover:bg-slate-700 disabled:opacity-50"
                >
                  Clear
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
