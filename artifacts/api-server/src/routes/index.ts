import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import settingsRouter from "./settings";
import clinicalRouter from "./clinical";
import pharmacyRouter from "./pharmacy";
import invoiceExtractionRouter, {
  phoneInvoiceUploadPublicRouter,
  phoneInvoiceUploadSessionRouter,
} from "./invoice-extraction";
import reportsRouter from "./reports";
import { requireAnyModuleAccess, requireModuleAccess, requireSession } from "../lib/auth";
import {
  isPrescriptionMedicineLookup,
  isPrescriptionPatientListRequest,
  isSharedSettingsRead,
  moduleForApiRequest,
} from "../lib/module-access.mjs";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use(phoneInvoiceUploadPublicRouter);
router.use(requireSession);
router.use((req, res, next) => {
  const path = req.path;
  const module = moduleForApiRequest(req.method, path, req.admin?.profile);
  if (module) {
    if (isSharedSettingsRead(req.method, path)) {
      requireAnyModuleAccess("settings", "prescriptions", "prescriptionReview", "billing", "appointments")(req, res, next);
      return;
    }
    if (isPrescriptionPatientListRequest(req.method, path)) {
      requireAnyModuleAccess("patients", "prescriptions", "prescriptionReview")(req, res, next);
      return;
    }
    if (req.admin?.profile === "receptionist" && module === "prescriptionReview") {
      requireAnyModuleAccess("prescriptions", "prescriptionReview")(req, res, next);
      return;
    }
    if (isPrescriptionMedicineLookup(req.method, path)) {
      requireAnyModuleAccess("pharmacy", "prescriptions", "prescriptionReview")(req, res, next);
    } else {
      requireModuleAccess(module)(req, res, next);
    }
    return;
  }
  next();
});
router.use(settingsRouter);
router.use(clinicalRouter);
router.use(pharmacyRouter);
router.use(phoneInvoiceUploadSessionRouter);
router.use(invoiceExtractionRouter);
router.use(reportsRouter);

export default router;
