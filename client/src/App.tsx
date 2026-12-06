
import { useEffect, useState } from "react";

import {
  ApiError,
  api,
  errorMessage,
} from "./api/client";
import type {
  ControllerCommand,
  JunctionState,
  JunctionSummary,
} from "./api/types";

import { AuditHistory } from "./components/AuditHistory";
import { ControlPanel } from "./components/ControlPanel";
import { ControllerPanel } from "./components/ControllerPanel";
import { ErrorBanner } from "./components/ErrorBanner";
import { IntersectionView } from "./components/IntersectionView";
import { JunctionManager } from "./components/JunctionManager";
import { VehicleSimulator } from "./components/VehicleSimulator";
import { useInterval } from "./hooks/useInterval";
import { formatDateTime } from "./lib/format";

function App() {
  const [junctions, setJunctions] = useState<JunctionSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [state, setState] = useState<JunctionState | null>(null);
  const [pending, setPending] = useState<ControllerCommand[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [backendOnline, setBackendOnline] = useState(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);

  async function refreshData(junctionId: string): Promise<void> {
    try {
      const [nextState, nextPending] = await Promise.all([
        api.getJunctionState(junctionId),
        api.getPendingCommands(junctionId),
      ]);

      setState(nextState);
      setPending(nextPending);
      setBackendOnline(true);
    } catch (refreshError) {
      if (
        refreshError instanceof ApiError &&
        refreshError.status === 0
      ) {
        setBackendOnline(false);
      }
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function bootstrap(): Promise<void> {
      setInitialLoading(true);

      try {
        const list = await api.listJunctions();

        if (cancelled) {
          return;
        }

        setJunctions(list);
        setBackendOnline(true);

        if (list.length > 0) {
          setSelectedId((current) =>
            current && list.some((item) => item.id === current)
              ? current
              : list[0].id,
          );
        }
      } catch (bootstrapError) {
        if (!cancelled) {
          setBackendOnline(false);
          setError(errorMessage(bootstrapError));
        }
      } finally {
        if (!cancelled) {
          setInitialLoading(false);
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      return;
    }

    void refreshData(selectedId);
  }, [selectedId]);

  useInterval(() => {
    if (selectedId) {
      void refreshData(selectedId);
    }
  }, 1500);

  async function runAction(
    key: string,
    action: () => Promise<void>,
  ): Promise<void> {
    setBusy(key);
    setError(null);

    try {
      await action();

      if (selectedId) {
        await refreshData(selectedId);
      }

      setRefreshSignal((current) => current + 1);
    } catch (actionError) {
      setError(errorMessage(actionError));

      if (
        actionError instanceof ApiError &&
        actionError.status === 0
      ) {
        setBackendOnline(false);
      }
    } finally {
      setBusy(null);
    }
  }

  function selectJunction(id: string): void {
    setSelectedId(id);
    setState(null);
    setPending([]);
  }

  function handleCreated(junction: JunctionSummary): void {
    setJunctions((current) => [...current, junction]);
    setSelectedId(junction.id);
  }

  const totalQueue = (state?.queues ?? []).reduce(
    (sum, queue) => sum + queue.count,
    0,
  );

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
        <header className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.25em] text-emerald-400">
              CSI SMART TECH · INDUSTRIAL IoT
            </p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
              Factory Traffic & Bay Interlock
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Operator Console · desired vs actual signal supervision
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                backendOnline
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-red-500/40 bg-red-500/10 text-red-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline
                    ? "bg-emerald-400"
                    : "animate-pulse bg-red-500"
                }`}
              />
              {backendOnline ? "Backend online" : "Backend offline"}
            </span>

            <JunctionManager
              junctions={junctions}
              selectedId={selectedId}
              onSelect={selectJunction}
              onCreated={handleCreated}
            />
          </div>
        </header>

        {!backendOnline && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/30 px-4 py-2 text-sm text-red-200">
            Backend unreachable. The console will keep retrying every
            couple of seconds.
          </div>
        )}

        <ErrorBanner
          message={error}
          onDismiss={() => setError(null)}
        />

        {initialLoading ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/40 text-sm text-slate-500">
            Loading junctions…
          </div>
        ) : !selectedId ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-700 bg-slate-900/30 text-center">
            <p className="text-sm font-semibold text-slate-300">
              No junctions configured
            </p>
            <p className="max-w-md text-xs text-slate-500">
              Create a junction (for example, Junction B) using the
              “New Junction” form above, or seed the database with the
              default Junction A.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard
                label="Selected"
                value={
                  junctions.find((item) => item.id === selectedId)
                    ?.name ?? "—"
                }
                hint={
                  state?.code ??
                  junctions.find((item) => item.id === selectedId)
                    ?.code
                }
              />
              <StatCard
                label="Total queued"
                value={String(totalQueue)}
                hint="vehicles waiting"
              />
              <StatCard
                label="Mode"
                value={state?.mode ?? "—"}
                hint={
                  state?.activeOverride
                    ? `override → ${state.activeOverride.direction}`
                    : "no override"
                }
              />
              <StatCard
                label="Updated"
                value={state ? formatDateTime(state.updatedAt) : "—"}
                hint={
                  state?.activeTransition
                    ? `transition ${state.activeTransition.phase}`
                    : "idle"
                }
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <IntersectionView state={state} />

                <div className="grid gap-4 md:grid-cols-2">
                  {state && (
                    <VehicleSimulator
                      junctionId={state.id}
                      busy={busy}
                      onAction={runAction}
                    />
                  )}

                  {state && (
                    <ControlPanel
                      junctionId={state.id}
                      busy={busy}
                      transitionActive={Boolean(state.activeTransition)}
                      onAction={runAction}
                    />
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {state && (
                  <ControllerPanel
                    controllerStatus={state.controllerStatus}
                    pending={pending}
                    busy={busy}
                    onAction={runAction}
                  />
                )}
              </div>
            </div>

            <AuditHistory
              junctionId={selectedId}
              refreshSignal={refreshSignal}
            />
          </>
        )}

        <footer className="pt-2 text-center text-[11px] text-slate-600">
          Intents are validated by the domain engine · every change is
          written to an immutable audit log.
        </footer>
      </div>
    </main>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
      <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">
        {label}
      </p>
      <p className="mt-1 truncate text-sm font-bold text-slate-200">
        {value}
      </p>
      {hint && (
        <p className="mt-0.5 truncate text-[10px] text-slate-500">
          {hint}
        </p>
      )}
    </div>
  );
}

export default App;
