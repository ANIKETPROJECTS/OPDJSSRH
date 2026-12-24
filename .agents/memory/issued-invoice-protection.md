---
name: Issued invoice protection
description: Invoice retention and numbering rules for SkinVeda.
---

Issued invoices must not be cancelled or deleted. Number invoices with an SV category prefix, issue date in YYMMDD format, and a daily sequence. Renumber existing invoices only with explicit approval, and retain the prior number for lookup. A saved outside-medicine purchase choice is not a bill: only clinic purchases create medicine invoices, reduce clinic stock, or lock the prescription as billed.

**Why:** The user asked that invoices cannot be cancelled or deleted and chose category-prefixed invoice numbers; existing IDs should change only after explicit confirmation. Reception must also be able to record that medicines were bought elsewhere without creating a clinic charge or making the prescription immutable.

**How to apply:** Preserve invoice records and financial details. Do not offer cancellation controls. Keep numbering unique under concurrent creation, and preserve old numbers when an approved renumbering occurs. Do not increment the prescription's billing lock for an outside-only choice when no invoice is created; only clinic-selected medicines should create medicine bill lines and stock movements.
