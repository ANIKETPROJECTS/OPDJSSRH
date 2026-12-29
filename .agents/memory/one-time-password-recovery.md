---
name: One-time password recovery
description: Emergency password recovery for the retained SkinVeda Admin, Doctor, and Reception logins.
---

When the clinic loses all login passwords, reset the three retained accounts together only after validating a one-time recovery code. Store the code in Replit Secrets, apply all password hashes and session-version increments in one MongoDB transaction, and record a unique completion marker in that database. Never reveal or request existing passwords in chat. Remove the temporary recovery secret after the intended environments have been recovered.

**Why:** Password hashes cannot be reversed, and a public recovery bypass without a single-use guard could permanently compromise clinic access.

**How to apply:** Require a high-entropy recovery code, update only the retained Admin, Doctor, and Reception identities atomically, revoke existing sessions, and ensure the completion marker prevents reuse in each database.
