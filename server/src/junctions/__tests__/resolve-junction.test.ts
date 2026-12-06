import { beforeEach, describe, expect, it, vi } from "vitest";

const { findFirst } = vi.hoisted(() => ({
  findFirst: vi.fn(),
}));

vi.mock("../../config/prisma.js", () => ({
  default: {
    junction: { findFirst },
  },
}));

import { resolveJunction } from "../resolve-junction.js";

const junction = {
  id: "cmxcd8vlc0000vb14gyo55g6k",
  code: "JUNCTION_A",
  name: "Junction A",
};

describe("resolveJunction", () => {
  beforeEach(() => {
    findFirst.mockReset();
  });

  it("resolves by database id", async () => {
    findFirst.mockResolvedValue(junction);

    const result = await resolveJunction(junction.id);

    expect(result).toEqual(junction);
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          { id: junction.id },
          { code: junction.id.toUpperCase() },
        ],
      },
      select: { id: true, code: true, name: true },
    });
  });

  it("resolves by code case-insensitively", async () => {
    findFirst.mockResolvedValue(junction);

    const result = await resolveJunction("junction_a");

    expect(result).toEqual(junction);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            { id: "junction_a" },
            { code: "JUNCTION_A" },
          ],
        },
      }),
    );
  });

  it("returns null for blank input without querying", async () => {
    const result = await resolveJunction("   ");

    expect(result).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });
});
