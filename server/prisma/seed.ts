
import "dotenv/config";

import prisma from "../src/config/prisma.js";

async function main() {
  console.log("Starting database seeding...");

  // Create or reuse Junction A
  const junction = await prisma.junction.upsert({
    where: {
      code: "JUNCTION_A",
    },
    update: {},
    create: {
      name: "Junction A",
      code: "JUNCTION_A",
      location: "Factory Main Corridor",
      mode: "AUTOMATIC",
      controllerStatus: "ONLINE",
    },
  });

  const directions = [
    "NORTH",
    "SOUTH",
    "EAST",
    "WEST",
  ];

  for (const direction of directions) {
    await prisma.signalState.upsert({
      where: {
        junctionId_direction: {
          junctionId: junction.id,
          direction,
        },
      },
      update: {},
      create: {
        junctionId: junction.id,
        direction,
        desiredState: "ALL_RED",
        actualState: "ALL_RED",
      },
    });

    await prisma.vehicleQueue.upsert({
      where: {
        junctionId_direction: {
          junctionId: junction.id,
          direction,
        },
      },
      update: {},
      create: {
        junctionId: junction.id,
        direction,
        count: 0,
      },
    });
  }

  console.log("Database seeding completed!");
  console.log("Created/verified:", junction.name);
  console.log("Initialized directions:", directions.join(", "));
}

main()
  .catch((error) => {
    console.error("Database seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
