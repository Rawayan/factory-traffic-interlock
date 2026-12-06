import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const order: string[] = [];

  const junctionFindFirst = vi.fn();
  const junctionFindUnique = vi.fn();
  const telemetryFindFirst = vi.fn();
  const manualOverrideFindMany = vi.fn(async () => []);

  const manualOverrideUpdateMany = vi.fn(async () => ({ count: 0 }));
  const junctionUpdate = vi.fn(async () => ({}));
  const auditLogCreate = vi.fn(async () => ({}));

  const tx = {
    manualOverride: { updateMany: manualOverrideUpdateMany },
    junction: { update: junctionUpdate },
    auditLog: { create: auditLogCreate },
  };

  const transaction = vi.fn(
    async (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  );

  const requestTransitionCancellation = vi.fn(() => {
    order.push("cancel");
  });
  const waitForTransitionIdle = vi.fn(async () => {
    order.push("wait");
  });
  const startGreenTransition = vi.fn(
    async (junctionId: string, direction: string) => {
      order.push("start");
      return { status: "STARTED", junctionId, direction };
    },
  );

  return {
    order,
    junctionFindFirst,
    junctionFindUnique,
    telemetryFindFirst,
    manualOverrideFindMany,
    manualOverrideUpdateMany,
    junctionUpdate,
    auditLogCreate,
    tx,
    transaction,
    requestTransitionCancellation,
    waitForTransitionIdle,
    startGreenTransition,
  };
});

vi.mock("../../config/prisma.js", () => ({
  default: {
    junction: {
      findFirst: mocks.junctionFindFirst,
      findUnique: mocks.junctionFindUnique,
    },
    telemetryEvent: { findFirst: mocks.telemetryFindFirst },
    manualOverride: { findMany: mocks.manualOverrideFindMany },
    $transaction: mocks.transaction,
  },
}));

vi.mock("../../transitions/transition.service.js", () => ({
  requestTransitionCancellation: mocks.requestTransitionCancellation,
  waitForTransitionIdle: mocks.waitForTransitionIdle,
  startGreenTransition: mocks.startGreenTransition,
}));

import { requestEmergencyPreemption } from "../arbitration.service.js";

describe("requestEmergencyPreemption", () => {
  beforeEach(() => {
    mocks.order.length = 0;
    mocks.junctionFindFirst.mockReset();
    mocks.junctionFindUnique.mockReset();
    mocks.telemetryFindFirst.mockReset();
    mocks.manualOverrideFindMany.mockReset();
    mocks.manualOverrideUpdateMany.mockClear();
    mocks.junctionUpdate.mockClear();
    mocks.auditLogCreate.mockClear();
    mocks.transaction.mockClear();
    mocks.requestTransitionCancellation.mockClear();
    mocks.waitForTransitionIdle.mockClear();
    mocks.startGreenTransition.mockClear();

    mocks.junctionFindFirst.mockResolvedValue({
      id: "junction-a",
      code: "JUNCTION_A",
      name: "Junction A",
    });
    mocks.junctionFindUnique.mockResolvedValue({
      id: "junction-a",
      mode: "AUTOMATIC",
      controllerStatus: "ONLINE",
    });
    mocks.manualOverrideFindMany.mockResolvedValue([]);
  });

  it("resolves the code, sets EMERGENCY, then restarts GREEN after the plan settles", async () => {
    mocks.telemetryFindFirst.mockResolvedValue({
      eventType: "VEHICLE_ARRIVED",
    });

    const result = await requestEmergencyPreemption(
      "junction_a",
      "NORTH",
      "EMB-1",
    );

    expect(mocks.junctionFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { id: "junction_a" },
            { code: "JUNCTION_A" },
          ],
        },
      }),
    );

    expect(mocks.junctionUpdate).toHaveBeenCalledWith({
      where: { id: "junction-a" },
      data: { mode: "EMERGENCY" },
    });

    expect(mocks.auditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          junctionId: "junction-a",
          eventType: "EMERGENCY_PREEMPTION_REQUESTED",
          mode: "EMERGENCY",
        }),
      }),
    );

    const cancelIndex = mocks.order.indexOf("cancel");
    const waitIndex = mocks.order.indexOf("wait");
    const startIndex = mocks.order.indexOf("start");

    expect(cancelIndex).toBeGreaterThanOrEqual(0);
    expect(waitIndex).toBeGreaterThan(cancelIndex);
    expect(startIndex).toBeGreaterThan(waitIndex);

    expect(mocks.startGreenTransition).toHaveBeenCalledWith(
      "junction-a",
      "NORTH",
    );
    expect(result).toEqual({
      status: "STARTED",
      junctionId: "junction-a",
      direction: "NORTH",
    });
  });

  it("skips preemption when the latest processed event is a clearance", async () => {
    mocks.telemetryFindFirst.mockResolvedValue({
      eventType: "VEHICLE_CLEARED",
    });

    const result = await requestEmergencyPreemption(
      "JUNCTION_A",
      "NORTH",
      "EMB-1",
    );

    expect(mocks.telemetryFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          junctionId: "junction-a",
          vehicleId: "EMB-1",
          processingStatus: "PROCESSED",
        },
        orderBy: { sequenceNo: "desc" },
      }),
    );

    expect(result).toEqual({
      status: "SKIPPED",
      junctionId: "junction-a",
      direction: "NORTH",
      reason: "Vehicle already cleared; preemption not required.",
    });

    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.requestTransitionCancellation).not.toHaveBeenCalled();
    expect(mocks.waitForTransitionIdle).not.toHaveBeenCalled();
    expect(mocks.startGreenTransition).not.toHaveBeenCalled();
  });
});
