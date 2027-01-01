---
name: Clinic billing categories
description: The clinic's three types of patient charges.
---

The clinic's invoice categories are Consultation, Procedure, and Medicines. Each category remains a separate invoice with its own balance and payment history. Configured services tagged "Other" are included under Procedure rather than creating a fourth invoice category. Reception may record the full outstanding balance for every invoice in one bulk action; the server records one separate payment per invoice in a single MongoDB transaction with a shared payment mode and date. Individual invoice payments, including partial payments, remain available.

**Why:** The user explicitly confirmed these three invoice categories and rejected adding a separate Other Services category. They also asked reception to record all outstanding prescription invoices in one action while retaining individual payment controls.

**How to apply:** Keep prescription invoices split by category and preserve a separate balance per invoice. Bulk recording applies only each invoice's full current due amount and must remain atomic. Map any configured Other service to Procedure.

In the invoice register, show separate invoices from the same appointment together in one visit row, including invoices from its linked prescription. Do not combine different appointments merely because they share a patient or date.

**Why:** The user wants consultation and procedure invoices created for one appointment displayed together while retaining separate invoices.

**How to apply:** Group by the actual appointment relationship, retaining separate invoice numbers and payment histories.
