# Clinic data modules

MongoDB stores collections inside a database; it does not provide filesystem-style subfolders. These folders organize the application models that own each collection while preserving the existing Mongoose model names and collection names.

- `accounts` — master administrator, legacy receptionist, and administrator-managed Reception/Doctor accounts
- `settings` — clinic settings and services
- `clinical` — patients, appointments, prescriptions, and templates
- `pharmacy` — medicines, batches, suppliers, purchases, invoice-extraction records, and stock movements
- `billing` — bills and returns
- `system` — counters and demo-seed markers
- `shared` — embedded schemas shared across domains

Use a separate `MONGODB_URI` value for development and production. Do not create a separate MongoDB database for each module or rename existing collections as part of code organization.
