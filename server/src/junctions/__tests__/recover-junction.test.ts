import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const order: string[] = [];

  const junctionFindFirst = vi.fn();
  const transitionFindFirst = vi.fn();
  const controllerCommandFindFirst = vi.fn();
  const manualOverrideFindFirst = vi.fn();

  const signalStateUpdateMany = vi.fn(async () => {
    order.push("signals-red");
    return { count: 4 };
  });
  const transitionUpdateMany = vi.fn(async () => ({ count: 0 }));
  const controllerCommandUpdateMany = vi.fn(async () => ({ count: 0 }));
  const manualOverrideUpdateMany = vi.fn(async () => ({ count: 0 }));
  const junctionUpdate = vi.fn(async () => ({}));
  const auditLogCreate = vi.fn(async () => ({}));

  const tx = {
    signalState: { updateMany: signalStateUpdateMany },
    transition: { updateMany: transitionUpdateMany },
    controllerCommand: { updateMany: controllerCommandUpdateMany },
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

  return {
    order,
    junctionFindFirst,
    transitionFindFirst,
    controllerCommandFindFirst,
    manualOverrideFindFirst,
    signalStateUpdateMany,
    junctionUpdate,
    auditLogCreate,
    tx,
    transaction,
    requestTransitionCancellation,
    waitForTransitionIdle,
  };
});

vi.mock("../../config/prisma.js", () => ({
  default: {
    junction: { findFirst: mocks.junctionFindFirst },
    transition: { findFirst: mocks.transitionFindFirst },
    controllerCommand: { findFirst: mocks.controllerCommandFindFirst },
    manualOverride: { findFirst: mocks.manualOverrideFindFirst },
    $transaction: mocks.transaction,
  },
}));

vi.mock("../../transitions/transition.service.js", () => ({
  requestTransitionCancellation: mocks.requestTransitionCancellation,
  waitForTransitionIdle: mocks.waitForTransitionIdle,
}));

import { recoverJunction } from "../junction.service.js";

describe("recoverJunction", () => {
  beforeEach(() => {
    mocks.order.length = 0;
    mocks.junctionFindFirst.mockReset();
    mocks.transitionFindFirst.mockReset();
    mocks.controllerCommandFindFirst.mockReset();
    mocks.manualOverrideFindFirst.mockReset();
    mocks.signalStateUpdateMany.mockClear();
    mocks.junctionUpdate.mockClear();
    mocks.auditLogCreate.mockClear();
    mocks.transaction.mockClear();
    mocks.requestTransitionCancellation.mockClear();
    mocks.waitForTransitionIdle.mockClear();

    mocks.junctionFindFirst.mockResolvedValue({
      id: "junction-a",
      name: "Junction A",
      code: "JUNCTION_A",
      location: null,
      mode: "MANUAL",
      controllerStatus: "DEGRADED",
      isActive: true,
      signals: [],
      queues: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    mocks.transitionFindFirst.mockResolvedValue(null);
    mocks.controllerCommandFindFirst.mockResolvedValue(null);
    mocks.manualOverrideFindFirst.mockResolvedValue(null);
  });

  it("cancels and awaits any in-flight plan before forcing RED", async () => {
    await recoverJunction("JUNCTION_A");

    const cancelIndex = mocks.order.indexOf("cancel");
    const waitIndex = mocks.order.indexOf("wait");
    const signalsIndex = mocks.order.indexOf("signals-red");

    expect(mocks.requestTransitionCancellation).toHaveBeenCalledWith(
      "junction-a",
    );
    expect(mocks.waitForTransitionIdle).toHaveBeenCalledWith("junction-a");
    expect(cancelIndex).toBeGreaterThanOrEqual(0);
    expect(waitIndex).toBeGreaterThan(cancelIndex);
    expect(signalsIndex).toBeGreaterThan(waitIndex);
  });

  it("forces RED and returns the junction to AUTOMATIC/ONLINE", async () => {
    await recoverJunction("JUNCTION_A");

    expect(mocks.signalStateUpdateMany).toHaveBeenCalledWith({
      where: { junctionId: "junction-a" },
      data: { desiredState: "RED", actualState: "RED" },
    });

    expect(mocks.junctionUpdate).toHaveBeenCalledWith({
      where: { id: "junction-a" },
      data: { mode: "AUTOMATIC", controllerStatus: "ONLINE" },
    });

    expect(mocks.auditLogCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          junctionId: "junction-a",
          eventType: "OPERATOR_RECOVERY_RESET",
          mode: "AUTOMATIC",
        }),
      }),
    );
  });
});
