
import { useState } from "react";

import { api, errorMessage } from "../api/client";
import type { JunctionSummary } from "../api/types";

interface JunctionManagerProps {
  junctions: JunctionSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
  onCreated: (junction: JunctionSummary) => void;
}

export function JunctionManager({
  junctions,
  selectedId,
  onSelect,
  onCreated,
}: JunctionManagerProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [location, setLocation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(): Promise<void> {
    if (name.trim().length < 2) {
      setError("Junction name must be at least 2 characters.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const junction = await api.createJunction({
        name: name.trim(),
        ...(code.trim() ? { code: code.trim() } : {}),
        ...(location.trim() ? { location: location.trim() } : {}),
      });

      onCreated(junction);
      setName("");
      setCode("");
      setLocation("");
      setOpen(false);
    } catch (createError) {
      setError(errorMessage(createError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        value={selectedId}
        onChange={(event) => onSelect(event.target.value)}
        className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-semibold text-slate-200"
      >
        {junctions.length === 0 && (
          <option value="">No junctions</option>
        )}
        {junctions.map((junction) => (
          <option key={junction.id} value={junction.id}>
            {junction.name} ({junction.code})
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={() => {
          setOpen((current) => !current);
          setError(null);
        }}
        className="rounded-lg border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-300 hover:bg-slate-800"
      >
        {open ? "Close" : "+ New Junction"}
      </button>

      {open && (
        <div className="w-full rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Name (Junction B)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200 placeholder:text-slate-600"
            />
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="Code (JUNCTION_B)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200 placeholder:text-slate-600"
            />
            <input
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Location (optional)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-slate-200 placeholder:text-slate-600"
            />
          </div>

          {error && (
            <p className="mt-2 text-xs text-red-300">{error}</p>
          )}

          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              {submitting ? "Creating…" : "Create Junction"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
