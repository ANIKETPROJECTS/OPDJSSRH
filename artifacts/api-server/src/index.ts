import app from "./app";
import { logger } from "./lib/logger";
import { connectDatabase, initializeAdmin } from "./lib/database";
import { getJwtSecret } from "./lib/auth";
import { backfillPrescriptionNumbers, migratePrescriptionNumbers } from "./lib/prescription-numbering";
import { migratePicturedInvoiceForDevelopment } from "./lib/split-bill";
import { migrateExistingInvoiceNumbers } from "./lib/invoice-numbering";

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
  startupStep = "assigning readable prescription numbers";
  const numberedPrescriptions = await backfillPrescriptionNumbers();
  if (numberedPrescriptions > 0) {
    logger.info({ count: numberedPrescriptions }, "Assigned readable IDs to existing prescriptions");
  }
  startupStep = "updating prescription numbers to date-time format";
  const renumberedPrescriptions = await migratePrescriptionNumbers();
  if (renumberedPrescriptions > 0) {
    logger.info({ count: renumberedPrescriptions }, "Updated existing prescriptions to date-time IDs");
  }
  try {
    const migration = await migratePicturedInvoiceForDevelopment();
    if (migration.status === "split" || migration.status === "already-split") {
      logger.info({ invoiceNos: migration.invoiceNos, totalPaise: migration.totalPaise }, "Checked the approved development invoice split");
    } else if (migration.status === "total-mismatch") {
      logger.warn("The pictured invoice total did not match; it was left unchanged");
    }
  } catch (error) {
    logger.warn({ errorName: error instanceof Error ? error.name : "UnknownError" }, "The pictured invoice could not be split; it was left unchanged");
  }
  startupStep = "numbering existing invoices by category";
  const invoiceNumberMigration = await migrateExistingInvoiceNumbers();
  if (invoiceNumberMigration.status === "applied") {
    logger.info({ count: invoiceNumberMigration.count }, "Applied category-specific invoice numbers to existing bills");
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
  const safeFailureReasons = new Set([
    "ADMIN_EMAIL and ADMIN_PASSWORD must be configured in Replit Secrets for first startup.",
    "RECEPTIONIST_USERNAME and RECEPTIONIST_PASSWORD must both be configured.",
    "RECEPTIONIST_USERNAME must be 3–40 characters using letters, numbers, dots, underscores, or hyphens.",
    "RECEPTIONIST_PASSWORD must contain at least 12 characters.",
  ]);
  const safeFailureReason =
    err instanceof Error && safeFailureReasons.has(err.message) ? err.message : undefined;
  logger.error(
    {
      startupStep,
      errorName: err instanceof Error ? err.name : "UnknownError",
      ...(code === undefined ? {} : { errorCode: code }),
      ...(safeFailureReason ? { failureReason: safeFailureReason } : {}),
    },
    "Server startup failed. Check secret configuration and Atlas connectivity.",
  );
  process.exit(1);
});
