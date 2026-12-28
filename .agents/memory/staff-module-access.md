---
name: Staff module access
description: The account hierarchy and access rules for Administrator, Reception, and Doctor accounts.
---

The Administrator is the single master account. Preserve the existing environment-bootstrapped Reception account for backward compatibility, while new Reception and Doctor accounts are separate managed staff records. Staff users can receive module-level access, but cannot become Administrators. Prescription review and the Prescriptions authoring workspace are separate grants, and Admin may assign either or both to Reception. Reception can never delete prescriptions; the API must enforce that rule. The API must check module grants on every request; hiding navigation items alone is not authorization. Changes to module grants, passwords, or account status must invalidate existing staff sessions.

**Why:** The clinic needs individual staff logins and least-privilege module access without breaking its existing receptionist login or weakening the master Administrator.

**How to apply:** When adding account profiles or modules, keep the master account outside staff management, preserve existing Reception credentials and equivalent old access during migrations, use a shared staff session mechanism, gate UI routes and server endpoints from current database grants, and keep prescription deletion Admin-only.
