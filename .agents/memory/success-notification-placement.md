---
name: Success notification placement
description: App-wide placement and persistence behavior for successful action messages.
---

Show successful action feedback as temporary toasts anchored at the bottom-right on all screen sizes. Toast messages do not persist across refresh; saved records do. Keep validation and action errors inline near the affected form.

**Why:** The user requested bottom-right notifications throughout SkinVeda and chose temporary toasts rather than persistent notification history.

**How to apply:** Route success outcomes from appointments, patients, prescriptions, pharmacy, billing, and settings through the shared toast helper. Do not replace actionable form errors with transient toasts.
