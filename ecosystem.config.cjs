const path = require("node:path");
const { existsSync } = require("node:fs");

const projectRoot = __dirname;
const envFile = path.join(projectRoot, ".env");

if (!existsSync(envFile)) {
  throw new Error(
    "Missing root .env file. Copy .env.example to .env and set the clinic credentials before starting PM2.",
  );
}

if (typeof process.loadEnvFile !== "function") {
  throw new Error(
    "Node.js 20.12 or newer is required to load the root .env file. Use Node.js 22 LTS on the VPS.",
  );
}

process.loadEnvFile(envFile);

const required = ["MONGODB_URI", "JWT_SECRET"];
const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  throw new Error(`Missing required .env values: ${missing.join(", ")}`);
}

for (const [usernameKey, passwordKey] of [
  ["ADMIN_EMAIL", "ADMIN_PASSWORD"],
  ["RECEPTIONIST_USERNAME", "RECEPTIONIST_PASSWORD"],
]) {
  if (Boolean(process.env[usernameKey]) !== Boolean(process.env[passwordKey])) {
    throw new Error(
      `${usernameKey} and ${passwordKey} must either both be set or both be blank in .env.`,
    );
  }
}

const forwardedCredentials = [
  "MONGODB_URI",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD",
  "JWT_SECRET",
  "RECEPTIONIST_USERNAME",
  "RECEPTIONIST_PASSWORD",
  "GOOGLE_CLOUD_VISION_API_KEY",
  "LOG_LEVEL",
].reduce((variables, key) => {
  if (process.env[key] !== undefined) variables[key] = process.env[key];
  return variables;
}, {});

module.exports = {
  apps: [
    {
      name: "skinveda-clinic",
      cwd: projectRoot,
      script: "artifacts/api-server/dist/index.mjs",
      node_args: "--enable-source-maps",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        ...forwardedCredentials,
        NODE_ENV: "production",
        PORT: "3026",
        SERVE_WEB: "true",
      },
    },
  ],
};
