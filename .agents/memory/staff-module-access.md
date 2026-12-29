---
name: Staff module access
description: The account hierarchy and access rules for Administrator, Reception, and Doctor accounts.
---

The Administrator is the single master account. The legacy Reception login may be migrated into a managed Reception staff record; after the approved one-time migration succeeds, startup must not recreate the legacy account. Staff users can receive module-level access, but cannot become Administrators. Prescription review and the Prescriptions authoring workspace are separate grants, and Admin may assign either or both to Reception. Reception can never delete prescriptions; the API must enforce that rule. The API must check module grants on every request; hiding navigation items alone is not authorization. Changes to module grants, passwords, or account status must invalidate existing staff sessions.

**Why:** The clinic needs individual staff logins and least-privilege module access, and the user asked to retire the separate legacy Reception login.

**How to apply:** Keep the master account outside staff management, transfer the existing Reception password hash and module grants when converting it, persist the migration completion marker, use the shared staff session mechanism, gate UI routes and server endpoints from current database grants, and keep prescription deletion Admin-only.
