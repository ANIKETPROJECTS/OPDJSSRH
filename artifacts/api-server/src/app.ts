import express, { type ErrorRequestHandler, type Express } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { existsSync } from "node:fs";
import path from "node:path";
import router from "./routes";
import { requireSameOriginMutation } from "./lib/auth";
import { logger } from "./lib/logger";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
if (process.env.SERVE_WEB === "true") {
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "style-src": [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
          ],
          "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
        },
      },
    }),
  );
} else {
  app.use(helmet());
}
app.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/api", requireSameOriginMutation, router);

const apiErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const statusCode =
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 500
      ? error.statusCode
      : typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === 11000
        ? 409
        : 500;
  if (statusCode < 500) {
    req.log.warn({ statusCode }, "API request rejected");
    const message =
      statusCode === 409
        ? "A conflicting record already exists or the data changed. Refresh and retry."
        : error instanceof Error
          ? error.message
          : "The request could not be completed.";
    res.status(statusCode).json({ error: message });
    return;
  }
  req.log.error(
    { errorName: error instanceof Error ? error.name : "UnknownError" },
    "API request failed",
  );
  res.status(500).json({ error: "A server error occurred. Please try again." });
};

app.use(apiErrorHandler);

if (process.env.SERVE_WEB === "true") {
  const webRoot = path.resolve(
    process.cwd(),
    "artifacts/skinveda-clinic/dist/public",
  );
  const indexFile = path.join(webRoot, "index.html");
  if (!existsSync(indexFile)) {
    throw new Error(
      `Built web app was not found at ${indexFile}. Run "npm run build" before starting the VPS service.`,
    );
  }

  app.use(express.static(webRoot));
  app.use((req, res, next) => {
    const isApiPath = req.path === "/api" || req.path.startsWith("/api/");
    if (
      req.method !== "GET" ||
      isApiPath ||
      !req.accepts("html") ||
      path.extname(req.path)
    ) {
      next();
      return;
    }

    res.sendFile(indexFile);
  });
}

export default app;
