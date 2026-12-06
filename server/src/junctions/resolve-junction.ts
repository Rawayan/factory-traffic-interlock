import prisma from "../config/prisma.js";

export interface ResolvedJunction {
  id: string;
  code: string;
  name: string;
}

/**
 * Resolves a junction by database id or by its uppercase code.
 *
 * Kept free of service imports so it can be used by the transition,
 * arbitration, and controller layers without creating import cycles.
 */
export async function resolveJunction(
  idOrCode: string,
): Promise<ResolvedJunction | null> {
  const value = idOrCode.trim();

  if (!value) {
    return null;
  }

  return prisma.junction.findFirst({
    where: {
      OR: [
        { id: value },
        { code: value.toUpperCase() },
      ],
    },
    select: {
      id: true,
      code: true,
      name: true,
    },
  });
}
