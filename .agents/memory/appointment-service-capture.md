---
name: Appointment service capture
description: Reception captures exact consultation and procedure services at booking and carries them into linked prescriptions.
---

Reception should select the exact consultation or procedure service or services when booking an appointment; do not show a separate broad Appointment type control. Save service IDs on the appointment and preselect them in a prescription opened from that appointment. Show fees in service dropdowns to distinguish repeated names, but show only selected service names in the appointment list. Keep the legacy appointment type value internal and derive it from the selected services.

**Why:** A broad appointment type such as Procedure does not identify which specific treatment is planned, and the user said it duplicates the service choices.

**How to apply:** Preserve selected service IDs through appointment creation and rescheduling, then initialize linked prescriptions from the appointment selections. Keep consultation and procedure choices in separate dropdowns and selectable together where the prescription supports it. Do not display prices or parent category labels in the appointment list’s Visit column.
