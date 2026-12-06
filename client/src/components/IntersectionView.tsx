
import type {
  Direction,
  JunctionState,
  SignalState,
  VehicleQueue,
} from "../api/types";
import {
  controllerStyles,
  modeStyles,
  shortId,
  signalColor,
  signalDot,
} from "../lib/format";

interface IntersectionViewProps {
  state: JunctionState | null;
}

const DIRECTIONS: Direction[] = ["NORTH", "SOUTH", "EAST", "WEST"];

function ApproachCard({
  direction,
  signal,
  queue,
}: {
  direction: Direction;
  signal?: SignalState;
  queue?: VehicleQueue;
}) {
  const actual = signal?.actualState ?? "RED";
  const desired = signal?.desiredState ?? "RED";
  const divergent = actual !== desired;
  const count = queue?.count ?? 0;

  return (
    <div className="rounded-xl border border-slate-700/70 bg-slate-900/80 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold tracking-[0.2em] text-slate-300">
          {direction}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
            count > 0
              ? "bg-sky-500/20 text-sky-300"
              : "bg-slate-800 text-slate-500"
          }`}
        >
          Q {count}
        </span>
      </div>

      <div className="mt-2 space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">ACTUAL</span>
          <span
            className={`flex items-center gap-1.5 font-semibold ${signalColor(actual)}`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${signalDot(actual)}`} />
            {actual === "ALL_RED" ? "RED" : actual}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-500">DESIRED</span>
          <span
            className={`flex items-center gap-1.5 font-semibold ${signalColor(desired)}`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full border-2 border-current ${
                divergent ? "animate-pulse" : ""
              }`}
            />
            {desired === "ALL_RED" ? "RED" : desired}
          </span>
        </div>
      </div>

      {divergent && (
        <p className="mt-2 rounded bg-amber-500/10 px-2 py-1 text-[10px] font-semibold text-amber-300">
          desired ≠ actual
        </p>
      )}
    </div>
  );
}

export function IntersectionView({ state }: IntersectionViewProps) {
  const signalByDirection = new Map(
    (state?.signals ?? []).map((signal) => [signal.direction, signal]),
  );
  const queueByDirection = new Map(
    (state?.queues ?? []).map((queue) => [queue.direction, queue]),
  );

  const cards: Record<Direction, string> = {
    NORTH: "col-start-2 row-start-1",
    WEST: "col-start-1 row-start-2",
    EAST: "col-start-3 row-start-2",
    SOUTH: "col-start-2 row-start-3",
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
          Live Intersection
        </h2>
        {state && (
          <span className="flex items-center gap-1.5 text-xs text-slate-500">
            <span
              className={`h-2 w-2 rounded-full ${
                state.controllerStatus === "ONLINE"
                  ? "bg-emerald-400"
                  : state.controllerStatus === "OFFLINE"
                    ? "bg-red-500"
                    : "bg-orange-400"
              }`}
            />
            Controller{" "}
            <span className={controllerStyles(state.controllerStatus)}>
              {state.controllerStatus}
            </span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 grid-rows-3 gap-2 sm:gap-3">
        {DIRECTIONS.map((direction) => (
          <div key={direction} className={cards[direction]}>
            <ApproachCard
              direction={direction}
              signal={signalByDirection.get(direction)}
              queue={queueByDirection.get(direction)}
            />
          </div>
        ))}

        <div className="col-start-2 row-start-2 flex flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-950/80 p-2 text-center">
          <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500">
            Mode
          </span>
          <span
            className={`mt-1 rounded-lg border px-2 py-1 text-[11px] font-bold ${modeStyles(
              state?.mode ?? "AUTOMATIC",
            )}`}
          >
            {state?.mode ?? "—"}
          </span>

          {state?.activeTransition ? (
            <span className="mt-2 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300">
              {state.activeTransition.phase} → {state.activeTransition.direction}
            </span>
          ) : (
            <span className="mt-2 text-[10px] text-slate-600">
              no active transition
            </span>
          )}

          {state?.pendingCommand && (
            <span className="mt-1 text-[10px] text-amber-300">
              cmd {shortId(state.pendingCommand.id, 6)} pending
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
