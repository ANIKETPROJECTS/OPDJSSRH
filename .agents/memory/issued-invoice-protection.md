---
name: Issued invoice protection
description: Invoice retention and numbering rules for SkinVeda.
---

Issued invoices must not be cancelled or deleted. Audited edits are allowed when the bill has no sale-return or purchase-adjustment record: require an edit reason, retain prior invoice values in audit history, and reconcile payment and stock changes transactionally. Do not edit a bill after a return. Number invoices with an SV category prefix, issue date in YYMMDD format, and a daily sequence. Renumber existing invoices only with explicit approval, and retain the prior number for lookup. A saved outside-medicine purchase choice is not a bill: only clinic purchases create medicine invoices, reduce clinic stock, or lock the prescription as billed.

**Why:** The user asked that invoices cannot be cancelled or deleted and chose category-prefixed invoice numbers; existing IDs should change only after explicit confirmation. The user later approved an Edit Bill flow with a required reason. Reception must also be able to record that medicines were bought elsewhere without creating a clinic charge or making the prescription immutable.

**How to apply:** Preserve the invoice record and number; never add cancellation or deletion controls. For edits, save the reason and previous values and apply stock/payment deltas in the same transaction. Keep numbering unique under concurrent creation, and preserve old numbers when an approved renumbering occurs. Do not increment the prescription's billing lock for an outside-only choice when no invoice is created; only clinic-selected medicines should create medicine bill lines and stock movements.

For an unpaid medicine invoice where medicines have not been handed out, reception can change clinic-versus-outside choices directly. This is not a customer return. Deduct stock only when medicine billing is finalized; retain the issued invoice and an audit of changes.

**Why:** The user clarified that opting not to buy before billing is not a return, and stock should be deducted only at final billing.

**How to apply:** Keep the invoice and its number. Update clinic-versus-outside choices and balance transactionally. For old unpaid invoices already deducted from stock, reverse their stock deduction as an adjustment, not a customer return. Require no recorded payments for this specific outside-purchase change; general bill edits still require an edit reason and preserve prior values.
