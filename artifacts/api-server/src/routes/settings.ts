import { Router, type IRouter } from "express";
import {
  GetClinicSettingsResponse,
  UpdateClinicSettingsBody,
  UpdateClinicSettingsResponse,
} from "@workspace/api-zod";
import { ClinicSettingsModel } from "../modules/settings/models";
import { requireAdmin } from "../lib/auth";

const router: IRouter = Router();

router.get("/settings", async (_req, res): Promise<void> => {
  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).lean();
  if (!settings) {
    res.status(503).json({ error: "Clinic settings are not available." });
    return;
  }

  const { _id: _ignoredId, key: _ignoredKey, createdAt: _createdAt, updatedAt: _updatedAt, __v: _version, ...response } = settings;
  res.json(GetClinicSettingsResponse.parse(response));
});

router.put("/settings", requireAdmin, async (req, res): Promise<void> => {
  const parsed = UpdateClinicSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Review the clinic settings and try again." });
    return;
  }

  const settings = await ClinicSettingsModel.findOneAndUpdate(
    { key: "primary" },
    { $set: parsed.data },
    { returnDocument: "after", runValidators: true, upsert: true },
  ).lean();
  if (!settings) {
    res.status(503).json({ error: "Clinic settings could not be saved." });
    return;
  }

  const { _id: _ignoredId, key: _ignoredKey, createdAt: _createdAt, updatedAt: _updatedAt, __v: _version, ...response } = settings;
  res.json(UpdateClinicSettingsResponse.parse(response));
});

export default router;
