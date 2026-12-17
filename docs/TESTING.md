# PropertyDesk — Testing Plan & Record

## Automated Test Suite (`npm test`)

Tests compile strictly with `tsc -p tsconfig.tests.json` and execute inside signed Node.js via `node --test`.

### Phase 1 & Milestone 2 Tests
- `tests/unit/money.test.ts`: Integer paise formatting in Indian grouping (`₹12,34,567.00`), rejection of floating-point inputs, English words conversion.
- `tests/unit/dates.test.ts`: `DD-MM-YYYY` formatting and April–March Indian Financial Year calculation.
- `tests/unit/ipcSchemas.test.ts`: Zod payload validation, Demo navigation hiding (`Reports` hidden), separation of Internal vs. Government status enums.
- `tests/integration/localServer.test.ts`: Live HTTP server test on `127.0.0.1` verifying `/api/app/info`, `/api/app/ping`, Zod 400 validation errors, security headers, cross-origin `POST` blocking (403), and static HTML delivery.
- `tests/integration/dbAuthSecurity.test.ts`: All 22 tables + WAL + FKs, First-Run Setup + Recovery Key unwrapping, AES-256-GCM field encryption, Operator RBAC rejection (403), Lock/Unlock + 5-failure lockout (423), and audit log hash chain tamper detection.

## Milestone 1B — Hindi DOCX → PDF → Print Test Report

Tested on a realistic 1-page Devanagari Sale Deed (`templates/sample/sale_deed_hindi_demo.docx`):
- **DOCX Merge (`pizzip` + `docxtemplater`)**: Merged all placeholders cleanly (`0` leftover `{{...}}` tags, `45,979` bytes).
- **Microsoft Word COM (`WINWORD.EXE` → PDF)**: **9,097 ms**, `101,347` bytes. All conjuncts (`विक्रय`, `श्रीमान्`, `क्षेत्रफल`, `चतुःसीमा`, `सम्पत्ति`, `उत्तराधिकारी`) and matras rendered accurately on A4 with `DEMO` header/footer. **Recommended primary converter** so operator DOCX edits match PDF 1:1.
- **Microsoft Edge Headless (`msedge.exe --print-to-pdf`)**: **3,758 ms**, `91,402` bytes. Fast, clean Devanagari rendering with `Noto Sans Devanagari` and diagonal watermark. **Recommended fallback** when MS Word is unavailable.
- **LibreOffice**: Not installed on this PC.
- **Printers Detected**: `Hewlett-Packard HP LaserJet Pro MFP M128fn`, `Microsoft Print to PDF`.
