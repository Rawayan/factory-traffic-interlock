
import {
  describe,
  expect,
  it,
} from "vitest";

import {
  Direction,
  VehicleType,
} from "../../models.js";

import {
  calculateDirectionScore,
  calculateQueueScore,
  calculateStarvationBonus,
  calculateWaitScore,
  STARVATION_THRESHOLD_MS,
} from "../scheduling.scoring.js";

import {
  selectTrafficPhase,
} from "../deterministic-scheduler.js";

import type {
  DirectionDemand,
} from "../scheduling.types.js";

const NOW = 1_000_000;

function demand(
  direction: Direction,
  queueCount: number,
  options: {
    priority?: VehicleType;
    oldestArrival?: number;
  } = {},
): DirectionDemand {
  return {
    direction,
    queueCount,
    highestPriorityVehicleType:
      options.priority,
    oldestVehicleArrivedAtMs:
      options.oldestArrival,
  };
}

describe("Vehicle priority scoring", () => {
  it("gives Emergency the highest priority", () => {
    const emergency = calculateDirectionScore(
      demand(
        Direction.NORTH,
        1,
        { priority: VehicleType.EMERGENCY },
      ),
      NOW,
    );

    const truck = calculateDirectionScore(
      demand(
        Direction.SOUTH,
        1,
        { priority: VehicleType.TRUCK },
      ),
      NOW,
    );

    const forklift = calculateDirectionScore(
      demand(
        Direction.EAST,
        1,
        { priority: VehicleType.FORKLIFT },
      ),
      NOW,
    );

    const employee = calculateDirectionScore(
      demand(
        Direction.WEST,
        1,
        { priority: VehicleType.EMPLOYEE_VEHICLE },
      ),
      NOW,
    );

    expect(emergency.priorityScore).toBeGreaterThan(
      truck.priorityScore,
    );

    expect(truck.priorityScore).toBeGreaterThan(
      forklift.priorityScore,
    );

    expect(forklift.priorityScore).toBeGreaterThan(
      employee.priorityScore,
    );
  });

  it("uses the lowest priority for an unspecified vehicle type", () => {
    const result = calculateDirectionScore(
      demand(Direction.NORTH, 1),
      NOW,
    );

    expect(result.priorityScore).toBe(10);
  });
});

describe("Queue-size scoring", () => {
  it("multiplies queue size by the configured weight", () => {
    expect(calculateQueueScore(5)).toBe(50);
  });

  it("gives an empty queue zero queue score", () => {
    expect(calculateQueueScore(0)).toBe(0);
  });

  it("rejects negative queue sizes", () => {
    expect(() =>
      selectTrafficPhase({
        demands: [
          demand(Direction.NORTH, -1),
        ],
        nowMs: NOW,
      }),
    ).toThrow("non-negative integer");
  });
});

describe("Wait-time scoring", () => {
  it("calculates wait score from elapsed seconds", () => {
    expect(calculateWaitScore(10_000)).toBe(20);
  });

  it("caps the wait-time score at 300 seconds", () => {
    expect(calculateWaitScore(600_000)).toBe(600);
  });

  it("does not count future arrival timestamps as negative wait", () => {
    const result = calculateDirectionScore(
      demand(
        Direction.NORTH,
        1,
        { oldestArrival: NOW + 10_000 },
      ),
      NOW,
    );

    expect(result.waitMs).toBe(0);
    expect(result.waitScore).toBe(0);
  });
});

describe("Starvation protection", () => {
  it("does not add a bonus before the threshold", () => {
    expect(
      calculateStarvationBonus(
        STARVATION_THRESHOLD_MS - 1,
      ),
    ).toBe(0);
  });

  it("adds a starvation bonus at the threshold", () => {
    expect(
      calculateStarvationBonus(
        STARVATION_THRESHOLD_MS,
      ),
    ).toBe(500);
  });

  it("selects a starved direction even when the other axis has a higher score", () => {
    const decision = selectTrafficPhase({
      nowMs: NOW,
      demands: [
        demand(
          Direction.NORTH,
          1,
          {
            priority: VehicleType.EMPLOYEE_VEHICLE,
            oldestArrival:
              NOW - STARVATION_THRESHOLD_MS,
          },
        ),
        demand(
          Direction.EAST,
          100,
          {
            priority: VehicleType.EMERGENCY,
            oldestArrival: NOW - 5_000,
          },
        ),
      ],
    });

    expect(decision.selectedAxis).toBe(
      "NORTH_SOUTH",
    );

    expect(decision.reason).toBe(
      "STARVATION_PROTECTION",
    );
  });

  it("selects the longest-waiting direction when both axes are starved", () => {
    const decision = selectTrafficPhase({
      nowMs: NOW,
      demands: [
        demand(
          Direction.NORTH,
          1,
          {
            oldestArrival:
              NOW - 150_000,
          },
        ),
        demand(
          Direction.EAST,
          1,
          {
            oldestArrival:
              NOW - 200_000,
          },
        ),
      ],
    });

    expect(decision.selectedAxis).toBe(
      "EAST_WEST",
    );

    expect(decision.reason).toBe(
      "STARVATION_PROTECTION",
    );
  });
});

describe("Deterministic phase selection", () => {
  it("returns no phase when all queues are empty", () => {
    const decision = selectTrafficPhase({
      nowMs: NOW,
      demands: [
        demand(Direction.NORTH, 0),
        demand(Direction.SOUTH, 0),
        demand(Direction.EAST, 0),
        demand(Direction.WEST, 0),
      ],
    });

    expect(decision.selectedAxis).toBeNull();
    expect(decision.selectedDirections).toEqual([]);
    expect(decision.reason).toBe("NO_DEMAND");
  });

  it("selects the axis with the higher aggregate score", () => {
    const decision = selectTrafficPhase({
      nowMs: NOW,
      demands: [
        demand(
          Direction.NORTH,
          5,
          { priority: VehicleType.TRUCK },
        ),
        demand(
          Direction.EAST,
          1,
          { priority: VehicleType.EMPLOYEE_VEHICLE },
        ),
      ],
    });

    expect(decision.selectedAxis).toBe(
      "NORTH_SOUTH",
    );

    expect(decision.selectedDirections).toEqual([
      Direction.NORTH,
    ]);

    expect(decision.reason).toBe("HIGHEST_SCORE");
  });

  it("includes both active directions on the selected axis", () => {
    const decision = selectTrafficPhase({
      nowMs: NOW,
      demands: [
        demand(Direction.NORTH, 2),
        demand(Direction.SOUTH, 3),
        demand(Direction.EAST, 1),
      ],
    });

    expect(decision.selectedAxis).toBe(
      "NORTH_SOUTH",
    );

    expect(decision.selectedDirections).toEqual([
      Direction.NORTH,
      Direction.SOUTH,
    ]);
  });

  it("uses NORTH/SOUTH as the stable tie-break", () => {
    const decision = selectTrafficPhase({
      nowMs: NOW,
      demands: [
        demand(Direction.NORTH, 1),
        demand(Direction.EAST, 1),
      ],
    });

    expect(decision.selectedAxis).toBe(
      "NORTH_SOUTH",
    );
  });

  it("returns the same decision for identical inputs", () => {
    const input = {
      nowMs: NOW,
      demands: [
        demand(
          Direction.NORTH,
          3,
          { priority: VehicleType.TRUCK },
        ),
        demand(
          Direction.WEST,
          2,
          { priority: VehicleType.FORKLIFT },
        ),
      ],
    };

    expect(selectTrafficPhase(input)).toEqual(
      selectTrafficPhase(input),
    );
  });

  it("rejects duplicate directions", () => {
    expect(() =>
      selectTrafficPhase({
        nowMs: NOW,
        demands: [
          demand(Direction.NORTH, 1),
          demand(Direction.NORTH, 2),
        ],
      }),
    ).toThrow("Duplicate demand");
  });

  it("rejects an invalid current timestamp", () => {
    expect(() =>
      selectTrafficPhase({
        nowMs: Number.NaN,
        demands: [],
      }),
    ).toThrow("nowMs must be");
  });
});
