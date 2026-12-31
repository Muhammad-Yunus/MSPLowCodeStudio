#!/usr/bin/env bash
# ==============================================================================
# MSP Low Code Studio — Linux Installation & Toolchain Verification Script
# Target MCU: WeAct Studio MSPM0G3507SRHB (Arm Cortex-M0+, 80 MHz)
# Requires:   Node.js >= 20, Code Composer Studio (CCS) >= 21.0.0 (exact paths)
# ==============================================================================

set -Eeuo pipefail
IFS=$'\n\t'

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
LOG_DIR="${SCRIPT_DIR}/logs"
TIMESTAMP="$(date '+%Y%m%d-%H%M%S')"
LOG_FILE="${LOG_DIR}/install-linux-${TIMESTAMP}.log"

MIN_NODE_MAJOR=20
MIN_CCS_VERSION="21.0.0"
TI_CCS_URL="https://www.ti.com/tool/CCSTUDIO"
TI_SDK_URL="https://www.ti.com/tool/MSPM0-SDK"

# CLI flags / overrides
OPT_CCS_PATH=""
OPT_SDK_PATH=""
OPT_WORKSPACE_DIR=""
OPT_SKIP_BUILD=0
OPT_NON_INTERACTIVE=0

# Resolved exact verified paths (strictly owned by CCS for CCS tools)
RESOLVED_WORKSPACE_DIR=""
RESOLVED_CCS_ROOT=""
RESOLVED_CCS_VERSION=""
RESOLVED_CCS_SUBDIR=""
RESOLVED_TIARMCLANG=""
RESOLVED_TIARMCLANG_VER=""
RESOLVED_TIARMOBJCOPY=""
RESOLVED_SYSCONFIG_CLI=""
RESOLVED_SYSCONFIG_VER=""
RESOLVED_DSLITE=""
RESOLVED_SDK_PATH=""
RESOLVED_SDK_VER=""
RESOLVED_JLINK=""
RESOLVED_OPENOCD=""
CURRENT_STEP="Initialization"

# Colors (disabled when piped or --no-color)
if [[ -t 1 && "${NO_COLOR:-}" == "" ]]; then
  C_RESET="\033[0m"
  C_INFO="\033[36m"
  C_STEP="\033[1;34m"
  C_OK="\033[1;32m"
  C_WARN="\033[1;33m"
  C_ERR="\033[1;31m"
  C_DIM="\033[2m"
else
  C_RESET="" C_INFO="" C_STEP="" C_OK="" C_WARN="" C_ERR="" C_DIM=""
fi

# Defer creating the log file until a log line is actually written so --help leaves no stray file.

# ------------------------------------------------------------------------------
# Structured Logging Helpers
# ------------------------------------------------------------------------------
_log_write() {
  local level="$1"
  local color="$2"
  shift 2
  local msg="$*"
  local ts
  ts="$(date '+%Y-%m-%d %H:%M:%S')"
  mkdir -p -- "$(dirname -- "${LOG_FILE}")"
  printf '[%s] [%-5s] [%s] %s\n' "${ts}" "${level}" "${CURRENT_STEP}" "${msg}" >> "${LOG_FILE}"
  if [[ "${level}" == "ERROR" ]]; then
    printf '%b[%s] [%-5s]%b %s\n' "${color}" "${ts}" "${level}" "${C_RESET}" "${msg}" >&2
  elif [[ "${level}" == "TRACE" ]]; then
    # TRACE goes to log file only to keep terminal crisp
    :
  else
    printf '%b[%s] [%-5s]%b %s\n' "${color}" "${ts}" "${level}" "${C_RESET}" "${msg}"
  fi
}

log_info()  { _log_write "INFO"  "${C_INFO}"  "$@"; }
log_ok()    { _log_write "OK"    "${C_OK}"    "$@"; }
log_warn()  { _log_write "WARN"  "${C_WARN}"  "$@"; }
log_error() { _log_write "ERROR" "${C_ERR}"   "$@"; }
log_trace() { _log_write "TRACE" "${C_DIM}"   "$@"; }

log_step() {
  CURRENT_STEP="$1"
  local ts
  ts="$(date '+%Y-%m-%d %H:%M:%S')"
  mkdir -p -- "$(dirname -- "${LOG_FILE}")"
  printf '\n[%s] [STEP ] === %s ===\n' "${ts}" "${CURRENT_STEP}" >> "${LOG_FILE}"
  printf '\n%b==> %s%b\n' "${C_STEP}" "${CURRENT_STEP}" "${C_RESET}"
}

on_error() {
  local exit_code=$?
  local line_no="${BASH_LINENO[0]:-unknown}"
  local cmd="${BASH_COMMAND:-unknown}"
  log_error "Installation failed at step '${CURRENT_STEP}' (line ${line_no}, exit code ${exit_code})."
  log_error "Failing command: ${cmd}"
  log_error "Inspect full trace log at: ${LOG_FILE}"
  exit "${exit_code}"
}
trap on_error ERR

run_logged() {
  log_trace "EXEC: $*"
  local rc=0
  "$@" > >(while IFS= read -r line; do
    printf '[%s] [CMD  ] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "${line}" >> "${LOG_FILE}"
    printf '  %b%s%b\n' "${C_DIM}" "${line}" "${C_RESET}"
  done) 2> >(while IFS= read -r line; do
    printf '[%s] [CMD-E] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "${line}" >> "${LOG_FILE}"
    printf '  %b%s%b\n' "${C_WARN}" "${line}" "${C_RESET}" >&2
  done) || rc=$?
  log_trace "EXIT CODE: ${rc}"
  return "${rc}"
}

usage() {
  cat <<EOF
MSP Low Code Studio — Linux Installer

Usage: ./install.sh [options]

Options:
  --ccs-path <dir>       Explicit Code Composer Studio root path (must be >= ${MIN_CCS_VERSION})
  --sdk-path <dir>       Explicit TI MSPM0 SDK root path
  --workspace-dir <dir>  External project workspace dir (outside app folder; default: ~/MSP Low-Code Studio Workspace)
  --skip-build           Skip npm run lint and npm run build
  --non-interactive      Fail instead of prompting when required toolchain is missing
  --log-file <file>      Custom log file path (default: logs/install-linux-<ts>.log)
  --no-color             Disable ANSI colors in terminal output
  -h, --help             Show this help message
EOF
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --ccs-path)
        [[ $# -ge 2 ]] || { log_error "--ccs-path requires a directory argument"; exit 2; }
        OPT_CCS_PATH="$2"
        shift 2
        ;;
      --sdk-path)
        [[ $# -ge 2 ]] || { log_error "--sdk-path requires a directory argument"; exit 2; }
        OPT_SDK_PATH="$2"
        shift 2
        ;;
      --workspace-dir)
        [[ $# -ge 2 ]] || { log_error "--workspace-dir requires a directory argument"; exit 2; }
        OPT_WORKSPACE_DIR="$2"
        shift 2
        ;;
      --skip-build)
        OPT_SKIP_BUILD=1
        shift
        ;;
      --non-interactive)
        OPT_NON_INTERACTIVE=1
        shift
        ;;
      --log-file)
        [[ $# -ge 2 ]] || { log_error "--log-file requires a path argument"; exit 2; }
        LOG_FILE="$2"
        mkdir -p -- "$(dirname -- "${LOG_FILE}")"
        touch -- "${LOG_FILE}"
        shift 2
        ;;
      --no-color)
        C_RESET="" C_INFO="" C_STEP="" C_OK="" C_WARN="" C_ERR="" C_DIM=""
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        log_error "Unknown option: $1"
        usage >&2
        exit 2
        ;;
    esac
  done
}

# ------------------------------------------------------------------------------
# Safe Helpers (no eval, safe path expansion & semver comparison)
# ------------------------------------------------------------------------------
expand_user_path() {
  local raw="$1"
  # Strip leading/trailing whitespace & surrounding quotes safely
  raw="${raw#"${raw%%[![:space:]]*}"}"
  raw="${raw%"${raw##*[![:space:]]}"}"
  if [[ ( "${raw}" == \"*\" ) || ( "${raw}" == \'*\' ) ]]; then
    raw="${raw:1:${#raw}-2}"
  fi
  if [[ "${raw}" == "~" ]]; then
    raw="${HOME}"
  elif [[ "${raw}" == "~/"* ]]; then
    raw="${HOME}/${raw:2}"
  fi
  printf '%s' "${raw}"
}

has_control_chars() {
  local s="$1"
  local LC_ALL=C
  [[ "${s}" == *$'\r'* || "${s}" == *$'\n'* || "${s}" == *$'\t'* ]]
}

# Returns 0 if version $1 >= $2 (numeric dot-separated comparison, e.g. 21.0.0)
version_gte() {
  local v1="$1" v2="$2"
  local -a a b
  IFS='.' read -r -a a <<< "${v1%%[^0-9.]*}"
  IFS='.' read -r -a b <<< "${v2%%[^0-9.]*}"
  local i n1 n2
  for i in 0 1 2; do
    n1="${a[i]:-0}"
    n2="${b[i]:-0}"
    [[ "${n1}" =~ ^[0-9]+$ ]] || n1=0
    [[ "${n2}" =~ ^[0-9]+$ ]] || n2=0
    if (( 10#${n1} > 10#${n2} )); then return 0; fi
    if (( 10#${n1} < 10#${n2} )); then return 1; fi
  done
  return 0
}

# ------------------------------------------------------------------------------
# Step 1: Host & Node.js / npm Checks
# ------------------------------------------------------------------------------
check_system_and_node() {
  log_step "1/6 Host Environment & Node.js Verification"
  log_info "Log file: ${LOG_FILE}"
  log_info "OS: $(uname -s) $(uname -r) ($(uname -m))"
  log_info "Workspace: ${SCRIPT_DIR}"

  if [[ "$(uname -s)" != "Linux" ]]; then
    log_warn "This script targets Linux (detected: $(uname -s)). Proceeding with POSIX checks."
  fi

  if ! command -v node >/dev/null 2>&1; then
    log_error "Node.js is not installed. Node.js >= ${MIN_NODE_MAJOR}.x is required."
    if [[ "${OPT_NON_INTERACTIVE}" -eq 0 ]]; then
      log_info "Install Node.js 22 LTS from https://nodejs.org or via your package manager (apt/dnf/pacman/nvm)."
    fi
    return 1
  fi

  local node_bin node_ver node_major
  node_bin="$(command -v node)"
  node_ver="$(node -v | sed 's/^v//')"
  node_major="${node_ver%%.*}"
  log_trace "node binary=${node_bin}, version=${node_ver}"

  if ! [[ "${node_major}" =~ ^[0-9]+$ ]] || (( 10#${node_major} < MIN_NODE_MAJOR )); then
    log_error "Node.js v${node_ver} found at ${node_bin}, but >= ${MIN_NODE_MAJOR}.x is required."
    return 1
  fi
  log_ok "Node.js v${node_ver} (${node_bin})"

  if ! command -v npm >/dev/null 2>&1; then
    log_error "npm was not found in PATH."
    return 1
  fi
  log_ok "npm v$(npm -v) ($(command -v npm))"
}

# ------------------------------------------------------------------------------
# Step 2: Strict CCS >= 21.0.0 Discovery & Internal Toolchain Inspection
# IMPORTANT: Only inspects binaries strictly INSIDE the CCS directory tree.
# ------------------------------------------------------------------------------
detect_ccs_version() {
  local ccs_root="$1"
  local ccs_sub="$2"
  local ver=""

  # 1. Check CCS metadata / .eclipseproduct (most authoritative for CCS 20/21+)
  local candidates=(
    "${ccs_sub}/eclipse/.eclipseproduct"
    "${ccs_root}/.eclipseproduct"
    "${ccs_sub}/ccs_base/common/ide/ccs_version.txt"
    "${ccs_sub}/theia/.ccsproduct"
  )
  local f
  for f in "${candidates[@]}"; do
    if [[ -f "${f}" ]]; then
      ver="$(grep -Eo 'version[[:space:]]*=[[:space:]]*[0-9]+\.[0-9]+(\.[0-9]+)?' "${f}" 2>/dev/null | head -n1 | grep -Eo '[0-9]+\.[0-9]+(\.[0-9]+)?' || true)"
      if [[ -z "${ver}" ]]; then
        ver="$(grep -Eo '[0-9]+\.[0-9]+\.[0-9]+' "${f}" 2>/dev/null | head -n1 || true)"
      fi
      if [[ -n "${ver}" ]]; then
        log_trace "CCS version ${ver} read from ${f}"
        printf '%s' "${ver}"
        return 0
      fi
    fi
  done

  # 2. Check uninstall manifest / features folder
  local uninstall_file="${ccs_root}/uninstall_ccs.dat"
  if [[ -f "${uninstall_file}" ]] && command -v strings >/dev/null 2>&1; then
    ver="$(strings "${uninstall_file}" 2>/dev/null | grep -Eo '2[0-9]\.[0-9]+\.[0-9]+' | head -n1 || true)"
    if [[ -n "${ver}" ]]; then
      log_trace "CCS version ${ver} extracted from ${uninstall_file}"
      printf '%s' "${ver}"
      return 0
    fi
  fi

  # 3. Check directory name pattern (e.g., ccs2100, ccs21.0.0, ccs_21.0.1)
  local base
  base="$(basename -- "${ccs_root}")"
  if [[ "${base}" =~ ^ccs[_-]?([0-9]{2})\.([0-9]+)\.([0-9]+) ]]; then
    printf '%s.%s.%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"
    return 0
  elif [[ "${base}" =~ ^ccs([0-9]{2})([0-9])([0-9]) ]]; then
    printf '%s.%s.%s' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}"
    return 0
  elif [[ "${base}" =~ ^ccs([0-9]{2})([0-9]{2}) ]]; then
    printf '%s.%s.0' "${BASH_REMATCH[1]}" "$((10#${BASH_REMATCH[2]}))"
    return 0
  fi

  printf ''
}

# Strictly verifies a candidate CCS directory and sets RESOLVED_* variables on success.
validate_ccs_dir() {
  local raw_dir="$1"
  local dir
  dir="$(expand_user_path "${raw_dir}")"

  if [[ -z "${dir}" ]] || has_control_chars "${dir}"; then
    log_warn "Rejected invalid CCS path input."
    return 1
  fi
  if [[ ! -d "${dir}" ]]; then
    log_trace "CCS candidate does not exist: ${dir}"
    return 1
  fi
  dir="$(cd -- "${dir}" && pwd -P)"
  log_trace "Inspecting CCS candidate: ${dir}"

  # Support both outer wrapper (<root>/ccs/ccs_base) and direct layout (<root>/ccs_base)
  local ccs_root="" ccs_sub=""
  if [[ -d "${dir}/ccs/ccs_base" || -d "${dir}/ccs/tools/compiler" ]]; then
    ccs_root="${dir}"
    ccs_sub="${dir}/ccs"
  elif [[ -d "${dir}/ccs_base" || -d "${dir}/tools/compiler" ]]; then
    ccs_sub="${dir}"
    if [[ "$(basename -- "${dir}")" == "ccs" ]]; then
      ccs_root="$(dirname -- "${dir}")"
    else
      ccs_root="${dir}"
    fi
  else
    log_trace "Candidate lacks CCS layout (expected ccs/ccs_base or tools/compiler): ${dir}"
    return 1
  fi

  # Verify CCS version >= 21.0.0
  local ccs_ver
  ccs_ver="$(detect_ccs_version "${ccs_root}" "${ccs_sub}")"
  if [[ -z "${ccs_ver}" ]]; then
    log_warn "Could not determine CCS version in: ${ccs_root}"
    return 1
  fi
  if ! version_gte "${ccs_ver}" "${MIN_CCS_VERSION}"; then
    log_warn "Found CCS v${ccs_ver} at ${ccs_root}, which is BELOW required minimum v${MIN_CCS_VERSION}."
    return 1
  fi

  # Locate tiarmclang & tiarmobjcopy STRICTLY inside this CCS installation
  local compiler_parent="${ccs_sub}/tools/compiler"
  local tiarmclang="" tiarmobjcopy="" clang_dir=""
  if [[ -d "${compiler_parent}" ]]; then
    while IFS= read -r d; do
      if [[ -x "${d}/bin/tiarmclang" ]]; then
        clang_dir="${d}"
        tiarmclang="${d}/bin/tiarmclang"
        if [[ -x "${d}/bin/tiarmobjcopy" ]]; then
          tiarmobjcopy="${d}/bin/tiarmobjcopy"
        fi
        break
      fi
    done < <(find "${compiler_parent}" -maxdepth 1 -mindepth 1 -type d -name 'ti-cgt-armllvm*' 2>/dev/null | sort -r)
  fi

  if [[ -z "${tiarmclang}" ]]; then
    log_warn "CCS v${ccs_ver} at ${ccs_root} is missing tiarmclang under ${compiler_parent}/ti-cgt-armllvm*/bin/."
    return 1
  fi

  # Verify tiarmclang executes cleanly (capture stdout/stderr separately + 1 retry after 3s)
  local clang_ver="" clang_rc=0 clang_attempt=0 clang_out="" clang_err=""
  local tmp_out tmp_err
  tmp_out="$(mktemp)"
  tmp_err="$(mktemp)"
  while (( clang_attempt < 2 )); do
    clang_attempt=$((clang_attempt + 1))
    : > "${tmp_out}"
    : > "${tmp_err}"
    if "${tiarmclang}" --version >"${tmp_out}" 2>"${tmp_err}"; then
      clang_rc=0
      clang_ver="$(head -n1 "${tmp_out}")"
      [[ -z "${clang_ver}" ]] && clang_ver="$(head -n1 "${tmp_err}")"
      break
    else
      clang_rc=$?
      if (( clang_attempt < 2 )); then
        log_trace "tiarmclang --version attempt ${clang_attempt} failed (exit ${clang_rc}); retrying in 3s..."
        sleep 3
      fi
    fi
  done
  clang_out="$(tr '\n' ' ' < "${tmp_out}" | sed 's/[[:space:]]*$//')"
  clang_err="$(tr '\n' ' ' < "${tmp_err}" | sed 's/[[:space:]]*$//')"
  rm -f -- "${tmp_out}" "${tmp_err}"

  if (( clang_rc != 0 )); then
    local detail="${clang_err:-${clang_out}}"
    if [[ -n "${detail}" ]]; then
      log_warn "Found tiarmclang at ${tiarmclang}, but --version failed (exit ${clang_rc}): ${detail}"
    else
      log_warn "Found tiarmclang at ${tiarmclang}, but --version failed (exit ${clang_rc}, no stderr output). Check permissions or security software."
    fi
    return 1
  fi
  log_trace "Verified tiarmclang: ${tiarmclang} -> ${clang_ver}"

  # Verify tiarmobjcopy inside the SAME compiler folder
  if [[ -z "${tiarmobjcopy}" ]]; then
    log_warn "tiarmobjcopy not found alongside tiarmclang in ${clang_dir}/bin (HEX generation will be unavailable)."
  fi

  # Locate SysConfig CLI strictly inside CCS utils/
  local syscfg="" syscfg_ver=""
  if [[ -d "${ccs_sub}/utils" ]]; then
    while IFS= read -r f; do
      if [[ -f "${f}" ]]; then
        syscfg="${f}"
        break
      fi
    done < <(find "${ccs_sub}/utils" -maxdepth 2 -type f -name 'sysconfig_cli.sh' 2>/dev/null | sort -r)
  fi
  if [[ -n "${syscfg}" ]]; then
    if [[ -x "${syscfg}" ]]; then
      syscfg_ver="$("${syscfg}" --version 2>&1 | head -n1 || true)"
    else
      syscfg_ver="$(bash "${syscfg}" --version 2>&1 | head -n1 || true)"
    fi
    log_trace "Verified CCS SysConfig: ${syscfg} -> ${syscfg_ver}"
  else
    log_warn "CCS-bundled sysconfig_cli.sh not found under ${ccs_sub}/utils/sysconfig_*/."
  fi

  # Locate DSLite (XDS110) strictly inside CCS ccs_base/DebugServer/bin/
  local dslite=""
  if [[ -x "${ccs_sub}/ccs_base/DebugServer/bin/DSLite" ]]; then
    dslite="${ccs_sub}/ccs_base/DebugServer/bin/DSLite"
    log_trace "Verified CCS DSLite: ${dslite}"
  fi

  RESOLVED_CCS_ROOT="${ccs_root}"
  RESOLVED_CCS_VERSION="${ccs_ver}"
  RESOLVED_CCS_SUBDIR="${ccs_sub}"
  RESOLVED_TIARMCLANG="${tiarmclang}"
  RESOLVED_TIARMCLANG_VER="${clang_ver}"
  RESOLVED_TIARMOBJCOPY="${tiarmobjcopy}"
  RESOLVED_SYSCONFIG_CLI="${syscfg}"
  RESOLVED_SYSCONFIG_VER="${syscfg_ver}"
  RESOLVED_DSLITE="${dslite}"
  return 0
}

scan_for_ccs() {
  local ti_roots=(
    "${HOME}/ti"
    "/opt/ti"
    "/usr/local/ti"
  )
  local root d
  for root in "${ti_roots[@]}"; do
    [[ -d "${root}" ]] || continue
    log_trace "Scanning TI root for CCS >= ${MIN_CCS_VERSION}: ${root}"
    while IFS= read -r d; do
      if validate_ccs_dir "${d}"; then
        return 0
      fi
    done < <(find "${root}" -maxdepth 1 -mindepth 1 -type d -iname 'ccs*' 2>/dev/null | sort -r)
  done
  return 1
}

resolve_ccs_step() {
  log_step "2/6 Code Composer Studio (>= ${MIN_CCS_VERSION}) Exact Toolchain Check"

  if [[ -n "${OPT_CCS_PATH}" ]]; then
    log_info "Checking user-provided --ccs-path: ${OPT_CCS_PATH}"
    if validate_ccs_dir "${OPT_CCS_PATH}"; then
      log_ok "Validated CCS v${RESOLVED_CCS_VERSION} at ${RESOLVED_CCS_ROOT}"
      return 0
    fi
    log_error "Provided --ccs-path does not contain a valid CCS >= ${MIN_CCS_VERSION} toolchain."
    return 1
  fi

  log_info "Scanning standard TI install directories (ignoring unrelated system PATH binaries)..."
  if scan_for_ccs; then
    log_ok "Found CCS v${RESOLVED_CCS_VERSION}: ${RESOLVED_CCS_ROOT}"
    log_ok "  tiarmclang   : ${RESOLVED_TIARMCLANG}"
    log_info "                 ${RESOLVED_TIARMCLANG_VER}"
    [[ -n "${RESOLVED_TIARMOBJCOPY}" ]] && log_ok "  tiarmobjcopy : ${RESOLVED_TIARMOBJCOPY}"
    [[ -n "${RESOLVED_SYSCONFIG_CLI}" ]] && log_ok "  sysconfig_cli: ${RESOLVED_SYSCONFIG_CLI} (${RESOLVED_SYSCONFIG_VER:-version unknown})"
    [[ -n "${RESOLVED_DSLITE}" ]] && log_ok "  DSLite       : ${RESOLVED_DSLITE}" || log_warn "  DSLite       : not present inside CCS DebugServer/bin"
    return 0
  fi

  log_warn "No valid Code Composer Studio >= ${MIN_CCS_VERSION} installation was found."

  if [[ "${OPT_NON_INTERACTIVE}" -eq 1 ]]; then
    log_error "Non-interactive mode: cannot prompt for CCS path. Re-run with --ccs-path <dir>."
    return 1
  fi

  while true; do
    echo ""
    echo "Code Composer Studio >= ${MIN_CCS_VERSION} (with bundled tiarmclang) was not detected."
    echo "  [1] Enter your existing CCS ${MIN_CCS_VERSION}+ installation path manually"
    echo "  [2] Open/show official TI installer instructions (or run a downloaded CCS installer)"
    echo "  [3] Abort installation"
    read -r -p "Choose an option [1/2/3]: " choice
    log_trace "User CCS menu choice: ${choice}"

    case "${choice}" in
      1)
        read -r -p "Enter full path to CCS root (e.g. /opt/ti/ccs2100 or ~/ti/ccs2100): " manual_path
        if validate_ccs_dir "${manual_path}"; then
          log_ok "Validated CCS v${RESOLVED_CCS_VERSION} at ${RESOLVED_CCS_ROOT}"
          return 0
        fi
        log_error "Invalid path or CCS version < ${MIN_CCS_VERSION} or missing bundled tiarmclang. Please try again."
        ;;
      2)
        echo ""
        log_info "Official TI Code Composer Studio download: ${TI_CCS_URL}"
        if command -v xdg-open >/dev/null 2>&1; then
          xdg-open "${TI_CCS_URL}" >/dev/null 2>&1 || true
        fi
        read -r -p "Already downloaded the official TI CCS .run installer? Enter path (or press Enter to cancel): " inst_path
        inst_path="$(expand_user_path "${inst_path}")"
        if [[ -z "${inst_path}" ]]; then
          log_warn "Install CCS ${MIN_CCS_VERSION}+ from ${TI_CCS_URL}, then re-run ./install.sh."
          return 1
        fi
        if [[ ! -f "${inst_path}" ]]; then
          log_error "Installer file not found: ${inst_path}"
          continue
        fi
        read -r -p "Confirm executing installer '${inst_path}'? [y/N]: " confirm
        if [[ "${confirm}" =~ ^[Yy]$ ]]; then
          chmod +x -- "${inst_path}"
          log_info "Launching CCS installer..."
          run_logged "${inst_path}"
          if scan_for_ccs; then
            log_ok "Detected newly installed CCS v${RESOLVED_CCS_VERSION} at ${RESOLVED_CCS_ROOT}"
            return 0
          fi
          log_warn "Installer exited, please enter the chosen CCS install directory via option [1]."
        fi
        ;;
      3)
        log_error "Installation aborted by user (CCS >= ${MIN_CCS_VERSION} required)."
        return 1
        ;;
      *)
        log_warn "Please enter 1, 2, or 3."
        ;;
    esac
  done
}

# ------------------------------------------------------------------------------
# Step 3: TI MSPM0 SDK Validation (DriverLib, Startup, Linker Script)
# ------------------------------------------------------------------------------
validate_sdk_dir() {
  local raw_dir="$1"
  local dir
  dir="$(expand_user_path "${raw_dir}")"
  [[ -n "${dir}" && -d "${dir}" ]] || return 1
  dir="$(cd -- "${dir}" && pwd -P)"

  local prod_json="${dir}/.metadata/product.json"
  local dl_hdr="${dir}/source/ti/driverlib/driverlib.h"
  local startup_dir="${dir}/source/ti/devices/msp/m0p/startup_system_files/ticlang"
  local startup=""
  if [[ -f "${startup_dir}/startup_mspm0g3507_ticlang.c" ]]; then
    startup="${startup_dir}/startup_mspm0g3507_ticlang.c"
  elif [[ -f "${startup_dir}/startup_mspm0g350x_ticlang.c" ]]; then
    startup="${startup_dir}/startup_mspm0g350x_ticlang.c"
  fi
  local linker="${dir}/source/ti/devices/msp/m0p/linker_files/ticlang/mspm0g3507.cmd"

  if [[ ! -f "${dl_hdr}" ]]; then
    log_trace "SDK candidate missing driverlib.h: ${dir}"
    return 1
  fi

  local ver=""
  if [[ -f "${prod_json}" ]]; then
    ver="$(grep -Eo '"version"[[:space:]]*:[[:space:]]*"[^"]+"' "${prod_json}" 2>/dev/null | head -n1 | sed -E 's/.*"([^"]+)"$/\1/' || true)"
  fi
  if [[ -n "${startup}" ]]; then
    log_trace "SDK startup source: $(basename -- "${startup}")"
  else
    log_warn "SDK at ${dir} is missing startup_mspm0g3507_ticlang.c and fallback startup_mspm0g350x_ticlang.c."
  fi
  if [[ ! -f "${linker}" ]]; then
    log_warn "SDK at ${dir} is missing mspm0g3507.cmd linker script."
  fi

  RESOLVED_SDK_PATH="${dir}"
  RESOLVED_SDK_VER="${ver:-detected}"
  return 0
}

resolve_sdk_step() {
  log_step "3/6 TI MSPM0 SDK Verification"

  if [[ -n "${OPT_SDK_PATH}" ]]; then
    if validate_sdk_dir "${OPT_SDK_PATH}"; then
      log_ok "Validated MSPM0 SDK (${RESOLVED_SDK_VER}): ${RESOLVED_SDK_PATH}"
      return 0
    fi
    log_warn "Provided --sdk-path is invalid or missing driverlib.h: ${OPT_SDK_PATH}"
    return 1
  fi

  local parent_of_ccs
  parent_of_ccs="$(dirname -- "${RESOLVED_CCS_ROOT}")"
  local search_roots=("${parent_of_ccs}" "${HOME}/ti" "/opt/ti" "/usr/local/ti")
  local root d
  for root in "${search_roots[@]}"; do
    [[ -d "${root}" ]] || continue
    while IFS= read -r d; do
      if validate_sdk_dir "${d}"; then
        log_ok "Found MSPM0 SDK (${RESOLVED_SDK_VER}): ${RESOLVED_SDK_PATH}"
        return 0
      fi
    done < <(find "${root}" -maxdepth 1 -mindepth 1 -type d -iname 'mspm0_sdk*' 2>/dev/null | sort -r)
  done

  log_warn "TI MSPM0 SDK was not found under standard TI roots (${TI_SDK_URL})."
  if [[ "${OPT_NON_INTERACTIVE}" -eq 1 ]]; then
    log_warn "Continuing without MSPM0 SDK path; configure it later in Settings."
    return 0
  fi

  read -r -p "Enter MSPM0 SDK path manually (or press Enter to skip & configure later): " manual_sdk
  if [[ -n "${manual_sdk}" ]]; then
    if validate_sdk_dir "${manual_sdk}"; then
      log_ok "Validated MSPM0 SDK (${RESOLVED_SDK_VER}): ${RESOLVED_SDK_PATH}"
    else
      log_warn "Invalid MSPM0 SDK path '${manual_sdk}' (missing source/ti/driverlib/driverlib.h). Skipping."
    fi
  else
    log_info "Skipped MSPM0 SDK. Download from ${TI_SDK_URL} and set it in Settings."
  fi
}

# ------------------------------------------------------------------------------
# Step 4: Optional Flashing Probe Checks (J-Link, OpenOCD)
# ------------------------------------------------------------------------------
check_optional_probes() {
  log_step "4/6 Optional Debug & Flashing Probes"

  local jlink_candidates=(
    "$(command -v JLinkExe 2>/dev/null || true)"
    "/usr/bin/JLinkExe"
    "/usr/local/bin/JLinkExe"
    "/opt/SEGGER/JLink/JLinkExe"
  )
  local c
  for c in "${jlink_candidates[@]}"; do
    if [[ -n "${c}" && -x "${c}" ]]; then
      RESOLVED_JLINK="${c}"
      break
    fi
  done
  if [[ -n "${RESOLVED_JLINK}" ]]; then
    log_ok "SEGGER J-Link: ${RESOLVED_JLINK}"
  else
    log_warn "SEGGER J-Link (JLinkExe) not found (optional)."
  fi

  # Strictly detect OpenOCD ONLY under TI directories — ignore unrelated PATH installs
  local ocd_found=""
  if [[ -n "${RESOLVED_CCS_SUBDIR}" ]]; then
    for sub in "tools" "ccs_base" "utils"; do
      if [[ -d "${RESOLVED_CCS_SUBDIR}/${sub}" ]]; then
        ocd_found="$(find "${RESOLVED_CCS_SUBDIR}/${sub}" -maxdepth 4 -type f -name 'openocd' -executable 2>/dev/null | sort -r | head -n1 || true)"
        [[ -n "${ocd_found}" ]] && break
      fi
    done
  fi
  if [[ -z "${ocd_found}" ]]; then
    local ocd_parent=""
    [[ -n "${RESOLVED_CCS_ROOT}" ]] && ocd_parent="$(dirname -- "${RESOLVED_CCS_ROOT}")"
    local ocd_roots=("${ocd_parent}" "${HOME}/ti" "/opt/ti" "/usr/local/ti")
    local ocd_root od
    for ocd_root in "${ocd_roots[@]}"; do
      [[ -n "${ocd_root}" && -d "${ocd_root}" ]] || continue
      while IFS= read -r od; do
        for c in "${od}/bin/openocd" "${od}/openocd"; do
          if [[ -x "${c}" ]]; then
            ocd_found="${c}"
            break 2
          fi
        done
      done < <(find "${ocd_root}" -maxdepth 1 -mindepth 1 -type d -iname '*openocd*' 2>/dev/null | sort -r)
      [[ -n "${ocd_found}" ]] && break
    done
  fi
  if [[ -n "${ocd_found}" ]]; then
    RESOLVED_OPENOCD="${ocd_found}"
    log_ok "OpenOCD (TI): ${RESOLVED_OPENOCD}"
  else
    log_warn "OpenOCD not found under TI directories (optional; system PATH ignored)."
  fi

  if [[ -n "${RESOLVED_DSLITE}" ]]; then
    log_ok "TI XDS110 DSLite (from CCS): ${RESOLVED_DSLITE}"
  fi
}

# ------------------------------------------------------------------------------
# Step 5: Install App Dependencies, Configure .env, Build & Persist Paths
# ------------------------------------------------------------------------------
install_and_build_app() {
  log_step "5/6 Application Dependencies, Build & Settings Persistence"

  if [[ ! -f "${SCRIPT_DIR}/.env" && -f "${SCRIPT_DIR}/.env.example" ]]; then
    cp -- "${SCRIPT_DIR}/.env.example" "${SCRIPT_DIR}/.env"
    log_ok "Created .env from .env.example"
  fi

  log_info "Installing npm dependencies..."
  if [[ -f "${SCRIPT_DIR}/package-lock.json" ]]; then
    run_logged npm --prefix "${SCRIPT_DIR}" ci
  else
    run_logged npm --prefix "${SCRIPT_DIR}" install
  fi
  log_ok "npm dependencies installed."

  if [[ "${OPT_SKIP_BUILD}" -eq 0 ]]; then
    log_info "Running TypeScript check (npm run lint)..."
    run_logged npm --prefix "${SCRIPT_DIR}" run lint
    log_ok "TypeScript lint passed."

    log_info "Building MSP Low Code Studio (npm run build)..."
    run_logged npm --prefix "${SCRIPT_DIR}" run build
    log_ok "Production build completed (dist/ & dist-server/server.mjs)."
  else
    log_warn "Skipped lint and build (--skip-build)."
  fi

  # Resolve & validate external workspace directory (MUST be outside application folder)
  if [[ -n "${OPT_WORKSPACE_DIR}" ]]; then
    RESOLVED_WORKSPACE_DIR="$(expand_user_path "${OPT_WORKSPACE_DIR}")"
  else
    RESOLVED_WORKSPACE_DIR="${HOME}/MSP Low-Code Studio Workspace"
  fi
  mkdir -p -- "${RESOLVED_WORKSPACE_DIR}"
  local abs_ws abs_app
  abs_ws="$(cd -- "${RESOLVED_WORKSPACE_DIR}" && pwd -P)"
  abs_app="$(cd -- "${SCRIPT_DIR}" && pwd -P)"
  if [[ "${abs_ws}" == "${abs_app}" || "${abs_ws}" == "${abs_app}/"* ]]; then
    log_error "Workspace directory MUST be outside the application folder (${abs_app}). Got: ${abs_ws}"
    return 1
  fi
  RESOLVED_WORKSPACE_DIR="${abs_ws}"
  log_ok "External project workspace: ${RESOLVED_WORKSPACE_DIR}"

  # Persist exact verified paths safely into SQLite settings table via env vars (no injection!)
  log_info "Saving verified CCS toolchain paths and external workspace to local SQLite settings..."
  mkdir -p -- "${SCRIPT_DIR}/data"
  local persist_rc=0
  (
    cd -- "${SCRIPT_DIR}"
    MLC_CCS_PATH="${RESOLVED_CCS_ROOT}" \
    MLC_SDK_PATH="${RESOLVED_SDK_PATH}" \
    MLC_SYSCFG_PATH="${RESOLVED_SYSCONFIG_CLI}" \
    MLC_DSLITE_PATH="${RESOLVED_DSLITE}" \
    MLC_JLINK_PATH="${RESOLVED_JLINK}" \
    MLC_OPENOCD_PATH="${RESOLVED_OPENOCD}" \
    MLC_WORKSPACE_DIR="${RESOLVED_WORKSPACE_DIR}" \
    MLC_APP_DIR="${abs_app}" \
    MLC_WS_EXPLICIT="${OPT_WORKSPACE_DIR:+1}" \
    MLC_DB_PATH="${SCRIPT_DIR}/data/msp_low_code_studio.db" \
    run_logged node --input-type=module -e "
    import Database from 'better-sqlite3';
    import path from 'node:path';
    const db = new Database(process.env.MLC_DB_PATH);
    db.pragma('journal_mode = WAL');
    db.exec(\`
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY,
        ccs_path TEXT NOT NULL DEFAULT '',
        sdk_path TEXT NOT NULL DEFAULT '',
        sysconfig_path TEXT NOT NULL DEFAULT '',
        workspace_dir TEXT NOT NULL,
        default_probe TEXT NOT NULL DEFAULT 'jlink',
        swd_clock_khz INTEGER NOT NULL DEFAULT 4000,
        jlink_path TEXT NOT NULL DEFAULT '',
        openocd_path TEXT NOT NULL DEFAULT '',
        dslite_path TEXT NOT NULL DEFAULT '',
        bsl_cli_path TEXT NOT NULL DEFAULT '',
        uart_port TEXT NOT NULL DEFAULT '',
        uart_baud INTEGER NOT NULL DEFAULT 115200,
        updated_at TEXT NOT NULL
      );
    \`);
    const now = new Date().toISOString();
    const appDir = path.resolve(process.env.MLC_APP_DIR || '');
    const isInside = (p) => {
      const rp = path.resolve(p || '');
      return rp === appDir || rp.startsWith(appDir + path.sep);
    };
    const existing = db.prepare('SELECT id, workspace_dir FROM settings WHERE id = 1').get();
    if (existing) {
      const nextWs = (process.env.MLC_WS_EXPLICIT === '1' || isInside(existing.workspace_dir))
        ? (process.env.MLC_WORKSPACE_DIR || existing.workspace_dir)
        : existing.workspace_dir;
      db.prepare(\`
        UPDATE settings SET
          ccs_path = ?,
          sdk_path = CASE WHEN ? <> '' THEN ? ELSE sdk_path END,
          sysconfig_path = CASE WHEN ? <> '' THEN ? ELSE sysconfig_path END,
          workspace_dir = ?,
          dslite_path = CASE WHEN ? <> '' THEN ? ELSE dslite_path END,
          jlink_path = CASE WHEN ? <> '' THEN ? ELSE jlink_path END,
          openocd_path = CASE WHEN ? <> '' THEN ? ELSE openocd_path END,
          updated_at = ?
        WHERE id = 1
      \`).run(
        process.env.MLC_CCS_PATH || '',
        process.env.MLC_SDK_PATH || '', process.env.MLC_SDK_PATH || '',
        process.env.MLC_SYSCFG_PATH || '', process.env.MLC_SYSCFG_PATH || '',
        nextWs,
        process.env.MLC_DSLITE_PATH || '', process.env.MLC_DSLITE_PATH || '',
        process.env.MLC_JLINK_PATH || '', process.env.MLC_JLINK_PATH || '',
        process.env.MLC_OPENOCD_PATH || '', process.env.MLC_OPENOCD_PATH || '',
        now
      );
    } else {
      db.prepare(\`
        INSERT INTO settings (
          id, ccs_path, sdk_path, sysconfig_path, workspace_dir,
          default_probe, swd_clock_khz, jlink_path, openocd_path,
          dslite_path, bsl_cli_path, uart_port, uart_baud, updated_at
        ) VALUES (1, ?, ?, ?, ?, 'jlink', 4000, ?, ?, ?, '', '', 115200, ?)
      \`).run(
        process.env.MLC_CCS_PATH || '',
        process.env.MLC_SDK_PATH || '',
        process.env.MLC_SYSCFG_PATH || '',
        process.env.MLC_WORKSPACE_DIR || '',
        process.env.MLC_JLINK_PATH || '',
        process.env.MLC_OPENOCD_PATH || '',
        process.env.MLC_DSLITE_PATH || '',
        now
      );
    }
    db.close();
    console.log('Saved verified toolchain paths to SQLite settings.');
  "
  ) || persist_rc=$?
  if (( persist_rc != 0 )); then
    log_error "Failed to persist toolchain settings to SQLite (exit code ${persist_rc})."
    return "${persist_rc}"
  fi
  log_ok "SQLite settings updated with verified exact paths."
}

# ------------------------------------------------------------------------------
# Step 6: Final Summary
# ------------------------------------------------------------------------------
print_summary() {
  log_step "6/6 Installation Summary"
  log_ok  "Code Composer Studio : v${RESOLVED_CCS_VERSION} (${RESOLVED_CCS_ROOT})"
  log_ok  "tiarmclang (CCS)     : ${RESOLVED_TIARMCLANG}"
  if [[ -n "${RESOLVED_TIARMOBJCOPY}" ]]; then
    log_ok "tiarmobjcopy (CCS)   : ${RESOLVED_TIARMOBJCOPY}"
  else
    log_warn "tiarmobjcopy (CCS)   : missing"
  fi
  if [[ -n "${RESOLVED_SYSCONFIG_CLI}" ]]; then
    log_ok "SysConfig CLI (CCS)  : ${RESOLVED_SYSCONFIG_CLI}"
  else
    log_warn "SysConfig CLI (CCS)  : missing inside CCS"
  fi
  if [[ -n "${RESOLVED_DSLITE}" ]]; then
    log_ok "DSLite (CCS/XDS110)  : ${RESOLVED_DSLITE}"
  else
    log_warn "DSLite (CCS/XDS110)  : missing inside CCS"
  fi
  if [[ -n "${RESOLVED_SDK_PATH}" ]]; then
    log_ok "TI MSPM0 SDK         : ${RESOLVED_SDK_VER} (${RESOLVED_SDK_PATH})"
  else
    log_warn "TI MSPM0 SDK         : not configured (download at ${TI_SDK_URL})"
  fi
  log_ok  "Project Workspace    : ${RESOLVED_WORKSPACE_DIR}"
  log_info "Optional J-Link      : ${RESOLVED_JLINK:-not found}"
  log_info "Optional OpenOCD     : ${RESOLVED_OPENOCD:-not found}"
  log_info "Full trace log       : ${LOG_FILE}"
  echo ""
  log_ok "Done! Start MSP Low Code Studio with: npm start  (or npm run dev)"
  echo ""
}

main() {
  parse_args "$@"
  check_system_and_node
  resolve_ccs_step
  resolve_sdk_step
  check_optional_probes
  install_and_build_app
  print_summary
}

main "$@"
