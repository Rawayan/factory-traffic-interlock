import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  Direction,
  SignalColor,
} from "../../domain/models.js";

import { createInitialJunctionState } from "../../domain/junction-state.js";

const mocks = vi.hoisted(() => {
  const controllerCommandUpdateMany = vi.fn(async () => ({ count: 1 }));
  const signalStateUpdateMany = vi.fn(async () => ({ count: 1 }));
  const junctionUpdate = vi.fn(
    async (_args: Record<string, unknown>) => ({}),
  );
  const auditLogCreate = vi.fn(async () => ({}));

  const tx = {
    controllerCommand: { updateMany: controllerCommandUpdateMany },
    signalState: { updateMany: signalStateUpdateMany },
    junction: { update: junctionUpdate },
    auditLog: { create: auditLogCreate },
  };

  const transaction = vi.fn(
    async (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  );

  return {
    controllerCommandUpdateMany,
    signalStateUpdateMany,
    junctionUpdate,
    auditLogCreate,
    tx,
    transaction,
  };
});

vi.mock("../../config/prisma.js", () => ({
  default: {
    $transaction: mocks.transaction,
  },
}));

import { ControllerPersistence } from "../controller-persistence.js";

describe("ControllerPersistence.recordAcknowledgement", () => {
  beforeEach(() => {
    mocks.controllerCommandUpdateMany.mockClear();
    mocks.signalStateUpdateMany.mockClear();
    mocks.junctionUpdate.mockClear();
    mocks.auditLogCreate.mockClear();
    mocks.transaction.mockClear();
  });

  it("does not overwrite the junction mode when persisting an ACK", async () => {
    const persistence = new ControllerPersistence();
    const now = new Date();

    const state = createInitialJunctionState("junction-a", "Junction A");
    state.signals[Direction.NORTH] = {
      desiredState: SignalColor.GREEN,
      actualState: SignalColor.GREEN,
    };

    await persistence.recordAcknowledgement(
      {
        id: "command-1",
        junctionId: "junction-a",
        stage: {
          phase: "GREEN",
          direction: Direction.NORTH,
          durationMs: 0,
        },
        desiredStates: {
          [Direction.NORTH]: SignalColor.GREEN,
        },
        issuedAt: now,
      },
      {
        commandId: "command-1",
        status: "ACK",
        message: "ok",
        acknowledgedAt: now,
      },
      state,
    );

    // The exact object match fails if a `mode` field is reintroduced.
    expect(mocks.junctionUpdate).toHaveBeenCalledWith({
      where: { id: "junction-a" },
      data: { controllerStatus: "ONLINE" },
    });

    expect(
      mocks.junctionUpdate.mock.calls.some((call) => {
        const data = call[0]?.data as
          | Record<string, unknown>
          | undefined;
        return Boolean(data && "mode" in data);
      }),
    ).toBe(false);
  });
});
