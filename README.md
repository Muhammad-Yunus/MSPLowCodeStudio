<div align="center">

# MSP Low Code Studio

**Visual schematic-to-DriverLib embedded IDE for the WeAct Studio MSPM0G3507SRHB**

Design hardware signal chains on a 16 px dot-grid canvas, validate pinmux & electrical DRC rules in real time, and generate 1:1 compilable **TI MSPM0 SDK DriverLib C** & **SysConfig** projects backed by your local **Code Composer Studio 21.0.0** toolchain.

![Target](https://img.shields.io/badge/Target-MSPM0G3507SRHB%20(80%20MHz)-0969da?style=flat-square&logo=arm&logoColor=white)
![Core](https://img.shields.io/badge/Core-Arm%20Cortex--M0%2B-1f2328?style=flat-square)
![React](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Backend-Express%20%2B%20WS-24292f?style=flat-square&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/DB-SQLite%20%2B%20Drizzle%20ORM-003b57?style=flat-square&logo=sqlite&logoColor=white)
![Toolchain](https://img.shields.io/badge/Toolchain-CCS%2021.0.0%20%2F%20tiarmclang-cf222e?style=flat-square)
![License](https://img.shields.io/badge/License-Apache--2.0-1a7f37?style=flat-square)

</div>

---

## Screenshots

### Split View — Schematic, File Explorer, Live DriverLib C & Board Planner
![Split View with Component Catalog, 16px Schematic Canvas, File Explorer, Live C Preview, Board View, and Live Telemetry](docs/split-view.png)

### Node View — Electrical DRC & Peripheral Properties Inspector
![Node View with orthogonal wiring and ADC12 Properties Inspector](docs/node-view-properties.png)

### Built-in Preset Library — `File → Examples`
![File > Examples submenu showing categorized MSPM0G3507 preset projects](docs/examples-menu.png)

---

## Highlights

- **Deterministic 1:1 Code Generation** — Every block, parameter, and orthogonal wire regenerates clean, compilable `ti_msp_dl_config.h`, `ti_msp_dl_config.c`, `main.c`, and `project.syscfg` with exact `IOMUX_PINCMx_PF_*` mappings and clock-tree dividers (`80 MHz MCLK / 40 MHz ULPCLK`).
- **Real Electrical & Pinmux DRC** — Blocks cross-domain shorts, `OUT → OUT` / `IN → IN` errors, multi-driver contention, duplicate physical `PA*` pins, duplicate peripheral instances, and mismatched pinmux functions live on the canvas and before every build.
- **39-Block Component Catalog** — Pins & Ports (including UART RX and CAN-FD TX/RX), Analog (`ADC12`, `OPA/PGA`, `DAC12`, `COMP`, `Vref`, `Vss`), Clock & Timers (`SYSPLL/SYSOSC`, `TIMG`, `TIMA/PWM`, `SysTick`, `DMA`, `RTC`), Digital Logic, Filter & DSP (`Biquad/EMA/Moving Avg`, `MATHACL`, `PID`), Communication (`UART`, `I2C`, `SPI`, `CAN-FD`), and Code & Control (`ISR`, `Task`, `Delay`, `Custom C`).
- **20 Verified Preset Examples** — Load directly from **File → Examples**, ranging from Blink LED, Button & LED, Print Serial, Read ADC, and PWM Dimming to I2C, SPI, CAN-FD, DMA ADC Capture, RTC Alarm, DC Motor H-Bridge Dual PWM + Overcurrent Fault, Closed-Loop PID + `MATHACL`, and a full Industrial I/O Node.
- **Interactive WeAct Studio MSPM0G3507 Board View** — Zoomable/pannable real board layout with active pin overlays, conflict indicators, and click-to-select sync with the schematic.
- **Real Local Toolchain & Serial Monitor** — Shells out directly via `child_process.spawn(..., { shell: false })` to installed `sysconfig_cli`, `tiarmclang`, `JLinkExe`, `openocd`, `DSLite`, or UART BSL, with WebSocket log streaming and Web Serial / OS COM port monitoring in **Live Telemetry**.
- **Zero Fake Data & Zero Browser Storage** — No `localStorage`, no `IndexedDB`, and no simulated builds or telemetry. All state persists in SQLite via Drizzle ORM and real project files on disk.

---

## Project Structure

```text
msp-low-code-studio/
├── docs/                           # Documentation screenshots & media
│   ├── examples-menu.png
│   ├── node-view-properties.png
│   └── split-view.png
├── server/                         # Node.js backend modules
│   ├── db/
│   │   ├── index.ts                # SQLite (better-sqlite3) & Drizzle bootstrap
│   │   └── schema.ts               # settings, projects, schematics, pin_assignments, build_history
│   ├── toolchain.ts                # Real CLI wrappers (sysconfig_cli, tiarmclang, J-Link, OpenOCD, DSLite, BSL)
│   └── workspace.ts                # Confined project file I/O on disk
├── shared/                         # Single source of truth shared by frontend & backend
│   ├── catalog.ts                  # 39-component catalog (16px grid-aligned) & starter schematic
│   ├── drc.ts                      # Electrical, direction, domain, pinmux & parameter DRC engine
│   ├── examples.ts                 # 20 verified preset schematics across 5 categories
│   ├── generator.ts                # 1:1 MSPM0 DriverLib C (.h/.c), main.c & .syscfg generator
│   ├── pinmux.ts                   # TI MSPM0G3507SRHB IOMUX_PINCM & PF macro database
│   └── types.ts                    # Shared TypeScript contracts
├── src/                            # React 19 + Vite frontend
│   ├── components/
│   │   ├── BoardView.tsx           # Interactive WeAct Studio MSPM0G3507SRHB pin planner
│   │   ├── CodePreviewPanel.tsx    # Explorer sidebar + live/disk code viewer
│   │   ├── LiveTelemetryPanel.tsx  # Web Serial API + OS COM port monitor & send bar
│   │   ├── ProjectModal.tsx        # Create / switch / delete projects
│   │   ├── PropertiesPanel.tsx     # Context-sensitive block/wire inspector + smart pinmux dropdowns
│   │   ├── SchematicBlockSvg.tsx   # Crisp CAD block symbols & compatibility-colored ports
│   │   ├── SchematicCanvas.tsx     # 16px dot-grid canvas, orthogonal routing, pan/zoom & minimap
│   │   └── SettingsModal.tsx       # Toolchain paths, probe selection & SWD clock config
│   ├── lib/
│   │   └── api.ts                  # REST client & WebSocket /ws/logs connector
│   ├── App.tsx                     # Main desktop IDE shell & menu bar
│   ├── index.css                   # Tailwind CSS v4 entry
│   └── main.tsx                    # React entry point
├── data/                           # Local SQLite database (runtime)
├── server.ts                       # Express REST API, WebSocket server & Vite middleware
├── install.sh                      # Linux installer & strict CCS >= 21.0.0 verifier
├── install.ps1                     # Windows PowerShell installer & strict CCS >= 21.0.0 verifier
├── vite.config.ts                  # Vite configuration
├── tsconfig.json                   # TypeScript configuration
└── package.json                    # Scripts & dependencies
```

---

## App System Architecture

```mermaid
flowchart LR
    subgraph UI["Frontend (React 19 + Vite + Tailwind v4)"]
        Canvas["Schematic Canvas\n(16px Grid + Orthogonal Wires)"]
        Catalog["Component Catalog\n& File > Examples (20)"]
        CodeUI["File Explorer &\nLive Code Preview"]
        Board["WeAct Board View\n& Properties Inspector"]
        Serial["Live Telemetry\n(Web Serial API)"]
    end

    subgraph Shared["Shared Deterministic Core (shared/)"]
        PinMux["pinmux.ts\n(IOMUX_PINCM / PF)"]
        DRC["drc.ts\n(Electrical & Pin DRC)"]
        Gen["generator.ts\n(DriverLib C + SysConfig)"]
    end

    subgraph Server["Local Backend (Express + WebSocket)"]
        API["REST API (/api/*)"]
        WS["WebSocket (/ws/logs)"]
        DB[("SQLite\n(Drizzle ORM)")]
        FS[("Disk Workspace\n(.c / .h / .syscfg / .json)")]
        CLI["toolchain.ts\n(child_process.spawn)"]
    end

    subgraph Host["Host Machine Hardware & Toolchain"]
        CCS["CCS 21.0.0 / tiarmclang\n& MSPM0 SDK"]
        SysCfg["sysconfig_cli"]
        Probe["J-Link / OpenOCD /\nXDS110 / UART BSL"]
        MCU["WeAct Studio\nMSPM0G3507SRHB"]
    end

    Catalog --> Canvas
    Canvas <--> Shared
    Shared --> CodeUI
    Shared --> Board
    Canvas <-->|"PUT /schematic"| API
    API <--> DB
    API <--> FS
    API -->|"Pre-build DRC"| DRC
    API --> CLI
    CLI --> CCS
    CLI --> SysCfg
    CLI --> Probe
    Probe --> MCU
    MCU <-->|"UART / USB Serial"| Serial
    CLI -->|"stdout / stderr"| WS
    WS --> UI
```

### Core Backend API Surface

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` / `PUT` | `/api/settings` | Read / update toolchain paths, workspace directory, and probe settings |
| `POST` | `/api/settings/detect-toolchain` | Auto-scan host machine for CCS 21.0.0, `tiarmclang`, `sysconfig_cli`, SDK, and probes |
| `GET` / `POST` / `DELETE` | `/api/projects`, `/api/projects/:id` | Manage persistent projects in SQLite and workspace folders on disk |
| `PUT` | `/api/projects/:id/schematic` | Save graph to SQLite and regenerate `.c`, `.h`, `.syscfg`, and `schematic.mlc.json` |
| `GET` | `/api/projects/:id/files`, `/api/projects/:id/file` | Browse real generated and built files in the Code Explorer |
| `POST` | `/api/projects/:id/validate-pins` | Execute `sysconfig_cli` pin constraint validation |
| `POST` | `/api/projects/:id/build` | Run DRC gate and compile firmware via `tiarmclang` (+ `tiarmobjcopy` `.hex`) |
| `POST` | `/api/projects/:id/flash` | Flash firmware binary via configured probe (`JLinkExe`, `openocd`, `DSLite`, UART BSL) |
| `GET` | `/api/serial/ports` | Enumerate available host OS serial devices |
| `WS` | `/ws/logs` | Stream live build, validation, and flashing output |

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **UI Framework** | React 19, TypeScript, Lucide Icons |
| **Styling** | Tailwind CSS v4 (sharp light engineering CAD aesthetic) |
| **Build Tooling** | Vite 8, esbuild, `tsx` |
| **Backend Server** | Node.js, Express 4, `ws` (WebSocket), Zod validation |
| **Persistence** | SQLite (`better-sqlite3`) + Drizzle ORM, on-disk workspace files |
| **Embedded Target** | TI WeAct Studio MSPM0G3507SRHB (Arm Cortex-M0+, 80 MHz, 128 KB Flash, 32 KB SRAM) |
| **Native Toolchain** | Code Composer Studio 21.0.0 (`tiarmclang`), TI SysConfig (`sysconfig_cli`), MSPM0 SDK DriverLib |
| **Flashing Probes** | SEGGER J-Link, OpenOCD (CMSIS-DAP / ST-Link), TI XDS110 (`DSLite`), UART BSL |

---

## How to Build & Install

### Required & Optional Toolchain Dependencies

| Dependency | Requirement | Verification | Purpose |
| :--- | :--- | :--- | :--- |
| **Node.js & npm** | `>= 20.x` (22 LTS recommended) | Required | Runs the local Express backend, Vite frontend, and build tooling |
| **Code Composer Studio (CCS)** | `>= 21.0.0` | Required (exact path) | Host toolchain suite; version is verified strictly from CCS metadata |
| **TI Arm Clang (`tiarmclang` / `tiarmobjcopy`)** | Bundled inside CCS (`tools/compiler/ti-cgt-armllvm*/bin/`) | Required (CCS-owned only) | Compiles MSPM0 DriverLib C firmware and generates `.hex` images |
| **TI SysConfig (`sysconfig_cli`)** | Bundled inside CCS (`utils/sysconfig_*/`) | Verified inside CCS | Pinmux constraint validation and `.syscfg` checks |
| **TI DSLite (`DSLite`)** | Bundled inside CCS (`ccs_base/DebugServer/bin/`) | Verified inside CCS | TI XDS110 debug probe flashing |
| **TI MSPM0 SDK** | Latest (`driverlib.h`, startup & linker script) | Checked & configurable | MSPM0G3507 DriverLib headers, `startup_mspm0g3507_ticlang.c`, `mspm0g3507.cmd` |
| **SEGGER J-Link / OpenOCD** | `JLinkExe` / `JLink.exe` or `openocd` | Optional | Alternative SWD hardware flashing probes |

> **Strict Toolchain Isolation:** Both installer scripts only accept `tiarmclang`, `tiarmobjcopy`, `sysconfig_cli`, and `DSLite` located **inside your verified CCS >= 21.0.0 directory**. Unrelated binaries found elsewhere on system `PATH` are ignored.

---

### Option A: Clean Automated Install (Recommended)

Both scripts run the same 6-step setup and verification pipeline:
1. Verify host OS, **Node.js >= 20**, and **npm**.
2. Scan standard TI directories for **CCS >= 21.0.0** and confirm its bundled internal tools (`tiarmclang`, `tiarmobjcopy`, `sysconfig_cli`, `DSLite`).
3. If CCS >= 21.0.0 is not found, interactively prompt you to **(1)** enter a custom CCS path, **(2)** open the [official TI CCS download page](https://www.ti.com/tool/CCSTUDIO) (or run a downloaded official TI installer), or **(3)** abort cleanly.
4. Detect and verify **TI MSPM0 SDK** (`source/ti/driverlib/driverlib.h`, startup file, and linker script) and optional probes (**J-Link** / **OpenOCD**).
5. Create `.env` from `.env.example` (if missing), install npm dependencies (`npm ci` / `npm install`), run type-checking (`npm run lint`) and production build (`npm run build`), and persist exact verified paths into SQLite (`data/msp_low_code_studio.db`).
6. Print a verification summary and write the full timestamped trace log to **`logs/install-<os>-<timestamp>.log`**.

#### Linux (`install.sh`)

```bash
chmod +x install.sh
./install.sh
```

Examples:
```bash
# Custom CCS and MSPM0 SDK paths
./install.sh --ccs-path /opt/ti/ccs2100 --sdk-path /opt/ti/mspm0_sdk_2_03_00_07

# Non-interactive check without building the app
./install.sh --non-interactive --skip-build --ccs-path ~/ti/ccs2100
```

| Flag | Description |
| :--- | :--- |
| `--ccs-path <dir>` | Explicit Code Composer Studio root directory (must be `>= 21.0.0`) |
| `--sdk-path <dir>` | Explicit TI MSPM0 SDK root directory |
| `--workspace-dir <dir>` | External project workspace directory outside the app folder (default: `~/MSP Low-Code Studio Workspace`) |
| `--skip-build` | Skip `npm run lint` and `npm run build` |
| `--non-interactive` | Exit with an error instead of prompting when CCS is missing |
| `--log-file <file>` | Custom trace log output path (default: `logs/install-linux-<ts>.log`) |
| `--no-color` | Disable ANSI colors in terminal output |
| `-h`, `--help` | Show CLI usage help |

#### Windows PowerShell (`install.ps1`)

```powershell
.\install.ps1
```

Examples:
```powershell
# Custom CCS and MSPM0 SDK paths
.\install.ps1 -CcsPath "C:\ti\ccs2100" -SdkPath "C:\ti\mspm0_sdk_2_03_00_07"

# Non-interactive check without building the app
.\install.ps1 -NonInteractive -SkipBuild -CcsPath "C:\ti\ccs2100"
```

| Parameter | Description |
| :--- | :--- |
| `-CcsPath <dir>` | Explicit Code Composer Studio root directory (must be `>= 21.0.0`) |
| `-SdkPath <dir>` | Explicit TI MSPM0 SDK root directory |
| `-WorkspaceDir <dir>` | External project workspace directory outside the app folder (default: `%USERPROFILE%\MSP Low-Code Studio Workspace`) |
| `-SkipBuild` | Skip `npm run lint` and `npm run build` |
| `-NonInteractive` | Exit with an error instead of prompting when CCS is missing |
| `-LogFile <file>` | Custom trace log output path (default: `logs\install-windows-<ts>.log`) |

> **Trace Logs & Troubleshooting:** If any step fails, open the matching timestamped log file in `logs/install-*.log` (automatically ignored by Git) to see the exact failing step, command, and exit code.

---

### Option B: Manual Setup

If you prefer setting up the app manually without running the installer scripts:

```bash
npm install
cp .env.example .env    # No secrets required for local embedded IDE usage
npm run lint            # TypeScript check (tsc --noEmit)
npm run build           # Builds frontend to dist/ and backend to dist-server/server.mjs
```

Run in development mode (`http://localhost:3000`):

```bash
npm run dev
```

Clean build artifacts:

```bash
npm run clean
```

---

## How to Deploy

Because **MSP Low Code Studio** interacts directly with local CLI compilers and USB debug probes, the recommended deployment model is **local workstation hosting**:

### Local Production Run

```bash
npm install
npm run build
npm start        # Runs: node dist-server/server.mjs on port 3000
```

### Post-Start Configuration

1. Open **Settings** (gear icon in the toolbar) or **Tools → Auto-Detect Toolchain**.
2. Verify detected paths for **CCS 21.0.0**, **MSPM0 SDK**, **SysConfig**, and your **Workspace Directory**.
3. Select your hardware probe (`J-Link SWD`, `OpenOCD`, `XDS110`, or `UART BSL`) and SWD clock speed.
4. Load any starter circuit from **File → Examples**, inspect generated DriverLib code in **Split** or **Code** view, then run **Build** and **Load & Flash**.

### Removing `public/assets/aistudio/` from a Git Remote

`public/assets/aistudio/` is now listed in `.gitignore`. If the folder was previously committed and pushed to your remote repository, untrack it **without deleting your local files**:

```bash
git rm -r --cached public/assets/aistudio
git commit -m "chore: ignore and untrack public/assets/aistudio"
git push
```

*(Note: Keep the local board image file in `public/assets/aistudio/` on your machine so the interactive WeAct Studio MSPM0G3507 Board View continues to load it locally.)*
