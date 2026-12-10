# SkinVeda Clinic Management

A single-admin workspace for SkinVeda Skin, Hair and Laser Clinic, built in phases with React, Express, and MongoDB Atlas.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (MongoDB Atlas required)
- `pnpm --filter @workspace/skinveda-clinic run dev` — run the clinic web app
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Required Replit Secrets: `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`
- Product data is stored in MongoDB Atlas through Mongoose. The template's PostgreSQL library is not used by this app.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Web app: React, Vite, Tailwind CSS, Wouter, TanStack Query, React Hook Form
- API: Express 5, REST routes, Helmet, cookie sessions
- Database: MongoDB Atlas with Mongoose
- Authentication: single admin, bcrypt password hash, 12-hour JWT in an httpOnly cookie
- Validation and API codegen: Zod schemas and Orval from `lib/api-spec/openapi.yaml`
- Build: Vite frontend and esbuild API bundle

## Where things live

- `artifacts/skinveda-clinic/` — clinic workspace and settings UI
- `artifacts/api-server/src/lib/models.ts` — Mongoose admin and clinic-settings models
- `artifacts/api-server/src/routes/` — authentication and settings API
- `lib/api-spec/openapi.yaml` — API source of truth; run codegen after edits

## Architecture decisions

- Only the first admin record is initialized from Secrets; later restarts do not reset its password.
- Product persistence uses the user-required MongoDB Atlas connection; the generated PostgreSQL template library is unused.
- Phase 1 includes authentication, clinic settings, and the workspace shell only.

## Product

Phase 1 provides a protected admin login, the clinic workspace shell, and persistent clinic, doctor, hours, services, and print-preference settings. Later modules are not included yet.

## User preferences

- Follow the attached SkinVeda build specification one phase at a time; complete Phase 1 and stop for admin verification before starting Phase 2.

## Gotchas

- Keep all connection credentials in Replit Secrets; do not log credentials or patient data.
- API startup requires MongoDB Atlas connectivity and the configured session-signing secret.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
