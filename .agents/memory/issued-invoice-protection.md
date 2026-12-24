---
name: Issued invoice protection
description: Invoice retention and numbering rules for SkinVeda.
---

Issued invoices must not be cancelled or deleted. Number invoices with an SV category prefix, issue date in YYMMDD format, and a daily sequence. Renumber existing invoices only with explicit approval, and retain the prior number for lookup. A saved outside-medicine purchase choice is not a bill: only clinic purchases create medicine invoices, reduce clinic stock, or lock the prescription as billed.

**Why:** The user asked that invoices cannot be cancelled or deleted and chose category-prefixed invoice numbers; existing IDs should change only after explicit confirmation. Reception must also be able to record that medicines were bought elsewhere without creating a clinic charge or making the prescription immutable.

**How to apply:** Preserve invoice records and financial details. Do not offer cancellation controls. Keep numbering unique under concurrent creation, and preserve old numbers when an approved renumbering occurs. Do not increment the prescription's billing lock for an outside-only choice when no invoice is created; only clinic-selected medicines should create medicine bill lines and stock movements.

For an issued medicine invoice, reception may change clinic-versus-outside choices only while the invoice remains unpaid and medicines have not been handed out. Record each changed clinic item as a sale return, restore its stock, reduce the invoice balance, and retain the original invoice. Paid, partly paid, or handed-out medicine invoices stay fixed.

**Why:** The user chose a return record as the way to correct unpaid prescription medicine selections while preserving billing history.

**How to apply:** Keep the invoice and its number. Record return quantity and credit against the original invoice, return the batch quantity to stock transactionally, and update the prescription's purchase source. Require no recorded payments and no medicine handoff; do not edit paid, partly paid, or handed-out invoices.
