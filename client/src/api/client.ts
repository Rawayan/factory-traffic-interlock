
import type {
  AuditHistoryPage,
  ControllerCommand,
  Direction,
  JunctionState,
  JunctionSummary,
  SimulationConfig,
  TelemetryEventInput,
  TelemetryResult,
} from "./types";

const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ||
  "http://localhost:5000";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      "Cannot reach the backend. Check that the API server is running.",
      0,
    );
  }

  let body: unknown = null;

  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const message =
      body &&
      typeof body === "object" &&
      "message" in body &&
      typeof (body as { message?: unknown }).message === "string"
        ? (body as { message: string }).message
        : `Request failed with status ${response.status}.`;

    throw new ApiError(message, response.status);
  }

  return body as T;
}

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }

  const text = search.toString();

  return text ? `?${text}` : "";
}

export const api = {
  async health(): Promise<{ message: string }> {
    return request<{ message: string }>("/health");
  },

  async listJunctions(includeInactive = false): Promise<JunctionSummary[]> {
    const body = await request<{
      data: JunctionSummary[];
    }>(`/api/junctions${query({ includeInactive: includeInactive ? "true" : undefined })}`);

    return body.data;
  },

  async getJunctionState(
    junctionId: string,
  ): Promise<JunctionState> {
    const body = await request<{ data: JunctionState }>(
      `/api/junctions/${encodeURIComponent(junctionId)}/state`,
    );

    return body.data;
  },

  async createJunction(input: {
    name: string;
    code?: string;
    location?: string;
  }): Promise<JunctionSummary> {
    const body = await request<{ data: JunctionSummary }>(
      "/api/junctions",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );

    return body.data;
  },

  async sendTelemetry(
    event: TelemetryEventInput,
  ): Promise<{ status: string; data: TelemetryResult }> {
    return request<{ status: string; data: TelemetryResult }>(
      "/api/telemetry/events",
      {
        method: "POST",
        body: JSON.stringify(event),
      },
    );
  },

  async sendCommand(
    junctionId: string,
    body:
      | { command: "MANUAL_GREEN_REQUEST"; direction: Direction }
      | { command: "RETURN_TO_AUTOMATIC" },
  ): Promise<unknown> {
    return request(
      `/api/junctions/${encodeURIComponent(junctionId)}/commands`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
  },

  async recoverJunction(junctionId: string): Promise<JunctionState> {
    const body = await request<{ data: JunctionState }>(
      `/api/junctions/${encodeURIComponent(junctionId)}/recover`,
      { method: "POST" },
    );

    return body.data;
  },

  async configureSimulation(
    config: SimulationConfig,
  ): Promise<void> {
    await request("/api/controller/simulation/config", {
      method: "POST",
      body: JSON.stringify(config),
    });
  },

  async setControllerOnline(online: boolean): Promise<void> {
    await request("/api/controller/simulation/online", {
      method: "POST",
      body: JSON.stringify({ online }),
    });
  },

  async getPendingCommands(
    junctionId: string,
  ): Promise<ControllerCommand[]> {
    const body = await request<{ data: ControllerCommand[] }>(
      `/api/controller/pending${query({ junctionId })}`,
    );

    return body.data;
  },

  async acknowledgeCommand(input: {
    commandId: string;
    status: "ACK" | "NACK" | "OFFLINE";
    message?: string;
  }): Promise<void> {
    await request("/api/controller/ack", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async getHistory(
    junctionId: string,
    filters: {
      eventType?: string;
      direction?: string;
      mode?: string;
      limit?: number;
      offset?: number;
    },
  ): Promise<AuditHistoryPage> {
    const body = await request<{ data: AuditHistoryPage }>(
      `/api/junctions/${encodeURIComponent(junctionId)}/history${query(filters)}`,
    );

    return body.data;
  },
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "An unexpected error occurred.";
}
