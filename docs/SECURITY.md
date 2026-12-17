# PropertyDesk — Security Design

## Implemented in Phase 1

- **Localhost-Only Binding**: Server listens exclusively on `127.0.0.1` (never `0.0.0.0`).
- **Strict Headers & CSP**: Every response enforces `Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; frame-src 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Cache-Control: no-store` on API responses.
- **Cross-Origin & Path-Traversal Guards**: `POST` API calls reject non-matching `Origin` or cross-site `Sec-Fetch-Site` headers; static file serving resolves paths inside `dist/` only.
- **Zod Input Validation**: Every API endpoint and IPC channel validates inputs strictly with Zod schemas.
- **Electron Security Shell Preserved**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `webviewTag: false`, sender-frame verification.

## Planned for Milestone 2 (Phase 3) & Milestone 4

- SQLite database via Node 24 built-in `node:sqlite` (with modular repository layer so `better-sqlite3-multiple-ciphers` can drop in on signed environments).
- Field-level, document-vault, and backup **AES-256-GCM** encryption using `node:crypto` + printable one-time Recovery Key.
- `argon2id` password hashing (`crypto.argon2Sync`), HttpOnly same-site session cookies, failed-login lockout, inactivity lock, backend RBAC (`admin` / `operator`), and hash-chained append-only `audit_logs`.
