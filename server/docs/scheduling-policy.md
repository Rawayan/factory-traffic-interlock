
# Deterministic Scheduling Policy

## Purpose

The scheduling engine selects a traffic axis based on:

1. Queue Size
2. Vehicle Priority
3. Waiting Time
4. Starvation Protection

The engine is framework-independent and does not access the
database, HTTP request objects, or physical traffic controller.

## Vehicle Priority

| Vehicle Type | Priority Score |
|---|---:|
| EMERGENCY | 100 |
| TRUCK | 60 |
| FORKLIFT | 30 |
| EMPLOYEE_VEHICLE | 10 |

The highest-priority vehicle in a direction represents that
direction's vehicle-priority score.

If vehicle priority metadata is unavailable for a non-empty
queue, the lowest priority is used.

## Queue Size

Queue Score = Queue Count × 10

An empty queue receives zero queue and priority score.

## Waiting Time

Wait Time is calculated from the oldest vehicle's arrival
timestamp and the supplied scheduling timestamp.

Wait Score = min(floor(Wait Seconds), 300) × 2

Negative waiting time is treated as zero.

## Starvation Protection

Starvation threshold = 120 seconds.

When a direction reaches the threshold:

Starvation Bonus =
500 + (min(extra waiting seconds, 300) × 5)

A starved direction also activates the starvation-selection
override. The direction with the longest wait is selected.
If waiting times are equal, total score and fixed direction
order are used as tie-breakers.

## Complete Formula

Total Score =
Queue Score +
Priority Score +
Wait Score +
Starvation Bonus

## Phase Selection

NORTH and SOUTH belong to the NORTH_SOUTH axis.

EAST and WEST belong to the EAST_WEST axis.

The scheduler aggregates the direction scores within each
axis and selects the axis with the highest score.

When an axis is selected, only directions with a non-empty
queue are returned.

If starvation protection applies, its selected direction's
axis takes precedence over normal aggregate scoring.

When aggregate scores are equal, NORTH_SOUTH wins the tie.

## Determinism

The caller supplies nowMs. The scheduler does not read the
system clock internally.

The same input produces the same output.

## Safety Boundary

The scheduler only returns a scheduling decision.

It does not directly change signal states or issue controller
commands. Existing domain safety invariants and controller
acknowledgement handling remain responsible for safe execution.

## Non-blocking Behavior

The scheduling calculation is synchronous and does not use
blocking sleep operations.

Timer-based phase execution and orchestration belong to the
subsequent scheduling/timer implementation step.
