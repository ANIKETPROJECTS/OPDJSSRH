---
name: Patient age and address
description: SkinVeda patient profiles capture age and address.
---

Capture patient age and address in patient registration and editing, retain both on the patient record, and display them in patient details.

**Why:** the user explicitly requested age and address in patient details.

**How to apply:** treat age as an integer in years from 0 to 120; allow address up to 1000 characters. Both may be omitted in flows that create patients without the full registration form.
