import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import settingsRouter from "./settings";
import { requireSession } from "../lib/auth";

const router: IRouter = Router();

router.use("/auth", authRouter);
router.use(requireSession);
router.use(healthRouter);
router.use(settingsRouter);

export default router;
