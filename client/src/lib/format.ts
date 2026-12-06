
export function formatTime(value?: string | null): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function formatDateTime(value?: string | null): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString();
}

export function shortId(value: string, length = 8): string {
  return value.length > length ? value.slice(0, length) : value;
}

export function modeStyles(mode: string): string {
  switch (mode) {
    case "AUTOMATIC":
      return "border-emerald-500/40 bg-emerald-500/10 text-emerald-300";
    case "MANUAL":
      return "border-amber-500/40 bg-amber-500/10 text-amber-300";
    case "EMERGENCY":
      return "border-red-500/50 bg-red-500/15 text-red-300";
    case "DEGRADED":
      return "border-orange-500/40 bg-orange-500/10 text-orange-300";
    case "FAIL_SAFE":
      return "border-red-700/60 bg-red-900/30 text-red-200";
    default:
      return "border-slate-600 bg-slate-800 text-slate-300";
  }
}

export function controllerStyles(status: string): string {
  switch (status) {
    case "ONLINE":
      return "text-emerald-400";
    case "OFFLINE":
      return "text-red-400";
    case "DEGRADED":
      return "text-orange-400";
    default:
      return "text-slate-400";
  }
}

export function signalColor(color: string): string {
  const normalized = color === "ALL_RED" ? "RED" : color;

  switch (normalized) {
    case "GREEN":
      return "text-emerald-400";
    case "YELLOW":
      return "text-amber-300";
    default:
      return "text-red-400";
  }
}

export function signalDot(color: string): string {
  const normalized = color === "ALL_RED" ? "RED" : color;

  switch (normalized) {
    case "GREEN":
      return "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]";
    case "YELLOW":
      return "bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.8)]";
    default:
      return "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.7)]";
  }
}

export function eventTone(eventType: string): string {
  if (eventType.includes("EMERGENCY")) {
    return "text-red-300";
  }

  if (eventType.includes("FAIL_SAFE") || eventType.includes("REJECTED")) {
    return "text-orange-300";
  }

  if (
    eventType.includes("ACK") ||
    eventType.includes("CREATED") ||
    eventType.includes("PROCESSED")
  ) {
    return "text-emerald-300";
  }

  return "text-slate-300";
}
