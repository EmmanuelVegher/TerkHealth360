<#
.SYNOPSIS
    Installs Faith Foundation Hospital Backend as an always-on Windows background service
    (via SYSTEM Startup Scheduled Task), disables AC sleep on the server PC, and opens
    Windows Firewall TCP port 3000 for LAN clients.

.DESCRIPTION
    Run this script as Administrator on the Windows desktop acting as the hospital server.
    No third-party tools (NSSM/PM2) or internet access required.
#>

param(
    [switch]$Uninstall,
    [string]$ResourcesPath = ""
)

$ErrorActionPreference = "Stop"
$TaskName = "FaithFoundationHospitalBackend"
$FirewallRuleName = "Faith Foundation Hospital Server (Port 3000)"

# 1. Require Administrator privileges
$currentPrincipal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $currentPrincipal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host ""
    Write-Host "[ERROR] Please run this script as Administrator!" -ForegroundColor Red
    Write-Host "Right-click 'Install-Hospital-Server-Service.bat' and select 'Run as administrator'." -ForegroundColor Yellow
    exit 1
}

# Handle Uninstall mode
if ($Uninstall) {
    Write-Host "Stopping and removing $TaskName background service..." -ForegroundColor Yellow
    try {
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        Write-Host "[OK] Background task '$TaskName' removed." -ForegroundColor Green
    } catch {
        Write-Host "[INFO] Task '$TaskName' was not installed." -ForegroundColor Gray
    }

    try {
        Remove-NetFirewallRule -DisplayName $FirewallRuleName -ErrorAction SilentlyContinue
        Write-Host "[OK] Firewall rule removed." -ForegroundColor Green
    } catch {}

    Write-Host "Uninstall complete." -ForegroundColor Green
    exit 0
}

Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  Faith Foundation Hospital - Always-On Windows Server Setup" -ForegroundColor Cyan
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host ""

# 2. Locate the installed Electron app's resources directory (per-user & per-machine, including elevated Admin runs)
$userProfileCandidates = @()
if (Test-Path "C:\Users") {
    Get-ChildItem "C:\Users" -Directory -ErrorAction SilentlyContinue | ForEach-Object {
        $userProfileCandidates += (Join-Path $_.FullName "AppData\Local\Programs\faith-foundation-hospital\resources")
        $userProfileCandidates += (Join-Path $_.FullName "AppData\Local\Programs\Faith Foundation Hospital Management System\resources")
    }
}

$candidatePaths = @(
    $ResourcesPath,
    "$env:LOCALAPPDATA\Programs\faith-foundation-hospital\resources",
    "$env:LOCALAPPDATA\Programs\Faith Foundation Hospital Management System\resources",
    "C:\Program Files\Faith Foundation Hospital Management System\resources",
    "C:\Program Files\faith-foundation-hospital\resources",
    "C:\Program Files (x86)\Faith Foundation Hospital Management System\resources"
) + $userProfileCandidates | Where-Object { $_ -and (Test-Path (Join-Path $_ "backend\dist\server.js")) }

$resolvedResources = $candidatePaths | Select-Object -First 1

if (-not $resolvedResources) {
    Write-Host "[WARN] Could not auto-detect the installed app folder." -ForegroundColor Yellow
    $resolvedResources = Read-Host "Enter the full path to the app's 'resources' folder (e.g. C:\Users\<YourUser>\AppData\Local\Programs\faith-foundation-hospital\resources)"
}

$nodeExe = Join-Path $resolvedResources "node.exe"
if (-not (Test-Path $nodeExe)) {
    $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($nodeCmd) {
        $nodeExe = $nodeCmd.Source
    } else {
        Write-Host "[ERROR] Could not find node.exe in '$resolvedResources' or system PATH." -ForegroundColor Red
        exit 1
    }
}

$backendDir = Join-Path $resolvedResources "backend"
$serverEntry = Join-Path $backendDir "dist\server.js"

if (-not (Test-Path $serverEntry)) {
    Write-Host "[ERROR] Backend server entry not found at: $serverEntry" -ForegroundColor Red
    exit 1
}

Write-Host "[1/4] Detected installation:" -ForegroundColor Green
Write-Host "      Node binary : $nodeExe"
Write-Host "      Backend dir : $backendDir"
Write-Host "      Server entry: $serverEntry"
Write-Host ""

# 3. Configure Windows Power Plan so the server desktop never sleeps while plugged in
Write-Host "[2/4] Configuring Windows Power Settings (Disable AC Sleep & Hibernate)..." -ForegroundColor Cyan
try {
    & powercfg /change standby-timeout-ac 0
    & powercfg /change hibernate-timeout-ac 0
    & powercfg /change monitor-timeout-ac 15
    Write-Host "[OK] Server will stay awake 24/7 while plugged in (monitor turns off after 15 min)." -ForegroundColor Green
} catch {
    Write-Host "[WARN] Could not update powercfg settings: $_" -ForegroundColor Yellow
}
Write-Host ""

# 4. Open Windows Firewall inbound rule for TCP Port 3000
Write-Host "[3/4] Allowing TCP Port 3000 through Windows Firewall for LAN clients..." -ForegroundColor Cyan
try {
    $existingRule = Get-NetFirewallRule -DisplayName $FirewallRuleName -ErrorAction SilentlyContinue
    if (-not $existingRule) {
        New-NetFirewallRule -DisplayName $FirewallRuleName `
            -Direction Inbound `
            -Protocol TCP `
            -LocalPort 3000 `
            -Action Allow `
            -Profile Any | Out-Null
    }
    Write-Host "[OK] Windows Firewall rule active for TCP port 3000." -ForegroundColor Green
} catch {
    Write-Host "[WARN] Could not configure Windows Firewall rule: $_" -ForegroundColor Yellow
}
Write-Host ""

# 5. Register always-on SYSTEM Scheduled Task that starts at Windows boot
Write-Host "[4/4] Registering '$TaskName' background startup service..." -ForegroundColor Cyan

# Remove previous task if updating
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue

$action = New-ScheduledTaskAction `
    -Execute $nodeExe `
    -Argument "`"$serverEntry`"" `
    -WorkingDirectory $backendDir

$trigger = New-ScheduledTaskTrigger -AtStartup

$principal = New-ScheduledTaskPrincipal `
    -UserId "SYSTEM" `
    -LogonType ServiceAccount `
    -RunLevel Highest

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -RestartCount 999 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Seconds 0) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Principal $principal `
    -Settings $settings `
    -Description "Keeps the Faith Foundation Hospital backend server running 24/7 on port 3000 for all LAN client computers, even when the desktop app is closed." | Out-Null

Write-Host "[OK] Background startup service registered." -ForegroundColor Green
Write-Host ""

# Start the task right now (unless port 3000 is already serving)
Write-Host "Starting hospital server now..." -ForegroundColor Cyan
Start-ScheduledTask -TaskName $TaskName
Start-Sleep -Seconds 4

try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:3000/health" -UseBasicParsing -TimeoutSec 5
    if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
        Write-Host "[SUCCESS] Hospital server is LIVE and responding on http://localhost:3000/health !" -ForegroundColor Green
    } else {
        Write-Host "[WARN] Server responded with status $($resp.StatusCode)." -ForegroundColor Yellow
    }
} catch {
    Write-Host "[WARN] Health check did not respond yet. If the Electron app was already running on port 3000, close it and restart the task or reboot." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Done! The server will now start automatically when Windows boots and stay" -ForegroundColor Green
Write-Host "online for all network clients even if the Electron desktop app is closed." -ForegroundColor Green
