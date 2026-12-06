
import { useEffect, useState } from "react";

import { api, errorMessage } from "../api/client";
import type { AuditHistoryPage } from "../api/types";
import { eventTone, formatTime } from "../lib/format";

interface AuditHistoryProps {
  junctionId: string;
  refreshSignal: number;
}

const PAGE_SIZE = 25;

export function AuditHistory({
  junctionId,
  refreshSignal,
}: AuditHistoryProps) {
  const [eventType, setEventType] = useState("");
  const [direction, setDirection] = useState("");
  const [mode, setMode] = useState("");
  const [applied, setApplied] = useState({
    eventType: "",
    direction: "",
    mode: "",
  });
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<AuditHistoryPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load(): Promise<void> {
      setLoading(true);
      setError(null);

      try {
        const result = await api.getHistory(junctionId, {
          eventType: applied.eventType || undefined,
          direction: applied.direction || undefined,
          mode: applied.mode || undefined,
          limit: PAGE_SIZE,
          offset,
        });

        if (!cancelled) {
          setPage(result);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(errorMessage(loadError));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [junctionId, applied, offset, refreshSignal]);

  function applyFilters(): void {
    setOffset(0);
    setApplied({ eventType: eventType.trim(), direction, mode });
  }

  function resetFilters(): void {
    setEventType("");
    setDirection("");
    setMode("");
    setOffset(0);
    setApplied({ eventType: "", direction: "", mode: "" });
  }

  const total = page?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + PAGE_SIZE, total);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/50 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-400">
          Audit & Event History
        </h2>
        <span className="text-xs text-slate-500">
          {loading ? "loading…" : `${from}-${to} of ${total}`}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input
          value={eventType}
          onChange={(event) => setEventType(event.target.value)}
          placeholder="Event type (e.g. EMERGENCY)"
          className="col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200 placeholder:text-slate-600"
        />

        <select
          value={direction}
          onChange={(event) => setDirection(event.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200"
        >
          <option value="">All directions</option>
          <option value="NORTH">NORTH</option>
          <option value="SOUTH">SOUTH</option>
          <option value="EAST">EAST</option>
          <option value="WEST">WEST</option>
        </select>

        <select
          value={mode}
          onChange={(event) => setMode(event.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200"
        >
          <option value="">All modes</option>
          <option value="AUTOMATIC">AUTOMATIC</option>
          <option value="MANUAL">MANUAL</option>
          <option value="EMERGENCY">EMERGENCY</option>
          <option value="DEGRADED">DEGRADED</option>
          <option value="FAIL_SAFE">FAIL_SAFE</option>
        </select>

        <div className="col-span-2 flex gap-2 sm:col-span-4">
          <button
            type="button"
            onClick={applyFilters}
            className="rounded-lg bg-slate-700 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-600"
          >
            Filter
          </button>
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800"
          >
            Reset
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
          {error}
        </p>
      )}

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-2">Time</th>
              <th className="py-2 pr-2">Event</th>
              <th className="py-2 pr-2">Direction</th>
              <th className="py-2 pr-2">Mode</th>
              <th className="py-2 pr-2">Entity</th>
              <th className="py-2">Details</th>
            </tr>
          </thead>
          <tbody>
            {page?.items.map((item) => (
              <tr
                key={item.id}
                className="border-b border-slate-800/60 align-top"
              >
                <td className="whitespace-nowrap py-2 pr-2 text-slate-500">
                  {formatTime(item.createdAt)}
                </td>
                <td
                  className={`py-2 pr-2 font-semibold ${eventTone(
                    item.eventType,
                  )}`}
                >
                  {item.eventType}
                </td>
                <td className="py-2 pr-2 text-slate-400">
                  {item.direction ?? "—"}
                </td>
                <td className="py-2 pr-2 text-slate-400">
                  {item.mode ?? "—"}
                </td>
                <td className="py-2 pr-2 text-slate-500">
                  {item.entityType}
                </td>
                <td className="max-w-[260px] py-2 text-slate-500">
                  <span className="line-clamp-2 break-all">
                    {item.details ?? "—"}
                  </span>
                </td>
              </tr>
            ))}

            {!loading && (page?.items.length ?? 0) === 0 && (
              <tr>
                <td
                  colSpan={6}
                  className="py-6 text-center text-slate-600"
                >
                  No audit entries match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={offset === 0 || loading}
          onClick={() =>
            setOffset((current) => Math.max(0, current - PAGE_SIZE))
          }
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={offset + PAGE_SIZE >= total || loading}
          onClick={() => setOffset((current) => current + PAGE_SIZE)}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </section>
  );
}
