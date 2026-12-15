# SkinVeda Clinic Management
## App features, daily usage and creative brief

This document describes the existing SkinVeda Skin, Hair and Laser Clinic application. It is intended as source material for Claude or another creative tool to turn into an engaging product guide, brochure, presentation, or other creative format.

> **Creative instruction:** Make the material clear, welcoming, professional, and easy for clinic staff to understand. Explain benefits through realistic clinic workflows. Keep the facts below accurate, use fictional examples, and do not invent features, integrations, certifications, or performance guarantees.

---

## 1. What the application does

SkinVeda Clinic Management brings the clinic's day-to-day work into one workspace: patient records, appointments, prescriptions, handwritten sheets, pharmacy stock, billing, and reports. It is designed for use on desktop and tablets by the clinic's doctor/administrator and receptionist.

### A simple patient journey

**Register patient → Schedule or manage a visit → Record the prescription → Review medicines and services → Create invoices and record payments → Follow up and review reports.**

Different visits may use only some of these steps; staff can open the relevant section directly.

## 2. Who uses it

| User | Typical responsibilities |
| --- | --- |
| **Doctor / administrator** | Review the clinic desk, manage patients and appointments, create prescriptions and handwritten sheets, use pharmacy and billing, review reports, and manage clinic settings. |
| **Receptionist** | Manage the reception desk, patients and appointments; review prescriptions; and use pharmacy and billing workflows. Administrator-only areas such as reports and clinic settings are not shown in the receptionist navigation. |

Each role has its own sign-in and role-specific session. The application can keep the two roles signed in separately in different tabs. Billed prescriptions are read-only in the prescription workflow.

## 3. Clinic desk: the daily overview

The desk gives staff a quick overview of the day:

- **Today's appointments:** The number of appointments scheduled for today, with an active count. The total includes cancelled and no-show appointments; active includes booked, waiting and in-consultation appointments.
- **Appointments waiting:** The number of today's appointments marked Waiting; the smaller detail shows how many are currently with the doctor. These are appointment statuses, **not consultation invoices or payments**.
- **Collected today:** Payments recorded today, based on payment date rather than invoice creation date. Select the card to open the related payment-history view in Billing.
- **Low-stock medicines:** Medicines at or below their reorder level.
- **Today's appointments list:** A quick view of visits, with a link to the schedule.
- **Today's visit status:** Booked and completed visit counts. Waiting and in-consultation counts appear in the summary above.
- **Needs attention:** Pharmacy stock/expiry alerts and, for administrators, upcoming follow-ups.
- **Quick access:** Shortcuts to common tasks.

**How to use it:** Sign in, check the summary and attention items, then open the schedule, billing, pharmacy, or a quick-access shortcut to take action.

## 4. Patient records

### Features

- Register a new patient and update patient details.
- Search the patient directory and open an individual record.
- Review visit history and related clinic information.
- Archive patient records where appropriate.

### Typical use

1. Open **Patients** and search for an existing patient first.
2. If needed, choose **Register new patient**, enter the details, and save.
3. Open the patient record to review history or update information.

## 5. Appointments and visit progress

### Features

- Schedule an appointment for a patient using an available date and time.
- View the schedule, change an appointment, and update its status.
- Track statuses such as **Booked**, **Waiting**, **In consultation**, **Completed**, **Cancelled**, and **No-show**.
- Review follow-ups and print the appointment schedule.

### Typical use

1. Open **Appointments** and choose the relevant date.
2. Create an appointment by selecting a patient, date and available time, or open an existing appointment.
3. Update its status as the visit progresses.
4. Use the desk to see current appointment counts at a glance.

## 6. Digital prescriptions

### Features

- Create a prescription for a patient.
- Record consultation information, vitals and clinical details, medicines, and follow-up information.
- Select consultation and procedure services configured in clinic settings.
- Use prescription templates and review or print a saved prescription.
- Review billing for selected services and medicines.

### Typical use

1. As the doctor/administrator, open **Prescriptions** and start a new prescription.
2. Select the patient and enter the clinical details, medicines, services, and follow-up as required.
3. Save and review the prescription; print when needed.
4. Use the related billing workflow to prepare the appropriate invoices.

The receptionist has a **Prescription review** workspace to inspect available prescription details, including handwriting, and work with the associated invoice and fulfilment information. Billed prescriptions remain read-only.

## 7. Handwritten prescriptions

### Features

- Choose a patient and write on a digital prescription sheet using a finger, stylus, or pointer.
- Use drawing tools, colours, pen sizes, eraser, undo/redo, and zoom controls.
- Add pages and move between them using **Previous** and **Next**.
- Remove an added page with **Remove page**. The first page always remains. A page containing handwriting asks for confirmation before removal.
- Save, reopen, and print handwritten sheets. Changes such as adding or removing pages must be saved.
- Choose relevant services while writing. Billed sheets are read-only.

### Typical use

1. Open **Handwritten Rx**, choose a patient, and select **Start writing**.
2. Write on the sheet; add another page if needed.
3. If a page was added by mistake, navigate to it and select **Remove page**.
4. Select **Save**. Use **Print** when required.
5. Reception can view the prescription and its handwritten pages in the review workflow.

## 8. Pharmacy and inventory

### Features

- Maintain medicine details and a medicine catalogue, including import support.
- Manage suppliers, purchases, batches, and stock quantities.
- Track purchase payments and returns.
- See stock alerts, including low-stock and expiry information, and review stock movement history.
- Adjust stock where appropriate.
- Upload a supplier invoice for AI-assisted extraction, review the extracted details, and confirm before the purchase is committed. The original supplier invoice is stored privately in MongoDB GridFS.

### Typical use

1. Open **Pharmacy** to review medicines, stock, suppliers, or purchases.
2. When stock arrives, record the purchase and batch information; alternatively, upload an invoice and carefully review the extracted data before confirming.
3. Review low-stock and expiry alerts regularly.
4. Record supplier payments, returns, or stock adjustments as needed.

**Important:** AI extraction assists with data entry; staff must review it before stock changes are committed.

## 9. Billing, payments and returns

### Features

- Create and review patient invoices.
- Keep **Consultation**, **Procedure**, and **Medicines** as separate invoice categories with their own payments.
- Search and filter invoice records and view invoices grouped by patient.
- Record payments, including split payments, and review outstanding amounts and payment history.
- Print invoices and handle supported medicine returns or invoice cancellations.
- Open **Collected today** from the desk to see payment history for the selected payment date.

### Typical use

1. Open **Billing** or continue from a prescription.
2. Create or open the appropriate consultation, procedure, or medicine invoice.
3. Review the items and amounts, then record the payment or payments.
4. Use invoice filters or patient invoices to find previous records; use print, return, or cancellation actions when appropriate.
5. To understand the desk's daily collection total, select **Collected today** and review the payments recorded on that date.

**Example:** An invoice created yesterday but paid today contributes to today's collected amount. A consultation payment made yesterday does not.

## 10. Reports and clinic settings

### Reports

The administrator can open **Reports** to review clinic data for a chosen period and export available records. Reporting includes collections and other operational information.

### Clinic settings

The administrator can maintain clinic and doctor details, appointment-related settings, services and prices, and prescription print preferences. The receptionist account can also be managed from the administrator workspace.

**Typical use:** Configure clinic details and services before regular use; review settings when the clinic's information, services, fees, or print preferences change.

## 11. Practical operating notes

- **Device use:** The interface is intended for desktop and tablet use, including touch input for handwritten prescriptions.
- **Saving:** Save changes before leaving the handwritten editor. If a page contains writing, removing it removes that page's writing after confirmation; save the prescription to persist the change.
- **Privacy:** Clinic records are access-controlled. Use the correct role, protect login credentials, and sign out when finished.
- **Session behaviour:** Administrator and receptionist sessions use separate role-specific cookies. The application checks sessions on the server and includes protections for state-changing requests.
- **Storage:** Clinic records use MongoDB Atlas. Supplier invoice originals currently remain in private MongoDB GridFS; they are not stored on the application server's local disk.
- **Dates and money:** The dashboard uses India time for its daily overview and displays rupee amounts.

## 12. Suggested creative output for Claude

Create a polished guide that makes the app easy to understand for a doctor and receptionist. You may use:

1. A short opening explaining the clinic's daily workflow.
2. A simple patient-journey diagram or step-by-step story.
3. One section per major feature, with a short benefit and practical usage steps.
4. Separate examples for the doctor and receptionist.
5. A concise quick-reference checklist for daily use.

Use calm, modern healthcare styling and plain language. Keep patient names and examples fictional. Do not claim that the application provides appointment reminders, online booking, insurance processing, mobile apps, or other capabilities unless separately confirmed.
