<#
.SYNOPSIS
    MSP Low Code Studio — Windows Installation & Toolchain Verification Script
.DESCRIPTION
    Verifies Node.js >= 20, strictly validates Code Composer Studio >= 21.0.0
    and ONLY its own bundled internal toolchain binaries (tiarmclang, tiarmobjcopy,
    sysconfig_cli, DSLite), checks TI MSPM0 SDK and optional debug probes,
    installs/builds the app, persists exact verified paths to SQLite, and writes
    a comprehensive trace log to logs\install-windows-<timestamp>.log.
#>

[CmdletBinding()]
param(
    [string]$CcsPath = "",
    [string]$SdkPath = "",
    [string]$WorkspaceDir = "",
    [switch]$SkipBuild,
    [switch]$NonInteractive,
    [string]$LogFile = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LogDir = Join-Path $ScriptDir "logs"
$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
if ([string]::IsNullOrWhiteSpace($LogFile)) {
    $LogFile = Join-Path $LogDir "install-windows-$Timestamp.log"
} else {
    $parent = Split-Path -Parent $LogFile
    if ([string]::IsNullOrWhiteSpace($parent)) {
        $LogDir = $PWD.Path
        $LogFile = Join-Path $LogDir $LogFile
    } else {
        $LogDir = $parent
    }
}

if (-not (Test-Path -LiteralPath $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}
New-Item -ItemType File -Path $LogFile -Force | Out-Null

$MinNodeMajor = 20
$MinCcsVersion = [Version]"21.0.0"
$TiCcsUrl = "https://www.ti.com/tool/CCSTUDIO"
$TiSdkUrl = "https://www.ti.com/tool/MSPM0-SDK"

$script:CurrentStep = "Initialization"
$script:NpmExe = ""
$script:Resolved = [ordered]@{
    CcsRoot         = ""
    CcsVersion      = ""
    CcsSubdir       = ""
    Tiarmclang      = ""
    TiarmclangVer   = ""
    Tiarmobjcopy    = ""
    SysconfigCli    = ""
    SysconfigVer    = ""
    DSLite          = ""
    SdkPath         = ""
    SdkVersion      = ""
    WorkspaceDir    = ""
    JLink           = ""
    OpenOCD         = ""
}

# ------------------------------------------------------------------------------
# Structured Logging Helpers
# ------------------------------------------------------------------------------
function Write-Log {
    param(
        [ValidateSet("INFO","STEP","OK","WARN","ERROR","TRACE","CMD")]
        [string]$Level,
        [string]$Message
    )
    $ts = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    $line = "[$ts] [$($Level.PadRight(5))] [$script:CurrentStep] $Message"
    Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8

    switch ($Level) {
        "TRACE" { return }
        "STEP"  { Write-Host "`n==> $Message" -ForegroundColor Cyan }
        "OK"    { Write-Host "[$ts] [OK   ] $Message" -ForegroundColor Green }
        "WARN"  { Write-Host "[$ts] [WARN ] $Message" -ForegroundColor Yellow }
        "ERROR" { Write-Host "[$ts] [ERROR] $Message" -ForegroundColor Red }
        "CMD"   { Write-Host "  $Message" -ForegroundColor DarkGray }
        default { Write-Host "[$ts] [INFO ] $Message" -ForegroundColor Gray }
    }
}

function Enter-Step {
    param([string]$Title)
    $script:CurrentStep = $Title
    Write-Log "STEP" $Title
}

function Invoke-LoggedCommand {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $false)][string[]]$Arguments = @()
    )
    Write-Log "TRACE" "EXEC: $FilePath $($Arguments -join ' ')"
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $output = & $FilePath @Arguments 2>&1
        $exitCode = $LASTEXITCODE
        foreach ($row in $output) {
            Write-Log "CMD" ([string]$row)
        }
        Write-Log "TRACE" "EXIT CODE: $exitCode"
        if ($exitCode -ne 0) {
            throw "Command failed with exit code ${exitCode}: $FilePath $($Arguments -join ' ')"
        }
    } finally {
        $ErrorActionPreference = $prevEap
    }
}

function Normalize-UserPath {
    param([string]$Raw)
    if ([string]::IsNullOrWhiteSpace($Raw)) { return "" }
    $clean = $Raw.Trim().Trim('"').Trim("'")
    if ($clean -match '[\r\n\t]') { return "" }
    if ($clean.StartsWith("~/") -or $clean.StartsWith("~\")) {
        $clean = Join-Path $env:USERPROFILE $clean.Substring(2)
    }
    try {
        return [System.IO.Path]::GetFullPath($clean)
    } catch {
        return ""
    }
}

# ------------------------------------------------------------------------------
# Step 1: Host & Node.js / npm Verification
# ------------------------------------------------------------------------------
function Test-HostAndNode {
    Enter-Step "1/6 Host Environment & Node.js Verification"
    Write-Log "INFO" "Log file: $LogFile"
    Write-Log "INFO" "OS: $([System.Environment]::OSVersion.VersionString) | PowerShell $($PSVersionTable.PSVersion)"
    Write-Log "INFO" "Workspace: $ScriptDir"

    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        throw "Node.js is not installed. Please install Node.js >= $MinNodeMajor.x from https://nodejs.org."
    }
    $nodeVerRaw = (& $nodeCmd.Source -v).Trim().TrimStart('v')
    $nodeMajor = [int]($nodeVerRaw.Split('.')[0])
    Write-Log "TRACE" "node binary=$($nodeCmd.Source), version=$nodeVerRaw"
    if ($nodeMajor -lt $MinNodeMajor) {
        throw "Node.js v$nodeVerRaw found at $($nodeCmd.Source), but >= $MinNodeMajor.x is required."
    }
    Write-Log "OK" "Node.js v$nodeVerRaw ($($nodeCmd.Source))"

    $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npmCmd) {
        $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
    }
    if (-not $npmCmd) {
        throw "npm was not found in PATH."
    }
    $script:NpmExe = $npmCmd.Source
    $npmVer = (& $script:NpmExe -v).Trim()
    Write-Log "OK" "npm v$npmVer ($script:NpmExe)"
}

# ------------------------------------------------------------------------------
# Step 2: Strict CCS >= 21.0.0 Discovery & Internal Toolchain Inspection
# IMPORTANT: Only inspects binaries strictly INSIDE the CCS directory tree.
# ------------------------------------------------------------------------------
function Get-CcsVersion {
    param([string]$CcsRoot, [string]$CcsSubdir)

    $metaFiles = @(
        (Join-Path $CcsSubdir "eclipse\.eclipseproduct"),
        (Join-Path $CcsRoot ".eclipseproduct"),
        (Join-Path $CcsSubdir "ccs_base\common\ide\ccs_version.txt"),
        (Join-Path $CcsSubdir "theia\.ccsproduct")
    )
    foreach ($f in $metaFiles) {
        if (Test-Path -LiteralPath $f -PathType Leaf) {
            $content = Get-Content -LiteralPath $f -Raw -ErrorAction SilentlyContinue
            if ($content -match 'version\s*=\s*(\d+\.\d+(?:\.\d+)?)') {
                Write-Log "TRACE" "CCS version $($Matches[1]) read from $f"
                return $Matches[1]
            }
            if ($content -match '(\d+\.\d+\.\d+)') {
                Write-Log "TRACE" "CCS version $($Matches[1]) read from $f"
                return $Matches[1]
            }
        }
    }

    $baseName = Split-Path -Leaf $CcsRoot
    if ($baseName -match '^ccs[_-]?(\d{2})\.(\d+)\.(\d+)') {
        return "$($Matches[1]).$($Matches[2]).$($Matches[3])"
    }
    if ($baseName -match '^ccs(\d{2})(\d)(\d)') {
        return "$($Matches[1]).$($Matches[2]).$($Matches[3])"
    }
    if ($baseName -match '^ccs(\d{2})(\d{2})') {
        return "$($Matches[1]).$([int]$Matches[2]).0"
    }
    return ""
}

function Parse-SafeVersion {
    param([string]$VerText)
    if ([string]::IsNullOrWhiteSpace($VerText)) { return $null }
    $parts = $VerText.Split('.')
    $maj = if ($parts.Length -ge 1) { [int]$parts[0] } else { 0 }
    $min = if ($parts.Length -ge 2) { [int]$parts[1] } else { 0 }
    $pat = if ($parts.Length -ge 3) { [int]$parts[2] } else { 0 }
    return [Version]::new($maj, $min, $pat)
}

function Test-CcsDirectory {
    param([string]$RawDir)
    $dir = Normalize-UserPath $RawDir
    if ([string]::IsNullOrWhiteSpace($dir) -or -not (Test-Path -LiteralPath $dir -PathType Container)) {
        Write-Log "TRACE" "CCS candidate missing or invalid: $RawDir"
        return $false
    }
    Write-Log "TRACE" "Inspecting CCS candidate: $dir"

    $ccsRoot = ""
    $ccsSubdir = ""
    if ((Test-Path -LiteralPath (Join-Path $dir "ccs\ccs_base")) -or (Test-Path -LiteralPath (Join-Path $dir "ccs\tools\compiler"))) {
        $ccsRoot = $dir
        $ccsSubdir = Join-Path $dir "ccs"
    } elseif ((Test-Path -LiteralPath (Join-Path $dir "ccs_base")) -or (Test-Path -LiteralPath (Join-Path $dir "tools\compiler"))) {
        $ccsSubdir = $dir
        if ((Split-Path -Leaf $dir).ToLowerInvariant() -eq "ccs") {
            $ccsRoot = Split-Path -Parent $dir
        } else {
            $ccsRoot = $dir
        }
    } else {
        Write-Log "TRACE" "Candidate lacks CCS layout (expected ccs\ccs_base or tools\compiler): $dir"
        return $false
    }

    $verText = Get-CcsVersion -CcsRoot $ccsRoot -CcsSubdir $ccsSubdir
    $parsedVer = Parse-SafeVersion $verText
    if (-not $parsedVer) {
        Write-Log "WARN" "Could not determine CCS version in: $ccsRoot"
        return $false
    }
    if ($parsedVer -lt $MinCcsVersion) {
        Write-Log "WARN" "Found CCS v$parsedVer at $ccsRoot, which is BELOW minimum v$MinCcsVersion."
        return $false
    }

    # Strictly locate tiarmclang & tiarmobjcopy INSIDE this CCS directory
    $compilerParent = Join-Path $ccsSubdir "tools\compiler"
    $tiarmclang = ""
    $tiarmobjcopy = ""
    if (Test-Path -LiteralPath $compilerParent -PathType Container) {
        $clangDirs = Get-ChildItem -LiteralPath $compilerParent -Directory -Filter "ti-cgt-armllvm*" |
            Sort-Object Name -Descending
        foreach ($d in $clangDirs) {
            $candidateClang = Join-Path $d.FullName "bin\tiarmclang.exe"
            if (Test-Path -LiteralPath $candidateClang -PathType Leaf) {
                $tiarmclang = $candidateClang
                $candidateObj = Join-Path $d.FullName "bin\tiarmobjcopy.exe"
                if (Test-Path -LiteralPath $candidateObj -PathType Leaf) {
                    $tiarmobjcopy = $candidateObj
                }
                break
            }
        }
    }

    if ([string]::IsNullOrWhiteSpace($tiarmclang)) {
        Write-Log "WARN" "CCS v$parsedVer at $ccsRoot is missing tiarmclang.exe under $compilerParent\ti-cgt-armllvm*\bin\."
        return $false
    }

    # Verify tiarmclang runs cleanly (capture stdout/stderr separately + 1 retry after 3s for transient Defender scan)
    $clangVer = ""
    $clangOk = $false
    $clangAttempt = 0
    $maxClangAttempts = 2
    $lastExitCode = $null
    $lastStderr = ""
    $lastStdout = ""
    $lastStartError = ""
    $lastTimedOut = $false

    while ($clangAttempt -lt $maxClangAttempts -and -not $clangOk) {
        $clangAttempt++
        $lastExitCode = $null
        $lastStderr = ""
        $lastStdout = ""
        $lastStartError = ""
        $lastTimedOut = $false
        $proc = $null
        try {
            $psi = New-Object System.Diagnostics.ProcessStartInfo
            $psi.FileName = $tiarmclang
            $psi.Arguments = "--version"
            $psi.UseShellExecute = $false
            $psi.RedirectStandardOutput = $true
            $psi.RedirectStandardError = $true
            $psi.CreateNoWindow = $true

            $proc = New-Object System.Diagnostics.Process
            $proc.StartInfo = $psi
            [void]$proc.Start()
            $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
            $stderrTask = $proc.StandardError.ReadToEndAsync()

            if (-not $proc.WaitForExit(15000)) {
                $lastTimedOut = $true
                try { $proc.Kill() } catch {}
                throw "Timed out after 15 seconds"
            }
            $proc.WaitForExit()
            $lastExitCode = $proc.ExitCode
            $lastStdout = ($stdoutTask.GetAwaiter().GetResult()).Trim()
            $lastStderr = ($stderrTask.GetAwaiter().GetResult()).Trim()

            if ($lastExitCode -eq 0) {
                $firstLine = ($lastStdout -split "\r?\n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -First 1)
                if ([string]::IsNullOrWhiteSpace($firstLine)) {
                    $firstLine = ($lastStderr -split "\r?\n" | Where-Object { -not [string]::IsNullOrWhiteSpace($_) } | Select-Object -First 1)
                }
                $clangVer = [string]$firstLine
                $clangOk = $true
            }
        } catch {
            $lastStartError = $_.Exception.Message
        } finally {
            if ($null -ne $proc) { $proc.Dispose() }
        }

        if (-not $clangOk -and $clangAttempt -lt $maxClangAttempts) {
            if ($lastTimedOut -or ($null -eq $lastExitCode) -or ($lastExitCode -eq -1)) {
                Write-Log "TRACE" "tiarmclang.exe --version attempt $clangAttempt did not complete cleanly (exit=$lastExitCode, err=$lastStartError). Waiting 3s and retrying once..."
                Start-Sleep -Seconds 3
            } else {
                break
            }
        }
    }

    if (-not $clangOk) {
        $isStartFailure = $lastTimedOut -or ($null -eq $lastExitCode) -or ($lastExitCode -eq -1)
        if ($isStartFailure) {
            $detailParts = @()
            if ($null -ne $lastExitCode) { $detailParts += "exit code $lastExitCode" }
            if (-not [string]::IsNullOrWhiteSpace($lastStartError)) { $detailParts += $lastStartError }
            if (-not [string]::IsNullOrWhiteSpace($lastStderr)) { $detailParts += "stderr: $lastStderr" }
            $detailText = if ($detailParts.Count -gt 0) { " ($($detailParts -join '; '))" } else { "" }
            Write-Log "WARN" "tiarmclang.exe gagal start — kemungkinan diblok antivirus/Windows; izinkan di Windows Security lalu ulangi. Path: ${tiarmclang}${detailText}"
        } else {
            $errDetail = if (-not [string]::IsNullOrWhiteSpace($lastStderr)) { $lastStderr } else { $lastStdout }
            $errDetail = ($errDetail -replace "\r?\n", " | ").Trim()
            if ([string]::IsNullOrWhiteSpace($errDetail)) {
                Write-Log "WARN" "tiarmclang.exe --version returned exit code $lastExitCode at ${tiarmclang} (no stderr output)."
            } else {
                Write-Log "WARN" "tiarmclang.exe --version returned exit code $lastExitCode at ${tiarmclang}: $errDetail"
            }
        }
        return $false
    }

    # Strictly locate SysConfig CLI inside CCS utils\
    $syscfg = ""
    $syscfgVer = ""
    $utilsDir = Join-Path $ccsSubdir "utils"
    if (Test-Path -LiteralPath $utilsDir -PathType Container) {
        $sysDirs = Get-ChildItem -LiteralPath $utilsDir -Directory -Filter "sysconfig*" |
            Sort-Object Name -Descending
        foreach ($sd in $sysDirs) {
            $bat = Join-Path $sd.FullName "sysconfig_cli.bat"
            if (Test-Path -LiteralPath $bat -PathType Leaf) {
                $syscfg = $bat
                $prevEap = $ErrorActionPreference
                $ErrorActionPreference = "Continue"
                try {
                    $syscfgVer = [string](& $bat --version 2>&1 | Select-Object -First 1)
                } catch {
                    $syscfgVer = "version check failed"
                } finally {
                    $ErrorActionPreference = $prevEap
                }
                break
            }
        }
    }
    if (-not $syscfg) {
        Write-Log "WARN" "CCS-bundled sysconfig_cli.bat not found under $utilsDir\sysconfig*\."
    }

    # Strictly locate DSLite inside CCS ccs_base\DebugServer\bin\
    $dslite = Join-Path $ccsSubdir "ccs_base\DebugServer\bin\DSLite.exe"
    if (-not (Test-Path -LiteralPath $dslite -PathType Leaf)) {
        $dslite = ""
    }

    $script:Resolved.CcsRoot       = $ccsRoot
    $script:Resolved.CcsVersion    = $parsedVer.ToString()
    $script:Resolved.CcsSubdir     = $ccsSubdir
    $script:Resolved.Tiarmclang    = $tiarmclang
    $script:Resolved.TiarmclangVer = $clangVer
    $script:Resolved.Tiarmobjcopy  = $tiarmobjcopy
    $script:Resolved.SysconfigCli  = $syscfg
    $script:Resolved.SysconfigVer  = $syscfgVer
    $script:Resolved.DSLite        = $dslite
    return $true
}

function Find-CcsInstallation {
    $tiRoots = @(
        "C:\ti",
        (Join-Path $env:USERPROFILE "ti"),
        "D:\ti"
    )
    foreach ($root in $tiRoots) {
        if (-not (Test-Path -LiteralPath $root -PathType Container)) { continue }
        Write-Log "TRACE" "Scanning TI root for CCS >= ${MinCcsVersion}: $root"
        $dirs = Get-ChildItem -LiteralPath $root -Directory -Filter "ccs*" -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending
        foreach ($d in $dirs) {
            if (Test-CcsDirectory $d.FullName) { return $true }
        }
    }
    return $false
}

function Resolve-CcsToolchain {
    Enter-Step "2/6 Code Composer Studio (>= $MinCcsVersion) Exact Toolchain Check"

    if (-not [string]::IsNullOrWhiteSpace($CcsPath)) {
        Write-Log "INFO" "Checking user-provided -CcsPath: $CcsPath"
        if (Test-CcsDirectory $CcsPath) {
            Write-Log "OK" "Validated CCS v$($script:Resolved.CcsVersion) at $($script:Resolved.CcsRoot)"
            return
        }
        throw "Provided -CcsPath does not contain a valid CCS >= $MinCcsVersion installation with bundled tiarmclang.exe."
    }

    Write-Log "INFO" "Scanning standard TI directories (ignoring unrelated PATH binaries)..."
    if (Find-CcsInstallation) {
        Write-Log "OK" "Found CCS v$($script:Resolved.CcsVersion): $($script:Resolved.CcsRoot)"
        Write-Log "OK" "  tiarmclang.exe   : $($script:Resolved.Tiarmclang)"
        Write-Log "INFO" "                     $($script:Resolved.TiarmclangVer)"
        if ($script:Resolved.Tiarmobjcopy) { Write-Log "OK" "  tiarmobjcopy.exe : $($script:Resolved.Tiarmobjcopy)" }
        if ($script:Resolved.SysconfigCli) { Write-Log "OK" "  sysconfig_cli.bat: $($script:Resolved.SysconfigCli) ($($script:Resolved.SysconfigVer))" }
        if ($script:Resolved.DSLite)       { Write-Log "OK" "  DSLite.exe       : $($script:Resolved.DSLite)" }
        return
    }

    Write-Log "WARN" "No valid Code Composer Studio >= $MinCcsVersion installation was found."
    if ($NonInteractive) {
        throw "Non-interactive mode: CCS >= $MinCcsVersion not found. Re-run with -CcsPath <dir>."
    }

    while ($true) {
        Write-Host ""
        Write-Host "Code Composer Studio >= $MinCcsVersion (with bundled tiarmclang.exe) was not detected."
        Write-Host "  [1] Enter your existing CCS $MinCcsVersion+ installation path manually"
        Write-Host "  [2] Open official TI CCS download page (or run a downloaded CCS installer .exe)"
        Write-Host "  [3] Abort installation"
        $choice = Read-Host "Choose an option [1/2/3]"
        Write-Log "TRACE" "User CCS menu choice: $choice"

        switch ($choice.Trim()) {
            "1" {
                $manual = Read-Host "Enter full path to CCS root (e.g. C:\ti\ccs2100)"
                if (Test-CcsDirectory $manual) {
                    Write-Log "OK" "Validated CCS v$($script:Resolved.CcsVersion) at $($script:Resolved.CcsRoot)"
                    return
                }
                Write-Log "ERROR" "Invalid path, CCS version < $MinCcsVersion, or missing bundled tiarmclang.exe. Please try again."
            }
            "2" {
                Write-Log "INFO" "Official TI Code Composer Studio download: $TiCcsUrl"
                try { Start-Process $TiCcsUrl } catch { Write-Log "WARN" "Could not launch browser automatically." }
                $instExe = Normalize-UserPath (Read-Host "Already downloaded the official TI CCS installer (.exe)? Enter path (or press Enter to cancel)")
                if ([string]::IsNullOrWhiteSpace($instExe)) {
                    throw "Install CCS $MinCcsVersion+ from $TiCcsUrl, then re-run .\install.ps1."
                }
                if (-not (Test-Path -LiteralPath $instExe -PathType Leaf)) {
                    Write-Log "ERROR" "Installer file not found: $instExe"
                    continue
                }
                $confirm = Read-Host "Confirm executing installer '$instExe'? [y/N]"
                if ($confirm -match '^[Yy]$') {
                    Write-Log "INFO" "Launching CCS installer..."
                    Start-Process -FilePath $instExe -Wait
                    if (Find-CcsInstallation) {
                        Write-Log "OK" "Detected newly installed CCS v$($script:Resolved.CcsVersion) at $($script:Resolved.CcsRoot)"
                        return
                    }
                    Write-Log "WARN" "Installer finished. Please enter the chosen CCS path using option [1]."
                }
            }
            "3" {
                throw "Installation aborted by user (CCS >= $MinCcsVersion required)."
            }
            default {
                Write-Log "WARN" "Please enter 1, 2, or 3."
            }
        }
    }
}

# ------------------------------------------------------------------------------
# Step 3: TI MSPM0 SDK Validation
# ------------------------------------------------------------------------------
function Test-SdkDirectory {
    param([string]$RawDir)
    $dir = Normalize-UserPath $RawDir
    if ([string]::IsNullOrWhiteSpace($dir) -or -not (Test-Path -LiteralPath $dir -PathType Container)) {
        return $false
    }
    $dlHeader = Join-Path $dir "source\ti\driverlib\driverlib.h"
    if (-not (Test-Path -LiteralPath $dlHeader -PathType Leaf)) {
        Write-Log "TRACE" "SDK candidate missing driverlib.h: $dir"
        return $false
    }
    $ver = "detected"
    $prodJson = Join-Path $dir ".metadata\product.json"
    if (Test-Path -LiteralPath $prodJson -PathType Leaf) {
        $raw = Get-Content -LiteralPath $prodJson -Raw -ErrorAction SilentlyContinue
        if ($raw -match '"version"\s*:\s*"([^"]+)"') { $ver = $Matches[1] }
    }
    $startupDir  = Join-Path $dir "source\ti\devices\msp\m0p\startup_system_files\ticlang"
    $startupPart = Join-Path $startupDir "startup_mspm0g3507_ticlang.c"
    $startupFam  = Join-Path $startupDir "startup_mspm0g350x_ticlang.c"
    $startup = if (Test-Path -LiteralPath $startupPart -PathType Leaf) { $startupPart }
               elseif (Test-Path -LiteralPath $startupFam -PathType Leaf) { $startupFam }
               else { "" }
    $linker  = Join-Path $dir "source\ti\devices\msp\m0p\linker_files\ticlang\mspm0g3507.cmd"
    if ($startup) { Write-Log "TRACE" "SDK startup source: $(Split-Path -Leaf $startup)" }
    else { Write-Log "WARN" "SDK missing startup_mspm0g3507_ticlang.c and fallback startup_mspm0g350x_ticlang.c" }
    if (-not (Test-Path -LiteralPath $linker  -PathType Leaf)) { Write-Log "WARN" "SDK missing mspm0g3507.cmd linker script" }

    $script:Resolved.SdkPath    = $dir
    $script:Resolved.SdkVersion = $ver
    return $true
}

function Resolve-Mspm0Sdk {
    Enter-Step "3/6 TI MSPM0 SDK Verification"

    if (-not [string]::IsNullOrWhiteSpace($SdkPath)) {
        if (Test-SdkDirectory $SdkPath) {
            Write-Log "OK" "Validated MSPM0 SDK ($($script:Resolved.SdkVersion)): $($script:Resolved.SdkPath)"
            return
        }
        throw "Provided -SdkPath is invalid or missing source\ti\driverlib\driverlib.h: $SdkPath"
    }

    $ccsParent = Split-Path -Parent $script:Resolved.CcsRoot
    $roots = @($ccsParent, "C:\ti", (Join-Path $env:USERPROFILE "ti"), "D:\ti") | Select-Object -Unique
    foreach ($root in $roots) {
        if (-not (Test-Path -LiteralPath $root -PathType Container)) { continue }
        $dirs = Get-ChildItem -LiteralPath $root -Directory -Filter "mspm0_sdk*" -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending
        foreach ($d in $dirs) {
            if (Test-SdkDirectory $d.FullName) {
                Write-Log "OK" "Found MSPM0 SDK ($($script:Resolved.SdkVersion)): $($script:Resolved.SdkPath)"
                return
            }
        }
    }

    Write-Log "WARN" "TI MSPM0 SDK not found under standard TI roots ($TiSdkUrl)."
    if ($NonInteractive) {
        Write-Log "WARN" "Continuing without MSPM0 SDK path; configure later in Settings."
        return
    }
    $manualSdk = Read-Host "Enter MSPM0 SDK path manually (or press Enter to skip & configure later)"
    if (-not [string]::IsNullOrWhiteSpace($manualSdk)) {
        if (Test-SdkDirectory $manualSdk) {
            Write-Log "OK" "Validated MSPM0 SDK ($($script:Resolved.SdkVersion)): $($script:Resolved.SdkPath)"
        } else {
            Write-Log "WARN" "Invalid MSPM0 SDK path '$manualSdk' (missing driverlib.h). Skipping."
        }
    } else {
        Write-Log "INFO" "Skipped MSPM0 SDK. Download from $TiSdkUrl."
    }
}

# ------------------------------------------------------------------------------
# Step 4: Optional Debug / Flashing Probes
# ------------------------------------------------------------------------------
function Test-OptionalProbes {
    Enter-Step "4/6 Optional Debug & Flashing Probes"

    $jlinkCandidates = @(
        "C:\Program Files\SEGGER\JLink\JLink.exe",
        "C:\Program Files (x86)\SEGGER\JLink\JLink.exe"
    )
    $jInPath = Get-Command JLink.exe -ErrorAction SilentlyContinue
    if ($jInPath) { $script:Resolved.JLink = $jInPath.Source }
    foreach ($c in $jlinkCandidates) {
        if (-not $script:Resolved.JLink -and (Test-Path -LiteralPath $c -PathType Leaf)) {
            $script:Resolved.JLink = $c
        }
    }
    if ($script:Resolved.JLink) { Write-Log "OK" "SEGGER J-Link: $($script:Resolved.JLink)" }
    else { Write-Log "WARN" "SEGGER J-Link (JLink.exe) not found (optional)." }

    # Strictly detect OpenOCD ONLY under TI directories (e.g. C:\ti) — ignore unrelated PATH installs such as oss-cad-suite
    $ccsParent = if (-not [string]::IsNullOrWhiteSpace($script:Resolved.CcsRoot)) { Split-Path -Parent $script:Resolved.CcsRoot } else { "" }
    $tiRoots = @($ccsParent, "C:\ti", (Join-Path $env:USERPROFILE "ti"), "D:\ti") |
        Where-Object { -not [string]::IsNullOrWhiteSpace($_) } |
        Select-Object -Unique

    $ocdCandidates = @()
    if (-not [string]::IsNullOrWhiteSpace($script:Resolved.CcsSubdir)) {
        foreach ($sub in @("tools", "ccs_base", "utils")) {
            $subPath = Join-Path $script:Resolved.CcsSubdir $sub
            if (Test-Path -LiteralPath $subPath -PathType Container) {
                $hits = Get-ChildItem -LiteralPath $subPath -Filter "openocd.exe" -File -Recurse -ErrorAction SilentlyContinue |
                    Select-Object -ExpandProperty FullName
                if ($hits) { $ocdCandidates += $hits }
            }
        }
    }
    foreach ($root in $tiRoots) {
        if (-not (Test-Path -LiteralPath $root -PathType Container)) { continue }
        $ocdDirs = Get-ChildItem -LiteralPath $root -Directory -Filter "*openocd*" -ErrorAction SilentlyContinue |
            Sort-Object Name -Descending
        foreach ($od in $ocdDirs) {
            foreach ($cand in @((Join-Path $od.FullName "bin\openocd.exe"), (Join-Path $od.FullName "openocd.exe"))) {
                if (Test-Path -LiteralPath $cand -PathType Leaf) { $ocdCandidates += $cand }
            }
        }
    }
    if ($ocdCandidates.Count -gt 0) {
        $script:Resolved.OpenOCD = ($ocdCandidates | Select-Object -Unique | Sort-Object -Descending | Select-Object -First 1)
    }
    if ($script:Resolved.OpenOCD) { Write-Log "OK" "OpenOCD (TI): $($script:Resolved.OpenOCD)" }
    else { Write-Log "WARN" "OpenOCD not found under TI directories (optional; system PATH ignored)." }

    if ($script:Resolved.DSLite) { Write-Log "OK" "TI XDS110 DSLite (from CCS): $($script:Resolved.DSLite)" }
}

# ------------------------------------------------------------------------------
# Step 5: Install App Dependencies, Build & Persist Verified Paths to SQLite
# ------------------------------------------------------------------------------
function Install-AndBuildApp {
    Enter-Step "5/6 Application Dependencies, Build & Settings Persistence"

    $envFile = Join-Path $ScriptDir ".env"
    $envExample = Join-Path $ScriptDir ".env.example"
    if ((-not (Test-Path -LiteralPath $envFile)) -and (Test-Path -LiteralPath $envExample)) {
        Copy-Item -LiteralPath $envExample -Destination $envFile
        Write-Log "OK" "Created .env from .env.example"
    }

    Write-Log "INFO" "Installing npm dependencies..."
    if (Test-Path -LiteralPath (Join-Path $ScriptDir "package-lock.json")) {
        Invoke-LoggedCommand -FilePath $script:NpmExe -Arguments @("--prefix", $ScriptDir, "ci")
    } else {
        Invoke-LoggedCommand -FilePath $script:NpmExe -Arguments @("--prefix", $ScriptDir, "install")
    }
    Write-Log "OK" "npm dependencies installed."

    if (-not $SkipBuild) {
        Write-Log "INFO" "Running TypeScript check (npm run lint)..."
        Invoke-LoggedCommand -FilePath $script:NpmExe -Arguments @("--prefix", $ScriptDir, "run", "lint")
        Write-Log "OK" "TypeScript lint passed."

        Write-Log "INFO" "Building MSP Low Code Studio (npm run build)..."
        Invoke-LoggedCommand -FilePath $script:NpmExe -Arguments @("--prefix", $ScriptDir, "run", "build")
        Write-Log "OK" "Production build completed (dist\ & dist-server\server.mjs)."
    } else {
        Write-Log "WARN" "Skipped lint and build (-SkipBuild)."
    }

    Write-Log "INFO" "Validating external project workspace directory (outside app folder)..."
    $dataDir = Join-Path $ScriptDir "data"
    $wsRaw = if ([string]::IsNullOrWhiteSpace($WorkspaceDir)) {
        Join-Path $env:USERPROFILE "MSP Low-Code Studio Workspace"
    } else {
        Normalize-UserPath $WorkspaceDir
    }
    if ([string]::IsNullOrWhiteSpace($wsRaw)) {
        throw "Invalid -WorkspaceDir path provided."
    }
    $absWs  = [System.IO.Path]::GetFullPath($wsRaw).TrimEnd('\', '/')
    $absApp = [System.IO.Path]::GetFullPath($ScriptDir).TrimEnd('\', '/')
    if ($absWs.ToLowerInvariant() -eq $absApp.ToLowerInvariant() -or
        $absWs.ToLowerInvariant().StartsWith($absApp.ToLowerInvariant() + "\")) {
        throw "Workspace directory MUST be outside the application folder ($absApp). Got: $absWs"
    }
    New-Item -ItemType Directory -Path $dataDir -Force | Out-Null
    New-Item -ItemType Directory -Path $absWs -Force | Out-Null
    $script:Resolved.WorkspaceDir = $absWs
    Write-Log "OK" "External project workspace: $absWs"

    Write-Log "INFO" "Saving verified CCS toolchain paths and external workspace to local SQLite settings..."
    $env:MLC_CCS_PATH      = $script:Resolved.CcsRoot
    $env:MLC_SDK_PATH      = $script:Resolved.SdkPath
    $env:MLC_SYSCFG_PATH   = $script:Resolved.SysconfigCli
    $env:MLC_DSLITE_PATH   = $script:Resolved.DSLite
    $env:MLC_JLINK_PATH    = $script:Resolved.JLink
    $env:MLC_OPENOCD_PATH  = $script:Resolved.OpenOCD
    $env:MLC_WORKSPACE_DIR = $absWs
    $env:MLC_APP_DIR       = $absApp
    $env:MLC_WS_EXPLICIT   = if ([string]::IsNullOrWhiteSpace($WorkspaceDir)) { "" } else { "1" }
    $env:MLC_DB_PATH       = Join-Path $dataDir "msp_low_code_studio.db"

    $nodeScript = @'
import Database from 'better-sqlite3';
import path from 'node:path';
const db = new Database(process.env.MLC_DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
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
`);
const now = new Date().toISOString();
const norm = (p) => path.resolve(p || '').toLowerCase();
const appDir = norm(process.env.MLC_APP_DIR || '');
const isInside = (p) => {
  const rp = norm(p);
  return rp === appDir || rp.startsWith(appDir + path.sep);
};
const existing = db.prepare('SELECT id, workspace_dir FROM settings WHERE id = 1').get();
if (existing) {
  const nextWs = (process.env.MLC_WS_EXPLICIT === '1' || isInside(existing.workspace_dir))
    ? (process.env.MLC_WORKSPACE_DIR || existing.workspace_dir)
    : existing.workspace_dir;
  db.prepare(`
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
  `).run(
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
  db.prepare(`
    INSERT INTO settings (
      id, ccs_path, sdk_path, sysconfig_path, workspace_dir,
      default_probe, swd_clock_khz, jlink_path, openocd_path,
      dslite_path, bsl_cli_path, uart_port, uart_baud, updated_at
    ) VALUES (1, ?, ?, ?, ?, 'jlink', 4000, ?, ?, ?, '', '', 115200, ?)
  `).run(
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
'@
    $tempMjs = Join-Path $ScriptDir ".mlc-persist-settings-$PID.mjs"
    try {
        Set-Content -LiteralPath $tempMjs -Value $nodeScript -Encoding UTF8
        Push-Location -LiteralPath $ScriptDir
        try {
            Invoke-LoggedCommand -FilePath "node" -Arguments @($tempMjs)
        } finally {
            Pop-Location
        }
    } finally {
        if (Test-Path -LiteralPath $tempMjs) {
            Remove-Item -LiteralPath $tempMjs -Force -ErrorAction SilentlyContinue
        }
    }
    Write-Log "OK" "SQLite settings updated with verified exact paths."
}

# ------------------------------------------------------------------------------
# Step 6: Final Summary
# ------------------------------------------------------------------------------
function Write-Summary {
    Enter-Step "6/6 Installation Summary"
    Write-Log "OK" "Code Composer Studio : v$($script:Resolved.CcsVersion) ($($script:Resolved.CcsRoot))"
    Write-Log "OK" "tiarmclang.exe (CCS) : $($script:Resolved.Tiarmclang)"
    if ($script:Resolved.Tiarmobjcopy) { Write-Log "OK" "tiarmobjcopy.exe     : $($script:Resolved.Tiarmobjcopy)" } else { Write-Log "WARN" "tiarmobjcopy.exe     : missing" }
    if ($script:Resolved.SysconfigCli) { Write-Log "OK" "sysconfig_cli.bat    : $($script:Resolved.SysconfigCli)" } else { Write-Log "WARN" "sysconfig_cli.bat    : missing inside CCS" }
    if ($script:Resolved.DSLite)       { Write-Log "OK" "DSLite.exe (XDS110)  : $($script:Resolved.DSLite)" }       else { Write-Log "WARN" "DSLite.exe (XDS110)  : missing inside CCS" }
    if ($script:Resolved.SdkPath)      { Write-Log "OK" "TI MSPM0 SDK         : $($script:Resolved.SdkVersion) ($($script:Resolved.SdkPath))" } else { Write-Log "WARN" "TI MSPM0 SDK         : not configured ($TiSdkUrl)" }
    Write-Log "OK" "Project Workspace    : $($script:Resolved.WorkspaceDir)"
    Write-Log "INFO" "Optional J-Link      : $(if ($script:Resolved.JLink) { $script:Resolved.JLink } else { 'not found' })"
    Write-Log "INFO" "Optional OpenOCD     : $(if ($script:Resolved.OpenOCD) { $script:Resolved.OpenOCD } else { 'not found' })"
    Write-Log "INFO" "Full trace log       : $LogFile"
    Write-Host ""
    Write-Log "OK" "Done! Start MSP Low Code Studio with: npm start  (or npm run dev)"
    Write-Host ""
}

try {
    Test-HostAndNode
    Resolve-CcsToolchain
    Resolve-Mspm0Sdk
    Test-OptionalProbes
    Install-AndBuildApp
    Write-Summary
} catch {
    Write-Log "ERROR" "Installation failed at step '$script:CurrentStep': $($_.Exception.Message)"
    Write-Log "ERROR" "Trace log saved to: $LogFile"
    exit 1
}
