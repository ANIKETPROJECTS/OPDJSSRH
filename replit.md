# SkinVeda Clinic Management

A single-admin workspace for SkinVeda Skin, Hair and Laser Clinic, built in phases with React, Express, and MongoDB Atlas.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (MongoDB Atlas required)
- `pnpm --filter @workspace/skinveda-clinic run dev` — run the clinic web app
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Required Replit Secrets: `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`; invoice extraction also needs `OPENAI_API_KEY`. Madhuri Receptionist’s account is bootstrapped once when both `RECEPTIONIST_USERNAME` and `RECEPTIONIST_PASSWORD` are set.
- Product data is stored in MongoDB Atlas through Mongoose. The template's PostgreSQL library is not used by this app.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Web app: React, Vite, Tailwind CSS, Wouter, TanStack Query, React Hook Form
- API: Express 5, REST routes, Helmet, cookie sessions
- Database: MongoDB Atlas with Mongoose
- Authentication: a master administrator, the legacy receptionist login, and administrator-managed Reception/Doctor accounts; bcrypt password hashes, 12-hour httpOnly JWT cookies, and server-enforced module grants
- Validation and API codegen: Zod schemas and Orval from `lib/api-spec/openapi.yaml`
- Build: Vite frontend and esbuild API bundle

## Where things live

- `artifacts/skinveda-clinic/` — clinic workspace and settings UI
- `artifacts/api-server/src/modules/` — Mongoose models grouped by account, settings, clinical, pharmacy, billing, and system domains
- `artifacts/api-server/src/lib/models.ts` — compatibility barrel for existing model imports
- `artifacts/api-server/src/routes/` — protected authentication, settings, clinical, pharmacy, and reporting APIs
- `artifacts/api-server/src/lib/demo-seed.ts` — empty-workspace-only synthetic starter records
- `lib/api-spec/openapi.yaml` — API source of truth; run codegen after edits

## Architecture decisions

- Only the first admin record is initialized from Secrets; later restarts do not reset its password.
- Madhuri Receptionist’s account is initialized once from its Secrets; later username/password changes are stored as a password hash in Atlas and are not reset on restart.
- Administrator, legacy receptionist, and managed staff sessions use separate cookies and a per-tab active role, so signing into or out of one account type does not replace another role's session.
- The administrator can change the display name and login username in Settings after confirming the current password; the original `ADMIN_EMAIL` remains a valid sign-in identifier and bootstrap does not overwrite saved profile edits.
- Staff module grants and account status are loaded from MongoDB on every request; editing access, resetting a password, or disabling an account revokes existing sessions. The administrator remains the master account and cannot be restricted by module grants.
- Reception's Prescription review permission is separate from the Doctor's prescription-authoring permission; retain equivalent existing Reception access during the one-time module migration.
- Keep protected session checks role-specific and compare each token's session version with its account record; do not cache this check in a way that delays logout or password-change revocation.
- State-changing `/api` requests must have an Origin matching the request host. Keep the web app and API same-origin unless an equivalent CSRF defense is added.
- Product persistence uses the user-required MongoDB Atlas connection; the generated PostgreSQL template library is unused.
- MongoDB uses collections rather than filesystem subfolders. Keep the existing collection names while organizing model code by domain, and configure different `MONGODB_URI` secret values for development and production. Production VPS startup requires `PLOTCRM` on replica set `rs0`; Replit development validates that its configured database is a writable replica-set primary without requiring the production database or replica-set name.
- Synthetic sample records are not automatically inserted at startup.
- Inventory, purchase, bill, return, and cancellation stock updates use MongoDB transactions and never create negative stock.
- Supplier invoice originals are currently held privately in MongoDB GridFS; extraction uses OpenAI and requires user review before stock changes.

## Product

The product implements the six phases in the attached build specification: secure admin access and clinic settings; patient records and appointment scheduling; prescriptions and templates; pharmacy inventory, suppliers, purchases, and stock tracking; billing and returns; and dashboard, reports, and export.

## User preferences

- Complete all phases in the attached SkinVeda build specification when requested. Do not automatically add sample records.
- Keep the UI and navigation consistent for modules shared by the Administrator and Receptionist; vary access only where role permissions require it.

## Gotchas

- Keep all connection credentials in Replit Secrets; do not log credentials or patient data.
- API startup requires MongoDB Atlas connectivity and the configured session-signing secret.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
