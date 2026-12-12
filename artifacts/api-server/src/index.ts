import app from "./app";
import { logger } from "./lib/logger";
import { connectDatabase, initializeAdmin } from "./lib/database";
import { getJwtSecret } from "./lib/auth";
import { seedDemoDataIfEmpty } from "./lib/demo-seed";
import { seedExpandedDemoDataIfMissing } from "./lib/expanded-demo-seed";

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
  startupStep = "checking session configuration";
  getJwtSecret();
  startupStep = "connecting to MongoDB Atlas";
  await connectDatabase();
  startupStep = "initializing the administrator and clinic settings";
  await initializeAdmin();
  startupStep = "loading synthetic sample records";
  await seedDemoDataIfEmpty();
  if (process.env.NODE_ENV === "development") {
    await seedExpandedDemoDataIfMissing();
  }

  startupStep = "starting the API listener";
  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening");
  });
}

let startupStep = "checking session configuration";
start().catch((err: unknown) => {
  const code =
    typeof err === "object" && err !== null && "code" in err && typeof err.code === "number"
      ? err.code
      : undefined;
  logger.error(
    { startupStep, errorName: err instanceof Error ? err.name : "UnknownError", ...(code === undefined ? {} : { errorCode: code }) },
    "Server startup failed. Check secret configuration and Atlas connectivity.",
  );
  process.exit(1);
});
