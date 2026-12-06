
import { describe, expect, it } from "vitest";
import { JunctionActor } from "../junction-actor.js";

describe("JunctionActor", () => {
  it("runs operations for the same junction in order", async () => {
    const actor = new JunctionActor();
    const results: number[] = [];

    await Promise.all([
      actor.run("junction-a", async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        results.push(1);
      }),
      actor.run("junction-a", () => {
        results.push(2);
      }),
      actor.run("junction-a", () => {
        results.push(3);
      }),
    ]);

    expect(results).toEqual([1, 2, 3]);
  });

  it("allows different junctions to run independently", async () => {
    const actor = new JunctionActor();
    const results: string[] = [];

    await Promise.all([
      actor.run("junction-a", async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        results.push("A");
      }),
      actor.run("junction-b", () => {
        results.push("B");
      }),
    ]);

    expect(results).toContain("A");
    expect(results).toContain("B");
  });

  it("continues processing after a previous operation fails", async () => {
    const actor = new JunctionActor();

    await expect(
      actor.run("junction-a", () => {
        throw new Error("Test failure");
      }),
    ).rejects.toThrow("Test failure");

    const result = await actor.run("junction-a", () => "recovered");

    expect(result).toBe("recovered");
  });
});
