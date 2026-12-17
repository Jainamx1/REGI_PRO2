# Changelog

## [0.4.0-demo — Full Product Features] — 2026-12-17

### Added
- **All Deed, Property & Party Categories**: Enabled all 12 deed categories (`Sale Deed`, `Mortgage`, `Lease`, `Lease Deed (Sr. Citizen)`, `Freehold`, `Power of Attorney`, `Will`, `Release Deed`, `Correction Deed`, `True Copy`, `Gift Deed`, `Other`), 5 property types (`Plot`, `House`, `Flat`, `Agricultural`, `Commercial`), configurable `Bigha`/`Biswa` area factors, and 10 buyer/concession categories (`Male`, `Female`, `Joint`, `Female SC/ST`, `SC`, `ST`, `Senior Citizen`, `EWS`, `LIG`, `Rebate`).
- **Admin Calculation Rules & Payments**: Added versioned `calculation_rules` (no overlapping periods), `Stamp` / `TSD` / `RF` / `Surcharge` / `CSI` / `SI` breakdown, `H/F` & `Lease` flags, official portal figure comparison, and separate `E-Stamp` / `E-Gras` / `Challan` payment tracking.
- **Reports & Formula-Safe Exports**: Added `ReportsPage` matching register columns & bottom totals, Registered vs. Closed counts, and CSV export escaping `= + - @`.
- **Legacy CSV Import (8A), Templates & Encrypted Vault**: Added CSV mapper + pre-import backup, `.docx`-only template validator, external DOCX re-import with mismatch warning, encrypted attachments vault, masked customer identifiers with Admin reveal, duplicate merge, duplicate-as-draft, archive, scheduled backup retention, and Dark Theme toggle.

## [0.3.0-demo — Complete First Draft Demo (Milestones 3 & 4)] — 2026-12-17

### Added
- **Design System**: Applied Deep Teal (`#0F2A2E` / `#0F766E`), Saffron (`#F59E0B`), and off-white (`#F6F7F5`) workspace tokens with offline bundled `Inter` and `Noto Sans Devanagari` fonts, plus full component library (`Button`, `Input`, `Select`, `DatePicker`, `Table`, `StatusBadge`, `Card`, `Modal`, `Drawer`, `Toast`, `Stepper`, `EmptyState`).
- **Customers & Properties**: Added CRUD, duplicate warnings, optimistic `version` locks, explicit `Sq. Ft.` / `Sq. M.` conversion (`10.7639`), side `Drawer` quick views, and automatic post-approval invalidation when linked parties/properties change.
- **Sample Fee Calculator**: Integer-paise & basis-points calculator with `SAMPLE RATES - NOT VERIFIED` notices, English & Hindi amount-in-words, and receipt-style breakdown.
- **9-Step Sale Deed Wizard & Detail View**: Transactional FY reference counter (`PD/YYYY-YY/NNNN`), dual Internal & Government status machines, backward-status reason enforcement, immutable approval snapshots, and manual CRN tracking.
- **Hindi DOCX/PDF Generation & Vault**: Generates merged Hindi Sale Deed DOCX + A4/Legal PDFs with `DEMO` watermark, zero-placeholder guard, AES-256-GCM vault storage, SHA-256 verification, and inline preview/print.
- **Encrypted Backup & Verified Restore**: Safe `VACUUM INTO` snapshot + `PRAGMA integrity_check` + AES-256-GCM `.pdkbackup` archive + manifest verification + Admin-only restore with Recovery Key support and automatic pre-restore safety backup.
- **Global Search & Shortcuts**: `Ctrl+K` Global Search, `Ctrl+N` New Transaction, `Ctrl+S` Save Draft, `Ctrl+P` Print.

## [0.2.0-demo — Milestone 1B & Milestone 2] — 2026-12-17

### Added
- **Milestone 1B (Hindi PDF Pipeline Test)**: Built sample Hindi Sale Deed DOCX template (`templates/sample/sale_deed_hindi_demo.docx`) and benchmarked `docxtemplater` merge + Microsoft Word COM PDF (9.1s) vs. Edge Headless PDF (3.8s) + printer discovery (`HP LaserJet Pro MFP M128fn`).
- **Database & Migrations**: Added `node:sqlite` database layer (`WAL`, `foreign_keys = ON`) with `001_initial_schema.sql` creating all 22 tables and automatic `VACUUM INTO` pre-migration backups.
- **Security & Auth**: Added `Argon2id` password hashing, First-Run Admin setup, printable one-time Recovery Key (`PDK1-...`), Windows DPAPI + AES-256-GCM key protection, failed-login lockout, inactivity/manual Lock Screen preserving form state, backend RBAC (`admin` / `operator`), and hash-chained `audit_logs`.
- **UI Primitives & Screens**: Added `Button`, `Input`, `Select`, `Card`, `Badge`, `Modal`, `LoginPage` (First-Run Setup + Recovery Key + Sign-In), `LockScreenModal`, and Admin User Management + Audit Log verification in `SettingsPage`.
- **Tests**: Expanded automated suite to cover DB schema, Recovery Key unwrapping, RBAC enforcement, lockout, and audit tamper detection.

## [0.1.0-demo — Phase 1] — 2026-12-17

### Added
- Initialized React + TypeScript + Tailwind CSS project structure with both Electron shell (`electron/`) and a signed-Node.js + Microsoft Edge app-window runner (`server/`, `scripts/`) so PropertyDesk runs cleanly under Windows Application Control.
- Implemented hardened local server (`127.0.0.1` only, CSP, `X-Frame-Options: DENY`, same-origin `POST` protection, path-traversal protection, Zod validation) alongside preserved Electron main/preload security (`contextIsolation`, `sandbox`, `nodeIntegration: false`, sender verification).
- Built pure-JS/WASM frontend bundler (`scripts/build-web.mjs`) with `esbuild-wasm` and `tailwindcss` v3 CLI.
- Built light-theme desktop shell with Demo Banner (`DEMO - NOT FOR REAL USE`), collapsible sidebar (with non-demo features hidden), Dashboard, Settings -> Application Information, and offline bundled `Noto Sans` + `Noto Sans Devanagari` fonts.
- Added shared integer-paise Indian currency formatter/words, `DD-MM-YYYY` & FY date helpers, and separate Internal/Government status enums.
- Added Node built-in test suite (`npm test`) and initial project documentation (`README.md` and `docs/`).
