---
name: Reception prescription read-only display
description: Receptionist presentation and edit permissions for billed prescriptions.
---

Billed prescriptions remain read-only in the receptionist workspace, but saved patient and structured prescription fields should remain visible in a populated, disabled form. Keep the doctor's handwritten sheet as a separate preview.

**Why:** The user wants reception to see prescription details in form format without allowing changes to a billed record.

**How to apply:** Preserve edit locks in both the UI and API. Render saved fields as read-only form controls for billed prescriptions instead of hiding the form or replacing it with summary-only content.
