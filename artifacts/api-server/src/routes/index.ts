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
  isDoctorRestrictedAppointmentMutation,
  isDoctorPatientRecordRead,
  isDoctorRestrictedPatientMutation,
  moduleForApiRequest,
} from "../lib/module-access.mjs";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use(phoneInvoiceUploadPublicRouter);
router.use(requireSession);
router.use((req, res, next) => {
  const path = req.path;
  if (isDoctorRestrictedAppointmentMutation(req.method, path, req.admin?.profile)) {
    res.status(403).json({ error: "Doctor accounts cannot reschedule, delete, or change appointment status." });
    return;
  }
  if (isDoctorRestrictedPatientMutation(req.method, path, req.admin?.profile)) {
    res.status(403).json({ error: "Doctor accounts can view patient records but cannot edit them." });
    return;
  }
  if (isDoctorPatientRecordRead(req.method, path, req.admin?.profile)) {
    requireAnyModuleAccess("appointments")(req, res, next);
    return;
  }
  const module = moduleForApiRequest(req.method, path, req.admin?.profile);
  if (module) {
    if (isSharedSettingsRead(req.method, path)) {
      requireAnyModuleAccess("settings", "prescriptions", "prescriptionReview", "pharmacyResale", "billing", "appointments")(req, res, next);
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
      requireAnyModuleAccess("pharmacy", "pharmacyResale", "prescriptions", "prescriptionReview")(req, res, next);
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
