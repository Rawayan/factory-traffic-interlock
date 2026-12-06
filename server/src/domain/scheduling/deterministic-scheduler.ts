
import {
  Direction,
} from "../models.js";

import {
  ALL_DIRECTIONS,
  NORTH_SOUTH_GROUP,
  EAST_WEST_GROUP,
} from "../directions.js";

import {
  calculateDirectionScore,
  validateSchedulingInput,
} from "./scheduling.scoring.js";

import type {
  DirectionDemand,
  DirectionScoreBreakdown,
  ScheduleDecision,
  SchedulingInput,
  TrafficAxis,
} from "./scheduling.types.js";

interface AxisScore {
  axis: TrafficAxis;
  score: number;
  directions: Direction[];
}

function getAxisForDirection(
  direction: Direction,
): TrafficAxis {
  return (
    direction === Direction.NORTH ||
    direction === Direction.SOUTH
  )
    ? "NORTH_SOUTH"
    : "EAST_WEST";
}

function getAxisDirections(
  axis: TrafficAxis,
): Direction[] {
  return axis === "NORTH_SOUTH"
    ? NORTH_SOUTH_GROUP
    : EAST_WEST_GROUP;
}

function getDirectionOrder(
  direction: Direction,
): number {
  return ALL_DIRECTIONS.indexOf(direction);
}

function createAxisScores(
  scores: readonly DirectionScoreBreakdown[],
): AxisScore[] {
  const northSouthScore = scores
    .filter((score) =>
      NORTH_SOUTH_GROUP.includes(score.direction),
    )
    .reduce(
      (total, score) => total + score.totalScore,
      0,
    );

  const eastWestScore = scores
    .filter((score) =>
      EAST_WEST_GROUP.includes(score.direction),
    )
    .reduce(
      (total, score) => total + score.totalScore,
      0,
    );

  return [
    {
      axis: "NORTH_SOUTH",
      score: northSouthScore,
      directions: NORTH_SOUTH_GROUP,
    },
    {
      axis: "EAST_WEST",
      score: eastWestScore,
      directions: EAST_WEST_GROUP,
    },
  ];
}

function selectStarvationProtectedAxis(
  scores: readonly DirectionScoreBreakdown[],
): TrafficAxis {
  const starvedDirections = scores
    .filter((score) => score.isStarved)
    .sort((first, second) => {
      if (first.waitMs !== second.waitMs) {
        return second.waitMs - first.waitMs;
      }

      if (first.totalScore !== second.totalScore) {
        return second.totalScore - first.totalScore;
      }

      return (
        getDirectionOrder(first.direction) -
        getDirectionOrder(second.direction)
      );
    });

  const selected = starvedDirections[0];

  if (!selected) {
    throw new Error(
      "Starvation selection requires at least one starved direction.",
    );
  }

  return getAxisForDirection(selected.direction);
}

function selectHighestScoringAxis(
  axisScores: readonly AxisScore[],
): TrafficAxis {
  const sorted = [...axisScores].sort(
    (first, second) => {
      if (first.score !== second.score) {
        return second.score - first.score;
      }

      // Stable tie-break: NORTH/SOUTH wins equal scores.
      return first.axis === "NORTH_SOUTH" ? -1 : 1;
    },
  );

  return sorted[0]!.axis;
}

function createEmptyDemand(
  direction: Direction,
): DirectionDemand {
  return {
    direction,
    queueCount: 0,
  };
}

export function selectTrafficPhase(
  input: SchedulingInput,
): ScheduleDecision {
  const {
    demands,
    nowMs,
  } = input;

  validateSchedulingInput(demands, nowMs);

  const demandByDirection = new Map(
    demands.map((demand) => [
      demand.direction,
      demand,
    ]),
  );

  const completeDemands = ALL_DIRECTIONS.map(
    (direction) =>
      demandByDirection.get(direction) ??
      createEmptyDemand(direction),
  );

  const scores = completeDemands.map(
    (demand) =>
      calculateDirectionScore(demand, nowMs),
  );

  const activeScores = scores.filter(
    (score) => score.queueCount > 0,
  );

  if (activeScores.length === 0) {
    return {
      selectedAxis: null,
      selectedDirections: [],
      reason: "NO_DEMAND",
      scores,
      generatedAtMs: nowMs,
    };
  }

  const starvedScores = activeScores.filter(
    (score) => score.isStarved,
  );

  let selectedAxis: TrafficAxis;
  let reason: ScheduleDecision["reason"];

  if (starvedScores.length > 0) {
    selectedAxis =
      selectStarvationProtectedAxis(scores);

    reason = "STARVATION_PROTECTION";
  } else {
    const axisScores = createAxisScores(scores);

    selectedAxis =
      selectHighestScoringAxis(axisScores);

    reason = "HIGHEST_SCORE";
  }

  const selectedDirections =
    getAxisDirections(selectedAxis).filter(
      (direction) =>
        activeScores.some(
          (score) =>
            score.direction === direction,
        ),
    );

  return {
    selectedAxis,
    selectedDirections,
    reason,
    scores,
    generatedAtMs: nowMs,
  };
}
