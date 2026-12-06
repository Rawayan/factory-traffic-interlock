
import "dotenv/config";

import app from "./app.js";
import { recoverAfterRestart } from "./recovery/recovery.service.js";

const PORT = Number(process.env.PORT) || 5000;

async function start(): Promise<void> {
  try {
    const summary = await recoverAfterRestart();

    console.log(
      `Crash recovery: scanned ${summary.junctionsScanned} junction(s), ` +
        `interrupted ${summary.interruptedTransitions} transition(s), ` +
        `timed out ${summary.timedOutCommands} command(s), ` +
        `expired ${summary.expiredOverrides} override(s).`,
    );

    if (summary.failSafeJunctions.length > 0) {
      console.warn(
        `Junctions moved to FAIL_SAFE after recovery: ${summary.failSafeJunctions.join(", ")}`,
      );
    }
  } catch (error) {
    console.error("Crash recovery failed; starting in degraded state:", error);
  }

  app.listen(PORT, () => {
    console.log(
      `Factory Traffic API running at http://localhost:${PORT}`,
    );
  });
}

void start();
