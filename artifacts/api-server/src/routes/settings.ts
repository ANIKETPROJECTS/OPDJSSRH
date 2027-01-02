import { Router, type IRouter, type Request } from "express";
import mongoose from "mongoose";
import multer from "multer";
import {
  GetClinicSettingsResponse,
  UpdateClinicServiceCatalogBody,
  UpdateClinicServiceCatalogResponse,
  UpdateClinicSettingsBody,
  UpdateClinicSettingsResponse,
} from "@workspace/api-zod";
import { ClinicSettingsModel } from "../modules/settings/models";
import { requireAdmin, requireAdminOrReceptionist, requireModuleAccess } from "../lib/auth";

const router: IRouter = Router();
const MAX_PRINT_ASSET_BYTES = 250 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_PRINT_ASSET_BYTES, files: 1 } });
type PrintAssetKind = "signature" | "stamp";
const ASSET_FIELDS: Record<PrintAssetKind, { fileId: string; mimeType: string }> = {
  signature: { fileId: "doctorSignatureFileId", mimeType: "doctorSignatureMimeType" },
  stamp: { fileId: "clinicStampFileId", mimeType: "clinicStampMimeType" },
};
const bad = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });

function assetKind(value: string | string[] | undefined): PrintAssetKind {
  const kind = Array.isArray(value) ? value[0] : value;
  if (kind === "signature" || kind === "stamp") return kind;
  throw bad("Choose a signature or stamp image.");
}

function imageMimeType(buffer: Buffer): "image/png" | "image/jpeg" | null {
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  return null;
}

function printAssetBucket(): mongoose.mongo.GridFSBucket {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Database unavailable");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: "clinicPrintAssets" });
}

async function readPrintAsset(fileId: mongoose.Types.ObjectId): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of printAssetBucket().openDownloadStream(fileId)) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

function objectIdOrNull(value: unknown): mongoose.Types.ObjectId | null {
  if (value instanceof mongoose.Types.ObjectId) return value;
  if (typeof value === "string" && mongoose.isValidObjectId(value)) return new mongoose.Types.ObjectId(value);
  return null;
}

async function settingsResponseData(settings: Record<string, unknown>, req: Request): Promise<Record<string, unknown>> {
  const {
    _id: _ignoredId,
    key: _ignoredKey,
    createdAt: _createdAt,
    updatedAt: _updatedAt,
    __v: _version,
    letterheadAssets,
    ...response
  } = settings;
  const assets = letterheadAssets as Record<string, unknown> | undefined;
  const loadDataUrl = async (kind: PrintAssetKind): Promise<string> => {
    const fields = ASSET_FIELDS[kind];
    const fileId = objectIdOrNull(assets?.[fields.fileId]);
    const mimeType = assets?.[fields.mimeType];
    if (!fileId || (mimeType !== "image/png" && mimeType !== "image/jpeg")) return "";
    try {
      return `data:${mimeType};base64,${(await readPrintAsset(fileId)).toString("base64")}`;
    } catch (error) {
      req.log.warn({ assetKind: kind, errorName: error instanceof Error ? error.name : "UnknownError" }, "Clinic print asset could not be loaded");
      return "";
    }
  };
  const [signatureImageDataUrl, stampImageDataUrl] = await Promise.all([
    loadDataUrl("signature"),
    loadDataUrl("stamp"),
  ]);
  return {
    ...response,
    printPreferences: {
      ...(response.printPreferences as Record<string, unknown>),
      prescriptionPaper: "A4",
      signatureImageDataUrl,
      stampImageDataUrl,
    },
  };
}

router.get("/settings", async (req, res): Promise<void> => {
  const settings = await ClinicSettingsModel.findOne({ key: "primary" }).lean();
  if (!settings) {
    res.status(503).json({ error: "Clinic settings are not available." });
    return;
  }

  res.json(GetClinicSettingsResponse.parse(await settingsResponseData(settings as unknown as Record<string, unknown>, req)));
});

router.put("/settings", requireAdmin, async (req, res): Promise<void> => {
  const parsed = UpdateClinicSettingsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Review the clinic settings and try again." });
    return;
  }

  const {
    signatureImageDataUrl: _signatureImageDataUrl,
    stampImageDataUrl: _stampImageDataUrl,
    ...persistedPrintPreferences
  } = parsed.data.printPreferences;
  const updateData = { ...parsed.data, printPreferences: persistedPrintPreferences };
  const settings = await ClinicSettingsModel.findOneAndUpdate(
    { key: "primary" },
    { $set: updateData },
    { returnDocument: "after", runValidators: true, upsert: true },
  ).lean();
  if (!settings) {
    res.status(503).json({ error: "Clinic settings could not be saved." });
    return;
  }

  res.json(UpdateClinicSettingsResponse.parse(await settingsResponseData(settings as unknown as Record<string, unknown>, req)));
});

router.put("/settings/services", requireAdminOrReceptionist, requireModuleAccess("settings"), async (req, res): Promise<void> => {
  const parsed = UpdateClinicServiceCatalogBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Review the consultation and procedure services and try again." });
    return;
  }

  const settings = await ClinicSettingsModel.findOneAndUpdate(
    { key: "primary" },
    { $set: { services: parsed.data.services } },
    { returnDocument: "after", runValidators: true },
  ).select("services").lean();
  if (!settings) {
    res.status(503).json({ error: "Clinic services could not be saved." });
    return;
  }

  res.json(UpdateClinicServiceCatalogResponse.parse({ services: settings.services }));
});

router.post("/settings/assets/:kind", requireAdmin, (req, res, next) => {
  upload.single("file")(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      return next(bad(error.code === "LIMIT_FILE_SIZE" ? "Signature and stamp images must be 250 KB or smaller." : "Invalid image upload."));
    }
    next(error);
  });
}, async (req, res): Promise<void> => {
  const kind = assetKind(req.params.kind);
  const file = req.file;
  if (!file) throw bad("Choose a PNG or JPEG image.");
  const mimeType = imageMimeType(file.buffer);
  if (!mimeType) throw bad("Only PNG and JPEG images are supported.");

  const current = await ClinicSettingsModel.findOne({ key: "primary" }).select("letterheadAssets").lean();
  if (!current) throw bad("Clinic settings are not available.", 503);

  const fields = ASSET_FIELDS[kind];
  const currentAssets = current.letterheadAssets as Record<string, unknown> | undefined;
  const previousFileId = objectIdOrNull(currentAssets?.[fields.fileId]);
  const stream = printAssetBucket().openUploadStream(`clinic-${kind}`, { metadata: { assetKind: kind, mimeType } });
  await new Promise<void>((resolve, reject) => {
    stream.once("finish", resolve);
    stream.once("error", reject);
    stream.end(file.buffer);
  });

  let matchedCount: number;
  try {
    const updated = await ClinicSettingsModel.updateOne(
      { key: "primary" },
      { $set: {
        [`letterheadAssets.${fields.fileId}`]: stream.id,
        [`letterheadAssets.${fields.mimeType}`]: mimeType,
      } },
    );
    matchedCount = updated.matchedCount;
  } catch (error) {
    await printAssetBucket().delete(stream.id).catch(() => undefined);
    throw error;
  }
  if (!matchedCount) {
    await printAssetBucket().delete(stream.id).catch(() => undefined);
    throw bad("Clinic settings are not available.", 503);
  }
  if (previousFileId) {
    await printAssetBucket().delete(previousFileId).catch((error: unknown) => {
      req.log.warn({ assetKind: kind, errorName: error instanceof Error ? error.name : "UnknownError" }, "Previous clinic print asset could not be removed");
    });
  }

  res.json({ dataUrl: `data:${mimeType};base64,${file.buffer.toString("base64")}` });
});

router.delete("/settings/assets/:kind", requireAdmin, async (req, res): Promise<void> => {
  const kind = assetKind(req.params.kind);
  const fields = ASSET_FIELDS[kind];
  const current = await ClinicSettingsModel.findOne({ key: "primary" }).select("letterheadAssets").lean();
  if (!current) throw bad("Clinic settings are not available.", 503);
  const assets = current.letterheadAssets as Record<string, unknown> | undefined;
  const fileId = objectIdOrNull(assets?.[fields.fileId]);
  await ClinicSettingsModel.updateOne(
    { key: "primary" },
    { $unset: {
      [`letterheadAssets.${fields.fileId}`]: "",
      [`letterheadAssets.${fields.mimeType}`]: "",
    } },
  );
  if (fileId) {
    await printAssetBucket().delete(fileId).catch((error: unknown) => {
      req.log.warn({ assetKind: kind, errorName: error instanceof Error ? error.name : "UnknownError" }, "Clinic print asset could not be removed");
    });
  }
  res.status(204).end();
});

export default router;
