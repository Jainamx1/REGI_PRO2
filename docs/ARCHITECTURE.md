# PropertyDesk — Architecture

## Runtime Adaptation (Windows Application Control)

On Windows PCs with Application Control blocking unsigned `.exe` and `.node` binaries (`electron.exe`, `rolldown-binding`), PropertyDesk runs using signed, sanctioned tools already permitted on the machine:

1. **Local Backend (`server/` running in signed `node.exe`)**: Binds strictly to `127.0.0.1` (offline, localhost-only), validates every request with **Zod**, enforces security headers & same-origin checks, and will host `node:sqlite`, `node:crypto` (`argon2id` + AES-256-GCM), calculation engine, document generation, and verified backups.
2. **Desktop App Window (`msedge.exe --app=http://127.0.0.1:43110`)**: Renders the React + TypeScript + Tailwind UI cleanly without browser tabs or address bar, using locally bundled `@fontsource/noto-sans` and `@fontsource/noto-sans-devanagari` fonts.
3. **Pure-JS/WASM Build & Test Pipeline**: Uses `tailwindcss` v3 pure-JS CLI, `esbuild-wasm`, `tsc`, and `node --test`.
4. **Electron Target Preserved (`electron/`)**: The hardened Electron main/preload wrapper remains intact in `electron/` and shares the same React UI (`src/lib/apiClient.ts`) and shared contracts (`shared/`) for future packaging on a signed build environment.
