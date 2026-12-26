---
name: Reception prescription read-only display
description: Receptionist viewing permissions for saved patient and prescription data.
---

Receptionists can edit doctor-created structured prescription details, add or remove medicine rows, and add Consultation or Procedure services from Prescription Review until invoice creation begins. They may delete an unbilled prescription with confirmation. Once any invoice exists, keep that prescription locked so issued bills and stock history stay unchanged. Keep the doctor's handwritten sheet read-only.

**Why:** The user wants Reception to maintain a doctor's prescription before billing, while preserving issued invoice and medicine stock history.

**How to apply:** Allow Reception updates only before invoice creation; allow deletion only while unbilled and require a confirmation. Do not edit prescription fields after any invoice exists. Keep handwritten sheets read-only. Service/medicine price overrides apply only to new invoices, medicine prices cannot exceed selected batch MRP, and medicine removal deactivates the catalog record instead of deleting history.
