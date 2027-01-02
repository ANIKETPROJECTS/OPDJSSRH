# SkinVeda Clinic Management

A single-admin workspace for SkinVeda Skin, Hair and Laser Clinic, built in phases with React, Express, and MongoDB Atlas.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (MongoDB Atlas required)
- `pnpm --filter @workspace/skinveda-clinic run dev` — run the clinic web app
- In Replit, start `artifacts/skinveda-clinic: web` and `artifacts/api-server: API Server`; the clinic opens at `/` and its API is routed under `/api`.
- API startup connects to the configured MongoDB database and runs maintenance and one-time data migrations. Use a development/test database when setting up or testing this project.
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Required Replit Secrets: `MONGODB_URI` and `JWT_SECRET`. `ADMIN_EMAIL` and `ADMIN_PASSWORD` are needed only when the database has no administrator. Supplier invoice extraction also needs `DATALAB_API`. `RECEPTIONIST_USERNAME` and `RECEPTIONIST_PASSWORD` bootstrap the legacy Reception login only before its one-time migration into Managed staff.
- Product data is stored in MongoDB Atlas through Mongoose. The template's PostgreSQL library is not used by this app.

## Stack

- pnpm workspaces, Node.js 20, TypeScript 5.9
- Web app: React, Vite, Tailwind CSS, Wouter, TanStack Query, React Hook Form
- API: Express 5, REST routes, Helmet, cookie sessions
- Database: MongoDB Atlas with Mongoose
- Authentication: a master administrator and administrator-managed Reception/Doctor accounts; bcrypt password hashes, persistent httpOnly JWT cookies with a 30-day sliding lifetime, account-specific staff cookies, per-tab staff selection, and server-enforced module grants. Active sessions renew when fewer than seven days remain. New tabs sign into their own staff identity instead of inheriting another staff member's selection. Session-version checks still revoke access after sign-out, password changes, or account changes.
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
- Staff accounts are optional during bootstrap; the clinic can start with only the administrator and clinic settings.
- The one-time login consolidation moves the approved legacy Reception login into Managed staff, removes other unapproved login accounts, and records completion so startup never recreates the legacy login. Clinic and patient records are not part of this cleanup.
- Administrator sessions and per-account staff sessions use separate cookies and per-tab account selection; new tabs do not inherit another staff member's identity, so signing into or out of Reception does not replace Doctor's session in another tab. The one-time migration revokes the old Reception session.
- The administrator can change the display name and login username in Settings after confirming the current password. During the approved login consolidation, both stored Admin identifiers are set to the retained Admin login and existing sessions are revoked.
- Staff module grants and account status are loaded from MongoDB on every request; editing access, resetting a password, or disabling an account revokes existing sessions. The administrator remains the master account and cannot be restricted by module grants.
- Keep primary module navigation independent of return-source parameters; capture a source only for contextual drilldowns. In-place subviews should consume browser Back before it leaves their parent module.
- Prescription review and prescription authoring are separate grants; Admin may assign either or both to Reception, but prescription deletion remains Admin-only.
- Keep protected session checks role-specific and compare each token's session version with its account record; do not cache this check in a way that delays logout or password-change revocation.
- State-changing `/api` requests must have an Origin matching the request host. Keep the web app and API same-origin unless an equivalent CSRF defense is added.
- Product persistence uses the user-required MongoDB Atlas connection; the generated PostgreSQL template library is unused.
- MongoDB uses collections rather than filesystem subfolders. Keep the existing collection names while organizing model code by domain, and configure different `MONGODB_URI` secret values for development and production. Production VPS startup requires `PLOTCRM` on replica set `rs0`; Replit development validates that its configured database is a writable replica-set primary without requiring the production database or replica-set name.
- Synthetic sample records are not automatically inserted at startup.
- Inventory, purchase, bill, return, and cancellation stock updates use MongoDB transactions and never create negative stock.
- Supplier invoice originals are currently held privately in MongoDB GridFS; extraction uses Datalab structured extraction in its fast mode and requires user review before stock changes.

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
