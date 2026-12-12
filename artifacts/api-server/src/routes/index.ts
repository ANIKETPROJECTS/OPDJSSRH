import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import settingsRouter from "./settings";
import clinicalRouter from "./clinical";
import pharmacyRouter from "./pharmacy";
import invoiceExtractionRouter from "./invoice-extraction";
import reportsRouter from "./reports";
import { requireSession } from "../lib/auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/auth", authRouter);
router.use(requireSession);
router.use(settingsRouter);
router.use(clinicalRouter);
router.use(pharmacyRouter);
router.use(invoiceExtractionRouter);
router.use(reportsRouter);

export default router;
