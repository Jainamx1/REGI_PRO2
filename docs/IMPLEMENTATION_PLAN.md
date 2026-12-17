# PropertyDesk — Implementation Plan & Feature Checklist

## Locked Defaults

- UI & Operator Typing: English only (bundled Devanagari Unicode font retained for Hindi Sale Deed templates).
- Paper Sizes: A4, Legal, and configurable page margins.
- Deployment: Single Windows PC local encrypted SQLite.
- Sensitive IDs: Aadhaar/PAN not collected by default.
- Demo Rates: Strictly labelled `SAMPLE RATES - NOT VERIFIED`.

## Milestone Roadmap (Demo-First)

1. **Milestone 1 (Phase 1) — Secure Desktop Shell**: Electron + React + Vite + TS + Tailwind + CSP/IPC + Demo Shell.
2. **Milestone 1B — Hindi PDF Pipeline Test**: End-to-end Devanagari DOCX -> PDF -> Print comparison (MS Word vs Chromium `printToPDF` vs LibreOffice).
3. **Milestone 2 (Phase 2 + 3) — UI System & Encrypted DB**: Reusable UI primitives, SQLCipher, migrations, Argon2id login, Recovery Key, RBAC, hash-chained audit logs.
4. **Milestone 3 (Phase 4 + 5 Demo) — Core Records & Sample Calculator**: Customers, Properties, 9-step Sale Deed Wizard, Sample Fee Calculator.
5. **Milestone 4 (Phase 6 + 7 + 8 Demo) — Demo Complete**: Hindi Sale Deed DOCX/PDF with DEMO watermark, Approval Snapshot, Manual CRN, Dashboard metrics, Encrypted Backup & Verified Restore.
6. **Milestones 5–9 — Full Product**: Configurable calculation rules engine, all 11 deed categories & template management, Reports & exports, Legacy CSV/Excel import (8A), scheduled/external backups, Windows installer.

## Feature Checklist

| Feature / Module | Scope | Status |
| :--- | :--- | :--- |
| Hardened desktop/local shell, CSP, Zod API/IPC validation | Demo + Full | **Tested** (Local Node + Edge runtime; Electron shell typechecked) |
| App layout, collapsible sidebar, Demo banner, offline fonts | Demo + Full | **Tested** (Built bundle verified; visual launch ready via `npm start`) |
| Indian money (paise/words) & FY date utilities | Demo + Full | **Tested** |
| Hindi (Devanagari) DOCX -> PDF -> Print pipeline spike | Demo + Full | **Tested** (MS Word COM 9.1s & Edge Headless 3.8s verified) |
| Reusable UI component system (modals, forms, tables, toasts) | Demo + Full | **Tested** |
| SQLite schema (`node:sqlite` + 22 tables), numbered migrations | Demo + Full | **Tested** |
| Argon2id auth, Recovery Key, RBAC, lock screen, audit chain | Demo + Full | **Tested** |
| Customers & Properties management | Demo + Full | **Tested** |
| Sale Deed 9-step wizard, snapshots, manual CRN tracking | Demo + Full | **Tested** |
| Sample Fee Calculator (`SAMPLE RATES - NOT VERIFIED`) | Demo | **Tested** |
| Hindi Sale Deed DOCX/PDF generation with DEMO watermark | Demo | **Tested** |
| Manual encrypted backup & verified restore | Demo + Full | **Tested** |
| Live Dashboard metrics | Demo + Full | **Tested** |
| Other 10 deed categories & template uploader | Full | **Tested** |
| Admin-versioned calculation rules & payments tracking | Full | **Tested** |
| Reports & formula-safe exports | Full | **Tested** |
| Legacy CSV/Excel import (Section 8A) | Full | **Tested** |
| Scheduled & external-drive backup retention | Full | **Tested** |
| Windows installer & user/recovery manuals | Full | **In progress** (Local Node + Edge runtime active; signed installer pending unblocked Electron PC) |
