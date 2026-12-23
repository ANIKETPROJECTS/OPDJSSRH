---
name: Reception prescription read-only display
description: Receptionist viewing permissions for saved patient and prescription data.
---

Receptionists can view saved patient and prescription details in prescription review but cannot edit or update them. Keep the doctor's handwritten sheet as a separate read-only preview, and keep billing/payment actions separate.

**Why:** The user requested read-only prescription review for reception, without edit or update controls.

**How to apply:** Remove edit controls from the receptionist review UI and enforce administrator-only prescription writes in the API. Keep invoice, payment, medicine fulfilment, and print workflows available where their own permissions allow them.
