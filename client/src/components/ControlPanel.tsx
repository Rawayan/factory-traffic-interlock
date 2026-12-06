
import { useState } from "react";

import { api, errorMessage } from "../api/client";
import type { Direction } from "../api/types";
import { createEventId, createVehicleId } from "../lib/ids";

interface ControlPanelProps {
  junctionId: string;
  busy: string | null;
  transitionActive: boolean;
  onAction: (key: string, action: () => Promise<void>) => Promise<void>;
}

interface StressResult {
  label: string;
  ok: boolean;
  message: string;
}

const DIRECTIONS: Direction[] = ["NORTH", "SOUTH", "EAST", "WEST"];

export function ControlPanel({
  junctionId,
  busy,
  transitionActive,
  onAction,
}: ControlPanelProps) {
  const [direction, setDirection] = useState<Direction>("NORTH");
  const [stressResults, setStressResults] = useState<StressResult[]>([]);

  const disabled = busy !== null;
  const manualDisabled = disabled || transitionActive;

  function requestManualGreen(): void {
    void onAction("manual-green", async () => {
      await api.sendCommand(junctionId, {
        command: "MANUAL_GREEN_REQUEST",
        direction,
      });
    });
  }

  function returnToAutomatic(): void {
    void onAction("return-auto", async () => {
      await api.sendCommand(junctionId, {
        command: "RETURN_TO_AUTOMATIC",
      });
    });
  }

  function recover(): void {
    const confirmed = window.confirm(
      "Recovery forces ALL signals RED and returns to AUTOMATIC. Confirm the physical intersection is clear.",
    );

    if (!confirmed) {
      return;
    }

    void onAction("recover", async () => {
      await api.recoverJunction(junctionId);
    });
  }

  function runStressTest(): void {
    void onAction("stress", async () => {
      const timestamp = new Date().toISOString();

      const events = [
        {
          label: "TRUCK → NORTH",
          send: () =>
            api.sendTelemetry({
              event_id: createEventId(),
              junction_id: junctionId,
              vehicle_id: createVehicleId("TRUCK"),
              vehicle_type: "TRUCK",
              event_type: "VEHICLE_ARRIVED",
              direction: "NORTH",
              sequence_no: 1,
              timestamp,
            }),
        },
        {
          label: "EMERGENCY → EAST",
          send: () =>
            api.sendTelemetry({
              event_id: createEventId(),
              junction_id: junctionId,
              vehicle_id: createVehicleId("EMERGENCY"),
              vehicle_type: "EMERGENCY",
              event_type: "VEHICLE_ARRIVED",
              direction: "EAST",
              sequence_no: 1,
              timestamp,
            }),
        },
        {
          label: "FORKLIFT → WEST",
          send: () =>
            api.sendTelemetry({
              event_id: createEventId(),
              junction_id: junctionId,
              vehicle_id: createVehicleId("FORKLIFT"),
              vehicle_type: "FORKLIFT",
              event_type: "VEHICLE_ARRIVED",
              direction: "WEST",
              sequence_no: 1,
              timestamp,
            }),
        },
        {
          label: "EMPLOYEE → SOUTH",
          send: () =>
            api.sendTelemetry({
              event_id: createEventId(),
              junction_id: junctionId,
              vehicle_id: createVehicleId("EMPLOYEE"),
              vehicle_type: "EMPLOYEE_VEHICLE",
              event_type: "VEHICLE_ARRIVED",
              direction: "SOUTH",
              sequence_no: 1,
              timestamp,
            }),
        },
        {
          label: "MANUAL GREEN → SOUTH",
          send: () =>
            api.sendCommand(junctionId, {
              command: "MANUAL_GREEN_REQUEST",
              direction: "SOUTH",
            }),
        },
      ];

      const settled = await Promise.allSettled(
        events.map((event) => event.send()),
      );

      setStressResults(
        events.map((event, index) => {
          const result = settled[index];

          if (result.status === "fulfilled") {
            return {
              label: event.label,
              ok: true,
              message: "accepted",
            };
          }

          return {
            label: event.label,
            ok: false,
            message: errorMessage(result.reason),
          };
        }),
      );
    });
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
          Operator Control
        </h2>
        <span className="text-[10px] uppercase tracking-wide text-slate-600">
          intents only
        </span>
      </div>

      <label className="mt-3 block text-xs text-slate-500">
        Override direction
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

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={manualDisabled}
          onClick={requestManualGreen}
          title={
            transitionActive
              ? "Wait for the active transition to settle."
              : undefined
          }
          className="rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Manual Green
        </button>

        <button
          type="button"
          disabled={manualDisabled}
          onClick={returnToAutomatic}
          title={
            transitionActive
              ? "Wait for the active transition to settle."
              : undefined
          }
          className="rounded-lg bg-slate-700 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Return to Auto
        </button>
      </div>

      {transitionActive && (
        <p className="mt-2 text-[11px] font-medium text-sky-300">
          Transition in progress — manual commands are disabled until it
          settles.
        </p>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={recover}
        className="mt-2 w-full rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-sm font-semibold text-red-200 hover:bg-red-900/40 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy === "recover" ? "Resetting…" : "Recover / All-Red Reset"}
      </button>

      <div className="mt-5 border-t border-slate-800 pt-4">
        <button
          type="button"
          disabled={disabled}
          onClick={runStressTest}
          className="w-full rounded-lg bg-violet-600 px-3 py-2.5 text-sm font-bold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy === "stress"
            ? "Firing concurrent events…"
            : "⚡ Concurrent Stress Test"}
        </button>

        {stressResults.length > 0 && (
          <ul className="mt-3 space-y-1">
            {stressResults.map((result) => (
              <li
                key={result.label}
                className="flex items-center justify-between gap-2 rounded bg-slate-950/60 px-2 py-1 text-[11px]"
              >
                <span className="text-slate-400">{result.label}</span>
                <span
                  className={
                    result.ok ? "text-emerald-300" : "text-red-300"
                  }
                  title={result.message}
                >
                  {result.ok ? "accepted" : result.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
