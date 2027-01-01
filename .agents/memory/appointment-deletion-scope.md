---
name: Appointment deletion scope
description: User-approved cascade behavior for appointment and treatment-course deletion.
---

When an appointment belongs to a treatment course, deleting it removes every session in that course, its linked prescription versions, invoices, payments, and return records. Keep the patient profile.

**Why:** The user explicitly chose to delete the entire treatment course and its linked bills when deleting an appointment.

**How to apply:** Allow Admin and Reception accounts with appointment-module access to use the atomic cascade. Before confirmation, explain the full scope.

Preserve current batch quantities and stock movement totals when deleting billing records. Remove the deleted invoice links and invoice-specific movement text; do not silently add medicine back to stock.

**Why:** Deleting a record does not prove that medicines were physically returned to the clinic.

**How to apply:** Retain unlinked stock movements for reconciliation and leave batch quantities unchanged.
