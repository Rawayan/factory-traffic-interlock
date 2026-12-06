
import { useState } from "react";

import { api } from "../api/client";
import type {
  ControllerCommand,
  ControllerStatus,
  SimulationConfig,
} from "../api/types";
import { controllerStyles, formatTime, shortId } from "../lib/format";

interface ControllerPanelProps {
  controllerStatus: ControllerStatus;
  pending: ControllerCommand[];
  busy: string | null;
  onAction: (key: string, action: () => Promise<void>) => Promise<void>;
}

const MODES: SimulationConfig["mode"][] = [
  "ACK",
  "NACK",
  "OFFLINE",
  "DELAYED_ACK",
  "MANUAL_ACK",
];

export function ControllerPanel({
  controllerStatus,
  pending,
  busy,
  onAction,
}: ControllerPanelProps) {
  const [mode, setMode] = useState<SimulationConfig["mode"]>("ACK");
  const [delayMs, setDelayMs] = useState(1000);

  const disabled = busy !== null;
  const online = controllerStatus !== "OFFLINE";

  function toggleOnline(): void {
    void onAction("controller-online", async () => {
      await api.setControllerOnline(!online);
    });
  }

  function applySimulation(): void {
    void onAction("simulation", async () => {
      await api.configureSimulation({
        mode,
        ...(mode === "DELAYED_ACK" ? { delayMs } : {}),
      });
    });
  }

  function acknowledge(
    commandId: string,
    status: "ACK" | "NACK" | "OFFLINE",
  ): void {
    void onAction(`ack-${commandId}`, async () => {
      await api.acknowledgeCommand({ commandId, status });
    });
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
          Controller
        </h2>
        <span
          className={`flex items-center gap-1.5 text-xs font-semibold ${controllerStyles(
            controllerStatus,
          )}`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              online ? "bg-emerald-400" : "bg-red-500"
            }`}
          />
          {controllerStatus}
        </span>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={toggleOnline}
        className={`mt-3 w-full rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
          online
            ? "bg-red-700 hover:bg-red-600"
            : "bg-emerald-700 hover:bg-emerald-600"
        }`}
      >
        {online ? "Simulate OFFLINE" : "Simulate ONLINE"}
      </button>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <label className="text-xs text-slate-500">
          Next response
          <select
            value={mode}
            onChange={(event) =>
              setMode(event.target.value as SimulationConfig["mode"])
            }
            disabled={disabled}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200"
          >
            {MODES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="text-xs text-slate-500">
          Delay (ms)
          <input
            type="number"
            min={0}
            max={60000}
            step={100}
            value={delayMs}
            onChange={(event) =>
              setDelayMs(Number(event.target.value))
            }
            disabled={disabled || mode !== "DELAYED_ACK"}
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200 disabled:opacity-40"
          />
        </label>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={applySimulation}
        className="mt-2 w-full rounded-lg bg-slate-700 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy === "simulation" ? "Applying…" : "Apply next response"}
      </button>

      <div className="mt-4">
        <p className="text-[11px] uppercase tracking-wide text-slate-500">
          Pending commands ({pending.length})
        </p>

        {pending.length === 0 ? (
          <p className="mt-2 text-xs text-slate-600">
            No commands awaiting acknowledgement.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {pending.map((command) => (
              <li
                key={command.id}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-2"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono text-slate-400">
                    {shortId(command.id, 10)}
                  </span>
                  <span className="text-slate-500">
                    {command.direction ?? "—"} · {formatTime(command.issuedAt)}
                  </span>
                </div>

                <div className="mt-1.5 flex gap-1.5">
                  {(["ACK", "NACK", "OFFLINE"] as const).map(
                    (status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={disabled || !command.manuallyAckable}
                        onClick={() => acknowledge(command.id, status)}
                        title={
                          command.manuallyAckable
                            ? `Send ${status}`
                            : "Command auto-acknowledges; select MANUAL_ACK simulation first"
                        }
                        className={`flex-1 rounded px-2 py-1 text-[11px] font-semibold disabled:opacity-40 ${
                          status === "ACK"
                            ? "bg-emerald-700 hover:bg-emerald-600"
                            : status === "NACK"
                              ? "bg-amber-700 hover:bg-amber-600"
                              : "bg-slate-700 hover:bg-slate-600"
                        }`}
                      >
                        {status}
                      </button>
                    ),
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
