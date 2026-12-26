---
name: Prescription medicine price basis
description: The medicine price source and tax handling for prescription invoices.
---

Medicine lines default to the selected pharmacy batch's tax-inclusive MRP, not PTR or selling price. Reception may set a lower per-unit price for a new prescription invoice before it is created; the override cannot exceed that batch's MRP and does not change batch/catalog prices. Do not silently reprice issued invoices.

**Why:** The user chose MRP as the default retail basis, then requested Reception price controls for new invoices. Existing bills and payment history must remain stable.

**How to apply:** Use MRP by default and extract configured GST from within the total. Apply Reception's override only while creating a new prescription invoice, validate it against the selected batch MRP, and leave catalog prices and issued invoices unchanged.
