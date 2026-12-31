# Changelog Fixes — MSPLowCodeStudio

Targeted fixes applied from the Windows installation log investigation (no structural refactor).

---

## 1. npm Dependency Conflict (`ERESOLVE`) at Step 5/6
- **Symptom**: `npm install` failed with `ERESOLVE` because `vite@8.4.6` declares optional peer `esbuild@^0.27.0 || ^0.28.0` while `package.json` pinned `"esbuild": "^0.25.0"`. With no `package-lock.json` present, `install.ps1:551` and `install.sh:698` fell back to `npm install` instead of `npm ci`.
- **Changes**:
  - `package.json` (line 36): updated `"esbuild": "^0.25.0"` → `"esbuild": "^0.28.0"`.
  - Generated `package-lock.json` (550,994 bytes) via `npm install` + `npm install --package-lock-only` so `install.ps1` and `install.sh` automatically use `npm ci` without `--legacy-peer-deps`.
- **Verification (Linux container)**:
  - `npm install`: exited `0` (`added 14 packages, changed 1 package, and audited 188 packages`, `found 0 vulnerabilities`).
  - `npm ci --dry-run`: initially flagged an extraneous `ms@2.1.3` entry left from prior `bun` install; resolved cleanly after `rm -f package-lock.json && npm install --package-lock-only`. Second `npm ci --dry-run` exited `0` (`removed 1 package`, `found 0 vulnerabilities`).
  - Installed versions confirmed: `vite: 8.4.6`, `esbuild: 0.28.2`, `package-lock.json: true`.

---

## 2. Wrong TI MSPM0 SDK Startup Filename in 3 Locations
- **Symptom**: False warning `SDK missing startup_mspm0g3507_ticlang.c` against valid TI MSPM0 SDK `2.11.00.07`, and `server/toolchain.ts` silently omitted the startup C file during firmware builds.
- **Root Cause**: TI MSPM0 SDK `2.11.00.07` ships the startup source per family (`startup_mspm0g350x_ticlang.c`), whereas the linker script (`mspm0g3507.cmd`) is per part.
- **Changes** (check `startup_mspm0g3507_ticlang.c` first, fallback to `startup_mspm0g350x_ticlang.c`):
  1. `install.ps1` (`Test-SdkDirectory`): checks part-specific then family-specific startup file; logs `[TRACE] SDK startup source: <file>` when found and only warns if neither exists.
  2. `install.sh` (`validate_sdk_dir`): same fallback and logging behavior.
  3. `server/toolchain.ts` (`startupCandidate = firstExisting([...])`): added `startup_mspm0g350x_ticlang.c` as the second candidate.
  - Rebuilt `dist-server/server.mjs` via `compile_applet` (`npm run build`) rather than hand-editing the bundle.
- **Verification (Linux container)**:
  - Mock SDK test running `validate_sdk_dir` from `install.sh`:
    - `g350x` only → `[TRACE] SDK startup source: startup_mspm0g350x_ticlang.c` (no warning)
    - `g3507` only → `[TRACE] SDK startup source: startup_mspm0g3507_ticlang.c` (no warning)
    - neither → `[WARN ] SDK at ... is missing startup_mspm0g3507_ticlang.c and fallback startup_mspm0g350x_ticlang.c.`
  - Confirmed rebuilt `dist-server/server.mjs` (lines 4295–4296) includes both `startup_mspm0g3507_ticlang.c` and `startup_mspm0g350x_ticlang.c`.

---

## 3. Fragile `tiarmclang --version` Check at Step 2/6
- **Symptom**: `tiarmclang.exe failed --version check ...: Exit code -1` without stderr details or retry (commonly triggered by Windows Defender scanning a newly executed large binary).
- **Changes**:
  - `install.ps1` (`Test-CcsDirectory`):
    - Replaced `& $tiarmclang --version 2>&1` with `System.Diagnostics.Process` capturing stdout and stderr separately (`UseShellExecute = $false`, `CreateNoWindow = $true`, 15 s timeout, PowerShell 5.1 + `Set-StrictMode -Version Latest` compatible).
    - Added 1 retry after 3 seconds on launch error, timeout, or exit code `-1`.
    - Distinguished start/antivirus failure (`"tiarmclang.exe gagal start — kemungkinan diblok antivirus/Windows; izinkan di Windows Security lalu ulangi"`) from non-zero compiler exit codes, logging captured stderr/stdout details.
  - `install.sh` (`validate_ccs_dir`): mirrored separate stdout/stderr capture (temp files cleaned immediately), 1 retry after 3 seconds, and explicit exit code + stderr logging.
- **Verification (Linux container)**:
  - `bash -n install.sh`: `OK` (exit `0`).
  - `install.ps1` delimiter check (`braces=0, parens=0`). `pwsh` is not installed in this Linux container.

---

## Build & Type Check Results (Linux Container)
- `compile_applet` (`npm run build`): succeeded (`dist/` & `dist-server/server.mjs` rebuilt).
- `lint_applet` (`tsc --noEmit`): succeeded with 0 errors.

## Pending Windows End-to-End Verification
- Windows PowerShell (`pwsh`), `C:\ti\ccs2100\ccs`, `C:\ti\mspm0_sdk_2_11_00_07`, and Windows Defender are not available inside this Linux container.
- Re-run on Windows after pulling/syncing these changes:
  ```powershell
  .\install.ps1 -CcsPath "C:\ti\ccs2100\ccs" -SdkPath "C:\ti\mspm0_sdk_2_11_00_07"
  ```
  Confirm steps `1/6` through `6/6` succeed without `ERESOLVE`, without the false `startup_mspm0g3507_ticlang.c` warning, and that `tiarmclang.exe --version` succeeds (or logs a clear Windows Security / stderr message if blocked).
