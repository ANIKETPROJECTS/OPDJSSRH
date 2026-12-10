import app from "./app";
import { logger } from "./lib/logger";
import { connectDatabase, initializeAdmin } from "./lib/database";
import { getJwtSecret } from "./lib/auth";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function start(): Promise<void> {
  getJwtSecret();
  await connectDatabase();
  await initializeAdmin();

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening");
  });
}

start().catch((err: unknown) => {
  logger.error(
    { errorName: err instanceof Error ? err.name : "UnknownError" },
    "Server startup failed. Check secret configuration and Atlas connectivity.",
  );
  process.exit(1);
});
