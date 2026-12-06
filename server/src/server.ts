
import "dotenv/config";

import app from "./app.js";

const PORT = Number(process.env.PORT) || 5000;

app.listen(PORT, () => {
  console.log(
    `Factory Traffic API running at http://localhost:${PORT}`
  );
});
