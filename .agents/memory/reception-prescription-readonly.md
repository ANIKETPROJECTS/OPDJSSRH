---
name: Reception prescription read-only display
description: Receptionist viewing permissions for saved patient and prescription data.
---

Receptionists can view saved clinical prescription details but cannot edit or update them. Before new invoices are created, Reception can adjust service and medicine prices and manage the medicine catalog. Removing a medicine means deactivating it so stock, purchase history, and issued bills remain intact. Keep the doctor's handwritten sheet read-only.

**Why:** The user wants clinical prescription records protected while giving Reception the necessary pre-issuance billing and catalog controls.

**How to apply:** Enforce role restrictions on clinical prescription writes. Allow service-price overrides and medicine price overrides only when creating new invoices, cap medicine price at the selected batch MRP, and keep issued invoices unchanged. Allow Reception to add/edit medicines and deactivate/reactivate them; do not hard-delete catalog history.
