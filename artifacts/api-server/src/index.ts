import app from "./app";
import { logger } from "./lib/logger";
import {
  connectDatabase,
  initializeAdmin,
  migrateClinicLoginAllowlist,
  runDatabaseMaintenance,
} from "./lib/database";
import { getJwtSecret } from "./lib/auth";
import { backfillPrescriptionNumbers, migratePrescriptionNumbers } from "./lib/prescription-numbering";
import { migratePicturedInvoiceForDevelopment } from "./lib/split-bill";
import { migrateExistingInvoiceNumbers, verifyInvoiceNumberConsistency } from "./lib/invoice-numbering";
import { verifyMongoPreflight } from "./lib/mongo-preflight";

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
  startupStep = "connecting to MongoDB";
  await connectDatabase();
  startupStep = "verifying the MongoDB replica set and transaction support";
  const isDevelopment = process.env.NODE_ENV === "development";
  const preflight = await verifyMongoPreflight(
    isDevelopment ? null : "rs0",
    isDevelopment ? null : "PLOTCRM",
  );
  const hasExistingClinicRecords =
    preflight.administratorExists ||
    preflight.receptionistExists ||
    preflight.clinicSettingsExist;
  const hasAllExistingClinicRecords =
    preflight.administratorExists &&
    preflight.receptionistExists &&
    preflight.clinicSettingsExist;
  if (hasExistingClinicRecords && !hasAllExistingClinicRecords) {
    throw new Error(
      "Existing clinic account or settings records are incomplete; startup stopped without reinitializing them.",
    );
  }
  if (hasExistingClinicRecords && !preflight.transactionReadVerified) {
    throw new Error(
      "MongoDB transaction verification did not complete; startup stopped before changing clinic data.",
    );
  }
  logger.info(
    {
      databaseName: preflight.databaseName,
      replicaSetName: preflight.replicaSetName,
      isWritablePrimary: preflight.isWritablePrimary,
      transactionReadVerified: preflight.transactionReadVerified,
      administratorExists: preflight.administratorExists,
      receptionistExists: preflight.receptionistExists,
      clinicSettingsExist: preflight.clinicSettingsExist,
    },
    "Verified MongoDB replica set and existing clinic records",
  );
  startupStep = "applying safe database maintenance";
  await runDatabaseMaintenance();
  if (hasAllExistingClinicRecords) {
    logger.info("Preserved existing administrator and receptionist records");
  } else {
    startupStep = "initializing the administrator and clinic settings";
    await initializeAdmin();
  }
  startupStep = "applying the approved login consolidation";
  await migrateClinicLoginAllowlist();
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
  if (process.env.RUN_PICTURED_INVOICE_MIGRATION === "true") {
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
  }
  startupStep = "numbering existing invoices by category";
  const invoiceNumberMigration = await migrateExistingInvoiceNumbers();
  if (invoiceNumberMigration.status === "applied") {
    logger.info({ count: invoiceNumberMigration.count }, "Applied category-specific invoice numbers to existing bills");
  }
  startupStep = "verifying invoice number consistency";
  const invoiceCheck = await verifyInvoiceNumberConsistency();
  logger.info(invoiceCheck, "Verified invoice numbering and sequence counters");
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
    "MongoDB must be the writable PRIMARY of replica set rs0.",
    "MongoDB must be the writable PRIMARY of a replica set.",
    "MongoDB must connect to database PLOTCRM.",
    "Existing clinic account or settings records are incomplete; startup stopped without reinitializing them.",
    "MongoDB transaction verification did not complete; startup stopped before changing clinic data.",
    "Invoice numbers are missing or duplicated.",
    "An active invoice has an invalid issue date.",
    "An active invoice number does not match its date and category.",
    "An invoice sequence counter is behind its issued invoices.",
    "A cancelled invoice references a missing replacement invoice.",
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
