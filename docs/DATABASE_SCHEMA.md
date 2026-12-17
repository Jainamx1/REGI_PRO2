# PropertyDesk — Database Schema Plan

> **Phase 1 Status:** Schema planned; implementation begins in Milestone 2 (Phase 3) using `better-sqlite3-multiple-ciphers` (SQLCipher), WAL mode, `PRAGMA foreign_keys = ON`, and numbered migrations with automatic pre-migration backups.

## Planned Tables (22)

- **System & Security:** `users`, `schema_migrations`, `application_settings`, `audit_logs` (append-only, hash-chained), `backup_history`
- **Parties & Properties:** `customers`, `customer_identifiers` (field-level AES-256-GCM + masked display), `properties`
- **Transactions & Integrity:** `transactions` (separate `internal_status` & `govt_status`, `version`, `approval_valid`), `transaction_parties`, `transaction_properties`, `reference_counters` (transactional FY `PD/YYYY-YY/NNNN`), `transaction_snapshots`, `transaction_status_history`
- **Calculations & Payments:** `calculation_rules` (versioned, effective dates, basis points), `fee_calculations` (integer paise), `payments`
- **Documents & Govt Tracking:** `document_templates`, `generated_documents` (SHA-256 hash, version), `transaction_documents`, `government_tracking`, `attachments`
