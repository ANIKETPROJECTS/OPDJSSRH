---
name: Staff module access
description: The account hierarchy and access rules for Administrator, Reception, and Doctor accounts.
---

The Administrator is the single master account. The legacy Reception login may be migrated into a managed Reception staff record; after the approved one-time migration succeeds, startup must not recreate the legacy account. Staff users can receive module-level access, but cannot become Administrators. Prescription review and the Prescriptions authoring workspace are separate grants, and Admin may assign either or both to Reception. Reception can never delete prescriptions; the API must enforce that rule. The API must check module grants on every request; hiding navigation items alone is not authorization. Changes to module grants, passwords, or account status must invalidate existing staff sessions. Keep staff sessions isolated by account and carry the active account identifier per tab, because browsers share cookies across tabs.

Reception accounts with the Settings module grant may add and update the consultation/procedure service catalog, including names, categories, and fees. This does not grant access to edit other clinic-wide settings or print assets; keep those Admin-only.

**Why:** The clinic needs individual staff logins and least-privilege module access; Chrome shares cookies across tabs, so different staff identities need separate cookies even when both use the staff role.

**How to apply:** Keep the master account outside staff management, transfer the existing Reception password hash and module grants when converting it, persist the migration completion marker, issue a separate HttpOnly staff cookie per account, keep staff identity in per-tab storage rather than shared local storage, include the active account identifier on session checks even at `/login`, avoid falling back to the shared legacy staff cookie when an account ID is supplied, gate UI routes and server endpoints from current database grants, keep prescription deletion Admin-only, and expose the Reception service catalog through a dedicated Settings-granted endpoint rather than the full Admin settings update.
