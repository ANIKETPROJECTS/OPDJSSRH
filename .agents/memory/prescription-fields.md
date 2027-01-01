---
name: Final prescription fields
description: Scope of fields used throughout SkinVeda prescriptions.
---

Use consultation and selected procedures, patient, follow-up date, diagnosis, complaints, findings, advice, and medicines as the structured prescription fields. Show Diagnosis before Complaints. Do not display medicine quantity in prescription entry or print; derive it from frequency and duration while preserving it internally for pharmacy billing and stock. Do not restore vitals, investigation notes, or free-text procedure notes.

**Why:** The user confirmed the pictured fields are final throughout connected modules and explicitly requested deletion of the older fields and their historical values.

**How to apply:** Keep prescription entry, reception, history, printing, validation, and storage aligned; selected procedure services remain distinct from removed free-text procedure notes. Derive medicine quantity when frequency or duration changes and when saving, without presenting a quantity field in the prescription UI or document.
