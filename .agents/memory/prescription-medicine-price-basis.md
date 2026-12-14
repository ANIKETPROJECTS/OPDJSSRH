---
name: Prescription medicine price basis
description: The medicine price source and tax handling for prescription invoices.
---

Medicine lines created from the Admin Billing page and prescription handoff use the selected pharmacy batch's MRP, not PTR or the selling price. Treat MRP as tax-inclusive. Do not silently reprice previously issued invoices, especially invoices with recorded payments.

**Why:** The user clarified that Admin Billing must use the pharmacy module's MRP rather than the lower PTR/selling price. MRP is a tax-inclusive retail ceiling, and changing a paid invoice changes its balance and payment status.

**How to apply:** Use the selected batch's MRP in Admin Billing estimates and new medicine invoice totals, and extract the configured GST amount from within that total. Ask before changing an existing invoice with payment history.
