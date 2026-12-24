---
name: Clinic billing categories
description: The clinic's three types of patient charges.
---

The clinic's invoice categories are Consultation, Procedure, and Medicines. Each category remains a separate invoice with its own balance and payment history. Configured services tagged "Other" are included under Procedure rather than creating a fourth invoice category. Reception may record the full outstanding balance for every invoice in one bulk action; the server records one separate payment per invoice in a single MongoDB transaction with a shared payment mode and date. Individual invoice payments, including partial payments, remain available.

**Why:** The user explicitly confirmed these three invoice categories and rejected adding a separate Other Services category. They also asked reception to record all outstanding prescription invoices in one action while retaining individual payment controls.

**How to apply:** Keep prescription invoices split by category and preserve a separate balance per invoice. Bulk recording applies only each invoice's full current due amount and must remain atomic. Map any configured Other service to Procedure.
